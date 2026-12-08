import { Router } from "express";
import { z } from "zod";
import { ChatRequestSchema, matchSkills, type Capability } from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, HttpError, openSse, parseBody, publicMessage } from "../lib/http";
import { newId } from "../lib/crypto";
import { nowIso } from "../db";

export function chatRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.post("/chat", ctx.limits.ai, asyncHandler(async (req, res) => {
    const body = parseBody(ChatRequestSchema, req);
    const settings = ctx.settings.get();
    const last = body.messages[body.messages.length - 1];
    if (last.role !== "user") throw new HttpError(400, "The last message must be from the user.", "invalid_input");

    const skills = matchSkills(last.content, settings.enabledSkills);
    const capability: Capability = body.images?.length ? "vision" : skills.some((s) => s.capability === "reasoning") ? "reasoning" : body.mode === "research" ? "general" : "general";
    const memory = settings.memoryEnabled ? (db.prepare("SELECT content FROM memory_items ORDER BY created_at").all() as { content: string }[]).map((m) => m.content) : [];
    const system = ctx.ai.buildSystemPrompt({ mode: body.mode, personality: body.personality, userText: last.content, memory });

    // Persist (text only — screenshots are never stored).
    let conversationId = body.conversationId;
    if (settings.saveHistory) {
      if (!conversationId || !db.prepare("SELECT 1 FROM conversations WHERE id = ?").get(conversationId)) {
        conversationId = newId();
        db.prepare("INSERT INTO conversations (id, title, mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(conversationId, titleFrom(last.content), body.mode, nowIso(), nowIso());
      }
      db.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)").run(newId(), conversationId, last.content + (body.images?.length ? "\n\n[image attached — not stored]" : ""), nowIso());
    }

    const abort = new AbortController();
    res.on("close", () => abort.abort());
    const sse = openSse(res);
    sse.send("meta", { conversationId: conversationId ?? null, skills: skills.map((s) => s.name), capability });
    let full = "";
    try {
      const messages = body.messages.map((m, i) => ({ ...m, images: i === body.messages.length - 1 ? body.images : undefined }));
      for await (const ev of ctx.ai.stream("chat", capability, { system, messages, signal: abort.signal, effort: capability === "reasoning" ? "high" : "medium" }, body.model)) {
        if (ev.type === "text") { full += ev.text; sse.send("delta", { text: ev.text }); }
        else if (ev.type === "status") sse.send("status", { message: ev.message });
        else sse.send("done", { model: ev.model, usage: ev.usage, stopReason: ev.stopReason });
      }
      if (settings.saveHistory && conversationId && full) {
        db.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)").run(newId(), conversationId, full, nowIso());
        db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(nowIso(), conversationId);
      }
    } catch (err) {
      if (!abort.signal.aborted) sse.send("error", { message: publicMessage(err) });
    }
    sse.end();
  }));

  r.get("/conversations", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 200) : "";
    const rows = q
      ? db.prepare(`SELECT DISTINCT c.id, c.title, c.mode, c.updated_at FROM conversations c LEFT JOIN messages m ON m.conversation_id = c.id
          WHERE c.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\' ORDER BY c.updated_at DESC LIMIT 100`).all(like(q), like(q))
      : db.prepare("SELECT id, title, mode, updated_at FROM conversations ORDER BY updated_at DESC LIMIT 100").all();
    res.json(rows);
  });
  r.get("/conversations/:id", (req, res) => {
    const conv = db.prepare("SELECT id, title, mode, updated_at FROM conversations WHERE id = ?").get(req.params.id);
    if (!conv) throw new HttpError(404, "Conversation not found", "not_found");
    res.json({ ...conv, messages: db.prepare("SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at").all(req.params.id) });
  });
  r.patch("/conversations/:id", (req, res) => {
    const { title } = z.object({ title: z.string().trim().min(1).max(120) }).parse(req.body);
    db.prepare("UPDATE conversations SET title = ? WHERE id = ?").run(title, req.params.id);
    res.json({ ok: true });
  });
  r.delete("/conversations/:id", (req, res) => { db.prepare("DELETE FROM conversations WHERE id = ?").run(req.params.id); res.json({ ok: true }); });
  r.delete("/conversations", (_req, res) => { db.prepare("DELETE FROM conversations").run(); res.json({ ok: true }); });

  r.get("/memory", (_req, res) => res.json(db.prepare("SELECT id, content, created_at FROM memory_items ORDER BY created_at DESC").all()));
  r.post("/memory", (req, res) => {
    const { content } = z.object({ content: z.string().trim().min(1).max(500) }).parse(req.body);
    const id = newId();
    db.prepare("INSERT INTO memory_items (id, content, created_at) VALUES (?, ?, ?)").run(id, content, nowIso());
    res.json({ id, content });
  });
  r.delete("/memory/:id", (req, res) => { db.prepare("DELETE FROM memory_items WHERE id = ?").run(req.params.id); res.json({ ok: true }); });
  r.delete("/memory", (_req, res) => { db.prepare("DELETE FROM memory_items").run(); res.json({ ok: true }); });
  return r;
}

export const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const titleFrom = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 60) || "New conversation";

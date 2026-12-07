import { Router } from "express";
import { z } from "zod";
import { QuizItemSchema, StudyGenerateRequestSchema } from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, HttpError, parseBody } from "../lib/http";
import { newId } from "../lib/crypto";
import { nowIso } from "../db";
import { like } from "./chat";
import { upsertTopic } from "./video";

/** Leitner boxes: days until the next review per box. */
const BOX_DAYS = [0, 1, 3, 7, 14, 30];

export function studyRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.post("/study/generate", ctx.limits.ai, asyncHandler(async (req, res) => {
    const b = parseBody(StudyGenerateRequestSchema, req);
    if (b.kind === "flashcards") {
      const { data, model } = await ctx.ai.completeJSON("flashcards", "summarize", z.object({ title: z.string(), cards: z.array(z.object({ front: z.string(), back: z.string() })) }), {
        system: `Create ${b.count} flashcards from the material. One fact per card. Front: a question or term. Back: a concise answer. Only use the material. Difficulty: ${b.difficulty}.
JSON shape: {"title":string,"cards":[{"front":string,"back":string}]}`,
        messages: [{ role: "user", content: b.material }],
        effort: "low",
      });
      return res.json({ ...data, model });
    }
    const { data, model } = await ctx.ai.completeJSON("quiz", "summarize", z.object({ title: z.string(), items: z.array(QuizItemSchema) }), {
      system: `Write a ${b.difficulty} practice quiz of ${b.count} questions from the material. Allowed types: ${b.questionTypes.join(", ")}.
multiple-choice: 4 choices, "answer" equals the exact text of the correct choice. true-false: choices ["True","False"]. short-answer: choices [] and "answer" is a model answer.
"topic": the concept tested (2-4 words). Only use the material.
JSON shape: {"title":string,"items":[{"type":string,"question":string,"choices":string[],"answer":string,"explanation":string,"topic":string}]}`,
      messages: [{ role: "user", content: b.material }],
      effort: "medium",
    });
    res.json({ ...data, model });
  }));

  /** Grade a short answer against a model answer (teaching feedback, not a platform grade). */
  r.post("/study/grade", ctx.limits.ai, asyncHandler(async (req, res) => {
    const b = z.object({ question: z.string().max(2000), modelAnswer: z.string().max(4000), answer: z.string().max(4000) }).parse(req.body);
    const { data } = await ctx.ai.completeJSON("grade", "general", z.object({ correct: z.boolean(), feedback: z.string() }), {
      system: 'Judge whether the student answer captures the key idea of the model answer. Be fair about wording. Give one or two sentences of feedback. JSON: {"correct":boolean,"feedback":string}',
      messages: [{ role: "user", content: JSON.stringify(b) }],
      effort: "low",
    });
    res.json(data);
  }));

  // Progress tracking.
  r.post("/progress/record", (req, res) => {
    const b = z.object({ results: z.array(z.object({ topic: z.string().min(1).max(120), correct: z.boolean() })).max(100) }).parse(req.body);
    for (const x of b.results) {
      upsertTopic(db, x.topic);
      db.prepare("UPDATE topics SET attempts = attempts + 1, correct = correct + ?, reviewed_at = ? WHERE name = ?").run(x.correct ? 1 : 0, nowIso(), x.topic.slice(0, 120));
    }
    res.json({ ok: true });
  });
  r.get("/progress", (_req, res) => {
    const topics = db.prepare("SELECT name, subject, attempts, correct, reviewed_at FROM topics ORDER BY reviewed_at DESC NULLS LAST LIMIT 200").all() as { name: string; attempts: number; correct: number }[];
    const weak = topics.filter((t) => t.attempts > 0 && t.correct / t.attempts < 0.7).sort((a, b) => a.correct / a.attempts - b.correct / b.attempts);
    const focus = db.prepare("SELECT COALESCE(SUM(minutes), 0) AS minutes, COUNT(*) AS sessions FROM focus_sessions WHERE completed = 1 AND created_at > ?").get(new Date(Date.now() - 7 * 86_400_000).toISOString());
    res.json({ topics, weak: weak.slice(0, 10), recommendations: weak.slice(0, 3).map((t) => `Practice “${t.name}” — ${Math.round((100 * t.correct) / t.attempts)}% correct so far.`), focusThisWeek: focus });
  });

  // Notes.
  const NoteSchema = z.object({ title: z.string().trim().min(1).max(200), body: z.string().max(200_000), subject: z.string().max(80).nullish(), tags: z.array(z.string().max(40)).max(20).default([]), source: z.string().max(200).nullish() });
  r.get("/notes", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 200) : "";
    const rows = q
      ? db.prepare("SELECT * FROM notes WHERE title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT 200").all(like(q), like(q))
      : db.prepare("SELECT * FROM notes ORDER BY updated_at DESC LIMIT 200").all();
    res.json((rows as { tags: string }[]).map((n) => ({ ...n, tags: JSON.parse(n.tags) })));
  });
  r.post("/notes", (req, res) => {
    const n = NoteSchema.parse(req.body);
    const id = newId();
    db.prepare("INSERT INTO notes (id, title, body, subject, tags, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, n.title, n.body, n.subject ?? null, JSON.stringify(n.tags), n.source ?? null, nowIso(), nowIso());
    res.json({ id });
  });
  r.put("/notes/:id", (req, res) => {
    const n = NoteSchema.parse(req.body);
    db.prepare("UPDATE notes SET title = ?, body = ?, subject = ?, tags = ?, updated_at = ? WHERE id = ?").run(n.title, n.body, n.subject ?? null, JSON.stringify(n.tags), nowIso(), req.params.id);
    res.json({ ok: true });
  });
  r.delete("/notes/:id", (req, res) => { db.prepare("DELETE FROM notes WHERE id = ?").run(req.params.id); res.json({ ok: true }); });
  r.post("/notes/:id/summarize", ctx.limits.ai, asyncHandler(async (req, res) => {
    const note = db.prepare("SELECT body FROM notes WHERE id = ?").get(req.params.id) as { body: string } | undefined;
    if (!note) throw new HttpError(404, "Note not found", "not_found");
    const out = await ctx.ai.complete("note-summary", "summarize", { system: "Summarize these notes as tight Markdown bullets and **bold** the most important concepts. Use only the notes.", messages: [{ role: "user", content: note.body }], effort: "low" });
    res.json({ summary: out.text });
  }));

  // Flashcard decks with spaced repetition.
  r.get("/decks", (_req, res) => res.json(db.prepare(`SELECT d.*, COUNT(c.id) AS cards, SUM(CASE WHEN c.due_at <= ? THEN 1 ELSE 0 END) AS due
      FROM decks d LEFT JOIN cards c ON c.deck_id = d.id GROUP BY d.id ORDER BY d.created_at DESC`).all(nowIso())));
  r.post("/decks", (req, res) => {
    const b = z.object({ title: z.string().trim().min(1).max(200), subject: z.string().max(80).nullish(), cards: z.array(z.object({ front: z.string().min(1).max(2000), back: z.string().min(1).max(4000) })).max(500) }).parse(req.body);
    const id = newId();
    db.exec("BEGIN");
    try {
      db.prepare("INSERT INTO decks (id, title, subject, created_at) VALUES (?, ?, ?, ?)").run(id, b.title, b.subject ?? null, nowIso());
      const ins = db.prepare("INSERT INTO cards (id, deck_id, front, back, box, due_at) VALUES (?, ?, ?, ?, 0, ?)");
      for (const c of b.cards) ins.run(newId(), id, c.front, c.back, nowIso());
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    res.json({ id });
  });
  r.get("/decks/:id/cards", (req, res) => {
    const dueOnly = req.query.due === "1";
    res.json(db.prepare(`SELECT * FROM cards WHERE deck_id = ? ${dueOnly ? "AND due_at <= ?" : ""} ORDER BY due_at`).all(...(dueOnly ? [req.params.id, nowIso()] : [req.params.id])));
  });
  r.post("/cards/:id/review", (req, res) => {
    const { knew } = z.object({ knew: z.boolean() }).parse(req.body);
    const card = db.prepare("SELECT box FROM cards WHERE id = ?").get(req.params.id) as { box: number } | undefined;
    if (!card) throw new HttpError(404, "Card not found", "not_found");
    const box = knew ? Math.min(card.box + 1, BOX_DAYS.length - 1) : 0;
    const due = new Date(Date.now() + BOX_DAYS[box] * 86_400_000).toISOString();
    db.prepare("UPDATE cards SET box = ?, due_at = ? WHERE id = ?").run(box, due, req.params.id);
    res.json({ box, dueAt: due });
  });
  r.delete("/decks/:id", (req, res) => { db.prepare("DELETE FROM decks WHERE id = ?").run(req.params.id); res.json({ ok: true }); });

  // Homework planner.
  const AssignmentSchema = z.object({ title: z.string().trim().min(1).max(200), subject: z.string().max(80).nullish(), dueAt: z.string().datetime({ offset: true }).nullish(), status: z.enum(["todo", "in-progress", "done"]).default("todo"), progress: z.number().int().min(0).max(100).default(0), notes: z.string().max(4000).nullish() });
  r.get("/assignments", (_req, res) => res.json(db.prepare("SELECT * FROM assignments ORDER BY status = 'done', due_at IS NULL, due_at").all()));
  r.post("/assignments", (req, res) => {
    const a = AssignmentSchema.parse(req.body);
    const id = newId();
    db.prepare("INSERT INTO assignments (id, title, subject, due_at, status, progress, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, a.title, a.subject ?? null, a.dueAt ?? null, a.status, a.progress, a.notes ?? null, nowIso());
    res.json({ id });
  });
  r.put("/assignments/:id", (req, res) => {
    const a = AssignmentSchema.parse(req.body);
    db.prepare("UPDATE assignments SET title = ?, subject = ?, due_at = ?, status = ?, progress = ?, notes = ? WHERE id = ?").run(a.title, a.subject ?? null, a.dueAt ?? null, a.status, a.progress, a.notes ?? null, req.params.id);
    res.json({ ok: true });
  });
  r.delete("/assignments/:id", (req, res) => { db.prepare("DELETE FROM assignments WHERE id = ?").run(req.params.id); res.json({ ok: true }); });

  // Focus sessions.
  r.post("/focus", (req, res) => {
    const f = z.object({ minutes: z.number().int().min(1).max(240), goal: z.string().max(300).nullish(), completed: z.boolean() }).parse(req.body);
    db.prepare("INSERT INTO focus_sessions (id, minutes, goal, completed, created_at) VALUES (?, ?, ?, ?, ?)").run(newId(), f.minutes, f.goal ?? null, f.completed ? 1 : 0, nowIso());
    res.json({ ok: true });
  });

  // Saved explanations, clips and snippets.
  r.get("/saved", (_req, res) => res.json(db.prepare("SELECT * FROM saved_items ORDER BY created_at DESC LIMIT 300").all()));
  r.post("/saved", (req, res) => {
    const s = z.object({ kind: z.enum(["explanation", "clip", "translation", "research"]), title: z.string().trim().min(1).max(200), body: z.string().min(1).max(100_000) }).parse(req.body);
    const id = newId();
    db.prepare("INSERT INTO saved_items (id, kind, title, body, created_at) VALUES (?, ?, ?, ?, ?)").run(id, s.kind, s.title, s.body, nowIso());
    res.json({ id });
  });
  r.delete("/saved/:id", (req, res) => { db.prepare("DELETE FROM saved_items WHERE id = ?").run(req.params.id); res.json({ ok: true }); });
  return r;
}

import { Router } from "express";
import { z } from "zod";
import { CAPABILITY_LABELS, PLATFORMS, listSkills, describeMonitoring, MONITORING_DISCLAIMER, type MonitoringStatus } from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, HttpError } from "../lib/http";
import { KEY_NAMES, type KeyName } from "../lib/keys";
import { newId, randomToken, sha256 } from "../lib/crypto";
import { nowIso } from "../db";

const keyName = (s: string): KeyName => {
  if (!(KEY_NAMES as readonly string[]).includes(s)) throw new HttpError(404, "Unknown provider", "not_found");
  return s as KeyName;
};

export function settingsRoutes(ctx: AppContext) {
  const r = Router();
  r.get("/settings", (_req, res) => res.json(ctx.settings.get()));
  r.patch("/settings", (req, res) => res.json(ctx.settings.update(req.body)));

  r.get("/providers", (_req, res) => {
    res.json({
      providers: KEY_NAMES.map((name) => ({ id: name, ...ctx.keys.status(name), available: ctx.ai.providers[name].isConfigured() })),
      models: ctx.ai.catalog().map((m) => ({ ...m, available: ctx.ai.available(m) })),
      capabilities: CAPABILITY_LABELS,
    });
  });
  r.put("/keys/:name", (req, res) => {
    const name = keyName(req.params.name);
    const { value } = z.object({ value: z.string().trim().min(8).max(500).regex(/^[\x21-\x7e]+$/, "Keys contain no spaces or special characters") }).parse(req.body);
    ctx.keys.set(name, value);
    res.json(ctx.keys.status(name)); // masked only
  });
  r.delete("/keys/:name", (req, res) => { ctx.keys.remove(keyName(req.params.name)); res.json({ ok: true }); });
  r.post("/keys/:name/test", ctx.limits.ai, asyncHandler(async (req, res) => {
    const name = keyName(req.params.name);
    const model = ctx.ai.catalog().find((m) => m.provider === name && ctx.ai.available(m));
    if (!model) throw new HttpError(400, "Add a key first (and a model, for OpenAI-compatible servers).", "not_configured");
    const started = Date.now();
    const out = await ctx.ai.complete("key-test", "general", { system: "Reply with OK.", messages: [{ role: "user", content: "ping" }], maxTokens: 300, effort: "low" }, model.id);
    res.json({ ok: true, model: out.model, latencyMs: Date.now() - started });
  }));

  r.get("/skills", (_req, res) => res.json(listSkills().map(({ triggers, ...s }) => ({ ...s, triggers: triggers.map(String) }))));
  r.get("/platforms", (_req, res) => res.json(PLATFORMS));

  r.get("/usage", (_req, res) => {
    const rows = ctx.db.prepare(`SELECT provider, model, feature, COUNT(*) AS requests, SUM(input_tokens) AS input, SUM(output_tokens) AS output
      FROM usage WHERE created_at > ? GROUP BY provider, model, feature ORDER BY requests DESC`).all(new Date(Date.now() - 30 * 86_400_000).toISOString());
    const daily = ctx.db.prepare(`SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS requests, SUM(input_tokens + output_tokens) AS tokens
      FROM usage WHERE created_at > ? GROUP BY day ORDER BY day`).all(new Date(Date.now() - 14 * 86_400_000).toISOString());
    res.json({ rows, daily });
  });

  // Pairing tokens let the Sentrix browser extension call this server. Shown once; stored hashed.
  r.get("/pairing", (_req, res) => res.json(ctx.db.prepare("SELECT id, label, created_at, last_used_at FROM pairing_tokens ORDER BY created_at DESC").all()));
  r.post("/pairing", (req, res) => {
    const { label } = z.object({ label: z.string().trim().min(1).max(60).default("Browser extension") }).parse(req.body ?? {});
    const token = `stx_${randomToken()}`;
    const id = newId();
    ctx.db.prepare("INSERT INTO pairing_tokens (id, token_hash, label, created_at) VALUES (?, ?, ?, ?)").run(id, sha256(token), label, nowIso());
    res.json({ id, label, token });
  });
  r.delete("/pairing/:id", (req, res) => { ctx.db.prepare("DELETE FROM pairing_tokens WHERE id = ?").run(req.params.id); res.json({ ok: true }); });

  /** Reads monitoring status only from an authorized HTTPS endpoint the user configures (e.g. one their school provides). */
  r.get("/monitoring", asyncHandler(async (_req, res) => {
    const url = ctx.settings.get().monitoring.statusUrl;
    let status: MonitoringStatus = "unknown";
    let source: string | null = null;
    if (url) {
      source = new URL(url).hostname;
      try {
        const resp = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: "error", headers: { accept: "application/json" } });
        const body = (await resp.json()) as { monitoring?: unknown };
        if (typeof body.monitoring === "boolean") status = body.monitoring ? "detected" : "not-detected";
      } catch { status = "unknown"; }
    }
    res.json({ status, source, checkedAt: nowIso(), message: describeMonitoring(status, source), disclaimer: MONITORING_DISCLAIMER });
  }));
  return r;
}

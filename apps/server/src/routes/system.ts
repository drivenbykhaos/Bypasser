import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { AppContext } from "../app";
import { asyncHandler } from "../lib/http";

export function systemRoutes(ctx: AppContext, auth: RequestHandler) {
  const r = Router();
  r.get("/health", (_req, res) => res.json({ ok: true, name: "Sentrix", version: "0.1.0" }));

  r.get("/session", (req, res) => {
    const a = ctx.sessions.lookup(req);
    res.json({ active: !!a && a.kind === "session", csrfToken: a?.kind === "session" ? a.csrf : null, passcodeRequired: !!ctx.cfg.passcode });
  });
  r.post("/session", ctx.limits.auth, asyncHandler(async (req, res) => {
    const { passcode } = z.object({ passcode: z.string().max(200).optional() }).parse(req.body ?? {});
    res.json(ctx.sessions.create(req, res, passcode));
  }));
  r.delete("/session", auth, (req, res) => { ctx.sessions.destroy(req, res); res.json({ ok: true }); });

  /**
   * Session cleanup, called by the desktop app on sleep/shutdown (or manually).
   * Clears temporary session data only. Saved documents, settings, keys and saved history are kept.
   */
  r.post("/session/cleanup", auth, (req, res) => {
    const s = ctx.settings.get();
    const cleared: string[] = ["in-memory screen captures (never written to disk)"];
    if (s.cleanup.clearSessionData) {
      ctx.sessions.destroyAll();
      cleared.push("active sessions");
    }
    if (!s.saveHistory) {
      ctx.db.prepare("DELETE FROM conversations").run();
      cleared.push("conversation history (history saving is off)");
    }
    if (s.historyRetentionDays > 0) {
      const cutoff = new Date(Date.now() - s.historyRetentionDays * 86_400_000).toISOString();
      ctx.db.prepare("DELETE FROM conversations WHERE updated_at < ?").run(cutoff);
      cleared.push(`conversations older than ${s.historyRetentionDays} days`);
    }
    ctx.sessions.destroy(req, res);
    res.json({ ok: true, cleared });
  });
  return r;
}

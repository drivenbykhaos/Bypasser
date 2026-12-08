import { Router } from "express";
import { z } from "zod";
import { VideoAnalysisSchema, VideoAnalyzeRequestSchema, cuesToPrompt, hasTiming, parseTranscript } from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, HttpError, parseBody } from "../lib/http";
import { newId } from "../lib/crypto";
import { nowIso } from "../db";

export function videoRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  /**
   * Analyses a transcript the user can access (captions file, transcript text, or pasted text).
   * Timestamps are only produced when the transcript carries real timing.
   */
  r.post("/video/analyze", ctx.limits.ai, asyncHandler(async (req, res) => {
    const b = parseBody(VideoAnalyzeRequestSchema, req);
    const cues = parseTranscript(b.transcript, b.format);
    if (!cues.length) throw new HttpError(400, "No transcript text was found in that file.", "empty_transcript");
    const timed = hasTiming(cues);
    const { data, model } = await ctx.ai.completeJSON("video", "summarize", VideoAnalysisSchema, {
      system: `You are Sentrix Video Intelligence. Build study material from this lesson transcript.
Rules: use only information in the transcript. If something seems missing, do not fill it in.
${timed ? "Lines start with [m:ss] timestamps. keyMoments.seconds must be the start time (in seconds) of a real line you are referring to." : "The transcript has no timing information: set every keyMoments.seconds to null."}
Make 6-12 flashcards and 5 multiple-choice quiz questions (answerIndex is 0-based). Vocabulary: terms the lesson defines or relies on.
JSON shape: {"topic":string,"shortSummary":string,"detailedSummary":string,"notes":[{"heading":string,"points":string[]}],"keyMoments":[{"seconds":number|null,"title":string,"detail":string}],"vocabulary":[{"term":string,"definition":string}],"keyConcepts":string[],"flashcards":[{"front":string,"back":string}],"quiz":[{"question":string,"choices":string[],"answerIndex":number,"explanation":string}]}`,
      messages: [{ role: "user", content: `${b.title ? `Lesson title: ${b.title}\n\n` : ""}Transcript:\n${cuesToPrompt(cues)}` }],
      effort: "medium",
      maxTokens: 32000,
    });
    // Guard against invented timestamps.
    const maxT = Math.max(0, ...cues.map((c) => c.end ?? c.start ?? 0));
    data.keyMoments = data.keyMoments.map((k) => ({ ...k, seconds: timed && k.seconds != null && k.seconds >= 0 && k.seconds <= maxT + 1 ? k.seconds : null }));
    data.quiz = data.quiz.filter((q) => q.answerIndex >= 0 && q.answerIndex < q.choices.length);
    res.json({ analysis: data, model, cueCount: cues.length, hasTiming: timed });
  }));

  /** Ask a question about a transcript. */
  r.post("/video/ask", ctx.limits.ai, asyncHandler(async (req, res) => {
    const b = z.object({ transcript: z.string().min(20).max(400_000), question: z.string().min(2).max(2000) }).parse(req.body);
    const cues = parseTranscript(b.transcript);
    const out = await ctx.ai.complete("video-ask", "summarize", {
      system: "Answer using only the lesson transcript. Cite timestamps like [m:ss] when available. If the transcript does not cover the question, say so plainly.",
      messages: [{ role: "user", content: `Transcript:\n${cuesToPrompt(cues)}\n\nQuestion: ${b.question}` }],
      effort: "low",
    });
    res.json({ answer: out.text, model: out.model });
  }));

  // Catch-Up Mode lessons.
  r.get("/lessons", (_req, res) => {
    res.json((db.prepare("SELECT id, title, subject, status, created_at, reviewed_at, analysis IS NOT NULL AS analyzed FROM lessons ORDER BY created_at DESC").all()));
  });
  r.get("/lessons/:id", (req, res) => {
    const row = db.prepare("SELECT * FROM lessons WHERE id = ?").get(req.params.id) as { analysis: string | null } | undefined;
    if (!row) throw new HttpError(404, "Lesson not found", "not_found");
    res.json({ ...row, analysis: row.analysis ? JSON.parse(row.analysis) : null });
  });
  r.post("/lessons", (req, res) => {
    const b = z.object({ title: z.string().trim().min(1).max(200), subject: z.string().max(80).optional(), analysis: VideoAnalysisSchema.optional() }).parse(req.body);
    const id = newId();
    db.prepare("INSERT INTO lessons (id, title, subject, status, analysis, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, b.title, b.subject ?? null, b.analysis ? "summarized" : "to-review", b.analysis ? JSON.stringify(b.analysis) : null, nowIso());
    if (b.analysis) for (const c of b.analysis.keyConcepts.slice(0, 20)) upsertTopic(db, c, b.subject);
    res.json({ id });
  });
  r.patch("/lessons/:id", (req, res) => {
    // "reviewed" means the student reviewed it in Sentrix; it is not a platform completion status.
    const b = z.object({ status: z.enum(["to-review", "summarized", "reviewed", "needs-practice"]) }).parse(req.body);
    db.prepare("UPDATE lessons SET status = ?, reviewed_at = CASE WHEN ? = 'reviewed' THEN ? ELSE reviewed_at END WHERE id = ?").run(b.status, b.status, nowIso(), req.params.id);
    res.json({ ok: true });
  });
  r.delete("/lessons/:id", (req, res) => { db.prepare("DELETE FROM lessons WHERE id = ?").run(req.params.id); res.json({ ok: true }); });

  r.get("/catchup/dashboard", (_req, res) => {
    const count = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
    res.json({
      lessonsTotal: count("SELECT COUNT(*) n FROM lessons"),
      lessonsReviewed: count("SELECT COUNT(*) n FROM lessons WHERE status = 'reviewed'"),
      notesCreated: count("SELECT COUNT(*) n FROM notes"),
      topicsUnderstood: count("SELECT COUNT(*) n FROM topics WHERE attempts >= 3 AND correct * 1.0 / attempts >= 0.8"),
      topicsNeedingPractice: db.prepare("SELECT name, attempts, correct FROM topics WHERE attempts > 0 AND correct * 1.0 / attempts < 0.7 ORDER BY correct * 1.0 / attempts LIMIT 10").all(),
    });
  });
  return r;
}

export function upsertTopic(db: AppContext["db"], name: string, subject?: string | null) {
  db.prepare("INSERT INTO topics (id, name, subject) VALUES (?, ?, ?) ON CONFLICT(name) DO NOTHING").run(newId(), name.slice(0, 120), subject ?? null);
}

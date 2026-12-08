import { Router } from "express";
import { z } from "zod";
import {
  RewriteRequestSchema, WriteCheckRequestSchema, WriteSuggestionSchema, WriterGenerateRequestSchema, checkTextLocally, wordDiff,
} from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, HttpError, openSse, parseBody, publicMessage } from "../lib/http";
import { newId } from "../lib/crypto";
import { nowIso } from "../db";

const PROFILE_GUIDE: Record<string, string> = {
  natural: "natural, everyday writing", simple: "simple English with short sentences", advanced: "rich but precise vocabulary",
  academic: "formal academic register", professional: "clear professional tone", concise: "as concise as possible",
};

const ACTION_GUIDE: Record<string, string> = {
  rewrite: "Rewrite it with better flow and clarity, keeping the meaning.",
  shorten: "Make it noticeably shorter while keeping every important point.",
  expand: "Expand it with more detail and explanation, without inventing facts. Mark any place where the writer should add a specific fact or source as [add detail].",
  simplify: "Simplify the wording for an easier reading level.",
  "improve-vocabulary": "Improve word choice; prefer precise words over fancy ones.",
  "more-professional": "Make it more professional and polished.",
  clarity: "Improve clarity: fix ambiguous or unclear sentences.",
  "fix-grammar": "Fix only spelling, grammar and punctuation. Change nothing else.",
  summarize: "Summarize it.",
  "change-tone": "Rewrite it in the requested tone.",
  humanize: "Refine it so it reads naturally: vary sentence length and structure, remove filler and stock phrases (\"in today's world\", \"delve\", \"it is important to note\"), replace awkward or robotic wording with plain expressions, and smooth transitions. Keep the writer's voice, meaning and all facts.",
  "improve-transitions": "Improve the transitions between sentences and paragraphs.",
  "generate-introduction": "Write an introduction paragraph for this text.",
  "generate-conclusion": "Write a conclusion paragraph for this text.",
};

const RewriteResultSchema = z.object({
  text: z.string(),
  changes: z.array(z.object({ what: z.string(), why: z.string() })),
  meaningChanged: z.boolean(),
  meaningNote: z.string().nullable(),
  detectedTone: z.string().nullable(),
});

export function writeRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  /** Instant local checks — no AI, nothing leaves the machine. */
  r.post("/write/local", (req, res) => {
    const { text } = z.object({ text: z.string().max(50_000) }).parse(req.body);
    res.json({ suggestions: checkTextLocally(text) });
  });

  /** Deeper AI check. Only runs when the user requests it or enabled "while typing". */
  r.post("/write/check", ctx.limits.ai, asyncHandler(async (req, res) => {
    const body = parseBody(WriteCheckRequestSchema, req);
    const { data, model } = await ctx.ai.completeJSON("write-check", "write", z.object({ suggestions: z.array(WriteSuggestionSchema), tone: z.string(), readability: z.string() }), {
      system: `You are Sentrix Write, a careful copy editor. Find real problems only: spelling, grammar, punctuation, capitalization, subject-verb agreement, fragments, run-ons, wrong word usage, awkward or unclear sentences, redundancy, and weak word choice. Target style: ${PROFILE_GUIDE[body.profile]}.${body.customInstructions ? ` Writer's instructions: ${body.customInstructions}` : ""}
"original" must be an exact substring of the text (short: the smallest span that needs changing). "start" is its character offset. Do not rewrite text that is already correct. Keep explanations to one sentence.
JSON shape: {"suggestions":[{"kind":"spelling"|"grammar"|"punctuation"|"capitalization"|"clarity"|"style"|"word-choice"|"repetition"|"tone","original":string,"replacement":string,"explanation":string,"start":number}],"tone":string,"readability":string}`,
      messages: [{ role: "user", content: body.text }],
      effort: "low",
    });
    // Re-anchor offsets to the actual text and drop anything that isn't really there.
    const suggestions = data.suggestions.flatMap((s) => {
      if (!s.original || s.original === s.replacement) return [];
      const near = body.text.indexOf(s.original, Math.max(0, s.start - 40));
      const start = near !== -1 ? near : body.text.indexOf(s.original);
      return start === -1 ? [] : [{ ...s, start, end: start + s.original.length }];
    });
    res.json({ suggestions, tone: data.tone, readability: data.readability, model });
  }));

  /** Auto-answer for study questions: determine the correct answer from options. */
  r.post("/write/answer", ctx.limits.ai, asyncHandler(async (req, res) => {
    const body = z.object({ question: z.string().max(5_000), options: z.array(z.string().max(500)) }).parse(req.body);
    if (body.options.length < 2) throw new HttpError(400, "Need at least 2 options", "invalid_input");

    // Check if API key is provided in header (for bookmarklet usage)
    const apiKeyHeader = (req.headers["x-anthropic-key"] || req.headers["x-api-key"]) as string | undefined;
    const aiProvider = apiKeyHeader ? ctx.ai.withApiKey?.(apiKeyHeader) || ctx.ai : ctx.ai;

    const { data, model } = await aiProvider.completeJSON("write-answer", "write", z.object({ answer: z.string(), explanation: z.string() }), {
      system: `You are a study tutor. Given a question and multiple choice options, identify which option is the correct answer. Return the exact answer text.
JSON shape: {"answer":string,"explanation":string}`,
      messages: [{ role: "user", content: `Question: ${body.question}\n\nOptions:\n${body.options.map((o, i) => `${i + 1}. ${o}`).join("\n")}` }],
      effort: "low",
    });
    res.json({ answer: data.answer, model });
  }));

  r.post("/write/rewrite", ctx.limits.ai, asyncHandler(async (req, res) => {
    const body = parseBody(RewriteRequestSchema, req);
    if (body.action === "change-tone" && !body.tone) throw new HttpError(400, "Pick a tone.", "invalid_input");
    const style = body.style ? ` Style: ${body.style}.` : "";
    const tone = body.tone ? ` Tone: ${body.tone}.` : "";
    const { data, model } = await ctx.ai.completeJSON("write-rewrite", "write", RewriteResultSchema, {
      system: `You are Sentrix, a writing editor. ${ACTION_GUIDE[body.action]}${tone}${style}${body.customInstructions ? ` Writer's instructions: ${body.customInstructions}` : ""}
Never add facts, quotations, statistics or citations that are not in the original. If your edit changes the meaning in any way, set meaningChanged true and explain in meaningNote.
List the main changes (what + why), at most 8. detectedTone: the tone of the ORIGINAL text.
JSON shape: {"text":string,"changes":[{"what":string,"why":string}],"meaningChanged":boolean,"meaningNote":string|null,"detectedTone":string|null}`,
      messages: [{ role: "user", content: body.text }],
      effort: "medium",
    });
    res.json({ ...data, diff: ["generate-introduction", "generate-conclusion", "summarize"].includes(body.action) ? null : wordDiff(body.text, data.text), model });
  }));

  /** Sentrix Writer: outlines, essays, paragraphs (streamed). */
  r.post("/writer/generate", ctx.limits.ai, asyncHandler(async (req, res) => {
    const b = parseBody(WriterGenerateRequestSchema, req);
    const spec = [
      b.essayType && `Essay type: ${b.essayType}.`, b.paragraphType && `Paragraph type: ${b.paragraphType}.`,
      b.wordCount && `Target length: about ${b.wordCount} words.`, b.gradeLevel && `Reading/grade level: ${b.gradeLevel}.`,
      b.tone && `Tone: ${b.tone}.`, b.paragraphCount && `Paragraphs: ${b.paragraphCount}.`,
      b.mustInclude && `Must include these points: ${b.mustInclude}`, b.citationStyle !== "none" && `Cite provided sources in ${b.citationStyle.toUpperCase()} style.`,
    ].filter(Boolean).join("\n");
    const what = { outline: "a clear hierarchical outline (thesis, sections, supporting points, evidence to find)", essay: "a complete draft essay with an introduction, thesis, body paragraphs and conclusion", paragraph: "a single well-structured paragraph", thesis: "three alternative thesis statements with a one-line note on each" }[b.kind];
    const system = `You are Sentrix Writer, a writing coach that drafts ${what} in Markdown.
Accuracy rules: never invent quotations, statistics, studies or citations. Only cite sources the user provided. Where a claim needs evidence the user hasn't supplied, write [source needed]. End with a short "Review before submitting" checklist of claims to verify.
Write like a thoughtful person: varied sentences, concrete language, no filler.`;
    const user = [`Assignment/topic:\n${b.prompt}`, spec, b.notes && `My notes:\n${b.notes}`, b.sources && `Sources I provided:\n${b.sources}`].filter(Boolean).join("\n\n");
    const abort = new AbortController();
    res.on("close", () => abort.abort());
    const sse = openSse(res);
    try {
      for await (const ev of ctx.ai.stream("writer", "write", { system, messages: [{ role: "user", content: user }], signal: abort.signal, effort: "medium", maxTokens: 32000 })) {
        if (ev.type === "text") sse.send("delta", { text: ev.text });
        else if (ev.type === "done") sse.send("done", { model: ev.model });
      }
    } catch (err) {
      if (!abort.signal.aborted) sse.send("error", { message: publicMessage(err) });
    }
    sse.end();
  }));

  // Documents + revision history for the Writer workspace.
  const DocSchema = z.object({ title: z.string().trim().min(1).max(200), body: z.string().max(500_000), instructions: z.string().max(20_000).optional() });
  r.get("/documents", (_req, res) => res.json(db.prepare("SELECT id, title, updated_at, length(body) AS size FROM documents ORDER BY updated_at DESC").all()));
  r.get("/documents/:id", (req, res) => {
    const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.id);
    if (!doc) throw new HttpError(404, "Document not found", "not_found");
    res.json({ ...doc, revisions: db.prepare("SELECT id, label, created_at, length(body) AS size FROM revisions WHERE document_id = ? ORDER BY created_at DESC LIMIT 50").all(req.params.id) });
  });
  r.post("/documents", (req, res) => {
    const d = DocSchema.parse(req.body);
    const id = newId();
    db.prepare("INSERT INTO documents (id, title, body, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, d.title, d.body, d.instructions ?? null, nowIso(), nowIso());
    res.json({ id });
  });
  r.put("/documents/:id", (req, res) => {
    const d = DocSchema.extend({ revisionLabel: z.string().max(80).optional() }).parse(req.body);
    const prev = db.prepare("SELECT body FROM documents WHERE id = ?").get(req.params.id) as { body: string } | undefined;
    if (!prev) throw new HttpError(404, "Document not found", "not_found");
    if (d.revisionLabel && prev.body !== d.body) {
      db.prepare("INSERT INTO revisions (id, document_id, body, label, created_at) VALUES (?, ?, ?, ?, ?)").run(newId(), req.params.id, prev.body, d.revisionLabel, nowIso());
    }
    db.prepare("UPDATE documents SET title = ?, body = ?, instructions = ?, updated_at = ? WHERE id = ?").run(d.title, d.body, d.instructions ?? null, nowIso(), req.params.id);
    res.json({ ok: true });
  });
  r.get("/documents/:id/revisions/:rev", (req, res) => {
    const rev = db.prepare("SELECT * FROM revisions WHERE id = ? AND document_id = ?").get(req.params.rev, req.params.id);
    if (!rev) throw new HttpError(404, "Revision not found", "not_found");
    res.json(rev);
  });
  r.delete("/documents/:id", (req, res) => { db.prepare("DELETE FROM documents WHERE id = ?").run(req.params.id); res.json({ ok: true }); });
  return r;
}

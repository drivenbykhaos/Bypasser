import { Router } from "express";
import { TranslateRequestSchema, TranslateResultSchema, languageName } from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, parseBody } from "../lib/http";

export function translateRoutes(ctx: AppContext) {
  const r = Router();
  r.post("/translate", ctx.limits.ai, asyncHandler(async (req, res) => {
    const b = parseBody(TranslateRequestSchema, req);
    const from = b.source === "auto" ? "Detect the source language" : `Source language: ${languageName(b.source)}`;
    const { data, model } = await ctx.ai.completeJSON("translate", "translate", TranslateResultSchema, {
      system: `You are Sentrix Translate. ${from}. Translate into ${languageName(b.target)} with a ${b.style} style.
Translate meaning and intent, not word by word. Keep formatting (line breaks, lists, headings, Markdown) and tone. Keep names, code and URLs unchanged.
List any phrase whose translation is uncertain or ambiguous in "uncertain" with a short note. ${b.explainPhrases ? "Explain idioms, slang or culturally specific phrases in \"phraseNotes\"." : "Leave phraseNotes empty."}
"detectedSource" is the ISO 639-1 code (use zh-Hans / zh-Hant for Chinese).
JSON shape: {"detectedSource":string,"translation":string,"uncertain":[{"phrase":string,"note":string}],"phraseNotes":[{"phrase":string,"meaning":string}]}`,
      messages: [{ role: "user", content: b.text }],
      effort: "low",
      maxTokens: 16000,
    });
    res.json({ ...data, model });
  }));
  return r;
}

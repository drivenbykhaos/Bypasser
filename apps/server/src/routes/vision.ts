import { Router } from "express";
import { SideViewResultSchema, VisionRequestSchema, detectPlatformFromUrl, detectPlatformFromText, getPlatform, languageName, looksLikeAssessment } from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, HttpError, parseBody } from "../lib/http";

const SHAPE = `{
  "detectedText": string (all legible text, in reading order),
  "contentSummary": string (one sentence: what is on screen),
  "questionType": "multiple-choice"|"true-false"|"math"|"science"|"reading-comprehension"|"vocabulary"|"graph"|"diagram"|"short-answer"|"essay"|"general"|"none",
  "question": string|null,
  "choices": [{"label": string, "text": string}],
  "answer": string|null,
  "answerChoiceLabel": string|null,
  "confidence": "high"|"medium"|"low",
  "shortExplanation": string,
  "steps": string[],
  "concepts": string[],
  "example": string|null,
  "brainstorm": string[],
  "translation": {"sourceLanguage": string, "targetLanguage": string, "text": string}|null,
  "warnings": string[]
}`;

export function visionRoutes(ctx: AppContext) {
  const r = Router();
  r.post("/vision/analyze", ctx.limits.ai, asyncHandler(async (req, res) => {
    const body = parseBody(VisionRequestSchema, req);
    const settings = ctx.settings.get();
    const urlPlatform = body.pageUrl ? detectPlatformFromUrl(body.pageUrl) : null;
    if (urlPlatform?.policy === "excluded" || (urlPlatform && settings.disabledPlatforms.includes(urlPlatform.id))) {
      throw new HttpError(403, `Sentrix is turned off on ${urlPlatform.name}.`, "platform_excluded");
    }

    const depth = { compact: "Keep shortExplanation to one sentence; steps may be empty.", standard: "shortExplanation: 2-3 sentences; up to 4 steps.", detailed: "Give full step-by-step reasoning (steps), supporting concepts, and a worked example." }[body.sideViewMode];
    const target = body.targetLanguage ?? settings.translate.targetLanguage;
    const task = body.task === "translate"
      ? `Focus on translation: put the full translation of all visible text into ${languageName(target)} in "translation". Set questionType to "none" unless a question is obvious.`
      : body.task === "teach"
        ? "Teach-first: explain the concept and the reasoning method in steps, but set answer and answerChoiceLabel to null."
        : `If the visible text is not in ${languageName(target)}, also fill "translation" into ${languageName(target)}; otherwise null.`;

    const system = `You are Sentrix Lens, a visual study assistant. Analyse the screenshot the user captured.
Rules:
- Describe only what is visible. If text is cut off or unreadable, say so in "warnings" and lower confidence. Never guess hidden content.
- For multiple-choice/true-false: list every choice with its label, pick the best-supported answer, and explain why it is right and why the closest distractor is wrong.
- For math: solve step by step and verify the result.
- For short-answer or essay prompts: do NOT write the response. Set answer to null and give "brainstorm" ideas and an outline so the student can write their own.
- For graphs/diagrams: read axes, labels and trends before concluding.
- Sentrix never clicks or submits anything; do not suggest that it will.
${depth}
${task}
JSON shape:
${SHAPE}`;

    const { data, model } = await ctx.ai.completeJSON("vision", "vision", SideViewResultSchema, {
      system,
      messages: [{ role: "user", content: `Analyse this screenshot.${body.pageUrl ? ` Page URL: ${body.pageUrl}` : ""}`, images: [body.image] }],
      effort: body.sideViewMode === "detailed" ? "high" : "medium",
      maxTokens: 16000,
    }, body.model);

    const platform = urlPlatform && urlPlatform.id !== "generic" ? urlPlatform : detectPlatformFromText(data.detectedText);
    if (platform.policy === "excluded") {
      // A secure test environment was recognised inside the screenshot: discard the analysis.
      throw new HttpError(403, `This looks like ${platform.name}. Sentrix does not run in secure testing environments.`, "platform_excluded");
    }
    const assessment = platform.policy === "assessment-sensitive" && looksLikeAssessment(data.detectedText);
    const teachFirst = settings.teachFirstOnAssessments && (assessment || body.task === "teach");
    res.json({
      result: data,
      model,
      platform: { id: platform.id, name: platform.name, policy: platform.policy, notes: getPlatform(platform.id).notes },
      assessmentDetected: assessment,
      teachFirst,
    });
  }));
  return r;
}

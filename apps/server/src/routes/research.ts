import { Router } from "express";
import { ResearchRequestSchema } from "@sentrix/shared";
import type { AppContext } from "../app";
import { asyncHandler, openSse, parseBody, publicMessage } from "../lib/http";

export function researchRoutes(ctx: AppContext) {
  const r = Router();
  r.post("/research", ctx.limits.ai, asyncHandler(async (req, res) => {
    const b = parseBody(ResearchRequestSchema, req);
    // Resolve before opening the stream so configuration errors return a normal JSON error.
    ctx.ai.resolve("research");
    const system = `You are Sentrix Research. Use web search to answer with real sources.
Structure the answer in Markdown with these sections:
## Findings — facts drawn from sources (these will carry citations).
## Explanation — your own synthesis, clearly marked as AI explanation, not sourced fact.
## Where sources disagree — if they do.
${b.outline ? "## Research outline — a hierarchical outline for a paper on this topic." : ""}
Never invent sources, quotations or statistics. If search finds little, say so.`;
    const abort = new AbortController();
    res.on("close", () => abort.abort());
    const sse = openSse(res);
    try {
      for await (const ev of ctx.ai.stream("research", "research", { system, messages: [{ role: "user", content: b.query }], webSearch: true, signal: abort.signal, effort: b.depth === "thorough" ? "high" : "medium", maxTokens: 32000 })) {
        if (ev.type === "text") sse.send("delta", { text: ev.text });
        else if (ev.type === "status") sse.send("status", { message: ev.message });
        else sse.send("done", { model: ev.model, citations: ev.citations });
      }
    } catch (err) {
      if (!abort.signal.aborted) sse.send("error", { message: publicMessage(err) });
    }
    sse.end();
  }));
  return r;
}

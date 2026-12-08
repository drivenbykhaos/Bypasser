import type { NextFunction, Request, Response, RequestHandler } from "express";
import type { z, ZodIssue } from "zod";
import { ProviderError } from "../ai/types";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = "error") { super(message); }
}

export const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };

export function parseBody<T extends z.ZodTypeAny>(schema: T, req: Request): z.infer<T> {
  return schema.parse(req.body ?? {});
}

/** Server-Sent Events writer for streamed AI responses. */
export function openSse(res: Response) {
  res.status(200).set({
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  res.flushHeaders();
  return {
    send(event: string, data: unknown) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); },
    end() { res.end(); },
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) {
    // Mid-stream failure: report through SSE if possible.
    try { res.write(`event: error\ndata: ${JSON.stringify({ message: publicMessage(err) })}\n\n`); res.end(); } catch { /* socket gone */ }
    return;
  }
  if (isZodError(err)) {
    return res.status(400).json({ error: { code: "invalid_input", message: "Some fields are invalid.", issues: err.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })) } });
  }
  if (err instanceof HttpError || err instanceof ProviderError) {
    return res.status(err.status === 499 ? 400 : err.status).json({ error: { code: err.code, message: err.message } });
  }
  if ((err as { type?: string })?.type === "entity.too.large") return res.status(413).json({ error: { code: "too_large", message: "That upload is too large." } });
  if ((err as { type?: string })?.type === "entity.parse.failed") return res.status(400).json({ error: { code: "bad_json", message: "Malformed JSON." } });
  console.error("[sentrix] unexpected error:", err instanceof Error ? err.stack : err);
  res.status(500).json({ error: { code: "internal", message: "Something went wrong on our side." } });
}

export function publicMessage(err: unknown): string {
  if (err instanceof HttpError || err instanceof ProviderError) return err.message;
  return "Something went wrong while generating the response.";
}

/** Duck-typed so it works even if several zod copies are installed (workspace packages). */
function isZodError(err: unknown): err is { issues: ZodIssue[] } {
  return !!err && typeof err === "object" && (err as { name?: string }).name === "ZodError" && Array.isArray((err as { issues?: unknown }).issues);
}

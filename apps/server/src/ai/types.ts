import type { ProviderId } from "@sentrix/shared";

export interface AIMessage { role: "user" | "assistant"; content: string; images?: string[] }
export interface Citation { url: string; title: string | null; citedText: string }
export interface AIRequest {
  model: string;
  system: string;
  messages: AIMessage[];
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
  webSearch?: boolean;
  signal?: AbortSignal;
}
export type AIStreamEvent =
  | { type: "text"; text: string }
  | { type: "status"; message: string }
  | { type: "done"; usage: { input: number; output: number }; stopReason: string | null; citations: Citation[]; model: string };

export interface AIProvider {
  id: ProviderId;
  label: string;
  isConfigured(): boolean;
  stream(req: AIRequest): AsyncGenerator<AIStreamEvent>;
}

export class ProviderError extends Error {
  constructor(message: string, public status = 502, public code = "provider_error") { super(message); }
}

export function parseDataUrl(dataUrl: string): { mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: string } {
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new ProviderError("Unsupported image format", 400, "bad_image");
  return { mediaType: m[1] as "image/png", data: m[2] };
}

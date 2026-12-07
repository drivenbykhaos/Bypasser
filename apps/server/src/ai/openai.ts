import type { ProviderId } from "@sentrix/shared";
import type { AIProvider, AIRequest, AIStreamEvent } from "./types";
import { ProviderError } from "./types";

/**
 * OpenAI Chat Completions (also works with OpenAI-compatible servers such as Ollama, LM Studio,
 * OpenRouter or Groq through a custom base URL).
 */
export class OpenAIProvider implements AIProvider {
  label: string;
  constructor(public id: ProviderId, private getKey: () => string | null, private getBaseUrl: () => string) {
    this.label = id === "openai" ? "OpenAI" : "OpenAI-compatible";
  }
  isConfigured() {
    // Local OpenAI-compatible servers (e.g. Ollama) may not need a key.
    return this.id === "openai" ? !!this.getKey() : !!this.getBaseUrl();
  }

  async *stream(req: AIRequest): AsyncGenerator<AIStreamEvent> {
    if (!this.isConfigured()) throw new ProviderError(`${this.label} is not configured`, 503, "not_configured");
    if (req.webSearch) throw new ProviderError("Live web research needs a provider with built-in web search (Anthropic).", 400, "unsupported");
    const key = this.getKey();
    const base = (this.getBaseUrl() || "https://api.openai.com/v1").replace(/\/$/, "");
    const body = {
      model: req.model,
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: req.maxTokens ?? 8000,
      messages: [
        { role: "system", content: req.system },
        ...req.messages.map((m) => ({
          role: m.role,
          content: m.images?.length
            ? [{ type: "text", text: m.content }, ...m.images.map((url) => ({ type: "image_url", image_url: { url } }))]
            : m.content,
        })),
      ],
    };
    let res: Response;
    try {
      res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify(body),
        signal: req.signal,
      });
    } catch {
      throw new ProviderError(`Could not reach ${this.label}.`, 502, "network");
    }
    if (!res.ok || !res.body) {
      const status = res.status === 401 ? 401 : res.status === 429 ? 429 : 502;
      throw new ProviderError(`${this.label} returned HTTP ${res.status}`, status, status === 401 ? "auth" : "provider_error");
    }
    let input = 0, output = 0, stopReason: string | null = null, buffer = "";
    const decoder = new TextDecoder();
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const json = JSON.parse(data);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) yield { type: "text", text: delta };
          if (json.choices?.[0]?.finish_reason) stopReason = json.choices[0].finish_reason;
          if (json.usage) { input = json.usage.prompt_tokens ?? 0; output = json.usage.completion_tokens ?? 0; }
        } catch { /* ignore keep-alive or partial lines */ }
      }
    }
    yield { type: "done", usage: { input, output }, stopReason, citations: [], model: req.model };
  }
}

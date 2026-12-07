import Anthropic from "@anthropic-ai/sdk";
import type { AIProvider, AIRequest, AIStreamEvent, Citation } from "./types";
import { ProviderError, parseDataUrl } from "./types";

/** Models that support the server-side refusal fallback (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

export class AnthropicProvider implements AIProvider {
  id = "anthropic" as const;
  label = "Anthropic Claude";
  constructor(private getKey: () => string | null) {}
  isConfigured() { return !!this.getKey(); }

  async *stream(req: AIRequest): AsyncGenerator<AIStreamEvent> {
    const apiKey = this.getKey();
    if (!apiKey) throw new ProviderError("Anthropic API key is not configured", 503, "not_configured");
    const client = new Anthropic({ apiKey, maxRetries: 2 });

    const messages: Anthropic.Beta.BetaMessageParam[] = req.messages.map((m) => ({
      role: m.role,
      content: [
        ...(m.images ?? []).map((img) => {
          const { mediaType, data } = parseDataUrl(img);
          return { type: "image" as const, source: { type: "base64" as const, media_type: mediaType, data } };
        }),
        { type: "text" as const, text: m.content || "(no text)" },
      ],
    }));

    const useFallbacks = FALLBACK_MODELS.has(req.model);
    const citations: Citation[] = [];
    let input = 0, output = 0, stopReason: string | null = null;

    try {
      // Server tools (web search) can pause a long turn; continue it up to 3 times.
      for (let round = 0; round < 3; round++) {
        const stream = client.beta.messages.stream(
          {
            model: req.model,
            max_tokens: req.maxTokens ?? 16000,
            system: req.system,
            messages,
            output_config: { effort: req.effort ?? "medium" },
            ...(req.webSearch ? { tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 6 }] } : {}),
            ...(useFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
          } as Anthropic.Beta.MessageCreateParamsStreaming,
          { signal: req.signal },
        );
        for await (const ev of stream) {
          if (ev.type === "content_block_delta") {
            if (ev.delta.type === "text_delta") yield { type: "text", text: ev.delta.text };
          } else if (ev.type === "content_block_start" && ev.content_block.type === "server_tool_use") {
            yield { type: "status", message: "Searching the web…" };
          }
        }
        const final = await stream.finalMessage();
        input += final.usage.input_tokens;
        output += final.usage.output_tokens;
        stopReason = final.stop_reason;
        for (const block of final.content) {
          if (block.type === "text" && block.citations) {
            for (const c of block.citations) {
              if (c.type === "web_search_result_location" && !citations.some((x) => x.url === c.url && x.citedText === c.cited_text)) {
                citations.push({ url: c.url, title: c.title, citedText: c.cited_text });
              }
            }
          }
        }
        if (final.stop_reason !== "pause_turn") break;
        messages.push({ role: "assistant", content: final.content as Anthropic.Beta.BetaContentBlockParam[] });
      }
    } catch (err) {
      throw mapAnthropicError(err);
    }

    if (stopReason === "refusal") yield { type: "text", text: "\n\n_The model declined to continue this response._" };
    yield { type: "done", usage: { input, output }, stopReason, citations, model: req.model };
  }
}

function mapAnthropicError(err: unknown): Error {
  if (err instanceof Anthropic.AuthenticationError) return new ProviderError("The Anthropic API key was rejected. Check it in Command Center.", 401, "auth");
  if (err instanceof Anthropic.RateLimitError) return new ProviderError("Anthropic rate limit reached. Try again shortly.", 429, "rate_limited");
  if (err instanceof Anthropic.BadRequestError) return new ProviderError(`Anthropic rejected the request: ${err.message}`, 400, "bad_request");
  if (err instanceof Anthropic.APIUserAbortError) return new ProviderError("Request cancelled", 499, "aborted");
  if (err instanceof Anthropic.APIConnectionError) return new ProviderError("Could not reach Anthropic. Check your connection.", 502, "network");
  if (err instanceof Anthropic.APIError) return new ProviderError(`Anthropic error: ${err.message}`, 502, "provider_error");
  return err instanceof Error ? err : new Error(String(err));
}

import type { z } from "zod";
import {
  BASE_SYSTEM_PROMPT, MODEL_CATALOG, PERSONALITIES, getMode, matchSkills,
  type Capability, type ModelInfo, type ProviderId, type SentrixMode, type Settings,
} from "@sentrix/shared";
import type { DB } from "../db";
import { nowIso } from "../db";
import { AnthropicProvider } from "./anthropic";
import { OpenAIProvider } from "./openai";
import type { AIProvider, AIRequest, AIStreamEvent, Citation } from "./types";
import { ProviderError } from "./types";

export interface ResolvedModel { provider: AIProvider; model: ModelInfo }

export interface KeySource { get(name: "anthropic" | "openai" | "openai-compatible"): string | null }

export class AIService {
  readonly providers: Record<ProviderId, AIProvider>;
  constructor(private db: DB, keys: KeySource, private getSettings: () => Settings) {
    this.providers = {
      anthropic: new AnthropicProvider(() => keys.get("anthropic")),
      openai: new OpenAIProvider("openai", () => keys.get("openai"), () => ""),
      "openai-compatible": new OpenAIProvider("openai-compatible", () => keys.get("openai-compatible"), () => this.getSettings().openaiBaseUrl),
    };
  }

  /** Every model Sentrix knows about, including user-defined OpenAI-compatible models. */
  catalog(): ModelInfo[] {
    const custom = this.getSettings().openaiCompatibleModels.map<ModelInfo>((id) => ({
      id, provider: "openai-compatible", label: `${id} (custom)`, capabilities: ["general", "summarize", "translate", "write"], tier: 1, supportsVision: false,
    }));
    return [...MODEL_CATALOG, ...custom];
  }

  available(m: ModelInfo) { return this.providers[m.provider].isConfigured(); }

  resolve(capability: Capability, requested?: string): ResolvedModel {
    const settings = this.getSettings();
    const catalog = this.catalog();
    const pick = (id: string | undefined) => {
      const m = catalog.find((x) => x.id === id);
      return m && this.available(m) ? m : undefined;
    };
    let model: ModelInfo | undefined;
    if (requested && requested !== "auto") {
      model = pick(requested);
      if (!model) throw new ProviderError(`Model "${requested}" is not available. Add its provider key in Command Center.`, 503, "not_configured");
      if (capability === "vision" && !model.supportsVision) throw new ProviderError(`${model.label} cannot read images. Choose a vision model.`, 400, "unsupported");
    } else {
      model = (settings.autoRouting ? pick(settings.routing[capability]) : undefined)
        ?? catalog.filter((m) => this.available(m) && m.capabilities.includes(capability)).sort((a, b) => (capability === "reasoning" || capability === "research" ? b.tier - a.tier : a.tier - b.tier))[0];
    }
    if (!model) throw new ProviderError("No AI provider is configured. Add an API key in Command Center → AI Providers.", 503, "not_configured");
    if (capability === "research" && !model.supportsWebSearch) {
      const alt = catalog.find((m) => m.supportsWebSearch && this.available(m));
      if (!alt) throw new ProviderError("Research with live sources needs an Anthropic key (web search).", 503, "not_configured");
      model = alt;
    }
    return { provider: this.providers[model.provider], model };
  }

  async *stream(feature: string, capability: Capability, req: Omit<AIRequest, "model">, requested?: string): AsyncGenerator<AIStreamEvent> {
    const { provider, model } = this.resolve(capability, requested);
    for await (const ev of provider.stream({ ...req, model: model.id })) {
      if (ev.type === "done") this.recordUsage(provider.id, model.id, feature, ev.usage);
      yield ev;
    }
  }

  async complete(feature: string, capability: Capability, req: Omit<AIRequest, "model">, requested?: string): Promise<{ text: string; citations: Citation[]; model: string }> {
    let text = "", citations: Citation[] = [], model = "";
    for await (const ev of this.stream(feature, capability, req, requested)) {
      if (ev.type === "text") text += ev.text;
      if (ev.type === "done") { citations = ev.citations; model = ev.model; }
    }
    return { text, citations, model };
  }

  /** Ask for JSON, validate with zod, and retry once with the validation error if needed. */
  async completeJSON<T extends z.ZodTypeAny>(feature: string, capability: Capability, schema: T, req: Omit<AIRequest, "model">, requested?: string): Promise<{ data: z.infer<T>; model: string }> {
    const system = `${req.system}\n\nRespond with a single JSON object only. No markdown fences, no commentary.`;
    let messages = req.messages;
    for (let attempt = 0; attempt < 2; attempt++) {
      const { text, model } = await this.complete(feature, capability, { ...req, system, messages }, requested);
      const parsed = schema.safeParse(extractJson(text));
      if (parsed.success) return { data: parsed.data, model };
      messages = [...req.messages, { role: "assistant", content: text.slice(0, 20_000) }, { role: "user", content: `That JSON did not match the required shape: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}. Reply again with the corrected JSON object only.` }];
    }
    throw new ProviderError("The AI returned a response Sentrix could not read. Please try again.", 502, "bad_output");
  }

  recordUsage(provider: string, model: string, feature: string, usage: { input: number; output: number }) {
    this.db.prepare("INSERT INTO usage (provider, model, feature, input_tokens, output_tokens, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(provider, model, feature, usage.input, usage.output, nowIso());
  }

  /** The assistant's system prompt: base rules + personality + mode + matched skills + user context. */
  buildSystemPrompt(opts: { mode: SentrixMode; personality?: string; userText?: string; memory?: string[] }): string {
    const s = this.getSettings();
    const personality = PERSONALITIES.find((p) => p.id === (opts.personality ?? s.personality));
    const skills = opts.userText ? matchSkills(opts.userText, s.enabledSkills) : [];
    const parts = [BASE_SYSTEM_PROMPT, `Personality: ${personality?.prompt ?? ""}`, getMode(opts.mode).guidance];
    if (skills.length) parts.push(`Active skills:\n${skills.map((k) => `- ${k.name}: ${k.prompt}`).join("\n")}`);
    if (s.learningPreferences) parts.push(`Learning preferences: ${s.learningPreferences}`);
    if (s.currentAssignment) parts.push(`Current assignment context: ${s.currentAssignment}`);
    if (s.customInstructions) parts.push(`User's custom instructions: ${s.customInstructions}`);
    if (opts.memory?.length) parts.push(`Things the user asked you to remember:\n${opts.memory.map((m) => `- ${m}`).join("\n")}`);
    return parts.join("\n\n");
  }
}

export function extractJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(cleaned); } catch { /* fall through */ }
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

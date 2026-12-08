export type ProviderId = "anthropic" | "openai" | "openai-compatible";

/** What a request needs. The router maps a capability to a model. */
export type Capability = "general" | "reasoning" | "vision" | "summarize" | "translate" | "write" | "research";

export interface ModelInfo {
  id: string;
  provider: ProviderId;
  label: string;
  capabilities: Capability[];
  /** Relative cost tier used by the auto-router (1 = cheapest). */
  tier: 1 | 2 | 3;
  supportsVision: boolean;
  supportsWebSearch?: boolean;
}

export const MODEL_CATALOG: ModelInfo[] = [
  {
    id: "claude-opus-5-5",
    provider: "anthropic",
    label: "Claude Opus 5.5",
    capabilities: ["general", "reasoning", "vision", "summarize", "translate", "write", "research"],
    tier: 3,
    supportsVision: true,
    supportsWebSearch: true,
  },
  {
    id: "claude-sonnet-5-5",
    provider: "anthropic",
    label: "Claude Sonnet 5.5",
    capabilities: ["general", "reasoning", "vision", "summarize", "translate", "write", "research"],
    tier: 2,
    supportsVision: true,
    supportsWebSearch: true,
  },
  {
    id: "claude-haiku-5-5",
    provider: "anthropic",
    label: "Claude Haiku 5.5",
    capabilities: ["general", "vision", "summarize", "translate", "write"],
    tier: 1,
    supportsVision: true,
  },
  {
    id: "gpt-4o",
    provider: "openai",
    label: "OpenAI GPT-4o",
    capabilities: ["general", "vision", "summarize", "translate", "write"],
    tier: 2,
    supportsVision: true,
  },
  {
    id: "gpt-4o-mini",
    provider: "openai",
    label: "OpenAI GPT-4o mini",
    capabilities: ["general", "vision", "summarize", "translate", "write"],
    tier: 1,
    supportsVision: true,
  },
];

/** Default automatic routing: which model handles which capability. Users can override each row. */
export const DEFAULT_ROUTING: Record<Capability, string> = {
  general: "claude-sonnet-5-5",
  reasoning: "claude-opus-5-5",
  vision: "claude-opus-5-5",
  summarize: "claude-sonnet-5-5",
  translate: "claude-sonnet-5-5",
  write: "claude-sonnet-5-5",
  research: "claude-opus-5-5",
};

export const CAPABILITY_LABELS: Record<Capability, string> = {
  general: "Everyday questions",
  reasoning: "Hard problems & math",
  vision: "Screenshots & images",
  summarize: "Video & document summaries",
  translate: "Translation",
  write: "Writing tools",
  research: "Research with sources",
};

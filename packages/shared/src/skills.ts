import type { Capability } from "./models";

/**
 * Skills are modular capabilities. Each adds prompt guidance and routing hints.
 * New skills can be registered at runtime (see registerSkill) without touching the core.
 */
export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  capability: Capability;
  /** Keywords that suggest this skill for a user message. */
  triggers: RegExp[];
  prompt: string;
  builtIn: boolean;
}

const BUILT_IN: SkillDefinition[] = [
  { id: "math", name: "Math", description: "Step-by-step math with checked arithmetic.", capability: "reasoning", triggers: [/\b(solve|equation|integral|derivative|algebra|geometry|calculate|simplify|factor)\b/i, /[0-9]\s*[x×*/+\-^=]\s*[0-9a-z]/i], prompt: "Solve step by step. Show each transformation, verify the final result by substitution or estimation, and format math clearly.", builtIn: true },
  { id: "science", name: "Science", description: "Concepts, diagrams and lab reasoning.", capability: "reasoning", triggers: [/\b(cell|atom|molecule|force|energy|photosynthesis|reaction|ecosystem|velocity|genetics)\b/i], prompt: "Explain the underlying scientific principle first, then apply it. Mention units.", builtIn: true },
  { id: "reading", name: "Reading", description: "Comprehension, evidence and vocabulary.", capability: "general", triggers: [/\b(passage|author|theme|main idea|infer|vocabulary|poem|chapter)\b/i], prompt: "Ground every claim in evidence from the passage and quote the relevant line.", builtIn: true },
  { id: "writing", name: "Writing", description: "Drafting, editing and feedback.", capability: "write", triggers: [/\b(essay|paragraph|thesis|rewrite|grammar|proofread|draft)\b/i], prompt: "Preserve the writer's voice. Explain why each suggested change helps.", builtIn: true },
  { id: "video", name: "Video summaries", description: "Notes and key moments from transcripts.", capability: "summarize", triggers: [/\b(video|lecture|transcript|captions)\b/i], prompt: "Only describe what is in the provided transcript. Say when information is missing.", builtIn: true },
  { id: "screen", name: "Screen recognition", description: "Reads screenshots, questions, charts and diagrams.", capability: "vision", triggers: [/\b(screenshot|screen|image|picture|diagram|graph|chart)\b/i], prompt: "Describe only what is visible. If text is unreadable, say so rather than guessing.", builtIn: true },
  { id: "research", name: "Research", description: "Sourced answers and outlines.", capability: "research", triggers: [/\b(research|sources?|cite|citation|compare|evidence)\b/i], prompt: "Separate what sources say from your own explanation. Never invent citations.", builtIn: true },
  { id: "translate", name: "Translation", description: "Context-aware translation.", capability: "translate", triggers: [/\b(translate|in (spanish|french|german|chinese|japanese|korean|arabic|hindi|portuguese))\b/i], prompt: "Translate meaning, not words. Flag idioms and uncertain phrases.", builtIn: true },
  { id: "flashcards", name: "Flashcards", description: "Turns material into study cards.", capability: "summarize", triggers: [/\b(flashcards?|quiz me|practice questions?)\b/i], prompt: "Make atomic cards: one fact per card, question on the front, concise answer on the back.", builtIn: true },
  { id: "planner", name: "Planner", description: "Assignments, deadlines and focus plans.", capability: "general", triggers: [/\b(plan|schedule|due|deadline|homework|organize)\b/i], prompt: "Produce a concrete, time-boxed plan.", builtIn: true },
];

const registry = new Map<string, SkillDefinition>(BUILT_IN.map((s) => [s.id, s]));

export function registerSkill(skill: Omit<SkillDefinition, "builtIn">): void {
  if (registry.get(skill.id)?.builtIn) throw new Error(`Cannot replace built-in skill "${skill.id}"`);
  registry.set(skill.id, { ...skill, builtIn: false });
}

export const listSkills = (): SkillDefinition[] => [...registry.values()];
export const getSkill = (id: string) => registry.get(id);

/** Pick the skills whose triggers match a message, limited to enabled ids. */
export function matchSkills(message: string, enabled?: string[]): SkillDefinition[] {
  return listSkills().filter((s) => (!enabled || enabled.includes(s.id)) && s.triggers.some((t) => t.test(message)));
}

export type SentrixMode = "study" | "focus" | "research" | "desktop" | "creative";

export interface ModeDefinition {
  id: SentrixMode;
  name: string;
  tagline: string;
  /** Skill ids that are emphasised in this mode. */
  skills: string[];
  /** Extra system guidance appended to the assistant prompt. */
  guidance: string;
}

export const MODES: ModeDefinition[] = [
  {
    id: "study",
    name: "Study",
    tagline: "Tutoring, explanations and practice",
    skills: ["math", "science", "reading", "video", "flashcards"],
    guidance:
      "You are in Study mode. Teach: explain the reasoning, check understanding and offer a practice question when helpful.",
  },
  {
    id: "focus",
    name: "Focus",
    tagline: "Minimal interface, planning and deep work",
    skills: ["planner"],
    guidance: "You are in Focus mode. Be brief and action-oriented. Help the user plan and stay on task.",
  },
  {
    id: "research",
    name: "Research",
    tagline: "Sources, comparisons and outlines",
    skills: ["research", "writing"],
    guidance:
      "You are in Research mode. Separate sourced facts from your own explanation, and never invent citations, quotations or statistics.",
  },
  {
    id: "desktop",
    name: "Desktop",
    tagline: "Floating assistant and screen intelligence",
    skills: ["screen", "translate"],
    guidance: "You are in Desktop mode. Answers appear in a compact overlay: lead with the key point, keep it tight.",
  },
  {
    id: "creative",
    name: "Creative",
    tagline: "Brainstorming, writing and ideas",
    skills: ["writing"],
    guidance: "You are in Creative mode. Offer several distinct ideas and build on the user's own voice.",
  },
];

export const getMode = (id: SentrixMode): ModeDefinition => MODES.find((m) => m.id === id) ?? MODES[0];

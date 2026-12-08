/**
 * Educational platform recognition.
 *
 * Sentrix recognises platforms from a URL or from visible page text so it can tailor help.
 * It never integrates by bypassing a platform's security: support is screenshot-based or
 * through the user's own browser (extension) unless an official API exists.
 */
export type AssessmentPolicy =
  /** Practice/learning content: full SideView help. */
  | "learning"
  /** May host graded quizzes/tests: SideView is teach-first and never automates anything. */
  | "assessment-sensitive"
  /** Secure testing environments: Sentrix turns itself off entirely. */
  | "excluded";

export type IntegrationMethod = "screenshot" | "extension" | "official-api";

export interface PlatformDefinition {
  id: string;
  name: string;
  hostPatterns: string[];
  /** Words that identify the platform in OCR'd screenshots. */
  textSignals: string[];
  policy: AssessmentPolicy;
  integrations: IntegrationMethod[];
  notes: string;
}

export const PLATFORMS: PlatformDefinition[] = [
  { id: "kahoot", name: "Kahoot!", hostPatterns: ["kahoot.it", "kahoot.com"], textSignals: ["kahoot"], policy: "assessment-sensitive", integrations: ["screenshot", "extension"], notes: "Live games are timed competitions; Sentrix explains concepts and builds practice sets." },
  { id: "blooket", name: "Blooket", hostPatterns: ["blooket.com"], textSignals: ["blooket"], policy: "assessment-sensitive", integrations: ["screenshot", "extension"], notes: "Use for review and practice question generation." },
  { id: "ixl", name: "IXL", hostPatterns: ["ixl.com"], textSignals: ["ixl", "smartscore"], policy: "assessment-sensitive", integrations: ["screenshot", "extension"], notes: "SmartScore is graded progress: Sentrix teaches the skill step by step." },
  { id: "khan", name: "Khan Academy", hostPatterns: ["khanacademy.org"], textSignals: ["khan academy", "mastery points"], policy: "learning", integrations: ["screenshot", "extension"], notes: "Practice-focused; full explanations available." },
  { id: "quizlet", name: "Quizlet", hostPatterns: ["quizlet.com"], textSignals: ["quizlet"], policy: "learning", integrations: ["screenshot", "extension"], notes: "Flashcards and study sets can be imported as text." },
  { id: "classroom", name: "Google Classroom", hostPatterns: ["classroom.google.com"], textSignals: ["google classroom", "classwork"], policy: "assessment-sensitive", integrations: ["screenshot", "extension"], notes: "Writing help in text fields; assignments may be graded." },
  { id: "edgenuity", name: "Edgenuity", hostPatterns: ["edgenuity.com", "imaginelearning.com"], textSignals: ["edgenuity", "imagine edgenuity"], policy: "assessment-sensitive", integrations: ["screenshot", "extension"], notes: "Video summaries from captions you can access; quizzes and tests are teach-first." },
  { id: "edpuzzle", name: "Edpuzzle", hostPatterns: ["edpuzzle.com"], textSignals: ["edpuzzle"], policy: "assessment-sensitive", integrations: ["screenshot", "extension"], notes: "Embedded questions are graded; Sentrix explains the video content." },
  { id: "docs", name: "Google Docs", hostPatterns: ["docs.google.com"], textSignals: ["google docs"], policy: "learning", integrations: ["extension"], notes: "Docs renders text on a canvas, so inline underlines are limited; use the selection toolbar." },
  // Secure testing environments. Sentrix does not run here, by design.
  { id: "bluebook", name: "Bluebook (College Board)", hostPatterns: ["bluebook.collegeboard.org", "bluebook.app.collegeboard.org"], textSignals: ["bluebook", "college board digital testing"], policy: "excluded", integrations: [], notes: "Standardised testing app. Sentrix is disabled." },
  { id: "lockdown", name: "Respondus LockDown Browser", hostPatterns: ["respondus.com"], textSignals: ["lockdown browser", "respondus monitor"], policy: "excluded", integrations: [], notes: "Secure exam browser. Sentrix is disabled." },
  { id: "seb", name: "Safe Exam Browser", hostPatterns: ["safeexambrowser.org"], textSignals: ["safe exam browser"], policy: "excluded", integrations: [], notes: "Secure exam browser. Sentrix is disabled." },
  { id: "proctoring", name: "Proctored exam", hostPatterns: ["proctorio.com", "honorlock.com", "examsoft.com", "proctoru.com"], textSignals: ["proctorio", "honorlock", "examsoft", "proctoru", "this exam is being proctored"], policy: "excluded", integrations: [], notes: "Proctored exam. Sentrix is disabled." },
];

export const GENERIC_PLATFORM: PlatformDefinition = {
  id: "generic",
  name: "Other website",
  hostPatterns: [],
  textSignals: [],
  policy: "learning",
  integrations: ["screenshot", "extension"],
  notes: "General educational content.",
};

const hostMatches = (host: string, pattern: string) => host === pattern || host.endsWith(`.${pattern}`);

export function detectPlatformFromUrl(url: string): PlatformDefinition {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return GENERIC_PLATFORM;
  }
  return PLATFORMS.find((p) => p.hostPatterns.some((pat) => hostMatches(host, pat))) ?? GENERIC_PLATFORM;
}

export function detectPlatformFromText(text: string): PlatformDefinition {
  const lower = text.toLowerCase();
  // Excluded environments are checked first so a secure test is never misread as something else.
  const ordered = [...PLATFORMS].sort((a, b) => (a.policy === "excluded" ? -1 : 0) - (b.policy === "excluded" ? -1 : 0));
  return ordered.find((p) => p.textSignals.some((s) => lower.includes(s))) ?? GENERIC_PLATFORM;
}

export const getPlatform = (id: string) => PLATFORMS.find((p) => p.id === id) ?? GENERIC_PLATFORM;

/** Common question/assessment signals in visible text. */
export function looksLikeAssessment(text: string): boolean {
  return /\b(quiz|unit test|exam|final|assessment|graded|submit (your )?answers?)\b/i.test(text);
}

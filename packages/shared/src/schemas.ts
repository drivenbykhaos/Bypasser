import { z } from "zod";

const text = (max: number) => z.string().max(max);

export const ChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: text(200_000),
});

export const ChatRequestSchema = z.object({
  conversationId: z.string().max(64).optional(),
  messages: z.array(ChatMessageSchema).min(1).max(200),
  mode: z.enum(["study", "focus", "research", "desktop", "creative"]).default("study"),
  model: z.string().max(100).optional(), // "auto" or a model id
  personality: z.enum(["tutor", "professional", "simple", "advanced"]).optional(),
  images: z.array(z.string().max(12_000_000)).max(4).optional(), // data URLs
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const SideViewModeSchema = z.enum(["compact", "standard", "detailed"]);
export type SideViewMode = z.infer<typeof SideViewModeSchema>;

export const VisionRequestSchema = z.object({
  image: z.string().max(12_000_000).regex(/^data:image\/(png|jpeg|webp|gif);base64,/, "Expected a PNG, JPEG, WebP or GIF data URL"),
  sideViewMode: SideViewModeSchema.default("standard"),
  pageUrl: z.string().max(2048).optional(),
  task: z.enum(["analyze", "translate", "teach"]).default("analyze"),
  targetLanguage: z.string().max(16).optional(),
  model: z.string().max(100).optional(),
});
export type VisionRequest = z.infer<typeof VisionRequestSchema>;

export const QuestionTypeSchema = z.enum([
  "multiple-choice", "true-false", "math", "science", "reading-comprehension", "vocabulary", "graph", "diagram", "short-answer", "essay", "general", "none",
]);

/** Structured SideView result produced by the vision pipeline. */
export const SideViewResultSchema = z.object({
  detectedText: z.string(),
  contentSummary: z.string(),
  questionType: QuestionTypeSchema,
  question: z.string().nullable(),
  choices: z.array(z.object({ label: z.string(), text: z.string() })),
  answer: z.string().nullable(),
  answerChoiceLabel: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  shortExplanation: z.string(),
  steps: z.array(z.string()),
  concepts: z.array(z.string()),
  example: z.string().nullable(),
  /** For short-answer/essay prompts Sentrix helps the user write their own response. */
  brainstorm: z.array(z.string()),
  translation: z.object({ sourceLanguage: z.string(), targetLanguage: z.string(), text: z.string() }).nullable(),
  warnings: z.array(z.string()),
});
export type SideViewResult = z.infer<typeof SideViewResultSchema>;

export const WriteCheckRequestSchema = z.object({
  text: text(20_000).min(1),
  profile: z.enum(["natural", "simple", "advanced", "academic", "professional", "concise"]).default("natural"),
  customInstructions: text(1000).optional(),
});

export const WriteSuggestionSchema = z.object({
  kind: z.enum(["spelling", "grammar", "punctuation", "capitalization", "clarity", "style", "word-choice", "repetition", "tone"]),
  original: z.string(),
  replacement: z.string(),
  explanation: z.string(),
  /** Character offset of `original` in the checked text (best effort; client re-locates). */
  start: z.number().int().nonnegative(),
});
export type WriteSuggestion = z.infer<typeof WriteSuggestionSchema>;

export const TONES = ["professional", "casual", "friendly", "academic", "formal", "persuasive", "confident", "neutral"] as const;
export const REWRITE_ACTIONS = [
  "rewrite", "shorten", "expand", "simplify", "improve-vocabulary", "more-professional", "clarity", "fix-grammar", "summarize", "change-tone", "humanize", "improve-transitions", "generate-introduction", "generate-conclusion",
] as const;
export type RewriteAction = (typeof REWRITE_ACTIONS)[number];

export const RewriteRequestSchema = z.object({
  text: text(30_000).min(1),
  action: z.enum(REWRITE_ACTIONS),
  tone: z.enum(TONES).optional(),
  style: z.enum(["casual", "conversational", "academic", "professional", "simple"]).optional(),
  customInstructions: text(1000).optional(),
});

export const ESSAY_TYPES = ["argumentative", "persuasive", "informative", "narrative", "descriptive", "analytical", "compare-contrast"] as const;

export const WriterGenerateRequestSchema = z.object({
  kind: z.enum(["outline", "essay", "paragraph", "thesis"]),
  prompt: text(8000).min(3),
  essayType: z.enum(ESSAY_TYPES).optional(),
  paragraphType: z.enum(["introduction", "body", "explanatory", "conclusion"]).optional(),
  wordCount: z.number().int().min(50).max(5000).optional(),
  gradeLevel: text(40).optional(),
  tone: z.enum(TONES).optional(),
  paragraphCount: z.number().int().min(1).max(20).optional(),
  mustInclude: text(4000).optional(),
  sources: text(60_000).optional(),
  citationStyle: z.enum(["none", "mla", "apa", "chicago"]).default("none"),
  notes: text(20_000).optional(),
});

export const TranslateRequestSchema = z.object({
  text: text(30_000).min(1),
  source: z.string().max(16).default("auto"),
  target: z.string().max(16),
  style: z.enum(["natural", "formal", "casual", "academic"]).default("natural"),
  explainPhrases: z.boolean().default(false),
});

export const TranslateResultSchema = z.object({
  detectedSource: z.string(),
  translation: z.string(),
  uncertain: z.array(z.object({ phrase: z.string(), note: z.string() })),
  phraseNotes: z.array(z.object({ phrase: z.string(), meaning: z.string() })),
});
export type TranslateResult = z.infer<typeof TranslateResultSchema>;

export const VideoAnalyzeRequestSchema = z.object({
  title: text(300).optional(),
  transcript: text(400_000).min(20),
  format: z.enum(["auto", "vtt", "srt", "plain"]).default("auto"),
});

export const VideoAnalysisSchema = z.object({
  topic: z.string(),
  shortSummary: z.string(),
  detailedSummary: z.string(),
  notes: z.array(z.object({ heading: z.string(), points: z.array(z.string()) })),
  keyMoments: z.array(z.object({ seconds: z.number().nullable(), title: z.string(), detail: z.string() })),
  vocabulary: z.array(z.object({ term: z.string(), definition: z.string() })),
  keyConcepts: z.array(z.string()),
  flashcards: z.array(z.object({ front: z.string(), back: z.string() })),
  quiz: z.array(z.object({ question: z.string(), choices: z.array(z.string()), answerIndex: z.number().int(), explanation: z.string() })),
});
export type VideoAnalysis = z.infer<typeof VideoAnalysisSchema>;

export const StudyGenerateRequestSchema = z.object({
  kind: z.enum(["flashcards", "quiz"]),
  material: text(100_000).min(20),
  count: z.number().int().min(1).max(40).default(10),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  questionTypes: z.array(z.enum(["multiple-choice", "true-false", "short-answer"])).default(["multiple-choice"]),
});

export const QuizItemSchema = z.object({
  type: z.enum(["multiple-choice", "true-false", "short-answer"]),
  question: z.string(),
  choices: z.array(z.string()),
  answer: z.string(),
  explanation: z.string(),
  topic: z.string(),
});
export type QuizItem = z.infer<typeof QuizItemSchema>;

export const ResearchRequestSchema = z.object({
  query: text(2000).min(3),
  depth: z.enum(["quick", "thorough"]).default("quick"),
  outline: z.boolean().default(false),
});

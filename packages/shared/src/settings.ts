import { z } from "zod";
import { DEFAULT_ROUTING } from "./models";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const accelerator = z.string().max(60).regex(/^[A-Za-z0-9+ ]*$/);
const host = z.string().max(253).regex(/^[a-z0-9.-]+$/i);

export const SettingsSchema = z.object({
  theme: z.enum(["dark", "light", "system"]).default("dark"),
  accent: hex.default("#8b0000"),
  reduceMotion: z.boolean().default(false),
  autoRouting: z.boolean().default(true),
  routing: z.record(z.string(), z.string().max(100)).default(DEFAULT_ROUTING),
  personality: z.enum(["tutor", "professional", "simple", "advanced"]).default("tutor"),
  customInstructions: z.string().max(4000).default(""),
  learningPreferences: z.string().max(2000).default(""),
  currentAssignment: z.string().max(2000).default(""),
  memoryEnabled: z.boolean().default(true),
  saveHistory: z.boolean().default(true),
  historyRetentionDays: z.number().int().min(0).max(3650).default(0), // 0 = keep until deleted
  sideViewMode: z.enum(["compact", "standard", "detailed"]).default("standard"),
  teachFirstOnAssessments: z.boolean().default(true),
  capture: z.object({
    allowScreenCapture: z.boolean().default(false),
    continuousAnalysis: z.boolean().default(false),
    continuousIntervalSec: z.number().int().min(5).max(300).default(20),
  }).default({}),
  write: z.object({
    enabled: z.boolean().default(true),
    autoCorrect: z.boolean().default(false),
    aiChecks: z.enum(["on-request", "while-typing"]).default("on-request"),
    profile: z.enum(["natural", "simple", "advanced", "academic", "professional", "concise"]).default("natural"),
    customInstructions: z.string().max(1000).default(""),
    disabledSites: z.array(host).max(500).default([]),
  }).default({}),
  translate: z.object({
    targetLanguage: z.string().max(16).default("en"),
    autoTranslate: z.boolean().default(false),
    showOriginal: z.boolean().default(true),
    style: z.enum(["natural", "formal", "casual", "academic"]).default("natural"),
    favorites: z.array(z.string().max(16)).max(30).default(["es", "fr", "zh-Hans"]),
    disabledSites: z.array(host).max(500).default([]),
  }).default({}),
  shortcuts: z.object({
    toggleOverlay: accelerator.default("CommandOrControl+Shift+Space"),
    capture: accelerator.default("CommandOrControl+Shift+S"),
    translateSelection: accelerator.default("CommandOrControl+Shift+T"),
    quickHide: accelerator.default("CommandOrControl+Shift+H"),
  }).default({}),
  overlay: z.object({
    opacity: z.number().min(0.4).max(1).default(0.96),
    alwaysOnTop: z.boolean().default(true),
    compact: z.boolean().default(false),
  }).default({}),
  enabledSkills: z.array(z.string().max(60)).max(100).optional(),
  disabledPlatforms: z.array(z.string().max(60)).max(100).default([]),
  notifications: z.object({ focusTimer: z.boolean().default(true), dueDates: z.boolean().default(true) }).default({}),
  updates: z.object({ checkAutomatically: z.boolean().default(true), autoDownload: z.boolean().default(true) }).default({}),
  cleanup: z.object({ onSleep: z.boolean().default(true), onShutdown: z.boolean().default(true), clearSessionData: z.boolean().default(true) }).default({}),
  monitoring: z.object({ statusUrl: z.string().max(2048).url().startsWith("https://").or(z.literal("")).default("") }).default({}),
  openaiBaseUrl: z.string().max(2048).url().or(z.literal("")).default(""),
  openaiCompatibleModels: z.array(z.string().max(100)).max(20).default([]),
});

export type Settings = z.infer<typeof SettingsSchema>;
export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({});

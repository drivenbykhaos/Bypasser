import { z } from "zod";

/** Analytics are computed on this device from data Sentrix already stores. Nothing extra is collected or sent anywhere. */
export const ANALYTICS_RANGES = [7, 30, 90] as const;
export const AnalyticsQuerySchema = z.object({
  range: z.coerce.number().int().refine((n) => (ANALYTICS_RANGES as readonly number[]).includes(n), "range must be 7, 30 or 90").default(30),
  /** Minutes east of UTC (−getTimezoneOffset()), so days and hours match the user's clock. */
  tz: z.coerce.number().int().min(-840).max(840).default(0),
});
export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;

export interface AnalyticsDay { date: string; focusMinutes: number; messages: number; aiRequests: number; notes: number }
export interface AnalyticsReport {
  range: number;
  from: string;
  to: string;
  totals: {
    focusMinutes: number; focusSessions: number; messages: number; aiRequests: number; tokens: number; notes: number; activeDays: number;
    previous: { focusMinutes: number; messages: number; aiRequests: number; notes: number; activeDays: number };
  };
  streak: { current: number; best: number };
  daily: AnalyticsDay[];
  /** heatmap[weekday 0=Mon..6=Sun][hour 0..23] = activity events in the range. */
  heatmap: number[][];
  topics: { name: string; subject: string | null; attempts: number; correct: number }[];
  quiz: { attempts: number; correct: number };
  /** Flashcards per Leitner box (0 = new/relearning … 5 = mastered). */
  cards: { boxes: number[]; due: number };
  assignments: { todo: number; inProgress: number; done: number; overdue: number };
  features: { feature: string; requests: number; inputTokens: number; outputTokens: number }[];
}

/** Longest and current runs of consecutive active days. `days` is a sorted list of YYYY-MM-DD; `today` likewise. */
export function computeStreak(days: string[], today: string): { current: number; best: number } {
  const set = new Set(days);
  const prev = (d: string) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
  let best = 0, run = 0, last: string | null = null;
  for (const d of [...set].sort()) { run = last && prev(d) === last ? run + 1 : 1; best = Math.max(best, run); last = d; }
  // A streak is still alive today if yesterday was active, even before today's first activity.
  let cursor = set.has(today) ? today : prev(today), current = 0;
  while (set.has(cursor)) { current++; cursor = prev(cursor); }
  return { current, best };
}

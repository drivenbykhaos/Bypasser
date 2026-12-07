import { Router } from "express";
import { AnalyticsQuerySchema, computeStreak, type AnalyticsDay, type AnalyticsReport } from "@sentrix/shared";
import type { AppContext } from "../app";

const DAY = 86_400_000;
type Num = { n: number | null };

/**
 * GET /api/analytics?range=30&tz=60 — local-only aggregates of the user's own Sentrix activity.
 * Every value is a parameter; the timezone shift is a validated integer passed as an SQLite date modifier.
 */
export function analyticsRoutes(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get("/analytics", (req, res) => {
    const { range, tz } = AnalyticsQuerySchema.parse(req.query);
    const shift = `${tz} minutes`;
    const now = Date.now();
    const localToday = new Date(now + tz * 60_000).toISOString().slice(0, 10);
    const startLocal = new Date(Date.parse(`${localToday}T00:00:00Z`) - (range - 1) * DAY); // local midnight, as UTC fields
    const from = new Date(startLocal.getTime() - tz * 60_000).toISOString();                 // real UTC instant
    const prevFrom = new Date(Date.parse(from) - range * DAY).toISOString();
    const to = new Date(now).toISOString();

    const one = (sql: string, ...p: (string | number)[]) => Number((db.prepare(sql).get(...p) as Num).n ?? 0);
    const periodTotals = (a: string, b: string) => ({
      focusMinutes: one("SELECT SUM(minutes) AS n FROM focus_sessions WHERE completed = 1 AND created_at >= ? AND created_at < ?", a, b),
      messages: one("SELECT COUNT(*) AS n FROM messages WHERE role = 'user' AND created_at >= ? AND created_at < ?", a, b),
      aiRequests: one("SELECT COUNT(*) AS n FROM usage WHERE created_at >= ? AND created_at < ?", a, b),
      notes: one("SELECT COUNT(*) AS n FROM notes WHERE created_at >= ? AND created_at < ?", a, b),
    });

    // Activity events (user messages, AI requests, completed focus sessions, notes, document revisions), in local time.
    const events = `SELECT created_at FROM messages WHERE role = 'user' UNION ALL SELECT created_at FROM usage
      UNION ALL SELECT created_at FROM focus_sessions WHERE completed = 1 UNION ALL SELECT created_at FROM notes UNION ALL SELECT created_at FROM revisions`;
    const activeDays = (a: string, b: string) => one(`SELECT COUNT(DISTINCT date(created_at, ?)) AS n FROM (${events}) WHERE created_at >= ? AND created_at < ?`, shift, a, b);

    // Daily series, zero-filled.
    const byDay = new Map<string, AnalyticsDay>();
    for (let i = 0; i < range; i++) { const date = new Date(startLocal.getTime() + i * DAY).toISOString().slice(0, 10); byDay.set(date, { date, focusMinutes: 0, messages: 0, aiRequests: 0, notes: 0 }); }
    const fill = (sql: string, key: keyof Omit<AnalyticsDay, "date">) => {
      for (const row of db.prepare(sql).all(shift, from) as { d: string; n: number }[]) { const day = byDay.get(row.d); if (day) day[key] = Number(row.n); }
    };
    fill("SELECT date(created_at, ?) AS d, SUM(minutes) AS n FROM focus_sessions WHERE completed = 1 AND created_at >= ? GROUP BY d", "focusMinutes");
    fill("SELECT date(created_at, ?) AS d, COUNT(*) AS n FROM messages WHERE role = 'user' AND created_at >= ? GROUP BY d", "messages");
    fill("SELECT date(created_at, ?) AS d, COUNT(*) AS n FROM usage WHERE created_at >= ? GROUP BY d", "aiRequests");
    fill("SELECT date(created_at, ?) AS d, COUNT(*) AS n FROM notes WHERE created_at >= ? GROUP BY d", "notes");

    // Weekday × hour heatmap. SQLite %w: 0 = Sunday → shift so Monday is row 0.
    const heatmap = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const row of db.prepare(`SELECT CAST(strftime('%w', created_at, ?) AS INTEGER) AS w, CAST(strftime('%H', created_at, ?) AS INTEGER) AS h, COUNT(*) AS n
        FROM (${events}) WHERE created_at >= ? GROUP BY w, h`).all(shift, shift, from) as { w: number; h: number; n: number }[])
      heatmap[(row.w + 6) % 7][row.h] = Number(row.n);

    const allDays = (db.prepare(`SELECT DISTINCT date(created_at, ?) AS d FROM (${events}) ORDER BY d`).all(shift) as { d: string }[]).map((x) => x.d);

    const boxes = Array<number>(6).fill(0);
    for (const row of db.prepare("SELECT box, COUNT(*) AS n FROM cards GROUP BY box").all() as { box: number; n: number }[]) boxes[Math.min(5, Math.max(0, row.box))] += Number(row.n);

    const quiz = db.prepare("SELECT COALESCE(SUM(attempts), 0) AS attempts, COALESCE(SUM(correct), 0) AS correct FROM topics").get() as { attempts: number; correct: number };
    const report: AnalyticsReport = {
      range, from, to,
      totals: {
        ...periodTotals(from, to),
        focusSessions: one("SELECT COUNT(*) AS n FROM focus_sessions WHERE completed = 1 AND created_at >= ?", from),
        tokens: one("SELECT SUM(input_tokens + output_tokens) AS n FROM usage WHERE created_at >= ?", from),
        activeDays: activeDays(from, to),
        previous: { ...periodTotals(prevFrom, from), activeDays: activeDays(prevFrom, from) },
      },
      streak: computeStreak(allDays, localToday),
      daily: [...byDay.values()],
      heatmap,
      topics: db.prepare("SELECT name, subject, attempts, correct FROM topics WHERE attempts > 0 ORDER BY attempts DESC LIMIT 12").all() as AnalyticsReport["topics"],
      quiz: { attempts: Number(quiz.attempts), correct: Number(quiz.correct) },
      cards: { boxes, due: one("SELECT COUNT(*) AS n FROM cards WHERE due_at <= ?", to) },
      assignments: {
        todo: one("SELECT COUNT(*) AS n FROM assignments WHERE status = 'todo'"),
        inProgress: one("SELECT COUNT(*) AS n FROM assignments WHERE status = 'in-progress'"),
        done: one("SELECT COUNT(*) AS n FROM assignments WHERE status = 'done'"),
        overdue: one("SELECT COUNT(*) AS n FROM assignments WHERE status != 'done' AND due_at IS NOT NULL AND due_at < ?", to),
      },
      features: (db.prepare(`SELECT feature, COUNT(*) AS requests, SUM(input_tokens) AS inputTokens, SUM(output_tokens) AS outputTokens
        FROM usage WHERE created_at >= ? GROUP BY feature ORDER BY requests DESC`).all(from) as AnalyticsReport["features"]).map((f) => ({ ...f, inputTokens: Number(f.inputTokens), outputTokens: Number(f.outputTokens) })),
    };
    res.setHeader("cache-control", "no-store");
    res.json(report);
  });
  return r;
}

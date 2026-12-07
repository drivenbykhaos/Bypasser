import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, BarChart3, Brain, CalendarCheck, Clock, Download, Flame, Layers, Lock, MessageSquare, Minus, Sparkles, Target, TrendingDown, TrendingUp } from "lucide-react";
import type { AnalyticsReport } from "@sentrix/shared";
import { api } from "../lib/api";
import { useLoad, useLocalState, useReveal } from "../lib/hooks";
import { ErrorBanner, PageHeader, Segmented, Skeleton } from "../components/ui";
import { BarList, ChartFrame, ColumnChart, DataTable, Heatmap, SegmentBar } from "../components/charts";

type Range = "7" | "30" | "90";
type Metric = "focusMinutes" | "messages" | "aiRequests" | "notes";

const fmtMinutes = (m: number) => (m < 60 ? `${Math.round(m)}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${Math.round(m % 60)}m` : ""}`);
const fmtInt = (n: number) => Math.round(n).toLocaleString();
const METRICS: Record<Metric, { label: string; format: (n: number) => string; empty: string }> = {
  focusMinutes: { label: "Focus time", format: fmtMinutes, empty: "Finish a focus session in Study Center to see it here." },
  messages: { label: "Questions asked", format: fmtInt, empty: "Ask the Assistant something to start this chart." },
  aiRequests: { label: "AI requests", format: fmtInt, empty: "AI features you use (Write, Translate, Lens…) show up here." },
  notes: { label: "Notes created", format: fmtInt, empty: "Notes you save in Study Center show up here." },
};
const FEATURES: Record<string, string> = {
  chat: "Assistant", vision: "Lens", "write-check": "Write · check", "write-rewrite": "Write · rewrite", writer: "Writer", translate: "Translate",
  video: "Video catch-up", "video-ask": "Video Q&A", flashcards: "Flashcards", quiz: "Quizzes", grade: "Quiz feedback", research: "Research",
  "note-summary": "Note summaries", "key-test": "Key tests",
};
const BOXES = ["New / relearning", "Box 1 · 1 day", "Box 2 · 3 days", "Box 3 · 7 days", "Box 4 · 14 days", "Mastered · 30 days"];

/** Escapes a CSV cell, including leading formula characters (CSV injection). */
const csvCell = (v: string | number) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Analytics() {
  const [range, setRange] = useLocalState<Range>("sentrix.analytics.range", "30");
  const [metric, setMetric] = useState<Metric>("focusMinutes");
  const tz = -new Date().getTimezoneOffset();
  const { data: r, loading, error, reload } = useLoad(() => api.get<AnalyticsReport>(`/api/analytics?range=${range}&tz=${tz}`), [range]);
  const root = useReveal<HTMLDivElement>();

  const exportCsv = () => {
    if (!r) return;
    const head = ["date", "focus_minutes", "questions", "ai_requests", "notes"];
    const rows = r.daily.map((d) => [d.date, d.focusMinutes, d.messages, d.aiRequests, d.notes]);
    download(`sentrix-analytics-${r.range}d.csv`, "text/csv", [head, ...rows].map((row) => row.map(csvCell).join(",")).join("\n"));
  };

  return (
    <div ref={root} className="pb-6">
      <PageHeader icon={<BarChart3 className="h-5 w-5" />} title="Analytics" subtitle="How you study and work with Sentrix — focus, progress and AI use, at a glance."
        actions={<div className="flex flex-wrap items-center gap-2">
          <Segmented label="Time range" value={range} onChange={setRange} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />
          <button className="btn-outline" onClick={exportCsv} disabled={!r}><Download className="h-4 w-4" aria-hidden /> Export CSV</button>
        </div>} />

      <p className="mb-5 flex items-start gap-2 text-xs text-muted"><Lock className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Calculated on this device from your own Sentrix data. Nothing extra is tracked, and nothing here is sent anywhere.
        Clear it any time in <Link className="underline decoration-dotted underline-offset-2 hover:text-ink" to="/settings?tab=privacy">Privacy &amp; data</Link>.</span></p>

      <ErrorBanner message={error} onRetry={reload} />
      {!r ? (loading && <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-6"><Skeleton lines={4} /></div>)}</div>) : (
        <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <Kpis r={r} />

          <ChartFrame title="Activity over time" subtitle={`${METRICS[metric].label} per day · last ${r.range} days`}
            actions={<Segmented label="Metric" value={metric} onChange={setMetric} options={(Object.keys(METRICS) as Metric[]).map((m) => ({ value: m, label: METRICS[m].label }))} />}
            table={<DataTable head={["Date", METRICS[metric].label]} rows={[...r.daily].reverse().map((d) => [longDate(d.date), METRICS[metric].format(d[metric])])} />}>
            {r.daily.some((d) => d[metric] > 0)
              ? <ColumnChart minutes={metric === "focusMinutes"} label={METRICS[metric].label} format={METRICS[metric].format}
                  data={r.daily.map((d) => ({ key: d.date, label: longDate(d.date), short: shortDate(d.date, r.range), value: d[metric] }))} />
              : <Empty>{METRICS[metric].empty}</Empty>}
          </ChartFrame>

          <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
            <ChartFrame title="When you work" subtitle={`Questions, AI requests, focus sessions, notes and edits by day and hour · last ${r.range} days`}
              table={<DataTable head={["Day", "Busiest hour", "Activities"]} rows={r.heatmap.map((row, d) => { const max = Math.max(...row); return [["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d], max ? new Date(2000, 0, 1, row.indexOf(max)).toLocaleTimeString([], { hour: "numeric" }) : "—", row.reduce((a, b) => a + b, 0)]; })} />}>
              {r.heatmap.flat().some((n) => n > 0) ? <><Heatmap grid={r.heatmap} /><PeakNote grid={r.heatmap} /></> : <Empty>Your most productive hours appear once you've used Sentrix for a bit.</Empty>}
            </ChartFrame>
            <ChartFrame title="Assignments" subtitle="Everything in your planner right now">
              <Assignments a={r.assignments} />
            </ChartFrame>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartFrame title="Topic mastery" subtitle="Quiz accuracy by topic, weakest first · all time"
              actions={r.topics.length > 0 && <Link to="/study" className="btn-ghost !px-3 !py-1.5 text-xs"><Target className="h-3.5 w-3.5" aria-hidden /> Practice</Link>}
              table={r.topics.length > 0 && <DataTable head={["Topic", "Accuracy", "Correct", "Attempts"]} rows={r.topics.map((t) => [t.name, `${Math.round((t.correct / t.attempts) * 100)}%`, t.correct, t.attempts])} />}>
              {r.topics.length ? <BarList max={100} items={[...r.topics].sort((a, b) => a.correct / a.attempts - b.correct / b.attempts).map((t) => {
                const pct = Math.round((t.correct / t.attempts) * 100);
                return { key: t.name, value: pct, label: <>{t.name}{t.subject && <span className="text-faint"> · {t.subject}</span>}</>, display: `${pct}% · ${t.attempts} ${t.attempts === 1 ? "try" : "tries"}` };
              })} /> : <Empty>Take a quiz in Study Center to see which topics need more practice.</Empty>}
            </ChartFrame>

            <ChartFrame title="Flashcard progress" subtitle={`Cards by review box · ${r.cards.due} due now`}
              table={<DataTable head={["Box", "Cards"]} rows={BOXES.map((b, i) => [b, r.cards.boxes[i]])} />}>
              {r.cards.boxes.some((n) => n > 0)
                ? <><SegmentBar segments={BOXES.map((label, i) => ({ label, value: r.cards.boxes[i], color: `var(--viz-${i})` }))} /><CardsSummary cards={r.cards} /></>
                : <Empty>Create a flashcard deck to track how many cards you've mastered.</Empty>}
            </ChartFrame>
          </div>

          <ChartFrame title="AI use by feature" subtitle={`${fmtInt(r.totals.aiRequests)} requests · ${fmtInt(r.totals.tokens)} tokens · last ${r.range} days`}
            actions={<Link to="/settings?tab=usage" className="btn-ghost !px-3 !py-1.5 text-xs">Usage by model</Link>}
            table={r.features.length > 0 && <DataTable head={["Feature", "Requests", "Input tokens", "Output tokens"]} rows={r.features.map((f) => [FEATURES[f.feature] ?? f.feature, f.requests, fmtInt(f.inputTokens), fmtInt(f.outputTokens)])} />}>
            {r.features.length ? <div><BarList columns={2} items={r.features.slice(0, 8).map((f) => ({ key: f.feature, value: f.requests, label: FEATURES[f.feature] ?? f.feature, display: `${fmtInt(f.requests)} · ${fmtInt(f.inputTokens + f.outputTokens)} tokens` }))} />
              {r.features.length > 8 && <p className="mt-3 text-xs text-muted">+{r.features.length - 8} more in the table view.</p>}</div>
              : <Empty>No AI requests in this period. Add a provider key in Command Center to use AI features.</Empty>}
          </ChartFrame>
        </div>
      )}
    </div>
  );
}

function Kpis({ r }: { r: AnalyticsReport }) {
  const t = r.totals, p = t.previous;
  const acc = r.quiz.attempts ? Math.round((r.quiz.correct / r.quiz.attempts) * 100) : null;
  const tiles: { icon: ReactNode; label: string; value: string; delta?: [number, number]; hint: string }[] = [
    { icon: <Clock />, label: "Focus time", value: fmtMinutes(t.focusMinutes), delta: [t.focusMinutes, p.focusMinutes], hint: `${t.focusSessions} completed ${t.focusSessions === 1 ? "session" : "sessions"}` },
    { icon: <CalendarCheck />, label: "Active days", value: `${t.activeDays} / ${r.range}`, delta: [t.activeDays, p.activeDays], hint: "Days you used Sentrix" },
    { icon: <Flame />, label: "Streak", value: `${r.streak.current} ${r.streak.current === 1 ? "day" : "days"}`, hint: `Best: ${r.streak.best} ${r.streak.best === 1 ? "day" : "days"}` },
    { icon: <MessageSquare />, label: "Questions asked", value: fmtInt(t.messages), delta: [t.messages, p.messages], hint: "To the Assistant" },
    { icon: <Brain />, label: "Quiz accuracy", value: acc == null ? "—" : `${acc}%`, hint: acc == null ? "No quizzes yet" : `${fmtInt(r.quiz.correct)} of ${fmtInt(r.quiz.attempts)} correct · all time` },
    { icon: <Layers />, label: "Cards mastered", value: fmtInt(r.cards.boxes[5]), hint: `of ${fmtInt(r.cards.boxes.reduce((a, b) => a + b, 0))} flashcards` },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Summary">
      {tiles.map((k) => (
        <li key={k.label} className="card card-hover reveal p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted"><span className="text-accent [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden>{k.icon}</span>{k.label}</div>
          <div className="mt-1.5 font-display text-2xl font-semibold tabular-nums">{k.value}</div>
          {k.delta ? <Delta now={k.delta[0]} prev={k.delta[1]} /> : <div className="mt-0.5 text-xs text-faint">{k.hint}</div>}
          {k.delta && <div className="text-xs text-faint">{k.hint}</div>}
        </li>
      ))}
    </ul>
  );
}

/** Change vs the previous period. Direction is shown with an icon and words, never color alone. */
function Delta({ now, prev }: { now: number; prev: number }) {
  const span = "prior period";
  if (prev === 0 && now === 0) return <div className="mt-0.5 flex items-center gap-1 text-xs text-muted"><Minus className="h-3 w-3" aria-hidden /> Same as {span}</div>;
  if (prev === 0) return <div className="mt-0.5 flex items-center gap-1 text-xs text-muted"><Sparkles className="h-3 w-3" aria-hidden /> New this period</div>;
  const pct = Math.round(((now - prev) / prev) * 100);
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus;
  return <div className="mt-0.5 flex items-center gap-1 text-xs text-muted"><Icon className="h-3 w-3" aria-hidden />{pct === 0 ? `Same as ${span}` : `${pct > 0 ? "Up" : "Down"} ${Math.abs(pct)}% vs ${span}`}</div>;
}

function Assignments({ a }: { a: AnalyticsReport["assignments"] }) {
  const total = a.todo + a.inProgress + a.done;
  if (!total) return <Empty>Add assignments in Study Center's planner to track them here.</Empty>;
  const pct = Math.round((a.done / total) * 100);
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-baseline justify-between"><span className="font-display text-3xl font-semibold tabular-nums">{pct}%</span><span className="text-sm text-muted">{a.done} of {total} done</span></div>
        <div className="mt-2 h-2 rounded-full" style={{ background: "var(--viz-empty)" }} role="progressbar" aria-label="Assignments completed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="viz-hbar h-2 rounded-full" style={{ width: `${pct}%`, background: "var(--viz-series)" }} />
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {([["To do", a.todo], ["In progress", a.inProgress], ["Done", a.done]] as const).map(([l, n]) => (
          <div key={l} className="rounded-2xl border hairline p-3"><dt className="text-xs text-muted">{l}</dt><dd className="font-display text-xl tabular-nums">{n}</dd></div>
        ))}
      </dl>
      {a.overdue > 0 && (
        <Link to="/study" className="flex items-center gap-2 rounded-2xl border border-[rgb(var(--c-ember)/0.4)] bg-[rgb(var(--c-accent)/0.12)] px-3 py-2 text-sm transition hover:bg-[rgb(var(--c-accent)/0.2)]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-accent" aria-hidden /><span><strong>{a.overdue} overdue</strong> — open the planner</span>
        </Link>
      )}
    </div>
  );
}

function CardsSummary({ cards }: { cards: AnalyticsReport["cards"] }) {
  const total = cards.boxes.reduce((a, b) => a + b, 0);
  const mastered = Math.round((cards.boxes[5] / total) * 100);
  const learning = cards.boxes.slice(1, 5).reduce((a, b) => a + b, 0);
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
      <p className="text-sm text-muted"><strong className="font-display text-ink">{mastered}%</strong> of your cards are mastered and {learning} are on their way.
        Cards move up a box each time you know them and drop back to the start when you miss one.</p>
      {cards.due > 0 && <Link to="/study" className="btn-primary justify-self-start"><Layers className="h-4 w-4" aria-hidden /> Review {cards.due} due</Link>}
    </div>
  );
}

function PeakNote({ grid }: { grid: number[][] }) {
  const best = useMemo(() => {
    let b = { d: 0, h: 0, n: 0 };
    grid.forEach((row, d) => row.forEach((n, h) => { if (n > b.n) b = { d, h, n }; }));
    return b;
  }, [grid]);
  const day = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"][best.d];
  return <p className="mt-2 text-sm">You're most active on <strong>{day}</strong> around <strong>{new Date(2000, 0, 1, best.h).toLocaleTimeString([], { hour: "numeric" })}</strong>. Try scheduling focus sessions then.</p>;
}

const Empty = ({ children }: { children: ReactNode }) => <div className="grid min-h-[140px] place-items-center rounded-2xl border border-dashed hairline px-6 py-8 text-center text-sm text-muted">{children}</div>;
const asDate = (d: string) => new Date(`${d}T12:00:00`);
const longDate = (d: string) => asDate(d).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
const shortDate = (d: string, range: number) => asDate(d).toLocaleDateString([], range <= 7 ? { weekday: "short" } : { month: "short", day: "numeric" });

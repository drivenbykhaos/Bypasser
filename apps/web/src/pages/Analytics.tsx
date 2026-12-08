import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, Brain, CalendarCheck, CalendarDays, ClipboardList, Clock, Download, Flame, Layers,
  Lightbulb, Lock, MessageSquare, Minus, Sparkles, Target,
} from "lucide-react";
import type { AnalyticsReport } from "@sentrix/shared";
import { api } from "../lib/api";
import { fmtInt, fmtMinutes, pctChange } from "../lib/format";
import { useLoad, useLocalState, useReveal } from "../lib/hooks";
import { ErrorBanner, Skeleton } from "../components/ui";
import { AreaChart, BarList, ChartFrame, DataTable, Donut, Gauge, HeatGrid, SplitBar } from "../components/charts";

type Range = "7" | "30" | "90";
type Metric = "focusMinutes" | "messages" | "aiRequests" | "notes";

const METRICS: Record<Metric, { label: string; short: string; format: (n: number) => string; empty: string }> = {
  focusMinutes: { label: "Focus time", short: "Focus", format: fmtMinutes, empty: "Finish a focus session in Study Center to see it here." },
  messages: { label: "Questions", short: "Questions", format: fmtInt, empty: "Ask the Assistant something to start this chart." },
  aiRequests: { label: "AI requests", short: "AI", format: fmtInt, empty: "AI features you use (Write, Translate, Lens…) show up here." },
  notes: { label: "Notes", short: "Notes", format: fmtInt, empty: "Notes you save in Study Center show up here." },
};
const FEATURES: Record<string, string> = {
  chat: "Assistant", vision: "Lens", "write-check": "Write · check", "write-rewrite": "Write · rewrite", writer: "Writer", translate: "Translate",
  video: "Video catch-up", "video-ask": "Video Q&A", flashcards: "Flashcards", quiz: "Quizzes", grade: "Quiz feedback", research: "Research",
  "note-summary": "Note summaries", "key-test": "Key tests",
};
const BOXES = ["New", "1 day", "3 days", "7 days", "14 days", "Mastered"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourName = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });
/** 3-hour rows for the heat grid, starting at midnight. */
const BLOCKS = Array.from({ length: 8 }, (_, i) => i * 3);
/** Parts of the day for the split bar (local hours, half-open; night wraps past midnight). */
const PARTS = [
  { label: "Morning", from: 5, to: 12, color: "var(--viz-1)" },
  { label: "Afternoon", from: 12, to: 17, color: "var(--viz-2)" },
  { label: "Evening", from: 17, to: 22, color: "var(--viz-3)" },
  { label: "Night", from: 22, to: 29, color: "var(--viz-5)" },
];

/** Escapes a CSV cell, including leading formula characters (CSV injection). */
const csvCell = (v: string | number) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const asDate = (d: string) => new Date(`${d}T12:00:00`);
const longDate = (d: string) => asDate(d).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
const shortDate = (d: string, range: number) => asDate(d).toLocaleDateString([], range <= 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
const RANGE_LABEL: Record<Range, string> = { "7": "Last 7 days", "30": "Last 30 days", "90": "Last 90 days" };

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
      <header className="animate-rise mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.18em] text-muted"><BarChart3 className="h-3.5 w-3.5 text-accent" aria-hidden /> Analytics</p>
          <h1 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">Your study overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative inline-flex items-center">
            <span className="sr-only">Time range</span>
            <CalendarDays className="pointer-events-none absolute left-3.5 h-4 w-4 text-muted" aria-hidden />
            <select value={range} onChange={(e) => setRange(e.target.value as Range)} className="input !rounded-full !py-2 !pl-10 !pr-9 text-sm">
              {(["7", "30", "90"] as Range[]).map((v) => <option key={v} value={v}>{RANGE_LABEL[v]}</option>)}
            </select>
          </label>
          <button className="btn-primary !rounded-full" onClick={exportCsv} disabled={!r}><Download className="h-4 w-4" aria-hidden /> Export CSV</button>
        </div>
      </header>

      <ErrorBanner message={error} onRetry={reload} />
      {!r ? (loading && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-6"><Skeleton lines={4} /></div>)}</div>) : (
        <div className={`grid grid-cols-1 gap-4 transition-opacity md:grid-cols-2 xl:grid-cols-4 ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <Kpi icon={<Clock />} label="Focus time" value={fmtMinutes(r.totals.focusMinutes)} now={r.totals.focusMinutes} prev={r.totals.previous.focusMinutes}
            hint={`${r.totals.focusSessions} ${r.totals.focusSessions === 1 ? "session" : "sessions"}`} to="/study" />
          <Kpi icon={<MessageSquare />} label="Questions asked" value={fmtInt(r.totals.messages)} now={r.totals.messages} prev={r.totals.previous.messages} hint="To the Assistant" to="/assistant" />
          <Kpi icon={<CalendarCheck />} label="Active days" value={`${r.totals.activeDays}`} suffix={`/ ${r.range}`} now={r.totals.activeDays} prev={r.totals.previous.activeDays} hint="Days you used Sentrix" className="md:col-span-2 xl:col-span-1" />

          <WhenYouWork r={r} className="md:col-span-2 xl:col-span-1 xl:row-span-2" />

          <ChartFrame className="md:col-span-2" title={`${METRICS[metric].label} per day`} icon={<Activity />} subtitle={RANGE_LABEL[String(r.range) as Range]}
            actions={<div role="radiogroup" aria-label="Metric" className="flex flex-wrap rounded-full border hairline bg-bg/40 p-0.5">
              {(Object.keys(METRICS) as Metric[]).map((m) => (
                <button key={m} role="radio" aria-checked={metric === m} onClick={() => setMetric(m)}
                  className={`rounded-full px-2.5 py-1 text-xs transition ${metric === m ? "chip-active" : "text-muted hover:text-ink"}`} aria-label={METRICS[m].label}>{METRICS[m].short}</button>
              ))}
            </div>}
            table={<DataTable head={["Date", METRICS[metric].label]} rows={[...r.daily].reverse().map((d) => [longDate(d.date), METRICS[metric].format(d[metric])])} />}>
            {r.daily.some((d) => d[metric] > 0)
              ? <AreaChart height={280} minutes={metric === "focusMinutes"} label={METRICS[metric].label} format={METRICS[metric].format}
                  data={r.daily.map((d) => ({ key: d.date, label: longDate(d.date), short: shortDate(d.date, r.range), value: d[metric] }))} />
              : <Empty>{METRICS[metric].empty}</Empty>}
          </ChartFrame>

          <Consistency r={r} />

          <InsightCard r={r} />

          <ChartFrame title="Flashcards" icon={<Layers />} subtitle={`${r.cards.due} due now`}
            table={<DataTable head={["Review box", "Cards"]} rows={BOXES.map((b, i) => [b, r.cards.boxes[i]])} />}>
            {r.cards.boxes.some((n) => n > 0)
              ? <Donut size={132} centre={fmtInt(r.cards.boxes.reduce((a, b) => a + b, 0))} sub="cards" parts={BOXES.map((label, i) => ({ label, value: r.cards.boxes[i], color: `var(--viz-${i})` }))} />
              : <Empty>Create a flashcard deck to track what you've mastered.</Empty>}
          </ChartFrame>

          <ChartFrame title="Quiz accuracy" icon={<Brain />} subtitle="All time"
            actions={<Link to="/study" className="icon-btn h-8 w-8 border hairline" aria-label="Practice in Study Center" title="Practice"><ArrowUpRight className="h-4 w-4" /></Link>}>
            <Gauge value={r.quiz.attempts ? Math.round((r.quiz.correct / r.quiz.attempts) * 100) : null} label="Quiz accuracy"
              sub={r.quiz.attempts ? `${fmtInt(r.quiz.correct)} of ${fmtInt(r.quiz.attempts)} correct` : "Take a quiz to start"} />
          </ChartFrame>

          <ChartFrame className="md:col-span-2 xl:col-span-1" title="Assignments" icon={<ClipboardList />} subtitle="In your planner now"
            actions={<Link to="/study" className="icon-btn h-8 w-8 border hairline" aria-label="Open planner" title="Open planner"><ArrowUpRight className="h-4 w-4" /></Link>}>
            <Assignments a={r.assignments} />
          </ChartFrame>

          <ChartFrame className="md:col-span-2" title="Topic mastery" icon={<Target />} subtitle="Quiz accuracy by topic, weakest first"
            table={r.topics.length > 0 && <DataTable head={["Topic", "Accuracy", "Correct", "Attempts"]} rows={r.topics.map((t) => [t.name, `${Math.round((t.correct / t.attempts) * 100)}%`, t.correct, t.attempts])} />}>
            {r.topics.length ? <BarList columns={2} max={100} items={[...r.topics].sort((a, b) => a.correct / a.attempts - b.correct / b.attempts).map((t) => {
              const pct = Math.round((t.correct / t.attempts) * 100);
              return { key: t.name, value: pct, label: <>{t.name}{t.subject && <span className="text-faint"> · {t.subject}</span>}</>, display: `${pct}%`, title: `${t.correct} of ${t.attempts} correct` };
            })} /> : <Empty>Take a quiz in Study Center to see which topics need more practice.</Empty>}
          </ChartFrame>

          <ChartFrame className="md:col-span-2" title="AI use by feature" icon={<Sparkles />} subtitle={`${fmtInt(r.totals.aiRequests)} requests · ${fmtInt(r.totals.tokens)} tokens`}
            actions={<Link to="/settings?tab=usage" className="icon-btn h-8 w-8 border hairline" aria-label="Usage by model" title="Usage by model"><ArrowUpRight className="h-4 w-4" /></Link>}
            table={r.features.length > 0 && <DataTable head={["Feature", "Requests", "Input tokens", "Output tokens"]} rows={r.features.map((f) => [FEATURES[f.feature] ?? f.feature, f.requests, fmtInt(f.inputTokens), fmtInt(f.outputTokens)])} />}>
            {r.features.length ? <BarList columns={2} items={r.features.slice(0, 8).map((f) => ({ key: f.feature, value: f.requests, label: FEATURES[f.feature] ?? f.feature, display: fmtInt(f.requests), title: `${fmtInt(f.inputTokens + f.outputTokens)} tokens` }))} />
              : <Empty>No AI requests in this period. Add a provider key in Command Center to use AI features.</Empty>}
          </ChartFrame>

          <p className="flex items-start gap-2 text-xs text-muted md:col-span-2 xl:col-span-4"><Lock className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>Calculated on this device from your own Sentrix data. Nothing extra is tracked, and nothing here is sent anywhere.
            Clear it any time in <Link className="underline decoration-dotted underline-offset-2 hover:text-ink" to="/settings?tab=privacy">Privacy &amp; data</Link>.</span></p>
        </div>
      )}
    </div>
  );
}

/** KPI card: big number, change badge vs the previous period (arrow + text, never color alone), optional link. */
function Kpi({ icon, label, value, suffix, now, prev, hint, to, className = "" }: { icon: ReactNode; label: string; value: string; suffix?: string; now: number; prev: number; hint: string; to?: string; className?: string }) {
  const change = pctChange(now, prev);
  const neutral = "bg-[rgb(var(--c-ink)/0.08)] text-ink/80";
  const badge = change == null
    ? (now > 0 ? { cls: neutral, icon: <Sparkles className="h-3 w-3" />, text: "New", sr: "New this period" } : null)
    : change === 0 ? { cls: neutral, icon: <Minus className="h-3 w-3" />, text: "0%", sr: "No change from the prior period" }
    : change > 0 ? { cls: "bg-[rgb(var(--c-ok)/0.16)] text-ok", icon: <ArrowUpRight className="h-3 w-3" />, text: `+${change}%`, sr: `Up ${change}% from the prior period` }
    : { cls: "bg-[rgb(var(--c-danger)/0.16)] text-danger", icon: <ArrowDownRight className="h-3 w-3" />, text: `−${Math.abs(change)}%`, sr: `Down ${Math.abs(change)}% from the prior period` };
  return (
    <section className={`card card-hover reveal flex flex-col justify-between gap-5 p-5 ${className}`} aria-label={label}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm text-muted"><span className="grid h-7 w-7 place-items-center rounded-full border hairline text-ink/80 [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden>{icon}</span>{label}</span>
        {to && <Link to={to} className="icon-btn h-8 w-8 border hairline" aria-label={`Open ${label}`}><ArrowUpRight className="h-4 w-4" /></Link>}
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-display text-4xl font-semibold tabular-nums tracking-tight">{value}{suffix && <span className="ml-1 text-lg font-medium text-faint">{suffix}</span>}</span>
          {badge && <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold ${badge.cls}`}>{badge.icon}<span aria-hidden>{badge.text}</span><span className="sr-only">{badge.sr}</span></span>}
        </div>
        <p className="mt-1 text-xs text-faint">{hint} · vs prior period</p>
      </div>
    </section>
  );
}

function WhenYouWork({ r, className }: { r: AnalyticsReport; className: string }) {
  const { grid, parts, peak } = useMemo(() => {
    // r.heatmap is [weekday Mon..Sun][hour]; regroup to [3-hour block][weekday].
    const g = BLOCKS.map((b) => WEEKDAYS.map((_, d) => r.heatmap[d][b] + r.heatmap[d][b + 1] + r.heatmap[d][b + 2]));
    const byHour = Array.from({ length: 24 }, (_, h) => r.heatmap.reduce((s, row) => s + row[h], 0));
    const p = PARTS.map((x) => ({ ...x, value: Array.from({ length: x.to - x.from }, (_, i) => byHour[(x.from + i) % 24]).reduce((a, b) => a + b, 0) }));
    let best = { d: 0, h: 0, n: 0 };
    r.heatmap.forEach((row, d) => row.forEach((n, h) => { if (n > best.n) best = { d, h, n }; }));
    return { grid: g, parts: p, peak: best };
  }, [r.heatmap]);
  const top = [...parts].sort((a, b) => b.value - a.value)[0];
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <ChartFrame className={className} title="When you work" icon={<Clock />} subtitle="Questions, AI requests, focus sessions, notes and edits"
      table={<DataTable head={["Day", "Busiest hour", "Activities"]} rows={r.heatmap.map((row, d) => { const max = Math.max(...row); return [WEEKDAYS[d], max ? hourName(row.indexOf(max)) : "—", row.reduce((a, b) => a + b, 0)]; })} />}>
      {peak.n > 0 ? (
        <div className="flex h-full flex-col gap-4">
          <div className="mx-auto w-full max-w-md"><HeatGrid grid={grid} days={WEEKDAYS} rows={BLOCKS.map(hourName)} /></div>
          <div className="mt-auto space-y-3 border-t hairline pt-4">
            <SplitBar parts={parts} />
            <p className="flex gap-2 text-xs text-muted"><Lightbulb className="mt-px h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
              <span><strong className="text-ink">Pattern:</strong> {Math.round((top.value / total) * 100)}% of your activity is in the {top.label.toLowerCase()}, peaking {WEEKDAYS[peak.d]}s around {hourName(peak.h)}. Try scheduling focus sessions then.</span></p>
          </div>
        </div>
      ) : <Empty>Your most productive hours appear once you've used Sentrix for a bit.</Empty>}
    </ChartFrame>
  );
}

/** Streak + a strip of active/inactive days for the selected range. */
function Consistency({ r }: { r: AnalyticsReport }) {
  const days = r.daily.map((d) => ({ date: d.date, active: d.focusMinutes + d.messages + d.aiRequests + d.notes > 0 }));
  const cols = r.range <= 7 ? 7 : r.range <= 30 ? 10 : 15;
  return (
    <ChartFrame title="Consistency" icon={<Flame />} subtitle={`${r.totals.activeDays} active of ${r.range} days`}>
      <div className="flex items-end gap-6">
        <div><div className="font-display text-4xl font-semibold tabular-nums leading-none">{r.streak.current}</div><div className="mt-1 text-xs text-muted">day streak</div></div>
        <div><div className="font-display text-2xl font-medium tabular-nums leading-none text-ink/70">{r.streak.best}</div><div className="mt-1 text-xs text-muted">best</div></div>
      </div>
      <ol className="mt-5 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} aria-label="Active days, oldest first">
        {days.map((d, i) => (
          <li key={d.date} title={`${longDate(d.date)}: ${d.active ? "active" : "no activity"}`} aria-label={`${longDate(d.date)}: ${d.active ? "active" : "no activity"}`}
            className="viz-cell h-3.5 rounded-[4px]" style={{ background: d.active ? "var(--viz-series)" : "var(--viz-empty)", animationDelay: `${i * 12}ms` }} />
        ))}
      </ol>
      <div className="mt-2 flex items-center gap-3 text-[11px] text-muted" aria-hidden>
        <span className="flex items-center gap-1"><span className="viz-swatch h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--viz-series)" }} />Active</span>
        <span className="flex items-center gap-1"><span className="viz-swatch h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--viz-empty)" }} />No activity</span>
      </div>
    </ChartFrame>
  );
}

/**
 * Highlighted tip, picked by simple rules from the numbers on this page (not AI; nothing is sent anywhere).
 * The bar under it shows the last 7 days as active/inactive.
 */
function InsightCard({ r }: { r: AnalyticsReport }) {
  const weakest = [...r.topics].filter((t) => t.attempts >= 3).sort((a, b) => a.correct / a.attempts - b.correct / b.attempts)[0];
  const weakPct = weakest ? Math.round((weakest.correct / weakest.attempts) * 100) : null;
  const focusChange = pctChange(r.totals.focusMinutes, r.totals.previous.focusMinutes);
  let text: ReactNode;
  let action: { to: string; label: string } | null = null;
  if (r.assignments.overdue > 0) { text = <>You have <Hl>{r.assignments.overdue} overdue</Hl> {r.assignments.overdue === 1 ? "assignment" : "assignments"}. Clearing them first frees up the rest of your week.</>; action = { to: "/study", label: "Open planner" }; }
  else if (weakest && weakPct != null && weakPct < 70) { text = <>Practice <Hl>{weakest.name}</Hl> next. You're at {weakPct}% there, your lowest topic.</>; action = { to: "/study", label: "Practice now" }; }
  else if (r.cards.due > 0) { text = <><Hl>{r.cards.due} flashcards</Hl> are due. A short review now keeps them from slipping back.</>; action = { to: "/study", label: "Review cards" }; }
  else if (focusChange != null && focusChange > 0) { text = <>Focus time is <Hl>up {focusChange}%</Hl> on the previous {r.range} days. Keep the rhythm going.</>; }
  else { text = <>Start a <Hl>25-minute</Hl> focus session to build today's momentum.</>; action = { to: "/study", label: "Start focus" }; }
  const last7 = r.daily.slice(-7).map((d) => d.focusMinutes + d.messages + d.aiRequests + d.notes > 0);
  return (
    <section className="card-plum reveal relative flex flex-col justify-between overflow-hidden p-5" aria-label="Tip">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" aria-hidden />
      <div className="pointer-events-none absolute right-5 top-5 flex gap-1.5 opacity-60" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="h-1 w-1 animate-float rounded-full bg-white" style={{ animationDelay: `${i * 0.6}s` }} />)}</div>
      <div>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium"><Lightbulb className="h-3 w-3" aria-hidden /> Next step</p>
        <p className="mt-4 font-display text-xl font-medium leading-snug">{text}</p>
      </div>
      <div className="mt-5">
        <div className="mb-1.5 flex justify-between text-[11px] opacity-90"><span>Last 7 days</span><span>{last7.filter(Boolean).length}/7 active</span></div>
        <div className="flex gap-1" aria-hidden>{last7.map((a, i) => <span key={i} className={`h-2 flex-1 rounded-full ${a ? "bg-white" : "bg-white/25"}`} />)}</div>
        {action && <Link to={action.to} className="btn-pill mt-4 inline-flex">{action.label}</Link>}
      </div>
    </section>
  );
}
const Hl = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[0.9em] text-[#5a0000]">{children}</span>;

function Assignments({ a }: { a: AnalyticsReport["assignments"] }) {
  const total = a.todo + a.inProgress + a.done;
  if (!total) return <Empty>Add assignments in Study Center's planner to track them here.</Empty>;
  const pct = Math.round((a.done / total) * 100);
  const segs = Math.min(Math.max(total, 10), 40);
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-baseline justify-between"><span className="font-display text-4xl font-semibold tabular-nums">{pct}%</span><span className="text-xs text-muted">{a.done} of {total} done</span></div>
        <div className="mt-2 flex h-2 gap-[2px]" role="progressbar" aria-label="Assignments completed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          {Array.from({ length: segs }, (_, i) => <span key={i} className="viz-hbar flex-1 rounded-full" style={{ background: i < Math.round((a.done / total) * segs) ? "var(--viz-series)" : "var(--viz-empty)", animationDelay: `${i * 40}ms` }} />)}
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {([["To do", a.todo], ["Doing", a.inProgress], ["Done", a.done]] as const).map(([l, n]) => (
          <div key={l} className="rounded-2xl border hairline px-1 py-2"><dt className="text-[11px] text-muted">{l}</dt><dd className="font-display text-lg tabular-nums">{n}</dd></div>
        ))}
      </dl>
      {a.overdue > 0 && (
        <Link to="/study" className="flex items-center gap-2 rounded-2xl border border-[rgb(var(--c-ember)/0.4)] bg-[rgb(var(--c-accent)/0.12)] px-3 py-2 text-xs transition hover:bg-[rgb(var(--c-accent)/0.2)]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-accent" aria-hidden /><span><strong>{a.overdue} overdue</strong> — open the planner</span>
        </Link>
      )}
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <div className="grid min-h-[120px] place-items-center rounded-2xl border border-dashed hairline px-6 py-8 text-center text-sm text-muted">{children}</div>;

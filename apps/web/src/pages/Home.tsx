import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BarChart3, Maximize2, Minus, TrendingDown, TrendingUp, Mic, MicOff, SendHorizontal } from "lucide-react";
import { getMode, type AnalyticsReport } from "@sentrix/shared";
import { api } from "../lib/api";
import { useLoad, useReveal } from "../lib/hooks";
import { useApp } from "../lib/state";
import { fmtMinutes, pctChange } from "../lib/format";
import { ProgressBar, ProgressRing } from "../components/ui";

interface Assignment { id: string; title: string; subject: string | null; due_at: string | null; status: string; progress: number }
interface Lesson { id: string; title: string; subject: string | null; status: string; created_at: string; reviewed_at: string | null }

const DAY = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const HOURS = Array.from({ length: 15 }, (_, i) => i + 8); // 8:00 – 22:00
const ROW = 64; // px per hour
const LESSON_PROGRESS: Record<string, number> = { "to-review": 10, summarized: 55, "needs-practice": 75, reviewed: 100 };
const LESSON_NOTE: Record<string, string> = { "to-review": "Ready when you are", summarized: "Notes are ready to review", "needs-practice": "A little more practice", reviewed: "You reviewed this" };
const TIPS: [string, string][] = [["Quiz me", "Quiz me on my weakest topic"], ["Plan my week", "Make a study plan for this week"], ["Explain simply", "Explain my last lesson simply"]];

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

function CalendarCard({ assignments }: { assignments: Assignment[] }) {
  const today = new Date();
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(today); d.setDate(today.getDate() - today.getDay() + i); return d; }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [day, setDay] = useState(today);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(id); }, []);
  const items = assignments.filter((a) => a.due_at && sameDay(new Date(a.due_at), day));
  const nowOffset = (now.getHours() + now.getMinutes() / 60 - HOURS[0]) * ROW;
  const showNow = sameDay(day, now) && nowOffset >= 0 && nowOffset <= HOURS.length * ROW;
  const nav = useNavigate();

  return (
    <section className="reveal card glow-bl flex h-full min-h-[640px] flex-col p-5 sm:p-6" aria-label="Calendar">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-display text-2xl font-medium">Calendar <span className="text-muted">({items.length})</span></h2>
        <Link to="/study?tab=planner" className="icon-btn" aria-label="Open planner"><Maximize2 className="h-4 w-4" /></Link>
      </div>
      <div className="mb-5 grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="Day">
        {week.map((d) => {
          const active = sameDay(d, day);
          const has = assignments.some((a) => a.due_at && sameDay(new Date(a.due_at), d));
          return (
            <button key={d.toISOString()} role="radio" aria-checked={active} aria-label={d.toDateString()} onClick={() => setDay(d)}
              className="pill-day">
              <span>{DAY[d.getDay()]}</span><span className="font-semibold tabular-nums">{String(d.getDate()).padStart(2, "0")}</span>
              {has && !active && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-accent" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="relative flex-1 overflow-y-auto pr-1">
        <div className="relative" style={{ height: HOURS.length * ROW }}>
          {HOURS.map((h, i) => (
            <div key={h} className="absolute inset-x-0 flex items-center gap-3" style={{ top: i * ROW }}>
              <span className="w-12 shrink-0 text-sm tabular-nums text-muted">{h}:00</span>
              <span className="h-px flex-1 border-t border-dashed border-[rgb(var(--c-gun)/0.5)]" />
            </div>
          ))}
          {items.map((a) => {
            const d = new Date(a.due_at!);
            const top = Math.max(0, (d.getHours() + d.getMinutes() / 60 - HOURS[0]) * ROW - ROW / 2);
            return (
              <div key={a.id} className="event-glass absolute left-16 right-0 animate-rise p-4" style={{ top }}>
                <div className="text-sm font-medium tabular-nums">| Due {d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>
                <div className="mt-2 flex items-end justify-between gap-3">
                  <div><div className="font-medium leading-snug">{a.title}</div><div className="text-xs text-muted">{a.subject ?? "General"} · {a.progress}%</div></div>
                  <button className="btn-pill shrink-0 px-6" onClick={() => nav("/study?tab=planner")}>Open</button>
                </div>
              </div>
            );
          })}
          {showNow && (
            <div className="pointer-events-none absolute inset-x-0 flex items-center" style={{ top: nowOffset - 14 }} aria-label="Current time">
              <span className="rounded-full bg-gradient-to-b from-[#b31212] to-[#6e0000] px-3 py-1 text-sm font-semibold tabular-nums text-white shadow-[0_0_18px_rgb(220_20_20/0.8)]">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              <span className="h-[2px] flex-1 bg-[#c4161a] shadow-[0_0_10px_rgb(220_20_20/0.9)]" />
            </div>
          )}
        </div>
        {!items.length && <p className="absolute inset-x-0 top-24 text-center text-sm text-muted">Nothing due this day. <Link className="underline decoration-accent/50 underline-offset-2" to="/study?tab=planner">Add an assignment</Link></p>}
      </div>
    </section>
  );
}

function AssistantCard() {
  const nav = useNavigate();
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const Recognition = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
  const ask = (q: string) => { if (q.trim()) nav(`/assistant?q=${encodeURIComponent(q.trim())}`); };
  const listen = () => {
    if (!Recognition) return;
    const rec = new Recognition();
    rec.lang = navigator.language;
    rec.interimResults = false;
    rec.onresult = (e: any) => setText(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    rec.start();
    setListening(true);
  };
  return (
    <section className="reveal card flex min-h-[360px] flex-col p-5 sm:p-6" aria-label="AI Assistant">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-medium">AI Assistant</h2>
        <Link to="/assistant" className="icon-btn" aria-label="Open the assistant"><Maximize2 className="h-4 w-4" /></Link>
      </div>
      <div className="flex flex-1 items-center justify-center py-4"><div className={`orb-ai h-28 w-28 ${listening ? "thinking" : ""}`} aria-hidden /></div>
      <div className="mb-3 flex flex-wrap justify-center gap-2 sm:flex-nowrap">
        {TIPS.map(([l, t]) => <button key={l} onClick={() => ask(t)} title={t} className="tip-chip whitespace-nowrap !px-3.5 text-xs">{l}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="ask-pill flex items-center gap-2 rounded-full p-1.5 pl-2 text-white">
        {Recognition && <button type="button" onClick={listen} className="flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-white/10" aria-label={listening ? "Listening" : "Speak your question"}>{listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}</button>}
        <label className="sr-only" htmlFor="home-ask">Ask Sentrix</label>
        <input id="home-ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask me about…" className="h-10 flex-1 bg-transparent px-2 text-sm text-white outline-none placeholder:text-white/60" />
        <button className="flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-white/10" aria-label="Send"><SendHorizontal className="h-5 w-5" /></button>
      </form>
    </section>
  );
}

/** "Your week" — the last 7 days from Analytics, computed on this device. */
function WeekSnapshot() {
  const tz = -new Date().getTimezoneOffset();
  const { data: r, loading } = useLoad(() => api.get<AnalyticsReport>(`/api/analytics?range=7&tz=${tz}`));
  if (!r) return <section className="card glow-t p-6" aria-label="Your week" aria-busy={loading}><div className="skeleton h-40" /></section>;
  const change = pctChange(r.totals.focusMinutes, r.totals.previous.focusMinutes);
  const Trend = change == null || change === 0 ? Minus : change > 0 ? TrendingUp : TrendingDown;
  const acc = r.quiz.attempts ? Math.round((r.quiz.correct / r.quiz.attempts) * 100) : null;
  const max = Math.max(1, ...r.daily.map((d) => d.focusMinutes));
  const today = r.daily.length - 1;
  return (
    <section className="reveal card glow-t p-5 sm:p-6" aria-labelledby="week-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="week-title" className="font-display text-xl font-medium">Your week</h2>
        <Link to="/analytics" className="group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-muted transition hover:bg-[var(--glass-strong)] hover:text-ink">
          <BarChart3 className="h-3.5 w-3.5" aria-hidden /> Analytics <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-[rgb(var(--c-gun)/0.35)] text-center">
        <div className="px-1"><dt className="sr-only">Focus time</dt><dd className="font-display text-2xl font-medium tabular-nums">{fmtMinutes(r.totals.focusMinutes)}</dd>
          <dd className="mt-0.5 text-xs text-muted">Focus time</dd>
          <dd className="mt-1 flex items-center justify-center gap-1 whitespace-nowrap text-[11px] text-faint"><Trend className="h-3 w-3 shrink-0" aria-hidden />{change == null ? (r.totals.focusMinutes ? "New this week" : "No sessions yet") : change === 0 ? "Same as last week" : <><span className="sr-only">{change > 0 ? "Up" : "Down"}</span>{`${change > 0 ? "+" : "−"}${Math.abs(change)}% vs last week`}</>}</dd></div>
        <div className="px-1"><dt className="sr-only">Streak</dt><dd className="font-display text-2xl font-medium tabular-nums">{r.streak.current}<span className="text-base text-muted"> {r.streak.current === 1 ? "day" : "days"}</span></dd>
          <dd className="mt-0.5 text-xs text-muted">Streak</dd><dd className="mt-1 text-[11px] text-faint">Best {r.streak.best}</dd></div>
        <div className="px-1"><dt className="sr-only">Quiz accuracy</dt><dd className="font-display text-2xl font-medium tabular-nums">{acc == null ? "—" : `${acc}%`}</dd>
          <dd className="mt-0.5 text-xs text-muted">Quiz accuracy</dd><dd className="mt-1 text-[11px] text-faint">{r.quiz.attempts ? `${r.quiz.correct}/${r.quiz.attempts} correct` : "Take a quiz"}</dd></div>
      </dl>
      <figure className="mt-5">
        <figcaption className="sr-only">Focus time per day, last 7 days: {r.daily.map((d) => `${weekday(d.date)} ${fmtMinutes(d.focusMinutes)}`).join(", ")}</figcaption>
        <ol className="flex h-20 items-end gap-2" aria-hidden>
          {r.daily.map((d, i) => (
            <li key={d.date} className="group relative flex h-full flex-1 flex-col items-center justify-end" title={`${weekday(d.date)}: ${fmtMinutes(d.focusMinutes)} focus`}>
              <span className="pointer-events-none absolute -top-5 text-[10px] tabular-nums text-muted opacity-0 transition group-hover:opacity-100">{fmtMinutes(d.focusMinutes)}</span>
              <span className="viz-bar w-full max-w-7 rounded-t-[4px] transition-[filter] group-hover:brightness-125"
                style={{ height: `${Math.max(d.focusMinutes ? 6 : 2, (d.focusMinutes / max) * 100)}%`, background: d.focusMinutes ? "var(--viz-series)" : "var(--viz-empty)", animationDelay: `${i * 50}ms` }} />
            </li>
          ))}
        </ol>
        <div className="mt-1.5 flex gap-2 text-center text-[10px] text-faint" aria-hidden>
          {r.daily.map((d, i) => <span key={d.date} className={`flex-1 ${i === today ? "font-semibold text-ink" : ""}`}>{i === today ? "Today" : weekday(d.date).slice(0, 2)}</span>)}
        </div>
      </figure>
    </section>
  );
}
const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: "short" });

export default function Home() {
  const { mode } = useApp();
  const root = useReveal<HTMLDivElement>();
  const nav = useNavigate();
  const assignments = useLoad(() => api.get<Assignment[]>("/api/assignments"));
  const lessons = useLoad(() => api.get<Lesson[]>("/api/lessons"));

  const lessonList = lessons.data ?? [];
  const reviewed = lessonList.filter((l) => l.status === "reviewed").length;
  const pct = lessonList.length ? (reviewed / lessonList.length) * 100 : 0;
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning!" : hour < 18 ? "Good afternoon!" : "Good evening!";

  return (
    <div ref={root} className="grid grid-cols-1 gap-4 pb-4 lg:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[repeat(3,minmax(0,1fr))]">
      <div className="lg:row-span-2"><CalendarCard assignments={assignments.data ?? []} /></div>

      <div className="flex flex-col gap-4">
        <WeekSnapshot />

        <section className="reveal card glow-l flex items-center justify-around gap-4 p-6" aria-label="Lessons">
          <div className="text-center"><div className="font-display text-3xl font-medium tabular-nums">{reviewed}/{lessonList.length}</div><div className="mt-1 text-ink/85">Lessons reviewed</div></div>
          <ProgressRing value={pct} size={136} stroke={11} label="Lessons reviewed" />
        </section>

        <section className="reveal card flex-1 p-5 sm:p-6" aria-label="Last lessons">
          <h2 className="mb-4 font-display text-2xl font-medium">Last lesson</h2>
          {lessons.loading ? <div className="skeleton h-36" /> : lessonList.length ? (
            <ul className="space-y-3">
              {lessonList.slice(0, 2).map((l) => (
                <li key={l.id} className="card-plum p-5 transition duration-300 ease-spring hover:-translate-y-0.5">
                  <h3 className="font-display text-lg font-medium">{l.title}</h3>
                  <p className="mt-2 flex items-center gap-2 text-xs opacity-90"><span className="orb-ai h-5 w-5" aria-hidden />{LESSON_NOTE[l.status]}</p>
                  <div className="mt-3"><ProgressBar value={LESSON_PROGRESS[l.status] ?? 0} label={`${l.title} progress`} /><div className="mt-1 flex justify-end"><span className="badge-pct">{LESSON_PROGRESS[l.status] ?? 0}%</span></div></div>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-sm opacity-90">{ago(l.reviewed_at ?? l.created_at)}</span>
                    <button className="btn-pill px-7" onClick={() => nav(`/video?lesson=${l.id}`)}>Continue</button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="card-plum p-5">
              <h3 className="font-display text-lg font-medium">Catch up on a lesson</h3>
              <p className="mt-1 text-sm opacity-90">Add a lesson's captions or transcript and Sentrix will build notes, key moments and a quiz.</p>
              <div className="mt-4 flex justify-end"><button className="btn-pill px-7" onClick={() => nav("/video")}>Start</button></div>
            </div>
          )}
        </section>
      </div>

      <div className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
        <section className="reveal card glow-br relative min-h-[300px] overflow-hidden p-6 sm:p-8" aria-label="Greeting">
          <h2 className="font-display text-3xl font-medium">{hello}</h2>
          <p className="mt-2 text-lg text-ink/90">Ready to make progress today?</p>
          <p className="mt-1 max-w-[60%] text-sm text-faint">{getMode(mode).name} mode · {getMode(mode).tagline}</p>
          <div className="pointer-events-none absolute bottom-7 right-7" aria-hidden><div className="orb-ai h-32 w-32" /></div>
          <div className="relative z-10 mt-8 flex max-w-[60%] flex-col items-start gap-2"><Link to="/lens" className="btn-pill">Analyse a screenshot</Link><Link to="/study" className="btn-outline">Study Center</Link></div>
        </section>
        <AssistantCard />
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Brain, Pause, Play, Plus, RotateCcw, Search, Sparkles, Trash2 } from "lucide-react";
import type { QuizItem } from "@sentrix/shared";
import { api, errorMessage } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useApp } from "../lib/state";
import { EmptyState, ErrorBanner, Markdown, Modal, PageHeader, ProgressBar, ProgressRing, SentinelLoader } from "../components/ui";
import { QuizRunner } from "../components/QuizRunner";

const TABS = [["flashcards", "Flashcards"], ["quiz", "Practice quiz"], ["notes", "Smart notes"], ["planner", "Planner"], ["focus", "Focus"], ["progress", "Progress"]] as const;
type Tab = (typeof TABS)[number][0];

export default function Study() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "flashcards";
  return (
    <div className="pb-6">
      <PageHeader icon={<Brain className="h-5 w-5" />} title="Study Center" subtitle="Practice, organise and track what you're learning." />
      <div role="tablist" aria-label="Study tools" className="mb-4 flex flex-wrap gap-1.5">
        {TABS.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={`chip px-4 py-2 text-sm ${tab === id ? "chip-active" : "hover:text-ink"}`} onClick={() => setParams({ tab: id })}>{l}</button>)}
      </div>
      <div role="tabpanel" className="animate-fade">
        {tab === "flashcards" && <Flashcards />}{tab === "quiz" && <Quiz />}{tab === "notes" && <Notes />}
        {tab === "planner" && <Planner />}{tab === "focus" && <Focus />}{tab === "progress" && <ProgressView />}
      </div>
    </div>
  );
}

function Generator({ kind, onDone }: { kind: "flashcards" | "quiz"; onDone: (data: any) => void }) {
  const { hasProvider } = useApp();
  const [material, setMaterial] = useState("");
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState("medium");
  const [types, setTypes] = useState<string[]>(["multiple-choice"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true); setError(null);
    try { onDone(await api.post("/api/study/generate", { kind, material, count, difficulty, questionTypes: types })); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="card space-y-3 p-5">
      <h2 className="font-display text-lg font-medium">Generate {kind === "quiz" ? "a practice quiz" : "flashcards"}</h2>
      <textarea aria-label="Study material" rows={6} className="input" placeholder="Paste notes, a textbook section, or a transcript…" value={material} onChange={(e) => setMaterial(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-muted" htmlFor={`${kind}-count`}>Count</label>
        <input id={`${kind}-count`} type="number" min={1} max={40} className="input w-20" value={count} onChange={(e) => setCount(Number(e.target.value))} />
        <select aria-label="Difficulty" className="input w-auto" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>{["easy", "medium", "hard"].map((d) => <option key={d}>{d}</option>)}</select>
        {kind === "quiz" && ["multiple-choice", "true-false", "short-answer"].map((t) => (
          <label key={t} className={`chip cursor-pointer ${types.includes(t) ? "chip-active" : ""}`}><input type="checkbox" className="sr-only" checked={types.includes(t)} onChange={() => setTypes((x) => x.includes(t) ? (x.length > 1 ? x.filter((y) => y !== t) : x) : [...x, t])} />{t}</label>
        ))}
        <div className="flex-1" />
        <button className="btn-primary" onClick={run} disabled={busy || material.trim().length < 20 || !hasProvider}><Sparkles className="h-4 w-4" /> {busy ? "Generating…" : "Generate"}</button>
      </div>
      <ErrorBanner message={error} />
    </div>
  );
}

function Flashcards() {
  const { toast } = useApp();
  const decks = useLoad(() => api.get<{ id: string; title: string; cards: number; due: number }[]>("/api/decks"));
  const [study, setStudy] = useState<{ deck: string; cards: { id: string; front: string; back: string }[]; i: number; flipped: boolean } | null>(null);
  const startDeck = async (id: string, dueOnly: boolean) => {
    const cards = await api.get<{ id: string; front: string; back: string }[]>(`/api/decks/${id}/cards${dueOnly ? "?due=1" : ""}`);
    if (!cards.length) { toast("Nothing due — come back later, or study all cards.", "info"); return; }
    setStudy({ deck: id, cards, i: 0, flipped: false });
  };
  const grade = async (knew: boolean) => {
    if (!study) return;
    await api.post(`/api/cards/${study.cards[study.i].id}/review`, { knew });
    if (study.i + 1 >= study.cards.length) { setStudy(null); decks.reload(); toast("Session complete", "success"); }
    else setStudy({ ...study, i: study.i + 1, flipped: false });
  };
  const card = study?.cards[study.i];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        {study && card ? (
          <div className="card space-y-4 p-6">
            <div className="flex items-center gap-3 text-xs text-muted"><span>Card {study.i + 1} / {study.cards.length}</span><div className="flex-1"><ProgressBar value={(study.i / study.cards.length) * 100} label="Session progress" /></div><button className="btn-ghost py-1 text-xs" onClick={() => setStudy(null)}>End</button></div>
            <button onClick={() => setStudy({ ...study, flipped: !study.flipped })} aria-label={study.flipped ? "Show question" : "Show answer"} className="relative block h-64 w-full [perspective:1200px]">
              <div className="relative h-full w-full transition duration-500 ease-spring [transform-style:preserve-3d]" style={{ transform: study.flipped ? "rotateY(180deg)" : "none" }}>
                <div className="card-plum absolute inset-0 flex items-center justify-center p-6 text-center font-display text-xl [backface-visibility:hidden]">{card.front}</div>
                <div className="absolute inset-0 flex items-center justify-center rounded-[24px] border hairline bg-raised p-6 text-center text-lg [backface-visibility:hidden] [transform:rotateY(180deg)]">{card.back}</div>
              </div>
            </button>
            <div className="flex justify-center gap-2">{study.flipped ? (<><button className="btn-outline" onClick={() => grade(false)}>Still learning</button><button className="btn-primary" onClick={() => grade(true)}>I knew it</button></>) : <button className="btn-lav" onClick={() => setStudy({ ...study, flipped: true })}>Flip card</button>}</div>
          </div>
        ) : (
          <Generator kind="flashcards" onDone={async (d) => { await api.post("/api/decks", { title: d.title, cards: d.cards }); decks.reload(); toast(`Created “${d.title}”`, "success"); }} />
        )}
      </div>
      <div className="card p-5">
        <h2 className="mb-3 font-display text-lg font-medium">Decks</h2>
        {decks.loading ? <div className="skeleton h-24" /> : decks.data?.length ? (
          <ul className="space-y-2">{decks.data.map((d) => (
            <li key={d.id} className="rounded-2xl border hairline p-3">
              <div className="flex items-center justify-between"><span className="font-medium">{d.title}</span><button className="icon-btn h-7 w-7" aria-label={`Delete ${d.title}`} onClick={async () => { if (confirm(`Delete “${d.title}”?`)) { await api.del(`/api/decks/${d.id}`); decks.reload(); } }}><Trash2 className="h-3.5 w-3.5" /></button></div>
              <div className="text-xs text-muted">{d.cards} cards · {d.due ?? 0} due</div>
              <div className="mt-2 flex gap-1.5"><button className="btn-primary py-1 text-xs" onClick={() => startDeck(d.id, true)}>Review due</button><button className="btn-ghost py-1 text-xs" onClick={() => startDeck(d.id, false)}>Study all</button></div>
            </li>))}</ul>
        ) : <p className="text-sm text-muted">Generate a deck from your notes, documents or a lesson.</p>}
      </div>
    </div>
  );
}

function Quiz() {
  const [quiz, setQuiz] = useState<{ title: string; items: QuizItem[] } | null>(null);
  return quiz ? (
    <div className="card space-y-3 p-6"><div className="flex items-center justify-between"><h2 className="font-display text-lg font-medium">{quiz.title}</h2><button className="btn-ghost text-xs" onClick={() => setQuiz(null)}>New quiz</button></div><QuizRunner items={quiz.items} /></div>
  ) : <Generator kind="quiz" onDone={setQuiz} />;
}

interface Note { id: string; title: string; body: string; subject: string | null; tags: string[]; updated_at: string }
function Notes() {
  const { toast, hasProvider } = useApp();
  const [q, setQ] = useState("");
  const notes = useLoad(() => api.get<Note[]>(`/api/notes${q ? `?q=${encodeURIComponent(q)}` : ""}`), [q]);
  const [edit, setEdit] = useState<Partial<Note> | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const save = async () => {
    if (!edit?.title?.trim()) return;
    const body = { title: edit.title, body: edit.body ?? "", subject: edit.subject || null, tags: edit.tags ?? [] };
    if (edit.id) await api.put(`/api/notes/${edit.id}`, body); else await api.post("/api/notes", body);
    setEdit(null); notes.reload(); toast("Note saved", "success");
  };
  const summarize = async (id: string) => { setSummary("…"); try { setSummary((await api.post<{ summary: string }>(`/api/notes/${id}/summarize`)).summary); } catch (e) { setSummary(null); toast(errorMessage(e), "error"); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-faint" aria-hidden /><input aria-label="Search notes" className="input pl-9" placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn-primary" onClick={() => setEdit({ title: "", body: "" })}><Plus className="h-4 w-4" /> New note</button>
      </div>
      {notes.data?.length === 0 && <div className="card"><EmptyState icon={<Brain className="h-6 w-6" />} title="No notes yet">Create notes here, or save them from lessons and Lens.</EmptyState></div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {notes.data?.map((n) => (
          <article key={n.id} className="card card-hover flex flex-col p-5">
            <h3 className="font-display font-medium">{n.title}</h3>
            <p className="mt-1 line-clamp-4 flex-1 whitespace-pre-wrap text-sm text-muted">{n.body}</p>
            <div className="mt-3 flex items-center gap-1.5 text-xs text-faint">{n.subject && <span className="chip py-0.5">{n.subject}</span>}{new Date(n.updated_at).toLocaleDateString()}
              <div className="flex-1" />
              <button className="btn-ghost px-2 py-1 text-xs" disabled={!hasProvider} onClick={() => summarize(n.id)}>Summarize</button>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEdit(n)}>Edit</button>
              <button className="icon-btn h-7 w-7" aria-label={`Delete ${n.title}`} onClick={async () => { if (confirm("Delete this note?")) { await api.del(`/api/notes/${n.id}`); notes.reload(); } }}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          </article>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit note" : "New note"} wide>
        <div className="space-y-3">
          <input aria-label="Title" className="input" placeholder="Title" value={edit?.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
          <input aria-label="Subject" className="input" placeholder="Subject" value={edit?.subject ?? ""} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} />
          <textarea aria-label="Note body" rows={12} className="input" placeholder="Markdown supported" value={edit?.body ?? ""} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
          <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" onClick={save} disabled={!edit?.title?.trim()}>Save</button></div>
        </div>
      </Modal>
      <Modal open={!!summary} onClose={() => setSummary(null)} title="Summary">{summary === "…" ? <SentinelLoader label="Summarizing" /> : <Markdown>{summary ?? ""}</Markdown>}</Modal>
    </div>
  );
}

interface Assignment { id: string; title: string; subject: string | null; due_at: string | null; status: "todo" | "in-progress" | "done"; progress: number; notes: string | null }
function Planner() {
  const list = useLoad(() => api.get<Assignment[]>("/api/assignments"));
  const [form, setForm] = useState({ title: "", subject: "", due: "" });
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    try {
      await api.post("/api/assignments", { title: form.title, subject: form.subject || null, dueAt: form.due ? new Date(form.due).toISOString() : null });
      setForm({ title: "", subject: "", due: "" }); list.reload();
    } catch (e) { setError(errorMessage(e)); }
  };
  const update = async (a: Assignment, patch: Partial<Assignment>) => {
    const n = { ...a, ...patch };
    await api.put(`/api/assignments/${a.id}`, { title: n.title, subject: n.subject, dueAt: n.due_at, status: n.status, progress: n.progress, notes: n.notes });
    list.reload();
  };
  const subjects = [...new Set((list.data ?? []).map((a) => a.subject).filter(Boolean))] as string[];
  return (
    <div className="space-y-4">
      <form className="card flex flex-wrap items-end gap-2 p-4" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div className="min-w-[200px] flex-1"><label className="label" htmlFor="as-title">Assignment</label><input id="as-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
        <div><label className="label" htmlFor="as-subj">Subject</label><input id="as-subj" list="subjects" className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /><datalist id="subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist></div>
        <div><label className="label" htmlFor="as-due">Due</label><input id="as-due" type="datetime-local" className="input" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} /></div>
        <button className="btn-primary" disabled={!form.title.trim()}><Plus className="h-4 w-4" /> Add</button>
      </form>
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <div className="grid gap-4 lg:grid-cols-3">
        {(["todo", "in-progress", "done"] as const).map((status) => (
          <section key={status} className="card p-4" aria-label={status}>
            <h2 className="mb-3 font-display text-lg font-medium capitalize">{status.replace("-", " ")} <span className="text-muted">({list.data?.filter((a) => a.status === status).length ?? 0})</span></h2>
            <ul className="space-y-2">{list.data?.filter((a) => a.status === status).map((a) => {
              const overdue = a.due_at && a.status !== "done" && new Date(a.due_at) < new Date();
              return (
                <li key={a.id} className={`rounded-2xl border p-3 ${overdue ? "border-danger/40" : "hairline"}`}>
                  <div className="flex items-start gap-2"><div className="flex-1"><div className="font-medium">{a.title}</div><div className={`text-xs ${overdue ? "text-danger" : "text-muted"}`}>{a.subject ?? "General"}{a.due_at ? ` · ${overdue ? "overdue " : "due "}${new Date(a.due_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</div></div>
                    <button className="icon-btn h-7 w-7" aria-label={`Delete ${a.title}`} onClick={async () => { await api.del(`/api/assignments/${a.id}`); list.reload(); }}><Trash2 className="h-3.5 w-3.5" /></button></div>
                  <label className="mt-2 flex items-center gap-2 text-xs text-muted">Progress<input type="range" min={0} max={100} step={10} value={a.progress} onChange={(e) => update(a, { progress: Number(e.target.value), status: Number(e.target.value) === 100 ? "done" : a.status === "todo" && Number(e.target.value) > 0 ? "in-progress" : a.status })} className="flex-1 accent-[rgb(var(--c-accent))]" />{a.progress}%</label>
                  <div className="mt-2 flex gap-1">{(["todo", "in-progress", "done"] as const).filter((s) => s !== status).map((s) => <button key={s} className="btn-ghost px-2 py-0.5 text-xs" onClick={() => update(a, { status: s, progress: s === "done" ? 100 : a.progress })}>→ {s}</button>)}</div>
                </li>
              );
            })}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Focus() {
  const { settings, setMode, mode } = useApp();
  const [minutes, setMinutes] = useState(25);
  const [goal, setGoal] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const startMin = useRef(25);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setLeft((l) => (l == null ? l : Math.max(0, l - 1))), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (left !== 0 || !running) return;
    setRunning(false);
    api.post("/api/focus", { minutes: startMin.current, goal: goal || null, completed: true }).catch(() => undefined);
    if (settings.notifications.focusTimer && "Notification" in window && Notification.permission === "granted") new Notification("Focus session complete", { body: goal || "Take a short break." });
  }, [left, running]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = () => {
    startMin.current = minutes; setLeft(minutes * 60); setRunning(true);
    if (settings.notifications.focusTimer && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
  };
  const stop = () => { if (left != null && startMin.current * 60 - left >= 60) api.post("/api/focus", { minutes: Math.round((startMin.current * 60 - left) / 60), goal: goal || null, completed: false }).catch(() => undefined); setRunning(false); setLeft(null); };
  const total = startMin.current * 60;
  const pct = left == null ? 0 : ((total - left) / total) * 100;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card flex flex-col items-center gap-5 p-8">
        <ProgressRing value={pct} size={220} stroke={14} label="Focus session" />
        <div className="font-display text-5xl font-semibold tabular-nums" aria-live="off">{left == null ? `${minutes}:00` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</div>
        <div className="flex gap-2">
          {left == null ? <button className="btn-primary px-8" onClick={start}><Play className="h-4 w-4" /> Start</button> : (<>
            <button className="btn-outline" onClick={() => setRunning(!running)}>{running ? <><Pause className="h-4 w-4" /> Pause</> : <><Play className="h-4 w-4" /> Resume</>}</button>
            <button className="btn-ghost" onClick={stop}><RotateCcw className="h-4 w-4" /> Reset</button></>)}
        </div>
      </div>
      <div className="card space-y-4 p-6">
        <h2 className="font-display text-lg font-medium">Session setup</h2>
        <div><label className="label" htmlFor="focus-goal">Goal for this session</label><input id="focus-goal" className="input" placeholder="e.g. Finish chemistry worksheet" value={goal} onChange={(e) => setGoal(e.target.value)} /></div>
        <div className="flex flex-wrap gap-1.5">{[15, 25, 45, 60, 90].map((m) => <button key={m} disabled={left != null} className={`chip ${minutes === m ? "chip-active" : ""}`} onClick={() => setMinutes(m)}>{m} min</button>)}</div>
        <div className="rounded-2xl border hairline p-4 text-sm">
          <div className="font-medium">Distraction management</div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted"><li>Focus mode hides the sidebar so only your work is visible.</li><li>Silence notifications on your device for the session.</li><li>Keep one tab for the task; park ideas in a note.</li></ul>
          <button className="btn-lav mt-3 py-1.5 text-xs" onClick={() => setMode(mode === "focus" ? "study" : "focus")}>{mode === "focus" ? "Leave Focus mode" : "Enter Focus mode"}</button>
        </div>
      </div>
    </div>
  );
}

function ProgressView() {
  const p = useLoad(() => api.get<{ topics: { name: string; attempts: number; correct: number; reviewed_at: string | null }[]; weak: { name: string; attempts: number; correct: number }[]; recommendations: string[]; focusThisWeek: { minutes: number; sessions: number } }>("/api/progress"));
  if (p.loading) return <div className="skeleton h-40" />;
  if (!p.data?.topics.length) return <div className="card"><EmptyState icon={<Brain className="h-6 w-6" />} title="No practice yet">Take a quiz or review a lesson — your topics and weak areas show up here.</EmptyState></div>;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="card p-5">
        <h2 className="mb-3 font-display text-lg font-medium">Topics</h2>
        <ul className="space-y-3">{p.data.topics.filter((t) => t.attempts > 0).map((t) => {
          const pct = (100 * t.correct) / t.attempts;
          return <li key={t.name}><div className="mb-1 flex justify-between text-sm"><span>{t.name}</span><span className="tabular-nums text-muted">{Math.round(pct)}% · {t.attempts} tries</span></div><ProgressBar value={pct} label={`${t.name} accuracy`} /></li>;
        })}</ul>
      </div>
      <div className="space-y-4">
        <div className="card p-5"><h2 className="mb-2 font-display text-lg font-medium">Recommended practice</h2>{p.data.recommendations.length ? <ul className="space-y-2 text-sm">{p.data.recommendations.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="text-sm text-muted">No weak areas right now. Nice.</p>}</div>
        <div className="card-plum p-5"><div className="text-sm opacity-90">Focus this week</div><div className="font-display text-3xl font-medium">{(p.data.focusThisWeek.minutes / 60).toFixed(1)} h</div><div className="text-sm opacity-90">{p.data.focusThisWeek.sessions} sessions</div></div>
      </div>
    </div>
  );
}

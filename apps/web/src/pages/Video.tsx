import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, FileUp, Film, ListChecks, Send, Video as VideoIcon } from "lucide-react";
import { formatSeconds, type VideoAnalysis } from "@sentrix/shared";
import { api, errorMessage } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useApp } from "../lib/state";
import { EmptyState, ErrorBanner, Markdown, Notice, PageHeader, ProgressRing, SentinelLoader, Stat } from "../components/ui";
import { QuizRunner } from "../components/QuizRunner";

interface Lesson { id: string; title: string; subject: string | null; status: string; created_at: string; analyzed: number }
interface Dashboard { lessonsTotal: number; lessonsReviewed: number; notesCreated: number; topicsUnderstood: number; topicsNeedingPractice: { name: string; attempts: number; correct: number }[] }
const TABS = ["Summary", "Notes", "Key moments", "Vocabulary", "Flashcards", "Quiz", "Ask"] as const;

export default function Video() {
  const { toast, hasProvider } = useApp();
  const [params] = useSearchParams();
  const lessons = useLoad(() => api.get<Lesson[]>("/api/lessons"));
  const dash = useLoad(() => api.get<Dashboard>("/api/catchup/dashboard"));
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [transcript, setTranscript] = useState("");
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null);
  const [hasTiming, setHasTiming] = useState(false);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Summary");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const player = useRef<HTMLVideoElement>(null);

  const openLesson = async (id: string) => {
    const l = await api.get<{ id: string; title: string; subject: string | null; analysis: VideoAnalysis | null }>(`/api/lessons/${id}`);
    setLessonId(l.id); setTitle(l.title); setSubject(l.subject ?? ""); setAnalysis(l.analysis); setHasTiming(!!l.analysis?.keyMoments.some((k) => k.seconds != null)); setTab("Summary");
  };
  useEffect(() => { const id = params.get("lesson"); if (id) openLesson(id).catch((e) => setError(errorMessage(e))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);

  const analyze = async () => {
    setBusy(true); setError(null);
    try {
      const res = await api.post<{ analysis: VideoAnalysis; hasTiming: boolean }>("/api/video/analyze", { title: title || undefined, transcript });
      setAnalysis(res.analysis); setHasTiming(res.hasTiming); setTab("Summary");
      const { id } = await api.post<{ id: string }>("/api/lessons", { title: title || res.analysis.topic, subject: subject || undefined, analysis: res.analysis });
      setLessonId(id); lessons.reload(); dash.reload();
      toast("Lesson added to Catch-Up", "success");
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 1_500_000) { setError("Transcript files must be under 1.5 MB."); return; }
    setTranscript(await f.text());
    if (!title) setTitle(f.name.replace(/\.(vtt|srt|txt)$/i, ""));
  };
  const setStatus = async (status: string) => { if (!lessonId) return; await api.patch(`/api/lessons/${lessonId}`, { status }); lessons.reload(); dash.reload(); toast("Lesson updated", "success"); };
  const ask = async () => {
    setAsking(true); setAnswer(null);
    try { setAnswer((await api.post<{ answer: string }>("/api/video/ask", { transcript, question: q })).answer); } catch (e) { setError(errorMessage(e)); } finally { setAsking(false); }
  };
  const seek = (s: number | null) => { if (s != null && player.current) { player.current.currentTime = s; player.current.play().catch(() => undefined); } };
  const reviewedPct = dash.data?.lessonsTotal ? (dash.data.lessonsReviewed / dash.data.lessonsTotal) * 100 : 0;

  return (
    <div className="pb-6">
      <PageHeader icon={<VideoIcon className="h-5 w-5" />} title="Video Intelligence & Catch-Up" subtitle="Turn lesson captions and transcripts into notes, key moments and practice." />

      <section className="mb-4 grid gap-4 lg:grid-cols-[1fr_1fr_1fr_1fr_220px]" aria-label="Catch-Up dashboard">
        <Stat label="Lessons" value={dash.data?.lessonsTotal ?? "–"} />
        <Stat label="Reviewed" value={dash.data?.lessonsReviewed ?? "–"} hint="marked by you" />
        <Stat label="Notes" value={dash.data?.notesCreated ?? "–"} />
        <Stat label="Topics understood" value={dash.data?.topicsUnderstood ?? "–"} />
        <div className="card flex items-center justify-center p-3"><ProgressRing value={reviewedPct} size={110} stroke={10} label="Lessons reviewed" /></div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <aside className="space-y-4">
          <div className="card space-y-3 p-5">
            <h2 className="font-display text-lg font-medium">Add a lesson</h2>
            <input aria-label="Lesson title" className="input" placeholder="Lesson title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input aria-label="Subject" className="input" placeholder="Subject (optional)" value={subject} onChange={(e) => setSubject(e.target.value)} />
            <textarea aria-label="Transcript" rows={7} className="input font-mono text-xs" placeholder="Paste captions (VTT/SRT) or a transcript…" value={transcript} onChange={(e) => setTranscript(e.target.value)} />
            <label className="btn-outline w-full cursor-pointer"><FileUp className="h-4 w-4" /> Upload .vtt / .srt / .txt<input type="file" accept=".vtt,.srt,.txt,text/vtt,text/plain" hidden onChange={(e) => onFile(e.target.files?.[0])} /></label>
            <button className="btn-primary w-full" onClick={analyze} disabled={busy || transcript.trim().length < 20 || !hasProvider}>{busy ? "Analysing…" : "Analyse lesson"}</button>
            <Notice>Sentrix works from captions or transcripts you can access (many players offer a transcript or caption download). It never bypasses DRM or downloads protected video, and won't claim to have watched what it wasn't given.</Notice>
          </div>
          <div className="card p-5">
            <h2 className="mb-2 font-display text-lg font-medium">Lessons</h2>
            {lessons.data?.length ? (
              <ul className="space-y-1">{lessons.data.map((l) => (
                <li key={l.id}><button onClick={() => openLesson(l.id)} className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm transition ${l.id === lessonId ? "bg-accent/[0.12]" : "hover:bg-raised"}`}>
                  {l.status === "reviewed" ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <Clock className="h-4 w-4 text-muted" />}
                  <span className="flex-1 truncate">{l.title}</span><span className="text-[11px] text-faint">{l.status}</span>
                </button></li>))}</ul>
            ) : <p className="text-sm text-muted">No lessons yet.</p>}
            {(dash.data?.topicsNeedingPractice.length ?? 0) > 0 && (<>
              <h3 className="mb-1 mt-4 text-xs font-medium uppercase tracking-wider text-muted">Needs practice</h3>
              <div className="flex flex-wrap gap-1.5">{dash.data!.topicsNeedingPractice.map((t) => <span key={t.name} className="chip">{t.name} · {Math.round((100 * t.correct) / t.attempts)}%</span>)}</div>
            </>)}
          </div>
        </aside>

        <section className="card min-h-[520px] p-5">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          {busy ? <div className="py-16"><SentinelLoader label="Reading the transcript" /></div> : !analysis ? (
            <EmptyState icon={<Film className="h-6 w-6" />} title="No lesson open">Add captions or a transcript to generate summaries, notes, key moments, flashcards and a quiz.</EmptyState>
          ) : (
            <div className="animate-fade space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex-1 font-display text-xl font-medium">{title || analysis.topic}</h2>
                <button className="btn-outline py-1.5 text-xs" onClick={() => setStatus("needs-practice")}>Needs practice</button>
                <button className="btn-lav py-1.5 text-xs" onClick={() => setStatus("reviewed")}><ListChecks className="h-3.5 w-3.5" /> I reviewed this</button>
              </div>
              <div role="tablist" aria-label="Lesson views" className="flex flex-wrap gap-1.5">
                {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={`chip ${tab === t ? "chip-active" : "hover:text-ink"}`} onClick={() => setTab(t)}>{t}</button>)}
              </div>
              <div role="tabpanel" className="animate-fade">
                {tab === "Summary" && <div className="space-y-3"><p className="text-lg">{analysis.shortSummary}</p><Markdown>{analysis.detailedSummary}</Markdown><div className="flex flex-wrap gap-1.5">{analysis.keyConcepts.map((c) => <span key={c} className="chip">{c}</span>)}</div></div>}
                {tab === "Notes" && (
                  <div className="space-y-4">
                    {analysis.notes.map((n) => <div key={n.heading}><h3 className="font-semibold">{n.heading}</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{n.points.map((p, i) => <li key={i}>{p}</li>)}</ul></div>)}
                    <button className="btn-outline" onClick={() => api.post("/api/notes", { title: `${title || analysis.topic} — notes`, body: analysis.notes.map((n) => `## ${n.heading}\n${n.points.map((p) => `- ${p}`).join("\n")}`).join("\n\n"), subject: subject || null, source: "video" }).then(() => { toast("Saved to Notes", "success"); dash.reload(); })}>Save to Notes</button>
                  </div>
                )}
                {tab === "Key moments" && (
                  <div className="space-y-3">
                    {!hasTiming && <Notice tone="warn">This transcript has no timing, so Sentrix shows key moments without timestamps instead of guessing.</Notice>}
                    {hasTiming && (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        {videoUrl ? <video ref={player} src={videoUrl} controls className="w-full rounded-2xl border hairline" /> : <label className="btn-outline cursor-pointer py-1.5 text-xs"><Film className="h-3.5 w-3.5" /> Open a local copy of the video to jump to moments<input type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setVideoUrl(URL.createObjectURL(f)); }} /></label>}
                      </div>
                    )}
                    <ol className="space-y-2">{analysis.keyMoments.map((k, i) => (
                      <li key={i} className="flex gap-3 rounded-2xl border hairline p-3">
                        <button disabled={k.seconds == null || !videoUrl} onClick={() => seek(k.seconds)} className="h-fit rounded-full bg-lav px-2.5 py-0.5 text-xs font-semibold tabular-nums text-lav-ink disabled:bg-raised disabled:text-muted">{k.seconds != null ? formatSeconds(k.seconds) : "—"}</button>
                        <div><div className="font-medium">{k.title}</div><p className="text-sm text-muted">{k.detail}</p></div>
                      </li>))}</ol>
                  </div>
                )}
                {tab === "Vocabulary" && <dl className="grid gap-2 sm:grid-cols-2">{analysis.vocabulary.map((v) => <div key={v.term} className="rounded-2xl border hairline p-3"><dt className="font-semibold">{v.term}</dt><dd className="text-sm text-muted">{v.definition}</dd></div>)}</dl>}
                {tab === "Flashcards" && (
                  <div className="space-y-3">
                    <div className="grid gap-2 sm:grid-cols-2">{analysis.flashcards.map((c, i) => <details key={i} className="rounded-2xl border hairline p-3"><summary className="cursor-pointer font-medium">{c.front}</summary><p className="mt-2 text-sm text-muted">{c.back}</p></details>)}</div>
                    <button className="btn-outline" onClick={() => api.post("/api/decks", { title: title || analysis.topic, subject: subject || null, cards: analysis.flashcards }).then(() => toast("Deck saved to Study Center", "success"))}>Save as flashcard deck</button>
                  </div>
                )}
                {tab === "Quiz" && <QuizRunner items={analysis.quiz.map((x) => ({ type: "multiple-choice", question: x.question, choices: x.choices, answer: x.choices[x.answerIndex], explanation: x.explanation, topic: analysis.topic }))} />}
                {tab === "Ask" && (
                  <div className="space-y-3">
                    {!transcript && <Notice>Paste this lesson's transcript in the panel to ask questions about it.</Notice>}
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(); }}>
                      <input aria-label="Question about the lesson" className="input" placeholder="What did the lesson say about…?" value={q} onChange={(e) => setQ(e.target.value)} />
                      <button className="btn-primary" disabled={!q.trim() || !transcript || asking} aria-label="Ask"><Send className="h-4 w-4" /></button>
                    </form>
                    {asking && <SentinelLoader label="Searching the transcript" size={28} />}
                    {answer && <div className="rounded-2xl border hairline p-4"><Markdown>{answer}</Markdown></div>}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import { useState } from "react";
import { CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import type { QuizItem } from "@sentrix/shared";
import { api } from "../lib/api";
import { ProgressBar } from "./ui";

/** Interactive practice quiz. Results feed the progress tracker (practice only, never a platform grade). */
export function QuizRunner({ items }: { items: QuizItem[] }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null);
  const [score, setScore] = useState(0);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState(false);
  const item = items[i];
  if (!items.length) return <p className="text-sm text-muted">No questions.</p>;

  const record = (correct: boolean) => api.post("/api/progress/record", { results: [{ topic: item.topic || "General", correct }] }).catch(() => undefined);
  const check = async () => {
    let correct: boolean, text = item.explanation;
    if (item.type === "short-answer") {
      setChecking(true);
      try { const r = await api.post<{ correct: boolean; feedback: string }>("/api/study/grade", { question: item.question, modelAnswer: item.answer, answer: typed }); correct = r.correct; text = `${r.feedback} Model answer: ${item.answer}`; }
      catch { correct = false; text = `Model answer: ${item.answer}`; } finally { setChecking(false); }
    } else correct = picked === item.answer;
    if (correct) setScore((s) => s + 1);
    setFeedback({ correct, text });
    record(correct);
  };
  const next = () => { if (i + 1 >= items.length) setDone(true); else { setI(i + 1); setPicked(null); setTyped(""); setFeedback(null); } };
  const restart = () => { setI(0); setPicked(null); setTyped(""); setFeedback(null); setScore(0); setDone(false); };

  if (done) return (
    <div className="animate-rise space-y-3 text-center">
      <p className="font-display text-3xl font-semibold">{score}/{items.length}</p>
      <p className="text-muted">{score === items.length ? "Perfect — great work." : "Review the explanations and try again."}</p>
      <button className="btn-outline" onClick={restart}><RotateCcw className="h-4 w-4" /> Try again</button>
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 text-xs text-muted"><span>Question {i + 1} of {items.length}</span><div className="flex-1"><ProgressBar value={(i / items.length) * 100} label="Quiz progress" /></div><span>Score {score}</span></div>
      <p className="text-lg font-medium">{item.question}</p>
      {item.type === "short-answer" ? (
        <textarea aria-label="Your answer" className="input" rows={3} value={typed} onChange={(e) => setTyped(e.target.value)} disabled={!!feedback} />
      ) : (
        <div className="grid gap-2" role="radiogroup" aria-label="Choices">
          {item.choices.map((c) => {
            const state = feedback ? (c === item.answer ? "border-ok/60 bg-ok/10" : c === picked ? "border-danger/60 bg-danger/10" : "hairline") : picked === c ? "border-accent/60 bg-accent/10" : "hairline hover:border-accent/30";
            return <button key={c} role="radio" aria-checked={picked === c} disabled={!!feedback} onClick={() => setPicked(c)} className={`rounded-2xl border px-4 py-3 text-left text-sm transition ${state}`}>{c}</button>;
          })}
        </div>
      )}
      {feedback && <div className={`animate-rise flex gap-2 rounded-2xl border p-3 text-sm ${feedback.correct ? "border-ok/40 bg-ok/10" : "border-danger/40 bg-danger/10"}`}>{feedback.correct ? <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" /> : <XCircle className="h-4 w-4 shrink-0 text-danger" />}<span>{feedback.text}</span></div>}
      {feedback ? <button className="btn-primary" onClick={next}>{i + 1 >= items.length ? "Finish" : "Next question"}</button>
        : <button className="btn-primary" onClick={check} disabled={checking || (item.type === "short-answer" ? !typed.trim() : !picked)}>{checking ? "Checking…" : "Check answer"}</button>}
    </div>
  );
}

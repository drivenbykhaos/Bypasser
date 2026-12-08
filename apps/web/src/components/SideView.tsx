import { useState } from "react";
import { BookOpenCheck, ChevronDown, ChevronUp, Copy, Eye, GraduationCap, Languages, Pin, PinOff, RefreshCw, RotateCcw, ShieldAlert, Sparkles, X } from "lucide-react";
import type { SideViewMode, SideViewResult } from "@sentrix/shared";
import { Segmented, SentinelLoader, ErrorBanner, Notice } from "./ui";
import { copyText } from "../lib/hooks";
import { useApp } from "../lib/state";

export interface VisionResponse {
  result: SideViewResult;
  model: string;
  platform: { id: string; name: string; policy: string; notes: string };
  assessmentDetected: boolean;
  teachFirst: boolean;
}

const TYPE_LABEL: Record<string, string> = {
  "multiple-choice": "Multiple choice", "true-false": "True / false", math: "Math", science: "Science", "reading-comprehension": "Reading",
  vocabulary: "Vocabulary", graph: "Graph", diagram: "Diagram", "short-answer": "Short answer", essay: "Essay prompt", general: "General", none: "No question",
};

export function SideView({ data, loading, error, mode, onModeChange, onRescan, onRefresh, onTeach, onClose, pinned, onPin, showOriginal = true }: {
  data: VisionResponse | null; loading: boolean; error: string | null; mode: SideViewMode; onModeChange: (m: SideViewMode) => void;
  onRescan?: () => void; onRefresh?: () => void; onTeach?: () => void; onClose?: () => void; pinned?: boolean; onPin?: () => void; showOriginal?: boolean;
}) {
  const { toast } = useApp();
  const [expanded, setExpanded] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [origVisible, setOrigVisible] = useState(showOriginal);
  const r = data?.result;
  const hideAnswer = !!data?.teachFirst && !revealed;
  const detailed = mode === "detailed" || expanded;

  const explanationText = r ? [r.answer && !hideAnswer ? `Answer: ${r.answerChoiceLabel ? `${r.answerChoiceLabel}. ` : ""}${r.answer}` : "", r.shortExplanation, ...r.steps.map((s, i) => `${i + 1}. ${s}`)].filter(Boolean).join("\n") : "";

  return (
    <aside aria-label="SideView" className="card animate-slide-in flex max-h-full flex-col overflow-hidden bg-surface/90">
      <div className="flex items-center gap-2 border-b hairline px-3.5 py-2.5">
        <Sparkles className="h-4 w-4 text-accent dark:text-[rgb(var(--c-glow))]" aria-hidden />
        <h2 className="font-display text-sm font-semibold">SideView</h2>
        {r && <span className="chip py-0.5">{TYPE_LABEL[r.questionType]}</span>}
        <div className="flex-1" />
        {onPin && <button className="icon-btn h-8 w-8" aria-label={pinned ? "Unpin panel" : "Pin panel"} title={pinned ? "Unpin" : "Pin"} onClick={onPin}>{pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}</button>}
        <button className="icon-btn h-8 w-8" aria-label={collapsed ? "Expand panel" : "Collapse panel"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}</button>
        {onClose && <button className="icon-btn h-8 w-8" aria-label="Close SideView" onClick={onClose}><X className="h-4 w-4" /></button>}
      </div>
      {!collapsed && (
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Display mode" value={mode} onChange={onModeChange} options={[{ value: "compact", label: "Compact" }, { value: "standard", label: "Standard" }, { value: "detailed", label: "Detailed" }]} />
          </div>
          {loading && (
            <div className="relative overflow-hidden rounded-xl border hairline p-5">
              <div className="scanline" />
              <SentinelLoader label="Reading your screenshot" />
            </div>
          )}
          <ErrorBanner message={error} onRetry={onRescan} />
          {!loading && r && data && (
            <div className="space-y-4 animate-fade">
              {data.assessmentDetected && (
                <Notice tone="warn"><strong>Possible graded assessment on {data.platform.name}.</strong> Sentrix is in teach-first mode: it explains the method and never selects or submits answers. Follow your teacher's rules.</Notice>
              )}
              {r.question && <p className="text-sm text-muted"><span className="font-medium text-ink">Question:</span> {r.question}</p>}

              {r.answer !== null && (
                <div className="relative overflow-hidden rounded-2xl border border-accent/40 bg-gradient-to-br from-accent/20 via-accent/[0.08] to-transparent p-4 shadow-glow">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-muted">Best-supported answer</div>
                  {hideAnswer ? (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <p className="text-sm text-muted">Try it yourself with the explanation below first.</p>
                      <button className="btn-outline py-1.5 text-xs" onClick={() => setRevealed(true)}><Eye className="h-3.5 w-3.5" /> Reveal answer</button>
                    </div>
                  ) : (
                    <p className="mt-1 font-display text-xl font-semibold">{r.answerChoiceLabel && <span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-sm text-accent-ink">{r.answerChoiceLabel}</span>}{r.answer}</p>
                  )}
                  <div className="mt-2 text-xs text-muted">Confidence: <span className={r.confidence === "high" ? "text-ok" : r.confidence === "medium" ? "text-warn" : "text-danger"}>{r.confidence}</span></div>
                </div>
              )}

              {r.choices.length > 0 && mode !== "compact" && (
                <ul className="space-y-1.5">
                  {r.choices.map((c) => {
                    const correct = !hideAnswer && c.label === r.answerChoiceLabel;
                    return (
                      <li key={c.label} className={`flex gap-2 rounded-lg border px-3 py-2 text-sm transition ${correct ? "border-ok/50 bg-ok/10" : "hairline"}`}>
                        <span className="font-semibold text-muted">{c.label}.</span><span>{c.text}</span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {(mode !== "compact" || expanded) && r.shortExplanation && <p className="text-sm leading-6">{r.shortExplanation}</p>}
              {mode === "compact" && !expanded && r.shortExplanation && <p className="text-sm text-muted">{r.shortExplanation.split(/(?<=\.)\s/)[0]}</p>}

              {detailed && r.steps.length > 0 && (
                <ol className="space-y-2">
                  {r.steps.map((s, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-accent/40 text-xs text-accent dark:text-[rgb(var(--c-glow))]">{i + 1}</span>
                      <span className="pt-0.5">{s}</span>
                    </li>
                  ))}
                </ol>
              )}
              {detailed && r.concepts.length > 0 && (
                <div><div className="label">Concepts</div><div className="flex flex-wrap gap-1.5">{r.concepts.map((c) => <span key={c} className="chip">{c}</span>)}</div></div>
              )}
              {detailed && r.example && <div className="rounded-xl border hairline bg-bg/50 p-3 text-sm"><div className="label">Example</div>{r.example}</div>}

              {r.brainstorm.length > 0 && (
                <div className="rounded-xl border hairline p-3">
                  <div className="label">Ideas to build your own answer</div>
                  <ul className="list-disc space-y-1 pl-5 text-sm">{r.brainstorm.map((b, i) => <li key={i}>{b}</li>)}</ul>
                </div>
              )}

              {r.translation && (
                <div className="rounded-xl border hairline p-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="label mb-0 flex items-center gap-1.5"><Languages className="h-3.5 w-3.5" /> {r.translation.sourceLanguage} → {r.translation.targetLanguage}</div>
                    <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => setOrigVisible(!origVisible)}>{origVisible ? "Hide original" : "Show original"}</button>
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{r.translation.text}</p>
                  {origVisible && <p className="mt-2 whitespace-pre-wrap border-t hairline pt-2 text-xs text-muted">{r.detectedText}</p>}
                </div>
              )}

              {r.warnings.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-warn"><ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{r.warnings.join(" ")}</span></div>
              )}

              <div className="flex flex-wrap gap-1.5 border-t hairline pt-3">
                {mode !== "detailed" && <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => setExpanded(!expanded)}><BookOpenCheck className="h-3.5 w-3.5" /> {expanded ? "Less" : "Expand explanation"}</button>}
                {onTeach && <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={onTeach}><GraduationCap className="h-3.5 w-3.5" /> Teach me</button>}
                <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => copyText(explanationText).then(() => toast("Explanation copied", "success"))}><Copy className="h-3.5 w-3.5" /> Copy</button>
                {onRefresh && <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={onRefresh}><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>}
                {onRescan && <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={onRescan}><RotateCcw className="h-3.5 w-3.5" /> Rescan</button>}
              </div>
              <p className="text-[11px] text-faint">{data.platform.name} · {data.model}. AI answers can be wrong — check the reasoning. Sentrix never clicks or submits anything for you.</p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

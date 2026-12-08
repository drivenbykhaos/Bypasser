import { useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, PenLine, Sparkles, Wand2, X } from "lucide-react";
import { applySuggestions, checkTextLocally, textStats, TONES, type DiffPart } from "@sentrix/shared";
import { api, errorMessage } from "../lib/api";
import { copyText, useLocalState } from "../lib/hooks";
import { useApp } from "../lib/state";
import { DiffView, ErrorBanner, Notice, PageHeader, SentinelLoader } from "../components/ui";

export interface Suggestion { kind: string; start: number; end: number; original: string; replacement: string; explanation: string; autoFixable?: boolean; source: "local" | "ai" }
interface RewriteResult { text: string; changes: { what: string; why: string }[]; meaningChanged: boolean; meaningNote: string | null; detectedTone: string | null; diff: DiffPart[] | null }

const KIND_COLOR: Record<string, string> = {
  spelling: "rgb(var(--c-danger))", grammar: "rgb(var(--c-warn))", punctuation: "rgb(var(--c-warn))", capitalization: "rgb(var(--c-warn))",
  repetition: "rgb(var(--c-warn))", clarity: "rgb(var(--c-accent))", style: "rgb(var(--c-accent))", "word-choice": "rgb(var(--c-accent))", tone: "rgb(var(--c-accent))",
};
const TOOLBAR = [
  { action: "fix-grammar", label: "Fix writing" }, { action: "clarity", label: "Improve clarity" }, { action: "rewrite", label: "Rewrite" },
  { action: "shorten", label: "Shorten" }, { action: "expand", label: "Expand" }, { action: "simplify", label: "Simplify" },
  { action: "improve-vocabulary", label: "Vocabulary" }, { action: "more-professional", label: "Professional" }, { action: "summarize", label: "Summarize" },
] as const;

/** Re-locate suggestions after edits; drop ones whose text no longer matches. */
function relocate(text: string, list: Suggestion[]): Suggestion[] {
  return list.flatMap((s) => {
    if (text.slice(s.start, s.end) === s.original) return [s];
    const i = text.indexOf(s.original, Math.max(0, s.start - 60));
    return i === -1 ? [] : [{ ...s, start: i, end: i + s.original.length }];
  });
}

export default function Write() {
  const { settings, updateSettings, toast, hasProvider } = useApp();
  const [text, setText] = useLocalState("sentrix.write.draft", "");
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const t = searchParams.get("text");
    if (t) { setText(t.slice(0, 20_000)); setSearchParams({}, { replace: true }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [aiSuggestions, setAiSuggestions] = useState<Suggestion[]>([]);
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [meta, setMeta] = useState<{ tone: string; readability: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<{ start: number; end: number } | null>(null);
  const [tone, setTone] = useState<(typeof TONES)[number]>("professional");
  const [rewrite, setRewrite] = useState<{ result: RewriteResult | null; busy: boolean; range: { start: number; end: number }; original: string } | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const w = settings.write;

  const local = useMemo<Suggestion[]>(() => checkTextLocally(text).map((s) => ({ ...s, source: "local" as const })), [text]);
  const key = (s: Suggestion) => `${s.original}→${s.replacement}@${s.start}`;
  const suggestions = useMemo(() => {
    const merged = [...local, ...relocate(text, aiSuggestions)].filter((s) => !ignored.has(`${s.original}→${s.replacement}`));
    const out: Suggestion[] = [];
    for (const s of merged.sort((a, b) => a.start - b.start)) if (!out.some((o) => s.start < o.end && o.start < s.end)) out.push(s);
    return out;
  }, [local, aiSuggestions, text, ignored]);
  const stats = textStats(text);

  const runAiCheck = async () => {
    if (!text.trim()) return;
    setChecking(true); setError(null);
    try {
      const res = await api.post<{ suggestions: Omit<Suggestion, "source">[]; tone: string; readability: string }>("/api/write/check", { text, profile: w.profile, customInstructions: w.customInstructions || undefined });
      setAiSuggestions(res.suggestions.map((s) => ({ ...s, source: "ai" })));
      setMeta({ tone: res.tone, readability: res.readability });
    } catch (e) { setError(errorMessage(e)); } finally { setChecking(false); }
  };

  // Optional AI checks while typing (debounced). Off by default; only sends text when enabled.
  useEffect(() => {
    if (w.aiChecks !== "while-typing" || !hasProvider || text.trim().length < 20) return;
    const id = setTimeout(runAiCheck, 2500);
    return () => clearTimeout(id);
  }, [text, w.aiChecks]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = (s: Suggestion) => {
    setText(applySuggestions(text, [s]));
    setAiSuggestions((list) => list.filter((x) => x !== s));
    setActive(null);
  };
  const applyAll = () => { setText(applySuggestions(text, suggestions)); setAiSuggestions([]); };
  const ignore = (s: Suggestion) => setIgnored((i) => new Set(i).add(`${s.original}→${s.replacement}`));

  // Auto-correct: after a word boundary is typed, fix safe local issues behind the caret.
  const onChange = (value: string) => {
    if (w.autoCorrect && /[\s.,!?;:]$/.test(value) && value.length > text.length) {
      const caret = value.length;
      const fixes = checkTextLocally(value).filter((s) => s.autoFixable && s.end < caret && s.kind !== "style");
      if (fixes.length) { setText(applySuggestions(value, fixes)); return; }
    }
    setText(value);
  };

  const onSelect = () => {
    const el = ta.current!;
    setSel(el.selectionEnd - el.selectionStart > 2 ? { start: el.selectionStart, end: el.selectionEnd } : null);
  };

  const runRewrite = async (action: string) => {
    const range = sel ?? { start: 0, end: text.length };
    const original = text.slice(range.start, range.end);
    if (!original.trim()) return;
    setRewrite({ result: null, busy: true, range, original });
    try {
      const result = await api.post<RewriteResult>("/api/write/rewrite", { text: original, action, tone: action === "change-tone" ? tone : undefined, customInstructions: w.customInstructions || undefined });
      setRewrite({ result, busy: false, range, original });
    } catch (e) { setRewrite(null); setError(errorMessage(e)); }
  };
  const acceptRewrite = () => {
    if (!rewrite?.result) return;
    const { range, original } = rewrite;
    if (text.slice(range.start, range.end) !== original) { setError("The text changed since the rewrite. Run it again."); return; }
    setText(text.slice(0, range.start) + rewrite.result.text + text.slice(range.end));
    setRewrite(null); setSel(null); setAiSuggestions([]);
    toast("Change applied", "success");
  };

  // Backdrop with underlines, kept in sync with the textarea's scroll.
  const marked = useMemo(() => {
    const parts: React.ReactNode[] = [];
    let i = 0;
    for (const s of suggestions) {
      parts.push(text.slice(i, s.start));
      parts.push(<mark key={key(s)} style={{ background: active === key(s) ? "rgb(var(--c-accent) / 0.2)" : "transparent", color: "transparent", textDecoration: `underline wavy ${KIND_COLOR[s.kind] ?? "rgb(var(--c-accent))"}`, textUnderlineOffset: 4, textDecorationThickness: 1.5 }}>{text.slice(s.start, s.end)}</mark>);
      i = s.end;
    }
    parts.push(text.slice(i) + "\n");
    return parts;
  }, [suggestions, text, active]);

  return (
    <div className="pb-10">
      <PageHeader icon={<PenLine className="h-5 w-5" />} title="Write" subtitle="Spelling, grammar, clarity and tone — you approve every change."
        actions={<>
          <select aria-label="Writing profile" className="input w-auto py-2" value={w.profile} onChange={(e) => updateSettings({ write: { profile: e.target.value } })}>
            {["natural", "simple", "advanced", "academic", "professional", "concise"].map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)} writing</option>)}
          </select>
          <button className="btn-primary" onClick={runAiCheck} disabled={checking || !text.trim() || !hasProvider}><Sparkles className="h-4 w-4" /> {checking ? "Checking…" : "Deep check"}</button>
        </>} />

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          <div className="card relative p-0">
            {sel && (
              <div role="toolbar" aria-label="Selection tools" className="animate-rise absolute -top-3 left-4 z-10 flex max-w-[calc(100%-2rem)] flex-wrap gap-1 rounded-xl border hairline bg-surface p-1 shadow-card">
                {TOOLBAR.map((t) => <button key={t.action} className="btn-ghost px-2 py-1 text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => runRewrite(t.action)}>{t.label}</button>)}
                <button className="btn-ghost px-2 py-1 text-xs" onMouseDown={(e) => e.preventDefault()} onClick={() => runRewrite("change-tone")}>Tone: {tone}</button>
              </div>
            )}
            <div className="relative">
              <div ref={back} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words p-5 font-sans text-[15px] leading-7 text-transparent">{marked}</div>
              <label htmlFor="write-editor" className="sr-only">Your text</label>
              <textarea id="write-editor" ref={ta} value={text} spellCheck={false} placeholder="Start typing or paste your writing…"
                onChange={(e) => onChange(e.target.value)} onSelect={onSelect} onScroll={(e) => { if (back.current) back.current.scrollTop = e.currentTarget.scrollTop; }}
                className="relative block min-h-[420px] w-full resize-y bg-transparent p-5 font-sans text-[15px] leading-7 text-ink caret-accent outline-none placeholder:text-faint" />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t hairline px-5 py-2.5 text-xs text-muted">
              <span>{stats.words} words</span><span>{stats.characters} characters</span><span>{stats.sentences} sentences</span><span>~{stats.readingMinutes} min read</span>
              {meta && <><span>Tone: <strong className="text-ink">{meta.tone}</strong></span><span>{meta.readability}</span></>}
              <div className="flex-1" />
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => copyText(text).then(() => toast("Copied", "success"))}><Copy className="h-3.5 w-3.5" /> Copy</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Whole text:</span>
            <select aria-label="Tone" className="input w-auto py-1.5" value={tone} onChange={(e) => setTone(e.target.value as typeof tone)}>{TONES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
            <button className="btn-outline py-1.5" onClick={() => runRewrite("change-tone")} disabled={!text.trim() || !hasProvider}>Change tone</button>
            <button className="btn-outline py-1.5" onClick={() => runRewrite("clarity")} disabled={!text.trim() || !hasProvider}>Improve clarity</button>
            <button className="btn-outline py-1.5" onClick={() => runRewrite("fix-grammar")} disabled={!text.trim() || !hasProvider}>Fix all grammar</button>
          </div>
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <Notice>Instant checks run on this device. <strong>Deep check</strong> and rewrites send only the text you choose to your AI provider. Select text to get the writing toolbar.</Notice>
        </div>

        <aside className="space-y-3">
          {rewrite && (
            <div className="card animate-slide-in space-y-3 p-4">
              <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-sm font-semibold"><Wand2 className="h-4 w-4 text-accent" /> Suggested rewrite</h2><button className="icon-btn h-7 w-7" aria-label="Discard rewrite" onClick={() => setRewrite(null)}><X className="h-4 w-4" /></button></div>
              {rewrite.busy || !rewrite.result ? <SentinelLoader label="Rewriting" size={30} /> : (
                <>
                  {rewrite.result.meaningChanged && <Notice tone="warn"><strong>Meaning changed:</strong> {rewrite.result.meaningNote}</Notice>}
                  <div className="max-h-72 overflow-y-auto rounded-xl border hairline bg-bg/50 p-3">{rewrite.result.diff ? <DiffView parts={rewrite.result.diff} /> : <p className="whitespace-pre-wrap text-sm">{rewrite.result.text}</p>}</div>
                  {rewrite.result.changes.length > 0 && (
                    <details className="text-sm"><summary className="cursor-pointer text-muted hover:text-ink">Explain changes ({rewrite.result.changes.length})</summary>
                      <ul className="mt-2 space-y-1.5">{rewrite.result.changes.map((c, i) => <li key={i}><strong>{c.what}</strong> — <span className="text-muted">{c.why}</span></li>)}</ul></details>
                  )}
                  <div className="flex gap-2"><button className="btn-primary flex-1" onClick={acceptRewrite}><Check className="h-4 w-4" /> Accept</button><button className="btn-outline" onClick={() => setRewrite(null)}>Keep original</button></div>
                </>
              )}
            </div>
          )}
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Suggestions <span className="ml-1 rounded-full bg-accent/[0.15] px-2 py-0.5 text-xs">{suggestions.length}</span></h2>
              {suggestions.length > 1 && <button className="btn-ghost px-2 py-1 text-xs" onClick={applyAll}>Accept all</button>}
            </div>
            {checking && <SentinelLoader label="Deep checking" size={28} />}
            {!suggestions.length && !checking && <p className="py-6 text-center text-sm text-muted">{text.trim() ? "Looking good. Run a deep check for grammar and clarity." : "Suggestions appear here as you write."}</p>}
            <ul className="space-y-2">
              {suggestions.map((s) => (
                <li key={key(s)} onMouseEnter={() => setActive(key(s))} onMouseLeave={() => setActive(null)} className="animate-rise rounded-xl border hairline p-3 transition hover:border-accent/40">
                  <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted"><span className="h-2 w-2 rounded-full" style={{ background: KIND_COLOR[s.kind] }} />{s.kind}{s.source === "ai" && <span className="text-faint">· AI</span>}</div>
                  <div className="mt-1 text-sm"><span className="diff-del px-0.5">{s.original.trim() || "␣"}</span> → <span className="diff-add px-0.5">{s.replacement || "(remove)"}</span></div>
                  <p className="mt-1 text-xs text-muted">{s.explanation}</p>
                  <div className="mt-2 flex gap-1.5"><button className="btn-primary px-2.5 py-1 text-xs" onClick={() => apply(s)}>Accept</button><button className="btn-ghost px-2.5 py-1 text-xs" onClick={() => ignore(s)}>Ignore</button></div>
                </li>
              ))}
            </ul>
          </div>
          <div className="card space-y-1 p-4 text-sm">
            <label className="flex items-center justify-between gap-3"><span>Auto-correct safe mistakes as I type</span><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--c-accent))]" checked={w.autoCorrect} onChange={(e) => updateSettings({ write: { autoCorrect: e.target.checked } })} /></label>
            <label className="flex items-center justify-between gap-3"><span>AI checks while typing</span><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--c-accent))]" checked={w.aiChecks === "while-typing"} onChange={(e) => updateSettings({ write: { aiChecks: e.target.checked ? "while-typing" : "on-request" } })} /></label>
          </div>
        </aside>
      </div>
    </div>
  );
}

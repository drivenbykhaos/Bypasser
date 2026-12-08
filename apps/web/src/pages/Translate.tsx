import { useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Copy, Languages, RefreshCw, Volume2 } from "lucide-react";
import { languageName } from "@sentrix/shared";
import { api, errorMessage } from "../lib/api";
import { copyText, useLocalState } from "../lib/hooks";
import { useApp } from "../lib/state";
import { FavoriteToggle, LanguageSelect } from "../components/LanguageSelect";
import { ErrorBanner, Notice, PageHeader, Segmented, SentinelLoader, Switch } from "../components/ui";

interface Result { detectedSource: string; translation: string; uncertain: { phrase: string; note: string }[]; phraseNotes: { phrase: string; meaning: string }[]; model: string }

export default function Translate() {
  const { settings, updateSettings, toast, hasProvider } = useApp();
  const t = settings.translate;
  const [text, setText] = useLocalState("sentrix.translate.text", "");
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const t = searchParams.get("text");
    if (t) { setText(t.slice(0, 20_000)); setSearchParams({}, { replace: true }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [source, setSource] = useState("auto");
  const [target, setTarget] = useState(t.targetLanguage);
  const [style, setStyle] = useState(t.style);
  const [explain, setExplain] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (txt = text) => {
    if (!txt.trim()) return;
    setBusy(true); setError(null);
    try { setResult(await api.post<Result>("/api/translate", { text: txt, source, target, style, explainPhrases: explain })); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  // Auto-translate (opt-in): translate after typing pauses.
  useEffect(() => {
    if (!t.autoTranslate || !hasProvider || text.trim().length < 3) return;
    const id = setTimeout(() => run(), 1200);
    return () => clearTimeout(id);
  }, [text, target, style]); // eslint-disable-line react-hooks/exhaustive-deps

  const swap = () => {
    if (!result) return;
    setSource(target); setTarget(source === "auto" ? result.detectedSource : source);
    setText(result.translation); setResult(null);
  };
  const speak = () => {
    if (!result || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(result.translation);
    u.lang = target;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  };

  return (
    <div className="pb-6">
      <PageHeader icon={<Languages className="h-5 w-5" />} title="Translate" subtitle="Meaning-first translation that flags what it isn't sure about." />
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-4">
        <LanguageSelect label="From" value={source} onChange={setSource} allowAuto />
        <button className="icon-btn" aria-label="Swap languages" onClick={swap} disabled={!result}><ArrowLeftRight className="h-4 w-4" /></button>
        <LanguageSelect label="To" value={target} onChange={(v) => { setTarget(v); updateSettings({ translate: { targetLanguage: v } }); }} />
        <FavoriteToggle code={target} />
        <div className="flex flex-wrap gap-1.5">{t.favorites.map((f) => <button key={f} className={`chip ${f === target ? "chip-active" : ""}`} onClick={() => setTarget(f)}>{languageName(f)}</button>)}</div>
        <div className="flex-1" />
        <Segmented label="Style" value={style} onChange={setStyle} options={[{ value: "natural", label: "Natural" }, { value: "formal", label: "Formal" }, { value: "casual", label: "Casual" }, { value: "academic", label: "Academic" }]} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card flex min-h-[360px] flex-col p-0">
          <label className="sr-only" htmlFor="tr-in">Text to translate</label>
          <textarea id="tr-in" className="flex-1 resize-none bg-transparent p-5 text-[15px] leading-7 outline-none placeholder:text-faint" placeholder="Type or paste text…" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex items-center gap-2 border-t hairline px-4 py-2.5">
            <span className="text-xs text-muted">{text.length.toLocaleString()} characters</span><div className="flex-1" />
            <button className="btn-primary" onClick={() => run()} disabled={busy || !text.trim() || !hasProvider}><Languages className="h-4 w-4" /> Translate</button>
          </div>
        </div>
        <div className="card flex min-h-[360px] flex-col p-0" aria-live="polite">
          <div className="flex-1 p-5">
            {busy ? <SentinelLoader label="Translating" /> : result ? (
              <div className="animate-fade space-y-4">
                <p className="text-xs text-muted">Detected: {languageName(result.detectedSource)} → {languageName(target)}</p>
                <p className="whitespace-pre-wrap text-[15px] leading-7">{result.translation}</p>
                {t.showOriginal && <p className="whitespace-pre-wrap border-t hairline pt-3 text-sm text-muted">{text}</p>}
                {result.uncertain.length > 0 && <Notice tone="warn"><strong>Uncertain:</strong> {result.uncertain.map((u) => `“${u.phrase}” — ${u.note}`).join("; ")}</Notice>}
                {result.phraseNotes.length > 0 && <div><div className="label">Phrases explained</div><ul className="space-y-1 text-sm">{result.phraseNotes.map((p) => <li key={p.phrase}><strong>{p.phrase}</strong>: <span className="text-muted">{p.meaning}</span></li>)}</ul></div>}
              </div>
            ) : <p className="text-sm text-faint">Translation appears here.</p>}
          </div>
          {result && (
            <div className="flex flex-wrap gap-1.5 border-t hairline px-4 py-2.5">
              <button className="btn-ghost py-1.5 text-xs" onClick={() => copyText(result.translation).then(() => toast("Copied", "success"))}><Copy className="h-3.5 w-3.5" /> Copy</button>
              <button className="btn-ghost py-1.5 text-xs" onClick={speak}><Volume2 className="h-3.5 w-3.5" /> Listen</button>
              <button className="btn-ghost py-1.5 text-xs" onClick={() => run()}><RefreshCw className="h-3.5 w-3.5" /> Re-translate</button>
              <button className="btn-ghost py-1.5 text-xs" onClick={() => api.post("/api/saved", { kind: "translation", title: result.translation.slice(0, 60), body: `${text}\n\n---\n\n${result.translation}` }).then(() => toast("Saved", "success"))}>Save</button>
            </div>
          )}
        </div>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card px-5 py-2">
          <Switch label="Auto-translate as I type" checked={t.autoTranslate} onChange={(v) => updateSettings({ translate: { autoTranslate: v } })} description="Sends text to your AI provider after you pause typing." />
          <Switch label="Show original alongside translation" checked={t.showOriginal} onChange={(v) => updateSettings({ translate: { showOriginal: v } })} />
          <Switch label="Explain idioms and unfamiliar phrases" checked={explain} onChange={setExplain} />
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <Notice>Translate screenshots and on-screen text with <strong>Lens → Translate</strong>. On other websites, the Sentrix browser extension adds a translate toolbar for selected text.</Notice>
      </div>
    </div>
  );
}

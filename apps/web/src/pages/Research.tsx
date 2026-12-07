import { useRef, useState } from "react";
import { BookmarkPlus, Copy, ExternalLink, Globe, Square } from "lucide-react";
import { api, errorMessage, streamSse } from "../lib/api";
import { copyText } from "../lib/hooks";
import { useApp } from "../lib/state";
import { ErrorBanner, Markdown, Notice, PageHeader, SentinelLoader, Switch } from "../components/ui";

interface Citation { url: string; title?: string; citedText?: string }

export default function Research() {
  const { toast, hasProvider } = useApp();
  const [query, setQuery] = useState("");
  const [outline, setOutline] = useState(false);
  const [text, setText] = useState("");
  const [citations, setCitations] = useState<Citation[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const run = async () => {
    setBusy(true); setError(null); setText(""); setCitations([]); setStatus("Searching the web…");
    abort.current = new AbortController();
    let acc = "";
    try {
      await streamSse("/api/research", { query, outline }, {
        status: (d) => setStatus(d.message),
        delta: (d) => { acc += d.text; setText(acc); setStatus(null); },
        done: (d) => setCitations(dedupe(d.citations ?? [])),
        error: (d) => setError(d.message),
      }, abort.current.signal);
    } catch (e) { if ((e as Error).name !== "AbortError") setError(errorMessage(e)); }
    finally { setBusy(false); setStatus(null); }
  };

  return (
    <div className="pb-6">
      <PageHeader icon={<Globe className="h-5 w-5" />} title="Research" subtitle="Answers grounded in web sources, with AI explanation kept separate from sourced facts." />
      <form className="card mb-4 space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); if (!busy) run(); }}>
        <label className="label" htmlFor="rq">Research question</label>
        <textarea id="rq" rows={3} className="input" maxLength={2000} placeholder="e.g. What caused the 1929 stock market crash, according to economic historians?" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex flex-wrap items-center gap-3">
          <Switch checked={outline} onChange={setOutline} label="Include a paper outline" />
          <div className="flex-1" />
          {busy ? <button type="button" className="btn-outline" onClick={() => abort.current?.abort()}><Square className="h-4 w-4" /> Stop</button>
            : <button className="btn-primary" disabled={query.trim().length < 3 || !hasProvider}><Globe className="h-4 w-4" /> Research</button>}
        </div>
      </form>
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {(text || busy) && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <article className="card p-6" aria-live="polite" aria-busy={busy}>
            {status && !text ? <SentinelLoader label={status} /> : <div className={busy ? "caret" : ""}><Markdown>{text}</Markdown></div>}
            {!busy && text && (
              <div className="mt-4 flex gap-2 border-t hairline pt-4">
                <button className="btn-ghost text-xs" onClick={async () => { await copyText(text + "\n\nSources:\n" + citations.map((c, i) => `[${i + 1}] ${c.title ?? c.url} — ${c.url}`).join("\n")); toast("Copied with sources", "success"); }}><Copy className="h-3.5 w-3.5" /> Copy with sources</button>
                <button className="btn-ghost text-xs" onClick={async () => { await api.post("/api/saved", { kind: "research", title: query.slice(0, 200), body: text }); toast("Saved to Workspace", "success"); }}><BookmarkPlus className="h-3.5 w-3.5" /> Save</button>
              </div>
            )}
          </article>
          <aside className="card h-fit p-5" aria-label="Sources">
            <h2 className="mb-3 font-display text-lg font-medium">Sources <span className="text-muted">({citations.length})</span></h2>
            {citations.length ? (
              <ol className="space-y-2.5">{citations.map((c, i) => (
                <li key={c.url} className="rounded-2xl border hairline p-3 text-sm">
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="flex items-start gap-1.5 font-medium hover:text-accent"><span className="text-faint">[{i + 1}]</span><span className="flex-1">{c.title || hostOf(c.url)}</span><ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /></a>
                  <div className="mt-0.5 text-xs text-faint">{hostOf(c.url)}</div>
                  {c.citedText && <p className="mt-1.5 line-clamp-3 text-xs text-muted">“{c.citedText}”</p>}
                </li>))}</ol>
            ) : <p className="text-sm text-muted">{busy ? "Sources appear when the answer finishes." : "No sources were returned. Treat the answer as unverified."}</p>}
            <div className="mt-4"><Notice>Check sources before citing them. The “Explanation” section is AI synthesis, not sourced fact.</Notice></div>
          </aside>
        </div>
      )}
    </div>
  );
}

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const dedupe = (c: Citation[]) => [...new Map(c.filter((x) => /^https?:\/\//.test(x.url)).map((x) => [x.url, x])).values()];

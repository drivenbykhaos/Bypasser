import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookmarkCheck, ClipboardPaste, Copy, FileText, FolderOpen, History, Search, Trash2, Upload } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { copyText, useLoad, useLocalState } from "../lib/hooks";
import { useApp } from "../lib/state";
import { useChat, MessageList, Composer } from "../components/Chat";
import { EmptyState, ErrorBanner, Markdown, Modal, PageHeader, SentinelLoader } from "../components/ui";

const TABS = [["reader", "Document reader"], ["documents", "Documents"], ["saved", "Saved"], ["clipboard", "Clipboard"], ["history", "History"]] as const;
type Tab = (typeof TABS)[number][0];
const MAX_FILE = 25 * 1024 * 1024;

export default function Workspace() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "reader";
  return (
    <div className="pb-6">
      <PageHeader icon={<FolderOpen className="h-5 w-5" />} title="Workspace" subtitle="Your documents, saved items, clipboard and searchable history." />
      <div role="tablist" aria-label="Workspace sections" className="mb-4 flex flex-wrap gap-1.5">
        {TABS.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={`chip px-4 py-2 text-sm ${tab === id ? "chip-active" : ""}`} onClick={() => setParams({ tab: id })}>{l}</button>)}
      </div>
      <div role="tabpanel" className="animate-fade">
        {tab === "reader" && <Reader />}{tab === "documents" && <Documents />}{tab === "saved" && <Saved />}{tab === "clipboard" && <Clipboard />}{tab === "history" && <HistoryView />}
      </div>
    </div>
  );
}

async function extractText(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new Error("Files up to 25 MB are supported.");
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, 300); i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      pages.push(content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join(""));
    }
    const text = pages.join("\n\n").trim();
    if (!text) throw new Error("This PDF has no selectable text (it may be scanned). Try Lens on a page screenshot instead.");
    return text;
  }
  if (/^text\//.test(file.type) || /\.(txt|md|markdown|csv|json|html?)$/i.test(file.name)) return (await file.text()).trim();
  throw new Error("Supported formats: PDF, TXT, Markdown, CSV.");
}

function Reader() {
  const { toast, hasProvider } = useApp();
  const [doc, setDoc] = useState<{ name: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chat = useChat();
  const load = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError(null);
    try { setDoc({ name: file.name, text: await extractText(file) }); chat.reset(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const ask = (q: string) => doc && chat.send(chat.messages.length ? q : `Use only this document to answer. If it doesn't contain the answer, say so.\n\n<document name="${doc.name}">\n${doc.text.slice(0, 120_000)}\n</document>\n\n${q}`);
  if (!doc) return (
    <div className="card">
      <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]); }} className="flex cursor-pointer flex-col items-center gap-3 rounded-[28px] p-12 text-center">
        {busy ? <SentinelLoader label="Reading file" /> : <><div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent text-accent-ink"><Upload className="h-6 w-6" aria-hidden /></div>
          <div className="font-display text-lg">Drop a PDF or text file, or click to choose</div>
          <p className="max-w-md text-sm text-muted">Text is extracted in your browser. Only the parts you ask about are sent to your AI provider.</p></>}
        <input type="file" className="sr-only" accept=".pdf,.txt,.md,.markdown,.csv,text/*,application/pdf" onChange={(e) => load(e.target.files?.[0])} />
      </label>
      <div className="px-6 pb-6"><ErrorBanner message={error} onDismiss={() => setError(null)} /></div>
    </div>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card flex max-h-[calc(100vh-14rem)] flex-col p-5">
        <div className="mb-3 flex items-center gap-2"><FileText className="h-4 w-4 text-faint" aria-hidden /><h2 className="flex-1 truncate font-medium">{doc.name}</h2>
          <span className="text-xs text-faint">{doc.text.split(/\s+/).length.toLocaleString()} words</span>
          <button className="btn-ghost py-1 text-xs" onClick={async () => { await api.post("/api/documents", { title: doc.name.slice(0, 200), body: doc.text.slice(0, 500_000) }); toast("Saved to Documents", "success"); }}>Save</button>
          <button className="btn-ghost py-1 text-xs" onClick={() => setDoc(null)}>Close</button></div>
        <pre className="flex-1 overflow-auto whitespace-pre-wrap font-sans text-sm leading-6 text-muted">{doc.text}</pre>
      </div>
      <div className="card flex max-h-[calc(100vh-14rem)] flex-col p-5">
        <h2 className="mb-2 font-display text-lg font-medium">Ask about this document</h2>
        {!chat.messages.length && <div className="mb-3 flex flex-wrap gap-1.5">{["Summarize the key points", "Explain the hardest section simply", "Make 10 study questions", "List the key terms with definitions"].map((q) => <button key={q} className="chip hover:text-ink" disabled={!hasProvider} onClick={() => ask(q)}>{q}</button>)}</div>}
        <div className="min-h-0 flex-1 overflow-auto"><MessageList messages={chat.messages.map((m, i) => i === 0 && m.role === "user" ? { ...m, content: m.content.split("</document>\n\n").pop() ?? m.content } : m)} status={chat.status} compact /></div>
        <ErrorBanner message={chat.error} onDismiss={() => chat.setError(null)} />
        <Composer onSend={(t) => ask(t)} onStop={chat.stop} busy={chat.busy} allowImages={false} placeholder="Ask a question about the document" />
      </div>
    </div>
  );
}

function Documents() {
  const docs = useLoad(() => api.get<{ id: string; title: string; updated_at: string; size: number }[]>("/api/documents"));
  if (docs.loading) return <div className="skeleton h-32" />;
  if (!docs.data?.length) return <div className="card"><EmptyState icon={<FileText className="h-6 w-6" />} title="No documents yet" action={<Link to="/writer" className="btn-primary">Open Writer</Link>}>Drafts from Writer and files you save from the reader appear here.</EmptyState></div>;
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{docs.data.map((d) => (
      <li key={d.id} className="card card-hover flex items-center gap-3 p-4">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/[0.18] text-accent"><FileText className="h-5 w-5" aria-hidden /></div>
        <Link to={`/writer?doc=${d.id}`} className="min-w-0 flex-1"><div className="truncate font-medium">{d.title}</div><div className="text-xs text-faint">{new Date(d.updated_at).toLocaleString()} · {(d.size / 1000).toFixed(1)}k chars</div></Link>
        <button className="icon-btn h-8 w-8" aria-label={`Delete ${d.title}`} onClick={async () => { if (confirm(`Delete “${d.title}” and its revisions?`)) { await api.del(`/api/documents/${d.id}`); docs.reload(); } }}><Trash2 className="h-4 w-4" /></button>
      </li>))}</ul>
  );
}

interface SavedItem { id: string; kind: string; title: string; body: string; created_at: string }
function Saved() {
  const { toast } = useApp();
  const items = useLoad(() => api.get<SavedItem[]>("/api/saved"));
  const [kind, setKind] = useState("all");
  const [open, setOpen] = useState<SavedItem | null>(null);
  const list = (items.data ?? []).filter((i) => kind === "all" || i.kind === kind);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">{["all", "explanation", "clip", "translation", "research"].map((k) => <button key={k} className={`chip ${kind === k ? "chip-active" : ""}`} onClick={() => setKind(k)}>{k}</button>)}</div>
      {!items.loading && !list.length && <div className="card"><EmptyState icon={<BookmarkCheck className="h-6 w-6" />} title="Nothing saved yet">Use “Save” on answers, translations, Lens results and research.</EmptyState></div>}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((i) => (
        <li key={i.id} className="card card-hover flex flex-col p-4">
          <button className="text-left" onClick={() => setOpen(i)}><span className="chip mb-2 py-0.5">{i.kind}</span><div className="font-medium">{i.title}</div><p className="mt-1 line-clamp-3 text-sm text-muted">{i.body}</p></button>
          <div className="mt-3 flex items-center gap-1 text-xs text-faint">{new Date(i.created_at).toLocaleDateString()}<div className="flex-1" />
            <button className="icon-btn h-7 w-7" aria-label="Copy" onClick={async () => { await copyText(i.body); toast("Copied", "success"); }}><Copy className="h-3.5 w-3.5" /></button>
            <button className="icon-btn h-7 w-7" aria-label={`Delete ${i.title}`} onClick={async () => { await api.del(`/api/saved/${i.id}`); items.reload(); }}><Trash2 className="h-3.5 w-3.5" /></button></div>
        </li>))}</ul>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""} wide><Markdown>{open?.body ?? ""}</Markdown></Modal>
    </div>
  );
}

/** Smart clipboard: clips stay in this browser (localStorage) and are never sent anywhere unless you act on one. */
function Clipboard() {
  const { toast } = useApp();
  const [clips, setClips] = useLocalState<{ id: number; text: string; at: string }[]>("sentrix.clips", []);
  const [draft, setDraft] = useState("");
  const add = (text: string) => { const t = text.trim(); if (!t) return; setClips([{ id: Date.now(), text: t.slice(0, 20_000), at: new Date().toISOString() }, ...clips.filter((c) => c.text !== t)].slice(0, 50)); setDraft(""); };
  const pasteFromSystem = async () => { try { add(await navigator.clipboard.readText()); } catch { toast("Clipboard access was blocked. Paste into the box instead.", "error"); } };
  return (
    <div className="space-y-4">
      <div className="card space-y-2 p-4">
        <textarea aria-label="New clip" rows={3} className="input" placeholder="Paste or type something to keep…" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="flex gap-2"><button className="btn-outline" onClick={pasteFromSystem}><ClipboardPaste className="h-4 w-4" /> Paste from clipboard</button><div className="flex-1" />
          {clips.length > 0 && <button className="btn-ghost" onClick={() => confirm("Clear all clips?") && setClips([])}>Clear all</button>}
          <button className="btn-primary" disabled={!draft.trim()} onClick={() => add(draft)}>Keep clip</button></div>
        <p className="text-xs text-faint">Clips are stored only in this browser and capped at 50.</p>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">{clips.map((c) => (
        <li key={c.id} className="card p-4">
          <p className="line-clamp-5 whitespace-pre-wrap text-sm">{c.text}</p>
          <div className="mt-2 flex items-center gap-1 text-xs text-faint">{new Date(c.at).toLocaleString()}<div className="flex-1" />
            <Link className="btn-ghost px-2 py-1 text-xs" to={`/write?text=${encodeURIComponent(c.text.slice(0, 1500))}`}>Check writing</Link>
            <Link className="btn-ghost px-2 py-1 text-xs" to={`/translate?text=${encodeURIComponent(c.text.slice(0, 1500))}`}>Translate</Link>
            <button className="icon-btn h-7 w-7" aria-label="Copy clip" onClick={async () => { await copyText(c.text); toast("Copied", "success"); }}><Copy className="h-3.5 w-3.5" /></button>
            <button className="icon-btn h-7 w-7" aria-label="Delete clip" onClick={() => setClips(clips.filter((x) => x.id !== c.id))}><Trash2 className="h-3.5 w-3.5" /></button></div>
        </li>))}</ul>
    </div>
  );
}

function HistoryView() {
  const [q, setQ] = useState("");
  const list = useLoad(() => api.get<{ id: string; title: string; mode: string; updated_at: string }[]>(`/api/conversations${q ? `?q=${encodeURIComponent(q)}` : ""}`), [q]);
  return (
    <div className="space-y-3">
      <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-faint" aria-hidden /><input aria-label="Search history" className="input pl-9" placeholder="Search conversations and messages" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {list.error && <ErrorBanner message={list.error} onRetry={list.reload} />}
      {!list.loading && !list.data?.length && <div className="card"><EmptyState icon={<History className="h-6 w-6" />} title={q ? "No matches" : "No history"}>{q ? "Try different words." : "Conversations appear here when “Save history” is on."}</EmptyState></div>}
      <ul className="card divide-y divide-[rgb(var(--c-line)/var(--line-alpha))] overflow-hidden">{list.data?.map((c) => (
        <li key={c.id}><Link to={`/assistant?c=${c.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-[var(--glass-strong)]"><History className="h-4 w-4 text-faint" aria-hidden /><span className="flex-1 truncate">{c.title}</span><span className="chip py-0.5">{c.mode}</span><span className="text-xs text-faint">{new Date(c.updated_at).toLocaleDateString()}</span></Link></li>
      ))}</ul>
    </div>
  );
}

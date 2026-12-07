import { useSearchParams } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, FilePlus2, History, Save, Sparkles, Wand2, X } from "lucide-react";
import { ESSAY_TYPES, TONES, textStats, type DiffPart } from "@sentrix/shared";
import { api, errorMessage, streamSse } from "../lib/api";
import { copyText, useLoad } from "../lib/hooks";
import { useApp } from "../lib/state";
import { DiffView, ErrorBanner, Markdown, Notice, PageHeader, Segmented, SentinelLoader } from "../components/ui";

interface Doc { id: string; title: string; body: string; instructions: string | null; revisions: { id: string; label: string; created_at: string }[] }
interface RewriteResult { text: string; changes: { what: string; why: string }[]; meaningChanged: boolean; meaningNote: string | null; diff: DiffPart[] | null }

const ACTIONS = [
  ["humanize", "Humanize"], ["rewrite", "Rewrite"], ["expand", "Expand"], ["shorten", "Shorten"], ["improve-vocabulary", "Improve vocabulary"],
  ["fix-grammar", "Fix grammar"], ["improve-transitions", "Improve transitions"], ["change-tone", "Change tone"],
  ["generate-introduction", "Generate introduction"], ["generate-conclusion", "Generate conclusion"],
] as const;

export default function Writer() {
  const { toast, hasProvider } = useApp();
  const docs = useLoad(() => api.get<{ id: string; title: string; updated_at: string }[]>("/api/documents"));
  const [doc, setDoc] = useState<Doc | null>(null);
  const [title, setTitle] = useState("Untitled draft");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"outline" | "essay" | "paragraph" | "thesis">("outline");
  const [spec, setSpec] = useState({ prompt: "", essayType: "argumentative", paragraphType: "body", wordCount: 600, gradeLevel: "Grade 10", tone: "academic", paragraphCount: 5, mustInclude: "", sources: "", citationStyle: "none", notes: "" });
  const [generated, setGenerated] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [style, setStyle] = useState<"casual" | "conversational" | "academic" | "professional" | "simple">("academic");
  const [tone, setTone] = useState<(typeof TONES)[number]>("academic");
  const [refine, setRefine] = useState<{ busy: boolean; result: RewriteResult | null; action: string; original: string; range: [number, number] } | null>(null);
  const [saving, setSaving] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);
  const stats = textStats(body);

  // Autosave every few seconds once a document exists.
  useEffect(() => {
    if (!doc) return;
    const id = setTimeout(() => api.put(`/api/documents/${doc.id}`, { title, body, instructions: spec.prompt }).catch(() => undefined), 2000);
    return () => clearTimeout(id);
  }, [title, body]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (id: string) => {
    const d = await api.get<Doc>(`/api/documents/${id}`);
    setDoc(d); setTitle(d.title); setBody(d.body); setSpec((s) => ({ ...s, prompt: d.instructions ?? "" }));
  };
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const id = searchParams.get("doc");
    if (id) { setSearchParams({}, { replace: true }); open(id).catch((e) => setError(errorMessage(e))); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (label?: string) => {
    setSaving(true);
    try {
      if (doc) await api.put(`/api/documents/${doc.id}`, { title, body, instructions: spec.prompt, revisionLabel: label });
      else { const { id } = await api.post<{ id: string }>("/api/documents", { title, body, instructions: spec.prompt }); await open(id); }
      if (doc && label) await open(doc.id);
      docs.reload();
      toast(label ? "Revision saved" : "Saved", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setSaving(false); }
  };

  const generate = async () => {
    setGenBusy(true); setError(null); setGenerated("");
    abort.current = new AbortController();
    let acc = "";
    try {
      await streamSse("/api/writer/generate", {
        kind, prompt: spec.prompt, essayType: kind === "essay" ? spec.essayType : undefined, paragraphType: kind === "paragraph" ? spec.paragraphType : undefined,
        wordCount: kind === "essay" || kind === "paragraph" ? spec.wordCount : undefined, gradeLevel: spec.gradeLevel || undefined, tone: spec.tone,
        paragraphCount: kind === "essay" ? spec.paragraphCount : undefined, mustInclude: spec.mustInclude || undefined, sources: spec.sources || undefined,
        citationStyle: spec.citationStyle, notes: spec.notes || undefined,
      }, { delta: (d) => { acc += d.text; setGenerated(acc); } }, abort.current.signal);
    } catch (e) { if ((e as Error).name !== "AbortError") setError(errorMessage(e)); } finally { setGenBusy(false); }
  };

  const runRefine = async (action: string) => {
    const el = editor.current!;
    const hasSel = el.selectionEnd - el.selectionStart > 2;
    const range: [number, number] = hasSel ? [el.selectionStart, el.selectionEnd] : [0, body.length];
    const original = body.slice(...range);
    if (!original.trim()) { setError("Write or generate some text first."); return; }
    setRefine({ busy: true, result: null, action, original, range });
    try {
      const result = await api.post<RewriteResult>("/api/write/rewrite", { text: original, action, style, tone: action === "change-tone" ? tone : undefined });
      setRefine({ busy: false, result, action, original, range });
    } catch (e) { setRefine(null); setError(errorMessage(e)); }
  };
  const acceptRefine = async () => {
    if (!refine?.result) return;
    const [a, b] = refine.range;
    if (body.slice(a, b) !== refine.original) { setError("The draft changed since this suggestion. Run it again."); return; }
    const insert = refine.action === "generate-introduction" ? `${refine.result.text}\n\n${refine.original}` : refine.action === "generate-conclusion" ? `${refine.original}\n\n${refine.result.text}` : refine.result.text;
    if (doc) await api.put(`/api/documents/${doc.id}`, { title, body, revisionLabel: `Before ${refine.action}` }).catch(() => undefined);
    setBody(body.slice(0, a) + insert + body.slice(b));
    setRefine(null);
  };

  const exportMd = () => {
    const url = URL.createObjectURL(new Blob([`# ${title}\n\n${body}`], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${title.replace(/[^\w-]+/g, "_") || "draft"}.md` });
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="pb-6">
      <PageHeader icon={<Sparkles className="h-5 w-5" />} title="Writer" subtitle="Brainstorm, outline, draft and refine — in your own voice."
        actions={<>
          <button className="btn-outline" onClick={() => { setDoc(null); setTitle("Untitled draft"); setBody(""); }}><FilePlus2 className="h-4 w-4" /> New</button>
          <button className="btn-outline" onClick={() => save()} disabled={saving}><Save className="h-4 w-4" /> Save</button>
          <button className="btn-outline" onClick={() => save(`Snapshot ${new Date().toLocaleTimeString()}`)} disabled={!doc || saving}><History className="h-4 w-4" /> Snapshot</button>
          <button className="btn-ghost" onClick={exportMd}><Download className="h-4 w-4" /> Export</button>
        </>} />

      <div className="grid gap-4 xl:grid-cols-[320px_1fr_320px]">
        <aside className="card space-y-3 p-5">
          <h2 className="font-display text-lg font-medium">Assignment</h2>
          <Segmented label="What to create" value={kind} onChange={setKind} options={[{ value: "outline", label: "Outline" }, { value: "essay", label: "Essay" }, { value: "paragraph", label: "Paragraph" }, { value: "thesis", label: "Thesis" }]} />
          <div><label className="label" htmlFor="w-prompt">Topic or instructions</label><textarea id="w-prompt" rows={4} className="input" value={spec.prompt} onChange={(e) => setSpec({ ...spec, prompt: e.target.value })} placeholder="Paste the assignment prompt…" /></div>
          {kind === "essay" && <div><label className="label" htmlFor="w-type">Essay type</label><select id="w-type" className="input" value={spec.essayType} onChange={(e) => setSpec({ ...spec, essayType: e.target.value })}>{ESSAY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>}
          {kind === "paragraph" && <div><label className="label" htmlFor="w-ptype">Paragraph type</label><select id="w-ptype" className="input" value={spec.paragraphType} onChange={(e) => setSpec({ ...spec, paragraphType: e.target.value })}>{["introduction", "body", "explanatory", "conclusion"].map((t) => <option key={t}>{t}</option>)}</select></div>}
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label" htmlFor="w-words">Words</label><input id="w-words" type="number" min={50} max={5000} className="input" value={spec.wordCount} onChange={(e) => setSpec({ ...spec, wordCount: Number(e.target.value) })} /></div>
            <div><label className="label" htmlFor="w-grade">Level</label><input id="w-grade" className="input" value={spec.gradeLevel} onChange={(e) => setSpec({ ...spec, gradeLevel: e.target.value })} /></div>
            <div><label className="label" htmlFor="w-tone">Tone</label><select id="w-tone" className="input" value={spec.tone} onChange={(e) => setSpec({ ...spec, tone: e.target.value })}>{TONES.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label className="label" htmlFor="w-cite">Citations</label><select id="w-cite" className="input" value={spec.citationStyle} onChange={(e) => setSpec({ ...spec, citationStyle: e.target.value })}>{["none", "mla", "apa", "chicago"].map((t) => <option key={t} value={t}>{t.toUpperCase()}</option>)}</select></div>
          </div>
          <div><label className="label" htmlFor="w-must">Must include</label><input id="w-must" className="input" value={spec.mustInclude} onChange={(e) => setSpec({ ...spec, mustInclude: e.target.value })} /></div>
          <details><summary className="cursor-pointer text-sm text-muted">Notes & sources</summary>
            <textarea aria-label="Your notes" rows={3} className="input mt-2" placeholder="Your notes" value={spec.notes} onChange={(e) => setSpec({ ...spec, notes: e.target.value })} />
            <textarea aria-label="Sources" rows={3} className="input mt-2" placeholder="Paste source excerpts with author/title/URL" value={spec.sources} onChange={(e) => setSpec({ ...spec, sources: e.target.value })} />
          </details>
          {genBusy ? <button className="btn-outline w-full" onClick={() => abort.current?.abort()}>Stop</button>
            : <button className="btn-primary w-full" onClick={generate} disabled={spec.prompt.trim().length < 3 || !hasProvider}><Sparkles className="h-4 w-4" /> Generate {kind}</button>}
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </aside>

        <section className="card flex min-h-[620px] flex-col p-0">
          <div className="flex items-center gap-2 border-b hairline px-5 py-3">
            <label className="sr-only" htmlFor="doc-title">Title</label>
            <input id="doc-title" className="flex-1 bg-transparent font-display text-lg font-medium outline-none" value={title} onChange={(e) => setTitle(e.target.value)} />
            <span className="text-xs text-muted">{doc ? "Autosaving" : "Not saved"}</span>
          </div>
          {generated && (
            <div className="m-4 rounded-2xl border border-accent/30 bg-accent/[0.06] p-4 animate-rise">
              <div className="mb-2 flex items-center justify-between"><span className="text-xs font-medium uppercase tracking-wider text-muted">Generated {kind}</span>
                <div className="flex gap-1.5">
                  <button className="btn-primary py-1 text-xs" disabled={genBusy} onClick={() => { setBody(body ? `${body}\n\n${generated}` : generated); setGenerated(""); }}>Insert into draft</button>
                  <button className="btn-ghost py-1 text-xs" onClick={() => copyText(generated).then(() => toast("Copied", "success"))}><Copy className="h-3.5 w-3.5" /></button>
                  <button className="btn-ghost py-1 text-xs" aria-label="Discard" onClick={() => setGenerated("")}><X className="h-3.5 w-3.5" /></button>
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto"><Markdown>{generated}</Markdown></div>
              {genBusy && <SentinelLoader label="Writing" size={26} />}
            </div>
          )}
          <label className="sr-only" htmlFor="writer-editor">Draft</label>
          <textarea id="writer-editor" ref={editor} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Your draft lives here. Generate an outline, or start writing…"
            className="flex-1 resize-none bg-transparent px-6 py-4 text-[15px] leading-8 outline-none placeholder:text-faint" />
          <div className="flex flex-wrap gap-x-4 border-t hairline px-5 py-2.5 text-xs text-muted"><span>{stats.words} words</span><span>{stats.characters} characters</span><span>{stats.paragraphs} paragraphs</span><span>~{stats.readingMinutes} min read</span></div>
        </section>

        <aside className="space-y-4">
          <div className="card space-y-3 p-5">
            <h2 className="font-display text-lg font-medium">Refine</h2>
            <p className="text-xs text-muted">Select text in the draft, or apply to the whole draft. You'll see a before/after comparison before anything changes.</p>
            <div className="grid grid-cols-2 gap-2">
              <select aria-label="Style" className="input py-1.5 text-xs" value={style} onChange={(e) => setStyle(e.target.value as typeof style)}>{["casual", "conversational", "academic", "professional", "simple"].map((s) => <option key={s}>{s}</option>)}</select>
              <select aria-label="Tone" className="input py-1.5 text-xs" value={tone} onChange={(e) => setTone(e.target.value as typeof tone)}>{TONES.map((s) => <option key={s}>{s}</option>)}</select>
            </div>
            <div className="flex flex-wrap gap-1.5">{ACTIONS.map(([a, l]) => <button key={a} className={a === "humanize" ? "btn-lav py-1.5 text-xs" : "btn-outline py-1.5 text-xs"} disabled={!hasProvider} onMouseDown={(e) => e.preventDefault()} onClick={() => runRefine(a)}>{a === "humanize" && <Wand2 className="h-3.5 w-3.5" />}{l}</button>)}</div>
          </div>
          {refine && (
            <div className="card animate-slide-in space-y-3 p-5">
              {refine.busy || !refine.result ? <SentinelLoader label="Refining" size={30} /> : (<>
                {refine.result.meaningChanged && <Notice tone="warn"><strong>Meaning changed:</strong> {refine.result.meaningNote}</Notice>}
                <div className="max-h-72 overflow-y-auto rounded-2xl border hairline bg-bg/40 p-3">{refine.result.diff ? <DiffView parts={refine.result.diff} /> : <p className="whitespace-pre-wrap text-sm">{refine.result.text}</p>}</div>
                <details open className="text-sm"><summary className="cursor-pointer text-muted">What changed and why</summary><ul className="mt-2 space-y-1">{refine.result.changes.map((c, i) => <li key={i}><strong>{c.what}</strong> — <span className="text-muted">{c.why}</span></li>)}</ul></details>
                <div className="flex gap-2"><button className="btn-primary flex-1" onClick={acceptRefine}><Check className="h-4 w-4" /> Accept</button><button className="btn-outline" onClick={() => setRefine(null)}>Keep original</button></div>
              </>)}
            </div>
          )}
          <div className="card p-5">
            <h2 className="mb-2 font-display text-lg font-medium">Documents</h2>
            <ul className="max-h-60 space-y-1 overflow-y-auto">{docs.data?.map((d) => <li key={d.id}><button className={`w-full truncate rounded-xl px-2.5 py-1.5 text-left text-sm ${doc?.id === d.id ? "bg-accent/[0.12]" : "text-muted hover:bg-raised hover:text-ink"}`} onClick={() => open(d.id)}>{d.title}</button></li>)}</ul>
            {doc && doc.revisions.length > 0 && (<>
              <h3 className="mb-1 mt-3 text-xs font-medium uppercase tracking-wider text-muted">Revisions</h3>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">{doc.revisions.map((r) => <li key={r.id}><button className="w-full rounded-xl px-2.5 py-1 text-left text-muted hover:bg-raised hover:text-ink" onClick={async () => { const rev = await api.get<{ body: string }>(`/api/documents/${doc.id}/revisions/${r.id}`); if (confirm(`Restore "${r.label}"? Your current text is saved as a revision first.`)) { await api.put(`/api/documents/${doc.id}`, { title, body, revisionLabel: "Before restore" }); setBody(rev.body); open(doc.id); } }}>{r.label}<span className="block text-[11px] text-faint">{new Date(r.created_at).toLocaleString()}</span></button></li>)}</ul>
            </>)}
          </div>
          <Notice>Sentrix never invents sources or quotes; it marks <strong>[source needed]</strong> where evidence is required. Follow your school's rules on AI use.</Notice>
        </aside>
      </div>
    </div>
  );
}

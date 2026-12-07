import { useEffect, useRef, useState } from "react";
import { ArrowUp, Bookmark, Copy, ImagePlus, Square, X } from "lucide-react";
import { api, errorMessage, streamSse } from "../lib/api";
import { useApp } from "../lib/state";
import { fileToDataUrl } from "../lib/capture";
import { copyText } from "../lib/hooks";
import { ErrorBanner, Markdown, SentinelLoader } from "./ui";

export interface ChatMsg { role: "user" | "assistant"; content: string; images?: string[]; model?: string; pending?: boolean }

export function useChat(initial: { conversationId?: string | null; messages?: ChatMsg[] } = {}) {
  const { mode, model, settings } = useApp();
  const [messages, setMessages] = useState<ChatMsg[]>(initial.messages ?? []);
  const [conversationId, setConversationId] = useState<string | null>(initial.conversationId ?? null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const send = async (text: string, images: string[] = []) => {
    if ((!text.trim() && !images.length) || busy) return;
    const userMsg: ChatMsg = { role: "user", content: text.trim() || "What's in this image?", images };
    const history = [...messages.filter((m) => !m.pending), userMsg];
    setMessages([...history, { role: "assistant", content: "", pending: true }]);
    setBusy(true); setError(null); setStatus(null);
    abort.current = new AbortController();
    let acc = "";
    try {
      await streamSse("/api/chat", {
        conversationId: conversationId ?? undefined,
        messages: history.map(({ role, content }) => ({ role, content })),
        images: images.length ? images : undefined,
        mode, model, personality: settings.personality,
      }, {
        meta: (d) => { if (d.conversationId) setConversationId(d.conversationId); },
        status: (d) => setStatus(d.message),
        delta: (d) => { acc += d.text; setStatus(null); setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: acc, pending: true }]); },
        done: (d) => setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: acc, model: d.model }]),
      }, abort.current.signal);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(errorMessage(e));
      setMessages((m) => {
        const last = m[m.length - 1];
        return last?.pending ? (acc ? [...m.slice(0, -1), { role: "assistant", content: acc }] : m.slice(0, -1)) : m;
      });
    } finally { setBusy(false); setStatus(null); }
  };
  const stop = () => abort.current?.abort();
  const reset = () => { stop(); setMessages([]); setConversationId(null); setError(null); };
  return { messages, setMessages, conversationId, setConversationId, busy, status, error, setError, send, stop, reset };
}

export function MessageList({ messages, status, compact }: { messages: ChatMsg[]; status: string | null; compact?: boolean }) {
  const { toast } = useApp();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [messages]);
  const remember = async (text: string) => {
    try { await api.post("/api/memory", { content: text.slice(0, 500) }); toast("Saved to memory", "success"); } catch (e) { toast(errorMessage(e), "error"); }
  };
  const save = async (text: string) => {
    try { await api.post("/api/saved", { kind: "explanation", title: text.split("\n")[0].replace(/[#*]/g, "").slice(0, 80) || "Saved explanation", body: text }); toast("Saved to Workspace", "success"); } catch (e) { toast(errorMessage(e), "error"); }
  };
  return (
    <div className={`space-y-5 ${compact ? "text-sm" : ""}`} aria-live="polite">
      {messages.map((m, i) => m.role === "user" ? (
        <div key={i} className="animate-rise flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent/[0.14] px-4 py-2.5">
            {m.images?.map((src, j) => <img key={j} src={src} alt="Attached screenshot" className="mb-2 max-h-40 rounded-lg border hairline" />)}
            <p className="whitespace-pre-wrap">{m.content}</p>
          </div>
        </div>
      ) : (
        <div key={i} className="animate-rise group">
          {m.pending && !m.content ? <SentinelLoader label={status ?? "Thinking"} size={32} /> : (
            <>
              <div className={m.pending ? "caret-wrap" : ""}><Markdown>{m.content}</Markdown></div>
              {!m.pending && (
                <div className="mt-1 flex items-center gap-1 opacity-60 transition group-hover:opacity-100">
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => copyText(m.content).then(() => toast("Copied", "success"))}><Copy className="h-3.5 w-3.5" /> Copy</button>
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => save(m.content)}><Bookmark className="h-3.5 w-3.5" /> Save</button>
                  {i > 0 && messages[i - 1].role === "user" && !compact && <button className="btn-ghost px-2 py-1 text-xs" onClick={() => remember(messages[i - 1].content)} title="Remember the question you asked as a preference/fact">Remember</button>}
                  {m.model && <span className="ml-auto text-[11px] text-faint">{m.model}</span>}
                </div>
              )}
            </>
          )}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

export function Composer({ onSend, onStop, busy, placeholder = "Ask Sentrix anything…", allowImages = true, autoFocus }: {
  onSend: (text: string, images: string[]) => void; onStop: () => void; busy: boolean; placeholder?: string; allowImages?: boolean; autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const addFiles = async (files: FileList | File[]) => {
    try {
      const urls = await Promise.all([...files].slice(0, 4 - images.length).map(fileToDataUrl));
      setImages((i) => [...i, ...urls].slice(0, 4));
    } catch (e) { setErr(errorMessage(e)); }
  };
  const submit = () => { if (busy) return; onSend(text, images); setText(""); setImages([]); };

  return (
    <div className="card bg-surface/90 p-2 transition focus-within:shadow-glow">
      <ErrorBanner message={err} onDismiss={() => setErr(null)} />
      {images.length > 0 && (
        <div className="flex gap-2 p-2">
          {images.map((src, i) => (
            <div key={i} className="relative">
              <img src={src} alt={`Attachment ${i + 1}`} className="h-16 w-16 rounded-lg border hairline object-cover" />
              <button className="absolute -right-1.5 -top-1.5 rounded-full bg-surface p-0.5 shadow" aria-label="Remove image" onClick={() => setImages((x) => x.filter((_, j) => j !== i))}><X className="h-3 w-3" /></button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        {allowImages && (
          <>
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
            <button className="icon-btn" aria-label="Attach image" title="Attach or paste an image" onClick={() => fileInput.current?.click()}><ImagePlus className="h-[18px] w-[18px]" /></button>
          </>
        )}
        <label className="sr-only" htmlFor="composer">Message</label>
        <textarea id="composer" ref={ta} rows={1} value={text} autoFocus={autoFocus} placeholder={placeholder}
          className="max-h-56 flex-1 resize-none bg-transparent px-1 py-2 text-[15px] outline-none placeholder:text-faint"
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/")); if (files.length && allowImages) { e.preventDefault(); addFiles(files); } }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        {busy
          ? <button className="btn-outline h-9 w-9 p-0" aria-label="Stop generating" onClick={onStop}><Square className="h-3.5 w-3.5" /></button>
          : <button className="btn-primary h-9 w-9 p-0" aria-label="Send" disabled={!text.trim() && !images.length} onClick={submit}><ArrowUp className="h-4 w-4" /></button>}
      </div>
    </div>
  );
}

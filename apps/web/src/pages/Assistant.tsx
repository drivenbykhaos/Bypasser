import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { History, MessageSquare, Plus, Search, Trash2 } from "lucide-react";
import { getMode } from "@sentrix/shared";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useApp } from "../lib/state";
import { Composer, MessageList, useChat, type ChatMsg } from "../components/Chat";
import { EmptyState, ErrorBanner } from "../components/ui";

interface ConvRow { id: string; title: string; mode: string; updated_at: string }

const STARTERS = [
  "Explain photosynthesis like I'm 12",
  "Help me plan a study schedule for finals",
  "Quiz me on the causes of World War I",
  "Solve 3x² − 12 = 0 step by step",
];

export default function Assistant() {
  const { mode, settings } = useApp();
  const chat = useChat();
  const [q, setQ] = useState("");
  const convs = useLoad(() => api.get<ConvRow[]>(`/api/conversations${q ? `?q=${encodeURIComponent(q)}` : ""}`), [q, chat.conversationId]);
  const [showHistory, setShowHistory] = useState(false);
  const [params, setParams] = useSearchParams();
  const sentInitial = useRef(false);
  useEffect(() => {
    const q = params.get("q");
    const c = params.get("c");
    if (sentInitial.current) return;
    sentInitial.current = true;
    if (q) { setParams({}, { replace: true }); chat.send(q); }
    else if (c) { setParams({}, { replace: true }); open(c).catch(() => undefined); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (id: string) => {
    const c = await api.get<{ id: string; messages: { role: "user" | "assistant"; content: string }[] }>(`/api/conversations/${id}`);
    chat.stop();
    chat.setMessages(c.messages.map<ChatMsg>((m) => ({ role: m.role, content: m.content })));
    chat.setConversationId(c.id);
    setShowHistory(false);
  };
  const remove = async (id: string) => {
    await api.del(`/api/conversations/${id}`);
    if (id === chat.conversationId) chat.reset();
    convs.reload();
  };

  const history = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 p-3">
        <button className="btn-primary flex-1" onClick={() => { chat.reset(); setShowHistory(false); }}><Plus className="h-4 w-4" /> New chat</button>
      </div>
      <div className="px-3 pb-2">
        <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-faint" aria-hidden /><input aria-label="Search conversations" className="input pl-8" placeholder="Search history" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {convs.data?.map((c) => (
          <li key={c.id} className="group flex items-center">
            <button onClick={() => open(c.id)} className={`flex-1 truncate rounded-lg px-2.5 py-2 text-left text-sm transition ${c.id === chat.conversationId ? "bg-accent/[0.12] text-ink" : "text-muted hover:bg-raised hover:text-ink"}`}>{c.title}</button>
            <button className="icon-btn h-7 w-7 opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${c.title}`} onClick={() => remove(c.id)}><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
        {convs.data?.length === 0 && <li className="px-3 py-4 text-sm text-faint">{settings.saveHistory ? "No conversations yet." : "History saving is off."}</li>}
      </ul>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-10rem)] gap-4">
      <aside className="card hidden w-64 shrink-0 overflow-hidden md:block">{history}</aside>
      {showHistory && <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setShowHistory(false)}><aside className="card h-full w-72 bg-surface" onClick={(e) => e.stopPropagation()}>{history}</aside></div>}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="mb-2 flex items-center gap-2 md:hidden"><button className="btn-outline py-1.5 text-xs" onClick={() => setShowHistory(true)}><History className="h-3.5 w-3.5" /> History</button></div>
        <div className="flex-1 overflow-y-auto px-1 pb-4">
          {chat.messages.length === 0 ? (
            <EmptyState icon={<MessageSquare className="h-6 w-6" />} title="How can Sentrix help?">
              {getMode(mode).tagline}. Paste a screenshot, ask a question, or pick a starter.
            </EmptyState>
          ) : <div className="mx-auto max-w-3xl"><MessageList messages={chat.messages} status={chat.status} /></div>}
          {chat.messages.length === 0 && (
            <div className="mx-auto grid max-w-2xl gap-2 sm:grid-cols-2">
              {STARTERS.map((s) => <button key={s} className="card card-hover p-3 text-left text-sm text-muted hover:text-ink" onClick={() => chat.send(s)}>{s}</button>)}
            </div>
          )}
        </div>
        <div className="mx-auto w-full max-w-3xl space-y-2">
          <ErrorBanner message={chat.error} onDismiss={() => chat.setError(null)} />
          <Composer onSend={chat.send} onStop={chat.stop} busy={chat.busy} autoFocus />
          <p className="text-center text-[11px] text-faint">Sentrix can make mistakes. Check important facts. <kbd className="kbd">Enter</kbd> send · <kbd className="kbd">Shift+Enter</kbd> new line</p>
        </div>
      </section>
    </div>
  );
}

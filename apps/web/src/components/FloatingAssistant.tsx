import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, MessageSquare, Minus, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useChat, MessageList, Composer } from "./Chat";
import { useLocalState } from "../lib/hooks";
import { isDesktop } from "../lib/desktop";

/**
 * In-app floating assistant. In the browser this panel floats inside the Sentrix tab only;
 * the desktop app provides the real always-on-top overlay that floats over other windows.
 */
export function FloatingAssistant() {
  const [open, setOpen] = useLocalState("sentrix.float.open", false);
  const [pos, setPos] = useLocalState("sentrix.float.pos", { x: 0, y: 0 });
  const [opacity, setOpacity] = useLocalState("sentrix.float.opacity", 1);
  const [compact, setCompact] = useState(false);
  const chat = useChat();
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "j") { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  if (pathname === "/assistant" || isDesktop()) return null;

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} aria-label="Open floating assistant (Ctrl+Shift+J)" title="Quick assistant (Ctrl+Shift+J)"
        className="fixed bottom-5 right-5 z-30 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-ink shadow-glow transition duration-300 ease-spring hover:scale-110 active:scale-95">
        <MessageSquare className="h-5 w-5" />
      </button>
    );
  }
  return (
    <div className="fixed z-30 animate-rise" style={{ right: 20 - pos.x, bottom: 20 - pos.y, opacity }}>
      <div className="card flex flex-col overflow-hidden bg-surface/95 shadow-glow" style={{ width: compact ? 320 : 400, height: compact ? 360 : 520, resize: "both", minWidth: 280, minHeight: 240, maxWidth: "90vw", maxHeight: "85vh" }}>
        <div className="flex cursor-move items-center gap-2 border-b hairline px-3 py-2 touch-none"
          onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button,input")) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { dx: e.clientX + pos.x, dy: e.clientY + pos.y }; }}
          onPointerMove={(e) => { if (drag.current) setPos({ x: drag.current.dx - e.clientX, y: drag.current.dy - e.clientY }); }}
          onPointerUp={() => { drag.current = null; }}>
          <span className="h-2 w-2 rounded-full bg-accent shadow-glow" aria-hidden />
          <span className="text-sm font-medium">Quick assistant</span>
          <span className="text-[11px] text-faint">in this tab</span>
          <div className="flex-1" />
          <label className="sr-only" htmlFor="float-opacity">Transparency</label>
          <input id="float-opacity" type="range" min={0.5} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-14 accent-[rgb(var(--c-accent))]" title="Transparency" />
          <button className="icon-btn h-7 w-7" aria-label={compact ? "Larger" : "Compact"} onClick={() => setCompact(!compact)}>{compact ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}</button>
          <button className="icon-btn h-7 w-7" aria-label="Minimize" onClick={() => setOpen(false)}><Minus className="h-3.5 w-3.5" /></button>
          <button className="icon-btn h-7 w-7" aria-label="Close and clear" onClick={() => { chat.reset(); setOpen(false); }}><X className="h-3.5 w-3.5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          {chat.messages.length ? <MessageList messages={chat.messages} status={chat.status} compact /> : <p className="py-8 text-center text-sm text-muted">Ask a quick question without leaving this page.</p>}
          {chat.error && <p className="mt-2 text-sm text-danger">{chat.error}</p>}
        </div>
        <div className="p-2"><Composer onSend={chat.send} onStop={chat.stop} busy={chat.busy} placeholder="Quick question…" autoFocus /></div>
      </div>
    </div>
  );
}

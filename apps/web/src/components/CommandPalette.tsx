import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, Search } from "lucide-react";
import { MODES, type SentrixMode } from "@sentrix/shared";
import { NAV } from "./nav";
import { useApp } from "../lib/state";

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const nav = useNavigate();
  const { setMode, settings, updateSettings } = useApp();
  const input = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    const all = [
      ...NAV.map((n) => ({ id: n.to, label: `Go to ${n.label}`, hint: "Page", keywords: n.keywords, run: () => nav(n.to) })),
      ...MODES.map((m) => ({ id: `mode-${m.id}`, label: `Switch to ${m.name} mode`, hint: "Mode", keywords: m.tagline, run: () => setMode(m.id as SentrixMode) })),
      { id: "theme", label: `Switch to ${settings.theme === "dark" ? "light" : "dark"} theme`, hint: "Appearance", keywords: "theme dark light", run: () => updateSettings({ theme: settings.theme === "dark" ? "light" : "dark" }) },
    ];
    const s = q.trim().toLowerCase();
    return s ? all.filter((i) => `${i.label} ${i.keywords}`.toLowerCase().includes(s)) : all;
  }, [q, nav, setMode, settings.theme, updateSettings]);

  useEffect(() => { if (open) { setQ(""); setIdx(0); setTimeout(() => input.current?.focus(), 10); } }, [open]);
  useEffect(() => setIdx(0), [q]);
  if (!open) return null;

  const run = (i: number) => { items[i]?.run(); onClose(); };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[14vh] backdrop-blur-sm animate-fade" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Command palette" className="card animate-rise w-full max-w-xl overflow-hidden bg-surface">
        <div className="flex items-center gap-2 border-b hairline px-4">
          <Search className="h-4 w-4 text-muted" aria-hidden />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages, modes and actions…" aria-label="Search commands"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-faint"
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
              if (e.key === "Enter") run(idx);
            }} />
        </div>
        <ul role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {items.map((it, i) => (
            <li key={it.id} role="option" aria-selected={i === idx}>
              <button onMouseEnter={() => setIdx(i)} onClick={() => run(i)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${i === idx ? "bg-accent/[0.12] text-ink" : "text-muted"}`}>
                <span>{it.label}</span>
                <span className="flex items-center gap-2 text-xs text-faint">{it.hint}{i === idx && <CornerDownLeft className="h-3.5 w-3.5" />}</span>
              </button>
            </li>
          ))}
          {!items.length && <li className="px-3 py-6 text-center text-sm text-muted">No matches</li>}
        </ul>
      </div>
    </div>
  );
}

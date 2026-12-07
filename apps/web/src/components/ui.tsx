import { useEffect, useRef, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Info, X } from "lucide-react";
import type { DiffPart } from "@sentrix/shared";

/** Signature loader: an orbiting "sentinel" ring around a pulsing core. */
export function SentinelLoader({ label = "Thinking", size = 44 }: { label?: string; size?: number }) {
  return (
    <div className="flex items-center gap-3" role="status" aria-live="polite">
      <div className="relative" style={{ width: size, height: size }}>
        <span className="absolute inset-0 rounded-full border border-accent/25" />
        <span className="absolute inset-0 rounded-full border-2 border-transparent border-t-accent" style={{ animation: "orbit 1.1s cubic-bezier(.6,.2,.4,.8) infinite" }} />
        <span className="absolute inset-[22%] rounded-full border border-transparent border-b-[rgb(var(--c-glow))]" style={{ animation: "orbit 1.6s linear infinite reverse" }} />
        <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-glow" />
        <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/60" style={{ animation: "pulse-ring 1.4s ease-out infinite" }} />
      </div>
      {label && <span className="text-sm text-muted">{label}<span className="caret" /></span>}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return <div className="space-y-2.5" aria-hidden>{Array.from({ length: lines }, (_, i) => <div key={i} className="skeleton h-4" style={{ width: `${92 - i * 14}%` }} />)}</div>;
}

export function ErrorBanner({ message, onRetry, onDismiss }: { message: string | null; onRetry?: () => void; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="animate-rise flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
      <p className="flex-1 text-ink">{message}</p>
      {onRetry && <button className="btn-ghost -my-1 py-1" onClick={onRetry}>Retry</button>}
      {onDismiss && <button className="icon-btn -my-1 h-7 w-7" aria-label="Dismiss" onClick={onDismiss}><X className="h-4 w-4" /></button>}
    </div>
  );
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${tone === "warn" ? "border-warn/30 bg-warn/10" : "border-accent/25 bg-accent/[0.07]"}`}>
      {tone === "warn" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent dark:text-[rgb(var(--c-glow))]" aria-hidden />}
      <div className="text-muted [&_strong]:text-ink">{children}</div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="animate-fade flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="animate-float mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent dark:text-[rgb(var(--c-glow))]">{icon}</div>
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <p className="mt-1.5 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: ReactNode; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div>
        <div className="text-sm font-medium">{label}</div>
        {description && <div className="mt-0.5 text-xs text-muted">{description}</div>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="switch disabled:opacity-50" onClick={() => onChange(!checked)}>
        <span />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border hairline bg-bg/50 p-0.5">
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`rounded-[10px] px-3 py-1.5 text-xs font-medium transition duration-200 ${value === o.value ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ icon, title, subtitle, actions }: { icon: ReactNode; title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <header className="animate-rise mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-3.5">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-accent/30 bg-gradient-to-br from-accent/25 to-accent/5 text-accent shadow-glow dark:text-[rgb(var(--c-glow))]">{icon}</div>
        <div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-sx">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a> }}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

export function DiffView({ parts }: { parts: DiffPart[] }) {
  return (
    <p className="whitespace-pre-wrap text-sm leading-7">
      {parts.map((p, i) => p.type === "same" ? <span key={i}>{p.text}</span>
        : p.type === "added" ? <ins key={i} className="diff-add no-underline">{p.text}</ins>
        : <del key={i} className="diff-del">{p.text}</del>)}
    </p>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[10vh] backdrop-blur-sm animate-fade" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`card animate-rise w-full ${wide ? "max-w-3xl" : "max-w-lg"} bg-surface p-5`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="card card-hover p-4">
      <div className="text-xs uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-faint">{hint}</div>}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 w-full overflow-hidden rounded-full bg-[rgb(var(--c-gun)/0.55)]">
      <div className="h-full rounded-full bg-gradient-to-r from-accent to-[#e01b1f] shadow-[0_0_10px_rgb(255_40_40/0.7)] transition-[width] duration-700 ease-spring" style={{ width: `${v}%` }} />
    </div>
  );
}

/** Circular progress ring with a glowing end-cap, as on the Overview. */
export function ProgressRing({ value, size = 150, stroke = 12, label }: { value: number; size?: number; stroke?: number; label: string }) {
  const v = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const angle = (v / 100) * 2 * Math.PI - Math.PI / 2;
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${Math.round(v)}%`}>
      <svg width={size} height={size} className="-rotate-90 drop-shadow-[0_0_14px_rgb(200_20_20/0.55)]">
        <defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5c0000" /><stop offset="1" stopColor="#d01418" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-gun) / 0.75)" strokeWidth={stroke - 2} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#ring)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      {v > 0 && <span className="absolute h-3.5 w-3.5 rounded-full border-[3px] border-[#b31212] bg-white shadow-[0_0_12px_rgb(255_60_60/0.9)]" style={{ left: size / 2 + r * Math.cos(angle) - 7, top: size / 2 + r * Math.sin(angle) - 7 }} aria-hidden />}
      <span className="absolute inset-0 flex items-center justify-center font-display text-3xl font-semibold tabular-nums">{Math.round(v)}%</span>
    </div>
  );
}

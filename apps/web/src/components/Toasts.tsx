import { CheckCircle2, Info, XCircle, X } from "lucide-react";
import { useApp } from "../lib/state";

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="card animate-slide-in pointer-events-auto flex items-start gap-2.5 bg-surface p-3 text-sm">
          {t.kind === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" /> : t.kind === "error" ? <XCircle className="h-4 w-4 shrink-0 text-danger" /> : <Info className="h-4 w-4 shrink-0 text-accent" />}
          <p className="flex-1">{t.message}</p>
          <button className="text-muted hover:text-ink" aria-label="Dismiss notification" onClick={() => dismissToast(t.id)}><X className="h-3.5 w-3.5" /></button>
        </div>
      ))}
    </div>
  );
}

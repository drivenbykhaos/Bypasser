import { useEffect } from "react";
import { AlertTriangle, ArrowRight, BarChart3, Flame, Layers, Target } from "lucide-react";
import type { AnalyticsReport } from "@sentrix/shared";
import { api } from "../lib/api";
import { desktop } from "../lib/desktop";
import { fmtMinutes } from "../lib/format";
import { useLoad } from "../lib/hooks";
import { MiniBars } from "./charts";
import { ErrorBanner, Skeleton } from "./ui";

/** Opens a page in the main window (desktop) or this tab (browser). Routes are allow-listed by the desktop main process. */
function openPage(route: string) {
  const d = desktop();
  if (d) d.openMain(route).catch(() => undefined);
  else window.location.hash = route;
}

/** Compact "today at a glance" for the floating overlay. Local data only; refreshes every minute while open. */
export function OverlayStats({ compact }: { compact: boolean }) {
  const tz = -new Date().getTimezoneOffset();
  const { data: r, error, reload } = useLoad(() => api.get<AnalyticsReport>(`/api/analytics?range=7&tz=${tz}`));
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") reload(); }, 60_000);
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [reload]);

  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  if (!r) return <Skeleton lines={4} />;
  const today = r.daily[r.daily.length - 1];
  const weakest = [...r.topics].filter((t) => t.attempts >= 3).sort((a, b) => a.correct / a.attempts - b.correct / b.attempts)[0];
  const weakPct = weakest ? Math.round((weakest.correct / weakest.attempts) * 100) : null;
  const actions = [
    r.cards.due > 0 && { key: "cards", icon: <Layers />, text: `${r.cards.due} flashcard${r.cards.due === 1 ? "" : "s"} due`, route: "/study" },
    r.assignments.overdue > 0 && { key: "overdue", icon: <AlertTriangle />, text: `${r.assignments.overdue} assignment${r.assignments.overdue === 1 ? "" : "s"} overdue`, route: "/study" },
    weakest && weakPct != null && weakPct < 70 && { key: "topic", icon: <Target />, text: `Practice ${weakest.name} (${weakPct}%)`, route: "/study" },
  ].filter(Boolean) as { key: string; icon: JSX.Element; text: string; route: string }[];

  return (
    <div className="animate-fade space-y-3" aria-label="Today at a glance">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-sm font-medium">Today</h2>
        <span className="flex items-center gap-1 rounded-full border hairline px-2 py-0.5 text-[11px] text-muted">
          <Flame className="h-3 w-3 text-accent" aria-hidden />{r.streak.current}-day streak
        </span>
      </div>
      <dl className="grid grid-cols-3 gap-1.5 text-center">
        {([["Focus", fmtMinutes(today.focusMinutes)], ["Questions", today.messages], ["AI requests", today.aiRequests]] as const).map(([l, v]) => (
          <div key={l} className="rounded-2xl border hairline bg-[var(--glass-strong)] px-1 py-2">
            <dd className="font-display text-lg font-medium tabular-nums leading-tight">{v}</dd><dt className="text-[10px] uppercase tracking-wider text-muted">{l}</dt>
          </div>
        ))}
      </dl>
      {!compact && (
        <div className="rounded-2xl border hairline p-3">
          <div className="mb-3 flex items-baseline justify-between text-xs"><span className="text-muted">Focus, last 7 days</span><span className="tabular-nums">{fmtMinutes(r.totals.focusMinutes)}</span></div>
          <MiniBars height={56} days={r.daily.map((d) => ({ date: d.date, value: d.focusMinutes }))} format={fmtMinutes} label="Focus time per day, last 7 days" />
        </div>
      )}
      {actions.length > 0 && (
        <ul className="space-y-1.5">
          {actions.map((a) => (
            <li key={a.key}>
              <button onClick={() => openPage(a.route)} className="group flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition hover:bg-[var(--glass-strong)]">
                <span className="text-accent [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden>{a.icon}</span><span className="flex-1">{a.text}</span>
                <ArrowRight className="h-3 w-3 text-muted transition group-hover:translate-x-0.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn-outline w-full !py-1.5 text-xs" onClick={() => openPage("/analytics")}><BarChart3 className="h-3.5 w-3.5" aria-hidden /> Open full analytics</button>
    </div>
  );
}

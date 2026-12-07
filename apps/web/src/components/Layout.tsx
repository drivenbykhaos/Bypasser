import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Bell, ChevronsLeft, Download, ChevronsRight, KeyRound, Menu, Plus, Search, X } from "lucide-react";
import { MODES, getMode, type SentrixMode } from "@sentrix/shared";
import { api } from "../lib/api";
import { NAV } from "./nav";
import { useApp } from "../lib/state";
import { useLocalState } from "../lib/hooks";
import { desktop, useUpdateStatus } from "../lib/desktop";
import { CommandPalette } from "./CommandPalette";
import { Toasts } from "./Toasts";
import { FloatingAssistant } from "./FloatingAssistant";

/** Waveform mark: "signal → intelligence". */
export function Logo({ collapsed, size = 34 }: { collapsed?: boolean; size?: number }) {
  const bars = [6, 12, 18, 26, 18, 30, 22, 14, 24, 16, 10, 6];
  return (
    <div className="flex items-center gap-2.5">
      <span className="waveform flex items-center gap-[2px] text-[rgb(var(--c-glow))]" style={{ height: size }} aria-hidden>
        {bars.map((h, i) => <span key={i} style={{ height: (h / 30) * size, animationDelay: `${i * 0.11}s` }} />)}
      </span>
      {!collapsed && <span className="font-display text-lg font-semibold tracking-tight">Sentrix</span>}
    </div>
  );
}


function Sidebar({ collapsed, onToggle, onNavigate }: { collapsed: boolean; onToggle: () => void; onNavigate?: () => void }) {
  const groups = ["main", "create", "learn", "system"];
  return (
    <nav aria-label="Main" className={`glass flex h-full flex-col rounded-[34px] py-6 transition-[width] duration-300 ease-spring ${collapsed ? "w-[84px] items-center" : "w-60 px-3"}`}>
      <div className={`mb-6 flex ${collapsed ? "justify-center" : "px-2"}`}><Logo collapsed={collapsed} size={30} /></div>
      <div className={`flex flex-1 flex-col gap-1 overflow-y-auto ${collapsed ? "items-center px-2" : ""}`}>
        {groups.map((g, gi) => (
          <div key={g} className={`flex flex-col gap-1.5 ${collapsed ? "items-center" : ""}`}>
            {gi > 0 && <div className={`my-2 h-px bg-[rgb(var(--c-gun)/0.3)] ${collapsed ? "w-8" : "mx-3"}`} aria-hidden />}
            {NAV.filter((n) => n.group === g).map(({ to, label: l, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === "/"} onClick={onNavigate} title={collapsed ? l : undefined}
                className={({ isActive }) => `group relative flex items-center gap-3 transition duration-200 ease-spring ${collapsed ? `rail-btn ${isActive ? "rail-active" : ""}` : `rounded-full px-3 py-2.5 text-sm ${isActive ? "rail-active" : "text-muted hover:bg-[var(--glass-strong)] hover:text-ink"}`}`}>
                {({ isActive }) => (<>
                  {isActive && <span className={`absolute top-1/2 h-12 w-[3px] -translate-y-1/2 rounded-full bg-[#e01b1f] shadow-[0_0_14px_3px_rgb(220_20_20/0.8)] ${collapsed ? "-left-[21px]" : "-left-3"}`} aria-hidden />}
                  <Icon className="h-[19px] w-[19px] shrink-0 transition duration-200 group-hover:scale-110" aria-hidden />
                  {!collapsed && <span className="truncate font-medium">{l}</span>}
                  {collapsed && <span className="sr-only">{l}</span>}
                </>)}
              </NavLink>
            ))}
          </div>
        ))}
      </div>
      <button onClick={onToggle} className={`mt-3 hidden items-center gap-2 rounded-full text-xs text-muted transition hover:bg-raised hover:text-ink lg:flex ${collapsed ? "h-11 w-11 justify-center" : "px-3 py-2.5"}`} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
        {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Collapse</>}
      </button>
    </nav>
  );
}

function HeaderBar({ onMenu, onPalette }: { onMenu: () => void; onPalette: () => void }) {
  const { mode, setMode, model, setModel, providers } = useApp();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const [bellOpen, setBellOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [due, setDue] = useState<{ id: string; title: string; due_at: string | null }[]>([]);
  const available = providers?.models.filter((m) => m.available) ?? [];
  const title = pathname === "/" ? "Overview" : NAV.find((n) => n.to === pathname)?.label ?? "Sentrix";

  useEffect(() => {
    api.get<{ id: string; title: string; due_at: string | null; status: string }[]>("/api/assignments")
      .then((list) => setDue(list.filter((a) => a.status !== "done" && a.due_at && new Date(a.due_at).getTime() - Date.now() < 3 * 86_400_000)))
      .catch(() => setDue([]));
  }, [pathname]);

  return (
    <header className="card relative z-20 flex flex-wrap items-center gap-3 px-4 py-3 sm:px-7 sm:py-5">
      <button className="icon-btn lg:hidden" aria-label="Open menu" onClick={onMenu}><Menu className="h-5 w-5" /></button>
      <h1 className="font-display text-2xl font-bold tracking-tight sm:text-[40px]">{title}</h1>
      <div className="flex-1" />
      <button onClick={onPalette} className="hidden h-11 w-72 items-center gap-3 rounded-full border border-white/15 bg-black/30 px-4 text-sm text-faint shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] transition hover:border-[rgb(var(--c-ember)/0.5)] hover:text-muted md:flex" aria-label="Search (Ctrl+K)">
        <Search className="h-[18px] w-[18px]" aria-hidden /> Start searching here…<span className="kbd ml-auto">Ctrl K</span>
      </button>
      <label className="sr-only" htmlFor="mode-select">Mode</label>
      <select id="mode-select" className="input h-11 w-auto rounded-full py-0 text-sm" value={mode} onChange={(e) => setMode(e.target.value as SentrixMode)}>
        {MODES.map((m) => <option key={m.id} value={m.id}>{m.name} mode</option>)}
      </select>
      <label className="sr-only" htmlFor="model-select">Model</label>
      <select id="model-select" className="input hidden h-11 w-auto max-w-[190px] rounded-full py-0 text-sm sm:block" value={model} onChange={(e) => setModel(e.target.value)}>
        <option value="auto">Auto model</option>
        {available.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      <div className="relative">
        <button className="rail-btn h-12 w-12 text-ink hover:scale-105 active:scale-95" aria-label={`Notifications (${due.length})`} aria-expanded={bellOpen} onClick={() => setBellOpen(!bellOpen)}>
          <Bell className="h-5 w-5" />
          {due.length > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c4161a] px-1 text-[10px] font-semibold text-white shadow-[0_0_10px_rgb(220_20_20/0.9)] ring-2 ring-black">{due.length}</span>}
        </button>
        {bellOpen && (
          <div className="card animate-rise absolute right-0 top-14 w-72 bg-surface p-3">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Due in the next 3 days</div>
            {due.length ? due.map((a) => <button key={a.id} onClick={() => { setBellOpen(false); nav("/study?tab=planner"); }} className="block w-full rounded-xl px-2 py-1.5 text-left text-sm hover:bg-raised">{a.title}<span className="block text-xs text-muted">{new Date(a.due_at!).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}</span></button>) : <p className="px-2 py-2 text-sm text-muted">Nothing due soon.</p>}
          </div>
        )}
      </div>
      <div className="hidden items-center gap-3 xl:flex">
        <div className="text-right leading-tight"><div className="text-sm font-semibold">Your workspace</div><div className="text-xs text-muted">{getMode(mode).name} mode</div></div>
        <div className="orb-ai h-11 w-11" aria-hidden />
      </div>
      <div className="relative">
        <button className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-black/30 shadow-[inset_0_1px_0_rgb(255_255_255/0.1)] transition hover:rotate-90 hover:border-[rgb(var(--c-ember)/0.6)] active:scale-95" aria-label="Quick actions" aria-expanded={plusOpen} onClick={() => setPlusOpen(!plusOpen)}><Plus className="h-5 w-5" /></button>
        {plusOpen && (
          <div className="card animate-rise absolute right-0 top-14 w-56 bg-surface p-2" onClick={() => setPlusOpen(false)}>
            {[["New chat", "/assistant"], ["Analyse a screenshot", "/lens"], ["New essay", "/writer"], ["New note", "/study?tab=notes"], ["Add assignment", "/study?tab=planner"]].map(([l, to]) => (
              <button key={to} className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => nav(to)}>{l}</button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

function NoProviderBanner() {
  const { hasProvider, providers } = useApp();
  const nav = useNavigate();
  const { pathname } = useLocation();
  if (!providers || hasProvider || pathname === "/settings" || pathname === "/legal") return null;
  return (
    <div className="animate-rise mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-accent/30 bg-accent/[0.08] px-4 py-3 text-sm">
      <KeyRound className="h-4 w-4 text-accent dark:text-[rgb(var(--c-glow))]" aria-hidden />
      <span className="flex-1">Connect an AI provider to turn on Sentrix's AI features. Keys are encrypted on your server and never sent to the browser.</span>
      <button className="btn-primary py-1.5" onClick={() => nav("/settings?tab=providers")}>Add API key</button>
    </div>
  );
}

/** Desktop only: a quiet banner when a downloaded update is ready. Dismissible; never forces a restart. */
function UpdateBanner() {
  const status = useUpdateStatus();
  const [dismissed, setDismissed] = useState<string>();
  if (status?.state !== "downloaded" || dismissed === status.version) return null;
  return (
    <div role="status" className="glass mb-4 flex flex-wrap items-center gap-3 rounded-[22px] px-4 py-3 text-sm animate-fade">
      <span className="orb-ai grid h-8 w-8 place-items-center rounded-full"><Download className="h-4 w-4 text-white" aria-hidden /></span>
      <span className="flex-1">Sentrix {status.version} is ready. Restart when it suits you, or it installs the next time you quit.</span>
      <button className="btn-primary" onClick={() => desktop()?.installUpdate()}>Restart &amp; update</button>
      <button className="btn-ghost" onClick={() => setDismissed(status.version)}>Later</button>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useLocalState("sentrix.sidebar.collapsed", true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const { mode } = useApp();
  const focusMode = mode === "focus";

  // Desktop: the overlay can ask the main window to open a page (allow-listed by the main process).
  const navigate = useNavigate();
  useEffect(() => desktop()?.onNavigate?.((route) => navigate(route)), [navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="h-full p-2 sm:p-5 lg:p-7">
    <div className="page-glow" aria-hidden />
    <div className="app-frame flex h-full gap-4 p-3 sm:p-4 lg:p-5">
      <a href="#main-scroll" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 btn-primary">Skip to content</a>
      <div className="hidden lg:block">{!focusMode && <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex p-3 lg:hidden">
          <div className="animate-slide-in"><Sidebar collapsed={false} onToggle={() => undefined} onNavigate={() => setMobileOpen(false)} /></div>
          <button className="flex-1 bg-black/50 backdrop-blur-sm" aria-label="Close menu" onClick={() => setMobileOpen(false)}><X className="ml-auto mr-4 mt-4 h-6 w-6 text-white" /></button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <HeaderBar onMenu={() => setMobileOpen(true)} onPalette={() => setPalette(true)} />
        <main id="main-scroll" tabIndex={-1} className="flex-1 overflow-y-auto rounded-[28px] focus:outline-none">
          <NoProviderBanner />
          <UpdateBanner />
          <div className="mx-auto max-w-[1400px]">{children}</div>
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <FloatingAssistant />
      <Toasts />
    </div>
    </div>
  );
}

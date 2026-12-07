import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_SETTINGS, type ModelInfo, type SentrixMode, type Settings } from "@sentrix/shared";
import { desktop } from "./desktop";
import { api, errorMessage } from "./api";
import { hexToRgb, inkFor } from "./color";

export interface ProviderStatus { id: string; configured: boolean; source: string | null; hint: string | null; available: boolean }
export interface ProvidersResponse { providers: ProviderStatus[]; models: (ModelInfo & { available: boolean })[]; capabilities: Record<string, string> }
export interface Toast { id: number; kind: "info" | "success" | "error"; message: string }

interface AppState {
  settings: Settings;
  ready: boolean;
  loadError: string | null;
  updateSettings: (patch: Partial<Settings> | Record<string, unknown>) => Promise<void>;
  providers: ProvidersResponse | null;
  refreshProviders: () => Promise<void>;
  mode: SentrixMode;
  setMode: (m: SentrixMode) => void;
  model: string;
  setModel: (m: string) => void;
  toasts: Toast[];
  toast: (message: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: number) => void;
  hasProvider: boolean;
}

const Ctx = createContext<AppState | null>(null);
let toastSeq = 0;

export function applyAppearance(s: Pick<Settings, "accent" | "theme" | "reduceMotion">) {
  const root = document.documentElement;
  const dark = s.theme === "dark" || (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  root.classList.toggle("reduce-motion", s.reduceMotion);
  const rgb = hexToRgb(s.accent);
  root.style.setProperty("--c-accent", rgb.join(" "));
  root.style.setProperty("--c-accent-ink", inkFor(rgb).join(" "));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#080808" : "#e2e4e8");
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProvidersResponse | null>(null);
  const [mode, setModeState] = useState<SentrixMode>(() => (localStorage.getItem("sentrix.mode") as SentrixMode) || "study");
  const [model, setModelState] = useState(() => localStorage.getItem("sentrix.model") || "auto");
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((message: string, kind: Toast["kind"] = "info") => {
    const id = ++toastSeq;
    setToasts((t) => [...t.slice(-3), { id, kind, message }]);
    setTimeout(() => dismissToast(id), kind === "error" ? 7000 : 3500);
  }, [dismissToast]);

  const refreshProviders = useCallback(async () => { setProviders(await api.get<ProvidersResponse>("/api/providers")); }, []);

  useEffect(() => {
    applyAppearance(settings);
    if (settings.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = () => applyAppearance(settings);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [settings.accent, settings.theme, settings.reduceMotion]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    try {
      const [s] = await Promise.all([api.get<Settings>("/api/settings"), refreshProviders()]);
      setSettings(s);
      setLoadError(null);
      setReady(true);
    } catch (e) {
      setLoadError(errorMessage(e));
      throw e;
    }
  }, [refreshProviders]);

  useEffect(() => { load().catch(() => undefined); }, [load]);

  // Desktop: the overlay and main window are separate pages sharing one server. Re-read settings when a window
  // comes back into view so a change made in one (theme, accent, overlay options) shows up in the other.
  useEffect(() => {
    const d = desktop();
    if (!d) return;
    let last = 0;
    const refresh = () => { if (Date.now() - last < 1500) return; last = Date.now(); load().catch(() => undefined); };
    window.addEventListener("focus", refresh);
    const off = d.onShown?.(refresh);
    return () => { window.removeEventListener("focus", refresh); off?.(); };
  }, [load]);

  // Desktop app: register the saved global shortcuts and expose the cleanup hook used on sleep/shutdown.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  useEffect(() => {
    const d = desktop();
    if (!d || !ready) return;
    d.updateShortcuts(settings.shortcuts).catch(() => undefined);
    d.setOpacity(settings.overlay.opacity).catch(() => undefined);
    d.setAlwaysOnTop(settings.overlay.alwaysOnTop).catch(() => undefined);
    d.setUpdatePrefs?.(settings.updates).catch(() => undefined);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!desktop()) return;
    const w = window as unknown as { __sentrixCleanup?: (reason: "sleep" | "shutdown") => Promise<{ quit: boolean }> };
    w.__sentrixCleanup = async (reason) => {
      const c = settingsRef.current.cleanup;
      const enabled = reason === "sleep" ? c.onSleep : c.onShutdown;
      if (enabled && c.clearSessionData) await api.post("/api/session/cleanup").catch(() => undefined);
      return { quit: reason === "shutdown" || enabled };
    };
    return () => { delete w.__sentrixCleanup; };
  }, []);

  const updateSettings = useCallback(async (patch: Record<string, unknown>) => {
    try {
      const next = await api.patch<Settings>("/api/settings", patch);
      setSettings(next);
    } catch (e) {
      toast(errorMessage(e), "error");
      throw e;
    }
  }, [toast]);

  const setMode = (m: SentrixMode) => { setModeState(m); localStorage.setItem("sentrix.mode", m); };
  const setModel = (m: string) => { setModelState(m); localStorage.setItem("sentrix.model", m); };
  const hasProvider = !!providers?.providers.some((p) => p.available);

  const value = useMemo<AppState>(() => ({
    settings, ready, loadError, updateSettings, providers, refreshProviders, mode, setMode, model, setModel, toasts, toast, dismissToast, hasProvider,
  }), [settings, ready, loadError, updateSettings, providers, refreshProviders, mode, model, toasts, toast, dismissToast, hasProvider]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return v;
}

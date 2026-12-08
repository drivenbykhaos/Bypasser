import { useEffect, useState } from "react";
import { Maximize2, Minus, Pin, PinOff, ScanSearch, X } from "lucide-react";
import type { SideViewMode } from "@sentrix/shared";
import { api, errorMessage } from "../lib/api";
import { captureOnce } from "../lib/capture";
import { desktop } from "../lib/desktop";
import { useApp } from "../lib/state";
import { useChat, MessageList, Composer } from "../components/Chat";
import { SideView, type VisionResponse } from "../components/SideView";
import { CaptureIndicator } from "../components/CaptureIndicator";
import { ErrorBanner } from "../components/ui";
import { OverlayStats } from "../components/OverlayStats";

/** Compact always-on-top window used by the desktop app (also works in a browser tab at #/overlay). */
export default function Overlay() {
  const { settings, updateSettings, model, hasProvider } = useApp();
  const d = desktop();
  const chat = useChat();
  const [view, setView] = useState<"chat" | "lens" | "stats">("chat");
  const [mode, setMode] = useState<SideViewMode>("compact");
  const [image, setImage] = useState<string | null>(null);
  const [data, setData] = useState<VisionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const compact = settings.overlay.compact;

  const analyze = async (img: string, m: SideViewMode = mode, task = "analyze") => {
    setLoading(true); setError(null);
    try { setData(await api.post<VisionResponse>("/api/vision/analyze", { image: img, sideViewMode: m, task, model })); } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  };
  const capture = async () => {
    if (!settings.capture.allowScreenCapture) { setError("Screen capture is off. Turn it on in Command Center → Capture."); setView("lens"); return; }
    setView("lens"); setCapturing(true);
    try { const img = d ? await d.captureScreen() : await captureOnce(); setImage(img); await analyze(img); } catch (e) { setError(errorMessage(e)); } finally { setCapturing(false); }
  };
  useEffect(() => d?.onCaptureRequested(() => { capture(); }), [settings.capture.allowScreenCapture]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.body.style.background = "transparent"; }, []);

  return (
    <div className="h-screen p-1.5" style={{ opacity: d ? 1 : settings.overlay.opacity }}>
      <div className="card glow-tl flex h-full flex-col overflow-hidden !rounded-[22px] !bg-[rgb(var(--c-surface)/0.97)]">
        <header className="flex items-center gap-1.5 border-b hairline px-2.5 py-2" style={{ WebkitAppRegion: "drag" } as React.CSSProperties}>
          <div className={`orb-ai h-6 w-6 ${chat.busy || loading ? "thinking" : ""}`} aria-hidden />
          <span className="hidden font-display text-sm font-medium min-[400px]:inline">Sentrix</span>
          <div className="ml-1 flex gap-1" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
            {(["chat", "lens", "stats"] as const).map((v) => <button key={v} aria-pressed={view === v} className={`chip !px-2.5 py-0.5 text-xs ${view === v ? "chip-active" : ""}`} onClick={() => setView(v)}>{{ chat: "Chat", lens: "Lens", stats: "Stats" }[v]}</button>)}
          </div>
          <div className="flex-1" />
          <div className="flex gap-0.5" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
            <button className="icon-btn h-7 w-6" aria-label="Capture screen" onClick={capture}><ScanSearch className="h-4 w-4" /></button>
            <button className="icon-btn h-7 w-6" aria-label={settings.overlay.alwaysOnTop ? "Unpin from top" : "Keep on top"} onClick={() => { const v = !settings.overlay.alwaysOnTop; updateSettings({ overlay: { ...settings.overlay, alwaysOnTop: v } }); d?.setAlwaysOnTop(v); }}>{settings.overlay.alwaysOnTop ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}</button>
            <button className="icon-btn h-7 w-6" aria-label={compact ? "Expand" : "Compact"} onClick={() => { updateSettings({ overlay: { ...settings.overlay, compact: !compact } }); d?.setCompact(!compact); }}><Maximize2 className="h-4 w-4" /></button>
            {d && <><button className="icon-btn h-7 w-6" aria-label="Minimize" onClick={() => d.minimize()}><Minus className="h-4 w-4" /></button>
              <button className="icon-btn h-7 w-6" aria-label="Hide overlay" onClick={() => d.hideOverlay()}><X className="h-4 w-4" /></button></>}
          </div>
        </header>
        {capturing && <CaptureIndicator active onStop={() => setCapturing(false)} />}
        {!hasProvider && <p className="px-3 pt-2 text-xs text-warn">Add an API key in the main window to start.</p>}
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          {view === "stats" ? <OverlayStats compact={compact} />
            : view === "chat" ? <MessageList messages={chat.messages} status={chat.status} compact />
            : <SideView data={data} loading={loading} error={null} mode={mode} onModeChange={(m) => { setMode(m); if (image) analyze(image, m); }} onRescan={capture} onRefresh={() => image && analyze(image)} onTeach={() => image && (setMode("detailed"), analyze(image, "detailed", "teach"))} />}
        </div>
        {view === "chat" && !compact && <div className="border-t hairline p-2"><Composer onSend={chat.send} onStop={chat.stop} busy={chat.busy} placeholder="Ask anything…" /></div>}
        {view === "chat" && compact && <div className="p-2"><Composer onSend={chat.send} onStop={chat.stop} busy={chat.busy} allowImages={false} placeholder="Ask…" /></div>}
      </div>
    </div>
  );
}

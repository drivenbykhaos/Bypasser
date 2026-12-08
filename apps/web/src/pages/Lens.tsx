import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ClipboardPaste, ImageUp, Pause, Play, ScanSearch, ShieldCheck } from "lucide-react";
import type { SideViewMode } from "@sentrix/shared";
import { api, errorMessage } from "../lib/api";
import { captureOnce, cropDataUrl, fileToDataUrl, isCaptureSupported, startCaptureSession } from "../lib/capture";
import { desktop } from "../lib/desktop";
import { useApp } from "../lib/state";
import { CaptureIndicator } from "../components/CaptureIndicator";
import { RegionSelect, type Rect } from "../components/RegionSelect";
import { SideView, type VisionResponse } from "../components/SideView";
import { EmptyState, ErrorBanner, Notice, PageHeader, Segmented, Switch } from "../components/ui";
import { LanguageSelect } from "../components/LanguageSelect";

type Task = "analyze" | "translate" | "teach";

export default function Lens() {
  const { settings, updateSettings, model, toast } = useApp();
  const [image, setImage] = useState<string | null>(null);
  const [region, setRegion] = useState<Rect | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const [task, setTask] = useState<Task>("analyze");
  const [target, setTarget] = useState(settings.translate.targetLanguage);
  const [mode, setMode] = useState<SideViewMode>(settings.sideViewMode);
  const [data, setData] = useState<VisionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const session = useRef<Awaited<ReturnType<typeof startCaptureSession>> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const permitted = settings.capture.allowScreenCapture;

  const analyze = useCallback(async (img = image, t: Task = task, m: SideViewMode = mode) => {
    if (!img) return;
    setLoading(true); setError(null);
    try {
      const payload = region ? await cropDataUrl(img, region) : img;
      const res = await api.post<VisionResponse>("/api/vision/analyze", { image: payload, sideViewMode: m, task: t, pageUrl: pageUrl || undefined, targetLanguage: target, model });
      setData(res);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [image, region, task, mode, pageUrl, target, model]);

  const capture = async () => {
    if (!permitted) { setError("Turn on screen capture permission first (below)."); return; }
    setError(null);
    try {
      const d = desktop();
      const shot = d ? await d.captureScreen() : await captureOnce();
      setImage(shot); setRegion(null); setData(null);
    } catch (e) {
      if ((e as Error).name === "NotAllowedError") setError("Screen sharing was cancelled.");
      else setError(errorMessage(e));
    }
  };

  const stopContinuous = useCallback(() => { session.current?.stop(); session.current = null; setContinuous(false); }, []);
  const startContinuous = async () => {
    if (!permitted || !settings.capture.continuousAnalysis) return;
    try {
      session.current = await startCaptureSession(stopContinuous);
      setContinuous(true);
    } catch (e) { setError(errorMessage(e)); }
  };
  useEffect(() => {
    if (!continuous) return;
    let cancelled = false;
    const tick = async () => {
      if (!session.current || cancelled) return;
      try { const shot = await session.current.grab(); setImage(shot); await analyze(shot); } catch { /* next tick */ }
    };
    tick();
    const id = setInterval(tick, settings.capture.continuousIntervalSec * 1000);
    return () => { cancelled = true; clearInterval(id); };
  }, [continuous]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stopContinuous, [stopContinuous]);

  // Paste a screenshot anywhere on the page.
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      try { setImage(await fileToDataUrl(file)); setRegion(null); setData(null); toast("Screenshot pasted", "success"); } catch (err) { setError(errorMessage(err)); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [toast]);

  const onFile = async (f?: File) => { if (!f) return; try { setImage(await fileToDataUrl(f)); setRegion(null); setData(null); } catch (e) { setError(errorMessage(e)); } };

  return (
    <div className="pb-10">
      <CaptureIndicator active={continuous} onStop={stopContinuous} />
      <PageHeader icon={<ScanSearch className="h-5 w-5" />} title="Lens & SideView" subtitle="Understand questions, diagrams, charts and foreign text on your screen."
        actions={<>
          <button className="btn-primary" onClick={capture} disabled={!isCaptureSupported() && !desktop()}><Camera className="h-4 w-4" /> Capture screen</button>
          <button className="btn-outline" onClick={() => fileInput.current?.click()}><ImageUp className="h-4 w-4" /> Upload</button>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </>} />

      <div className={`grid gap-5 ${data || loading || error ? "lg:grid-cols-[1fr_400px]" : ""}`}>
        <div className="space-y-4">
          {!permitted && (
            <div className="card p-4">
              <Switch label="Allow Sentrix to capture my screen" checked={permitted} onChange={(v) => updateSettings({ capture: { allowScreenCapture: v } })}
                description="You choose exactly what to share each time, and a red indicator shows while capture is active. Screenshots are analysed in memory and never saved." />
            </div>
          )}
          {image ? (
            <div className="card space-y-4 p-4 animate-rise">
              <RegionSelect src={image} selection={region} onSelect={setRegion} />
              <div className="flex flex-wrap items-center gap-3">
                <Segmented label="Task" value={task} onChange={setTask} options={[{ value: "analyze", label: "Answer & explain" }, { value: "teach", label: "Teach me" }, { value: "translate", label: "Translate" }]} />
                {task === "translate" && <LanguageSelect value={target} onChange={setTarget} label="Translate into" />}
              </div>
              <div>
                <label className="label" htmlFor="page-url">Page address (optional — helps recognise the platform)</label>
                <input id="page-url" className="input" placeholder="https://…" value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary" onClick={() => analyze()} disabled={loading}><ScanSearch className="h-4 w-4" /> {region ? "Analyse region" : "Analyse"}</button>
                <button className="btn-ghost" onClick={() => { setImage(null); setData(null); setRegion(null); }}>Discard screenshot</button>
              </div>
            </div>
          ) : (
            <div className="card">
              <EmptyState icon={<ScanSearch className="h-6 w-6" />} title="Show Sentrix what you're looking at"
                action={<div className="flex flex-wrap justify-center gap-2">
                  <button className="btn-primary" onClick={capture}><Camera className="h-4 w-4" /> Capture screen</button>
                  <button className="btn-outline" onClick={() => fileInput.current?.click()}><ImageUp className="h-4 w-4" /> Upload image</button>
                </div>}>
                Capture your screen, upload a screenshot, or paste one with <kbd className="kbd">Ctrl V</kbd> <ClipboardPaste className="inline h-3.5 w-3.5" />.
              </EmptyState>
            </div>
          )}

          {permitted && settings.capture.continuousAnalysis && (
            <div className="card flex flex-wrap items-center gap-3 p-4">
              <div className="flex-1 text-sm"><div className="font-medium">Continuous analysis</div><div className="text-xs text-muted">Re-analyses every {settings.capture.continuousIntervalSec}s while sharing. Uses more AI credits.</div></div>
              {continuous ? <button className="btn-outline" onClick={stopContinuous}><Pause className="h-4 w-4" /> Stop</button> : <button className="btn-outline" onClick={startContinuous}><Play className="h-4 w-4" /> Start</button>}
            </div>
          )}

          <Notice><strong>How Sentrix stays fair:</strong> it reads only what you capture, never clicks or submits answers, turns itself off in secure testing apps like Bluebook, and switches to teach-first on graded quizzes. <ShieldCheck className="inline h-3.5 w-3.5" /></Notice>
          <ErrorBanner message={!data && !loading ? error : null} onDismiss={() => setError(null)} />
        </div>

        {(data || loading || error) && (
          <div className={pinned ? "lg:sticky lg:top-4 lg:self-start" : ""}>
            <SideView data={data} loading={loading} error={error} mode={mode} pinned={pinned} onPin={() => setPinned(!pinned)}
              showOriginal={settings.translate.showOriginal}
              onModeChange={(m) => { setMode(m); if (data) analyze(image, task, m); }}
              onRescan={capture} onRefresh={() => analyze()} onTeach={() => { setTask("teach"); analyze(image, "teach", "detailed"); setMode("detailed"); }}
              onClose={() => { setData(null); setError(null); }} />
          </div>
        )}
      </div>
    </div>
  );
}

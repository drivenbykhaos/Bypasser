import { lazy, Suspense, useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { Lock } from "lucide-react";
import { AppProvider, useApp } from "./lib/state";
import { ensureSession, PasscodeRequiredError, setPasscode, errorMessage } from "./lib/api";
import { Layout, Logo } from "./components/Layout";
import { ErrorBanner, SentinelLoader } from "./components/ui";

const Home = lazy(() => import("./pages/Home"));
const Assistant = lazy(() => import("./pages/Assistant"));
const Lens = lazy(() => import("./pages/Lens"));
const Write = lazy(() => import("./pages/Write"));
const Writer = lazy(() => import("./pages/Writer"));
const Translate = lazy(() => import("./pages/Translate"));
const VideoPage = lazy(() => import("./pages/Video"));
const Study = lazy(() => import("./pages/Study"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Research = lazy(() => import("./pages/Research"));
const Workspace = lazy(() => import("./pages/Workspace"));
const Platforms = lazy(() => import("./pages/Platforms"));
const CommandCenter = lazy(() => import("./pages/CommandCenter"));
const Legal = lazy(() => import("./pages/Legal"));
const Overlay = lazy(() => import("./pages/Overlay"));

function Splash({ label = "Starting Sentrix" }: { label?: string }) {
  return <div className="flex h-full items-center justify-center"><SentinelLoader label={label} size={56} /></div>;
}

function Gate() {
  const [state, setState] = useState<"loading" | "passcode" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const tryStart = () => {
    setState("loading");
    ensureSession().then(() => setState("ready")).catch((e) => {
      if (e instanceof PasscodeRequiredError) { setState("passcode"); if (code) setError(e.message === "Passcode required" ? null : e.message); }
      else { setState("error"); setError(errorMessage(e)); }
    });
  };
  useEffect(tryStart, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === "loading") return <Splash />;
  if (state === "ready") return <AppProvider><Shell /></AppProvider>;
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="card animate-rise w-full max-w-sm space-y-4 bg-surface p-6">
        <Logo />
        {state === "passcode" ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setPasscode(code); tryStart(); }}>
            <p className="flex items-center gap-2 text-sm text-muted"><Lock className="h-4 w-4" /> This Sentrix server is protected by a passcode.</p>
            <label className="label" htmlFor="passcode">Passcode</label>
            <input id="passcode" type="password" autoComplete="current-password" className="input" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
            <ErrorBanner message={error} />
            <button className="btn-primary w-full" disabled={!code}>Unlock</button>
          </form>
        ) : (
          <>
            <ErrorBanner message={error} onRetry={tryStart} />
            <p className="text-xs text-muted">Start the API with <code className="kbd">npm run dev</code> from the project folder.</p>
          </>
        )}
      </div>
    </div>
  );
}

function Shell() {
  const { ready, loadError } = useApp();
  const { pathname } = useLocation();
  if (loadError && !ready) return <div className="flex h-full items-center justify-center p-6"><ErrorBanner message={loadError} onRetry={() => location.reload()} /></div>;
  if (!ready) return <Splash label="Loading your workspace" />;
  if (pathname === "/overlay") return <Suspense fallback={<Splash />}><Overlay /></Suspense>;
  return (
    <Layout>
      <Suspense fallback={<div className="py-20"><Splash label="Loading" /></div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/lens" element={<Lens />} />
          <Route path="/write" element={<Write />} />
          <Route path="/writer" element={<Writer />} />
          <Route path="/translate" element={<Translate />} />
          <Route path="/video" element={<VideoPage />} />
          <Route path="/study" element={<Study />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/research" element={<Research />} />
          <Route path="/workspace" element={<Workspace />} />
          <Route path="/platforms" element={<Platforms />} />
          <Route path="/settings" element={<CommandCenter />} />
          <Route path="/legal" element={<Legal />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

export function App() { return <Gate />; }

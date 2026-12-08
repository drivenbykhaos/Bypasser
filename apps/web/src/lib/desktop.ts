export type UpdateState = "disabled" | "idle" | "checking" | "available" | "not-available" | "downloading" | "downloaded" | "error";
export interface UpdateStatus { state: UpdateState; currentVersion: string; version?: string; progress?: number; message?: string; releaseNotes?: string; checkedAt?: string }

/** Bridge exposed by the Electron preload script. Absent in a normal browser. */
export interface DesktopBridge {
  platform: string;
  captureScreen(): Promise<string>;
  setAlwaysOnTop(on: boolean): Promise<void>;
  setOpacity(value: number): Promise<void>;
  setCompact(on: boolean): Promise<void>;
  toggleOverlay(): Promise<void>;
  minimize(): Promise<void>;
  hideOverlay(): Promise<void>;
  /** Opens the main window, optionally at an allow-listed page such as "/analytics". */
  openMain(route?: string): Promise<void>;
  onNavigate?(cb: (route: string) => void): () => void;
  /** Fired when this window is shown again (e.g. the overlay is toggled on). */
  onShown?(cb: () => void): () => void;
  updateShortcuts(map: Record<string, string>): Promise<{ failed: string[] }>;
  onCaptureRequested(cb: () => void): () => void;
  onCaptureState(cb: (active: boolean) => void): () => void;
  getUpdateStatus(): Promise<UpdateStatus>;
  checkForUpdates(): Promise<UpdateStatus>;
  downloadUpdate(): Promise<UpdateStatus>;
  installUpdate(): Promise<void>;
  setUpdatePrefs(prefs: { checkAutomatically: boolean; autoDownload: boolean }): Promise<void>;
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void;
}
declare global { interface Window { sentrixDesktop?: DesktopBridge } }
export const desktop = (): DesktopBridge | undefined => window.sentrixDesktop;
export const isDesktop = () => !!window.sentrixDesktop;

import { useEffect, useState } from "react";
/** Live auto-update status from the desktop app (undefined in a browser). */
export function useUpdateStatus(): UpdateStatus | undefined {
  const [status, setStatus] = useState<UpdateStatus>();
  useEffect(() => {
    const d = desktop();
    if (!d?.getUpdateStatus) return;
    let alive = true;
    d.getUpdateStatus().then((s) => alive && setStatus(s)).catch(() => undefined);
    const off = d.onUpdateStatus((s) => setStatus(s));
    return () => { alive = false; off(); };
  }, []);
  return status;
}

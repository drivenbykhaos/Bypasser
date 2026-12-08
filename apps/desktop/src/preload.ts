/**
 * Preload bridge (context-isolated). Exposes a small, typed API as window.sentrixDesktop.
 * No Node or Electron objects reach the page; every call goes through validated IPC.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

const on = (channel: string, cb: (...args: unknown[]) => void) => {
  const listener = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...args);
  ipcRenderer.on(channel, listener);
  return () => { ipcRenderer.removeListener(channel, listener); };
};

contextBridge.exposeInMainWorld("sentrixDesktop", {
  platform: process.platform,
  captureScreen: () => ipcRenderer.invoke("sx:capture") as Promise<string>,
  setAlwaysOnTop: (on: boolean) => ipcRenderer.invoke("sx:overlay:alwaysOnTop", !!on),
  setOpacity: (value: number) => ipcRenderer.invoke("sx:overlay:opacity", Number(value)),
  setCompact: (on: boolean) => ipcRenderer.invoke("sx:overlay:compact", !!on),
  toggleOverlay: () => ipcRenderer.invoke("sx:overlay:toggle"),
  minimize: () => ipcRenderer.invoke("sx:window:minimize"),
  hideOverlay: () => ipcRenderer.invoke("sx:overlay:hide"),
  openMain: (route?: string) => ipcRenderer.invoke("sx:main:open", typeof route === "string" ? route.slice(0, 64) : undefined),
  onShown: (cb: () => void) => on("sx:shown", () => cb()),
  onNavigate: (cb: (route: string) => void) => on("sx:navigate", (r) => cb(String(r))),
  updateShortcuts: (map: Record<string, string>) => ipcRenderer.invoke("sx:shortcuts", map),
  onCaptureRequested: (cb: () => void) => on("sx:capture-requested", () => cb()),
  onCaptureState: (cb: (active: boolean) => void) => on("sx:capture-state", (a) => cb(!!a)),
  getUpdateStatus: () => ipcRenderer.invoke("sx:update:status"),
  checkForUpdates: () => ipcRenderer.invoke("sx:update:check"),
  downloadUpdate: () => ipcRenderer.invoke("sx:update:download"),
  installUpdate: () => ipcRenderer.invoke("sx:update:install"),
  setUpdatePrefs: (prefs: { checkAutomatically: boolean; autoDownload: boolean }) => ipcRenderer.invoke("sx:update:prefs", { checkAutomatically: !!prefs?.checkAutomatically, autoDownload: !!prefs?.autoDownload }),
  onUpdateStatus: (cb: (status: unknown) => void) => on("sx:update-status", (s) => cb(s)),
});

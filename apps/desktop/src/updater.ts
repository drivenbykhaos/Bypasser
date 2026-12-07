/**
 * Auto-update (electron-updater). User-respecting by design:
 * - Checks on startup and every 6 hours only if "Check automatically" is on.
 * - Downloads in the background if "Download automatically" is on; otherwise asks first.
 * - Never restarts on its own. A downloaded update installs when you choose "Restart & update",
 *   or silently the next time Sentrix quits, and Sentrix is NOT relaunched after that quiet install
 *   (so sleep/shutdown cleanup still never reopens the app).
 * - Integrity: electron-updater verifies the SHA-512 from latest*.yml over HTTPS, and on Windows the
 *   installer's code-signing publisher when the app is signed.
 */
import { app, BrowserWindow, Notification } from "electron";
import fs from "node:fs";
import path from "node:path";
import { autoUpdater, type ProgressInfo, type UpdateInfo } from "electron-updater";

export type UpdateState = "disabled" | "idle" | "checking" | "available" | "not-available" | "downloading" | "downloaded" | "error";
export interface UpdateStatus { state: UpdateState; currentVersion: string; version?: string; progress?: number; message?: string; releaseNotes?: string; checkedAt?: string }

const SIX_HOURS = 6 * 60 * 60 * 1000;
let status: UpdateStatus = { state: "idle", currentVersion: app.getVersion() };
let prefs = { checkAutomatically: true, autoDownload: true };
let timer: NodeJS.Timeout | null = null;
let enabled = false;

function set(next: Partial<UpdateStatus>) {
  status = { ...status, ...next, currentVersion: app.getVersion() };
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send("sx:update-status", status);
}
const notes = (info: UpdateInfo) => (typeof info.releaseNotes === "string" ? info.releaseNotes.replace(/<[^>]+>/g, "").slice(0, 2000) : undefined);

/** Why updates can't run in this build, or null if they can. */
function disabledReason(): string | null {
  // Dev-only test hook: point an unpackaged build at a feed with SENTRIX_DEV_UPDATE_CONFIG=/path/dev-app-update.yml.
  const devConfig = process.env.SENTRIX_DEV_UPDATE_CONFIG;
  if (!app.isPackaged) {
    if (devConfig && fs.existsSync(devConfig)) { autoUpdater.forceDevUpdateConfig = true; autoUpdater.updateConfigPath = devConfig; return null; }
    return "Updates run in the installed app, not in development.";
  }
  if (!fs.existsSync(path.join(process.resourcesPath, "app-update.yml"))) return "This build has no update source configured. Install a newer version manually.";
  if (process.platform === "linux" && !process.env.APPIMAGE && !fs.existsSync(path.join(process.resourcesPath, "package-type")))
    return "This Linux install can't self-update. Use the AppImage or .deb.";
  return null;
}

function friendly(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/code signature|not signed|ShipIt/i.test(msg)) return "macOS only installs updates for signed builds. Download the new version manually.";
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::|getaddrinfo|network/i.test(msg)) return "Couldn’t reach the update server. Check your connection and try again.";
  if (/404|No published versions|Cannot find latest/i.test(msg)) return "No published update was found.";
  if (/sha512 checksum mismatch|signature/i.test(msg)) return "The downloaded update failed its integrity check and was discarded.";
  return "Update failed. Try again later.";
}

export function initUpdater() {
  const reason = disabledReason();
  if (reason) { set({ state: "disabled", message: reason }); return; }
  enabled = true;
  autoUpdater.logger = { info: (m: unknown) => console.log("[updater]", m), warn: (m: unknown) => console.warn("[updater]", m), error: (m: unknown) => console.error("[updater]", m), debug: () => undefined };
  autoUpdater.autoDownload = prefs.autoDownload;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.autoRunAppAfterInstall = false; // never relaunch after a quiet install-on-quit
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on("checking-for-update", () => set({ state: "checking", message: undefined }));
  autoUpdater.on("update-available", (info: UpdateInfo) => set({ state: autoUpdater.autoDownload ? "downloading" : "available", version: info.version, releaseNotes: notes(info), progress: 0, checkedAt: new Date().toISOString() }));
  autoUpdater.on("update-not-available", () => set({ state: "not-available", version: undefined, checkedAt: new Date().toISOString() }));
  autoUpdater.on("download-progress", (p: ProgressInfo) => set({ state: "downloading", progress: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
    set({ state: "downloaded", version: info.version, progress: 100 });
    if (Notification.isSupported()) new Notification({ title: `Sentrix ${info.version} is ready`, body: "Restart Sentrix when it suits you, or it will update the next time you quit." }).show();
  });
  autoUpdater.on("error", (err: Error) => set({ state: "error", message: friendly(err) }));

  scheduleChecks(15_000);
}

function scheduleChecks(firstDelay: number) {
  if (timer) clearTimeout(timer);
  if (!enabled || !prefs.checkAutomatically) return;
  const run = () => { check().catch(() => undefined); timer = setTimeout(run, SIX_HOURS); timer.unref(); };
  timer = setTimeout(run, firstDelay);
  timer.unref();
}

export async function check(): Promise<UpdateStatus> {
  if (!enabled) return status;
  if (["checking", "downloading", "downloaded"].includes(status.state)) return status;
  try { await autoUpdater.checkForUpdates(); } catch (e) { set({ state: "error", message: friendly(e) }); }
  return status;
}

export async function download(): Promise<UpdateStatus> {
  if (!enabled || status.state !== "available") return status;
  set({ state: "downloading", progress: 0 });
  try { await autoUpdater.downloadUpdate(); } catch (e) { set({ state: "error", message: friendly(e) }); }
  return status;
}

/** User-initiated: quit, install, and relaunch (the one case where Sentrix restarts, because you asked). */
export function install(beforeQuit: () => void) {
  if (status.state !== "downloaded") return;
  beforeQuit();
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
}

export function setPrefs(next: { checkAutomatically: boolean; autoDownload: boolean }) {
  const wasChecking = prefs.checkAutomatically;
  prefs = next;
  if (!enabled) return;
  autoUpdater.autoDownload = next.autoDownload;
  if (next.checkAutomatically !== wasChecking) scheduleChecks(next.checkAutomatically ? 15_000 : 0);
}

export const getStatus = () => status;

/**
 * Sentrix desktop (Electron main process).
 * - Starts the local Sentrix server in an Electron utilityProcess on a free loopback port.
 * - Main window + frameless always-on-top overlay that follows you across apps.
 * - Global shortcuts, tray, permission-gated screen capture with a visible indicator.
 * - Session cleanup and quit on sleep / lock / lid close / shutdown. Sentrix never relaunches itself on wake.
 * - Hidden and capture-blocked while a secure testing app (Bluebook, lockdown browsers, proctoring) is open.
 * - Auto-update via electron-updater (see updater.ts): never restarts without the user asking.
 */
import { app, BrowserWindow, utilityProcess, type UtilityProcess, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, powerMonitor, screen, session, shell, systemPreferences, Tray, type IpcMainInvokeEvent } from "electron";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import * as updater from "./updater";
import { sanitizeRoute, clampOpacity, DEFAULT_SHORTCUTS, findExcludedWindow, isAppUrl, isSafeExternalUrl, OVERLAY_SIZE, sanitizeShortcuts, type ShortcutMap } from "./logic";

let server: UtilityProcess | null = null;
let origin = "";
let mainWin: BrowserWindow | null = null;
let overlay: BrowserWindow | null = null;
let tray: Tray | null = null;
let shortcuts: ShortcutMap = { ...DEFAULT_SHORTCUTS };
let captureConsent = false;
let capturing = false;
let excludedActive: string | null = null;
let quitting = false;
let compact = false;

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => showMain());

// ---------- Local server ----------
const appRoot = app.getAppPath();
const resolveFirst = (...c: (string | undefined)[]) => c.filter(Boolean).map((p) => path.resolve(p!)).find((p) => fs.existsSync(p));

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => { const port = (s.address() as net.AddressInfo).port; s.close(() => resolve(port)); });
  });
}

async function startServer(): Promise<string> {
  const entry = resolveFirst(process.env.SENTRIX_SERVER_ENTRY, path.join(process.resourcesPath ?? "", "server/index.cjs"), path.join(appRoot, "build/server/index.cjs"));
  const webDist = resolveFirst(process.env.SENTRIX_WEB_DIST, path.join(process.resourcesPath ?? "", "web"), path.join(appRoot, "../web/dist"));
  if (!entry) throw new Error("Sentrix server bundle not found. Run `npm run build -w @sentrix/desktop` first.");
  if (!webDist) throw new Error("Sentrix web app not built. Run `npm run build -w @sentrix/web` first.");
  const port = await freePort();
  server = utilityProcess.fork(entry, [], {
    cwd: path.dirname(entry),
    serviceName: "Sentrix server",
    stdio: "pipe",
    env: {
      ...process.env,
      SENTRIX_NO_DOTENV: "1",
      NODE_NO_WARNINGS: "1",
      SENTRIX_HOST: "127.0.0.1",
      SENTRIX_PORT: String(port),
      SENTRIX_DATA_DIR: path.join(app.getPath("userData"), "data"),
      SENTRIX_WEB_DIST: webDist,
    },
  });
  server.stdout?.on("data", (d) => process.stdout.write(`[server] ${d}`));
  server.stderr?.on("data", (d) => process.stderr.write(`[server] ${d}`));
  server.on("exit", (code) => {
    server = null;
    if (!quitting) { dialog.showErrorBox("Sentrix", `The local Sentrix server stopped (code ${code}). Sentrix will close.`); app.quit(); }
  });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 75; i++) {
    try { if ((await fetch(`${url}/api/health`)).ok) return url; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("The local Sentrix server did not start in time.");
}

// ---------- Windows ----------
const webPrefs = { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: true } as const;

function harden(win: BrowserWindow) {
  win.webContents.setWindowOpenHandler(({ url }) => { if (isSafeExternalUrl(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!isAppUrl(url, origin)) { e.preventDefault(); if (isSafeExternalUrl(url)) shell.openExternal(url); } });
  win.webContents.on("will-attach-webview", (e) => e.preventDefault());
}

function createMain(route = "/") {
  mainWin = new BrowserWindow({ width: 1440, height: 920, minWidth: 900, minHeight: 600, show: false, backgroundColor: "#080808", title: "Sentrix", autoHideMenuBar: true, webPreferences: webPrefs });
  harden(mainWin);
  mainWin.loadURL(route === "/" ? `${origin}/` : `${origin}/#${route}`);
  mainWin.once("ready-to-show", () => mainWin?.show());
  mainWin.on("closed", () => { mainWin = null; });
}

function createOverlay() {
  const { workArea } = screen.getPrimaryDisplay();
  const size = OVERLAY_SIZE.normal;
  overlay = new BrowserWindow({
    ...size, x: workArea.x + workArea.width - size.width - 24, y: workArea.y + 80, minWidth: 300, minHeight: 200,
    frame: false, transparent: true, resizable: true, movable: true, alwaysOnTop: true, skipTaskbar: true, show: false,
    hasShadow: true, title: "Sentrix overlay", webPreferences: webPrefs,
  });
  overlay.setAlwaysOnTop(true, "floating");
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setOpacity(0.96);
  harden(overlay);
  overlay.loadURL(`${origin}/#/overlay`);
  overlay.on("closed", () => { overlay = null; });
  // Let the page re-read settings changed in the main window while the overlay was hidden.
  overlay.on("show", () => overlay?.webContents.send("sx:shown"));
}

function showMain(route?: string) {
  if (!mainWin) return createMain(route);
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show(); mainWin.focus();
  if (route) mainWin.webContents.send("sx:navigate", route);
}
function toggleOverlay() {
  if (excludedActive) return notifyExcluded();
  if (!overlay) createOverlay();
  if (overlay!.isVisible()) overlay!.hide(); else { overlay!.showInactive(); overlay!.focus(); }
}
function notifyExcluded() {
  dialog.showMessageBox({ type: "info", title: "Sentrix is paused", message: `Sentrix is turned off while ${excludedActive} is open.`, detail: "Sentrix doesn’t run alongside secure testing apps." });
}

// ---------- Secure-testing exclusion (best effort, window-title based) ----------
async function windowTitles(): Promise<string[]> {
  try { return (await desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width: 0, height: 0 } })).map((s) => s.name); } catch { return []; }
}
async function checkExcluded() {
  // On macOS listing windows needs Screen Recording permission; only check once it's granted.
  if (process.platform === "darwin" && systemPreferences.getMediaAccessStatus("screen") !== "granted") return;
  const hit = findExcludedWindow(await windowTitles());
  const was = excludedActive;
  excludedActive = hit?.platform ?? null;
  if (excludedActive && !was) { overlay?.hide(); updateTray(); }
  if (!excludedActive && was) updateTray();
}

// ---------- Capture ----------
async function capture(): Promise<string> {
  await checkExcluded();
  if (excludedActive) throw new Error(`Capture is disabled while ${excludedActive} is open.`);
  if (process.platform === "darwin" && systemPreferences.getMediaAccessStatus("screen") === "denied")
    throw new Error("Screen Recording permission is off. Enable Sentrix in System Settings → Privacy & Security → Screen Recording.");
  if (!captureConsent) {
    const r = await dialog.showMessageBox({ type: "question", buttons: ["Allow for this session", "Cancel"], defaultId: 0, cancelId: 1, title: "Screen capture",
      message: "Allow Sentrix to capture your screen when you ask?", detail: "Sentrix only captures when you press Capture or the shortcut. A red indicator shows while it captures. Images are analysed and not saved." });
    if (r.response !== 0) throw new Error("Screen capture was cancelled.");
    captureConsent = true;
  }
  const wasVisible = overlay?.isVisible() ?? false;
  setCapturing(true);
  try {
    overlay?.hide(); // keep Sentrix itself out of the screenshot
    await new Promise((r) => setTimeout(r, 180));
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) } });
    const src = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
    if (!src || src.thumbnail.isEmpty()) throw new Error("Couldn’t capture the screen. Check screen-recording permission.");
    let img = src.thumbnail;
    const max = 1800, { width, height } = img.getSize();
    if (Math.max(width, height) > max) img = img.resize(width >= height ? { width: max, quality: "good" } : { height: max, quality: "good" });
    return img.toDataURL();
  } finally {
    if (wasVisible) overlay?.showInactive();
    setCapturing(false);
  }
}
function setCapturing(on: boolean) {
  capturing = on;
  for (const w of [mainWin, overlay]) w?.webContents.send("sx:capture-state", on);
  updateTray();
}

// ---------- Shortcuts ----------
function registerShortcuts(map: ShortcutMap): string[] {
  globalShortcut.unregisterAll();
  const failed: string[] = [];
  const bind = (acc: string, fn: () => void) => { if (acc && !globalShortcut.register(acc, fn)) failed.push(acc); };
  bind(map.toggleOverlay, toggleOverlay);
  bind(map.capture, () => {
    if (excludedActive) return notifyExcluded();
    if (!overlay) createOverlay();
    overlay!.showInactive();
    overlay!.webContents.send("sx:capture-requested");
  });
  // A global shortcut can't read another app's selection, so this translates what you last copied.
  bind(map.translateSelection, () => {
    const text = clipboard.readText().trim().slice(0, 1500);
    showMain();
    mainWin?.loadURL(`${origin}/#/translate${text ? `?text=${encodeURIComponent(text)}` : ""}`);
  });
  // Quick hide only minimizes; it never hides Sentrix from anyone.
  bind(map.quickHide, () => { overlay?.hide(); mainWin?.minimize(); });
  shortcuts = map;
  return failed;
}

// ---------- Tray (also the capture indicator) ----------
const icon = (name: string) => nativeImage.createFromPath(path.join(appRoot, "assets", name));
function updateTray() {
  if (!tray) return;
  tray.setImage(icon(capturing ? "tray-capturing.png" : "tray.png"));
  tray.setToolTip(capturing ? "Sentrix — capturing screen" : excludedActive ? `Sentrix — paused (${excludedActive} open)` : "Sentrix");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: capturing ? "● Capturing screen…" : excludedActive ? `Paused: ${excludedActive} is open` : "Sentrix is ready", enabled: false },
    { type: "separator" },
    { label: "Open Sentrix", click: () => showMain() },
    { label: "Show / hide overlay", accelerator: shortcuts.toggleOverlay || undefined, click: toggleOverlay, enabled: !excludedActive },
    { label: "Quit", click: () => app.quit() },
  ]));
}

// ---------- Cleanup on sleep / shutdown ----------
/** Asks the web app to run /api/session/cleanup per the user's settings. Returns whether Sentrix should quit. */
async function runCleanup(reason: "sleep" | "shutdown"): Promise<boolean> {
  const win = mainWin ?? overlay;
  if (!win || win.webContents.isDestroyed()) return true;
  const js = `window.__sentrixCleanup ? window.__sentrixCleanup(${JSON.stringify(reason)}) : Promise.resolve({ quit: true })`;
  try {
    const result = await Promise.race([win.webContents.executeJavaScript(js, true) as Promise<{ quit?: boolean }>, new Promise<{ quit: boolean }>((r) => setTimeout(() => r({ quit: true }), 2500))]);
    return result?.quit !== false;
  } catch { return true; }
}
async function onSleep() {
  overlay?.hide();
  if (await runCleanup("sleep")) { quitting = true; app.quit(); }
}

// ---------- IPC (validated; only from our own windows) ----------
function trusted(e: IpcMainInvokeEvent) {
  const url = e.senderFrame?.url ?? "";
  if (!isAppUrl(url, origin)) throw new Error("Untrusted sender");
}
function handle(channel: string, fn: (e: IpcMainInvokeEvent, ...args: any[]) => unknown) {
  ipcMain.handle(channel, (e, ...args) => { trusted(e); return fn(e, ...args); });
}
function registerIpc() {
  handle("sx:capture", () => capture());
  handle("sx:overlay:alwaysOnTop", (_e, on: unknown) => overlay?.setAlwaysOnTop(!!on, "floating"));
  handle("sx:overlay:opacity", (_e, v: unknown) => overlay?.setOpacity(clampOpacity(v)));
  handle("sx:overlay:compact", (_e, on: unknown) => {
    compact = !!on;
    if (!overlay) return;
    const [x, y] = overlay.getPosition();
    overlay.setBounds({ x, y, ...(compact ? OVERLAY_SIZE.compact : OVERLAY_SIZE.normal) }, true);
  });
  handle("sx:overlay:toggle", () => toggleOverlay());
  handle("sx:overlay:hide", () => overlay?.hide());
  handle("sx:window:minimize", (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
  handle("sx:main:open", (_e, route: unknown) => showMain(sanitizeRoute(route) ?? undefined));
  handle("sx:shortcuts", (_e, map: unknown) => ({ failed: registerShortcuts(sanitizeShortcuts(map)) }));
  handle("sx:update:status", () => updater.getStatus());
  handle("sx:update:check", () => updater.check());
  handle("sx:update:download", () => updater.download());
  // The user chose "Restart & update": run the normal shutdown cleanup path, then install and relaunch.
  handle("sx:update:install", async () => {
    if (updater.getStatus().state !== "downloaded") return;
    await runCleanup("shutdown");
    updater.install(() => { quitting = true; });
  });
  handle("sx:update:prefs", (_e, p: unknown) => {
    const o = (p ?? {}) as Record<string, unknown>;
    updater.setPrefs({ checkAutomatically: o.checkAutomatically !== false, autoDownload: o.autoDownload !== false });
  });
}

// ---------- Lifecycle ----------
app.whenReady().then(async () => {
  // Deny every web permission request (camera, mic, geolocation, notifications from remote content…);
  // screen capture goes through the consented IPC path above instead.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === "clipboard-sanitized-write" || (permission === "notifications" && isAppUrl(wc.getURL(), origin))));
  try { origin = await startServer(); } catch (err) { dialog.showErrorBox("Sentrix couldn’t start", (err as Error).message); app.quit(); return; }
  registerIpc();
  createMain();
  createOverlay();
  tray = new Tray(icon("tray.png"));
  tray.on("click", toggleOverlay);
  updateTray();
  const failed = registerShortcuts(shortcuts);
  if (failed.length) console.warn("[sentrix] shortcuts in use by another app:", failed.join(", "));
  setInterval(checkExcluded, 5000).unref();
  updater.initUpdater();

  powerMonitor.on("suspend", onSleep);      // sleep and (on most laptops) lid close
  powerMonitor.on("lock-screen", onSleep);
  // Shutdown/restart: quitting routes through before-quit, which runs the shutdown cleanup first.
  powerMonitor.on("shutdown", () => app.quit());
  // Deliberately no "resume" handler: Sentrix never reopens itself after wake.
});

app.on("before-quit", (e) => {
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  runCleanup("shutdown").finally(() => app.quit());
});
app.on("will-quit", () => { globalShortcut.unregisterAll(); server?.kill(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (origin) showMain(); });

/** Pure helpers for the desktop main process (no Electron imports, so they can be unit-tested). */
import { detectPlatformFromText } from "@sentrix/shared";

export const DEFAULT_SHORTCUTS = {
  toggleOverlay: "CommandOrControl+Shift+Space",
  capture: "CommandOrControl+Shift+S",
  translateSelection: "CommandOrControl+Shift+T",
  quickHide: "CommandOrControl+Shift+H",
} as const;
export type ShortcutMap = Record<keyof typeof DEFAULT_SHORTCUTS, string>;

const MODIFIERS = new Set(["CommandOrControl", "CmdOrCtrl", "Command", "Cmd", "Control", "Ctrl", "Alt", "Option", "AltGr", "Shift", "Super", "Meta"]);
/** Accept only Electron accelerators with at least one modifier and exactly one key, e.g. "CommandOrControl+Shift+S". */
export function isValidAccelerator(acc: string): boolean {
  if (typeof acc !== "string" || acc.length > 60) return false;
  const parts = acc.split("+").map((p) => p.trim());
  if (parts.length < 2 || parts.some((p) => !p)) return false;
  const key = parts[parts.length - 1];
  const mods = parts.slice(0, -1);
  return mods.every((m) => MODIFIERS.has(m)) && !MODIFIERS.has(key) && /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Tab|Enter|Up|Down|Left|Right|Home|End|PageUp|PageDown|Esc|Escape|Backspace|Delete|Insert|Plus|Minus|[`\-=[\];',./\\])$/i.test(key);
}

export function sanitizeShortcuts(input: unknown): ShortcutMap {
  const out = { ...DEFAULT_SHORTCUTS } as ShortcutMap;
  if (input && typeof input === "object") {
    for (const k of Object.keys(DEFAULT_SHORTCUTS) as (keyof ShortcutMap)[]) {
      const v = (input as Record<string, unknown>)[k];
      if (typeof v === "string" && (v === "" || isValidAccelerator(v))) out[k] = v;
    }
  }
  return out;
}

/**
 * Secure testing apps where Sentrix must not show or capture (Bluebook, lockdown browsers, proctoring).
 * Matching uses visible window titles; it is best-effort and is backed by the server refusing excluded screenshots.
 */
export function findExcludedWindow(titles: string[]): { title: string; platform: string } | null {
  for (const title of titles) {
    const p = detectPlatformFromText(title);
    if (p?.policy === "excluded") return { title, platform: p.name };
  }
  return null;
}

/** Only open well-formed https links (and mailto) in the system browser. */
export function isSafeExternalUrl(url: string): boolean {
  try { const u = new URL(url); return u.protocol === "https:" || u.protocol === "mailto:"; } catch { return false; }
}

/** Navigation inside app windows is limited to the local Sentrix server origin. */
export function isAppUrl(url: string, origin: string): boolean {
  try { return new URL(url).origin === origin; } catch { return false; }
}

export const OVERLAY_SIZE = { normal: { width: 420, height: 640 }, compact: { width: 360, height: 260 } } as const;
export const clampOpacity = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0.4, v)) : 0.96);

/** Pages another window (the overlay) may open in the main window. Anything else is ignored. */
export const OPENABLE_ROUTES = ["/", "/analytics", "/study", "/assistant", "/lens", "/settings"] as const;
export function sanitizeRoute(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 64) return null;
  const [path, query = ""] = input.split("?");
  if (!(OPENABLE_ROUTES as readonly string[]).includes(path)) return null;
  if (!query) return path;
  return path === "/settings" && /^tab=[a-z]{1,20}$/.test(query) ? `${path}?${query}` : path;
}

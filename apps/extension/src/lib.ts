/** Pure helpers shared by the extension's scripts (no chrome.* calls, unit-tested). */
import { detectPlatformFromUrl, languageName, PLATFORMS } from "@sentrix/shared";

export interface ExtConfig { serverUrl: string; token: string; disabledSites: string[]; writeEnabled: boolean; translateEnabled: boolean; targetLanguage: string }
export const DEFAULT_CONFIG: ExtConfig = { serverUrl: "http://127.0.0.1:8787", token: "", disabledSites: [], writeEnabled: true, translateEnabled: true, targetLanguage: "" }; // "" = use the language set in Sentrix

/** Host patterns of secure testing platforms (Bluebook, lockdown browsers, proctoring). Sentrix never runs there. */
export const EXCLUDED_HOSTS = PLATFORMS.filter((p) => p.policy === "excluded").flatMap((p) => p.hostPatterns);

/** Chrome match patterns for the manifest's exclude_matches (host and all subdomains). */
export const excludeMatchPatterns = () => EXCLUDED_HOSTS.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]);

export function isExcludedUrl(url: string): boolean {
  return detectPlatformFromUrl(url).policy === "excluded";
}

export function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
}

/** A site is disabled if its host, or a parent domain, is in the list. */
export function isSiteDisabled(host: string, disabled: string[]): boolean {
  return disabled.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Server URL must be loopback http(s) or any https origin. Returns the normalized origin or null. */
export function normalizeServerUrl(input: string): string | null {
  try {
    const u = new URL(input.trim());
    const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
    if (u.protocol === "https:" || (u.protocol === "http:" && loopback)) return u.origin;
    return null;
  } catch { return null; }
}

/** Only these API routes may be called by the content script through the background worker. */
const ALLOWED: Record<string, "GET" | "POST"> = {
  "/api/health": "GET", "/api/settings": "GET", "/api/write/local": "POST", "/api/write/check": "POST",
  "/api/write/rewrite": "POST", "/api/translate": "POST", "/api/saved": "POST",
};
export const isAllowedRoute = (method: string, path: string) => ALLOWED[path] === method;

export const isPairingToken = (t: string) => /^stx_[A-Za-z0-9_-]{20,200}$/.test(t);

/** Fields Sentrix must never read: passwords, payment, one-time codes, etc. */
export function isSensitiveField(el: { type?: string; autocomplete?: string; name?: string; id?: string }): boolean {
  const type = (el.type ?? "").toLowerCase();
  if (["password", "email", "tel", "number", "hidden", "file", "date", "search"].includes(type)) return true;
  const hints = `${el.autocomplete ?? ""} ${el.name ?? ""} ${el.id ?? ""}`.toLowerCase();
  return /cc-|card|cvv|cvc|one-time-code|otp|password|passwd|ssn|iban/.test(hints);
}

/** Replace text[start,end) only if it still equals `original` (the user may have kept typing). */
export function applyAt(text: string, s: { start: number; end: number; original: string; replacement: string }): string | null {
  if (text.slice(s.start, s.end) === s.original) return text.slice(0, s.start) + s.replacement + text.slice(s.end);
  const i = text.indexOf(s.original);
  return i === -1 ? null : text.slice(0, i) + s.replacement + text.slice(i + s.original.length);
}

/** Base language of a BCP-47 tag ("pt-BR" -> "pt"); Chinese keeps its script ("zh-Hant"). */
export function baseLang(tag: string): string {
  const t = tag.trim().toLowerCase();
  if (!t) return "";
  if (t.startsWith("zh")) return /hant|tw|hk|mo/.test(t) ? "zh-hant" : "zh-hans";
  return t.split(/[-_]/)[0];
}
/** Offer a page translation only when the page declares a language that differs from the target. */
export function shouldOfferTranslation(pageLang: string, target: string): boolean {
  const a = baseLang(pageLang), b = baseLang(target);
  return !!a && !!b && a !== b;
}
export const langLabel = (tag: string) => { const b = baseLang(tag); return languageName(b === "zh-hans" ? "zh-Hans" : b === "zh-hant" ? "zh-Hant" : b); };

/** Selection-toolbar rewrite actions (a subset of the server's REWRITE_ACTIONS). */
export const TOOLBAR_REWRITES = [
  { action: "rewrite", label: "Rewrite" }, { action: "shorten", label: "Shorten" }, { action: "expand", label: "Expand" },
  { action: "simplify", label: "Simplify" }, { action: "fix-grammar", label: "Fix grammar" }, { action: "change-tone", label: "Change tone" },
] as const;
export const TOOLBAR_TONES = ["professional", "casual", "friendly", "academic", "formal", "persuasive", "confident", "neutral"] as const;

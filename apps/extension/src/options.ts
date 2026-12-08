import { LANGUAGES, PLATFORMS } from "@sentrix/shared";
import { DEFAULT_CONFIG, isPairingToken, normalizeServerUrl, type ExtConfig } from "./lib";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let cfg: ExtConfig;
const save = (patch: Partial<ExtConfig>) => { cfg = { ...cfg, ...patch }; return chrome.storage.local.set({ config: cfg }); };
const setStatus = (text: string, cls = "muted") => { const s = $("status"); s.textContent = text; s.className = cls; };

function renderSites() {
  $("sites").replaceChildren(...cfg.disabledSites.map((h) => {
    const chip = document.createElement("span"); chip.className = "chip"; chip.textContent = h;
    const x = document.createElement("button"); x.textContent = "×"; x.setAttribute("aria-label", `Turn Sentrix back on for ${h}`);
    x.onclick = async () => { await save({ disabledSites: cfg.disabledSites.filter((s) => s !== h) }); renderSites(); };
    chip.append(x); return chip;
  }));
}

async function init() {
  cfg = { ...DEFAULT_CONFIG, ...((await chrome.storage.local.get("config")).config ?? {}) };
  $<HTMLInputElement>("server").value = cfg.serverUrl;
  $<HTMLInputElement>("token").value = cfg.token;
  $<HTMLInputElement>("write").checked = cfg.writeEnabled;
  $<HTMLInputElement>("translate").checked = cfg.translateEnabled;
  const lang = $<HTMLSelectElement>("lang");
  lang.append(new Option("Same as Sentrix setting", ""), ...LANGUAGES.map((l) => new Option(l.name, l.code)));
  lang.value = cfg.targetLanguage;
  $("excluded").textContent = PLATFORMS.filter((p) => p.policy === "excluded").map((p) => p.name).join(", ");
  renderSites();
  setStatus(cfg.token ? "Paired" : "Not paired");

  $("write").onchange = () => save({ writeEnabled: $<HTMLInputElement>("write").checked });
  $("translate").onchange = () => save({ translateEnabled: $<HTMLInputElement>("translate").checked });
  lang.onchange = () => save({ targetLanguage: lang.value });
  $("add").onclick = async () => {
    const raw = $<HTMLInputElement>("site").value.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(raw)) return;
    if (!cfg.disabledSites.includes(raw)) await save({ disabledSites: [...cfg.disabledSites, raw] });
    $<HTMLInputElement>("site").value = ""; renderSites();
  };
  $("unpair").onclick = async () => { await save({ token: "" }); $<HTMLInputElement>("token").value = ""; setStatus("Unpaired. Revoke the token in Sentrix too."); };
  $("save").onclick = async () => {
    const server = normalizeServerUrl($<HTMLInputElement>("server").value || DEFAULT_CONFIG.serverUrl);
    const token = $<HTMLInputElement>("token").value.trim();
    if (!server) return setStatus("Use http://127.0.0.1 / localhost, or an https:// address.", "err");
    if (!isPairingToken(token)) return setStatus("That doesn’t look like a Sentrix pairing token (stx_…).", "err");
    // Remote (https) servers need explicit host permission; loopback is granted in the manifest.
    if (server.startsWith("https://") && !(await chrome.permissions.request({ origins: [`${server}/*`] }))) return setStatus("Permission to reach that server was declined.", "err");
    await save({ serverUrl: server, token });
    setStatus("Testing…");
    const r = await chrome.runtime.sendMessage({ type: "api", method: "GET", path: "/api/settings" });
    setStatus(r.ok ? "Connected to Sentrix ✓" : r.error, r.ok ? "ok" : "err");
  };
}
init();

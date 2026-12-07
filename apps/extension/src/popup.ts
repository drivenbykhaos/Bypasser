import { DEFAULT_CONFIG, hostOf, type ExtConfig } from "./lib";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ?? "";
  const host = hostOf(url);
  const cfg: ExtConfig = { ...DEFAULT_CONFIG, ...((await chrome.storage.local.get("config")).config ?? {}) };
  const status = await chrome.runtime.sendMessage({ type: "site-status", url }) as { excluded: boolean; disabled: boolean; paired: boolean };
  $("site").textContent = host || "This page";
  const state = $("state"), toggle = $<HTMLInputElement>("toggle");
  if (!host || !/^https?:/.test(url)) { state.textContent = "Sentrix can’t run on this page."; $("toggleRow").hidden = true; }
  else if (status.excluded) { state.textContent = "Off: secure testing site. Sentrix never runs here."; state.className = "warn"; $("toggleRow").hidden = true; }
  else {
    toggle.checked = !status.disabled;
    if (status.paired && !status.disabled) {
      const tp = $<HTMLButtonElement>("tpage"); tp.hidden = false;
      tp.onclick = async () => { if (tab?.id) await chrome.tabs.sendMessage(tab.id, { type: "context-action", action: "translate-page", text: "" }).catch(() => undefined); window.close(); };
    }
    state.textContent = !status.paired ? "Not paired yet — open Settings." : status.disabled ? "Turned off on this site." : "Active on this site.";
    state.className = !status.paired ? "warn" : status.disabled ? "muted" : "ok";
    toggle.onchange = async () => {
      const sites = toggle.checked ? cfg.disabledSites.filter((s) => s !== host) : [...new Set([...cfg.disabledSites, host])];
      await chrome.storage.local.set({ config: { ...cfg, disabledSites: sites } });
      state.textContent = toggle.checked ? "Enabled — reload the page to apply." : "Turned off — reload the page to apply.";
      state.className = "muted";
    };
  }
  $("open").onclick = () => chrome.tabs.create({ url: cfg.serverUrl });
  $("options").onclick = () => chrome.runtime.openOptionsPage();
})();

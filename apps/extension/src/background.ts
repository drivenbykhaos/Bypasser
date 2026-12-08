/**
 * Background service worker. Holds the pairing token and is the only part that talks to the Sentrix
 * server, so the token never enters web pages. Content scripts send {type:"api"} messages; only an
 * allow-listed set of routes is forwarded.
 */
import { DEFAULT_CONFIG, hostOf, isAllowedRoute, isExcludedUrl, isSiteDisabled, type ExtConfig } from "./lib";

export async function getConfig(): Promise<ExtConfig> {
  const stored = await chrome.storage.local.get("config");
  return { ...DEFAULT_CONFIG, ...(stored.config ?? {}) };
}

async function callApi(method: "GET" | "POST", path: string, body?: unknown) {
  const cfg = await getConfig();
  if (!cfg.token) return { ok: false, status: 0, error: "Sentrix isn’t paired yet. Open the extension options to pair it." };
  try {
    const res = await fetch(cfg.serverUrl + path, {
      method,
      headers: { authorization: `Bearer ${cfg.token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, status: res.status, error: data?.error?.message ?? (res.status === 401 ? "The pairing token was rejected. Create a new one in Sentrix → Command Center → Browser extension." : `Sentrix returned ${res.status}.`) };
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, error: "Can’t reach Sentrix. Make sure the Sentrix app or server is running." };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false; // only our own scripts
  (async () => {
    if (msg?.type === "api") {
      if (!isAllowedRoute(msg.method, msg.path)) return { ok: false, status: 0, error: "Not allowed." };
      if (sender.tab?.url && isExcludedUrl(sender.tab.url)) return { ok: false, status: 0, error: "Sentrix is disabled on secure testing sites." };
      return callApi(msg.method, msg.path, msg.body);
    }
    if (msg?.type === "config") return getConfig();
    if (msg?.type === "site-status") {
      const url = String(msg.url ?? sender.tab?.url ?? "");
      const cfg = await getConfig();
      return { excluded: isExcludedUrl(url), disabled: isSiteDisabled(hostOf(url), cfg.disabledSites), paired: !!cfg.token };
    }
    return { ok: false, error: "Unknown message." };
  })().then(sendResponse);
  return true; // async response
});

// Right-click actions on selected text.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "sx-translate", title: "Translate with Sentrix", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "sx-check", title: "Check writing with Sentrix", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "sx-improve", title: "Improve clarity with Sentrix", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "sx-translate-page", title: "Translate this page with Sentrix", contexts: ["page"] });
  });
  chrome.runtime.openOptionsPage();
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id || !tab.url || isExcludedUrl(tab.url)) return;
  chrome.tabs.sendMessage(tab.id, { type: "context-action", action: String(info.menuItemId).replace("sx-", ""), text: info.selectionText ?? "" }).catch(() => undefined);
});

// Keyboard shortcuts (chrome://extensions/shortcuts lets the user change them).
chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || isExcludedUrl(tab.url)) return;
  const action = ({ "translate-selection": "translate", "check-selection": "check", "translate-page": "translate-page" } as Record<string, string>)[command];
  if (action) chrome.tabs.sendMessage(tab.id, { type: "context-action", action, text: "" }).catch(() => undefined);
});

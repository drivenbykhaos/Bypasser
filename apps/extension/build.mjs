// Builds the MV3 extension into dist/. The manifest is generated so exclude_matches always
// matches the secure-testing platforms defined in @sentrix/shared.
import { build } from "esbuild";
import fs from "node:fs";

const out = new URL("./dist/", import.meta.url).pathname;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
await build({ entryPoints: { background: "src/background.ts", content: "src/content.ts", options: "src/options.ts", popup: "src/popup.ts" }, outdir: out, bundle: true, format: "iife", target: "chrome120", minify: true, logLevel: "info",
  // Test builds (SX_TEST_BUILD=1) use an open shadow root so automated tests can inspect the UI.
  define: { __SX_SHADOW_MODE__: JSON.stringify(process.env.SX_TEST_BUILD === "1" ? "open" : "closed") } });
for (const f of fs.readdirSync("static")) fs.copyFileSync(`static/${f}`, out + f);
fs.copyFileSync("../desktop/assets/icon.png", out + "icon.png");

// Evaluate the shared TypeScript helpers at build time to get the excluded host patterns.
const lib = await build({ entryPoints: ["src/lib.ts"], bundle: true, format: "esm", platform: "node", write: false });
const { excludeMatchPatterns } = await import("data:text/javascript;base64," + Buffer.from(lib.outputFiles[0].text).toString("base64"));
const exclude = excludeMatchPatterns();
const manifest = {
  manifest_version: 3,
  name: "Sentrix",
  version: "0.1.0",
  description: "Sentrix Write and Translate on any site. Off on secure testing platforms.",
  icons: { "128": "icon.png" },
  action: { default_popup: "popup.html", default_title: "Sentrix" },
  options_page: "options.html",
  background: { service_worker: "background.js" },
  permissions: ["storage", "contextMenus", "activeTab"],
  host_permissions: ["http://127.0.0.1/*", "http://localhost/*"],
  optional_host_permissions: ["https://*/*"],
  content_scripts: [{ matches: ["http://*/*", "https://*/*"], exclude_matches: exclude, js: ["content.js"], run_at: "document_idle", all_frames: false }],
  commands: {
    "translate-selection": { suggested_key: { default: "Alt+Shift+T" }, description: "Translate selected text" },
    "check-selection": { suggested_key: { default: "Alt+Shift+W" }, description: "Check writing in the selection" },
    "translate-page": { suggested_key: { default: "Alt+Shift+P" }, description: "Translate this page" },
  },
  content_security_policy: { extension_pages: "script-src 'self'; object-src 'none'; base-uri 'none'" },
};
fs.writeFileSync(out + "manifest.json", JSON.stringify(manifest, null, 2));
console.log(`manifest written; ${exclude.length} excluded host patterns`);

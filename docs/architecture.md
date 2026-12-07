# Sentrix architecture

```
┌──────────── Desktop (Electron) ────────────┐      ┌──── Chrome extension (MV3) ────┐
│ main.ts: windows, tray, shortcuts, capture,│      │ content.ts: selection toolbar, │
│ powerMonitor cleanup, exclusion watcher    │      │ field checker (shadow DOM)     │
│ preload.ts → window.sentrixDesktop (IPC)   │      │ background.ts: token + fetch   │
│ runs server in a utilityProcess            │      └──────────────┬─────────────────┘
└──────────────┬─────────────────────────────┘                     │ Bearer stx_… (allow-listed routes)
               │ loads http://127.0.0.1:<port>                      │
┌──────────────▼────────────────────────────────────────────────────▼──────────────┐
│ Server (apps/server): Express + helmet + rate limits + zod                        │
│  routes/ system · settings · chat · vision · write · translate · video · study ·  │
│          research                                                                  │
│  ai/ AIService → AnthropicProvider (stream, web search, fallbacks) / OpenAI-compat │
│  db/ node:sqlite (WAL, migrations) · lib/ vault (AES-256-GCM), sessions, keys      │
│  serves apps/web/dist                                                              │
└────────────────────────────────────────────────────────────────────────────────────┘
               ▲ cookie session + x-sentrix-csrf
┌──────────────┴──────────────┐
│ Web app (apps/web): React,  │  shared types, schemas, platform policy, offline
│ Tailwind tokens, HashRouter │◄─ writing rules, transcript parser: packages/shared
└─────────────────────────────┘
```

## Request flow

1. The web app calls `GET /api/session`; on loopback (or with the passcode) `POST /api/session` creates a session.
   The response carries a CSRF token, sent as `x-sentrix-csrf` on every write.
2. AI routes resolve a model by capability (`general`, `reasoning`, `vision`, `summarize`, `translate`, `write`,
   `research`) using auto-routing or the user's overrides, then stream SSE (`meta`, `status`, `delta`, `done`, `error`).
3. Structured features (SideView, write checks, translation, video analysis, quizzes) use `completeJSON`: prompt →
   extract JSON → zod-validate → one repair retry. Server-side checks drop invented offsets, timestamps and quiz items.
4. Usage (tokens per model/feature) is recorded for the Usage panel; content is not logged.

## Platform policy

`packages/shared/src/platforms.ts` defines each platform's policy:

- `learning`: full answers.
- `assessment-sensitive`: SideView teaches first and hides the answer behind *Reveal answer*. Nothing is ever submitted.
- `excluded`: Bluebook, lockdown browsers, Safe Exam Browser, proctoring. Enforced in four places: the extension
  manifest `exclude_matches` (generated from this list at build time), content and background runtime checks, server
  `403` on excluded URLs or screenshot text, and the desktop overlay hiding/refusing capture while such a window is open.

## Desktop lifecycle

- Single instance; server on a free loopback port; data in `userData/data`.
- `suspend` / `lock-screen` → the main window's `window.__sentrixCleanup("sleep")` runs `/api/session/cleanup` per the
  user's settings, then the app quits. Shutdown/quit runs the `"shutdown"` variant first. There is no `resume` handler,
  so Sentrix never relaunches on wake, and it registers no login item.
- Capture: per-session consent dialog → overlay hidden → `desktopCapturer` on the display under the cursor →
  downscaled to 1800px → returned to the renderer as a data URL. The tray icon turns into a red capture indicator meanwhile.

## Testing

- `packages/shared`: rules, transcripts, platform detection.
- `apps/server`: API tests with an injected fake AI provider (auth, CSRF, validation, rate limits, exclusions).
- `apps/web`: palette contrast.
- `apps/desktop`: accelerator validation, exclusion matching, navigation guards.
- `apps/extension`: exclusion patterns, route allow-list, sensitive-field detection, safe text replacement.

Manual/automated end-to-end checks used during development: Playwright against the web app, Playwright's Electron
driver against the desktop app (both windows load, bridge present, no Node in pages, IPC works), and Chromium with the
unpacked extension (pairing, field check + apply, selection toolbar, no injection on Bluebook).

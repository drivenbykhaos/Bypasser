# Sentrix — My Workspace. My Intelligence.

Sentrix is a study and productivity companion that runs on your own computer: an AI assistant, screen
"Lens" with SideView explanations, writing and translation tools that follow you to other sites, video
catch-up, a study center, research with sources, and a floating desktop overlay.

| Part | Path | What it is |
| --- | --- | --- |
| Server | `apps/server` | Express API, SQLite storage, encrypted key vault, AI routing (Anthropic + OpenAI-compatible) |
| Web app | `apps/web` | React UI (also loaded by the desktop app) |
| Desktop | `apps/desktop` | Electron: main window, always-on-top overlay, global shortcuts, screen capture, sleep/shutdown cleanup |
| Extension | `apps/extension` | Chrome MV3: Write + Translate on other sites via a pairing token |
| Shared | `packages/shared` | Schemas, platform policies, offline writing rules, transcript parsing, settings |

## Quick start

Requires **Node 22.13+** (uses the built-in `node:sqlite`).

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173, go to **Command Center → Providers & keys** and add an Anthropic and/or OpenAI key.
Keys are encrypted (AES-256-GCM) on disk and are never sent back to the browser.

### Production (single process)

```bash
npm run build && npm start
```

The server serves the built web app at http://127.0.0.1:8787.

### Desktop app

```bash
npm run dev:desktop
```

Builds the server and web app, then starts Electron. The app runs its own server on a free loopback port and
stores data in your OS user-data folder (`…/Sentrix/data`).

**Installers** (Windows `.exe`, macOS `.dmg`, Linux `.AppImage`/`.deb`): `npm run dist:linux -w @sentrix/desktop`
(or `dist:win` / `dist:mac` on those systems), or run the *Desktop installers* GitHub Action. See
[docs/installers.md](docs/installers.md) for code signing (Azure Trusted Signing or a certificate on Windows,
Developer ID with notarization on macOS, GPG-signed checksums on Linux; check with `npm run signing:check -w @sentrix/desktop`), releases and **auto-update** (set `SENTRIX_UPDATE_REPO`
to a public releases repo or `SENTRIX_UPDATE_URL` to an HTTPS host; updates never restart the app without asking).

### Browser extension

```bash
npm run build -w @sentrix/extension
```

1. In Chrome open `chrome://extensions`, turn on **Developer mode**, **Load unpacked** → `apps/extension/dist`.
2. In Sentrix: **Command Center → Browser extension → Create token**. Paste it into the extension's options page.
3. Select text on any site for **Translate / Check / Improve / Rewrite** (rewrite, shorten, expand, simplify, fix grammar, change tone), or click the red dot that appears in text fields.
4. **Translate this page** from the popup, the page's right-click menu or `Alt+Shift+P`. The translation opens in a side panel; the page itself isn't changed.
5. Shortcuts (change them at `chrome://extensions/shortcuts`): `Alt+Shift+T` translate selection, `Alt+Shift+W` check selection, `Alt+Shift+P` translate page.
6. With **Auto-translate** on in Sentrix's Translate settings, pages that declare a different language get a one-click offer. Nothing is sent until you click it.

## What needs what

| Feature | Needs |
| --- | --- |
| Assistant, Lens, Write AI checks, Writer, Translate, Video analysis, Study generation | An AI provider key (Anthropic recommended; OpenAI optional) |
| Research with web sources | An **Anthropic** key (uses Claude's web search tool) |
| Offline spelling/grammar rules, notes, planner, flashcards review, focus timer | Nothing — works without a key |
| Screen capture (browser) | Your browser's screen-share prompt each session |
| Screen capture (desktop) | Consent prompt in Sentrix; on macOS also *System Settings → Privacy & Security → Screen Recording* |
| Global shortcuts | Desktop app; a shortcut fails if another app already owns it (Sentrix tells you) |
| Monitoring status | An HTTPS status URL your school/employer provides (optional) |

## Configuration

Copy `.env.example` to `.env`. Important variables:

- `SENTRIX_HOST` (default `127.0.0.1`). Binding to a non-loopback address **requires** `SENTRIX_PASSCODE`
  (12+ characters) and HTTPS (`SENTRIX_TLS_CERT`/`SENTRIX_TLS_KEY`, or `SENTRIX_TRUST_PROXY=1` behind a TLS proxy).
- `SENTRIX_DATA_DIR`: where the SQLite database and `master.key` live. Or set `SENTRIX_MASTER_KEY`.
- `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`: optional; keys can also be added in the app.

## Security & privacy

- API keys: encrypted at rest, masked in the UI, never in frontend code or responses.
- Sessions: HttpOnly + SameSite=Strict cookies, CSRF header + origin checks, hashed session IDs, 12-hour expiry.
- Extension: bearer pairing tokens (hashed server-side, revocable); the token lives only in the extension's background worker.
- Helmet security headers with a strict CSP, HSTS over HTTPS, rate limits (API / AI / auth), zod validation on every
  input, parameterized SQL everywhere, request-size limits.
- Electron: context isolation, sandboxed renderers, no Node in pages, validated IPC from the app origin only,
  external links limited to https, web permission requests denied; packaged builds disable RunAsNode and other
  risky fuses, and the server runs in a `utilityProcess`.
- Screenshots are analysed and discarded; they are never written to disk or history. History, memory and retention
  are user-controlled. See the in-app **Privacy & Terms** page (privacy, terms, refund and acceptable-use policies).

## Responsible-use boundaries (by design)

Sentrix deliberately does **not**:

- bypass OS security, school device restrictions, browser protections or monitoring software;
- detect, evade, disable or hide from monitoring tools (e.g. Lightspeed), or claim nobody is watching;
- rewrite text to evade AI-detection systems ("Humanize" improves clarity and flow and shows every change);
- automatically answer or submit graded assessments;
- run on secure testing environments: Bluebook, Respondus LockDown Browser, Safe Exam Browser, proctored exams.

Instead it teaches first on likely-graded work, shows monitoring status only from an authorized source, and is
hard-disabled on testing platforms (manifest `exclude_matches`, runtime checks, server-side refusal, and the desktop
overlay hides while such an app's window is open).

## Known limitations

- Google Docs renders text on a canvas, so the extension can't underline inside Docs; use the selection toolbar.
- The desktop "translate selection" shortcut translates what you last **copied** (a global shortcut can't read
  another app's selection).
- Secure-testing detection on desktop uses window titles (best effort); on macOS it needs Screen Recording permission.
- Platform recognition (Kahoot, IXL, Edpuzzle…) uses the page address or visible text; Sentrix has no private API access.
- Video timestamps are shown only when the transcript has real timing. Sentrix never marks lessons complete on a platform.

## Scripts

`npm run dev` · `npm run build` · `npm test` · `npm run typecheck` · `npm run dev:desktop`

See [docs/architecture.md](docs/architecture.md) for internals.

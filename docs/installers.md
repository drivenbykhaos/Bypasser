# Desktop installers

Sentrix uses [electron-builder](https://www.electron.build) (config: `apps/desktop/electron-builder.yml`).

| OS | Output | Build on |
| --- | --- | --- |
| Windows | `Sentrix-<version>-win-x64.exe` (and `arm64`): NSIS installer with a choice of folder, Start-menu and desktop shortcuts | Windows |
| macOS | `.dmg` and `.zip` for Apple Silicon (`arm64`) and Intel (`x64`) | macOS |
| Linux | `.AppImage` (portable) and `.deb` (Debian/Ubuntu) | Linux |

## Building locally

From the repo root, after `npm install`:

```bash
npm run dist:linux -w @sentrix/desktop
```

```bash
npm run dist:win -w @sentrix/desktop
```

```bash
npm run dist:mac -w @sentrix/desktop
```

Each command builds the web app, bundles the Electron main/preload scripts and a self-contained server
(`apps/desktop/build/server/index.cjs`), then packages. Installers land in `apps/desktop/release/`.
Build each OS on that OS (cross-building Windows/macOS from Linux isn't supported by this setup).

## Building in GitHub Actions

`.github/workflows/desktop-installers.yml` builds all three on native runners:

- **Run it manually:** Actions → *Desktop installers* → *Run workflow*. Download the installers from the run's artifacts.
- **Release:** push a tag such as `v0.1.0`. The workflow also creates a **draft** GitHub release with the installers
  attached; review it and publish when ready. Bump `version` in `apps/desktop/package.json` first.

## Code signing (optional, recommended for distribution)

Without signing, the installers work but Windows SmartScreen and macOS Gatekeeper warn users ("unknown publisher" /
"can't be opened"). To sign, add these repository secrets (Settings → Secrets and variables → Actions):

| Secret | Used for |
| --- | --- |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Windows code-signing certificate (.pfx, base64 or URL) and its password |
| `CSC_LINK`, `CSC_KEY_PASSWORD` | macOS *Developer ID Application* certificate (.p12) and its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | macOS notarization |

Unsigned macOS builds: right-click the app → **Open** the first time. Apple Silicon unsigned apps are ad-hoc signed
by the build so they can still launch.

## What's inside, and hardening

- `app.asar`: bundled main + preload scripts and tray icons only (no `node_modules`).
- `resources/server/index.cjs`: the Sentrix server (Express, AI SDK, etc. inlined), run in an Electron
  `utilityProcess`; it uses Node's built-in `node:sqlite`.
- `resources/web/`: the built web app.
- Electron fuses (set in `scripts/after-pack.cjs`): **RunAsNode off**, `NODE_OPTIONS` and `--inspect` flags ignored,
  app code only loaded from `app.asar`, cookie encryption on, no extra `file://` privileges.
- macOS: hardened runtime with minimal entitlements (`build-resources/entitlements.mac.plist`).

## User data & uninstall

Data (database, encrypted API keys, `master.key`) lives in the OS user-data folder:

- Windows: `%APPDATA%\Sentrix\data`
- macOS: `~/Library/Application Support/Sentrix/data`
- Linux: `~/.config/Sentrix/data`

Uninstalling keeps this folder so reinstalling doesn't lose notes or keys. Delete it to remove everything.

## Not set up yet

- Auto-update (electron-updater) is not configured; users install new versions manually.
- Placeholder metadata to change before a public release: the maintainer address `sentrix@example.com`
  (`apps/desktop/package.json`, `electron-builder.yml`) and `appId` `app.sentrix.desktop` if you own another identifier.

# Desktop installers

Sentrix uses [electron-builder](https://www.electron.build) (config: `apps/desktop/electron-builder.config.cjs`).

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

## Code signing

Unsigned installers work, but users see warnings: Windows SmartScreen says "unknown publisher", and macOS
Gatekeeper refuses to open the app. Signing is configured entirely through environment variables, read by
`apps/desktop/src/signing.cjs`. Certificates and keys never go in the repo.

To see what a build would use (it prints variable names, never values):

```bash
npm run signing:check -w @sentrix/desktop
```

A half-filled group (for example `APPLE_ID` without `APPLE_TEAM_ID`) **fails the build** with a list of what's
missing, so a typo can't quietly produce an unsigned release.

### Windows

Choose **one** method:

| Method | When | Set |
| --- | --- | --- |
| **Azure Trusted Signing** (recommended) | Cheapest current option, built for CI, no hardware token. Needs an Azure subscription and identity validation (organizations, and individuals in supported countries). | Secrets `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` (an app registration with the *Trusted Signing Certificate Profile Signer* role). Variables `AZURE_SIGNING_ENDPOINT` (e.g. `https://eus.codesigning.azure.net`), `AZURE_SIGNING_ACCOUNT`, `AZURE_CERT_PROFILE`, `AZURE_PUBLISHER_NAME`. |
| `.pfx` certificate file | You have an exportable OV certificate (older certificates). | Secrets `WIN_CSC_LINK` (base64 of the .pfx, or an https URL) and `WIN_CSC_KEY_PASSWORD`. |
| Certificate store / hardware token | EV or HSM-backed certificates issued since June 2023 (these can't be exported, so sign on a machine that has the token). | `WIN_CERT_SHA1` = the certificate thumbprint, then `npm run dist:win -w @sentrix/desktop` locally. |

`AZURE_PUBLISHER_NAME` must be **exactly** the certificate's subject common name. It is written into
`app-update.yml`, and the auto-updater refuses an update that wasn't signed by that publisher. With a .pfx or
store certificate, electron-builder reads the name from the certificate itself. The executables, the installer
and the uninstaller are all signed and timestamped (SHA-256).

### macOS

1. Join the Apple Developer Program. Create a **Developer ID Application** certificate and export it from
   Keychain Access as `.p12`.
2. Add the secrets `CSC_LINK` (base64 of the .p12: `base64 -i cert.p12 | pbcopy`) and `CSC_KEY_PASSWORD`.
3. Notarization. Choose one:
   - **App Store Connect API key** (recommended): in App Store Connect → Users and Access → Integrations →
     Keys, create a key with the *Developer* role. Add the secrets `APPLE_API_KEY_P8` (the full text of
     `AuthKey_XXXX.p8`), `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`. CI writes the key to a temporary file.
   - **Apple ID**: add the secrets `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` (from appleid.apple.com) and
     `APPLE_TEAM_ID`.

Locally you can instead set `CSC_NAME` (an identity in your keychain) and `APPLE_KEYCHAIN_PROFILE` (from
`xcrun notarytool store-credentials`).

Builds use the hardened runtime with minimal entitlements. Notarized apps have the ticket stapled, so they open
offline. Signing is also what makes **macOS auto-update** work.

### Linux

AppImage and `.deb` files have no OS-level code signing. Instead, every release includes `SHA256SUMS`. If you add
the secrets `SIGNING_GPG_KEY` (an ASCII-armored private key, ideally a dedicated signing subkey) and
`SIGNING_GPG_PASSPHRASE`, CI also publishes `SHA256SUMS.asc` and the public key `sentrix-signing-key.asc`.
Users can then check a download:

```bash
gpg --import sentrix-signing-key.asc && gpg --verify SHA256SUMS.asc SHA256SUMS && sha256sum -c --ignore-missing SHA256SUMS
```

(Auto-updates are separately verified against the SHA-512 in `latest-linux.yml`.)

### In CI

- Each secret is passed only to the runner for its own OS. This matters because electron-builder would
  otherwise try the macOS `CSC_LINK` on Windows.
- When signing is configured, the job checks the result: `Get-AuthenticodeSignature` on Windows, and
  `codesign --verify`, `spctl --assess` and `stapler validate` on macOS. The job fails if any file isn't validly
  signed or notarized.
- Set the repository variable `SENTRIX_REQUIRE_SIGNING=1` once signing works. Tag builds then fail rather
  than publish unsigned Windows or macOS installers. Manual runs ignore it, so you can still make test builds.

Without signing: on macOS, right-click the app → **Open** the first time. Apple Silicon builds are ad-hoc signed
so they can still launch, but they can't auto-update.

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

## Auto-update

Installed builds update themselves with `electron-updater`, if they were built with an update feed.
The feed is chosen at build time by **one** environment variable (see `apps/desktop/src/feed.cjs`):

| Variable | Feed | Notes |
| --- | --- | --- |
| `SENTRIX_UPDATE_REPO=owner/repo` | GitHub Releases | The repo **must be public**: the app downloads without credentials and never ships a token. This source repo is private, so use a separate public "releases" repo. |
| `SENTRIX_UPDATE_URL=https://…` | Any static HTTPS host | Upload the files listed below to that folder. Plain `http://` is only accepted for `127.0.0.1`/`localhost` (testing). |
| neither | none | The app shows "no update source configured" and users install manually. |

Each build writes the update metadata next to the installers. Publish all of them together:
`latest.yml` (Windows), `latest-mac.yml`, `latest-linux.yml`, the `.exe`, `.zip` (macOS updates use the zip),
`.AppImage`, `.deb` and the `.blockmap` files (for smaller, differential downloads).

**In GitHub Actions:** set the repository *variable* `SENTRIX_UPDATE_REPO` (or `SENTRIX_UPDATE_URL`). For the
GitHub feed, add a `RELEASES_TOKEN` secret (a fine-grained token with *Contents: read and write* on the releases
repo only). Pushing a `v1.2.3` tag then drafts a release there. Users only see the update **after you publish
the draft**, so you can test it first.

**Bump the version** in `apps/desktop/package.json` for each release. Updates only move forward.

How it behaves for users (Command Center → Updates):

- It checks on startup and every 6 hours if "Check automatically" is on. It downloads in the background if
  "Download automatically" is on; otherwise it asks first.
- It **never restarts on its own**. A ready update shows a banner with *Restart & update*. Otherwise it installs
  quietly the next time Sentrix quits, and Sentrix isn't relaunched afterwards. This keeps the sleep/shutdown
  cleanup behaviour unchanged.
- Integrity: downloads come over HTTPS and are checked against the SHA-512 in `latest*.yml`. On Windows, signed
  builds also check that the new installer has the same code-signing publisher.

Platform notes:

- **macOS only installs updates for signed and notarized apps.** Unsigned Mac builds report that and point
  users to a manual download.
- **Linux**: the AppImage replaces itself. The `.deb` downloads the new package and installs it with `pkexec`
  (it asks for the admin password).
- **Windows**: NSIS per-user installs update silently. Unsigned builds still work, but SmartScreen may warn.

**Testing locally (Linux):**

1. Build with `SENTRIX_UPDATE_URL=http://127.0.0.1:8080 npm run dist:linux -w @sentrix/desktop`.
2. Bump the version and build again into a different folder.
3. Serve that folder with `npx http-server -p 8080` and run the older AppImage.

## Not set up yet

- Placeholder metadata to change before a public release: the maintainer address `sentrix@example.com`
  (`apps/desktop/package.json`, `apps/desktop/electron-builder.config.cjs`) and `appId` `app.sentrix.desktop` if you own another identifier.

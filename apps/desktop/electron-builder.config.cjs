// Sentrix desktop installers (electron-builder). See docs/installers.md.
//   npm run dist:linux -w @sentrix/desktop   (AppImage + .deb)
//   npm run dist:win   -w @sentrix/desktop   (NSIS installer; build on Windows)
//   npm run dist:mac   -w @sentrix/desktop   (DMG + ZIP; build on macOS)
// Code signing comes from environment variables only: see src/signing.cjs. Auto-update source: src/feed.cjs.
const { updateFeed } = require("./src/feed.cjs");
const { signingConfig } = require("./src/signing.cjs");

const feed = updateFeed(process.env);
const signing = signingConfig(process.env);

/** @type {import("electron-builder").Configuration} */
module.exports = {
  ...{
  "appId": "app.sentrix.desktop",
  "productName": "Sentrix",
  "copyright": "Copyright \u00a9 2026 Sentrix",
  "directories": {
    "output": "release",
    "buildResources": "build-resources"
  },
  "files": [
    "dist/**",
    "assets/**",
    "package.json",
    "!**/*.map"
  ],
  "extraResources": [
    {
      "from": "build/server",
      "to": "server"
    },
    {
      "from": "../web/dist",
      "to": "web"
    }
  ],
  "asar": true,
  "afterPack": "scripts/after-pack.cjs",
  "artifactName": "${productName}-${version}-${os}-${arch}.${ext}",
  "win": {
    "target": [
      {
        "target": "nsis",
        "arch": [
          "x64",
          "arm64"
        ]
      }
    ],
    "icon": "build-resources/icon.png",
    ...signing.win
  },
  "nsis": {
    "oneClick": false,
    "perMachine": false,
    "allowElevation": true,
    "allowToChangeInstallationDirectory": true,
    "createDesktopShortcut": true,
    "createStartMenuShortcut": true,
    "shortcutName": "Sentrix",
    "runAfterFinish": true,
    "deleteAppDataOnUninstall": false,
    "license": "build-resources/license.txt"
  },
  "mac": {
    "target": [
      {
        "target": "dmg",
        "arch": [
          "arm64",
          "x64"
        ]
      },
      {
        "target": "zip",
        "arch": [
          "arm64",
          "x64"
        ]
      }
    ],
    "category": "public.app-category.education",
    "icon": "build-resources/icon.png",
    "hardenedRuntime": true,
    "gatekeeperAssess": false,
    "entitlements": "build-resources/entitlements.mac.plist",
    "entitlementsInherit": "build-resources/entitlements.mac.plist",
    ...signing.mac,
    "extendInfo": {
      "NSHighResolutionCapable": true,
      "LSApplicationCategoryType": "public.app-category.education"
    }
  },
  "dmg": {
    "title": "Sentrix ${version}",
    "contents": [
      {
        "x": 150,
        "y": 190
      },
      {
        "x": 390,
        "y": 190,
        "type": "link",
        "path": "/Applications"
      }
    ]
  },
  "linux": {
    "executableName": "sentrix",
    "syncDesktopName": true,
    "target": [
      {
        "target": "AppImage",
        "arch": [
          "x64"
        ]
      },
      {
        "target": "deb",
        "arch": [
          "x64"
        ]
      }
    ],
    "category": "Education",
    "icon": "build-resources/icon.png",
    "synopsis": "Study and productivity companion with a floating overlay",
    "description": "Sentrix is an AI study and productivity companion with Lens, Write, Translate, Study Center and a floating overlay.",
    "maintainer": "Sentrix <sentrix@example.com>",
    "vendor": "Sentrix",
    "desktop": {
      "entry": {
        "StartupWMClass": "Sentrix"
      }
    }
  },
  "deb": {
    "depends": [
      "libgtk-3-0",
      "libnotify4",
      "libnss3",
      "libxss1",
      "libxtst6",
      "xdg-utils",
      "libatspi2.0-0",
      "libuuid1",
      "libsecret-1-0"
    ]
  }
},
  // When a feed is configured, electron-builder writes app-update.yml into the app and latest*.yml next to the
  // installers. With no feed, the build has updates turned off (the app says so in Command Center → Updates).
  publish: feed ? [feed] : null,
};

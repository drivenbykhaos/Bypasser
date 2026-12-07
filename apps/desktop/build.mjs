// Bundles the Electron main + preload scripts and a self-contained copy of the Sentrix server.
import { build } from "esbuild";
const common = { bundle: true, platform: "node", target: "node22", format: "cjs", sourcemap: false, logLevel: "info" };
await build({ ...common, entryPoints: ["src/main.ts"], outfile: "dist/main.cjs", external: ["electron"] });
await build({ ...common, entryPoints: ["src/preload.ts"], outfile: "dist/preload.cjs", external: ["electron"] });
// The server runs in an Electron utilityProcess. Everything (express, zod, the AI SDK…) is inlined so the
// installer ships one file with no node_modules. All server dependencies are pure JavaScript.
await build({
  ...common, entryPoints: ["../server/src/index.ts"], outfile: "build/server/index.cjs", minify: true,
  define: { "import.meta.url": "__sx_import_meta_url" },
  banner: { js: "const __sx_import_meta_url = require('node:url').pathToFileURL(__filename).href;" },
});

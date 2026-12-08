// Bundle the server. npm dependencies stay external; the workspace's @sentrix/shared (TypeScript source) is inlined.
import { build } from "esbuild";
import fs from "node:fs";
const pkg = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url)));
const external = Object.keys(pkg.dependencies ?? {}).filter((d) => !d.startsWith("@sentrix/"));
await build({ entryPoints: ["src/index.ts"], bundle: true, platform: "node", target: "node22", format: "esm", outfile: "dist/index.js", external, logLevel: "info",
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });

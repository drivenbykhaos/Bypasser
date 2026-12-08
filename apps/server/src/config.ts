import fs from "node:fs";
import path from "node:path";

// Load .env from the repo root or cwd if present (Node 22 built-in; no dotenv dependency).
// The desktop app sets SENTRIX_NO_DOTENV so a stray .env in the working directory can't change its config.
if (process.env.SENTRIX_NO_DOTENV !== "1") {
  for (const p of [path.resolve(process.cwd(), ".env"), path.resolve(process.cwd(), "../../.env")]) {
    if (fs.existsSync(p)) { process.loadEnvFile(p); break; }
  }
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

export interface Config {
  port: number;
  host: string;
  isLoopback: boolean;
  passcode: string | null;
  dataDir: string;
  masterKeyHex: string | null;
  allowedOrigins: string[];
  tls: { cert: string; key: string } | null;
  trustProxy: boolean;
  production: boolean;
  webDist: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const host = env.SENTRIX_HOST || "127.0.0.1";
  const dataDir = path.resolve(env.SENTRIX_DATA_DIR || path.join(process.cwd(), "data"));
  const tls = env.SENTRIX_TLS_CERT && env.SENTRIX_TLS_KEY
    ? { cert: fs.readFileSync(env.SENTRIX_TLS_CERT, "utf8"), key: fs.readFileSync(env.SENTRIX_TLS_KEY, "utf8") }
    : null;
  const webDistCandidates = [env.SENTRIX_WEB_DIST, path.resolve(process.cwd(), "../web/dist"), path.resolve(process.cwd(), "apps/web/dist")].filter(Boolean) as string[];
  const cfg: Config = {
    port: Number(env.SENTRIX_PORT || 8787),
    host,
    isLoopback: LOOPBACK.has(host),
    passcode: env.SENTRIX_PASSCODE || null,
    dataDir,
    masterKeyHex: env.SENTRIX_MASTER_KEY || null,
    allowedOrigins: (env.SENTRIX_ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
    tls,
    trustProxy: env.SENTRIX_TRUST_PROXY === "1",
    production: env.NODE_ENV === "production",
    webDist: webDistCandidates.find((p) => fs.existsSync(path.join(p, "index.html"))) ?? null,
  };
  if (!cfg.isLoopback) {
    if (!cfg.passcode || cfg.passcode.length < 12) throw new Error("SENTRIX_PASSCODE (12+ characters) is required when SENTRIX_HOST is not a loopback address.");
    if (!cfg.tls && !cfg.trustProxy) throw new Error("Refusing to serve on a network address without HTTPS. Set SENTRIX_TLS_CERT/SENTRIX_TLS_KEY, or SENTRIX_TRUST_PROXY=1 behind an HTTPS reverse proxy.");
  }
  if (cfg.masterKeyHex && !/^[0-9a-f]{64}$/i.test(cfg.masterKeyHex)) throw new Error("SENTRIX_MASTER_KEY must be 64 hex characters.");
  return cfg;
}

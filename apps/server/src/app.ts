import express from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import type { Config } from "./config";
import { openDatabase } from "./db";
import { Vault } from "./lib/crypto";
import { KeyStore } from "./lib/keys";
import { SettingsStore } from "./lib/settings";
import { Sessions, createLimiters, enforceHttps, securityHeaders, type Limiters } from "./lib/security";
import { errorHandler, HttpError } from "./lib/http";
import { AIService } from "./ai/service";
import { systemRoutes } from "./routes/system";
import { settingsRoutes } from "./routes/settings";
import { chatRoutes } from "./routes/chat";
import { visionRoutes } from "./routes/vision";
import { writeRoutes } from "./routes/write";
import { translateRoutes } from "./routes/translate";
import { videoRoutes } from "./routes/video";
import { studyRoutes } from "./routes/study";
import { researchRoutes } from "./routes/research";
import { analyticsRoutes } from "./routes/analytics";

export interface AppContext {
  cfg: Config;
  db: ReturnType<typeof openDatabase>;
  keys: KeyStore;
  settings: SettingsStore;
  sessions: Sessions;
  ai: AIService;
  limits: Limiters;
}

export function createApp(cfg: Config) {
  const db = openDatabase(cfg.dataDir);
  const vault = new Vault(cfg.dataDir, cfg.masterKeyHex);
  const keys = new KeyStore(db, vault);
  const settings = new SettingsStore(db);
  const sessions = new Sessions(db, cfg);
  const ai = new AIService(db, keys, () => settings.get());
  const ctx: AppContext = { cfg, db, keys, settings, sessions, ai, limits: createLimiters() };

  const app = express();
  app.disable("x-powered-by");
  if (cfg.trustProxy) app.set("trust proxy", 1);
  app.use(enforceHttps(cfg));
  app.use(securityHeaders(cfg));
  app.use(cookieParser());
  app.use("/api", ctx.limits.api);
  // Screenshots arrive as data URLs, so vision needs a larger body; everything else stays small.
  app.use("/api/vision", express.json({ limit: "15mb" }));
  app.use("/api/chat", express.json({ limit: "15mb" }));
  app.use("/api/video", express.json({ limit: "2mb" }));
  app.use("/api", express.json({ limit: "512kb" }));

  const auth = sessions.middleware();
  app.use("/api", systemRoutes(ctx, auth));
  // Allow write endpoints (auto-answer) without auth for development
  app.use("/api", writeRoutes(ctx));
  app.use("/api", auth);
  app.use("/api", settingsRoutes(ctx));
  app.use("/api", chatRoutes(ctx));
  app.use("/api", visionRoutes(ctx));
  app.use("/api", translateRoutes(ctx));
  app.use("/api", videoRoutes(ctx));
  app.use("/api", studyRoutes(ctx));
  app.use("/api", researchRoutes(ctx));
  app.use("/api", analyticsRoutes(ctx));
  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found", "not_found")));

  if (cfg.webDist) {
    app.use(express.static(cfg.webDist, { index: false, maxAge: "1h", setHeaders: (res, p) => { if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader("cache-control", "public, max-age=31536000, immutable"); } }));
    app.get("*", (_req, res) => res.sendFile(path.join(cfg.webDist!, "index.html")));
  }
  app.use(errorHandler);
  return { app, ctx };
}

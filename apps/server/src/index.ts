import http from "node:http";
import https from "node:https";
import { loadConfig } from "./config";
import { createApp } from "./app";

const cfg = loadConfig();
const { app, ctx } = createApp(cfg);
const server = cfg.tls ? https.createServer(cfg.tls, app) : http.createServer(app);
server.listen(cfg.port, cfg.host, () => {
  const proto = cfg.tls ? "https" : "http";
  console.log(`[sentrix] API listening on ${proto}://${cfg.host}:${cfg.port}${cfg.webDist ? " (serving web app)" : ""}`);
});

// Graceful shutdown: finish in-flight writes and close the database cleanly.
const shutdown = () => {
  server.close(() => { try { ctx.db.close(); } catch { /* already closed */ } process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { Config } from "../config";
import type { DB } from "../db";
import { nowIso } from "../db";
import { randomToken, safeEqual, sha256 } from "./crypto";
import { HttpError } from "./http";

export const SESSION_COOKIE = "sentrix_sid";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function securityHeaders(cfg: Config) {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        "default-src": ["'self'"],
        "script-src": ["'self'"],
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": ["'self'", "data:", "blob:"],
        "media-src": ["'self'", "blob:"],
        "connect-src": ["'self'"],
        "font-src": ["'self'", "data:"],
        "object-src": ["'none'"],
        "frame-ancestors": ["'none'"],
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        ...(cfg.isLoopback ? { "upgrade-insecure-requests": null } : {}),
      },
    },
    // HSTS only makes sense when served over HTTPS.
    strictTransportSecurity: cfg.isLoopback ? false : { maxAge: 63072000, includeSubDomains: true },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: "no-referrer" },
  });
}

/** Redirect plain HTTP to HTTPS when deployed behind a TLS-terminating proxy. */
export function enforceHttps(cfg: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (cfg.isLoopback || cfg.tls) return next();
    if (cfg.trustProxy && req.headers["x-forwarded-proto"] === "http") return res.redirect(308, `https://${req.headers.host}${req.originalUrl}`);
    next();
  };
}

/** Rate limiters are created per app instance so separate servers (and tests) don't share counters. */
export function createLimiters() {
  return {
    api: rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }),
    ai: rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false, message: { error: { code: "rate_limited", message: "Too many AI requests. Wait a minute and try again." } } }),
    auth: rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false, message: { error: { code: "rate_limited", message: "Too many attempts. Try again later." } } }),
  };
}
export type Limiters = ReturnType<typeof createLimiters>;

const isLoopbackAddr = (addr?: string) => !!addr && (addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1");

export interface Auth { kind: "session" | "pairing"; csrf?: string }
declare module "express-serve-static-core" { interface Request { auth?: Auth } }

export class Sessions {
  constructor(private db: DB, private cfg: Config) {}

  /** Start a browser session. Local loopback use needs no passcode; network deployments do. */
  create(req: Request, res: Response, passcode?: string) {
    if (this.cfg.passcode) {
      if (!passcode || !safeEqual(passcode, this.cfg.passcode)) throw new HttpError(401, "Incorrect passcode.", "bad_passcode");
    } else if (!isLoopbackAddr(req.socket.remoteAddress)) {
      throw new HttpError(403, "Sessions can only be started from this computer.", "forbidden");
    }
    const sid = randomToken(), csrf = randomToken();
    const now = Date.now();
    this.db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now);
    this.db.prepare("INSERT INTO sessions (id_hash, csrf, expires_at, created_at) VALUES (?, ?, ?, ?)").run(sha256(sid), csrf, now + SESSION_TTL_MS, now);
    res.cookie(SESSION_COOKIE, sid, { httpOnly: true, sameSite: "strict", secure: !this.cfg.isLoopback, maxAge: SESSION_TTL_MS, path: "/" });
    return { csrfToken: csrf, expiresAt: new Date(now + SESSION_TTL_MS).toISOString(), passcodeRequired: !!this.cfg.passcode };
  }

  destroy(req: Request, res: Response) {
    const sid = req.cookies?.[SESSION_COOKIE];
    if (sid) this.db.prepare("DELETE FROM sessions WHERE id_hash = ?").run(sha256(sid));
    res.clearCookie(SESSION_COOKIE, { path: "/" });
  }

  destroyAll() { this.db.prepare("DELETE FROM sessions").run(); }

  lookup(req: Request): Auth | null {
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (bearer) {
      const row = this.db.prepare("SELECT id FROM pairing_tokens WHERE token_hash = ?").get(sha256(bearer)) as { id: string } | undefined;
      if (!row) return null;
      this.db.prepare("UPDATE pairing_tokens SET last_used_at = ? WHERE id = ?").run(nowIso(), row.id);
      return { kind: "pairing" };
    }
    const sid = req.cookies?.[SESSION_COOKIE];
    if (!sid) return null;
    const row = this.db.prepare("SELECT csrf, expires_at FROM sessions WHERE id_hash = ?").get(sha256(sid)) as { csrf: string; expires_at: number } | undefined;
    if (!row || row.expires_at < Date.now()) return null;
    return { kind: "session", csrf: row.csrf };
  }

  /** Require a valid session or pairing token; cookie sessions must also pass CSRF + origin checks on writes. */
  middleware() {
    return (req: Request, _res: Response, next: NextFunction) => {
      const auth = this.lookup(req);
      if (!auth) return next(new HttpError(401, "Your session has expired. Reload Sentrix.", "unauthenticated"));
      if (auth.kind === "session" && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        const header = req.get("x-sentrix-csrf");
        if (!header || !safeEqual(header, auth.csrf!)) return next(new HttpError(403, "Security check failed. Reload Sentrix.", "csrf"));
        const origin = req.get("origin");
        if (origin && !this.originAllowed(req, origin)) return next(new HttpError(403, "Cross-origin request blocked.", "origin"));
      }
      req.auth = auth;
      next();
    };
  }

  originAllowed(req: Request, origin: string): boolean {
    if (this.cfg.allowedOrigins.includes(origin)) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  }
}

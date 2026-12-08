import type { DB } from "../db";
import { nowIso } from "../db";
import { maskSecret, type Vault } from "./crypto";

export const KEY_NAMES = ["anthropic", "openai", "openai-compatible"] as const;
export type KeyName = (typeof KEY_NAMES)[number];
const ENV: Record<KeyName, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", "openai-compatible": "OPENAI_COMPATIBLE_API_KEY" };

/** API keys: encrypted at rest, decrypted only in memory when a request needs them, never returned to clients. */
export class KeyStore {
  constructor(private db: DB, private vault: Vault) {}
  get(name: KeyName): string | null {
    const row = this.db.prepare("SELECT ciphertext FROM secrets WHERE name = ?").get(name) as { ciphertext: string } | undefined;
    if (row) {
      try { return this.vault.decrypt(row.ciphertext); } catch { return null; }
    }
    return process.env[ENV[name]] || null;
  }
  set(name: KeyName, value: string) {
    this.db.prepare("INSERT INTO secrets (name, ciphertext, hint, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET ciphertext = excluded.ciphertext, hint = excluded.hint, updated_at = excluded.updated_at")
      .run(name, this.vault.encrypt(value), maskSecret(value), nowIso());
  }
  remove(name: KeyName) { this.db.prepare("DELETE FROM secrets WHERE name = ?").run(name); }
  status(name: KeyName): { configured: boolean; source: "vault" | "env" | null; hint: string | null } {
    const row = this.db.prepare("SELECT hint FROM secrets WHERE name = ?").get(name) as { hint: string } | undefined;
    if (row) return { configured: true, source: "vault", hint: row.hint };
    const env = process.env[ENV[name]];
    return env ? { configured: true, source: "env", hint: maskSecret(env) } : { configured: false, source: null, hint: null };
  }
}

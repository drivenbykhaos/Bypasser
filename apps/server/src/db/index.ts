import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

// Loaded via require: some bundlers/test runners strip the "node:" prefix from ESM imports of built-ins that only exist with it.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

const MIGRATIONS: string[] = [
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE secrets (name TEXT PRIMARY KEY, ciphertext TEXT NOT NULL, hint TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE sessions (id_hash TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
   CREATE TABLE pairing_tokens (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, created_at TEXT NOT NULL, last_used_at TEXT);
   CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, mode TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, role TEXT NOT NULL, content TEXT NOT NULL, model TEXT, created_at TEXT NOT NULL);
   CREATE INDEX idx_messages_conv ON messages(conversation_id, created_at);
   CREATE TABLE memory_items (id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, subject TEXT, tags TEXT NOT NULL DEFAULT '[]', source TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE decks (id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT, created_at TEXT NOT NULL);
   CREATE TABLE cards (id TEXT PRIMARY KEY, deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE, front TEXT NOT NULL, back TEXT NOT NULL, box INTEGER NOT NULL DEFAULT 0, due_at TEXT NOT NULL);
   CREATE TABLE assignments (id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT, due_at TEXT, status TEXT NOT NULL DEFAULT 'todo', progress INTEGER NOT NULL DEFAULT 0, notes TEXT, created_at TEXT NOT NULL);
   CREATE TABLE topics (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, subject TEXT, attempts INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0, reviewed_at TEXT);
   CREATE TABLE lessons (id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT, status TEXT NOT NULL DEFAULT 'to-review', analysis TEXT, created_at TEXT NOT NULL, reviewed_at TEXT);
   CREATE TABLE documents (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, instructions TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE revisions (id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, body TEXT NOT NULL, label TEXT, created_at TEXT NOT NULL);
   CREATE TABLE focus_sessions (id TEXT PRIMARY KEY, minutes INTEGER NOT NULL, goal TEXT, completed INTEGER NOT NULL, created_at TEXT NOT NULL);
   CREATE TABLE usage (id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT NOT NULL, model TEXT NOT NULL, feature TEXT NOT NULL, input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, created_at TEXT NOT NULL);
   CREATE TABLE saved_items (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);`,
];

export type DB = DatabaseSyncType;

export function openDatabase(dataDir: string): DB {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataDir, "sentrix.sqlite"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
  db.exec("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)");
  const row = db.prepare("SELECT version FROM schema_version").get() as { version: number } | undefined;
  let version = row?.version ?? 0;
  if (!row) db.prepare("INSERT INTO schema_version (version) VALUES (0)").run();
  while (version < MIGRATIONS.length) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[version]);
      version++;
      db.prepare("UPDATE schema_version SET version = ?").run(version);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return db;
}

export const nowIso = () => new Date().toISOString();

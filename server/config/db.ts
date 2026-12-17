import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS flats (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      address TEXT NOT NULL,
      tenancy_start_date TEXT NOT NULL,
      deposit_amount_paise INTEGER NOT NULL,
      status TEXT NOT NULL,
      members_json TEXT NOT NULL,
      invite_json TEXT,
      lock_approvals_json TEXT NOT NULL,
      chain_head_seq INTEGER NOT NULL DEFAULT 0,
      chain_head_hash TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS flat_members (
      flat_id TEXT NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('tenant', 'landlord')),
      joined_at TEXT NOT NULL,
      PRIMARY KEY (flat_id, user_id),
      UNIQUE (flat_id, role)
    );

    CREATE INDEX IF NOT EXISTS idx_flat_members_user ON flat_members(user_id);

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      flat_id TEXT NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      type TEXT NOT NULL,
      phase TEXT,
      item_id TEXT,
      actor_id TEXT,
      actor_role TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      hash TEXT NOT NULL,
      idempotency_key TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (flat_id, seq),
      UNIQUE (flat_id, idempotency_key)
    );

    CREATE INDEX IF NOT EXISTS idx_ledger_flat_item_seq ON ledger_entries(flat_id, item_id, seq);

    CREATE TRIGGER IF NOT EXISTS prevent_ledger_update
    BEFORE UPDATE ON ledger_entries
    BEGIN
      SELECT RAISE(ABORT, 'ledger_entries is append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_ledger_delete
    BEFORE DELETE ON ledger_entries
    BEGIN
      SELECT RAISE(ABORT, 'ledger_entries is append-only');
    END;

    CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      flat_id TEXT NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
      uploader_id TEXT NOT NULL REFERENCES users(id),
      storage_key TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      mime TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      exif_taken_at TEXT,
      used_in_seq INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_uploads_flat ON uploads(flat_id);

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      flat_id TEXT NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
      generated_by TEXT NOT NULL REFERENCES users(id),
      head_seq INTEGER NOT NULL,
      head_hash TEXT NOT NULL,
      pdf_sha256 TEXT NOT NULL,
      pdf_storage_key TEXT NOT NULL,
      share_token_hash TEXT NOT NULL UNIQUE,
      share_expires_at TEXT NOT NULL,
      receipt_signature TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reports_flat ON reports(flat_id);
  `);

  return db;
}

export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback failure if already rolled back
    }
    throw err;
  }
}

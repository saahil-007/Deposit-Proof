import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  computeHash,
  GENESIS_PREV_HASH,
  type ActorRole,
  type InspectionPhase,
  type LedgerEntryRecord,
  type LedgerEntryType,
} from '../../src/lib/hashchain.ts';
import { runInTransaction } from '../config/db.ts';
import { AppError } from '../lib/errors.ts';

export interface AppendEntryInput {
  flatId: string;
  type: LedgerEntryType;
  phase: InspectionPhase;
  itemId: string | null;
  actorId: string | null;
  actorRole: ActorRole;
  payload: Record<string, unknown>;
  idempotencyKey?: string | null;
  createdAt?: string;
}

export interface StoredLedgerEntry extends LedgerEntryRecord {
  id: string;
  idempotencyKey: string | null;
}

interface LedgerRow {
  id: string;
  flat_id: string;
  seq: number;
  type: LedgerEntryType;
  phase: InspectionPhase;
  item_id: string | null;
  actor_id: string | null;
  actor_role: ActorRole;
  payload_json: string;
  prev_hash: string;
  hash: string;
  idempotency_key: string | null;
  created_at: string;
}

function rowToStoredEntry(row: LedgerRow): StoredLedgerEntry {
  return {
    id: row.id,
    flatId: row.flat_id,
    seq: row.seq,
    type: row.type,
    phase: row.phase ?? null,
    itemId: row.item_id ?? null,
    actorId: row.actor_id ?? null,
    actorRole: row.actor_role,
    payload: JSON.parse(row.payload_json) as Record<string, unknown>,
    prevHash: row.prev_hash,
    hash: row.hash,
    idempotencyKey: row.idempotency_key ?? null,
    createdAt: row.created_at,
  };
}

export function appendEntryInTx(
  db: DatabaseSync,
  input: AppendEntryInput,
): { entry: StoredLedgerEntry; created: boolean } {
  const cleanKey = input.idempotencyKey?.trim() || null;

  if (cleanKey) {
    const existing = db
      .prepare('SELECT * FROM ledger_entries WHERE flat_id = ? AND idempotency_key = ?')
      .get(input.flatId, cleanKey) as LedgerRow | undefined;
    if (existing) {
      return { entry: rowToStoredEntry(existing), created: false };
    }
  }

  const head = db
    .prepare('SELECT chain_head_seq, chain_head_hash FROM flats WHERE id = ?')
    .get(input.flatId) as { chain_head_seq: number; chain_head_hash: string } | undefined;

  if (!head) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  const seq = head.chain_head_seq + 1;
  const prevHash = head.chain_head_seq === 0 ? GENESIS_PREV_HASH : head.chain_head_hash;
  const createdAt = input.createdAt ?? new Date().toISOString();

  const hash = computeHash({
    flatId: input.flatId,
    seq,
    type: input.type,
    phase: input.phase,
    itemId: input.itemId,
    actorId: input.actorId,
    actorRole: input.actorRole,
    payload: input.payload,
    prevHash,
    createdAt,
  });

  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO ledger_entries (
      id, flat_id, seq, type, phase, item_id, actor_id, actor_role,
      payload_json, prev_hash, hash, idempotency_key, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.flatId,
    seq,
    input.type,
    input.phase,
    input.itemId,
    input.actorId,
    input.actorRole,
    JSON.stringify(input.payload),
    prevHash,
    hash,
    cleanKey,
    createdAt,
  );

  const headUpdate = db
    .prepare(
      `UPDATE flats
       SET chain_head_seq = ?, chain_head_hash = ?, updated_at = ?
       WHERE id = ? AND chain_head_seq = ?`,
    )
    .run(seq, hash, createdAt, input.flatId, head.chain_head_seq);

  if (headUpdate.changes !== 1) {
    throw new AppError(409, 'CONFLICT', 'Concurrent ledger modification detected.');
  }

  return {
    created: true,
    entry: {
      id,
      flatId: input.flatId,
      seq,
      type: input.type,
      phase: input.phase,
      itemId: input.itemId,
      actorId: input.actorId,
      actorRole: input.actorRole,
      payload: input.payload,
      prevHash,
      hash,
      idempotencyKey: cleanKey,
      createdAt,
    },
  };
}

function isRetryableSqliteError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  const code = (err as { code?: string }).code || '';
  return (
    code === 'ERR_SQLITE_ERROR' &&
    (msg.includes('busy') || msg.includes('locked') || msg.includes('unique constraint failed'))
  );
}

export async function runWithOptimisticRetry<T>(
  db: DatabaseSync,
  fn: () => T,
  maxRetries = 3,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return runInTransaction(db, fn);
    } catch (err) {
      if (attempt < maxRetries && (isRetryableSqliteError(err) || (err instanceof AppError && err.status === 409 && err.message.includes('Concurrent')))) {
        attempt += 1;
        const backoffMs = 10 + Math.floor(Math.random() * 25) * attempt;
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }
      if (isRetryableSqliteError(err)) {
        throw new AppError(409, 'CONFLICT', 'Concurrent ledger update conflict. Please retry.');
      }
      throw err;
    }
  }
}

export function getAllLedgerEntries(db: DatabaseSync, flatId: string): StoredLedgerEntry[] {
  const rows = db
    .prepare('SELECT * FROM ledger_entries WHERE flat_id = ? ORDER BY seq ASC')
    .all(flatId) as unknown as LedgerRow[];
  return rows.map(rowToStoredEntry);
}

export function getPaginatedLedgerEntries(
  db: DatabaseSync,
  flatId: string,
  options: { limit: number; after: number },
): { entries: StoredLedgerEntry[]; hasMore: boolean; total: number } {
  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM ledger_entries WHERE flat_id = ?')
    .get(flatId) as { cnt: number };

  const rows = db
    .prepare('SELECT * FROM ledger_entries WHERE flat_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?')
    .all(flatId, options.after, options.limit + 1) as unknown as LedgerRow[];

  const hasMore = rows.length > options.limit;
  const sliced = hasMore ? rows.slice(0, options.limit) : rows;
  return {
    entries: sliced.map(rowToStoredEntry),
    hasMore,
    total: Number(countRow.cnt ?? 0),
  };
}

export function getLedgerEntryBySeq(
  db: DatabaseSync,
  flatId: string,
  seq: number,
): StoredLedgerEntry | null {
  const row = db
    .prepare('SELECT * FROM ledger_entries WHERE flat_id = ? AND seq = ?')
    .get(flatId, seq) as LedgerRow | undefined;
  return row ? rowToStoredEntry(row) : null;
}

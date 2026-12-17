import crypto from 'node:crypto';
import type { ClientSession } from 'mongodb';
import {
  computeHash,
  GENESIS_PREV_HASH,
  type ActorRole,
  type InspectionPhase,
  type LedgerEntryRecord,
  type LedgerEntryType,
} from '../../shared/hashchain.ts';
import type { AppDatabase, LedgerEntryDoc } from '../config/db.ts';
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

function docToStoredEntry(doc: LedgerEntryDoc): StoredLedgerEntry {
  return {
    id: doc._id,
    flatId: doc.flatId,
    seq: doc.seq,
    type: doc.type,
    phase: doc.phase ?? null,
    itemId: doc.itemId ?? null,
    actorId: doc.actorId ?? null,
    actorRole: doc.actorRole,
    payload: doc.payload,
    prevHash: doc.prevHash,
    hash: doc.hash,
    idempotencyKey: doc.idempotencyKey ?? null,
    createdAt: doc.createdAt,
  };
}

export async function appendEntryInTx(
  db: AppDatabase,
  input: AppendEntryInput,
  session?: ClientSession,
): Promise<{ entry: StoredLedgerEntry; created: boolean }> {
  const cleanKey = input.idempotencyKey?.trim() || null;

  if (cleanKey) {
    const existing = await db.ledgerEntries.findOne(
      { flatId: input.flatId, idempotencyKey: cleanKey },
      session,
    );
    if (existing) {
      return { entry: docToStoredEntry(existing), created: false };
    }
  }

  const flat = await db.flats.findOne({ _id: input.flatId }, session);
  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  const seq = flat.chainHeadSeq + 1;
  const prevHash = flat.chainHeadSeq === 0 ? GENESIS_PREV_HASH : flat.chainHeadHash;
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
  const doc: LedgerEntryDoc = {
    _id: id,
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
    ...(cleanKey ? { idempotencyKey: cleanKey } : {}),
    createdAt,
  };

  await db.ledgerEntries.insertOne(doc, session);

  const headUpdate = await db.flats.updateOne(
    { _id: input.flatId, chainHeadSeq: flat.chainHeadSeq },
    {
      $set: {
        chainHeadSeq: seq,
        chainHeadHash: hash,
        updatedAt: createdAt,
      },
    },
    session,
  );

  if (headUpdate.matchedCount !== 1) {
    throw new AppError(409, 'CONFLICT', 'Concurrent ledger modification detected.');
  }

  return {
    created: true,
    entry: docToStoredEntry(doc),
  };
}

function isRetryableMongoError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: number }).code;
  const msg = err.message.toLowerCase();
  const labels = (err as { errorLabels?: unknown }).errorLabels;
  const hasTransientLabel =
    Array.isArray(labels) && labels.includes('TransientTransactionError');
  return (
    code === 11000 ||
    code === 112 ||
    hasTransientLabel ||
    msg.includes('write conflict') ||
    msg.includes('e11000')
  );
}

export async function runWithOptimisticRetry<T>(
  db: AppDatabase,
  fn: (session?: ClientSession) => Promise<T>,
  maxRetries = 3,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await db.runInTransaction((session) => fn(session));
    } catch (err) {
      if (
        attempt < maxRetries &&
        (isRetryableMongoError(err) ||
          (err instanceof AppError && err.status === 409 && err.message.includes('Concurrent')))
      ) {
        attempt += 1;
        const backoffMs = 15 + Math.floor(Math.random() * 25) * attempt;
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }
      if (isRetryableMongoError(err)) {
        throw new AppError(409, 'CONFLICT', 'Concurrent ledger update conflict. Please retry.');
      }
      throw err;
    }
  }
}

export async function getAllLedgerEntries(
  db: AppDatabase,
  flatId: string,
  session?: ClientSession,
): Promise<StoredLedgerEntry[]> {
  const docs = await db.ledgerEntries.findMany({ flatId }, { sort: { seq: 1 } }, session);
  return docs.map(docToStoredEntry);
}

export async function getPaginatedLedgerEntries(
  db: AppDatabase,
  flatId: string,
  options: { limit: number; after: number },
): Promise<{ entries: StoredLedgerEntry[]; hasMore: boolean; total: number }> {
  const total = await db.ledgerEntries.countDocuments({ flatId });
  const docs = await db.ledgerEntries.findMany(
    { flatId, seq: { $gt: options.after } },
    { sort: { seq: 1 }, limit: options.limit + 1 },
  );

  const hasMore = docs.length > options.limit;
  const sliced = hasMore ? docs.slice(0, options.limit) : docs;
  return {
    entries: sliced.map(docToStoredEntry),
    hasMore,
    total,
  };
}

export async function getLedgerEntryBySeq(
  db: AppDatabase,
  flatId: string,
  seq: number,
  session?: ClientSession,
): Promise<StoredLedgerEntry | null> {
  const doc = await db.ledgerEntries.findOne({ flatId, seq }, session);
  return doc ? docToStoredEntry(doc) : null;
}

import crypto from 'node:crypto';
import type { Filter } from 'mongodb';
import {
  connectMongoDatabase,
  type AppDatabase,
  type CollectionQueryOptions,
  type DataCollection,
  type FlatDoc,
  type LedgerEntryDoc,
  type ReportDoc,
  type StoredFileDoc,
  type UploadDoc,
  type UserDoc,
} from '../../config/db.ts';
import type { AppConfig } from '../../config/env.ts';
import { AppError } from '../../lib/errors.ts';

function getByPath(obj: unknown, pathStr: string): unknown {
  const parts = pathStr.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function setByPath(obj: Record<string, unknown>, pathStr: string, value: unknown): void {
  const parts = pathStr.split('.');
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

function matchesFilter<T>(doc: T, filter: Filter<T>): boolean {
  for (const [key, cond] of Object.entries(filter as Record<string, unknown>)) {
    const actual = getByPath(doc, key);
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      const opObj = cond as Record<string, unknown>;
      if ('$in' in opObj && Array.isArray(opObj.$in)) {
        if (!opObj.$in.includes(actual)) return false;
        continue;
      }
      if ('$gt' in opObj) {
        if (!(typeof actual === 'number' && actual > Number(opObj.$gt))) return false;
        continue;
      }
    }
    if (Array.isArray(actual)) {
      if (!actual.includes(cond)) return false;
    } else if (key.includes('.')) {
      // Handle array-of-objects match like 'members.userId' or 'invite.tokenHash'
      const [first, ...rest] = key.split('.');
      const rootVal = (doc as Record<string, unknown>)[first];
      if (Array.isArray(rootVal)) {
        const subPath = rest.join('.');
        if (!rootVal.some((item) => getByPath(item, subPath) === cond)) return false;
      } else if (actual !== cond) {
        return false;
      }
    } else if (actual !== cond) {
      return false;
    }
  }
  return true;
}

function createMemoryCollection<T extends { _id: string }>(
  uniqueCheck?: (doc: T, existing: T[]) => void,
): DataCollection<T> & { _rows: T[] } {
  const rows: T[] = [];

  return {
    _rows: rows,
    async findOne(filter) {
      const found = rows.find((r) => matchesFilter(r, filter));
      return found ? structuredClone(found) : null;
    },
    async findMany(filter, options: CollectionQueryOptions = {}) {
      let out = rows.filter((r) => matchesFilter(r, filter)).map((r) => structuredClone(r));
      if (options.sort) {
        const entries = Object.entries(options.sort);
        out.sort((a, b) => {
          for (const [field, dir] of entries) {
            const va = getByPath(a, field) as string | number;
            const vb = getByPath(b, field) as string | number;
            if (va < vb) return -1 * dir;
            if (va > vb) return 1 * dir;
          }
          return 0;
        });
      }
      if (options.skip) out = out.slice(options.skip);
      if (options.limit) out = out.slice(0, options.limit);
      return out;
    },
    async insertOne(doc) {
      if (rows.some((r) => r._id === doc._id)) {
        const err = new Error('E11000 duplicate _id');
        (err as { code?: number }).code = 11000;
        throw err;
      }
      if (uniqueCheck) uniqueCheck(doc, rows);
      rows.push(structuredClone(doc));
    },
    async updateOne(filter, update) {
      const idx = rows.findIndex((r) => matchesFilter(r, filter));
      if (idx === -1) return { matchedCount: 0, modifiedCount: 0 };
      const target = structuredClone(rows[idx]) as unknown as Record<string, unknown>;
      if (update.$set) {
        for (const [k, v] of Object.entries(update.$set)) {
          if (k.includes('.')) setByPath(target, k, v);
          else target[k] = structuredClone(v);
        }
      }
      rows[idx] = target as unknown as T;
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async countDocuments(filter) {
      return rows.filter((r) => matchesFilter(r, filter)).length;
    },
  };
}

export function createMemoryMongoDatabase(): AppDatabase {
  const users = createMemoryCollection<UserDoc>((doc, existing) => {
    if (existing.some((u) => u.email === doc.email)) {
      const err = new Error('E11000 duplicate key error on users.email');
      (err as { code?: number }).code = 11000;
      throw err;
    }
  });

  const flats = createMemoryCollection<FlatDoc>();

  const ledgerEntries = createMemoryCollection<LedgerEntryDoc>((doc, existing) => {
    if (existing.some((e) => e.flatId === doc.flatId && e.seq === doc.seq)) {
      const err = new Error('E11000 duplicate key error on ledger_entries (flatId, seq)');
      (err as { code?: number }).code = 11000;
      throw err;
    }
    if (
      doc.idempotencyKey &&
      existing.some((e) => e.flatId === doc.flatId && e.idempotencyKey === doc.idempotencyKey)
    ) {
      const err = new Error('E11000 duplicate key error on ledger_entries (flatId, idempotencyKey)');
      (err as { code?: number }).code = 11000;
      throw err;
    }
  });

  const uploads = createMemoryCollection<UploadDoc>();

  const reports = createMemoryCollection<ReportDoc>((doc, existing) => {
    if (existing.some((r) => r.shareTokenHash === doc.shareTokenHash)) {
      const err = new Error('E11000 duplicate key error on reports.shareTokenHash');
      (err as { code?: number }).code = 11000;
      throw err;
    }
  });

  const storedFiles = createMemoryCollection<StoredFileDoc>();

  let txQueue = Promise.resolve();

  return {
    users,
    flats,
    ledgerEntries,
    uploads,
    reports,
    storedFiles,
    async runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
      const run = async () => {
        const snapUsers = structuredClone(users._rows);
        const snapFlats = structuredClone(flats._rows);
        const snapEntries = structuredClone(ledgerEntries._rows);
        const snapUploads = structuredClone(uploads._rows);
        const snapReports = structuredClone(reports._rows);
        const snapFiles = structuredClone(storedFiles._rows);
        try {
          return await fn();
        } catch (err) {
          users._rows.splice(0, users._rows.length, ...snapUsers);
          flats._rows.splice(0, flats._rows.length, ...snapFlats);
          ledgerEntries._rows.splice(0, ledgerEntries._rows.length, ...snapEntries);
          uploads._rows.splice(0, uploads._rows.length, ...snapUploads);
          reports._rows.splice(0, reports._rows.length, ...snapReports);
          storedFiles._rows.splice(0, storedFiles._rows.length, ...snapFiles);
          throw err;
        }
      };

      const next = txQueue.then(run, run);
      txQueue = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    },
    async runInTransactionWithRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
      let attempt = 0;
      while (true) {
        try {
          return await this.runInTransaction(fn);
        } catch (err) {
          const code = err instanceof Error ? (err as { code?: number }).code : undefined;
          const retryable =
            code === 11000 ||
            code === 112 ||
            (err instanceof Error &&
              err.message.toLowerCase().includes('concurrent'));
          if (attempt < maxRetries && retryable) {
            attempt += 1;
            continue;
          }
          if (code === 11000 || code === 112) {
            throw new AppError(409, 'CONFLICT', 'Concurrent update conflict. Please retry.');
          }
          throw err;
        }
      }
    },
    async close() {
      // no-op
    },
  };
}

export async function getTestDatabase(config: AppConfig): Promise<AppDatabase> {
  const testUri = process.env.TEST_MONGODB_URI?.trim();
  if (testUri) {
    return connectMongoDatabase({
      ...config,
      mongoUri: testUri,
      mongoDbName: `dp_test_${crypto.randomUUID().slice(0, 8)}`,
    });
  }
  return createMemoryMongoDatabase();
}

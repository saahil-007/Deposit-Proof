import {
  Binary,
  MongoClient,
  type ClientSession,
  type Collection,
  type Db,
  type Filter,
} from 'mongodb';
import type { ActorRole, InspectionPhase, LedgerEntryType } from '../../shared/hashchain.ts';
import type { FlatMemberRole, FlatStatus } from '../../shared/validators.ts';
import type { AppConfig } from './env.ts';

export interface UserDoc {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface FlatMemberDoc {
  userId: string;
  role: FlatMemberRole;
  joinedAt: string;
}

export interface FlatInviteDoc {
  tokenHash: string;
  role: FlatMemberRole;
  expiresAt: string;
  usedAt: string | null;
}

export interface FlatDoc {
  _id: string;
  title: string;
  address: string;
  tenancyStartDate: string;
  depositAmountPaise: number;
  status: FlatStatus;
  members: FlatMemberDoc[];
  invite: FlatInviteDoc | null;
  lockApprovals: {
    moveIn: string[];
    moveOut: string[];
  };
  chainHeadSeq: number;
  chainHeadHash: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntryDoc {
  _id: string;
  flatId: string;
  seq: number;
  type: LedgerEntryType;
  phase: InspectionPhase;
  itemId: string | null;
  actorId: string | null;
  actorRole: ActorRole;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface UploadDoc {
  _id: string;
  flatId: string;
  uploaderId: string;
  storageKey: string;
  sha256: string;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: number;
  exifTakenAt: string | null;
  usedInSeq: number | null;
  createdAt: string;
}

export interface ReportDoc {
  _id: string;
  flatId: string;
  generatedBy: string;
  headSeq: number;
  headHash: string;
  pdfSha256: string;
  pdfStorageKey: string;
  shareTokenHash: string;
  shareExpiresAt: string;
  receiptSignature: string;
  createdAt: string;
}

export interface StoredFileDoc {
  _id: string;
  data: Binary | Buffer | Uint8Array;
  createdAt: string;
}

export interface CollectionQueryOptions {
  sort?: Record<string, 1 | -1>;
  skip?: number;
  limit?: number;
}

export interface DataCollection<T extends { _id: string }> {
  findOne(filter: Filter<T>, session?: ClientSession): Promise<T | null>;
  findMany(filter: Filter<T>, options?: CollectionQueryOptions, session?: ClientSession): Promise<T[]>;
  insertOne(doc: T, session?: ClientSession): Promise<void>;
  updateOne(
    filter: Filter<T>,
    update: { $set?: Partial<T>; $push?: Record<string, unknown> },
    session?: ClientSession,
  ): Promise<{ matchedCount: number; modifiedCount: number }>;
  countDocuments(filter: Filter<T>, session?: ClientSession): Promise<number>;
}

export interface AppDatabase {
  users: DataCollection<UserDoc>;
  flats: DataCollection<FlatDoc>;
  ledgerEntries: DataCollection<LedgerEntryDoc>;
  uploads: DataCollection<UploadDoc>;
  reports: DataCollection<ReportDoc>;
  storedFiles: DataCollection<StoredFileDoc>;
  runInTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function wrapMongoCollection<T extends { _id: string }>(col: Collection<T>): DataCollection<T> {
  return {
    async findOne(filter, session) {
      return (await col.findOne(filter, session ? { session } : undefined)) as T | null;
    },
    async findMany(filter, options = {}, session) {
      let cursor = col.find(filter, session ? { session } : undefined);
      if (options.sort) cursor = cursor.sort(options.sort);
      if (options.skip) cursor = cursor.skip(options.skip);
      if (options.limit) cursor = cursor.limit(options.limit);
      return (await cursor.toArray()) as T[];
    },
    async insertOne(doc, session) {
      await col.insertOne(doc as never, session ? { session } : undefined);
    },
    async updateOne(filter, update, session) {
      const res = await col.updateOne(
        filter,
        update as never,
        session ? { session } : undefined,
      );
      return {
        matchedCount: res.matchedCount,
        modifiedCount: res.modifiedCount,
      };
    },
    async countDocuments(filter, session) {
      return col.countDocuments(filter, session ? { session } : undefined);
    },
  };
}

async function ensureIndexes(db: Db) {
  await db.collection<UserDoc>('users').createIndex({ email: 1 }, { unique: true });

  await db.collection<FlatDoc>('flats').createIndex({ 'members.userId': 1 });
  await db.collection<FlatDoc>('flats').createIndex({ 'invite.tokenHash': 1 }, { sparse: true });
  await db.collection<FlatDoc>('flats').createIndex({ updatedAt: -1 });

  await db
    .collection<LedgerEntryDoc>('ledger_entries')
    .createIndex({ flatId: 1, seq: 1 }, { unique: true });
  await db
    .collection<LedgerEntryDoc>('ledger_entries')
    .createIndex({ flatId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });
  await db
    .collection<LedgerEntryDoc>('ledger_entries')
    .createIndex({ flatId: 1, itemId: 1, seq: 1 });

  await db.collection<UploadDoc>('uploads').createIndex({ flatId: 1 });

  await db.collection<ReportDoc>('reports').createIndex({ flatId: 1, createdAt: -1 });
  await db.collection<ReportDoc>('reports').createIndex({ shareTokenHash: 1 }, { unique: true });
}

function isUnsupportedTransactionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: number }).code;
  const msg = err.message.toLowerCase();
  return (
    code === 20 ||
    msg.includes('transaction numbers are only allowed on a replica set') ||
    msg.includes('does not support transactions')
  );
}

export async function connectMongoDatabase(config: AppConfig): Promise<AppDatabase> {
  if (!config.mongoUri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB.');
  }

  const client = new MongoClient(config.mongoUri, {
    serverSelectionTimeoutMS: 8000,
  });
  await client.connect();
  const db = client.db(config.mongoDbName);
  await db.command({ ping: 1 });
  await ensureIndexes(db);

  let transactionsSupported: boolean | null = null;

  return {
    users: wrapMongoCollection(db.collection<UserDoc>('users')),
    flats: wrapMongoCollection(db.collection<FlatDoc>('flats')),
    ledgerEntries: wrapMongoCollection(db.collection<LedgerEntryDoc>('ledger_entries')),
    uploads: wrapMongoCollection(db.collection<UploadDoc>('uploads')),
    reports: wrapMongoCollection(db.collection<ReportDoc>('reports')),
    storedFiles: wrapMongoCollection(db.collection<StoredFileDoc>('stored_files')),

    async runInTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
      if (transactionsSupported === false) {
        return fn(undefined);
      }

      const session = client.startSession();
      try {
        let result!: T;
        await session.withTransaction(async () => {
          result = await fn(session);
        });
        transactionsSupported = true;
        return result;
      } catch (err) {
        if (isUnsupportedTransactionError(err)) {
          transactionsSupported = false;
          return fn(undefined);
        }
        throw err;
      } finally {
        await session.endSession();
      }
    },

    async close() {
      await client.close();
    },
  };
}

import {
  Binary,
  MongoClient,
  type ClientSession,
  type Collection,
  type CreateIndexesOptions,
  type Db,
  type Filter,
  type IndexSpecification,
} from 'mongodb';
import type { ActorRole, InspectionPhase, LedgerEntryType } from '../../shared/hashchain.ts';
import type { FlatMemberRole, FlatStatus } from '../../shared/validators.ts';
import { AppError } from '../lib/errors.ts';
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
  runInTransactionWithRetry<T>(
    fn: (session?: ClientSession) => Promise<T>,
    maxRetries?: number,
  ): Promise<T>;
  close(): Promise<void>;
}

export function requireDatabase(getDb: () => AppDatabase | null): AppDatabase {
  const db = getDb();
  if (!db) {
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'MongoDB is not connected. Set MONGODB_URI in your environment secrets and restart the server.',
    );
  }
  return db;
}

export function isMongoConflictOrTransientError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: number }).code;
  const msg = err.message.toLowerCase();
  const labels = (err as { errorLabels?: unknown }).errorLabels;
  const hasTransientLabel =
    Array.isArray(labels) &&
    (labels.includes('TransientTransactionError') ||
      labels.includes('UnknownTransactionCommitResult'));
  return (
    code === 11000 ||
    code === 112 ||
    hasTransientLabel ||
    msg.includes('write conflict') ||
    msg.includes('writeconflict') ||
    msg.includes('e11000')
  );
}

export function isMongoConnectivityError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const name = err.name || '';
  return (
    name === 'MongoNetworkError' ||
    name === 'MongoNetworkTimeoutError' ||
    name === 'MongoServerSelectionError' ||
    name === 'MongoWaitQueueTimeoutError' ||
    name === 'MongoPoolClearedError' ||
    name === 'MongoNotConnectedError'
  );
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

class MongoCollectionWrapper<T extends { _id: string }> implements DataCollection<T> {
  private readonly col: Collection<T>;

  constructor(col: Collection<T>) {
    this.col = col;
  }

  async findOne(filter: Filter<T>, session?: ClientSession): Promise<T | null> {
    return (await this.col.findOne(filter, session ? { session } : undefined)) as T | null;
  }

  async findMany(
    filter: Filter<T>,
    options: CollectionQueryOptions = {},
    session?: ClientSession,
  ): Promise<T[]> {
    let cursor = this.col.find(filter, session ? { session } : undefined);
    if (options.sort) cursor = cursor.sort(options.sort);
    if (options.skip) cursor = cursor.skip(options.skip);
    if (options.limit) cursor = cursor.limit(options.limit);
    return (await cursor.toArray()) as T[];
  }

  async insertOne(doc: T, session?: ClientSession): Promise<void> {
    await this.col.insertOne(doc as never, session ? { session } : undefined);
  }

  async updateOne(
    filter: Filter<T>,
    update: { $set?: Partial<T>; $push?: Record<string, unknown> },
    session?: ClientSession,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    const res = await this.col.updateOne(
      filter,
      update as never,
      session ? { session } : undefined,
    );
    return {
      matchedCount: res.matchedCount,
      modifiedCount: res.modifiedCount,
    };
  }

  async countDocuments(filter: Filter<T>, session?: ClientSession): Promise<number> {
    return this.col.countDocuments(filter, session ? { session } : undefined);
  }
}

class MongoAppDatabase implements AppDatabase {
  private readonly client: MongoClient;
  private transactionsSupported: boolean | null = null;

  readonly users: DataCollection<UserDoc>;
  readonly flats: DataCollection<FlatDoc>;
  readonly ledgerEntries: DataCollection<LedgerEntryDoc>;
  readonly uploads: DataCollection<UploadDoc>;
  readonly reports: DataCollection<ReportDoc>;
  readonly storedFiles: DataCollection<StoredFileDoc>;

  constructor(client: MongoClient, db: Db) {
    this.client = client;
    this.users = new MongoCollectionWrapper(db.collection<UserDoc>('users'));
    this.flats = new MongoCollectionWrapper(db.collection<FlatDoc>('flats'));
    this.ledgerEntries = new MongoCollectionWrapper(db.collection<LedgerEntryDoc>('ledger_entries'));
    this.uploads = new MongoCollectionWrapper(db.collection<UploadDoc>('uploads'));
    this.reports = new MongoCollectionWrapper(db.collection<ReportDoc>('reports'));
    this.storedFiles = new MongoCollectionWrapper(db.collection<StoredFileDoc>('stored_files'));
  }

  async runInTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
    if (this.transactionsSupported === false) {
      return fn(undefined);
    }

    const session = this.client.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      this.transactionsSupported = true;
      return result;
    } catch (err) {
      if (isUnsupportedTransactionError(err)) {
        this.transactionsSupported = false;
        return fn(undefined);
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  async runInTransactionWithRetry<T>(
    fn: (session?: ClientSession) => Promise<T>,
    maxRetries = 3,
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await this.runInTransaction(fn);
      } catch (err) {
        const retryableAppConflict =
          err instanceof AppError && err.status === 409 && err.message.includes('Concurrent');
        if (attempt < maxRetries && (isMongoConflictOrTransientError(err) || retryableAppConflict)) {
          attempt += 1;
          const backoffMs = 20 + Math.floor(Math.random() * 30) * attempt;
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
          continue;
        }
        if (isMongoConflictOrTransientError(err)) {
          throw new AppError(409, 'CONFLICT', 'Concurrent update conflict. Please retry.');
        }
        throw err;
      }
    }
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

async function createIndexSafe<T extends { _id: string }>(
  col: Collection<T>,
  spec: IndexSpecification,
  options?: CreateIndexesOptions,
) {
  try {
    await col.createIndex(spec, options);
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code === 85 || code === 86) {
      // Index already exists with compatible key/options on existing Atlas cluster
      return;
    }
    throw err;
  }
}

async function ensureIndexes(db: Db) {
  await createIndexSafe(db.collection<UserDoc>('users'), { email: 1 }, { unique: true });

  await createIndexSafe(db.collection<FlatDoc>('flats'), { 'members.userId': 1 });
  await createIndexSafe(
    db.collection<FlatDoc>('flats'),
    { 'invite.tokenHash': 1 },
    { sparse: true },
  );
  await createIndexSafe(db.collection<FlatDoc>('flats'), { updatedAt: -1 });

  const ledgerCol = db.collection<LedgerEntryDoc>('ledger_entries');
  try {
    const existingLedgerIndexes = await ledgerCol.indexes();
    const legacyIdemIdx = existingLedgerIndexes.find(
      (idx) =>
        idx.name === 'flatId_1_idempotencyKey_1' &&
        !idx.partialFilterExpression,
    );
    if (legacyIdemIdx?.name) {
      await ledgerCol.dropIndex(legacyIdemIdx.name);
    }
  } catch {
    // Collection may not exist yet on a fresh cluster; createIndex will initialize it
  }

  await createIndexSafe(ledgerCol, { flatId: 1, seq: 1 }, { unique: true });
  await createIndexSafe(
    ledgerCol,
    { flatId: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
  );
  await createIndexSafe(ledgerCol, {
    flatId: 1,
    itemId: 1,
    seq: 1,
  });

  await createIndexSafe(db.collection<UploadDoc>('uploads'), { flatId: 1 });

  await createIndexSafe(db.collection<ReportDoc>('reports'), { flatId: 1, createdAt: -1 });
  await createIndexSafe(
    db.collection<ReportDoc>('reports'),
    { shareTokenHash: 1 },
    { unique: true },
  );
}

export async function connectMongoDatabase(config: AppConfig): Promise<AppDatabase> {
  if (!config.mongoUri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB.');
  }

  const client = new MongoClient(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 30000,
    maxPoolSize: 10,
    minPoolSize: 0,
    maxIdleTimeMS: 60000,
    retryWrites: true,
    retryReads: true,
  });
  await client.connect();
  const db = client.db(config.mongoDbName);
  await db.command({ ping: 1 });
  await ensureIndexes(db);

  return new MongoAppDatabase(client, db);
}

import { Binary } from 'mongodb';
import type { AppDatabase } from '../config/db.ts';
import { AppError } from '../lib/errors.ts';
import type { StorageAdapter } from './localDisk.ts';

function toNodeBuffer(data: Binary | Buffer | Uint8Array): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (data && typeof data === 'object' && 'buffer' in data) {
    return Buffer.from((data as Binary).buffer);
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Corrupted binary payload in stored file.');
}

export class MongoBlobStorage implements StorageAdapter {
  private readonly db: AppDatabase;

  constructor(db: AppDatabase) {
    this.db = db;
  }

  async put(key: string, buffer: Buffer): Promise<void> {
    const cleaned = key.replace(/^[/\\]+/, '');
    if (!cleaned || cleaned.includes('..')) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid storage key.');
    }

    const existing = await this.db.storedFiles.findOne({ _id: cleaned });
    const now = new Date().toISOString();
    const binaryData = new Binary(buffer);

    if (existing) {
      await this.db.storedFiles.updateOne(
        { _id: cleaned },
        { $set: { data: binaryData, createdAt: now } },
      );
      return;
    }

    await this.db.storedFiles.insertOne({
      _id: cleaned,
      data: binaryData,
      createdAt: now,
    });
  }

  async get(key: string): Promise<Buffer> {
    const cleaned = key.replace(/^[/\\]+/, '');
    const doc = await this.db.storedFiles.findOne({ _id: cleaned });
    if (!doc) {
      throw new AppError(404, 'NOT_FOUND', 'Stored file not found.');
    }
    return toNodeBuffer(doc.data);
  }

  async exists(key: string): Promise<boolean> {
    const cleaned = key.replace(/^[/\\]+/, '');
    const doc = await this.db.storedFiles.findOne({ _id: cleaned });
    return doc !== null;
  }
}

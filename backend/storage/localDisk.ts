import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../lib/errors.ts';

export interface StorageAdapter {
  put(key: string, buffer: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
}

export class LocalDiskStorage implements StorageAdapter {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(key: string): string {
    const cleaned = key.replace(/^[/\\]+/, '');
    const resolved = path.resolve(this.baseDir, cleaned);
    if (resolved !== this.baseDir && !resolved.startsWith(this.baseDir + path.sep)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid storage key.');
    }
    return resolved;
  }

  async put(key: string, buffer: Buffer): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, buffer);
  }

  async get(key: string): Promise<Buffer> {
    const target = this.resolveSafePath(key);
    try {
      return await fs.readFile(target);
    } catch {
      throw new AppError(404, 'NOT_FOUND', 'Stored file not found.');
    }
  }

  async exists(key: string): Promise<boolean> {
    const target = this.resolveSafePath(key);
    try {
      await fs.access(target);
      return true;
    } catch {
      return false;
    }
  }
}

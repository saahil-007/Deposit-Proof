import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { fileTypeFromBuffer } from 'file-type';
import { sha256Buffer } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface UploadRecord {
  id: string;
  flatId: string;
  uploaderId: string;
  storageKey: string;
  sha256: string;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: number;
  usedInSeq: number | null;
  createdAt: string;
}

export async function savePhotoUpload(
  db: DatabaseSync,
  storage: StorageAdapter,
  params: {
    flatId: string;
    uploaderId: string;
    buffer: Buffer;
    declaredMime: string;
  },
): Promise<{ uploadId: string; sha256: string; mime: string; bytes: number }> {
  const { flatId, uploaderId, buffer } = params;

  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Empty file upload.');
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Photo exceeds the 5 MB upload limit.');
  }

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || !ALLOWED_MIMES[detected.mime]) {
    throw new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Only JPEG, PNG, and WebP photos are supported.',
    );
  }

  const ext = ALLOWED_MIMES[detected.mime];
  const uploadId = crypto.randomUUID();
  const storageKey = `${flatId}/${uploadId}.${ext}`;
  const sha256 = sha256Buffer(buffer);
  const now = new Date().toISOString();

  await storage.put(storageKey, buffer);

  db.prepare(
    `INSERT INTO uploads (
      id, flat_id, uploader_id, storage_key, sha256, mime, bytes, exif_taken_at, used_in_seq, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
  ).run(uploadId, flatId, uploaderId, storageKey, sha256, detected.mime, buffer.length, now);

  return {
    uploadId,
    sha256,
    mime: detected.mime,
    bytes: buffer.length,
  };
}

export async function getPhotoForMember(
  db: DatabaseSync,
  storage: StorageAdapter,
  flatId: string,
  uploadId: string,
): Promise<{ buffer: Buffer; mime: string; sha256: string }> {
  const row = db
    .prepare('SELECT storage_key, mime, sha256 FROM uploads WHERE id = ? AND flat_id = ?')
    .get(uploadId, flatId) as { storage_key: string; mime: string; sha256: string } | undefined;

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Photo not found.');
  }

  const buffer = await storage.get(row.storage_key);
  return {
    buffer,
    mime: row.mime,
    sha256: row.sha256,
  };
}

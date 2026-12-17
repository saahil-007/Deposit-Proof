import crypto from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import type { AppDatabase, UploadDoc } from '../config/db.ts';
import { sha256Buffer } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export async function savePhotoUpload(
  db: AppDatabase,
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

  const doc: UploadDoc = {
    _id: uploadId,
    flatId,
    uploaderId,
    storageKey,
    sha256,
    mime: detected.mime as 'image/jpeg' | 'image/png' | 'image/webp',
    bytes: buffer.length,
    exifTakenAt: null,
    usedInSeq: null,
    createdAt: now,
  };

  await db.uploads.insertOne(doc);

  return {
    uploadId,
    sha256,
    mime: detected.mime,
    bytes: buffer.length,
  };
}

export async function getPhotoForMember(
  db: AppDatabase,
  storage: StorageAdapter,
  flatId: string,
  uploadId: string,
): Promise<{ buffer: Buffer; mime: string; sha256: string }> {
  const row = await db.uploads.findOne({ _id: uploadId, flatId });

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Photo not found.');
  }

  const buffer = await storage.get(row.storageKey);
  return {
    buffer,
    mime: row.mime,
    sha256: row.sha256,
  };
}

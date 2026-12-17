import type { NextFunction, Request, Response } from 'express';
import type { AppDatabase } from '../config/db.ts';
import { AppError } from '../lib/errors.ts';
import { getPhotoForMember, savePhotoUpload } from '../services/upload.service.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

function requireDb(getDb: () => AppDatabase | null): AppDatabase {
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

export function createUploadController(getDb: () => AppDatabase | null, storage: StorageAdapter) {
  return {
    async upload(req: Request, res: Response, next: NextFunction) {
      try {
        if (!req.file) {
          throw new AppError(400, 'VALIDATION_ERROR', 'No photo file provided.');
        }

        const result = await savePhotoUpload(requireDb(getDb), storage, {
          flatId: String(req.params.id),
          uploaderId: req.authUser!.id,
          buffer: req.file.buffer,
          declaredMime: req.file.mimetype,
        });

        res.status(201).json({ data: result });
      } catch (err) {
        next(err);
      }
    },

    async download(req: Request, res: Response, next: NextFunction) {
      try {
        const photo = await getPhotoForMember(
          requireDb(getDb),
          storage,
          String(req.params.id),
          String(req.params.uploadId),
        );
        res.setHeader('Content-Type', photo.mime);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(photo.buffer);
      } catch (err) {
        next(err);
      }
    },
  };
}

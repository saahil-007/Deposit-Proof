import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type { DatabaseSync } from 'node:sqlite';
import { createUploadController } from '../controllers/upload.controller.ts';
import { MAX_UPLOAD_BYTES } from '../services/upload.service.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

export function createUploadRouter(
  db: DatabaseSync,
  storage: StorageAdapter,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
  uploadLimiter: RequestHandler,
) {
  const router = Router();
  const controller = createUploadController(db, storage);
  const uploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 1,
    },
  });

  router.post(
    '/flats/:id/photos',
    requireAuth,
    requireFlatMember,
    uploadLimiter,
    uploadMiddleware.single('photo'),
    controller.upload,
  );

  router.get(
    '/flats/:id/photos/:uploadId',
    requireAuth,
    requireFlatMember,
    controller.download,
  );

  return router;
}

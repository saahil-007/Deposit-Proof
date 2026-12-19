import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type { AppDatabase } from '../config/db.ts';
import { createUploadController } from '../controllers/upload.controller.ts';
import { validateParam } from '../middleware/validate.ts';
import { MAX_UPLOAD_BYTES } from '../services/upload.service.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

const FLAT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;
const UPLOAD_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;

export function createUploadRouter(
  getDb: () => AppDatabase | null,
  storage: StorageAdapter,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
  uploadLimiter: RequestHandler,
) {
  const router = Router();
  const controller = createUploadController(getDb, storage);
  const validateFlatId = validateParam('id', FLAT_ID_PATTERN, 'Invalid flat identifier.');
  const validateUploadId = validateParam('uploadId', UPLOAD_ID_PATTERN, 'Invalid upload identifier.');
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
    validateFlatId,
    requireFlatMember,
    uploadLimiter,
    uploadMiddleware.single('photo'),
    controller.upload,
  );

  router.get(
    '/flats/:id/photos/:uploadId',
    requireAuth,
    validateFlatId,
    validateUploadId,
    requireFlatMember,
    controller.download,
  );

  return router;
}

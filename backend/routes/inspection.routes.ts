import { Router, type RequestHandler } from 'express';
import { createEntrySchema, ledgerQuerySchema } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import { createInspectionController } from '../controllers/inspection.controller.ts';
import { validateBody, validateParam, validateQuery } from '../middleware/validate.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

const FLAT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;

export function createInspectionRouter(
  getDb: () => AppDatabase | null,
  storage: StorageAdapter,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
) {
  const router = Router();
  const controller = createInspectionController(getDb, storage);
  const validateFlatId = validateParam('id', FLAT_ID_PATTERN, 'Invalid flat identifier.');

  router.post(
    '/flats/:id/entries',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    validateBody(createEntrySchema),
    controller.appendEntry,
  );
  router.post(
    '/flats/:id/phases/:phase/approve-lock',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    controller.approveLock,
  );
  router.post(
    '/flats/:id/phases/move-out/start',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    controller.startMoveOut,
  );
  router.get('/flats/:id/items', requireAuth, validateFlatId, requireFlatMember, controller.getItems);
  router.get(
    '/flats/:id/ledger',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    validateQuery(ledgerQuerySchema),
    controller.getLedger,
  );
  router.get('/flats/:id/verify', requireAuth, validateFlatId, requireFlatMember, controller.verify);

  return router;
}

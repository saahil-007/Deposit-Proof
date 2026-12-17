import { Router, type RequestHandler } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { createEntrySchema, ledgerQuerySchema } from '../../src/lib/validators.ts';
import { createInspectionController } from '../controllers/inspection.controller.ts';
import { validateBody, validateQuery } from '../middleware/validate.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

export function createInspectionRouter(
  db: DatabaseSync,
  storage: StorageAdapter,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
) {
  const router = Router();
  const controller = createInspectionController(db, storage);

  router.post(
    '/flats/:id/entries',
    requireAuth,
    requireFlatMember,
    validateBody(createEntrySchema),
    controller.appendEntry,
  );
  router.post(
    '/flats/:id/phases/:phase/approve-lock',
    requireAuth,
    requireFlatMember,
    controller.approveLock,
  );
  router.post(
    '/flats/:id/phases/move-out/start',
    requireAuth,
    requireFlatMember,
    controller.startMoveOut,
  );
  router.get('/flats/:id/items', requireAuth, requireFlatMember, controller.getItems);
  router.get(
    '/flats/:id/ledger',
    requireAuth,
    requireFlatMember,
    validateQuery(ledgerQuerySchema),
    controller.getLedger,
  );
  router.get('/flats/:id/verify', requireAuth, requireFlatMember, controller.verify);

  return router;
}

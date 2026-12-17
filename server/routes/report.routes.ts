import { Router, type RequestHandler } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import { createReportController } from '../controllers/report.controller.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

export function createReportRouter(
  db: DatabaseSync,
  storage: StorageAdapter,
  config: AppConfig,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
) {
  const router = Router();
  const controller = createReportController(db, storage, config);

  router.get('/flats/:id/diff', requireAuth, requireFlatMember, controller.diff);
  router.post('/flats/:id/report', requireAuth, requireFlatMember, controller.generate);
  router.get('/flats/:id/report/pdf', requireAuth, requireFlatMember, controller.downloadPdf);
  router.get('/flats/:id/receipt', requireAuth, requireFlatMember, controller.receipt);
  router.get('/public/verify/:shareToken', controller.publicVerify);

  return router;
}

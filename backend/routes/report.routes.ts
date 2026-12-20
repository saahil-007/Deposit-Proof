import { Router, type RequestHandler } from 'express';
import type { AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { createReportController } from '../controllers/report.controller.ts';
import { validateParam } from '../middleware/validate.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

const FLAT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;
const SHARE_TOKEN_PATTERN = /^[a-zA-Z0-9_-]{4,128}$/;

export function createReportRouter(
  getDb: () => AppDatabase | null,
  storage: StorageAdapter,
  config: AppConfig,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
) {
  const router = Router();
  const controller = createReportController(getDb, storage, config);
  const validateFlatId = validateParam('id', FLAT_ID_PATTERN, 'Invalid flat identifier.');
  const validateShareToken = validateParam(
    'shareToken',
    SHARE_TOKEN_PATTERN,
    'Invalid verification token format.',
  );

  const validateSampleToken = validateParam(
    'token',
    SHARE_TOKEN_PATTERN,
    'Invalid sample report identifier.',
  );

  router.get('/flats/:id/diff', requireAuth, validateFlatId, requireFlatMember, controller.diff);
  router.post(
    '/flats/:id/report',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    controller.generate,
  );
  router.get(
    '/flats/:id/report/pdf',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    controller.downloadPdf,
  );
  router.get(
    '/flats/:id/receipt',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    controller.receipt,
  );
  router.get('/public/sample-reports', controller.sampleReportsList);
  router.get('/public/sample-reports/:token', validateSampleToken, controller.sampleReportDetail);
  router.get('/public/sample-reports/:token/pdf', validateSampleToken, controller.sampleReportPdf);
  router.get(
    '/public/sample-reports/:token/receipt',
    validateSampleToken,
    controller.sampleReportReceipt,
  );
  router.get('/public/verify/:shareToken', validateShareToken, controller.publicVerify);
  router.get('/public/verify/:shareToken/pdf', validateShareToken, controller.publicVerifyPdf);
  router.get(
    '/public/verify/:shareToken/receipt',
    validateShareToken,
    controller.publicVerifyReceipt,
  );

  return router;
}

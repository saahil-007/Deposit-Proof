import { Router, type RequestHandler } from 'express';
import { createFlatSchema, flatsQuerySchema } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { createFlatController } from '../controllers/flat.controller.ts';
import { validateBody, validateParam, validateQuery } from '../middleware/validate.ts';

const FLAT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;
const INVITE_TOKEN_PATTERN = /^[a-zA-Z0-9_-]{16,128}$/;

export function createFlatRouter(
  getDb: () => AppDatabase | null,
  config: AppConfig,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
) {
  const router = Router();
  const controller = createFlatController(getDb, config);
  const validateFlatId = validateParam('id', FLAT_ID_PATTERN, 'Invalid flat identifier.');
  const validateInviteToken = validateParam('token', INVITE_TOKEN_PATTERN, 'Invalid invite token format.');

  router.post('/flats', requireAuth, validateBody(createFlatSchema), controller.create);
  router.get('/flats', requireAuth, validateQuery(flatsQuerySchema), controller.list);
  router.get('/flats/:id', requireAuth, validateFlatId, requireFlatMember, controller.getById);
  router.post(
    '/flats/:id/invite',
    requireAuth,
    validateFlatId,
    requireFlatMember,
    controller.createInvite,
  );

  router.get('/invites/:token', validateInviteToken, controller.previewInvite);
  router.post('/invites/:token/accept', requireAuth, validateInviteToken, controller.acceptInvite);

  return router;
}

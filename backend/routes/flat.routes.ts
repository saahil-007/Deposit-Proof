import { Router, type RequestHandler } from 'express';
import { createFlatSchema, flatsQuerySchema } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { createFlatController } from '../controllers/flat.controller.ts';
import { validateBody, validateQuery } from '../middleware/validate.ts';

export function createFlatRouter(
  getDb: () => AppDatabase | null,
  config: AppConfig,
  requireAuth: RequestHandler,
  requireFlatMember: RequestHandler,
) {
  const router = Router();
  const controller = createFlatController(getDb, config);

  router.post('/flats', requireAuth, validateBody(createFlatSchema), controller.create);
  router.get('/flats', requireAuth, validateQuery(flatsQuerySchema), controller.list);
  router.get('/flats/:id', requireAuth, requireFlatMember, controller.getById);
  router.post('/flats/:id/invite', requireAuth, requireFlatMember, controller.createInvite);

  router.get('/invites/:token', controller.previewInvite);
  router.post('/invites/:token/accept', requireAuth, controller.acceptInvite);

  return router;
}

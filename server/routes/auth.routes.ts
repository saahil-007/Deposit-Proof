import { Router, type RequestHandler } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import { loginSchema, registerSchema } from '../../src/lib/validators.ts';
import { createAuthController } from '../controllers/auth.controller.ts';
import { validateBody } from '../middleware/validate.ts';

export function createAuthRouter(
  db: DatabaseSync,
  config: AppConfig,
  requireAuth: RequestHandler,
  optionalAuth: RequestHandler,
  authLimiter: RequestHandler,
) {
  const router = Router();
  const controller = createAuthController(db, config);

  router.post('/register', authLimiter, validateBody(registerSchema), controller.register);
  router.post('/login', authLimiter, validateBody(loginSchema), controller.login);
  router.post('/logout', requireAuth, controller.logout);
  router.get('/me', requireAuth, controller.me);
  router.get('/session', optionalAuth, controller.me);

  return router;
}

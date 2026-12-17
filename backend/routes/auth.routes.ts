import { Router, type RequestHandler } from 'express';
import { loginSchema, registerSchema } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { createAuthController } from '../controllers/auth.controller.ts';
import { validateBody } from '../middleware/validate.ts';

export function createAuthRouter(
  getDb: () => AppDatabase | null,
  config: AppConfig,
  requireAuth: RequestHandler,
  optionalAuth: RequestHandler,
  authLimiter: RequestHandler,
) {
  const router = Router();
  const controller = createAuthController(getDb, config);

  router.post('/register', authLimiter, validateBody(registerSchema), controller.register);
  router.post('/login', authLimiter, validateBody(loginSchema), controller.login);
  router.post('/logout', requireAuth, controller.logout);
  router.get('/me', requireAuth, controller.me);
  router.get('/session', optionalAuth, controller.me);

  return router;
}

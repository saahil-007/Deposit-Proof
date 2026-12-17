import type { NextFunction, Request, Response } from 'express';
import type { LoginInput, RegisterInput } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { AppError } from '../lib/errors.ts';
import { clearAuthCookie, setAuthCookie } from '../middleware/auth.ts';
import { getUserById, loginUser, registerUser } from '../services/auth.service.ts';

function requireDb(getDb: () => AppDatabase | null): AppDatabase {
  const db = getDb();
  if (!db) {
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'MongoDB is not connected. Set MONGODB_URI in your environment secrets and restart the server.',
    );
  }
  return db;
}

export function createAuthController(getDb: () => AppDatabase | null, config: AppConfig) {
  return {
    async register(req: Request, res: Response, next: NextFunction) {
      try {
        const db = requireDb(getDb);
        const input = req.body as RegisterInput;
        const { user, token } = await registerUser(db, config, input);
        setAuthCookie(req, res, token);
        res.status(201).json({ data: { user } });
      } catch (err) {
        next(err);
      }
    },

    async login(req: Request, res: Response, next: NextFunction) {
      try {
        const db = requireDb(getDb);
        const input = req.body as LoginInput;
        const { user, token } = await loginUser(db, config, input);
        setAuthCookie(req, res, token);
        res.status(200).json({ data: { user } });
      } catch (err) {
        next(err);
      }
    },

    logout(req: Request, res: Response) {
      clearAuthCookie(req, res);
      res.status(200).json({ data: { ok: true } });
    },

    async me(req: Request, res: Response, next: NextFunction) {
      try {
        const db = getDb();
        if (!db) {
          res.status(200).json({ data: { user: null, dbConfigured: false } });
          return;
        }
        const user = req.authUser ? await getUserById(db, req.authUser.id) : null;
        res.status(200).json({ data: { user, dbConfigured: true } });
      } catch (err) {
        next(err);
      }
    },
  };
}

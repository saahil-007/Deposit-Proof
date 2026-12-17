import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import type { LoginInput, RegisterInput } from '../../src/lib/validators.ts';
import { clearAuthCookie, setAuthCookie } from '../middleware/auth.ts';
import { getUserById, loginUser, registerUser } from '../services/auth.service.ts';

export function createAuthController(db: DatabaseSync, config: AppConfig) {
  return {
    async register(req: Request, res: Response, next: NextFunction) {
      try {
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

    me(req: Request, res: Response) {
      const user = req.authUser ? getUserById(db, req.authUser.id) : null;
      res.status(200).json({ data: { user } });
    },
  };
}

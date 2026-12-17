import type { NextFunction, Request, Response } from 'express';
import type { CreateFlatInput, FlatStatus } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { AppError } from '../lib/errors.ts';
import {
  acceptFlatInvite,
  createFlat,
  createFlatInvite,
  getFlatForMember,
  listFlatsForUser,
  previewInvite,
} from '../services/flat.service.ts';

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

export function createFlatController(getDb: () => AppDatabase | null, config: AppConfig) {
  return {
    async create(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = await createFlat(requireDb(getDb), req.authUser!.id, req.body as CreateFlatInput);
        res.status(201).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },

    async list(req: Request, res: Response, next: NextFunction) {
      try {
        const query = (res.locals.validatedQuery || {
          limit: 25,
          offset: 0,
        }) as { limit: number; offset: number; status?: FlatStatus };
        const result = await listFlatsForUser(requireDb(getDb), req.authUser!.id, query);
        res.status(200).json({
          data: { flats: result.flats },
          meta: { total: result.total, limit: query.limit, offset: query.offset },
        });
      } catch (err) {
        next(err);
      }
    },

    async getById(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = await getFlatForMember(requireDb(getDb), String(req.params.id), req.authUser!.id);
        res.status(200).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },

    async createInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const invite = await createFlatInvite(
          requireDb(getDb),
          config,
          String(req.params.id),
          req.authUser!.id,
        );
        res.status(201).json({ data: { invite } });
      } catch (err) {
        next(err);
      }
    },

    async previewInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const preview = await previewInvite(requireDb(getDb), String(req.params.token));
        res.status(200).json({ data: { invite: preview } });
      } catch (err) {
        next(err);
      }
    },

    async acceptInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = await acceptFlatInvite(
          requireDb(getDb),
          String(req.params.token),
          req.authUser!.id,
        );
        res.status(200).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },
  };
}

import type { NextFunction, Request, Response } from 'express';
import type { CreateFlatInput, FlatStatus } from '../../shared/validators.ts';
import { requireDatabase, type AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import {
  acceptFlatInvite,
  createFlat,
  createFlatInvite,
  getFlatForMember,
  listFlatsForUser,
  previewInvite,
} from '../services/flat.service.ts';

export function createFlatController(getDb: () => AppDatabase | null, config: AppConfig) {
  return {
    async create(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = await createFlat(
          requireDatabase(getDb),
          req.authUser!.id,
          req.body as CreateFlatInput,
        );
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
        const result = await listFlatsForUser(requireDatabase(getDb), req.authUser!.id, query);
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
        const flat = await getFlatForMember(
          requireDatabase(getDb),
          String(req.params.id),
          req.authUser!.id,
        );
        res.status(200).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },

    async createInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const invite = await createFlatInvite(
          requireDatabase(getDb),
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
        const preview = await previewInvite(requireDatabase(getDb), String(req.params.token));
        res.status(200).json({ data: { invite: preview } });
      } catch (err) {
        next(err);
      }
    },

    async acceptInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = await acceptFlatInvite(
          requireDatabase(getDb),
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

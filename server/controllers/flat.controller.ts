import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import type { CreateFlatInput, FlatStatus } from '../../src/lib/validators.ts';
import {
  acceptFlatInvite,
  createFlat,
  createFlatInvite,
  getFlatForMember,
  listFlatsForUser,
  previewInvite,
} from '../services/flat.service.ts';

export function createFlatController(db: DatabaseSync, config: AppConfig) {
  return {
    create(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = createFlat(db, req.authUser!.id, req.body as CreateFlatInput);
        res.status(201).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },

    list(req: Request, res: Response, next: NextFunction) {
      try {
        const query = (res.locals.validatedQuery || {
          limit: 25,
          offset: 0,
        }) as { limit: number; offset: number; status?: FlatStatus };
        const result = listFlatsForUser(db, req.authUser!.id, query);
        res.status(200).json({
          data: { flats: result.flats },
          meta: { total: result.total, limit: query.limit, offset: query.offset },
        });
      } catch (err) {
        next(err);
      }
    },

    getById(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = getFlatForMember(db, String(req.params.id), req.authUser!.id);
        res.status(200).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },

    createInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const invite = createFlatInvite(db, config, String(req.params.id), req.authUser!.id);
        res.status(201).json({ data: { invite } });
      } catch (err) {
        next(err);
      }
    },

    previewInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const preview = previewInvite(db, String(req.params.token));
        res.status(200).json({ data: { invite: preview } });
      } catch (err) {
        next(err);
      }
    },

    acceptInvite(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = acceptFlatInvite(db, String(req.params.token), req.authUser!.id);
        res.status(200).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },
  };
}

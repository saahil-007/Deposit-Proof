import type { NextFunction, Request, Response } from 'express';
import { phaseFromParam } from '../../shared/itemState.ts';
import type { CreateEntryInput } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import { AppError } from '../lib/errors.ts';
import {
  appendInspectionEntry,
  approvePhaseLock,
  getFlatPhaseItems,
  listLedgerEntries,
  startMoveOutPhase,
  verifyFlatLedger,
} from '../services/inspection.service.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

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

export function createInspectionController(getDb: () => AppDatabase | null, storage: StorageAdapter) {
  return {
    async appendEntry(req: Request, res: Response, next: NextFunction) {
      try {
        const idempotencyKey = req.get('idempotency-key') || null;
        const result = await appendInspectionEntry(
          requireDb(getDb),
          req.flatMembership!.flatId,
          req.authUser!.id,
          req.flatMembership!.role,
          req.body as CreateEntryInput,
          idempotencyKey,
        );

        res.status(result.created ? 201 : 200).json({
          data: { entry: result.entry },
          meta: { idempotentReplay: !result.created },
        });
      } catch (err) {
        next(err);
      }
    },

    async approveLock(req: Request, res: Response, next: NextFunction) {
      try {
        const phase = phaseFromParam(String(req.params.phase || ''));
        if (!phase) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Phase must be move-in or move-out.');
        }

        const result = await approvePhaseLock(
          requireDb(getDb),
          req.flatMembership!.flatId,
          req.authUser!.id,
          req.flatMembership!.role,
          phase,
        );

        res.status(200).json({ data: result });
      } catch (err) {
        next(err);
      }
    },

    async startMoveOut(req: Request, res: Response, next: NextFunction) {
      try {
        const flat = await startMoveOutPhase(
          requireDb(getDb),
          req.flatMembership!.flatId,
          req.authUser!.id,
        );
        res.status(200).json({ data: { flat } });
      } catch (err) {
        next(err);
      }
    },

    async getItems(req: Request, res: Response, next: NextFunction) {
      try {
        const phase = phaseFromParam(String(req.query.phase || 'move-in'));
        if (!phase) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Phase query must be move-in or move-out.');
        }

        const result = await getFlatPhaseItems(
          requireDb(getDb),
          req.flatMembership!.flatId,
          phase,
        );
        res.status(200).json({ data: result });
      } catch (err) {
        next(err);
      }
    },

    async getLedger(req: Request, res: Response, next: NextFunction) {
      try {
        const query = (res.locals.validatedQuery || { limit: 25, after: 0 }) as {
          limit: number;
          after: number;
        };
        const result = await listLedgerEntries(
          requireDb(getDb),
          req.flatMembership!.flatId,
          query,
        );
        res.status(200).json({
          data: { entries: result.entries },
          meta: {
            hasMore: result.hasMore,
            total: result.total,
            limit: query.limit,
            after: query.after,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async verify(req: Request, res: Response, next: NextFunction) {
      try {
        const verification = await verifyFlatLedger(
          requireDb(getDb),
          storage,
          req.flatMembership!.flatId,
        );
        res.status(200).json({ data: { verification } });
      } catch (err) {
        next(err);
      }
    },
  };
}

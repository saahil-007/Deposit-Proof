import type { NextFunction, Request, Response } from 'express';
import type { FlatMemberRole } from '../../shared/validators.ts';
import type { AppDatabase } from '../config/db.ts';
import { AppError } from '../lib/errors.ts';

declare global {
  namespace Express {
    interface Request {
      flatMembership?: {
        flatId: string;
        role: FlatMemberRole;
      };
    }
  }
}

export function createMembershipMiddleware(getDb: () => AppDatabase | null) {
  return async function requireFlatMember(req: Request, _res: Response, next: NextFunction) {
    try {
      const db = getDb();
      if (!db) {
        next(
          new AppError(
            503,
            'SERVICE_UNAVAILABLE',
            'MongoDB is not connected. Set MONGODB_URI in your environment secrets and restart the server.',
          ),
        );
        return;
      }

      const flatId = String(req.params.id || '');
      const userId = req.authUser?.id;
      if (!userId || !flatId) {
        next(new AppError(404, 'NOT_FOUND', 'Flat not found.'));
        return;
      }

      const flat = await db.flats.findOne({ _id: flatId });
      const member = flat?.members.find((m) => m.userId === userId);
      if (!member) {
        next(new AppError(404, 'NOT_FOUND', 'Flat not found.'));
        return;
      }

      req.flatMembership = { flatId, role: member.role };
      next();
    } catch (err) {
      next(err);
    }
  };
}

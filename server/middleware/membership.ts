import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { FlatMemberRole } from '../../src/lib/validators.ts';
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

export function createMembershipMiddleware(db: DatabaseSync) {
  const memberStmt = db.prepare(
    'SELECT role FROM flat_members WHERE flat_id = ? AND user_id = ?',
  );

  return function requireFlatMember(req: Request, _res: Response, next: NextFunction) {
    const flatId = String(req.params.id || '');
    const userId = req.authUser?.id;
    if (!userId || !flatId) {
      next(new AppError(404, 'NOT_FOUND', 'Flat not found.'));
      return;
    }

    const row = memberStmt.get(flatId, userId) as { role: FlatMemberRole } | undefined;
    if (!row) {
      next(new AppError(404, 'NOT_FOUND', 'Flat not found.'));
      return;
    }

    req.flatMembership = { flatId, role: row.role };
    next();
  };
}

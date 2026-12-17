import type { NextFunction, Request, Response } from 'express';
import type { AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { AppError } from '../lib/errors.ts';
import {
  buildSignedReceipt,
  generateFlatReport,
  getFlatDiff,
  getLatestReportMeta,
  getLatestReportPdfBuffer,
  getPublicVerifyReport,
} from '../services/report.service.ts';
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

export function createReportController(
  getDb: () => AppDatabase | null,
  storage: StorageAdapter,
  config: AppConfig,
) {
  return {
    async diff(req: Request, res: Response, next: NextFunction) {
      try {
        const db = requireDb(getDb);
        const diff = await getFlatDiff(db, req.flatMembership!.flatId);
        const latestReport = await getLatestReportMeta(db, req.flatMembership!.flatId);
        res.status(200).json({ data: { ...diff, latestReport } });
      } catch (err) {
        next(err);
      }
    },

    async generate(req: Request, res: Response, next: NextFunction) {
      try {
        const report = await generateFlatReport(
          requireDb(getDb),
          storage,
          config,
          req.flatMembership!.flatId,
          req.authUser!.id,
        );
        res.status(201).json({ data: { report } });
      } catch (err) {
        next(err);
      }
    },

    async downloadPdf(req: Request, res: Response, next: NextFunction) {
      try {
        const pdf = await getLatestReportPdfBuffer(
          requireDb(getDb),
          storage,
          req.flatMembership!.flatId,
        );
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(pdf.buffer);
      } catch (err) {
        next(err);
      }
    },

    async receipt(req: Request, res: Response, next: NextFunction) {
      try {
        const receipt = await buildSignedReceipt(
          requireDb(getDb),
          config,
          req.flatMembership!.flatId,
        );
        res.status(200).json({ data: { receipt } });
      } catch (err) {
        next(err);
      }
    },

    async publicVerify(req: Request, res: Response, next: NextFunction) {
      try {
        const result = await getPublicVerifyReport(
          getDb(),
          storage,
          config,
          String(req.params.shareToken || ''),
        );
        res.status(200).json({ data: result });
      } catch (err) {
        next(err);
      }
    },
  };
}

import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import {
  buildSignedReceipt,
  generateFlatReport,
  getFlatDiff,
  getLatestReportMeta,
  getLatestReportPdfBuffer,
  getPublicVerifyReport,
} from '../services/report.service.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

export function createReportController(
  db: DatabaseSync,
  storage: StorageAdapter,
  config: AppConfig,
) {
  return {
    diff(req: Request, res: Response, next: NextFunction) {
      try {
        const diff = getFlatDiff(db, req.flatMembership!.flatId);
        const latestReport = getLatestReportMeta(db, req.flatMembership!.flatId);
        res.status(200).json({ data: { ...diff, latestReport } });
      } catch (err) {
        next(err);
      }
    },

    async generate(req: Request, res: Response, next: NextFunction) {
      try {
        const report = await generateFlatReport(
          db,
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
        const pdf = await getLatestReportPdfBuffer(db, storage, req.flatMembership!.flatId);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(pdf.buffer);
      } catch (err) {
        next(err);
      }
    },

    receipt(req: Request, res: Response, next: NextFunction) {
      try {
        const receipt = buildSignedReceipt(db, config, req.flatMembership!.flatId);
        res.status(200).json({ data: { receipt } });
      } catch (err) {
        next(err);
      }
    },

    async publicVerify(req: Request, res: Response, next: NextFunction) {
      try {
        const result = await getPublicVerifyReport(
          db,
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

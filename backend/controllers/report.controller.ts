import type { NextFunction, Request, Response } from 'express';
import { requireDatabase, type AppDatabase } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import {
  buildSignedReceipt,
  generateFlatReport,
  getFlatDiff,
  getLatestReportMeta,
  getLatestReportPdfBuffer,
  getPublicVerifyPdfBuffer,
  getPublicVerifyReceipt,
  getPublicVerifyReport,
  getSampleReportDetail,
  getSampleReportPdfBuffer,
  getSampleReportReceipt,
  listSampleReports,
} from '../services/report.service.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';

export function createReportController(
  getDb: () => AppDatabase | null,
  storage: StorageAdapter,
  config: AppConfig,
) {
  return {
    async diff(req: Request, res: Response, next: NextFunction) {
      try {
        const db = requireDatabase(getDb);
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
          requireDatabase(getDb),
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
          requireDatabase(getDb),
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
          requireDatabase(getDb),
          config,
          req.flatMembership!.flatId,
        );
        res.status(200).json({ data: { receipt } });
      } catch (err) {
        next(err);
      }
    },

    async sampleReportsList(_req: Request, res: Response, next: NextFunction) {
      try {
        res.status(200).json({ data: listSampleReports() });
      } catch (err) {
        next(err);
      }
    },

    async sampleReportDetail(req: Request, res: Response, next: NextFunction) {
      try {
        const result = getSampleReportDetail(String(req.params.token || ''));
        res.status(200).json({ data: result });
      } catch (err) {
        next(err);
      }
    },

    async sampleReportPdf(req: Request, res: Response, next: NextFunction) {
      try {
        const pdf = await getSampleReportPdfBuffer(config, String(req.params.token || ''));
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(pdf.buffer);
      } catch (err) {
        next(err);
      }
    },

    async sampleReportReceipt(req: Request, res: Response, next: NextFunction) {
      try {
        const receipt = getSampleReportReceipt(String(req.params.token || ''));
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

    async publicVerifyPdf(req: Request, res: Response, next: NextFunction) {
      try {
        const pdf = await getPublicVerifyPdfBuffer(
          getDb(),
          storage,
          String(req.params.shareToken || ''),
        );
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(pdf.buffer);
      } catch (err) {
        next(err);
      }
    },

    async publicVerifyReceipt(req: Request, res: Response, next: NextFunction) {
      try {
        const receipt = await getPublicVerifyReceipt(
          getDb(),
          String(req.params.shareToken || ''),
        );
        res.status(200).json({ data: { receipt } });
      } catch (err) {
        next(err);
      }
    },
  };
}

import crypto from 'node:crypto';
import {
  computeInspectionAnalytics,
  diffPhases,
  type ItemDiffRow,
} from '../../shared/diff.ts';
import { buildAllPhaseItemStates, type PhotoReference } from '../../shared/itemState.ts';
import {
  getScenarioReportByToken,
  listScenarioSummaries,
} from '../../shared/scenarioReports.ts';
import type { AppDatabase, ReportDoc } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import {
  generateRandomToken,
  hashToken,
  sha256Buffer,
  signReceipt,
  verifyReceiptSignature,
} from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';
import { verifyFlatLedger } from './inspection.service.ts';
import { getAllLedgerEntries } from './ledger.service.ts';
import {
  buildDetailedReportPdfBuffer,
  defaultResolvePublicPoolPhoto,
} from './pdfReport.ts';

function formatInrAscii(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `INR ${rupees.toLocaleString('en-IN')}`;
}

function summarizeDiffRows(rows: ItemDiffRow[]) {
  let degraded = 0;
  let unchanged = 0;
  let improved = 0;
  let notAssessed = 0;
  let disputedCount = 0;

  for (const row of rows) {
    if (row.status === 'DEGRADED') degraded += 1;
    else if (row.status === 'UNCHANGED') unchanged += 1;
    else if (row.status === 'IMPROVED') improved += 1;
    else notAssessed += 1;
    if (row.hasDispute) disputedCount += 1;
  }

  return {
    total: rows.length,
    degraded,
    unchanged,
    improved,
    notAssessed,
    disputedCount,
  };
}

export async function getFlatDiff(db: AppDatabase, flatId: string) {
  const flat = await db.flats.findOne({ _id: flatId });
  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  const entries = await getAllLedgerEntries(db, flatId);
  const phases = buildAllPhaseItemStates(entries);
  const rows = diffPhases(phases.MOVE_IN.items, phases.MOVE_OUT.items);
  const analytics = computeInspectionAnalytics(rows, flat.depositAmountPaise, {
    mode: 'MOVE_OUT_DIFF',
  });

  const moveOutByItem = new Map(phases.MOVE_OUT.items.map((it) => [it.itemId, it]));
  const photosByItemId: Record<string, { moveIn: PhotoReference[]; moveOut: PhotoReference[] }> = {};
  for (const item of phases.MOVE_IN.items) {
    photosByItemId[item.itemId] = {
      moveIn: item.photos,
      moveOut: moveOutByItem.get(item.itemId)?.photos ?? [],
    };
  }

  return {
    flatId: flat._id,
    status: flat.status,
    rows,
    summary: summarizeDiffRows(rows),
    analytics,
    photosByItemId,
  };
}

export async function generateFlatReport(
  db: AppDatabase,
  storage: StorageAdapter,
  config: AppConfig,
  flatId: string,
  userId: string,
) {
  const flat = await db.flats.findOne({ _id: flatId });
  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  if (flat.status !== 'MOVE_OUT_LOCKED' && flat.status !== 'CLOSED') {
    throw new AppError(
      409,
      'CONFLICT',
      'Final report can only be generated after both parties lock the move-out inspection.',
    );
  }

  const verification = await verifyFlatLedger(db, storage, flatId);
  if (!verification.valid) {
    throw new AppError(
      422,
      'UNPROCESSABLE_ENTITY',
      `Ledger integrity check failed at #${verification.firstBrokenSeq ?? '?'}: ${verification.reason || 'Tamper detected'}. Report generation is disabled.`,
    );
  }

  const diff = await getFlatDiff(db, flatId);
  const entries = await getAllLedgerEntries(db, flatId);
  const memberIds = flat.members.map((m) => m.userId);
  const userDocs = memberIds.length
    ? await db.users.findMany({ _id: { $in: memberIds } })
    : [];
  const nameById = new Map(userDocs.map((u) => [u._id, u.name]));
  const members = flat.members.map((m) => ({
    role: m.role,
    name: nameById.get(m.userId) || m.role,
  }));

  const reportId = crypto.randomUUID();
  const rawShareToken = generateRandomToken(32);
  const shareTokenHash = hashToken(rawShareToken);
  const generatedAt = new Date().toISOString();
  const shareExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const verifyUrl = `${config.appBaseUrl}/verify/${rawShareToken}`;

  const receiptSignature = signReceipt(
    {
      flatId,
      headSeq: verification.headSeq,
      headHash: verification.headHash,
      generatedAt,
    },
    config.receiptSecret,
  );

  const tenancyStart = new Date(flat.tenancyStartDate).toISOString().split('T')[0];
  const pdfBuffer = await buildDetailedReportPdfBuffer({
    flatId,
    flatTitle: flat.title,
    address: flat.address,
    tenancyPeriod: `From ${tenancyStart}`,
    depositAmountPaise: flat.depositAmountPaise,
    status: flat.status,
    members,
    rows: diff.rows,
    analytics: diff.analytics,
    verification,
    receiptSignature,
    receiptValid: true,
    generatedAt,
    verifyUrl,
    photosByItemId: diff.photosByItemId,
    entries,
    resolvePhotoBuffer: async (photo) => {
      const upload = await db.uploads.findOne({ _id: photo.uploadId, flatId });
      if (!upload) return null;
      return storage.get(upload.storageKey);
    },
  });

  const pdfSha256 = sha256Buffer(pdfBuffer);
  const pdfStorageKey = `${flatId}/reports/${reportId}.pdf`;
  await storage.put(pdfStorageKey, pdfBuffer);

  await db.runInTransactionWithRetry(async (session) => {
    const reportDoc: ReportDoc = {
      _id: reportId,
      flatId,
      generatedBy: userId,
      headSeq: verification.headSeq,
      headHash: verification.headHash,
      pdfSha256,
      pdfStorageKey,
      shareTokenHash,
      shareExpiresAt,
      receiptSignature,
      createdAt: generatedAt,
    };

    await db.reports.insertOne(reportDoc, session);

    if (flat.status === 'MOVE_OUT_LOCKED') {
      await db.flats.updateOne(
        { _id: flatId, status: 'MOVE_OUT_LOCKED' },
        { $set: { status: 'CLOSED', updatedAt: generatedAt } },
        session,
      );
    }
  });

  return {
    id: reportId,
    flatId,
    headSeq: verification.headSeq,
    headHash: verification.headHash,
    pdfSha256,
    shareToken: rawShareToken,
    verifyUrl,
    shareExpiresAt,
    receiptSignature,
    createdAt: generatedAt,
  };
}

export async function getLatestReportMeta(db: AppDatabase, flatId: string) {
  const docs = await db.reports.findMany({ flatId }, { sort: { createdAt: -1 }, limit: 1 });
  const row = docs[0];
  if (!row) return null;
  return {
    id: row._id,
    flatId: row.flatId,
    headSeq: row.headSeq,
    headHash: row.headHash,
    pdfSha256: row.pdfSha256,
    shareExpiresAt: row.shareExpiresAt,
    receiptSignature: row.receiptSignature,
    createdAt: row.createdAt,
  };
}

export async function getLatestReportPdfBuffer(
  db: AppDatabase,
  storage: StorageAdapter,
  flatId: string,
): Promise<{ buffer: Buffer; filename: string; pdfSha256: string }> {
  const docs = await db.reports.findMany({ flatId }, { sort: { createdAt: -1 }, limit: 1 });
  const row = docs[0];
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'No report has been generated for this flat yet.');
  }
  const buffer = await storage.get(row.pdfStorageKey);
  return {
    buffer,
    filename: `moveinsaathi-${flatId.slice(0, 8)}.pdf`,
    pdfSha256: row.pdfSha256,
  };
}

export async function buildSignedReceipt(db: AppDatabase, config: AppConfig, flatId: string) {
  const flat = await db.flats.findOne({ _id: flatId });
  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  const generatedAt = new Date().toISOString();
  const payload = {
    flatId: flat._id,
    headSeq: flat.chainHeadSeq,
    headHash: flat.chainHeadHash,
    generatedAt,
  };
  const signature = signReceipt(payload, config.receiptSecret);

  return {
    ...payload,
    status: flat.status,
    algorithm: 'HMAC-SHA256',
    signature,
  };
}

export function listSampleReports() {
  return {
    scenarios: listScenarioSummaries(),
  };
}

export function getSampleReportDetail(rawToken: string) {
  const scenario = getScenarioReportByToken(rawToken);
  if (!scenario) {
    throw new AppError(404, 'NOT_FOUND', 'Sample report not found.');
  }
  return {
    shareToken: scenario.shareToken,
    scenarioBadge: scenario.scenarioBadge,
    scenarioDescription: scenario.scenarioDescription,
    pdfFilename: scenario.pdfFilename,
    scenarios: listScenarioSummaries(),
    flatTitle: scenario.flatTitle,
    locality: scenario.locality,
    tenancyPeriod: scenario.tenancyPeriod,
    depositAmountPaise: scenario.depositAmountPaise,
    status: scenario.status,
    generatedAt: scenario.generatedAt,
    receiptSignature: scenario.receiptSignature,
    verification: scenario.verification,
    receiptValid: scenario.receiptValid,
    summary: scenario.summary,
    analytics: scenario.analytics,
    diff: scenario.diff,
    photosByItemId: scenario.photosByItemId,
    ledgerTrail: scenario.ledgerTrail,
  };
}

export async function getSampleReportPdfBuffer(
  config: AppConfig,
  rawToken: string,
): Promise<{ buffer: Buffer; filename: string }> {
  const scenario = getScenarioReportByToken(rawToken);
  if (!scenario) {
    throw new AppError(404, 'NOT_FOUND', 'Sample report not found.');
  }
  const buffer = await buildDetailedReportPdfBuffer({
    reportTitle: `MoveInSaathi - ${scenario.scenarioBadge}`,
    scenarioBadge: scenario.scenarioBadge,
    scenarioDescription: scenario.scenarioDescription,
    flatId: scenario.flatId,
    flatTitle: scenario.flatTitle,
    address: scenario.fullAddress,
    tenancyPeriod: scenario.tenancyPeriod,
    depositAmountPaise: scenario.depositAmountPaise,
    status: scenario.status,
    members: [
      { name: 'Tenant (Anonymized Demo Party)', role: 'tenant' },
      { name: 'Landlord (Anonymized Demo Party)', role: 'landlord' },
    ],
    rows: scenario.diff,
    analytics: scenario.analytics,
    verification: scenario.verification,
    receiptSignature: scenario.receiptSignature,
    receiptValid: scenario.receiptValid,
    generatedAt: scenario.generatedAt,
    verifyUrl: `${config.appBaseUrl}/sample-reports?report=${scenario.shareToken}`,
    photosByItemId: scenario.photosByItemId,
    entries: scenario.entries,
    resolvePhotoBuffer: defaultResolvePublicPoolPhoto,
  });
  return { buffer, filename: scenario.pdfFilename };
}

export function getSampleReportReceipt(rawToken: string) {
  const scenario = getScenarioReportByToken(rawToken);
  if (!scenario) {
    throw new AppError(404, 'NOT_FOUND', 'Sample report not found.');
  }
  return {
    isSample: true,
    shareToken: scenario.shareToken,
    flatId: scenario.flatId,
    flatTitle: scenario.flatTitle,
    headSeq: scenario.verification.headSeq,
    headHash: scenario.verification.headHash,
    generatedAt: scenario.generatedAt,
    status: scenario.status,
    integrityValid: scenario.verification.valid,
    firstBrokenSeq: scenario.verification.firstBrokenSeq,
    algorithm: 'SHA256-COMMITMENT-DEMO-V1',
    signature: scenario.receiptSignature,
    receiptValid: scenario.receiptValid,
  };
}

export async function getPublicVerifyReport(
  db: AppDatabase | null,
  storage: StorageAdapter,
  config: AppConfig,
  rawShareToken: string,
) {
  if (!db) {
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'MongoDB is not connected. Set MONGODB_URI in your environment secrets and restart the server.',
    );
  }

  const tokenHash = hashToken(rawShareToken);
  const report = await db.reports.findOne({ shareTokenHash: tokenHash });

  if (!report) {
    throw new AppError(404, 'NOT_FOUND', 'Verification link not found.');
  }

  if (Date.parse(report.shareExpiresAt) <= Date.now()) {
    throw new AppError(410, 'GONE', 'This verification link has expired.');
  }

  const flat = await db.flats.findOne({ _id: report.flatId });
  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat record not found.');
  }

  const verification = await verifyFlatLedger(db, storage, flat._id);
  const diff = await getFlatDiff(db, flat._id);

  // Strip any actorId / personal identifiers strictly (T-17)
  const sanitizedDiff = diff.rows.map((row) => ({
    itemId: row.itemId,
    room: row.room,
    label: row.label,
    moveIn: {
      itemId: row.moveIn.itemId,
      room: row.moveIn.room,
      label: row.moveIn.label,
      condition: row.moveIn.condition,
      notes: row.moveIn.notes,
      attestation: row.moveIn.attestation,
      disputeComment: row.moveIn.disputeComment,
      photosCount: row.moveIn.photosCount ?? 0,
      seq: row.moveIn.seq,
    },
    moveOut: row.moveOut
      ? {
          itemId: row.moveOut.itemId,
          room: row.moveOut.room,
          label: row.moveOut.label,
          condition: row.moveOut.condition,
          notes: row.moveOut.notes,
          attestation: row.moveOut.attestation,
          disputeComment: row.moveOut.disputeComment,
          photosCount: row.moveOut.photosCount ?? 0,
          seq: row.moveOut.seq,
        }
      : null,
    status: row.status,
    delta: row.delta,
    hasDispute: row.hasDispute,
  }));

  const receiptValid = verifyReceiptSignature(
    {
      flatId: report.flatId,
      headSeq: report.headSeq,
      headHash: report.headHash,
      generatedAt: report.createdAt,
    },
    report.receiptSignature,
    config.receiptSecret,
  );

  return {
    flatTitle: flat.title,
    depositAmountPaise: flat.depositAmountPaise,
    status: flat.status,
    generatedAt: report.createdAt,
    shareExpiresAt: report.shareExpiresAt,
    pdfSha256: report.pdfSha256,
    receiptSignature: report.receiptSignature,
    verification,
    receiptValid,
    summary: diff.summary,
    analytics: diff.analytics,
    diff: sanitizedDiff,
  };
}

export async function getPublicVerifyPdfBuffer(
  db: AppDatabase | null,
  storage: StorageAdapter,
  rawShareToken: string,
): Promise<{ buffer: Buffer; filename: string }> {
  if (!db) {
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'MongoDB is not connected. Set MONGODB_URI in your environment secrets and restart the server.',
    );
  }

  const tokenHash = hashToken(rawShareToken);
  const report = await db.reports.findOne({ shareTokenHash: tokenHash });
  if (!report) {
    throw new AppError(404, 'NOT_FOUND', 'Verification link not found.');
  }
  if (Date.parse(report.shareExpiresAt) <= Date.now()) {
    throw new AppError(410, 'GONE', 'This verification link has expired.');
  }

  const buffer = await storage.get(report.pdfStorageKey);
  return {
    buffer,
    filename: `moveinsaathi-${report.flatId.slice(0, 8)}.pdf`,
  };
}

export async function getPublicVerifyReceipt(
  db: AppDatabase | null,
  rawShareToken: string,
) {
  if (!db) {
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'MongoDB is not connected.',
    );
  }

  const tokenHash = hashToken(rawShareToken);
  const report = await db.reports.findOne({ shareTokenHash: tokenHash });
  if (!report) {
    throw new AppError(404, 'NOT_FOUND', 'Verification link not found.');
  }
  if (Date.parse(report.shareExpiresAt) <= Date.now()) {
    throw new AppError(410, 'GONE', 'This verification link has expired.');
  }

  return {
    flatId: report.flatId,
    headSeq: report.headSeq,
    headHash: report.headHash,
    generatedAt: report.createdAt,
    algorithm: 'HMAC-SHA256',
    signature: report.receiptSignature,
    pdfSha256: report.pdfSha256,
  };
}

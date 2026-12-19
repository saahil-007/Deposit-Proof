import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import {
  computeInspectionAnalytics,
  diffPhases,
  CONDITION_LABELS,
  type InspectionAnalytics,
  type ItemDiffRow,
} from '../../shared/diff.ts';
import { buildAllPhaseItemStates, type PhotoReference } from '../../shared/itemState.ts';
import {
  SAMPLE_LEDGER_CHAIN,
  SAMPLE_MOVE_IN_ITEMS,
  SAMPLE_MOVE_OUT_ITEMS,
  SAMPLE_PUBLIC_REPORT,
} from '../../shared/sampleDemo.ts';
import type { FlatStatus } from '../../shared/validators.ts';
import type { AppDatabase, FlatDoc, ReportDoc } from '../config/db.ts';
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

async function buildReportPdfBuffer(params: {
  flat: FlatDoc;
  members: Array<{ name: string; role: string }>;
  rows: ItemDiffRow[];
  analytics: InspectionAnalytics;
  headSeq: number;
  headHash: string;
  generatedAt: string;
  verifyUrl: string;
  checkedEntries: number;
  checkedPhotos: number;
}): Promise<Buffer> {
  const qrBuffer = await QRCode.toBuffer(params.verifyUrl, {
    width: 140,
    margin: 1,
  });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).fillColor('#1A2233').text('MoveInSaathi — Flat Condition & Diff Report');
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#5B6677')
      .text(`Generated ${new Date(params.generatedAt).toUTCString()}`);
    doc.moveDown(1);

    const topY = doc.y;
    doc.fontSize(13).fillColor('#1A2233').text(params.flat.title, 48, topY, { width: 350 });
    doc.fontSize(10).fillColor('#5B6677').text(params.flat.address, 48, doc.y + 4, { width: 350 });
    doc.moveDown(0.5);
    doc
      .fillColor('#1A2233')
      .text(`Security Deposit: ${formatInrAscii(params.flat.depositAmountPaise)}`, { width: 350 });
    doc.text(
      `Tenancy Start: ${new Date(params.flat.tenancyStartDate).toISOString().split('T')[0]}`,
      { width: 350 },
    );
    doc.text(
      `Parties: ${params.members.map((m) => `${m.name} (${m.role})`).join(' · ')}`,
      { width: 350 },
    );
    doc.text(
      `Chain Integrity: VALID (${params.checkedEntries} entries, ${params.checkedPhotos} photos)`,
      { width: 350 },
    );
    doc.fontSize(9).fillColor('#5B6677').text(`Head #${params.headSeq}: ${params.headHash}`, {
      width: 350,
    });

    doc.image(qrBuffer, 435, topY, { width: 105 });
    doc
      .fontSize(8)
      .fillColor('#5B6677')
      .text('Scan to verify live', 435, topY + 108, { width: 105, align: 'center' });

    doc.y = Math.max(doc.y, topY + 130);
    doc.moveDown(0.8);
    doc.fontSize(9).fillColor('#1F4E79').text(`Verification URL: ${params.verifyUrl}`, { link: params.verifyUrl });
    doc.moveDown(0.9);

    const a = params.analytics;
    const pdfSummary = a.conclusionSummary.replace(/₹/g, 'INR ');
    doc.fontSize(12).fillColor('#1A2233').text('Inspection Scores & Handover Conclusion');
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#1F4E79')
      .text(`Result: ${a.outcomeLabel} (Overall Score ${a.overallScorePct}%)`);
    doc
      .fontSize(9.5)
      .fillColor('#1A2233')
      .text(
        `Move-In Score: ${a.moveInScorePct}%  |  Move-Out Score: ${
          a.moveOutScorePct !== null ? `${a.moveOutScorePct}%` : 'N/A'
        }  |  Consensus: ${a.consensusScorePct}%  |  Photo Coverage: ${a.evidenceCoveragePct}%`,
      );
    doc.text(
      `Condition-Based Estimate: Refund ${formatInrAscii(a.estimatedRefundPaise)}  |  Under Review ${formatInrAscii(a.estimatedHoldbackPaise)} (${a.suggestedHoldbackPct}%)`,
    );
    doc.fontSize(9.5).fillColor('#5B6677').text(pdfSummary);
    doc.text(`Recommended Next Step: ${a.recommendedAction}`);
    doc.moveDown(0.9);

    doc.fontSize(12).fillColor('#1A2233').text('Move-in vs. Move-out Condition Diff');
    doc.moveDown(0.5);

    for (const row of params.rows) {
      if (doc.y > 700) {
        doc.addPage();
      }
      const moveInText = `${CONDITION_LABELS[row.moveIn.condition]} (${row.moveIn.condition}/5)`;
      const moveOutText = row.moveOut
        ? `${CONDITION_LABELS[row.moveOut.condition]} (${row.moveOut.condition}/5)`
        : 'Not assessed';
      const deltaLabel =
        row.status === 'DEGRADED'
          ? `DEGRADED (${row.delta})`
          : row.status === 'IMPROVED'
            ? `IMPROVED (+${row.delta})`
            : row.status;

      doc
        .fontSize(10.5)
        .fillColor('#1A2233')
        .text(`${row.room} — ${row.label}`, { continued: true })
        .fillColor('#1F4E79')
        .text(`   [${deltaLabel}${row.hasDispute ? ' · DISPUTED' : ''}]`);

      doc
        .fontSize(9.5)
        .fillColor('#5B6677')
        .text(`  Move-in: ${moveInText}${row.moveIn.notes ? ` — ${row.moveIn.notes}` : ''}`);
      doc.text(
        `  Move-out: ${moveOutText}${row.moveOut?.notes ? ` — ${row.moveOut.notes}` : ''}`,
      );
      if (row.moveIn.attestation === 'DISPUTED' && row.moveIn.disputeComment) {
        doc
          .fillColor('#B3261E')
          .text(`  Move-in Dispute Note: ${row.moveIn.disputeComment}`);
      }
      if (row.moveOut?.attestation === 'DISPUTED' && row.moveOut.disputeComment) {
        doc
          .fillColor('#B3261E')
          .text(`  Move-out Dispute Note: ${row.moveOut.disputeComment}`);
      }
      doc.moveDown(0.55);
    }

    doc.moveDown(1);
    doc
      .fontSize(8.5)
      .fillColor('#5B6677')
      .text(
        'Disclaimer: MoveInSaathi is an evidence aid for documenting rental flat condition. It is not a legal instrument, escrow service, or substitute for legal advice.',
      );

    doc.end();
  });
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

  const pdfBuffer = await buildReportPdfBuffer({
    flat,
    members,
    rows: diff.rows,
    analytics: diff.analytics,
    headSeq: verification.headSeq,
    headHash: verification.headHash,
    generatedAt,
    verifyUrl,
    checkedEntries: verification.checkedEntries,
    checkedPhotos: verification.checkedPhotos,
  });

  const pdfSha256 = sha256Buffer(pdfBuffer);
  const pdfStorageKey = `${flatId}/reports/${reportId}.pdf`;
  await storage.put(pdfStorageKey, pdfBuffer);

  const receiptSignature = signReceipt(
    {
      flatId,
      headSeq: verification.headSeq,
      headHash: verification.headHash,
      generatedAt,
    },
    config.receiptSecret,
  );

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

export async function getPublicVerifyReport(
  db: AppDatabase | null,
  storage: StorageAdapter,
  config: AppConfig,
  rawShareToken: string,
) {
  if (rawShareToken === SAMPLE_PUBLIC_REPORT.shareToken) {
    const sampleHead = SAMPLE_LEDGER_CHAIN[SAMPLE_LEDGER_CHAIN.length - 1];
    const sampleDiff = diffPhases(SAMPLE_MOVE_IN_ITEMS, SAMPLE_MOVE_OUT_ITEMS);
    const sampleAnalytics = computeInspectionAnalytics(
      sampleDiff,
      SAMPLE_PUBLIC_REPORT.depositAmountPaise,
      { mode: 'MOVE_OUT_DIFF' },
    );

    return {
      isSample: true,
      flatTitle: SAMPLE_PUBLIC_REPORT.flatTitle,
      locality: SAMPLE_PUBLIC_REPORT.locality,
      tenancyPeriod: SAMPLE_PUBLIC_REPORT.tenancyPeriod,
      depositAmountPaise: SAMPLE_PUBLIC_REPORT.depositAmountPaise,
      status: 'CLOSED' as FlatStatus,
      generatedAt: SAMPLE_PUBLIC_REPORT.generatedAt,
      shareExpiresAt: null,
      pdfSha256: null,
      receiptSignature: SAMPLE_PUBLIC_REPORT.receiptSignature,
      verification: {
        valid: true,
        checkedEntries: SAMPLE_LEDGER_CHAIN.length,
        checkedPhotos: 0,
        firstBrokenSeq: null,
        reason: null,
        headSeq: sampleHead.seq,
        headHash: sampleHead.hash,
        statusConsistent: true,
      },
      receiptValid: true,
      summary: summarizeDiffRows(sampleDiff),
      analytics: sampleAnalytics,
      diff: sampleDiff,
    };
  }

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
    isSample: false,
    flatTitle: flat.title,
    locality: null,
    tenancyPeriod: null,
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

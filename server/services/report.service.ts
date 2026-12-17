import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { diffPhases, CONDITION_LABELS, type ItemDiffRow } from '../../src/lib/diff.ts';
import { buildAllPhaseItemStates } from '../../src/lib/itemState.ts';
import type { FlatStatus } from '../../src/lib/validators.ts';
import {
  SAMPLE_LEDGER_CHAIN,
  SAMPLE_MOVE_IN_ITEMS,
  SAMPLE_MOVE_OUT_ITEMS,
  SAMPLE_PUBLIC_REPORT,
} from '../../src/data/landingDemo.ts';
import type { AppConfig } from '../config/env.ts';
import { runInTransaction } from '../config/db.ts';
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

interface FlatReportRow {
  id: string;
  title: string;
  address: string;
  tenancy_start_date: string;
  deposit_amount_paise: number;
  status: FlatStatus;
  members_json: string;
  chain_head_seq: number;
  chain_head_hash: string;
}

interface StoredReportRow {
  id: string;
  flat_id: string;
  generated_by: string;
  head_seq: number;
  head_hash: string;
  pdf_sha256: string;
  pdf_storage_key: string;
  share_token_hash: string;
  share_expires_at: string;
  receipt_signature: string;
  created_at: string;
}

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

export function getFlatDiff(db: DatabaseSync, flatId: string) {
  const flat = db
    .prepare(
      'SELECT id, title, address, tenancy_start_date, deposit_amount_paise, status, chain_head_seq, chain_head_hash FROM flats WHERE id = ?',
    )
    .get(flatId) as unknown as FlatReportRow | undefined;

  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  const entries = getAllLedgerEntries(db, flatId);
  const phases = buildAllPhaseItemStates(entries);
  const rows = diffPhases(phases.MOVE_IN.items, phases.MOVE_OUT.items);

  return {
    flatId: flat.id,
    status: flat.status,
    rows,
    summary: summarizeDiffRows(rows),
  };
}

async function buildReportPdfBuffer(params: {
  flat: FlatReportRow;
  members: Array<{ name: string; role: string }>;
  rows: ItemDiffRow[];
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

    // Header
    doc.fontSize(18).fillColor('#1A2233').text('Deposit Proof — Flat Condition & Diff Report');
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#5B6677')
      .text(`Generated ${new Date(params.generatedAt).toUTCString()}`);
    doc.moveDown(1);

    // Flat summary + QR side-by-side
    const topY = doc.y;
    doc.fontSize(13).fillColor('#1A2233').text(params.flat.title, 48, topY, { width: 350 });
    doc.fontSize(10).fillColor('#5B6677').text(params.flat.address, 48, doc.y + 4, { width: 350 });
    doc.moveDown(0.5);
    doc
      .fillColor('#1A2233')
      .text(`Security Deposit: ${formatInrAscii(params.flat.deposit_amount_paise)}`, { width: 350 });
    doc.text(
      `Tenancy Start: ${new Date(params.flat.tenancy_start_date).toISOString().split('T')[0]}`,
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
    doc
      .fontSize(9)
      .fillColor('#1F4E79')
      .text(`Verification URL: ${params.verifyUrl}`, { link: params.verifyUrl });
    doc.moveDown(1);

    // Diff Table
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
        'Disclaimer: Deposit Proof is an evidence aid for documenting rental flat condition. It is not a legal instrument, escrow service, or substitute for legal advice.',
      );

    doc.end();
  });
}

export async function generateFlatReport(
  db: DatabaseSync,
  storage: StorageAdapter,
  config: AppConfig,
  flatId: string,
  userId: string,
) {
  const flat = db.prepare('SELECT * FROM flats WHERE id = ?').get(flatId) as unknown as
    | FlatReportRow
    | undefined;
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

  const diff = getFlatDiff(db, flatId);
  const membersRaw = JSON.parse(flat.members_json) as Array<{ userId: string; role: string }>;
  const nameStmt = db.prepare('SELECT name FROM users WHERE id = ?');
  const members = membersRaw.map((m) => ({
    role: m.role,
    name: (nameStmt.get(m.userId) as { name: string } | undefined)?.name || m.role,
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

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO reports (
        id, flat_id, generated_by, head_seq, head_hash, pdf_sha256,
        pdf_storage_key, share_token_hash, share_expires_at, receipt_signature, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      reportId,
      flatId,
      userId,
      verification.headSeq,
      verification.headHash,
      pdfSha256,
      pdfStorageKey,
      shareTokenHash,
      shareExpiresAt,
      receiptSignature,
      generatedAt,
    );

    if (flat.status === 'MOVE_OUT_LOCKED') {
      db.prepare("UPDATE flats SET status = 'CLOSED', updated_at = ? WHERE id = ?").run(
        generatedAt,
        flatId,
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

export function getLatestReportMeta(db: DatabaseSync, flatId: string) {
  const row = db
    .prepare('SELECT * FROM reports WHERE flat_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(flatId) as unknown as StoredReportRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    flatId: row.flat_id,
    headSeq: row.head_seq,
    headHash: row.head_hash,
    pdfSha256: row.pdf_sha256,
    shareExpiresAt: row.share_expires_at,
    receiptSignature: row.receipt_signature,
    createdAt: row.created_at,
  };
}

export async function getLatestReportPdfBuffer(
  db: DatabaseSync,
  storage: StorageAdapter,
  flatId: string,
): Promise<{ buffer: Buffer; filename: string; pdfSha256: string }> {
  const row = db
    .prepare('SELECT * FROM reports WHERE flat_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(flatId) as unknown as StoredReportRow | undefined;
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'No report has been generated for this flat yet.');
  }
  const buffer = await storage.get(row.pdf_storage_key);
  return {
    buffer,
    filename: `deposit-proof-${flatId.slice(0, 8)}.pdf`,
    pdfSha256: row.pdf_sha256,
  };
}

export function buildSignedReceipt(db: DatabaseSync, config: AppConfig, flatId: string) {
  const flat = db
    .prepare('SELECT id, chain_head_seq, chain_head_hash, status FROM flats WHERE id = ?')
    .get(flatId) as
    | { id: string; chain_head_seq: number; chain_head_hash: string; status: FlatStatus }
    | undefined;
  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  const generatedAt = new Date().toISOString();
  const payload = {
    flatId: flat.id,
    headSeq: flat.chain_head_seq,
    headHash: flat.chain_head_hash,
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
  db: DatabaseSync,
  storage: StorageAdapter,
  config: AppConfig,
  rawShareToken: string,
) {
  if (rawShareToken === SAMPLE_PUBLIC_REPORT.shareToken) {
    const sampleHead = SAMPLE_LEDGER_CHAIN[SAMPLE_LEDGER_CHAIN.length - 1];
    const sampleDiff = diffPhases(SAMPLE_MOVE_IN_ITEMS, SAMPLE_MOVE_OUT_ITEMS);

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
      diff: sampleDiff,
    };
  }

  const tokenHash = hashToken(rawShareToken);
  const report = db
    .prepare('SELECT * FROM reports WHERE share_token_hash = ?')
    .get(tokenHash) as unknown as StoredReportRow | undefined;

  if (!report) {
    throw new AppError(404, 'NOT_FOUND', 'Verification link not found.');
  }

  if (Date.parse(report.share_expires_at) <= Date.now()) {
    throw new AppError(410, 'GONE', 'This verification link has expired.');
  }

  const flat = db
    .prepare('SELECT id, title, deposit_amount_paise, status FROM flats WHERE id = ?')
    .get(report.flat_id) as
    | { id: string; title: string; deposit_amount_paise: number; status: FlatStatus }
    | undefined;

  if (!flat) {
    throw new AppError(404, 'NOT_FOUND', 'Flat record not found.');
  }

  const verification = await verifyFlatLedger(db, storage, flat.id);
  const diff = getFlatDiff(db, flat.id);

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
          seq: row.moveOut.seq,
        }
      : null,
    status: row.status,
    delta: row.delta,
    hasDispute: row.hasDispute,
  }));

  const receiptValid = verifyReceiptSignature(
    {
      flatId: report.flat_id,
      headSeq: report.head_seq,
      headHash: report.head_hash,
      generatedAt: report.created_at,
    },
    report.receipt_signature,
    config.receiptSecret,
  );

  return {
    isSample: false,
    flatTitle: flat.title,
    locality: null,
    tenancyPeriod: null,
    depositAmountPaise: flat.deposit_amount_paise,
    status: flat.status,
    generatedAt: report.created_at,
    shareExpiresAt: report.share_expires_at,
    pdfSha256: report.pdf_sha256,
    receiptSignature: report.receipt_signature,
    verification,
    receiptValid,
    summary: diff.summary,
    diff: sanitizedDiff,
  };
}

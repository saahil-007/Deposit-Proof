import fs from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import {
  CONDITION_LABELS,
  type InspectionAnalytics,
  type ItemDiffRow,
} from '../../shared/diff.ts';
import type { LedgerEntryRecord } from '../../shared/hashchain.ts';
import type { PhotoReference } from '../../shared/itemState.ts';
import type { ScenarioVerificationSnapshot } from '../../shared/scenarioReports.ts';

export interface PdfReportInput {
  reportTitle?: string;
  scenarioBadge?: string;
  scenarioDescription?: string;
  flatId: string;
  flatTitle: string;
  address: string;
  tenancyPeriod: string;
  depositAmountPaise: number;
  status: string;
  members: Array<{ name: string; role: string }>;
  rows: ItemDiffRow[];
  analytics: InspectionAnalytics;
  verification: ScenarioVerificationSnapshot;
  receiptSignature: string;
  receiptValid: boolean;
  generatedAt: string;
  verifyUrl: string;
  photosByItemId?: Record<string, { moveIn: PhotoReference[]; moveOut: PhotoReference[] }>;
  entries?: LedgerEntryRecord[];
  resolvePhotoBuffer?: (photo: PhotoReference) => Promise<Buffer | null>;
}

function formatInrAscii(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `INR ${rupees.toLocaleString('en-IN')}`;
}

function sanitizeAscii(text: string): string {
  return text
    .replace(/₹/g, 'INR ')
    .replace(/→/g, '->')
    .replace(/–|—/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function shortTimestamp(iso?: string | null): string {
  if (!iso) return '-';
  return iso.replace('T', ' ').replace(/\.\d{3}Z$/, 'Z');
}

function formatBytesKb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export async function defaultResolvePublicPoolPhoto(photo: PhotoReference): Promise<Buffer | null> {
  if (!photo.imageUrl || !photo.imageUrl.startsWith('/evidence-pool/')) {
    return null;
  }
  const rel = photo.imageUrl.replace(/^\/+/, '');
  const absPath = path.resolve(process.cwd(), 'public', rel);
  try {
    return await fs.readFile(absPath);
  } catch {
    return null;
  }
}

export async function buildDetailedReportPdfBuffer(input: PdfReportInput): Promise<Buffer> {
  const qrBuffer = await QRCode.toBuffer(input.verifyUrl, {
    width: 140,
    margin: 1,
  });

  // Pre-resolve first Before and After photo buffer per item if resolver is available
  const resolvedBuffers = new Map<string, Buffer>();
  if (input.photosByItemId && input.resolvePhotoBuffer) {
    for (const row of input.rows) {
      const pair = input.photosByItemId[row.itemId];
      if (!pair) continue;
      for (const p of [...pair.moveIn.slice(0, 1), ...pair.moveOut.slice(0, 1)]) {
        if (!resolvedBuffers.has(p.uploadId)) {
          try {
            const buf = await input.resolvePhotoBuffer(p);
            if (buf && buf.byteLength > 100) {
              resolvedBuffers.set(p.uploadId, buf);
            }
          } catch {
            // Skip unreadable image gracefully
          }
        }
      }
    }
  }

  const entryBySeq = new Map<number, LedgerEntryRecord>();
  for (const e of input.entries ?? []) {
    entryBySeq.set(e.seq, e);
  }

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const PAGE_LEFT = 40;
    const PAGE_WIDTH = 515.28;
    const PAGE_BOTTOM = 790;

    const ensureSpace = (needed: number) => {
      if (doc.y + needed > PAGE_BOTTOM) {
        doc.addPage();
        doc.rect(0, 0, 595.28, 6).fill('#1F4E79');
        doc.y = 32;
      }
    };

    // Top accent bar
    doc.rect(0, 0, 595.28, 8).fill(input.verification.valid ? '#1F4E79' : '#B3261E');
    doc.y = 28;

    // Header Row + QR Code
    const headerTop = doc.y;
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#1A2233')
      .text(sanitizeAscii(input.reportTitle || 'MoveInSaathi - Flat Condition & Diff Report'), PAGE_LEFT, headerTop, {
        width: 390,
      });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#5B6677')
      .text(
        `Generated: ${shortTimestamp(input.generatedAt)}  |  Flat ID: ${input.flatId}  |  Status: ${input.status}${
          input.scenarioBadge ? `  |  ${sanitizeAscii(input.scenarioBadge)}` : ''
        }`,
        PAGE_LEFT,
        doc.y + 3,
        { width: 390 },
      );

    if (input.scenarioDescription) {
      doc
        .font('Helvetica-Oblique')
        .fontSize(8.5)
        .fillColor('#1F4E79')
        .text(sanitizeAscii(input.scenarioDescription), PAGE_LEFT, doc.y + 4, { width: 390 });
    }

    doc.moveDown(0.5);
    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#1A2233')
      .text(sanitizeAscii(input.flatTitle), PAGE_LEFT, doc.y, { width: 390 });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#5B6677')
      .text(sanitizeAscii(input.address), PAGE_LEFT, doc.y + 2, { width: 390 });
    doc
      .fillColor('#1A2233')
      .text(
        `Tenancy: ${sanitizeAscii(input.tenancyPeriod)}  |  Security Deposit: ${formatInrAscii(
          input.depositAmountPaise,
        )}`,
        PAGE_LEFT,
        doc.y + 3,
        { width: 390 },
      );
    doc.text(
      `Parties: ${sanitizeAscii(input.members.map((m) => `${m.name} (${m.role})`).join(' | '))}`,
      PAGE_LEFT,
      doc.y + 2,
      { width: 390 },
    );

    const leftBottomY = doc.y;

    // QR box on right
    doc.image(qrBuffer, PAGE_LEFT + 412, headerTop, { width: 96 });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#5B6677')
      .text('Scan to verify live', PAGE_LEFT + 410, headerTop + 99, {
        width: 100,
        align: 'center',
      });

    doc.y = Math.max(leftBottomY + 6, headerTop + 116);
    doc
      .font('Helvetica')
      .fontSize(8.2)
      .fillColor('#1F4E79')
      .text(`Public Verification URL: ${input.verifyUrl}`, PAGE_LEFT, doc.y, {
        width: PAGE_WIDTH,
        link: input.verifyUrl,
      });

    // Cryptographic Seal & Integrity Box
    doc.moveDown(0.5);
    const sealY = doc.y;
    const sealHeight = input.verification.valid ? 74 : 88;
    const sealBg = input.verification.valid ? '#EEF8F3' : '#FDF2F2';
    const sealBorder = input.verification.valid ? '#1B7F4C' : '#B3261E';
    doc
      .roundedRect(PAGE_LEFT, sealY, PAGE_WIDTH, sealHeight, 4)
      .fillAndStroke(sealBg, sealBorder);

    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(sealBorder)
      .text(
        input.verification.valid
          ? `CRYPTOGRAPHIC INTEGRITY: VALID (${input.verification.checkedEntries} ledger entries & ${input.verification.checkedPhotos} SHA-256 photos verified)`
          : `TAMPER ALERT: INTEGRITY FAILED AT SEQUENCE #${input.verification.firstBrokenSeq ?? '?'}`,
        PAGE_LEFT + 10,
        sealY + 8,
        { width: PAGE_WIDTH - 20 },
      );

    const genesisHash = input.entries?.[0]?.hash ?? '-';
    doc
      .font('Courier')
      .fontSize(7.5)
      .fillColor('#1A2233')
      .text(
        `Head #${input.verification.headSeq} SHA-256 : ${input.verification.headHash}`,
        PAGE_LEFT + 10,
        sealY + 24,
        { width: PAGE_WIDTH - 20 },
      );
    doc.text(
      `Genesis #1 SHA-256 : ${genesisHash}`,
      PAGE_LEFT + 10,
      sealY + 35,
      { width: PAGE_WIDTH - 20 },
    );
    doc.text(
      `Receipt Signature  : ${input.receiptSignature} (${
        input.receiptValid ? 'VERIFIED' : 'MISMATCH / INVALIDATED'
      })`,
      PAGE_LEFT + 10,
      sealY + 46,
      { width: PAGE_WIDTH - 20 },
    );

    if (!input.verification.valid && input.verification.reason) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#B3261E')
        .text(
          `Diagnostic: ${sanitizeAscii(input.verification.reason)}. Report issuance for tampered chains is blocked.`,
          PAGE_LEFT + 10,
          sealY + 60,
          { width: PAGE_WIDTH - 20 },
        );
    }

    doc.y = sealY + sealHeight + 12;

    // Executive Scores & Settlement Breakdown
    const a = input.analytics;
    const summaryText = sanitizeAscii(a.conclusionSummary);
    const nextActionText = sanitizeAscii(a.recommendedAction);

    ensureSpace(175);
    const execY = doc.y;
    doc
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .fillColor('#1A2233')
      .text('Executive Scores & Deposit Settlement Analysis', PAGE_LEFT, execY);

    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#1F4E79')
      .text(
        `${sanitizeAscii(a.outcomeLabel)}  (${a.outcomeTier})  -  Overall Score: ${a.overallScorePct}%`,
        PAGE_LEFT,
        doc.y + 3,
      );

    // 5-cell Score Grid
    const gridY = doc.y + 6;
    const cellW = (PAGE_WIDTH - 16) / 5;
    const shiftSign = a.netConditionDeltaPoints > 0 ? '+' : '';
    const pctSign = a.netConditionDeltaPct > 0 ? '+' : '';
    const scoreCells = [
      { label: 'Move-In Score', val: `${a.moveInScorePct}%` },
      {
        label: 'Move-Out Score',
        val: a.moveOutScorePct !== null ? `${a.moveOutScorePct}%` : 'Pending',
      },
      {
        label: 'Condition Shift',
        val: `${shiftSign}${a.netConditionDeltaPoints} pts (${pctSign}${a.netConditionDeltaPct}%)`,
      },
      {
        label: 'Joint Consensus',
        val: `${a.consensusScorePct}% (${a.attestedCount}/${a.totalItems})`,
      },
      { label: 'Photo Coverage', val: `${a.evidenceCoveragePct}%` },
    ];

    scoreCells.forEach((cell, idx) => {
      const cx = PAGE_LEFT + idx * (cellW + 4);
      doc.roundedRect(cx, gridY, cellW, 34, 3).fillAndStroke('#F5F7FA', '#D8DEE8');
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#5B6677')
        .text(cell.label, cx + 6, gridY + 5, { width: cellW - 12 });
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#1A2233')
        .text(cell.val, cx + 6, gridY + 16, { width: cellW - 12 });
    });

    // 3-cell Financial Strip
    const finY = gridY + 40;
    const finW = (PAGE_WIDTH - 8) / 3;
    const finCells = [
      {
        label: 'Recorded Security Deposit',
        val: formatInrAscii(input.depositAmountPaise),
        color: '#1A2233',
      },
      {
        label: 'Condition-Supported Refund',
        val: formatInrAscii(a.estimatedRefundPaise),
        color: '#1B7F4C',
      },
      {
        label: `Under Review Holdback (${a.suggestedHoldbackPct}%)`,
        val: formatInrAscii(a.estimatedHoldbackPaise),
        color: a.estimatedHoldbackPaise > 0 ? '#B3261E' : '#1A2233',
      },
    ];

    finCells.forEach((cell, idx) => {
      const fx = PAGE_LEFT + idx * (finW + 4);
      doc.roundedRect(fx, finY, finW, 34, 3).fillAndStroke('#FFFFFF', '#D8DEE8');
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#5B6677')
        .text(cell.label, fx + 8, finY + 5, { width: finW - 16 });
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor(cell.color)
        .text(cell.val, fx + 8, finY + 16, { width: finW - 16 });
    });

    doc.y = finY + 40;
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#1A2233')
      .text(summaryText, PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor('#1F4E79')
      .text(`Recommended Next Step: ${nextActionText}`, PAGE_LEFT, doc.y + 3, {
        width: PAGE_WIDTH,
      });
    doc
      .font('Helvetica')
      .fontSize(7.2)
      .fillColor('#5B6677')
      .text(
        'Scoring Model: Overall = 60% Effective Condition + 25% Joint Consensus + 15% Photo Coverage. Per-item drop holdback shares: -1 lvl = 8%, -2 lvl = 22%, -3 lvl = 42%, -4 lvl = 65%; dispute surcharge = +5-6% share; improvement offset <= 35% of gross holdback.',
        PAGE_LEFT,
        doc.y + 3,
        { width: PAGE_WIDTH },
      );

    // Section 3: Itemized Fixture Diff & Evidence Photos
    doc.moveDown(0.8);
    ensureSpace(40);
    doc
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .fillColor('#1A2233')
      .text(
        `Itemized Condition Diff & Evidence Fingerprints (${input.rows.length} Fixtures)`,
        PAGE_LEFT,
        doc.y,
      );
    doc.moveDown(0.4);

    const impactByItem = new Map(a.itemImpacts.map((imp) => [imp.itemId, imp]));

    input.rows.forEach((row, index) => {
      const pair = input.photosByItemId?.[row.itemId];
      const mInPhoto = pair?.moveIn[0];
      const mOutPhoto = pair?.moveOut[0];
      const mInImgBuf = mInPhoto ? resolvedBuffers.get(mInPhoto.uploadId) : undefined;
      const mOutImgBuf = mOutPhoto ? resolvedBuffers.get(mOutPhoto.uploadId) : undefined;
      const hasAnyEmbeddedImg = Boolean(mInImgBuf || mOutImgBuf);
      const hasDisputeNote = Boolean(row.moveIn.disputeComment || row.moveOut?.disputeComment);

      const cardH = (hasAnyEmbeddedImg ? 158 : 96) + (hasDisputeNote ? 14 : 0);
      ensureSpace(cardH + 8);

      const cardY = doc.y;
      doc.roundedRect(PAGE_LEFT, cardY, PAGE_WIDTH, cardH, 4).stroke('#D8DEE8');
      doc.rect(PAGE_LEFT, cardY, PAGE_WIDTH, 22).fill('#F5F7FA');

      const deltaText =
        row.status === 'DEGRADED'
          ? `DEGRADED (${row.delta})`
          : row.status === 'IMPROVED'
            ? `IMPROVED (+${row.delta})`
            : row.status;
      const statusTone =
        row.status === 'DEGRADED' || row.hasDispute
          ? '#B3261E'
          : row.status === 'IMPROVED'
            ? '#1B7F4C'
            : '#1F4E79';

      const imp = impactByItem.get(row.itemId);
      const impactText = imp
        ? `Holdback: ${formatInrAscii(imp.estimatedHoldbackPaise)} | Impact: ${
            imp.impactScoreDeltaPct > 0 ? '+' : ''
          }${imp.impactScoreDeltaPct}%`
        : '';

      doc
        .font('Helvetica-Bold')
        .fontSize(9.2)
        .fillColor('#1A2233')
        .text(
          sanitizeAscii(`${index + 1}. ${row.room} - ${row.label}`),
          PAGE_LEFT + 8,
          cardY + 6.5,
          { width: 235 },
        );

      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(statusTone)
        .text(
          `${deltaText}${row.hasDispute ? ' | DISPUTED' : ' | ATTESTED'}${
            impactText ? ` (${impactText})` : ''
          }`,
          PAGE_LEFT + 240,
          cardY + 7,
          { width: 267, align: 'right' },
        );

      const colW = (PAGE_WIDTH - 24) / 2;
      const leftX = PAGE_LEFT + 8;
      const rightX = PAGE_LEFT + 16 + colW;
      const bodyY = cardY + 28;

      const mInEntry = entryBySeq.get(row.moveIn.seq);
      const mOutEntry = row.moveOut ? entryBySeq.get(row.moveOut.seq) : undefined;

      // Move-In Column
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#1F4E79')
        .text(
          `MOVE-IN: ${CONDITION_LABELS[row.moveIn.condition]} (${row.moveIn.condition}/5)  [Seq #${row.moveIn.seq}${
            mInEntry ? ` | ${shortTimestamp(mInEntry.createdAt)}` : ''
          }]`,
          leftX,
          bodyY,
          { width: colW },
        );
      doc
        .font('Helvetica')
        .fontSize(7.8)
        .fillColor('#1A2233')
        .text(sanitizeAscii(row.moveIn.notes || 'No notes recorded.'), leftX, bodyY + 11, {
          width: colW,
          height: 24,
          ellipsis: true,
        });
      doc
        .font('Courier')
        .fontSize(6.8)
        .fillColor('#5B6677')
        .text(
          mInPhoto
            ? `Photo SHA256: ${mInPhoto.sha256.slice(0, 20)}... (${formatBytesKb(mInPhoto.bytes)})`
            : `Photos count: ${row.moveIn.photosCount ?? 0}`,
          leftX,
          bodyY + 37,
          { width: colW },
        );

      if (mInImgBuf) {
        try {
          doc.image(mInImgBuf, leftX, bodyY + 49, { fit: [130, 74] });
        } catch {
          // ignore non-embeddable image bytes
        }
      }

      // Move-Out Column
      if (row.moveOut) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(row.hasDispute ? '#B3261E' : '#1F4E79')
          .text(
            `MOVE-OUT: ${CONDITION_LABELS[row.moveOut.condition]} (${row.moveOut.condition}/5)  [Seq #${row.moveOut.seq}${
              mOutEntry ? ` | ${shortTimestamp(mOutEntry.createdAt)}` : ''
            }]`,
            rightX,
            bodyY,
            { width: colW },
          );
        doc
          .font('Helvetica')
          .fontSize(7.8)
          .fillColor('#1A2233')
          .text(sanitizeAscii(row.moveOut.notes || 'No notes recorded.'), rightX, bodyY + 11, {
            width: colW,
            height: 24,
            ellipsis: true,
          });
        doc
          .font('Courier')
          .fontSize(6.8)
          .fillColor('#5B6677')
          .text(
            mOutPhoto
              ? `Photo SHA256: ${mOutPhoto.sha256.slice(0, 20)}... (${formatBytesKb(mOutPhoto.bytes)})`
              : `Photos count: ${row.moveOut.photosCount ?? 0}`,
            rightX,
            bodyY + 37,
            { width: colW },
          );

        if (mOutImgBuf) {
          try {
            doc.image(mOutImgBuf, rightX, bodyY + 49, { fit: [130, 74] });
          } catch {
            // ignore non-embeddable image bytes
          }
        }
      } else {
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#5B6677')
          .text('MOVE-OUT: Not assessed yet.', rightX, bodyY, { width: colW });
      }

      if (hasDisputeNote) {
        const noteStr = [
          row.moveIn.disputeComment ? `Move-in Dispute: ${row.moveIn.disputeComment}` : '',
          row.moveOut?.disputeComment ? `Move-out Dispute: ${row.moveOut.disputeComment}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        doc
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .fillColor('#B3261E')
          .text(sanitizeAscii(noteStr), PAGE_LEFT + 8, cardY + cardH - 16, {
            width: PAGE_WIDTH - 16,
            ellipsis: true,
          });
      }

      doc.y = cardY + cardH + 7;
    });

    // Section 4: Complete Hash-Chained Ledger Audit Trail
    if (input.entries && input.entries.length > 0) {
      doc.moveDown(0.5);
      ensureSpace(64);
      doc
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .fillColor('#1A2233')
        .text(
          `Cryptographic Ledger Audit Trail (${input.entries.length} Sequential Entries)`,
          PAGE_LEFT,
          doc.y,
        );
      doc.moveDown(0.3);

      const drawTrailHeader = () => {
        const hy = doc.y;
        doc.rect(PAGE_LEFT, hy, PAGE_WIDTH, 16).fill('#F5F7FA');
        doc
          .font('Courier-Bold')
          .fontSize(7)
          .fillColor('#1A2233')
          .text(
            'SEQ  TIMESTAMP (UTC)      TYPE                 PHASE     ROLE      PREVHASH    ENTRYHASH',
            PAGE_LEFT + 5,
            hy + 4.5,
            { width: PAGE_WIDTH - 10 },
          );
        doc.y = hy + 18;
      };

      drawTrailHeader();

      for (const entry of input.entries) {
        if (doc.y + 14 > PAGE_BOTTOM) {
          doc.addPage();
          doc.rect(0, 0, 595.28, 6).fill('#1F4E79');
          doc.y = 32;
          drawTrailHeader();
        }
        const isBroken =
          !input.verification.valid && input.verification.firstBrokenSeq === entry.seq;
        const seqStr = `#${entry.seq}`.padEnd(4, ' ');
        const tsStr = shortTimestamp(entry.createdAt).padEnd(20, ' ');
        const typeStr = entry.type.padEnd(20, ' ');
        const phaseStr = (entry.phase ?? '-').padEnd(9, ' ');
        const roleStr = entry.actorRole.padEnd(9, ' ');
        const prevStr = `${entry.prevHash.slice(0, 9)}..`;
        const hashStr = `${entry.hash.slice(0, 9)}..${isBroken ? ' *BROKEN*' : ''}`;

        if (isBroken) {
          doc.rect(PAGE_LEFT, doc.y - 1, PAGE_WIDTH, 12).fill('#FDF2F2');
        }

        doc
          .font('Courier')
          .fontSize(6.8)
          .fillColor(isBroken ? '#B3261E' : '#1A2233')
          .text(
            `${seqStr} ${tsStr} ${typeStr} ${phaseStr} ${roleStr} ${prevStr} ${hashStr}`,
            PAGE_LEFT + 5,
            doc.y + 1,
            { width: PAGE_WIDTH - 10 },
          );
        doc.y += 1.5;
      }
    }

    // Disclaimer
    doc.moveDown(0.8);
    ensureSpace(36);
    doc
      .font('Helvetica')
      .fontSize(7.8)
      .fillColor('#5B6677')
      .text(
        'Evidence-Aid Notice: MoveInSaathi documents property condition evidence verified by both parties via SHA-256 hash chaining and HMAC-SHA256 receipts. It is not a legal contract, escrow service, or substitute for legal advice.',
        PAGE_LEFT,
        doc.y,
        { width: PAGE_WIDTH },
      );

    doc.end();
  });
}

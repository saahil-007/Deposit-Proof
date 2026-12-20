import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { formatPaiseToInr } from '../../shared/diff.ts';
import { SCENARIO_REPORTS } from '../../shared/scenarioReports.ts';
import { loadConfig } from '../config/env.ts';
import {
  buildDetailedReportPdfBuffer,
  defaultResolvePublicPoolPhoto,
} from '../services/pdfReport.ts';

async function main() {
  const config = loadConfig();
  const outDir = path.resolve(process.cwd(), 'docs', 'reports');
  await fs.mkdir(outDir, { recursive: true });

  const summaryRows: string[] = [];

  for (const scenario of SCENARIO_REPORTS) {
    const verifyUrl = `https://github.com/saahil-007/Deposit-Proof#sample--scenario-reports`;
    const pdfBuffer = await buildDetailedReportPdfBuffer({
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

    const pdfSha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
    const pdfPath = path.join(outDir, scenario.pdfFilename);
    await fs.writeFile(pdfPath, pdfBuffer);

    const receiptFilename = scenario.pdfFilename.replace(/\.pdf$/, '.receipt.json');
    const receiptPath = path.join(outDir, receiptFilename);
    const receiptPayload = {
      isSample: true,
      shareToken: scenario.shareToken,
      scenarioBadge: scenario.scenarioBadge,
      flatId: scenario.flatId,
      flatTitle: scenario.flatTitle,
      locality: scenario.locality,
      tenancyPeriod: scenario.tenancyPeriod,
      depositAmountPaise: scenario.depositAmountPaise,
      headSeq: scenario.verification.headSeq,
      headHash: scenario.verification.headHash,
      checkedEntries: scenario.verification.checkedEntries,
      checkedPhotos: scenario.verification.checkedPhotos,
      integrityValid: scenario.verification.valid,
      firstBrokenSeq: scenario.verification.firstBrokenSeq,
      failureReason: scenario.verification.reason,
      pdfFilename: scenario.pdfFilename,
      pdfSha256,
      pdfBytes: pdfBuffer.byteLength,
      generatedAt: scenario.generatedAt,
      algorithm: 'SHA256-COMMITMENT-DEMO-V1',
      signature: scenario.receiptSignature,
      receiptValid: scenario.receiptValid,
      analyticsSummary: {
        outcomeTier: scenario.analytics.outcomeTier,
        outcomeLabel: scenario.analytics.outcomeLabel,
        overallScorePct: scenario.analytics.overallScorePct,
        moveInScorePct: scenario.analytics.moveInScorePct,
        moveOutScorePct: scenario.analytics.moveOutScorePct,
        consensusScorePct: scenario.analytics.consensusScorePct,
        evidenceCoveragePct: scenario.analytics.evidenceCoveragePct,
        estimatedRefundInr: formatPaiseToInr(scenario.analytics.estimatedRefundPaise),
        estimatedHoldbackInr: formatPaiseToInr(scenario.analytics.estimatedHoldbackPaise),
        suggestedHoldbackPct: scenario.analytics.suggestedHoldbackPct,
      },
      referenceUrl: verifyUrl,
    };

    await fs.writeFile(receiptPath, JSON.stringify(receiptPayload, null, 2) + '\n', 'utf8');

    const a = scenario.analytics;
    const integrityText = scenario.verification.valid
      ? `VALID (${scenario.verification.checkedEntries} entries, ${scenario.verification.checkedPhotos} photos)`
      : `BROKEN at #${scenario.verification.firstBrokenSeq}`;

    summaryRows.push(
      `| **${scenario.scenarioBadge}** | \`${scenario.flatTitle}\` (${formatPaiseToInr(scenario.depositAmountPaise)}) | \`${a.outcomeTier}\` (${a.overallScorePct}%) | **${formatPaiseToInr(a.estimatedRefundPaise)}** / **${formatPaiseToInr(a.estimatedHoldbackPaise)}** (${a.suggestedHoldbackPct}%) | ${integrityText} | [PDF](${scenario.pdfFilename}) · [Receipt](${receiptFilename}) · \`/sample-reports?report=${scenario.shareToken}\` |`,
    );

    console.log(
      `Generated ${scenario.pdfFilename} (${(pdfBuffer.byteLength / 1024).toFixed(1)} KB, sha256=${pdfSha256.slice(0, 12)}…)`,
    );
  }

  const md = `# MoveInSaathi Scenario & Sample Reports

Every report below is generated deterministically from a complete **SHA-256 hash-chained ledger** (\`seq #1\` through phase-lock) using verified JPEG evidence from [\`public/evidence-pool/\`](../../public/evidence-pool) and the shared scoring engine (\`shared/diff.ts\`).

| Scenario | Property & Deposit | Outcome Tier & Score | Refund / Holdback | Chain Integrity | Artifacts & Live Route |
| --- | --- | --- | --- | --- | --- |
${summaryRows.join('\n')}

## How Each Scenario Was Constructed

1. **Flagship Demo (\`demo-12b\`)** — 32 hash-chained entries across all 6 room fixture families. Kitchen and Entry fixtures improve (\`+1\` each), Balcony shows minor monsoon wear (\`-1\`), and Living Room Wall Paint drops (\`4 -> 2\`) with a counterparty **\`DISPUTED\`** flag, triggering \`DISPUTED_REVIEW_REQUIRED\`.
2. **Scenario A · Full Refund (\`scenario-full-refund\`)** — All 6 fixtures match or exceed move-in condition (\`+3\` net shift, \`100%\` consensus, \`100%\` photo coverage), resulting in **₹0 holdback** and \`FULL_REFUND_SUPPORTED\`.
3. **Scenario B · Minor Wear Review (\`scenario-minor-wear\`)** — 4 unchanged fixtures plus mild fair wear on Wall Paint and Bathroom tiles, mutually \`ATTESTED\` with zero disputes, landing in \`MINOR_WEAR_REVIEW\` (\`<= 10%\` holdback).
4. **Scenario C · Major Deduction & Superseding Revision (\`scenario-deduction\`)** — Demonstrates append-only \`supersedesSeq\` revision on Living Room Wall Paint (initial \`3/5\` disputed by landlord, revised to \`2/5\` and attested), combined with severe bathroom seepage (\`5 -> 1\`) and corroded balcony grille weld (\`5 -> 1\`), yielding \`DEDUCTION_JUSTIFIED\`.
5. **Scenario D · Tamper Detection Alert (\`scenario-tampered\`)** — Simulates unauthorized post-lock database tampering on entry \`#3\` (altering Move-In Living Room Wall Paint from \`2/5\` pre-existing wear to \`5/5\` spotless without valid downstream hashes). \`verifyChain\` immediately pinpoints \`firstBrokenSeq: 3\` and marks the cryptographic receipt invalid.
`;

  await fs.writeFile(path.join(outDir, 'SCENARIO_REPORTS_SUMMARY.md'), md, 'utf8');
  console.log('Generated docs/reports/SCENARIO_REPORTS_SUMMARY.md');
}

main().catch((err) => {
  console.error('Scenario generation failed:', err);
  process.exit(1);
});

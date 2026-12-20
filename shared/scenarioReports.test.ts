import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIO_REPORTS, getScenarioReportByToken } from './scenarioReports.ts';

test('all 5 scenario reports have consistent chains, digests, and expected outcome tiers', () => {
  assert.equal(SCENARIO_REPORTS.length, 5);

  const demo = getScenarioReportByToken('demo-12b');
  assert.ok(demo);
  assert.equal(demo.verification.valid, true);
  assert.equal(demo.receiptValid, true);
  assert.equal(demo.analytics.outcomeTier, 'DISPUTED_REVIEW_REQUIRED');
  assert.equal(demo.summary.total, 6);
  assert.equal(demo.summary.disputedCount, 1);
  assert.equal(demo.verification.checkedPhotos, 12);

  const fullRefund = getScenarioReportByToken('scenario-full-refund');
  assert.ok(fullRefund);
  assert.equal(fullRefund.verification.valid, true);
  assert.equal(fullRefund.analytics.outcomeTier, 'FULL_REFUND_SUPPORTED');
  assert.equal(fullRefund.analytics.estimatedHoldbackPaise, 0);
  assert.equal(fullRefund.analytics.estimatedRefundPaise, fullRefund.depositAmountPaise);
  assert.equal(fullRefund.analytics.consensusScorePct, 100);
  assert.equal(fullRefund.analytics.evidenceCoveragePct, 100);

  const minorWear = getScenarioReportByToken('scenario-minor-wear');
  assert.ok(minorWear);
  assert.equal(minorWear.verification.valid, true);
  assert.equal(minorWear.analytics.outcomeTier, 'MINOR_WEAR_REVIEW');
  assert.ok(minorWear.analytics.suggestedHoldbackPct > 0 && minorWear.analytics.suggestedHoldbackPct <= 10);
  assert.equal(minorWear.analytics.consensusScorePct, 100);

  const deduction = getScenarioReportByToken('scenario-deduction');
  assert.ok(deduction);
  assert.equal(deduction.verification.valid, true);
  assert.equal(deduction.analytics.outcomeTier, 'DEDUCTION_JUSTIFIED');
  assert.ok(deduction.analytics.suggestedHoldbackPct > 10);
  assert.equal(deduction.analytics.consensusScorePct, 100);
  // Superseding revision added 1 extra photo reference (12 + 1 = 13)
  assert.equal(deduction.verification.checkedPhotos, 13);
  const wallDiff = deduction.diff.find((r) => r.itemId === 'item_wall_paint');
  assert.equal(wallDiff?.moveOut?.condition, 2);

  const tampered = getScenarioReportByToken('scenario-tampered');
  assert.ok(tampered);
  assert.equal(tampered.verification.valid, false);
  assert.equal(tampered.receiptValid, false);
  assert.equal(tampered.verification.firstBrokenSeq, 3);
  assert.match(tampered.verification.reason || '', /mismatch at #3/i);
});

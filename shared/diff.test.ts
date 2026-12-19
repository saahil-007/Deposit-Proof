import test from 'node:test';
import assert from 'node:assert/strict';
import { computeInspectionAnalytics, diffPhases, type PhaseItemState } from './diff.ts';

const baseMoveIn: PhaseItemState[] = [
  {
    itemId: 'item_1',
    room: 'Living Room',
    label: 'Wall paint',
    condition: 4,
    notes: 'Clean paint',
    attestation: 'ATTESTED',
    photosCount: 1,
    seq: 1,
  },
  {
    itemId: 'item_2',
    room: 'Kitchen',
    label: 'Granite countertop',
    condition: 5,
    notes: 'Spotless slab',
    attestation: 'ATTESTED',
    photosCount: 1,
    seq: 2,
  },
  {
    itemId: 'item_3',
    room: 'Bathroom',
    label: '15L Geyser',
    condition: 4,
    notes: 'Works well',
    attestation: 'ATTESTED',
    photosCount: 1,
    seq: 3,
  },
];

test('every single user choice cascades independently into scores, deposit impact, and conclusion', () => {
  const deposit = 10000000; // ₹1,00,000

  // 1. Clean matched move-out => Full Refund Supported, 0 holdback
  const cleanMoveOut: PhaseItemState[] = [
    { ...baseMoveIn[0], seq: 10 },
    { ...baseMoveIn[1], seq: 11 },
    { ...baseMoveIn[2], seq: 12 },
  ];
  const a1 = computeInspectionAnalytics(diffPhases(baseMoveIn, cleanMoveOut), deposit);
  assert.equal(a1.outcomeTier, 'FULL_REFUND_SUPPORTED');
  assert.equal(a1.estimatedHoldbackPaise, 0);
  assert.equal(a1.estimatedRefundPaise, deposit);
  assert.equal(a1.consensusScorePct, 100);
  assert.equal(a1.evidenceCoveragePct, 100);

  // 2. Degrading ONE item by 1 point lowers moveOutScorePct, increases holdback, lowers refund, changes conclusion
  const slightDropMoveOut: PhaseItemState[] = [
    { ...baseMoveIn[0], condition: 3, seq: 10 },
    { ...baseMoveIn[1], seq: 11 },
    { ...baseMoveIn[2], seq: 12 },
  ];
  const a2 = computeInspectionAnalytics(diffPhases(baseMoveIn, slightDropMoveOut), deposit);
  assert.ok(a2.moveOutScorePct! < a1.moveOutScorePct!);
  assert.ok(a2.estimatedHoldbackPaise > a1.estimatedHoldbackPaise);
  assert.ok(a2.estimatedRefundPaise < a1.estimatedRefundPaise);
  assert.equal(a2.outcomeTier, 'MINOR_WEAR_REVIEW');
  assert.notEqual(a2.conclusionSummary, a1.conclusionSummary);

  // 3. Degrading that SAME item further to Damaged (1/5) cascades even harder
  const severeDropMoveOut: PhaseItemState[] = [
    { ...baseMoveIn[0], condition: 1, seq: 10 },
    { ...baseMoveIn[1], seq: 11 },
    { ...baseMoveIn[2], seq: 12 },
  ];
  const a3 = computeInspectionAnalytics(diffPhases(baseMoveIn, severeDropMoveOut), deposit);
  assert.ok(a3.moveOutScorePct! < a2.moveOutScorePct!);
  assert.ok(a3.estimatedHoldbackPaise > a2.estimatedHoldbackPaise);
  assert.ok(a3.overallScorePct < a2.overallScorePct);
  assert.equal(a3.outcomeTier, 'DEDUCTION_JUSTIFIED');

  // 4. Changing MOVE-IN baseline on item 1 from 4 -> 2 (pre-existing scuff documented!) changes delta to -1 instead of -3
  const adjustedMoveIn: PhaseItemState[] = [
    { ...baseMoveIn[0], condition: 2 },
    baseMoveIn[1],
    baseMoveIn[2],
  ];
  const a4 = computeInspectionAnalytics(diffPhases(adjustedMoveIn, severeDropMoveOut), deposit);
  assert.ok(a4.moveInScorePct < a3.moveInScorePct);
  assert.ok(a4.estimatedHoldbackPaise < a3.estimatedHoldbackPaise);
  assert.ok(a4.estimatedRefundPaise > a3.estimatedRefundPaise);

  // 5. Toggling attestation to DISPUTED changes consensusScorePct, overallScorePct, and outcomeTier
  const disputedMoveOut: PhaseItemState[] = [
    { ...baseMoveIn[0], attestation: 'DISPUTED', disputeComment: 'Pre-existing', seq: 10 },
    { ...baseMoveIn[1], seq: 11 },
    { ...baseMoveIn[2], seq: 12 },
  ];
  const a5 = computeInspectionAnalytics(diffPhases(baseMoveIn, disputedMoveOut), deposit);
  assert.ok(a5.consensusScorePct < a1.consensusScorePct);
  assert.ok(a5.overallScorePct < a1.overallScorePct);
  assert.equal(a5.outcomeTier, 'DISPUTED_REVIEW_REQUIRED');

  // 6. Removing photo evidence lowers evidenceCoveragePct & overallScorePct independently
  const noPhotoMoveOut: PhaseItemState[] = [
    { ...baseMoveIn[0], photosCount: 0, seq: 10 },
    { ...baseMoveIn[1], seq: 11 },
    { ...baseMoveIn[2], seq: 12 },
  ];
  const a6 = computeInspectionAnalytics(diffPhases(baseMoveIn, noPhotoMoveOut), deposit);
  assert.ok(a6.evidenceCoveragePct < a1.evidenceCoveragePct);
  assert.ok(a6.overallScorePct < a1.overallScorePct);

  // 7. Leaving 1 item unassessed switches tier to INCOMPLETE_ASSESSMENT
  const partialMoveOut = cleanMoveOut.slice(0, 2);
  const a7 = computeInspectionAnalytics(diffPhases(baseMoveIn, partialMoveOut), deposit);
  assert.equal(a7.unassessedCount, 1);
  assert.equal(a7.outcomeTier, 'INCOMPLETE_ASSESSMENT');
});

test('move-in preview analytics shifts when ratings, attestations, or photos change', () => {
  const deposit = 5000000;
  const rowsPending = diffPhases(
    [
      { ...baseMoveIn[0], attestation: 'PENDING', photosCount: 0 },
      baseMoveIn[1],
    ],
    [],
  );
  const previewPending = computeInspectionAnalytics(rowsPending, deposit, {
    mode: 'MOVE_IN_PREVIEW',
  });
  assert.equal(previewPending.outcomeTier, 'BASELINE_IN_PROGRESS');
  assert.equal(previewPending.evidenceCoveragePct, 50);

  const rowsReady = diffPhases([baseMoveIn[0], baseMoveIn[1]], []);
  const previewReady = computeInspectionAnalytics(rowsReady, deposit, {
    mode: 'MOVE_IN_PREVIEW',
  });
  assert.equal(previewReady.outcomeTier, 'BASELINE_READY');
  assert.equal(previewReady.evidenceCoveragePct, 100);
  assert.ok(previewReady.overallScorePct > previewPending.overallScorePct);
});

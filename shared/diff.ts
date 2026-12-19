export type ConditionScore = 1 | 2 | 3 | 4 | 5;

export const CONDITION_LABELS: Record<ConditionScore, string> = {
  5: 'Excellent',
  4: 'Good',
  3: 'Fair',
  2: 'Poor',
  1: 'Damaged',
};

export type AttestationStatus = 'PENDING' | 'ATTESTED' | 'DISPUTED';

export interface PhaseItemState {
  itemId: string;
  room: string;
  label: string;
  condition: ConditionScore;
  notes: string;
  attestation: AttestationStatus;
  disputeComment?: string;
  photosCount?: number;
  seq: number;
}

export type DiffStatus = 'DEGRADED' | 'UNCHANGED' | 'IMPROVED' | 'NOT_ASSESSED';

export interface ItemDiffRow {
  itemId: string;
  room: string;
  label: string;
  moveIn: PhaseItemState;
  moveOut: PhaseItemState | null;
  status: DiffStatus;
  delta: number | null;
  hasDispute: boolean;
}

export type OutcomeTier =
  | 'FULL_REFUND_SUPPORTED'
  | 'MINOR_WEAR_REVIEW'
  | 'DEDUCTION_JUSTIFIED'
  | 'DISPUTED_REVIEW_REQUIRED'
  | 'INCOMPLETE_ASSESSMENT'
  | 'BASELINE_READY'
  | 'BASELINE_IN_PROGRESS';

export interface ItemAnalyticsImpact {
  itemId: string;
  room: string;
  label: string;
  status: DiffStatus;
  moveInCondition: ConditionScore;
  moveOutCondition: ConditionScore | null;
  delta: number | null;
  hasDispute: boolean;
  attestation: AttestationStatus;
  hasPhotoEvidence: boolean;
  estimatedHoldbackPaise: number;
  impactScoreDeltaPct: number;
  reason: string;
}

export interface InspectionAnalytics {
  mode: 'MOVE_IN_PREVIEW' | 'MOVE_OUT_DIFF';
  totalItems: number;
  assessedCount: number;
  unassessedCount: number;
  degradedCount: number;
  unchangedCount: number;
  improvedCount: number;
  disputedCount: number;
  pendingCount: number;
  attestedCount: number;
  moveInScorePct: number;
  moveOutScorePct: number | null;
  netConditionDeltaPoints: number;
  netConditionDeltaPct: number;
  consensusScorePct: number;
  evidenceCoveragePct: number;
  overallScorePct: number;
  suggestedHoldbackPct: number;
  estimatedHoldbackPaise: number;
  estimatedRefundPaise: number;
  outcomeTier: OutcomeTier;
  outcomeLabel: string;
  conclusionSummary: string;
  recommendedAction: string;
  itemImpacts: ItemAnalyticsImpact[];
}

export function diffPhases(
  moveInItems: PhaseItemState[],
  moveOutItems: PhaseItemState[],
): ItemDiffRow[] {
  const moveOutMap = new Map<string, PhaseItemState>();
  for (const item of moveOutItems) {
    moveOutMap.set(item.itemId, item);
  }

  return moveInItems.map((moveIn) => {
    const moveOut = moveOutMap.get(moveIn.itemId) ?? null;
    if (!moveOut) {
      return {
        itemId: moveIn.itemId,
        room: moveIn.room,
        label: moveIn.label,
        moveIn,
        moveOut: null,
        status: 'NOT_ASSESSED',
        delta: null,
        hasDispute: moveIn.attestation === 'DISPUTED',
      };
    }

    const delta = moveOut.condition - moveIn.condition;
    let status: DiffStatus = 'UNCHANGED';
    if (delta < 0) status = 'DEGRADED';
    else if (delta > 0) status = 'IMPROVED';

    return {
      itemId: moveIn.itemId,
      room: moveIn.room,
      label: moveIn.label,
      moveIn,
      moveOut,
      status,
      delta,
      hasDispute: moveIn.attestation === 'DISPUTED' || moveOut.attestation === 'DISPUTED',
    };
  });
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function dropSeverityFraction(dropPoints: number): number {
  if (dropPoints <= 0) return 0;
  if (dropPoints === 1) return 0.08;
  if (dropPoints === 2) return 0.22;
  if (dropPoints === 3) return 0.42;
  return 0.65;
}

export function computeInspectionAnalytics(
  rows: ItemDiffRow[],
  depositAmountPaise: number,
  options?: { mode?: 'MOVE_IN_PREVIEW' | 'MOVE_OUT_DIFF' },
): InspectionAnalytics {
  const mode = options?.mode ?? 'MOVE_OUT_DIFF';
  const totalItems = rows.length;
  const safeDeposit = Math.max(0, Math.round(depositAmountPaise));

  if (totalItems === 0) {
    return {
      mode,
      totalItems: 0,
      assessedCount: 0,
      unassessedCount: 0,
      degradedCount: 0,
      unchangedCount: 0,
      improvedCount: 0,
      disputedCount: 0,
      pendingCount: 0,
      attestedCount: 0,
      moveInScorePct: 0,
      moveOutScorePct: null,
      netConditionDeltaPoints: 0,
      netConditionDeltaPct: 0,
      consensusScorePct: 0,
      evidenceCoveragePct: 0,
      overallScorePct: 0,
      suggestedHoldbackPct: 0,
      estimatedHoldbackPaise: 0,
      estimatedRefundPaise: safeDeposit,
      outcomeTier: 'BASELINE_IN_PROGRESS',
      outcomeLabel: 'No Items Recorded Yet',
      conclusionSummary:
        'Record room fixtures with photos and condition ratings to calculate baseline condition, verification consensus, and deposit impact.',
      recommendedAction: 'Add your first room fixture from the photo pool or camera.',
      itemImpacts: [],
    };
  }

  let moveInSum = 0;
  let moveOutSum = 0;
  let assessedCount = 0;
  let unassessedCount = 0;
  let degradedCount = 0;
  let unchangedCount = 0;
  let improvedCount = 0;
  let disputedCount = 0;
  let pendingCount = 0;
  let attestedCount = 0;
  let netConditionDeltaPoints = 0;
  let photoBackedChecks = 0;
  let totalPhotoCheckSlots = 0;
  let totalHoldbackWeight = 0;
  let improvementOffsetWeight = 0;

  const perItemShare = 1 / totalItems;
  const itemImpacts: ItemAnalyticsImpact[] = [];

  for (const row of rows) {
    moveInSum += row.moveIn.condition;
    const moveInPhotos = row.moveIn.photosCount ?? 0;
    const moveOutPhotos = row.moveOut?.photosCount ?? 0;

    if (mode === 'MOVE_IN_PREVIEW') {
      totalPhotoCheckSlots += 1;
      if (moveInPhotos > 0) photoBackedChecks += 1;

      if (row.moveIn.attestation === 'DISPUTED') disputedCount += 1;
      else if (row.moveIn.attestation === 'PENDING') pendingCount += 1;
      else attestedCount += 1;

      const itemCondPct = round1((row.moveIn.condition / 5) * 100);
      const baselineIssueWeight =
        row.moveIn.condition <= 2 ? (3 - row.moveIn.condition) * 0.03 * perItemShare : 0;

      itemImpacts.push({
        itemId: row.itemId,
        room: row.room,
        label: row.label,
        status: 'UNCHANGED',
        moveInCondition: row.moveIn.condition,
        moveOutCondition: null,
        delta: null,
        hasDispute: row.moveIn.attestation === 'DISPUTED',
        attestation: row.moveIn.attestation,
        hasPhotoEvidence: moveInPhotos > 0,
        estimatedHoldbackPaise: Math.round(safeDeposit * baselineIssueWeight),
        impactScoreDeltaPct: round1((row.moveIn.condition - 3) * 5 * perItemShare),
        reason:
          row.moveIn.attestation === 'DISPUTED'
            ? `Disputed at move-in (${CONDITION_LABELS[row.moveIn.condition]} ${row.moveIn.condition}/5) — needs correction before lock.`
            : row.moveIn.condition <= 2
              ? `Pre-existing wear documented at move-in (${row.moveIn.condition}/5) protects tenant against move-out blame.`
              : `Move-in baseline ${CONDITION_LABELS[row.moveIn.condition]} (${row.moveIn.condition}/5)${moveInPhotos > 0 ? ' with SHA-256 photo' : ' (no photo yet)'}.`,
      });
      continue;
    }

    // MOVE_OUT_DIFF mode
    totalPhotoCheckSlots += row.moveOut ? 2 : 1;
    if (moveInPhotos > 0) photoBackedChecks += 1;
    if (row.moveOut && moveOutPhotos > 0) photoBackedChecks += 1;

    if (row.hasDispute) disputedCount += 1;

    if (!row.moveOut) {
      unassessedCount += 1;
      if (row.moveIn.attestation === 'PENDING') pendingCount += 1;
      else if (row.moveIn.attestation === 'ATTESTED') attestedCount += 1;

      // Unassessed items add a temporary 5% uncertainty holdback per missing fixture
      const unassessedHoldback = 0.05 * perItemShare;
      totalHoldbackWeight += unassessedHoldback;

      itemImpacts.push({
        itemId: row.itemId,
        room: row.room,
        label: row.label,
        status: 'NOT_ASSESSED',
        moveInCondition: row.moveIn.condition,
        moveOutCondition: null,
        delta: null,
        hasDispute: row.hasDispute,
        attestation: row.moveIn.attestation,
        hasPhotoEvidence: moveInPhotos > 0,
        estimatedHoldbackPaise: Math.round(safeDeposit * unassessedHoldback),
        impactScoreDeltaPct: 0,
        reason: `Awaiting move-out inspection against ${row.moveIn.condition}/5 move-in baseline.`,
      });
      continue;
    }

    assessedCount += 1;
    moveOutSum += row.moveOut.condition;
    const delta = row.delta ?? row.moveOut.condition - row.moveIn.condition;
    netConditionDeltaPoints += delta;

    if (row.status === 'DEGRADED') degradedCount += 1;
    else if (row.status === 'IMPROVED') improvedCount += 1;
    else unchangedCount += 1;

    if (!row.hasDispute) {
      if (row.moveOut.attestation === 'PENDING') pendingCount += 1;
      else attestedCount += 1;
    }

    let itemHoldbackShare = 0;
    if (delta < 0) {
      itemHoldbackShare = dropSeverityFraction(-delta) * perItemShare;
      if (row.hasDispute) {
        itemHoldbackShare += 0.06 * perItemShare;
      }
      totalHoldbackWeight += itemHoldbackShare;
    } else if (row.hasDispute) {
      itemHoldbackShare = 0.05 * perItemShare;
      totalHoldbackWeight += itemHoldbackShare;
    } else if (delta > 0) {
      improvementOffsetWeight += Math.min(0.04, delta * 0.015) * perItemShare;
    }

    const reasonParts: string[] = [];
    if (delta < 0) {
      reasonParts.push(
        `Dropped ${Math.abs(delta)} level${Math.abs(delta) > 1 ? 's' : ''} (${row.moveIn.condition}/5 → ${row.moveOut.condition}/5)`,
      );
    } else if (delta > 0) {
      reasonParts.push(
        `Improved +${delta} level${delta > 1 ? 's' : ''} (${row.moveIn.condition}/5 → ${row.moveOut.condition}/5)`,
      );
    } else {
      reasonParts.push(`Matched move-in (${row.moveOut.condition}/5)`);
    }
    if (row.hasDispute) reasonParts.push('Disputed by counterparty');
    else if (row.moveOut.attestation === 'PENDING') reasonParts.push('Pending counterparty attestation');
    else reasonParts.push('Mutually attested');

    if (moveOutPhotos === 0) reasonParts.push('No move-out photo');

    itemImpacts.push({
      itemId: row.itemId,
      room: row.room,
      label: row.label,
      status: row.status,
      moveInCondition: row.moveIn.condition,
      moveOutCondition: row.moveOut.condition,
      delta,
      hasDispute: row.hasDispute,
      attestation: row.hasDispute ? 'DISPUTED' : row.moveOut.attestation,
      hasPhotoEvidence: moveInPhotos > 0 && moveOutPhotos > 0,
      estimatedHoldbackPaise: Math.round(safeDeposit * itemHoldbackShare),
      impactScoreDeltaPct: round1(((row.moveOut.condition - row.moveIn.condition) / 5) * 100 * perItemShare),
      reason: reasonParts.join(' · '),
    });
  }

  const moveInScorePct = round1((moveInSum / (totalItems * 5)) * 100);
  const moveOutScorePct =
    mode === 'MOVE_OUT_DIFF' && assessedCount > 0
      ? round1((moveOutSum / (assessedCount * 5)) * 100)
      : null;

  const netConditionDeltaPct =
    moveOutScorePct !== null ? round1(moveOutScorePct - moveInScorePct) : 0;

  const consensusScorePct = round1((attestedCount / totalItems) * 100);
  const evidenceCoveragePct =
    totalPhotoCheckSlots > 0 ? round1((photoBackedChecks / totalPhotoCheckSlots) * 100) : 0;

  if (mode === 'MOVE_IN_PREVIEW') {
    const overallScorePct = round1(
      moveInScorePct * 0.6 + consensusScorePct * 0.25 + evidenceCoveragePct * 0.15,
    );
    const outcomeTier: OutcomeTier =
      pendingCount === 0 && disputedCount === 0 ? 'BASELINE_READY' : 'BASELINE_IN_PROGRESS';
    const outcomeLabel =
      outcomeTier === 'BASELINE_READY'
        ? 'Move-In Baseline Ready to Lock'
        : disputedCount > 0
          ? 'Disputed Move-In Items Need Revision'
          : 'Move-In Baseline Under Review';

    const conclusionSummary =
      outcomeTier === 'BASELINE_READY'
        ? `All ${totalItems} move-in fixture(s) are mutually attested with a ${moveInScorePct}% baseline score and ${evidenceCoveragePct}% photo coverage. Pre-existing ratings here directly anchor every move-out comparison.`
        : `Baseline across ${totalItems} item(s) sits at ${moveInScorePct}% (${attestedCount} attested, ${pendingCount} pending, ${disputedCount} disputed, ${evidenceCoveragePct}% photo coverage). Resolve pending/disputed items so both parties lock a verified baseline.`;

    const recommendedAction =
      disputedCount > 0
        ? `Append superseding corrections for the ${disputedCount} disputed item(s) before requesting lock.`
        : pendingCount > 0
          ? `Have the counterparty attest the remaining ${pendingCount} pending item(s).`
          : 'Both parties can now approve the move-in phase lock.';

    return {
      mode,
      totalItems,
      assessedCount: totalItems,
      unassessedCount: 0,
      degradedCount: 0,
      unchangedCount: totalItems,
      improvedCount: 0,
      disputedCount,
      pendingCount,
      attestedCount,
      moveInScorePct,
      moveOutScorePct: null,
      netConditionDeltaPoints: 0,
      netConditionDeltaPct: 0,
      consensusScorePct,
      evidenceCoveragePct,
      overallScorePct,
      suggestedHoldbackPct: 0,
      estimatedHoldbackPaise: 0,
      estimatedRefundPaise: safeDeposit,
      outcomeTier,
      outcomeLabel,
      conclusionSummary,
      recommendedAction,
      itemImpacts,
    };
  }

  // MOVE_OUT_DIFF overall calculations
  // For unassessed items, anchor conservative effective score at 70% of their move-in score until assessed
  const effectiveConditionTotal = rows.reduce((acc, row) => {
    if (row.moveOut) return acc + row.moveOut.condition;
    return acc + row.moveIn.condition * 0.7;
  }, 0);
  const effectiveConditionPct = round1((effectiveConditionTotal / (totalItems * 5)) * 100);

  const overallScorePct = round1(
    Math.max(
      0,
      Math.min(
        100,
        effectiveConditionPct * 0.6 + consensusScorePct * 0.25 + evidenceCoveragePct * 0.15,
      ),
    ),
  );

  // Improvements only offset minor wear when there are no severe unattested drops
  const netHoldbackRatio = Math.max(
    0,
    Math.min(1, totalHoldbackWeight - Math.min(improvementOffsetWeight, totalHoldbackWeight * 0.35)),
  );
  const suggestedHoldbackPct = round1(netHoldbackRatio * 100);
  // Round to nearest ₹100 (10000 paise) only if large, or nearest ₹1 (100 paise) for exact cascading responsiveness
  const estimatedHoldbackPaise = Math.min(
    safeDeposit,
    Math.round((safeDeposit * netHoldbackRatio) / 100) * 100,
  );
  const estimatedRefundPaise = Math.max(0, safeDeposit - estimatedHoldbackPaise);

  let outcomeTier: OutcomeTier;
  let outcomeLabel: string;
  let recommendedAction: string;

  if (unassessedCount > 0) {
    outcomeTier = 'INCOMPLETE_ASSESSMENT';
    outcomeLabel = 'Move-Out Assessment Incomplete';
    recommendedAction = `Re-assess the remaining ${unassessedCount} move-in fixture(s) with after photos before locking move-out.`;
  } else if (disputedCount > 0) {
    outcomeTier = 'DISPUTED_REVIEW_REQUIRED';
    outcomeLabel = 'Disputed Items Require Mutual Resolution';
    recommendedAction = `Review the ${disputedCount} disputed fixture(s) and append a superseding move-out entry if both parties agree on an updated rating.`;
  } else if (degradedCount === 0 && (moveOutScorePct ?? 0) >= 60) {
    outcomeTier = 'FULL_REFUND_SUPPORTED';
    outcomeLabel = 'Full Security Deposit Return Supported';
    recommendedAction =
      'All fixtures match or exceed move-in condition with zero unresolved disputes. Proceed to lock and generate the signed report.';
  } else if (suggestedHoldbackPct <= 10) {
    outcomeTier = 'MINOR_WEAR_REVIEW';
    outcomeLabel = 'Minor Wear — Low Holdback Review';
    recommendedAction = `Discuss minor touch-ups (${degradedCount} fixture${degradedCount === 1 ? '' : 's'} dipped slightly) against normal tenancy wear before final settlement.`;
  } else {
    outcomeTier = 'DEDUCTION_JUSTIFIED';
    outcomeLabel = 'Measurable Degradation — Deduction Review';
    recommendedAction = `Use the itemized ${degradedCount}-fixture degradation evidence and SHA-256 photos to quote exact repair costs.`;
  }

  const deltaSign = netConditionDeltaPoints > 0 ? '+' : '';
  const conclusionSummary =
    unassessedCount > 0
      ? `${assessedCount} of ${totalItems} fixtures re-assessed (Move-In ${moveInScorePct}% vs Move-Out ${moveOutScorePct ?? 0}%, net ${deltaSign}${netConditionDeltaPoints} pts). Complete the remaining ${unassessedCount} fixture(s) for a full settlement conclusion.`
      : `Move-out condition stands at ${moveOutScorePct ?? 0}% vs ${moveInScorePct}% at move-in (net ${deltaSign}${netConditionDeltaPoints} pts across ${totalItems} items; ${degradedCount} degraded, ${unchangedCount} unchanged, ${improvedCount} improved, ${disputedCount} disputed). Based on condition deltas and ${consensusScorePct}% consensus, indicated refund is ${formatPaiseToInr(estimatedRefundPaise)} with ${formatPaiseToInr(estimatedHoldbackPaise)} (${suggestedHoldbackPct}%) under review.`;

  return {
    mode,
    totalItems,
    assessedCount,
    unassessedCount,
    degradedCount,
    unchangedCount,
    improvedCount,
    disputedCount,
    pendingCount,
    attestedCount,
    moveInScorePct,
    moveOutScorePct,
    netConditionDeltaPoints,
    netConditionDeltaPct,
    consensusScorePct,
    evidenceCoveragePct,
    overallScorePct,
    suggestedHoldbackPct,
    estimatedHoldbackPaise,
    estimatedRefundPaise,
    outcomeTier,
    outcomeLabel,
    conclusionSummary,
    recommendedAction,
    itemImpacts,
  };
}

export function formatPaiseToInr(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `₹${rupees.toLocaleString('en-IN')}`;
}

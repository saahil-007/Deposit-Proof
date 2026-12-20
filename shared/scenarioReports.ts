import {
  computeInspectionAnalytics,
  diffPhases,
  type ConditionScore,
  type InspectionAnalytics,
  type ItemDiffRow,
} from './diff.ts';
import { EVIDENCE_POOL, type EvidencePoolImage } from './evidencePool.ts';
import { EVIDENCE_POOL_FILE_META } from './evidencePoolMeta.ts';
import {
  GENESIS_PREV_HASH,
  computeHash,
  verifyChain,
  type ActorRole,
  type LedgerEntryRecord,
} from './hashchain.ts';
import { buildAllPhaseItemStates, type PhotoReference } from './itemState.ts';
import { sha256Hex } from './sha256.ts';
import type { FlatStatus } from './validators.ts';

export interface PublicLedgerTrailRow {
  seq: number;
  type: LedgerEntryRecord['type'];
  phase: LedgerEntryRecord['phase'];
  itemId: string | null;
  actorRole: ActorRole;
  prevHash: string;
  hash: string;
  createdAt: string;
  summary: string;
}

export interface ScenarioVerificationSnapshot {
  valid: boolean;
  checkedEntries: number;
  checkedPhotos: number;
  firstBrokenSeq: number | null;
  reason: string | null;
  headSeq: number;
  headHash: string;
  statusConsistent: boolean;
}

export interface ScenarioReportDataset {
  shareToken: string;
  shortLabel: string;
  scenarioBadge: string;
  scenarioDescription: string;
  flatId: string;
  flatTitle: string;
  locality: string;
  fullAddress: string;
  tenancyStartDate: string;
  tenancyPeriod: string;
  depositAmountPaise: number;
  status: FlatStatus;
  generatedAt: string;
  receiptSignature: string;
  receiptValid: boolean;
  verification: ScenarioVerificationSnapshot;
  summary: {
    total: number;
    degraded: number;
    unchanged: number;
    improved: number;
    notAssessed: number;
    disputedCount: number;
  };
  analytics: InspectionAnalytics;
  diff: ItemDiffRow[];
  photosByItemId: Record<string, { moveIn: PhotoReference[]; moveOut: PhotoReference[] }>;
  entries: LedgerEntryRecord[];
  ledgerTrail: PublicLedgerTrailRow[];
  pdfFilename: string;
}

const POOL_BY_ID = new Map<string, EvidencePoolImage>(
  EVIDENCE_POOL.map((img) => [img.id, img]),
);

function buildPoolPhotoRef(poolId: string): PhotoReference {
  const img = POOL_BY_ID.get(poolId);
  if (!img) {
    throw new Error(`Unknown pool image id in scenario: ${poolId}`);
  }
  const digest = EVIDENCE_POOL_FILE_META[img.imageUrl];
  if (!digest) {
    throw new Error(`Missing digest metadata for ${img.imageUrl}`);
  }
  return {
    uploadId: `pool_${img.id}`,
    sha256: digest.sha256,
    mime: 'image/jpeg',
    bytes: digest.bytes,
    imageUrl: img.imageUrl,
  };
}

function stripImageUrl(photo: PhotoReference): PhotoReference {
  return {
    uploadId: photo.uploadId,
    sha256: photo.sha256,
    mime: photo.mime,
    bytes: photo.bytes,
  };
}

/**
 * Deterministic demo signature helper (isomorphic pure SHA-256 commitment for static public demos;
 * real MongoDB reports use server-side HMAC-SHA256 with RECEIPT_SECRET).
 */
function buildScenarioReceiptSignature(params: {
  flatId: string;
  headSeq: number;
  headHash: string;
  generatedAt: string;
}): string {
  const payload = JSON.stringify({
    flatId: params.flatId,
    headSeq: params.headSeq,
    headHash: params.headHash,
    generatedAt: params.generatedAt,
  });
  return sha256Hex(`moveinsaathi-scenario-receipt-v1:${payload}`);
}

interface ScenarioItemSpec {
  itemId: string;
  room: string;
  label: string;
  moveInPoolId: string;
  moveInCondition: ConditionScore;
  moveInNotes: string;
  moveInActor?: 'tenant' | 'landlord';
  moveOutPoolId: string;
  moveOutCondition: ConditionScore;
  moveOutNotes: string;
  moveOutActor?: 'tenant' | 'landlord';
  moveOutDecision?: 'ATTESTED' | 'DISPUTED';
  moveOutDisputeComment?: string;
  /** Optional superseding correction flow during move-out */
  moveOutCorrection?: {
    initialPoolId: string;
    initialCondition: ConditionScore;
    initialNotes: string;
    disputeComment: string;
    finalDecision: 'ATTESTED' | 'DISPUTED';
  };
}

interface ScenarioBlueprint {
  shareToken: string;
  shortLabel: string;
  scenarioBadge: string;
  scenarioDescription: string;
  pdfFilename: string;
  flatId: string;
  flatTitle: string;
  locality: string;
  fullAddress: string;
  tenancyStartDate: string;
  tenancyPeriod: string;
  handoverDateIso: string;
  generatedAt: string;
  depositAmountPaise: number;
  creatorRole: 'tenant' | 'landlord';
  items: ScenarioItemSpec[];
  tamperSeq9Condition?: ConditionScore;
  tamperSeq9Notes?: string;
}

function addMinutes(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * 60_000).toISOString();
}

function summarizeLedgerEntry(entry: LedgerEntryRecord): string {
  const p = entry.payload;
  switch (entry.type) {
    case 'FLAT_CREATED':
      return `Created ledger for ${String(p.title ?? 'flat')} (deposit ₹${Math.round(Number(p.depositAmountPaise ?? 0) / 100).toLocaleString('en-IN')})`;
    case 'PARTY_JOINED':
      return `Counterparty (${String(p.role ?? entry.actorRole)}) accepted invite`;
    case 'ITEM_RECORDED':
      return `${entry.phase === 'MOVE_IN' ? 'Move-in' : 'Move-out'} ${p.supersedesSeq ? `correction (supersedes #${String(p.supersedesSeq)})` : 'record'}: ${String(p.room)} · ${String(p.label)} (${String(p.condition)}/5)`;
    case 'ATTESTATION':
      return `${String(p.decision)} entry #${String(p.targetSeq)}${p.comment ? ` — "${String(p.comment)}"` : ''}`;
    case 'PHASE_LOCK_APPROVED':
      return `Approved ${String(p.phase)} phase lock`;
    case 'PHASE_LOCKED':
      return `Locked ${String(p.phase)} (${String(p.itemCount)} items verified)`;
  }
}

function buildScenario(spec: ScenarioBlueprint): ScenarioReportDataset {
  const entries: LedgerEntryRecord[] = [];
  const tenantId = `usr_${spec.flatId}_tenant`;
  const landlordId = `usr_${spec.flatId}_landlord`;
  const actorIdFor = (role: 'tenant' | 'landlord') =>
    role === 'tenant' ? tenantId : landlordId;
  const counterpartyFor = (role: 'tenant' | 'landlord'): 'tenant' | 'landlord' =>
    role === 'tenant' ? 'landlord' : 'tenant';

  const moveInStartIso = `${spec.tenancyStartDate}T09:00:00.000Z`;
  let offsetMins = 0;
  const nextMoveInIso = () => {
    offsetMins += 4;
    return addMinutes(moveInStartIso, offsetMins);
  };

  let moveOutOffsetMins = 0;
  const nextMoveOutIso = () => {
    moveOutOffsetMins += 5;
    return addMinutes(spec.handoverDateIso, moveOutOffsetMins);
  };

  const append = (
    draft: Omit<LedgerEntryRecord, 'seq' | 'prevHash' | 'hash'>,
  ): LedgerEntryRecord => {
    const seq = entries.length + 1;
    const prevHash = seq === 1 ? GENESIS_PREV_HASH : entries[entries.length - 1].hash;
    const hashable = { ...draft, seq, prevHash };
    const rec: LedgerEntryRecord = { ...hashable, hash: computeHash(hashable) };
    entries.push(rec);
    return rec;
  };

  append({
    flatId: spec.flatId,
    type: 'FLAT_CREATED',
    phase: null,
    itemId: null,
    actorId: actorIdFor(spec.creatorRole),
    actorRole: spec.creatorRole,
    payload: {
      title: spec.flatTitle,
      address: spec.fullAddress,
      tenancyStartDate: spec.tenancyStartDate,
      depositAmountPaise: spec.depositAmountPaise,
      creatorRole: spec.creatorRole,
    },
    createdAt: nextMoveInIso(),
  });

  const joinerRole = counterpartyFor(spec.creatorRole);
  append({
    flatId: spec.flatId,
    type: 'PARTY_JOINED',
    phase: null,
    itemId: null,
    actorId: actorIdFor(joinerRole),
    actorRole: joinerRole,
    payload: { role: joinerRole },
    createdAt: nextMoveInIso(),
  });

  const photoUrlMap = new Map<string, string>();
  const uniquePhotoIds = new Set<string>();

  // Move-In records + attestations
  for (const item of spec.items) {
    const recorder = item.moveInActor ?? 'tenant';
    const reviewer = counterpartyFor(recorder);
    const photoRef = buildPoolPhotoRef(item.moveInPoolId);
    if (photoRef.imageUrl) {
      photoUrlMap.set(photoRef.uploadId, photoRef.imageUrl);
    }
    uniquePhotoIds.add(photoRef.uploadId);

    const rec = append({
      flatId: spec.flatId,
      type: 'ITEM_RECORDED',
      phase: 'MOVE_IN',
      itemId: item.itemId,
      actorId: actorIdFor(recorder),
      actorRole: recorder,
      payload: {
        room: item.room,
        label: item.label,
        condition: item.moveInCondition,
        notes: item.moveInNotes,
        photos: [stripImageUrl(photoRef)],
      },
      createdAt: nextMoveInIso(),
    });

    append({
      flatId: spec.flatId,
      type: 'ATTESTATION',
      phase: 'MOVE_IN',
      itemId: item.itemId,
      actorId: actorIdFor(reviewer),
      actorRole: reviewer,
      payload: {
        targetSeq: rec.seq,
        decision: 'ATTESTED',
      },
      createdAt: nextMoveInIso(),
    });
  }

  // Move-In Dual Lock
  append({
    flatId: spec.flatId,
    type: 'PHASE_LOCK_APPROVED',
    phase: 'MOVE_IN',
    itemId: null,
    actorId: tenantId,
    actorRole: 'tenant',
    payload: { phase: 'MOVE_IN' },
    createdAt: nextMoveInIso(),
  });
  append({
    flatId: spec.flatId,
    type: 'PHASE_LOCK_APPROVED',
    phase: 'MOVE_IN',
    itemId: null,
    actorId: landlordId,
    actorRole: 'landlord',
    payload: { phase: 'MOVE_IN' },
    createdAt: nextMoveInIso(),
  });
  append({
    flatId: spec.flatId,
    type: 'PHASE_LOCKED',
    phase: 'MOVE_IN',
    itemId: null,
    actorId: null,
    actorRole: 'system',
    payload: {
      phase: 'MOVE_IN',
      itemCount: spec.items.length,
      approvedBy: [tenantId, landlordId],
    },
    createdAt: nextMoveInIso(),
  });

  // Move-Out records + optional superseding corrections + attestations
  for (const item of spec.items) {
    const recorder = item.moveOutActor ?? 'landlord';
    const reviewer = counterpartyFor(recorder);

    if (item.moveOutCorrection) {
      const initPhoto = buildPoolPhotoRef(item.moveOutCorrection.initialPoolId);
      if (initPhoto.imageUrl) {
        photoUrlMap.set(initPhoto.uploadId, initPhoto.imageUrl);
      }
      uniquePhotoIds.add(initPhoto.uploadId);

      const firstEntry = append({
        flatId: spec.flatId,
        type: 'ITEM_RECORDED',
        phase: 'MOVE_OUT',
        itemId: item.itemId,
        actorId: actorIdFor(recorder),
        actorRole: recorder,
        payload: {
          room: item.room,
          label: item.label,
          condition: item.moveOutCorrection.initialCondition,
          notes: item.moveOutCorrection.initialNotes,
          photos: [stripImageUrl(initPhoto)],
        },
        createdAt: nextMoveOutIso(),
      });

      append({
        flatId: spec.flatId,
        type: 'ATTESTATION',
        phase: 'MOVE_OUT',
        itemId: item.itemId,
        actorId: actorIdFor(reviewer),
        actorRole: reviewer,
        payload: {
          targetSeq: firstEntry.seq,
          decision: 'DISPUTED',
          comment: item.moveOutCorrection.disputeComment,
        },
        createdAt: nextMoveOutIso(),
      });

      const finalPhoto = buildPoolPhotoRef(item.moveOutPoolId);
      if (finalPhoto.imageUrl) {
        photoUrlMap.set(finalPhoto.uploadId, finalPhoto.imageUrl);
      }
      uniquePhotoIds.add(finalPhoto.uploadId);

      const correctedEntry = append({
        flatId: spec.flatId,
        type: 'ITEM_RECORDED',
        phase: 'MOVE_OUT',
        itemId: item.itemId,
        actorId: actorIdFor(recorder),
        actorRole: recorder,
        payload: {
          room: item.room,
          label: item.label,
          condition: item.moveOutCondition,
          notes: item.moveOutNotes,
          photos: [stripImageUrl(finalPhoto)],
          supersedesSeq: firstEntry.seq,
        },
        createdAt: nextMoveOutIso(),
      });

      append({
        flatId: spec.flatId,
        type: 'ATTESTATION',
        phase: 'MOVE_OUT',
        itemId: item.itemId,
        actorId: actorIdFor(reviewer),
        actorRole: reviewer,
        payload: {
          targetSeq: correctedEntry.seq,
          decision: item.moveOutCorrection.finalDecision,
        },
        createdAt: nextMoveOutIso(),
      });
      continue;
    }

    const moveOutPhoto = buildPoolPhotoRef(item.moveOutPoolId);
    if (moveOutPhoto.imageUrl) {
      photoUrlMap.set(moveOutPhoto.uploadId, moveOutPhoto.imageUrl);
    }
    uniquePhotoIds.add(moveOutPhoto.uploadId);

    const rec = append({
      flatId: spec.flatId,
      type: 'ITEM_RECORDED',
      phase: 'MOVE_OUT',
      itemId: item.itemId,
      actorId: actorIdFor(recorder),
      actorRole: recorder,
      payload: {
        room: item.room,
        label: item.label,
        condition: item.moveOutCondition,
        notes: item.moveOutNotes,
        photos: [stripImageUrl(moveOutPhoto)],
      },
      createdAt: nextMoveOutIso(),
    });

    const decision = item.moveOutDecision ?? 'ATTESTED';
    append({
      flatId: spec.flatId,
      type: 'ATTESTATION',
      phase: 'MOVE_OUT',
      itemId: item.itemId,
      actorId: actorIdFor(reviewer),
      actorRole: reviewer,
      payload: {
        targetSeq: rec.seq,
        decision,
        ...(decision === 'DISPUTED' && item.moveOutDisputeComment
          ? { comment: item.moveOutDisputeComment }
          : {}),
      },
      createdAt: nextMoveOutIso(),
    });
  }

  // Move-Out Dual Lock
  append({
    flatId: spec.flatId,
    type: 'PHASE_LOCK_APPROVED',
    phase: 'MOVE_OUT',
    itemId: null,
    actorId: tenantId,
    actorRole: 'tenant',
    payload: { phase: 'MOVE_OUT' },
    createdAt: nextMoveOutIso(),
  });
  append({
    flatId: spec.flatId,
    type: 'PHASE_LOCK_APPROVED',
    phase: 'MOVE_OUT',
    itemId: null,
    actorId: landlordId,
    actorRole: 'landlord',
    payload: { phase: 'MOVE_OUT' },
    createdAt: nextMoveOutIso(),
  });
  append({
    flatId: spec.flatId,
    type: 'PHASE_LOCKED',
    phase: 'MOVE_OUT',
    itemId: null,
    actorId: null,
    actorRole: 'system',
    payload: {
      phase: 'MOVE_OUT',
      itemCount: spec.items.length,
      approvedBy: [tenantId, landlordId],
    },
    createdAt: nextMoveOutIso(),
  });

  const sealedHead = entries[entries.length - 1];
  const sealedSignature = buildScenarioReceiptSignature({
    flatId: spec.flatId,
    headSeq: sealedHead.seq,
    headHash: sealedHead.hash,
    generatedAt: spec.generatedAt,
  });

  // Optionally simulate direct post-lock database tampering at seq #9 (or first MOVE_IN item)
  let workingEntries = entries;
  if (spec.tamperSeq9Condition !== undefined) {
    workingEntries = entries.map((entry) =>
      entry.seq === 3
        ? {
            ...entry,
            payload: {
              ...entry.payload,
              condition: spec.tamperSeq9Condition,
              notes:
                spec.tamperSeq9Notes ??
                'Mutated directly in MongoDB after move-out lock without updating hash chain.',
            },
          }
        : entry,
    );
  }

  const chainCheck = verifyChain(workingEntries, {
    seq: sealedHead.seq,
    hash: sealedHead.hash,
  });

  const phases = buildAllPhaseItemStates(workingEntries);
  const diffRows = diffPhases(phases.MOVE_IN.items, phases.MOVE_OUT.items);
  const analytics = computeInspectionAnalytics(diffRows, spec.depositAmountPaise, {
    mode: 'MOVE_OUT_DIFF',
  });

  const photosByItemId: Record<string, { moveIn: PhotoReference[]; moveOut: PhotoReference[] }> = {};
  const moveOutMap = new Map(phases.MOVE_OUT.items.map((it) => [it.itemId, it]));
  for (const mIn of phases.MOVE_IN.items) {
    const mOut = moveOutMap.get(mIn.itemId);
    photosByItemId[mIn.itemId] = {
      moveIn: mIn.photos.map((p) => ({ ...p, imageUrl: photoUrlMap.get(p.uploadId) })),
      moveOut: (mOut?.photos ?? []).map((p) => ({ ...p, imageUrl: photoUrlMap.get(p.uploadId) })),
    };
  }

  let degraded = 0;
  let unchanged = 0;
  let improved = 0;
  let notAssessed = 0;
  let disputedCount = 0;
  for (const r of diffRows) {
    if (r.status === 'DEGRADED') degraded += 1;
    else if (r.status === 'UNCHANGED') unchanged += 1;
    else if (r.status === 'IMPROVED') improved += 1;
    else notAssessed += 1;
    if (r.hasDispute) disputedCount += 1;
  }

  const ledgerTrail: PublicLedgerTrailRow[] = workingEntries.map((entry) => ({
    seq: entry.seq,
    type: entry.type,
    phase: entry.phase,
    itemId: entry.itemId,
    actorRole: entry.actorRole,
    prevHash: entry.prevHash,
    hash: entry.hash,
    createdAt: entry.createdAt,
    summary: summarizeLedgerEntry(entry),
  }));

  return {
    shareToken: spec.shareToken,
    shortLabel: spec.shortLabel,
    scenarioBadge: spec.scenarioBadge,
    scenarioDescription: spec.scenarioDescription,
    pdfFilename: spec.pdfFilename,
    flatId: spec.flatId,
    flatTitle: spec.flatTitle,
    locality: spec.locality,
    fullAddress: spec.fullAddress,
    tenancyStartDate: spec.tenancyStartDate,
    tenancyPeriod: spec.tenancyPeriod,
    depositAmountPaise: spec.depositAmountPaise,
    status: 'CLOSED',
    generatedAt: spec.generatedAt,
    receiptSignature: sealedSignature,
    receiptValid: chainCheck.valid,
    verification: {
      valid: chainCheck.valid,
      checkedEntries: chainCheck.checkedEntries,
      checkedPhotos: uniquePhotoIds.size,
      firstBrokenSeq: chainCheck.firstBrokenSeq,
      reason: chainCheck.reason,
      headSeq: chainCheck.headSeq,
      headHash: chainCheck.headHash,
      statusConsistent: chainCheck.valid,
    },
    summary: {
      total: diffRows.length,
      degraded,
      unchanged,
      improved,
      notAssessed,
      disputedCount,
    },
    analytics,
    diff: diffRows,
    photosByItemId,
    entries: workingEntries,
    ledgerTrail,
  };
}

export const SCENARIO_REPORTS: ScenarioReportDataset[] = [
  // 1. Flagship Built-in Sample Report (demo-12b): Mixed handover with 1 disputed item + 2 improvements
  buildScenario({
    shareToken: 'demo-12b',
    shortLabel: 'Sample · Mixed & Disputed',
    scenarioBadge: 'Flagship Demo (demo-12b)',
    scenarioDescription:
      'Complete 6-fixture tenancy handover showing pre-existing baseline protection, two kitchen/entry improvements, one minor balcony wear item, and one disputed wall-paint claim.',
    pdfFilename: '01-sample-demo-12b-mixed-disputed.pdf',
    flatId: 'flat_12b_seaview',
    flatTitle: 'Flat 12B, Sea View Residency',
    locality: 'Andheri West, Mumbai',
    fullAddress: 'Flat 12B, 14th Road, Sea View Residency, Andheri West, Mumbai 400053',
    tenancyStartDate: '2025-07-01',
    tenancyPeriod: '01 Jul 2025 – 31 May 2026',
    handoverDateIso: '2026-05-31T10:00:00.000Z',
    generatedAt: '2026-06-01T11:15:00.000Z',
    depositAmountPaise: 15000000, // ₹1,50,000
    creatorRole: 'tenant',
    items: [
      {
        itemId: 'item_wall_paint',
        room: 'Living Room',
        label: 'Wall paint & switchboards',
        moveInPoolId: 'wall-in-03',
        moveInCondition: 4,
        moveInNotes: 'Clean window reveal and living room emulsion; faint mark near balcony frame.',
        moveInActor: 'tenant',
        moveOutPoolId: 'wall-out-06',
        moveOutCondition: 2,
        moveOutNotes: 'Dark furniture rub across mid-wall requiring primer and fresh coat.',
        moveOutActor: 'landlord',
        moveOutDecision: 'DISPUTED',
        moveOutDisputeComment:
          'Normal 11-month sofa contact wear; corner hairline existed on move-in frame.',
      },
      {
        itemId: 'item_granite_counter',
        room: 'Kitchen',
        label: 'Granite countertop & sink',
        moveInPoolId: 'kitchen-in-03',
        moveInCondition: 4,
        moveInNotes: 'Faucet swivel smooth; sink edge silicone sealed cleanly.',
        moveInActor: 'tenant',
        moveOutPoolId: 'kitchen-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'Granite deep-cleaned, faucet descaled, and sink silicone freshly resealed.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_bathroom_geyser',
        room: 'Bathroom',
        label: '15L geyser & sanitary tiles',
        moveInPoolId: 'bath-in-03',
        moveInCondition: 4,
        moveInNotes: 'Braided hoses leak-free and thermostat heats water within 6 minutes.',
        moveInActor: 'tenant',
        moveOutPoolId: 'bath-out-03',
        moveOutCondition: 4,
        moveOutNotes: 'Basin glaze intact and chrome tap operating smoothly.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_wardrobe_floor',
        room: 'Bedroom',
        label: 'Laminate wardrobe & flooring',
        moveInPoolId: 'wardrobe-in-03',
        moveInCondition: 4,
        moveInNotes: 'Matte black handles tight; veneer grain free of scratches.',
        moveInActor: 'tenant',
        moveOutPoolId: 'wardrobe-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'All cupboard doors aligned cleanly with zero hinge sag.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_balcony_grille',
        room: 'Balcony',
        label: 'Sliding doors & safety grille',
        moveInPoolId: 'balcony-in-03',
        moveInCondition: 4,
        moveInNotes: 'Handle locks securely and glass pane free of cracks.',
        moveInActor: 'tenant',
        moveOutPoolId: 'balcony-out-04',
        moveOutCondition: 3,
        moveOutNotes: 'Normal outdoor monsoon dust on aluminum frame; roller slides smoothly.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_fan_door',
        room: 'Entry & Doors',
        label: 'Ceiling fan & main door lock',
        moveInPoolId: 'fandoor-in-04',
        moveInCondition: 4,
        moveInNotes: 'Blades dust-free and regulator responds smoothly across speeds 1–5.',
        moveInActor: 'tenant',
        moveOutPoolId: 'fandoor-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'Fan blades cleaned and recessed ceiling downlights operating normally.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
    ],
  }),

  // 2. Scenario A: Full Security Deposit Return Supported (100% Refund, ₹0 Holdback)
  buildScenario({
    shareToken: 'scenario-full-refund',
    shortLabel: 'Scenario A · Full Refund',
    scenarioBadge: '100% Refund Supported',
    scenarioDescription:
      'Spotless 12-month tenancy handover where all 6 fixtures match or exceed move-in condition with 100% mutual attestation and zero holdback.',
    pdfFilename: '02-scenario-full-refund.pdf',
    flatId: 'flat_402_emerald',
    flatTitle: 'Flat 402, Emerald Courtyard',
    locality: 'Koramangala 4th Block, Bengaluru',
    fullAddress: 'Flat 402, 80 Feet Road, Emerald Courtyard, Koramangala 4th Block, Bengaluru 560034',
    tenancyStartDate: '2025-08-01',
    tenancyPeriod: '01 Aug 2025 – 31 Jul 2026',
    handoverDateIso: '2026-07-31T09:30:00.000Z',
    generatedAt: '2026-07-31T14:20:00.000Z',
    depositAmountPaise: 12000000, // ₹1,20,000
    creatorRole: 'landlord',
    items: [
      {
        itemId: 'item_wall_paint',
        room: 'Living Room',
        label: 'Wall paint & switchboards',
        moveInPoolId: 'wall-in-04',
        moveInCondition: 4,
        moveInNotes: 'Door frame caulking and wall corner paint intact without flaking.',
        moveInActor: 'landlord',
        moveOutPoolId: 'wall-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'Tenant repainted living wall prior to handover; spotless finish.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_granite_counter',
        room: 'Kitchen',
        label: 'Granite countertop & sink',
        moveInPoolId: 'kitchen-in-04',
        moveInCondition: 4,
        moveInNotes: 'Wall tiles grease-free and granite cooking zone free of chips.',
        moveInActor: 'landlord',
        moveOutPoolId: 'kitchen-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'Granite deep-cleaned, faucet descaled, and sink silicone freshly sealed.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_bathroom_geyser',
        room: 'Bathroom',
        label: '15L geyser & sanitary tiles',
        moveInPoolId: 'bath-in-04',
        moveInCondition: 4,
        moveInNotes: 'Mirror silvering intact and porcelain basin free of hairline cracks.',
        moveInActor: 'landlord',
        moveOutPoolId: 'bath-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'All sanitary fittings descaled, geyser working properly, zero dampness.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_wardrobe_floor',
        room: 'Bedroom',
        label: 'Laminate wardrobe & flooring',
        moveInPoolId: 'wardrobe-in-01',
        moveInCondition: 5,
        moveInNotes: 'All laminate shutters aligned flush; glossy vitrified floor unblemished.',
        moveInActor: 'landlord',
        moveOutPoolId: 'wardrobe-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'Wardrobe cleaned inside and out; laminate finish spotless.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_balcony_grille',
        room: 'Balcony',
        label: 'Sliding doors & safety grille',
        moveInPoolId: 'balcony-in-01',
        moveInCondition: 5,
        moveInNotes: 'Powder-coated sliding door glides smoothly; floor tiles spotless.',
        moveInActor: 'landlord',
        moveOutPoolId: 'balcony-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'Tracks vacuumed, glass cleaned, and grille bars completely intact.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_fan_door',
        room: 'Entry & Doors',
        label: 'Ceiling fan & main door lock',
        moveInPoolId: 'fandoor-in-03',
        moveInCondition: 4,
        moveInNotes: 'Deadbolt and brass lever work cleanly with 3 handover keys.',
        moveInActor: 'landlord',
        moveOutPoolId: 'fandoor-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'Door polish clean, intercom functioning, brass latch intact.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
    ],
  }),

  // 3. Scenario B: Minor Wear & Tear Review (<= 10% Low Holdback, 100% Attested)
  buildScenario({
    shareToken: 'scenario-minor-wear',
    shortLabel: 'Scenario B · Minor Wear',
    scenarioBadge: 'Minor Wear Review',
    scenarioDescription:
      'Agreed fair-wear handover with 4 unchanged fixtures and 2 slight 1-level dips (patched picture hooks & mild soap haze), resulting in a transparent low holdback.',
    pdfFilename: '03-scenario-minor-wear.pdf',
    flatId: 'flat_7c_gulmohar',
    flatTitle: 'Flat 7C, Gulmohar Enclave',
    locality: 'Baner, Pune',
    fullAddress: 'Flat 7C, Balewadi High Street Link, Gulmohar Enclave, Baner, Pune 411045',
    tenancyStartDate: '2025-06-15',
    tenancyPeriod: '15 Jun 2025 – 14 May 2026',
    handoverDateIso: '2026-05-14T11:00:00.000Z',
    generatedAt: '2026-05-14T16:45:00.000Z',
    depositAmountPaise: 8000000, // ₹80,000
    creatorRole: 'tenant',
    items: [
      {
        itemId: 'item_wall_paint',
        room: 'Living Room',
        label: 'Wall paint & switchboards',
        moveInPoolId: 'wall-in-01',
        moveInCondition: 5,
        moveInNotes: 'Even matte emulsion finish with zero scuffs or nail holes.',
        moveInActor: 'tenant',
        moveOutPoolId: 'wall-out-04',
        moveOutCondition: 3,
        moveOutNotes: 'Two small picture-hook marks patched lightly; switchplate intact.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_granite_counter',
        room: 'Kitchen',
        label: 'Granite countertop & sink',
        moveInPoolId: 'kitchen-in-05',
        moveInCondition: 4,
        moveInNotes: 'Granite corner joinery tight and free of stains.',
        moveInActor: 'tenant',
        moveOutPoolId: 'kitchen-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'Countertop clean and intact; normal light wipe wear on sink rim.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_bathroom_geyser',
        room: 'Bathroom',
        label: '15L geyser & sanitary tiles',
        moveInPoolId: 'bath-in-05',
        moveInCondition: 4,
        moveInNotes: 'Shower door seal tight and wall niche tiles dry.',
        moveInActor: 'tenant',
        moveOutPoolId: 'bath-out-04',
        moveOutCondition: 3,
        moveOutNotes: 'Minor sticker wear on geyser shell and light hard-water haze on tiles.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_wardrobe_floor',
        room: 'Bedroom',
        label: 'Laminate wardrobe & flooring',
        moveInPoolId: 'wardrobe-in-04',
        moveInCondition: 4,
        moveInNotes: 'Zero chipped tile corners and clean baseboard alignment.',
        moveInActor: 'tenant',
        moveOutPoolId: 'wardrobe-out-03',
        moveOutCondition: 4,
        moveOutNotes: 'Floor tiles intact with no furniture drag gouges.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_balcony_grille',
        room: 'Balcony',
        label: 'Sliding doors & safety grille',
        moveInPoolId: 'balcony-in-04',
        moveInCondition: 4,
        moveInNotes: 'Vertical grille members rigid and coat intact.',
        moveInActor: 'tenant',
        moveOutPoolId: 'balcony-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'Glass panels clear and terracotta tiles well kept.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_fan_door',
        room: 'Entry & Doors',
        label: 'Ceiling fan & main door lock',
        moveInPoolId: 'fandoor-in-05',
        moveInCondition: 4,
        moveInNotes: 'Mortise latch tight and timber door frame undamaged.',
        moveInActor: 'tenant',
        moveOutPoolId: 'fandoor-out-03',
        moveOutCondition: 4,
        moveOutNotes: 'Handle tension firm and jamb paint clean.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
    ],
  }),

  // 4. Scenario C: Measurable Damage & Superseding Correction (DEDUCTION_JUSTIFIED, 100% Attested)
  buildScenario({
    shareToken: 'scenario-deduction',
    shortLabel: 'Scenario C · Deduction & Revision',
    scenarioBadge: 'Deduction Justified',
    scenarioDescription:
      'High-deposit handover with severe bathroom seepage & corroded balcony welds, plus an append-only superseding move-out correction mutually attested by both parties.',
    pdfFilename: '04-scenario-deduction.pdf',
    flatId: 'flat_18a_skyline',
    flatTitle: 'Flat 18A, Skyline Crest',
    locality: 'DLF Phase 4, Gurugram',
    fullAddress: 'Flat 18A, Hamilton Court Road, Skyline Crest, DLF Phase 4, Gurugram 122009',
    tenancyStartDate: '2025-05-01',
    tenancyPeriod: '01 May 2025 – 30 Apr 2026',
    handoverDateIso: '2026-04-30T10:15:00.000Z',
    generatedAt: '2026-05-01T09:40:00.000Z',
    depositAmountPaise: 20000000, // ₹2,00,000
    creatorRole: 'landlord',
    items: [
      {
        itemId: 'item_wall_paint',
        room: 'Living Room',
        label: 'Wall paint & switchboards',
        moveInPoolId: 'wall-in-02',
        moveInCondition: 5,
        moveInNotes: 'Smooth putty and uniform off-white paint along the main living wall.',
        moveInActor: 'landlord',
        moveOutPoolId: 'wall-out-05',
        moveOutCondition: 2,
        moveOutNotes: 'Revised after joint walkthrough: two unplugged anchor holes beside switchboard and dark smear.',
        moveOutActor: 'tenant',
        moveOutCorrection: {
          initialPoolId: 'wall-out-04',
          initialCondition: 3,
          initialNotes: 'Two small picture-hook marks patched lightly.',
          disputeComment: 'Anchor holes beside modular switchboard remain unplugged.',
          finalDecision: 'ATTESTED',
        },
      },
      {
        itemId: 'item_granite_counter',
        room: 'Kitchen',
        label: 'Granite countertop & sink',
        moveInPoolId: 'kitchen-in-02',
        moveInCondition: 5,
        moveInNotes: 'Countertop, chimney hood, and sink mixer tested with zero leakage.',
        moveInActor: 'landlord',
        moveOutPoolId: 'kitchen-out-05',
        moveOutCondition: 2,
        moveOutNotes: 'Heavy white calcium scaling around faucet collar and peeling backsplash silicone.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_bathroom_geyser',
        room: 'Bathroom',
        label: '15L geyser & sanitary tiles',
        moveInPoolId: 'bath-in-01',
        moveInCondition: 5,
        moveInNotes: '15L storage geyser mounted securely; wall tiles and chrome mixer spotless.',
        moveInActor: 'landlord',
        moveOutPoolId: 'bath-out-07',
        moveOutCondition: 1,
        moveOutNotes: 'Persistent dampness behind hot/cold pipe clamps and corroded angle valve.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_wardrobe_floor',
        room: 'Bedroom',
        label: 'Laminate wardrobe & flooring',
        moveInPoolId: 'wardrobe-in-05',
        moveInCondition: 4,
        moveInNotes: 'Three lower drawers slide evenly with intact edge banding.',
        moveInActor: 'landlord',
        moveOutPoolId: 'wardrobe-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'All cupboard doors aligned cleanly with no hinge sag.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_balcony_grille',
        room: 'Balcony',
        label: 'Sliding doors & safety grille',
        moveInPoolId: 'balcony-in-02',
        moveInCondition: 5,
        moveInNotes: 'Safety grille bars freshly painted charcoal with zero rust.',
        moveInActor: 'landlord',
        moveOutPoolId: 'balcony-out-07',
        moveOutCondition: 1,
        moveOutNotes: 'Advanced surface rust and peeling paint at anchor bolt weld joint.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_fan_door',
        room: 'Entry & Doors',
        label: 'Ceiling fan & main door lock',
        moveInPoolId: 'fandoor-in-02',
        moveInCondition: 5,
        moveInNotes: 'Main teak door, brass safety latch, peephole, and fan all verified.',
        moveInActor: 'landlord',
        moveOutPoolId: 'fandoor-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'Door polish clean, intercom functioning, minor brass tarnish.',
        moveOutActor: 'tenant',
        moveOutDecision: 'ATTESTED',
      },
    ],
  }),

  // 5. Scenario D: Post-Lock Database Tampering Detected (Tamper Alert at seq #3)
  buildScenario({
    shareToken: 'scenario-tampered',
    shortLabel: 'Scenario D · Tamper Alert',
    scenarioBadge: 'Tamper Detected (#3)',
    scenarioDescription:
      'Demonstrates cryptographic tamper detection: entry #3 (move-in Wall Paint) was altered retroactively in the database from 2/5 to 5/5, causing verifyChain to fail at #3.',
    pdfFilename: '05-scenario-tampered-alert.pdf',
    flatId: 'flat_504_marina',
    flatTitle: 'Flat 504, Marina Heights',
    locality: 'Bandra West, Mumbai',
    fullAddress: 'Flat 504, Carter Road, Marina Heights, Bandra West, Mumbai 400050',
    tenancyStartDate: '2025-04-10',
    tenancyPeriod: '10 Apr 2025 – 09 Mar 2026',
    handoverDateIso: '2026-03-09T12:00:00.000Z',
    generatedAt: '2026-03-10T10:05:00.000Z',
    depositAmountPaise: 18000000, // ₹1,80,000
    creatorRole: 'tenant',
    tamperSeq9Condition: 5,
    tamperSeq9Notes:
      'Spotless freshly painted matte wall (tampered post-lock in database without valid hash).',
    items: [
      {
        itemId: 'item_wall_paint',
        room: 'Living Room',
        label: 'Wall paint & switchboards',
        moveInPoolId: 'wall-in-05',
        moveInCondition: 2,
        moveInNotes: 'Pre-existing dark sofa marks documented at move-in to protect tenant.',
        moveInActor: 'tenant',
        moveOutPoolId: 'wall-out-06',
        moveOutCondition: 2,
        moveOutNotes: 'Same pre-existing sofa scuff present at handover.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_granite_counter',
        room: 'Kitchen',
        label: 'Granite countertop & sink',
        moveInPoolId: 'kitchen-in-01',
        moveInCondition: 5,
        moveInNotes: 'Black granite slab polished and clear of mineral residue.',
        moveInActor: 'tenant',
        moveOutPoolId: 'kitchen-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'Countertop clean and intact; normal wipe wear on sink rim.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_bathroom_geyser',
        room: 'Bathroom',
        label: '15L geyser & sanitary tiles',
        moveInPoolId: 'bath-in-02',
        moveInCondition: 5,
        moveInNotes: 'Dry glass partition, clean tile grout, and working wall mixer.',
        moveInActor: 'tenant',
        moveOutPoolId: 'bath-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'Glass partition hinges aligned and shower floor drain clear.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_wardrobe_floor',
        room: 'Bedroom',
        label: 'Laminate wardrobe & flooring',
        moveInPoolId: 'wardrobe-in-02',
        moveInCondition: 5,
        moveInNotes: 'Soft-close hinges smooth and floor grout clean across bedroom.',
        moveInActor: 'tenant',
        moveOutPoolId: 'wardrobe-out-02',
        moveOutCondition: 4,
        moveOutNotes: 'All cupboard doors aligned cleanly.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_balcony_grille',
        room: 'Balcony',
        label: 'Sliding doors & safety grille',
        moveInPoolId: 'balcony-in-05',
        moveInCondition: 4,
        moveInNotes: 'Terracotta tiles swept clean with unobstructed drainage.',
        moveInActor: 'tenant',
        moveOutPoolId: 'balcony-out-03',
        moveOutCondition: 4,
        moveOutNotes: 'Door slides evenly and multipoint lock engages cleanly.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
      {
        itemId: 'item_fan_door',
        room: 'Entry & Doors',
        label: 'Ceiling fan & main door lock',
        moveInPoolId: 'fandoor-in-01',
        moveInCondition: 5,
        moveInNotes: '4-blade ceiling fan silent on speeds 1–5; all LED downlights working.',
        moveInActor: 'tenant',
        moveOutPoolId: 'fandoor-out-01',
        moveOutCondition: 5,
        moveOutNotes: 'Fan blades cleaned and ceiling downlights operating normally.',
        moveOutActor: 'landlord',
        moveOutDecision: 'ATTESTED',
      },
    ],
  }),
];

const SCENARIO_MAP = new Map<string, ScenarioReportDataset>(
  SCENARIO_REPORTS.map((scenario) => [scenario.shareToken, scenario]),
);

export function getScenarioReportByToken(shareToken: string): ScenarioReportDataset | null {
  return SCENARIO_MAP.get(shareToken) ?? null;
}

export interface ScenarioLinkSummary {
  shareToken: string;
  shortLabel: string;
  scenarioBadge: string;
  scenarioDescription: string;
  flatTitle: string;
  locality: string;
  tenancyPeriod: string;
  depositAmountPaise: number;
  outcomeTier: string;
  outcomeLabel: string;
  overallScorePct: number;
  estimatedRefundPaise: number;
  estimatedHoldbackPaise: number;
  suggestedHoldbackPct: number;
  checkedEntries: number;
  checkedPhotos: number;
  firstBrokenSeq: number | null;
  pdfFilename: string;
  valid: boolean;
}

export function listScenarioSummaries(): ScenarioLinkSummary[] {
  return SCENARIO_REPORTS.map((s) => ({
    shareToken: s.shareToken,
    shortLabel: s.shortLabel,
    scenarioBadge: s.scenarioBadge,
    scenarioDescription: s.scenarioDescription,
    flatTitle: s.flatTitle,
    locality: s.locality,
    tenancyPeriod: s.tenancyPeriod,
    depositAmountPaise: s.depositAmountPaise,
    outcomeTier: s.analytics.outcomeTier,
    outcomeLabel: s.analytics.outcomeLabel,
    overallScorePct: s.analytics.overallScorePct,
    estimatedRefundPaise: s.analytics.estimatedRefundPaise,
    estimatedHoldbackPaise: s.analytics.estimatedHoldbackPaise,
    suggestedHoldbackPct: s.analytics.suggestedHoldbackPct,
    checkedEntries: s.verification.checkedEntries,
    checkedPhotos: s.verification.checkedPhotos,
    firstBrokenSeq: s.verification.firstBrokenSeq,
    pdfFilename: s.pdfFilename,
    valid: s.verification.valid,
  }));
}

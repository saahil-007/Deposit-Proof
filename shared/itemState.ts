import type { ActorRole, InspectionPhase, LedgerEntryRecord } from './hashchain.ts';
import type { AttestationStatus, ConditionScore, PhaseItemState } from './diff.ts';

export interface PhotoReference {
  uploadId: string;
  sha256: string;
  mime: string;
  bytes: number;
  imageUrl?: string;
}

export interface DerivedItemState extends PhaseItemState {
  phase: 'MOVE_IN' | 'MOVE_OUT';
  photos: PhotoReference[];
  authorId: string | null;
  authorRole: ActorRole;
  createdAt: string;
  hash: string;
  supersedesSeq: number | null;
  revisionCount: number;
  attestedById: string | null;
  attestedByRole: ActorRole | null;
  attestedAt: string | null;
}

export interface PhaseSummary {
  items: DerivedItemState[];
  total: number;
  pending: number;
  attested: number;
  disputed: number;
  pendingItems: Array<{ itemId: string; room: string; label: string; seq: number }>;
}

interface MutableItemBucket {
  itemId: string;
  phase: 'MOVE_IN' | 'MOVE_OUT';
  entries: LedgerEntryRecord[];
}

export function buildPhaseItemStates(
  entries: LedgerEntryRecord[],
  targetPhase: 'MOVE_IN' | 'MOVE_OUT',
): PhaseSummary {
  const ordered = [...entries].sort((a, b) => a.seq - b.seq);
  const buckets = new Map<string, MutableItemBucket>();
  const attestationsByTargetSeq = new Map<number, LedgerEntryRecord>();

  for (const entry of ordered) {
    if (entry.phase !== targetPhase) continue;
    if (entry.type === 'ITEM_RECORDED' && entry.itemId) {
      let bucket = buckets.get(entry.itemId);
      if (!bucket) {
        bucket = { itemId: entry.itemId, phase: targetPhase, entries: [] };
        buckets.set(entry.itemId, bucket);
      }
      bucket.entries.push(entry);
    } else if (entry.type === 'ATTESTATION') {
      const targetSeq = entry.payload?.targetSeq;
      if (typeof targetSeq === 'number') {
        attestationsByTargetSeq.set(targetSeq, entry);
      }
    }
  }

  const items: DerivedItemState[] = [];

  for (const bucket of buckets.values()) {
    const supersededSeqs = new Set<number>();
    for (const entry of bucket.entries) {
      const supersedesSeq = entry.payload?.supersedesSeq;
      if (typeof supersedesSeq === 'number') {
        supersededSeqs.add(supersedesSeq);
      }
    }

    const activeEntries = bucket.entries.filter((e) => !supersededSeqs.has(e.seq));
    const current = activeEntries[activeEntries.length - 1] ?? bucket.entries[bucket.entries.length - 1];
    if (!current) continue;

    const att = attestationsByTargetSeq.get(current.seq);
    const decision = att?.payload?.decision;
    let attestation: AttestationStatus = 'PENDING';
    let disputeComment: string | undefined;

    if (decision === 'ATTESTED') {
      attestation = 'ATTESTED';
    } else if (decision === 'DISPUTED') {
      attestation = 'DISPUTED';
      disputeComment = typeof att?.payload?.comment === 'string' ? att.payload.comment : '';
    }

    const rawPhotos = Array.isArray(current.payload?.photos) ? current.payload.photos : [];
    const photos: PhotoReference[] = rawPhotos
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
      .map((p) => ({
        uploadId: String(p.uploadId ?? ''),
        sha256: String(p.sha256 ?? ''),
        mime: String(p.mime ?? 'image/jpeg'),
        bytes: Number(p.bytes ?? 0),
      }))
      .filter((p) => p.uploadId.length > 0);

    const rawCondition = Number(current.payload?.condition ?? 3);
    const clampedCondition = (
      rawCondition >= 1 && rawCondition <= 5 ? Math.round(rawCondition) : 3
    ) as ConditionScore;

    items.push({
      itemId: bucket.itemId,
      phase: targetPhase,
      room: String(current.payload?.room ?? ''),
      label: String(current.payload?.label ?? ''),
      condition: clampedCondition,
      notes: String(current.payload?.notes ?? ''),
      photos,
      photosCount: photos.length,
      attestation,
      disputeComment,
      seq: current.seq,
      authorId: current.actorId,
      authorRole: current.actorRole,
      createdAt: current.createdAt,
      hash: current.hash,
      supersedesSeq:
        typeof current.payload?.supersedesSeq === 'number' ? current.payload.supersedesSeq : null,
      revisionCount: bucket.entries.length,
      attestedById: att?.actorId ?? null,
      attestedByRole: att?.actorRole ?? null,
      attestedAt: att?.createdAt ?? null,
    });
  }

  let pending = 0;
  let attested = 0;
  let disputed = 0;
  const pendingItems: Array<{ itemId: string; room: string; label: string; seq: number }> = [];

  for (const item of items) {
    if (item.attestation === 'PENDING') {
      pending += 1;
      pendingItems.push({
        itemId: item.itemId,
        room: item.room,
        label: item.label,
        seq: item.seq,
      });
    } else if (item.attestation === 'ATTESTED') {
      attested += 1;
    } else {
      disputed += 1;
    }
  }

  return {
    items,
    total: items.length,
    pending,
    attested,
    disputed,
    pendingItems,
  };
}

export function buildAllPhaseItemStates(entries: LedgerEntryRecord[]) {
  return {
    MOVE_IN: buildPhaseItemStates(entries, 'MOVE_IN'),
    MOVE_OUT: buildPhaseItemStates(entries, 'MOVE_OUT'),
  };
}

export function phaseFromParam(phase: string): Exclude<InspectionPhase, null> | null {
  const normalized = phase.trim().toLowerCase();
  if (normalized === 'move-in' || normalized === 'move_in') return 'MOVE_IN';
  if (normalized === 'move-out' || normalized === 'move_out') return 'MOVE_OUT';
  return null;
}

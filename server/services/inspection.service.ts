import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  verifyChain,
  type ChainVerificationResult,
  type LedgerEntryRecord,
} from '../../src/lib/hashchain.ts';
import { buildAllPhaseItemStates, buildPhaseItemStates } from '../../src/lib/itemState.ts';
import type {
  CreateEntryInput,
  FlatMemberRole,
  FlatStatus,
} from '../../src/lib/validators.ts';
import { sha256Buffer } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';
import type { StorageAdapter } from '../storage/localDisk.ts';
import { getFlatForMember, type FlatDto } from './flat.service.ts';
import {
  appendEntryInTx,
  getAllLedgerEntries,
  getLedgerEntryBySeq,
  getPaginatedLedgerEntries,
  runWithOptimisticRetry,
  type StoredLedgerEntry,
} from './ledger.service.ts';

interface FlatMetaRow {
  id: string;
  status: FlatStatus;
  members_json: string;
  lock_approvals_json: string;
  chain_head_seq: number;
  chain_head_hash: string;
}

function getFlatMeta(db: DatabaseSync, flatId: string): FlatMetaRow {
  const row = db
    .prepare(
      'SELECT id, status, members_json, lock_approvals_json, chain_head_seq, chain_head_hash FROM flats WHERE id = ?',
    )
    .get(flatId) as unknown as FlatMetaRow | undefined;
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }
  return row;
}

export async function appendInspectionEntry(
  db: DatabaseSync,
  flatId: string,
  actorId: string,
  actorRole: FlatMemberRole,
  input: CreateEntryInput,
  idempotencyKey?: string | null,
): Promise<{ entry: StoredLedgerEntry; created: boolean }> {
  return runWithOptimisticRetry(db, () => {
    const cleanKey = idempotencyKey?.trim() || null;
    if (cleanKey) {
      const existingRow = db
        .prepare('SELECT id FROM ledger_entries WHERE flat_id = ? AND idempotency_key = ?')
        .get(flatId, cleanKey) as { id: string } | undefined;
      if (existingRow) {
        const existingEntries = getAllLedgerEntries(db, flatId);
        const match = existingEntries.find((e) => e.idempotencyKey === cleanKey);
        if (match) {
          return { entry: match, created: false };
        }
      }
    }

    const flat = getFlatMeta(db, flatId);
    const requiredStatus: FlatStatus =
      input.phase === 'MOVE_IN' ? 'MOVE_IN_OPEN' : 'MOVE_OUT_OPEN';

    if (flat.status !== requiredStatus) {
      throw new AppError(
        409,
        'CONFLICT',
        `Cannot append ${input.phase === 'MOVE_IN' ? 'move-in' : 'move-out'} entries while flat status is ${flat.status}.`,
      );
    }

    const entries = getAllLedgerEntries(db, flatId);

    if (input.type === 'ITEM_RECORDED') {
      const uploadCheckStmt = db.prepare(
        'SELECT id, flat_id, uploader_id, sha256, mime, bytes FROM uploads WHERE id = ?',
      );

      for (const photo of input.photos) {
        const uploadRow = uploadCheckStmt.get(photo.uploadId) as
          | {
              id: string;
              flat_id: string;
              uploader_id: string;
              sha256: string;
              mime: string;
              bytes: number;
            }
          | undefined;

        if (
          !uploadRow ||
          uploadRow.flat_id !== flatId ||
          uploadRow.uploader_id !== actorId ||
          uploadRow.sha256 !== photo.sha256 ||
          uploadRow.mime !== photo.mime ||
          uploadRow.bytes !== photo.bytes
        ) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'One or more photo references are invalid or do not belong to your uploads for this flat.',
          );
        }
      }

      let resolvedItemId = input.itemId ?? null;

      if (input.phase === 'MOVE_OUT') {
        const moveInItems = buildPhaseItemStates(entries, 'MOVE_IN').items;
        if (!resolvedItemId || !moveInItems.some((item) => item.itemId === resolvedItemId)) {
          throw new AppError(
            422,
            'UNPROCESSABLE_ENTITY',
            'Move-out can only re-assess items recorded during move-in.',
          );
        }
      }

      if (input.supersedesSeq !== undefined) {
        const target = getLedgerEntryBySeq(db, flatId, input.supersedesSeq);
        if (!target || target.type !== 'ITEM_RECORDED' || target.phase !== input.phase) {
          throw new AppError(404, 'NOT_FOUND', 'Superseded entry not found in this phase.');
        }
        if (target.actorId !== actorId) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'Only the original author can append a superseding correction.',
          );
        }
        if (resolvedItemId && target.itemId !== resolvedItemId) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Superseding entry itemId must match the original entry.',
          );
        }
        resolvedItemId = target.itemId;

        const phaseState = buildPhaseItemStates(entries, input.phase);
        const currentItem = phaseState.items.find((i) => i.itemId === resolvedItemId);
        if (!currentItem || currentItem.seq !== target.seq) {
          throw new AppError(
            409,
            'CONFLICT',
            'This entry has already been superseded by a newer revision.',
          );
        }
      }

      if (!resolvedItemId) {
        resolvedItemId = crypto.randomUUID();
      }

      const payload: Record<string, unknown> = {
        room: input.room,
        label: input.label,
        condition: input.condition,
        notes: input.notes,
        photos: input.photos,
        ...(input.supersedesSeq !== undefined ? { supersedesSeq: input.supersedesSeq } : {}),
      };

      const res = appendEntryInTx(db, {
        flatId,
        type: 'ITEM_RECORDED',
        phase: input.phase,
        itemId: resolvedItemId,
        actorId,
        actorRole,
        payload,
        idempotencyKey: cleanKey,
      });

      if (res.created && input.photos.length > 0) {
        const markUsedStmt = db.prepare(
          'UPDATE uploads SET used_in_seq = ? WHERE id = ? AND used_in_seq IS NULL',
        );
        for (const photo of input.photos) {
          markUsedStmt.run(res.entry.seq, photo.uploadId);
        }
      }

      return res;
    }

    // ATTESTATION
    const target = getLedgerEntryBySeq(db, flatId, input.targetSeq);
    if (!target || target.type !== 'ITEM_RECORDED' || target.phase !== input.phase) {
      throw new AppError(404, 'NOT_FOUND', 'Target item entry not found in this phase.');
    }

    if (target.actorId === actorId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot attest or dispute your own entry.');
    }

    const phaseState = buildPhaseItemStates(entries, input.phase);
    const currentItem = phaseState.items.find((i) => i.itemId === target.itemId);
    if (!currentItem || currentItem.seq !== target.seq) {
      throw new AppError(
        409,
        'CONFLICT',
        'Cannot attest an older revision that has already been superseded.',
      );
    }

    const payload: Record<string, unknown> = {
      targetSeq: input.targetSeq,
      decision: input.decision,
      ...(input.decision === 'DISPUTED' ? { comment: input.comment?.trim() || '' } : {}),
    };

    return appendEntryInTx(db, {
      flatId,
      type: 'ATTESTATION',
      phase: input.phase,
      itemId: target.itemId,
      actorId,
      actorRole,
      payload,
      idempotencyKey: cleanKey,
    });
  });
}

export async function approvePhaseLock(
  db: DatabaseSync,
  flatId: string,
  userId: string,
  actorRole: FlatMemberRole,
  phase: 'MOVE_IN' | 'MOVE_OUT',
): Promise<{ flat: FlatDto; lockedNow: boolean; alreadyApproved: boolean }> {
  const outcome = await runWithOptimisticRetry(db, () => {
    const flat = getFlatMeta(db, flatId);
    const openStatus: FlatStatus = phase === 'MOVE_IN' ? 'MOVE_IN_OPEN' : 'MOVE_OUT_OPEN';
    const lockedStatus: FlatStatus = phase === 'MOVE_IN' ? 'MOVE_IN_LOCKED' : 'MOVE_OUT_LOCKED';
    const lockApprovals = JSON.parse(flat.lock_approvals_json) as {
      moveIn: string[];
      moveOut: string[];
    };
    const key = phase === 'MOVE_IN' ? 'moveIn' : 'moveOut';

    if (flat.status === lockedStatus && lockApprovals[key].includes(userId)) {
      return { lockedNow: false, alreadyApproved: true };
    }

    if (flat.status !== openStatus) {
      throw new AppError(
        409,
        'CONFLICT',
        `Cannot approve ${phase === 'MOVE_IN' ? 'move-in' : 'move-out'} lock while flat is ${flat.status}.`,
      );
    }

    const entries = getAllLedgerEntries(db, flatId);
    const phaseState = buildPhaseItemStates(entries, phase);

    if (phaseState.total === 0) {
      throw new AppError(
        422,
        'UNPROCESSABLE_ENTITY',
        `At least one ${phase === 'MOVE_IN' ? 'move-in' : 'move-out'} item must be recorded before locking.`,
      );
    }

    if (phaseState.pending > 0) {
      throw new AppError(
        422,
        'UNPROCESSABLE_ENTITY',
        `All items must be attested or disputed before locking (${phaseState.pending} pending).`,
        { pendingItems: phaseState.pendingItems },
      );
    }

    if (lockApprovals[key].includes(userId)) {
      return { lockedNow: false, alreadyApproved: true };
    }

    const now = new Date().toISOString();
    appendEntryInTx(db, {
      flatId,
      type: 'PHASE_LOCK_APPROVED',
      phase,
      itemId: null,
      actorId: userId,
      actorRole,
      payload: { phase },
      createdAt: now,
    });

    const updatedList = [...lockApprovals[key], userId];
    const updatedApprovals = {
      ...lockApprovals,
      [key]: updatedList,
    };

    const members = JSON.parse(flat.members_json) as Array<{ userId: string; role: FlatMemberRole }>;
    const allApproved =
      members.length === 2 && members.every((member) => updatedList.includes(member.userId));

    let nextStatus: FlatStatus = flat.status;
    let lockedNow = false;

    if (allApproved) {
      appendEntryInTx(db, {
        flatId,
        type: 'PHASE_LOCKED',
        phase,
        itemId: null,
        actorId: null,
        actorRole: 'system',
        payload: {
          phase,
          itemCount: phaseState.total,
          approvedBy: updatedList,
        },
        createdAt: new Date(Date.now() + 1).toISOString(),
      });
      nextStatus = lockedStatus;
      lockedNow = true;
    }

    db.prepare('UPDATE flats SET status = ?, lock_approvals_json = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      JSON.stringify(updatedApprovals),
      now,
      flatId,
    );

    return { lockedNow, alreadyApproved: false };
  });

  return {
    flat: getFlatForMember(db, flatId, userId),
    lockedNow: outcome.lockedNow,
    alreadyApproved: outcome.alreadyApproved,
  };
}

export async function startMoveOutPhase(
  db: DatabaseSync,
  flatId: string,
  userId: string,
): Promise<FlatDto> {
  await runWithOptimisticRetry(db, () => {
    const flat = getFlatMeta(db, flatId);
    if (flat.status !== 'MOVE_IN_LOCKED') {
      throw new AppError(
        409,
        'CONFLICT',
        'Move-out can only start after move-in has been locked by both parties.',
      );
    }

    db.prepare("UPDATE flats SET status = 'MOVE_OUT_OPEN', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      flatId,
    );
  });

  return getFlatForMember(db, flatId, userId);
}

export function getFlatPhaseItems(
  db: DatabaseSync,
  flatId: string,
  phase: 'MOVE_IN' | 'MOVE_OUT',
) {
  const entries = getAllLedgerEntries(db, flatId);
  const all = buildAllPhaseItemStates(entries);
  if (phase === 'MOVE_IN') {
    return {
      phase,
      ...all.MOVE_IN,
    };
  }

  const moveOutMap = new Map(all.MOVE_OUT.items.map((item) => [item.itemId, item]));
  const unassessedMoveInItems = all.MOVE_IN.items.filter((item) => !moveOutMap.has(item.itemId));

  return {
    phase,
    ...all.MOVE_OUT,
    unassessedMoveInItems,
  };
}

export function listLedgerEntries(
  db: DatabaseSync,
  flatId: string,
  options: { limit: number; after: number },
) {
  return getPaginatedLedgerEntries(db, flatId, options);
}

export async function verifyFlatLedger(
  db: DatabaseSync,
  storage: StorageAdapter,
  flatId: string,
): Promise<ChainVerificationResult & { checkedPhotos: number; statusConsistent: boolean }> {
  const flat = getFlatMeta(db, flatId);
  const entries: LedgerEntryRecord[] = getAllLedgerEntries(db, flatId);

  const chainResult = verifyChain(entries, {
    seq: flat.chain_head_seq,
    hash: flat.chain_head_hash,
  });

  if (!chainResult.valid) {
    return {
      ...chainResult,
      checkedPhotos: 0,
      statusConsistent: false,
    };
  }

  let checkedPhotos = 0;
  const uploadLookupStmt = db.prepare('SELECT storage_key, sha256 FROM uploads WHERE id = ? AND flat_id = ?');

  for (const entry of entries) {
    if (entry.type !== 'ITEM_RECORDED') continue;
    const photos = Array.isArray(entry.payload?.photos) ? entry.payload.photos : [];
    for (const p of photos) {
      if (!p || typeof p !== 'object') continue;
      const uploadId = String((p as Record<string, unknown>).uploadId || '');
      const expectedSha = String((p as Record<string, unknown>).sha256 || '');
      const row = uploadLookupStmt.get(uploadId, flatId) as
        | { storage_key: string; sha256: string }
        | undefined;

      if (!row || row.sha256 !== expectedSha) {
        return {
          valid: false,
          checkedEntries: entries.length,
          firstBrokenSeq: entry.seq,
          reason: `Referenced photo metadata missing or altered at entry #${entry.seq}`,
          headSeq: chainResult.headSeq,
          headHash: chainResult.headHash,
          checkedPhotos,
          statusConsistent: false,
        };
      }

      try {
        const bytes = await storage.get(row.storage_key);
        const diskSha = sha256Buffer(bytes);
        if (diskSha !== expectedSha) {
          return {
            valid: false,
            checkedEntries: entries.length,
            firstBrokenSeq: entry.seq,
            reason: `Photo file digest mismatch on storage at entry #${entry.seq}`,
            headSeq: chainResult.headSeq,
            headHash: chainResult.headHash,
            checkedPhotos,
            statusConsistent: false,
          };
        }
        checkedPhotos += 1;
      } catch {
        return {
          valid: false,
          checkedEntries: entries.length,
          firstBrokenSeq: entry.seq,
          reason: `Referenced photo file missing from storage at entry #${entry.seq}`,
          headSeq: chainResult.headSeq,
          headHash: chainResult.headHash,
          checkedPhotos,
          statusConsistent: false,
        };
      }
    }
  }

  const hasFlatCreated = entries.some((e) => e.type === 'FLAT_CREATED');
  const hasPartyJoined = entries.some((e) => e.type === 'PARTY_JOINED');
  const hasMoveInLocked = entries.some((e) => e.type === 'PHASE_LOCKED' && e.phase === 'MOVE_IN');
  const hasMoveOutLocked = entries.some(
    (e) => e.type === 'PHASE_LOCKED' && e.phase === 'MOVE_OUT',
  );

  let statusConsistent = hasFlatCreated;
  if (flat.status !== 'DRAFT') statusConsistent = statusConsistent && hasPartyJoined;
  if (
    flat.status === 'MOVE_IN_LOCKED' ||
    flat.status === 'MOVE_OUT_OPEN' ||
    flat.status === 'MOVE_OUT_LOCKED' ||
    flat.status === 'CLOSED'
  ) {
    statusConsistent = statusConsistent && hasMoveInLocked;
  }
  if (flat.status === 'MOVE_OUT_LOCKED' || flat.status === 'CLOSED') {
    statusConsistent = statusConsistent && hasMoveOutLocked;
  }

  if (!statusConsistent) {
    return {
      valid: false,
      checkedEntries: entries.length,
      firstBrokenSeq: chainResult.headSeq || 1,
      reason: `Flat status (${flat.status}) does not match recorded ledger milestones`,
      headSeq: chainResult.headSeq,
      headHash: chainResult.headHash,
      checkedPhotos,
      statusConsistent: false,
    };
  }

  return {
    ...chainResult,
    checkedPhotos,
    statusConsistent: true,
  };
}

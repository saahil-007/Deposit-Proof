import crypto from 'node:crypto';
import {
  verifyChain,
  type ChainVerificationResult,
  type LedgerEntryRecord,
} from '../../shared/hashchain.ts';
import { buildAllPhaseItemStates, buildPhaseItemStates } from '../../shared/itemState.ts';
import type {
  CreateEntryInput,
  FlatMemberRole,
  FlatStatus,
} from '../../shared/validators.ts';
import type { AppDatabase, FlatDoc } from '../config/db.ts';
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

async function getFlatMeta(db: AppDatabase, flatId: string): Promise<FlatDoc> {
  const doc = await db.flats.findOne({ _id: flatId });
  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }
  return doc;
}

export async function appendInspectionEntry(
  db: AppDatabase,
  flatId: string,
  actorId: string,
  actorRole: FlatMemberRole,
  input: CreateEntryInput,
  idempotencyKey?: string | null,
): Promise<{ entry: StoredLedgerEntry; created: boolean }> {
  return runWithOptimisticRetry(db, async (session) => {
    const cleanKey = idempotencyKey?.trim() || null;
    if (cleanKey) {
      const existing = await db.ledgerEntries.findOne(
        { flatId, idempotencyKey: cleanKey },
        session,
      );
      if (existing) {
        const all = await getAllLedgerEntries(db, flatId, session);
        const match = all.find((e) => e.idempotencyKey === cleanKey);
        if (match) {
          return { entry: match, created: false };
        }
      }
    }

    const flat = await db.flats.findOne({ _id: flatId }, session);
    if (!flat) {
      throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
    }

    const requiredStatus: FlatStatus =
      input.phase === 'MOVE_IN' ? 'MOVE_IN_OPEN' : 'MOVE_OUT_OPEN';

    if (flat.status !== requiredStatus) {
      throw new AppError(
        409,
        'CONFLICT',
        `Cannot append ${input.phase === 'MOVE_IN' ? 'move-in' : 'move-out'} entries while flat status is ${flat.status}.`,
      );
    }

    const entries = await getAllLedgerEntries(db, flatId, session);

    if (input.type === 'ITEM_RECORDED') {
      for (const photo of input.photos) {
        const uploadDoc = await db.uploads.findOne({ _id: photo.uploadId }, session);
        if (
          !uploadDoc ||
          uploadDoc.flatId !== flatId ||
          uploadDoc.uploaderId !== actorId ||
          uploadDoc.sha256 !== photo.sha256 ||
          uploadDoc.mime !== photo.mime ||
          uploadDoc.bytes !== photo.bytes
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
        const target = await getLedgerEntryBySeq(db, flatId, input.supersedesSeq, session);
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

      const res = await appendEntryInTx(
        db,
        {
          flatId,
          type: 'ITEM_RECORDED',
          phase: input.phase,
          itemId: resolvedItemId,
          actorId,
          actorRole,
          payload,
          idempotencyKey: cleanKey,
        },
        session,
      );

      if (res.created && input.photos.length > 0) {
        for (const photo of input.photos) {
          await db.uploads.updateOne(
            { _id: photo.uploadId, usedInSeq: null },
            { $set: { usedInSeq: res.entry.seq } },
            session,
          );
        }
      }

      return res;
    }

    // ATTESTATION
    const target = await getLedgerEntryBySeq(db, flatId, input.targetSeq, session);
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

    return appendEntryInTx(
      db,
      {
        flatId,
        type: 'ATTESTATION',
        phase: input.phase,
        itemId: target.itemId,
        actorId,
        actorRole,
        payload,
        idempotencyKey: cleanKey,
      },
      session,
    );
  });
}

export async function approvePhaseLock(
  db: AppDatabase,
  flatId: string,
  userId: string,
  actorRole: FlatMemberRole,
  phase: 'MOVE_IN' | 'MOVE_OUT',
): Promise<{ flat: FlatDto; lockedNow: boolean; alreadyApproved: boolean }> {
  const outcome = await runWithOptimisticRetry(db, async (session) => {
    const flat = await db.flats.findOne({ _id: flatId }, session);
    if (!flat) {
      throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
    }

    const openStatus: FlatStatus = phase === 'MOVE_IN' ? 'MOVE_IN_OPEN' : 'MOVE_OUT_OPEN';
    const lockedStatus: FlatStatus = phase === 'MOVE_IN' ? 'MOVE_IN_LOCKED' : 'MOVE_OUT_LOCKED';
    const key = phase === 'MOVE_IN' ? 'moveIn' : 'moveOut';
    const existingApprovals = {
      moveIn: Array.isArray(flat.lockApprovals?.moveIn) ? flat.lockApprovals.moveIn : [],
      moveOut: Array.isArray(flat.lockApprovals?.moveOut) ? flat.lockApprovals.moveOut : [],
    };

    if (flat.status === lockedStatus && existingApprovals[key].includes(userId)) {
      return { lockedNow: false, alreadyApproved: true };
    }

    if (flat.status !== openStatus) {
      throw new AppError(
        409,
        'CONFLICT',
        `Cannot approve ${phase === 'MOVE_IN' ? 'move-in' : 'move-out'} lock while flat is ${flat.status}.`,
      );
    }

    const entries = await getAllLedgerEntries(db, flatId, session);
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

    if (existingApprovals[key].includes(userId)) {
      return { lockedNow: false, alreadyApproved: true };
    }

    const now = new Date().toISOString();
    await appendEntryInTx(
      db,
      {
        flatId,
        type: 'PHASE_LOCK_APPROVED',
        phase,
        itemId: null,
        actorId: userId,
        actorRole,
        payload: { phase },
        createdAt: now,
      },
      session,
    );

    const updatedList = [...existingApprovals[key], userId];
    const updatedApprovals = {
      ...existingApprovals,
      [key]: updatedList,
    };

    const allApproved =
      flat.members.length === 2 &&
      flat.members.every((member) => updatedList.includes(member.userId));

    let nextStatus: FlatStatus = flat.status;
    let lockedNow = false;

    if (allApproved) {
      await appendEntryInTx(
        db,
        {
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
        },
        session,
      );
      nextStatus = lockedStatus;
      lockedNow = true;
    }

    const lockUpdate = await db.flats.updateOne(
      { _id: flatId, status: openStatus },
      {
        $set: {
          status: nextStatus,
          lockApprovals: updatedApprovals,
          updatedAt: now,
        },
      },
      session,
    );

    if (lockUpdate.matchedCount !== 1) {
      throw new AppError(409, 'CONFLICT', 'Concurrent phase lock modification detected.');
    }

    return { lockedNow, alreadyApproved: false };
  });

  return {
    flat: await getFlatForMember(db, flatId, userId),
    lockedNow: outcome.lockedNow,
    alreadyApproved: outcome.alreadyApproved,
  };
}

export async function startMoveOutPhase(
  db: AppDatabase,
  flatId: string,
  userId: string,
): Promise<FlatDto> {
  await runWithOptimisticRetry(db, async (session) => {
    const flat = await db.flats.findOne({ _id: flatId }, session);
    if (!flat) {
      throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
    }
    if (flat.status !== 'MOVE_IN_LOCKED') {
      throw new AppError(
        409,
        'CONFLICT',
        'Move-out can only start after move-in has been locked by both parties.',
      );
    }

    await db.flats.updateOne(
      { _id: flatId, status: 'MOVE_IN_LOCKED' },
      {
        $set: {
          status: 'MOVE_OUT_OPEN',
          updatedAt: new Date().toISOString(),
        },
      },
      session,
    );
  });

  return getFlatForMember(db, flatId, userId);
}

export async function getFlatPhaseItems(
  db: AppDatabase,
  flatId: string,
  phase: 'MOVE_IN' | 'MOVE_OUT',
) {
  const entries = await getAllLedgerEntries(db, flatId);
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

export async function listLedgerEntries(
  db: AppDatabase,
  flatId: string,
  options: { limit: number; after: number },
) {
  return getPaginatedLedgerEntries(db, flatId, options);
}

export async function verifyFlatLedger(
  db: AppDatabase,
  storage: StorageAdapter,
  flatId: string,
): Promise<ChainVerificationResult & { checkedPhotos: number; statusConsistent: boolean }> {
  const flat = await getFlatMeta(db, flatId);
  const entries: LedgerEntryRecord[] = await getAllLedgerEntries(db, flatId);

  const chainResult = verifyChain(entries, {
    seq: flat.chainHeadSeq,
    hash: flat.chainHeadHash,
  });

  if (!chainResult.valid) {
    return {
      ...chainResult,
      checkedPhotos: 0,
      statusConsistent: false,
    };
  }

  let checkedPhotos = 0;

  for (const entry of entries) {
    if (entry.type !== 'ITEM_RECORDED') continue;
    const photos = Array.isArray(entry.payload?.photos) ? entry.payload.photos : [];
    for (const p of photos) {
      if (!p || typeof p !== 'object') continue;
      const uploadId = String((p as Record<string, unknown>).uploadId || '');
      const expectedSha = String((p as Record<string, unknown>).sha256 || '');
      const row = await db.uploads.findOne({ _id: uploadId, flatId });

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
        const bytes = await storage.get(row.storageKey);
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

import crypto from 'node:crypto';
import type { ClientSession } from 'mongodb';
import { GENESIS_PREV_HASH } from '../../shared/hashchain.ts';
import { buildAllPhaseItemStates } from '../../shared/itemState.ts';
import type { CreateFlatInput, FlatMemberRole, FlatStatus } from '../../shared/validators.ts';
import type { AppDatabase, FlatDoc, FlatInviteDoc } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { generateRandomToken, hashToken } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';
import { appendEntryInTx, getAllLedgerEntries } from './ledger.service.ts';

export interface FlatMemberPublic {
  userId: string;
  name: string;
  role: FlatMemberRole;
}

export interface FlatDto {
  id: string;
  title: string;
  address: string;
  tenancyStartDate: string;
  depositAmountPaise: number;
  status: FlatStatus;
  myRole: FlatMemberRole | null;
  isCreator: boolean;
  members: FlatMemberPublic[];
  invite: {
    hasActiveInvite: boolean;
    role: FlatMemberRole;
    expiresAt: string;
    usedAt: string | null;
  } | null;
  lockApprovals: {
    moveIn: string[];
    moveOut: string[];
  };
  chainHead: {
    seq: number;
    hash: string;
  };
  pendingActionsCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

async function hydrateFlatDto(
  db: AppDatabase,
  doc: FlatDoc,
  viewerUserId: string,
  session?: ClientSession,
): Promise<FlatDto> {
  const docMembers = Array.isArray(doc.members) ? doc.members : [];
  const docLockApprovals = {
    moveIn: Array.isArray(doc.lockApprovals?.moveIn) ? doc.lockApprovals.moveIn : [],
    moveOut: Array.isArray(doc.lockApprovals?.moveOut) ? doc.lockApprovals.moveOut : [],
  };

  const userIds = docMembers.map((m) => m.userId);
  const userDocs = userIds.length
    ? await db.users.findMany({ _id: { $in: userIds } }, {}, session)
    : [];
  const nameById = new Map(userDocs.map((u) => [u._id, u.name]));

  const members: FlatMemberPublic[] = docMembers.map((m) => ({
    userId: m.userId,
    name: nameById.get(m.userId) ?? 'Member',
    role: m.role,
  }));

  const myMember = docMembers.find((m) => m.userId === viewerUserId) ?? null;

  let pendingActionsCount = 0;
  if (doc.status === 'DRAFT' && doc.createdBy === viewerUserId && docMembers.length < 2) {
    pendingActionsCount = 1;
  } else if (doc.status === 'MOVE_IN_OPEN' || doc.status === 'MOVE_OUT_OPEN') {
    const phaseKey = doc.status === 'MOVE_IN_OPEN' ? 'MOVE_IN' : 'MOVE_OUT';
    const entries = await getAllLedgerEntries(db, doc._id, session);
    const phaseState = buildAllPhaseItemStates(entries)[phaseKey];
    for (const item of phaseState.items) {
      if (item.attestation === 'PENDING' && item.authorId !== viewerUserId) {
        pendingActionsCount += 1;
      } else if (item.attestation === 'DISPUTED' && item.authorId === viewerUserId) {
        pendingActionsCount += 1;
      }
    }
    const approvals =
      phaseKey === 'MOVE_IN' ? docLockApprovals.moveIn : docLockApprovals.moveOut;
    if (phaseState.total > 0 && phaseState.pending === 0 && !approvals.includes(viewerUserId)) {
      pendingActionsCount += 1;
    }
  } else if (doc.status === 'MOVE_IN_LOCKED' || doc.status === 'MOVE_OUT_LOCKED') {
    pendingActionsCount = 1;
  }

  return {
    id: doc._id,
    title: doc.title,
    address: doc.address,
    tenancyStartDate: doc.tenancyStartDate,
    depositAmountPaise: doc.depositAmountPaise,
    status: doc.status,
    myRole: myMember?.role ?? null,
    isCreator: doc.createdBy === viewerUserId,
    members,
    invite: doc.invite
      ? {
          hasActiveInvite:
            !doc.invite.usedAt && Date.parse(doc.invite.expiresAt) > Date.now(),
          role: doc.invite.role,
          expiresAt: doc.invite.expiresAt,
          usedAt: doc.invite.usedAt,
        }
      : null,
    lockApprovals: docLockApprovals,
    chainHead: {
      seq: doc.chainHeadSeq,
      hash: doc.chainHeadHash,
    },
    pendingActionsCount,
    createdBy: doc.createdBy,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function createFlat(
  db: AppDatabase,
  userId: string,
  input: CreateFlatInput,
): Promise<FlatDto> {
  const flatId = crypto.randomUUID();
  const now = new Date().toISOString();
  const tenancyStartDate = new Date(input.tenancyStartDate).toISOString();

  await db.runInTransactionWithRetry(async (session) => {
    const flatDoc: FlatDoc = {
      _id: flatId,
      title: input.title.trim(),
      address: input.address.trim(),
      tenancyStartDate,
      depositAmountPaise: input.depositAmountPaise,
      status: 'DRAFT',
      members: [{ userId, role: input.creatorRole, joinedAt: now }],
      invite: null,
      lockApprovals: { moveIn: [], moveOut: [] },
      chainHeadSeq: 0,
      chainHeadHash: GENESIS_PREV_HASH,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    };

    await db.flats.insertOne(flatDoc, session);

    await appendEntryInTx(
      db,
      {
        flatId,
        type: 'FLAT_CREATED',
        phase: null,
        itemId: null,
        actorId: userId,
        actorRole: input.creatorRole,
        payload: {
          title: input.title.trim(),
          address: input.address.trim(),
          tenancyStartDate,
          depositAmountPaise: input.depositAmountPaise,
          creatorRole: input.creatorRole,
        },
        createdAt: now,
      },
      session,
    );
  });

  const saved = await db.flats.findOne({ _id: flatId });
  if (!saved) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Flat creation failed.');
  }
  return hydrateFlatDto(db, saved, userId);
}

export async function listFlatsForUser(
  db: AppDatabase,
  userId: string,
  options: { limit: number; offset: number; status?: FlatStatus },
): Promise<{ flats: FlatDto[]; total: number }> {
  const filter = options.status
    ? { 'members.userId': userId, status: options.status }
    : { 'members.userId': userId };

  const total = await db.flats.countDocuments(filter);
  const docs = await db.flats.findMany(filter, {
    sort: { updatedAt: -1 },
    skip: options.offset,
    limit: options.limit,
  });

  const flats = await Promise.all(docs.map((doc) => hydrateFlatDto(db, doc, userId)));
  return { flats, total };
}

export async function getFlatForMember(
  db: AppDatabase,
  flatId: string,
  userId: string,
): Promise<FlatDto> {
  const doc = await db.flats.findOne({ _id: flatId });
  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }
  return hydrateFlatDto(db, doc, userId);
}

export async function createFlatInvite(
  db: AppDatabase,
  config: AppConfig,
  flatId: string,
  userId: string,
): Promise<{ token: string; inviteUrl: string; role: FlatMemberRole; expiresAt: string }> {
  const doc = await db.flats.findOne({ _id: flatId });
  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  if (doc.createdBy !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the flat creator can generate invite links.');
  }

  if (doc.status !== 'DRAFT') {
    throw new AppError(409, 'CONFLICT', 'Invites are only available while the flat is in draft.');
  }

  if (doc.members.length >= 2) {
    throw new AppError(409, 'CONFLICT', 'Both tenant and landlord have already joined this flat.');
  }

  const creatorRole = doc.members[0]?.role ?? 'tenant';
  const counterpartyRole: FlatMemberRole = creatorRole === 'tenant' ? 'landlord' : 'tenant';
  const rawToken = generateRandomToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const invite: FlatInviteDoc = {
    tokenHash,
    role: counterpartyRole,
    expiresAt,
    usedAt: null,
  };

  await db.flats.updateOne(
    { _id: flatId },
    { $set: { invite, updatedAt: now.toISOString() } },
  );

  return {
    token: rawToken,
    inviteUrl: `${config.appBaseUrl}/join/${rawToken}`,
    role: counterpartyRole,
    expiresAt,
  };
}

async function findFlatByInviteToken(
  db: AppDatabase,
  rawToken: string,
  session?: ClientSession,
): Promise<{ doc: FlatDoc; invite: FlatInviteDoc }> {
  const cleanToken = rawToken.trim();
  if (!cleanToken) {
    throw new AppError(404, 'NOT_FOUND', 'Invite link is invalid or has been replaced.');
  }
  const tokenHash = hashToken(cleanToken);
  const doc = await db.flats.findOne({ 'invite.tokenHash': tokenHash }, session);
  if (!doc || !doc.invite) {
    throw new AppError(404, 'NOT_FOUND', 'Invite link is invalid or has been replaced.');
  }
  return { doc, invite: doc.invite };
}

export async function previewInvite(db: AppDatabase, rawToken: string) {
  const { doc, invite } = await findFlatByInviteToken(db, rawToken);
  if (invite.usedAt) {
    throw new AppError(409, 'CONFLICT', 'This invite link has already been used.');
  }
  if (Date.parse(invite.expiresAt) <= Date.now()) {
    throw new AppError(410, 'GONE', 'This invite link has expired. Ask the creator for a new one.');
  }

  const creator = await db.users.findOne({ _id: doc.createdBy });

  return {
    flatId: doc._id,
    title: doc.title,
    address: doc.address,
    tenancyStartDate: doc.tenancyStartDate,
    depositAmountPaise: doc.depositAmountPaise,
    inviteRole: invite.role,
    expiresAt: invite.expiresAt,
    creatorName: creator?.name ?? 'Counterparty',
  };
}

export async function acceptFlatInvite(
  db: AppDatabase,
  rawToken: string,
  userId: string,
): Promise<FlatDto> {
  const flatId = await db.runInTransactionWithRetry(async (session) => {
    const { doc, invite } = await findFlatByInviteToken(db, rawToken, session);
    const members = Array.isArray(doc.members) ? doc.members : [];

    if (doc.createdBy === userId) {
      throw new AppError(409, 'CONFLICT', 'You cannot accept your own invite link.');
    }

    // Idempotent retry: if this exact counterparty already joined via this invite, return the flat
    if (
      invite.usedAt &&
      members.some((m) => m.userId === userId && m.role === invite.role)
    ) {
      return doc._id;
    }

    if (invite.usedAt) {
      throw new AppError(409, 'CONFLICT', 'This invite link has already been used.');
    }
    if (Date.parse(invite.expiresAt) <= Date.now()) {
      throw new AppError(
        410,
        'GONE',
        'This invite link has expired. Ask the creator for a new one.',
      );
    }
    if (doc.status !== 'DRAFT') {
      throw new AppError(409, 'CONFLICT', 'This flat is no longer accepting new members.');
    }

    if (members.some((m) => m.userId === userId)) {
      throw new AppError(409, 'CONFLICT', 'You are already a member of this flat.');
    }
    if (members.some((m) => m.role === invite.role) || members.length >= 2) {
      throw new AppError(409, 'CONFLICT', 'Counterparty role has already been filled.');
    }

    const now = new Date().toISOString();
    const updatedMembers = [...members, { userId, role: invite.role, joinedAt: now }];
    const updatedInvite: FlatInviteDoc = { ...invite, usedAt: now };

    const updateRes = await db.flats.updateOne(
      { _id: doc._id, status: 'DRAFT', 'invite.usedAt': null },
      {
        $set: {
          status: 'MOVE_IN_OPEN',
          members: updatedMembers,
          invite: updatedInvite,
          updatedAt: now,
        },
      },
      session,
    );

    if (updateRes.matchedCount !== 1) {
      throw new AppError(409, 'CONFLICT', 'This invite link has already been accepted.');
    }

    await appendEntryInTx(
      db,
      {
        flatId: doc._id,
        type: 'PARTY_JOINED',
        phase: null,
        itemId: null,
        actorId: userId,
        actorRole: invite.role,
        payload: { role: invite.role },
        createdAt: now,
      },
      session,
    );

    return doc._id;
  });

  const updated = await db.flats.findOne({ _id: flatId });
  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }
  return hydrateFlatDto(db, updated, userId);
}

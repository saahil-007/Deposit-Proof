import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import type { CreateFlatInput, FlatMemberRole, FlatStatus } from '../../src/lib/validators.ts';
import { GENESIS_PREV_HASH } from '../../src/lib/hashchain.ts';
import { buildAllPhaseItemStates } from '../../src/lib/itemState.ts';
import { runInTransaction } from '../config/db.ts';
import { generateRandomToken, hashToken } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';
import { appendEntryInTx, getAllLedgerEntries } from './ledger.service.ts';

interface FlatMemberStored {
  userId: string;
  role: FlatMemberRole;
}

interface InviteStored {
  tokenHash: string;
  role: FlatMemberRole;
  expiresAt: string;
  usedAt: string | null;
}

interface LockApprovalsStored {
  moveIn: string[];
  moveOut: string[];
}

interface FlatRow {
  id: string;
  title: string;
  address: string;
  tenancy_start_date: string;
  deposit_amount_paise: number;
  status: FlatStatus;
  members_json: string;
  invite_json: string | null;
  lock_approvals_json: string;
  chain_head_seq: number;
  chain_head_hash: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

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
  lockApprovals: LockApprovalsStored;
  chainHead: {
    seq: number;
    hash: string;
  };
  pendingActionsCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

function hydrateFlatDto(
  db: DatabaseSync,
  row: FlatRow,
  viewerUserId: string,
): FlatDto {
  const membersRaw = JSON.parse(row.members_json) as FlatMemberStored[];
  const lockApprovals = JSON.parse(row.lock_approvals_json) as LockApprovalsStored;
  const inviteRaw = row.invite_json ? (JSON.parse(row.invite_json) as InviteStored) : null;

  const userNameStmt = db.prepare('SELECT id, name FROM users WHERE id = ?');
  const members: FlatMemberPublic[] = membersRaw.map((m) => {
    const u = userNameStmt.get(m.userId) as { id: string; name: string } | undefined;
    return {
      userId: m.userId,
      name: u?.name ?? 'Member',
      role: m.role,
    };
  });

  const myMember = membersRaw.find((m) => m.userId === viewerUserId) ?? null;

  let pendingActionsCount = 0;
  if (row.status === 'DRAFT' && row.created_by === viewerUserId && membersRaw.length < 2) {
    pendingActionsCount = 1;
  } else if (row.status === 'MOVE_IN_OPEN' || row.status === 'MOVE_OUT_OPEN') {
    const phaseKey = row.status === 'MOVE_IN_OPEN' ? 'MOVE_IN' : 'MOVE_OUT';
    const entries = getAllLedgerEntries(db, row.id);
    const phaseState = buildAllPhaseItemStates(entries)[phaseKey];
    for (const item of phaseState.items) {
      if (item.attestation === 'PENDING' && item.authorId !== viewerUserId) {
        pendingActionsCount += 1;
      } else if (item.attestation === 'DISPUTED' && item.authorId === viewerUserId) {
        pendingActionsCount += 1;
      }
    }
    const approvals = phaseKey === 'MOVE_IN' ? lockApprovals.moveIn : lockApprovals.moveOut;
    if (
      phaseState.total > 0 &&
      phaseState.pending === 0 &&
      !approvals.includes(viewerUserId)
    ) {
      pendingActionsCount += 1;
    }
  }

  const now = Date.now();
  const hasActiveInvite = Boolean(
    inviteRaw && !inviteRaw.usedAt && Date.parse(inviteRaw.expiresAt) > now,
  );

  return {
    id: row.id,
    title: row.title,
    address: row.address,
    tenancyStartDate: row.tenancy_start_date,
    depositAmountPaise: row.deposit_amount_paise,
    status: row.status,
    myRole: myMember?.role ?? null,
    isCreator: row.created_by === viewerUserId,
    members,
    invite: inviteRaw
      ? {
          hasActiveInvite,
          role: inviteRaw.role,
          expiresAt: inviteRaw.expiresAt,
          usedAt: inviteRaw.usedAt,
        }
      : null,
    lockApprovals,
    chainHead: {
      seq: row.chain_head_seq,
      hash: row.chain_head_hash,
    },
    pendingActionsCount,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createFlat(
  db: DatabaseSync,
  userId: string,
  input: CreateFlatInput,
): FlatDto {
  const flatId = crypto.randomUUID();
  const now = new Date().toISOString();
  const tenancyStartDate = new Date(input.tenancyStartDate).toISOString();
  const members: FlatMemberStored[] = [{ userId, role: input.creatorRole }];
  const lockApprovals: LockApprovalsStored = { moveIn: [], moveOut: [] };

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO flats (
        id, title, address, tenancy_start_date, deposit_amount_paise, status,
        members_json, invite_json, lock_approvals_json, chain_head_seq, chain_head_hash,
        created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      flatId,
      input.title.trim(),
      input.address.trim(),
      tenancyStartDate,
      input.depositAmountPaise,
      'DRAFT',
      JSON.stringify(members),
      null,
      JSON.stringify(lockApprovals),
      0,
      GENESIS_PREV_HASH,
      userId,
      now,
      now,
    );

    db.prepare(
      'INSERT INTO flat_members (flat_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)',
    ).run(flatId, userId, input.creatorRole, now);

    appendEntryInTx(db, {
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
    });
  });

  const row = db.prepare('SELECT * FROM flats WHERE id = ?').get(flatId) as unknown as FlatRow;
  return hydrateFlatDto(db, row, userId);
}

export function listFlatsForUser(
  db: DatabaseSync,
  userId: string,
  options: { limit: number; offset: number; status?: FlatStatus },
): { flats: FlatDto[]; total: number } {
  const params: Array<string | number> = [userId];
  let where = 'fm.user_id = ?';
  if (options.status) {
    where += ' AND f.status = ?';
    params.push(options.status);
  }

  const countRow = db
    .prepare(
      `SELECT COUNT(*) as cnt
       FROM flats f
       INNER JOIN flat_members fm ON fm.flat_id = f.id
       WHERE ${where}`,
    )
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT f.*
       FROM flats f
       INNER JOIN flat_members fm ON fm.flat_id = f.id
       WHERE ${where}
       ORDER BY f.updated_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, options.limit, options.offset) as unknown as FlatRow[];

  return {
    flats: rows.map((row) => hydrateFlatDto(db, row, userId)),
    total: Number(countRow.cnt ?? 0),
  };
}

export function getFlatForMember(
  db: DatabaseSync,
  flatId: string,
  userId: string,
): FlatDto {
  const row = db.prepare('SELECT * FROM flats WHERE id = ?').get(flatId) as FlatRow | undefined;
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }
  return hydrateFlatDto(db, row, userId);
}

export function createFlatInvite(
  db: DatabaseSync,
  config: AppConfig,
  flatId: string,
  userId: string,
): { token: string; inviteUrl: string; role: FlatMemberRole; expiresAt: string } {
  const row = db.prepare('SELECT * FROM flats WHERE id = ?').get(flatId) as FlatRow | undefined;
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Flat not found.');
  }

  if (row.created_by !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the flat creator can generate invite links.');
  }

  if (row.status !== 'DRAFT') {
    throw new AppError(409, 'CONFLICT', 'Invites are only available while the flat is in draft.');
  }

  const members = JSON.parse(row.members_json) as FlatMemberStored[];
  if (members.length >= 2) {
    throw new AppError(409, 'CONFLICT', 'Both tenant and landlord have already joined this flat.');
  }

  const creatorRole = members[0]?.role ?? 'tenant';
  const counterpartyRole: FlatMemberRole = creatorRole === 'tenant' ? 'landlord' : 'tenant';
  const rawToken = generateRandomToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const invite: InviteStored = {
    tokenHash,
    role: counterpartyRole,
    expiresAt,
    usedAt: null,
  };

  db.prepare('UPDATE flats SET invite_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(invite),
    now.toISOString(),
    flatId,
  );

  return {
    token: rawToken,
    inviteUrl: `${config.appBaseUrl}/join/${rawToken}`,
    role: counterpartyRole,
    expiresAt,
  };
}

function findFlatByInviteToken(db: DatabaseSync, rawToken: string): { row: FlatRow; invite: InviteStored } {
  const tokenHash = hashToken(rawToken);
  const rows = db
    .prepare('SELECT * FROM flats WHERE invite_json IS NOT NULL')
    .all() as unknown as FlatRow[];

  for (const row of rows) {
    if (!row.invite_json) continue;
    const invite = JSON.parse(row.invite_json) as InviteStored;
    if (invite.tokenHash === tokenHash) {
      return { row, invite };
    }
  }

  throw new AppError(404, 'NOT_FOUND', 'Invite link is invalid or has been replaced.');
}

export function previewInvite(db: DatabaseSync, rawToken: string) {
  const { row, invite } = findFlatByInviteToken(db, rawToken);
  if (invite.usedAt) {
    throw new AppError(409, 'CONFLICT', 'This invite link has already been used.');
  }
  if (Date.parse(invite.expiresAt) <= Date.now()) {
    throw new AppError(410, 'GONE', 'This invite link has expired. Ask the creator for a new one.');
  }

  const creator = db.prepare('SELECT name FROM users WHERE id = ?').get(row.created_by) as
    | { name: string }
    | undefined;

  return {
    flatId: row.id,
    title: row.title,
    address: row.address,
    tenancyStartDate: row.tenancy_start_date,
    depositAmountPaise: row.deposit_amount_paise,
    inviteRole: invite.role,
    expiresAt: invite.expiresAt,
    creatorName: creator?.name ?? 'Counterparty',
  };
}

export function acceptFlatInvite(
  db: DatabaseSync,
  rawToken: string,
  userId: string,
): FlatDto {
  const flatId = runInTransaction(db, () => {
    const { row, invite } = findFlatByInviteToken(db, rawToken);

    if (invite.usedAt) {
      throw new AppError(409, 'CONFLICT', 'This invite link has already been used.');
    }
    if (Date.parse(invite.expiresAt) <= Date.now()) {
      throw new AppError(410, 'GONE', 'This invite link has expired. Ask the creator for a new one.');
    }
    if (row.status !== 'DRAFT') {
      throw new AppError(409, 'CONFLICT', 'This flat is no longer accepting new members.');
    }

    const members = JSON.parse(row.members_json) as FlatMemberStored[];
    if (members.some((m) => m.userId === userId)) {
      throw new AppError(409, 'CONFLICT', 'You are already a member of this flat.');
    }
    if (members.some((m) => m.role === invite.role) || members.length >= 2) {
      throw new AppError(409, 'CONFLICT', 'Counterparty role has already been filled.');
    }

    const now = new Date().toISOString();
    const updatedMembers: FlatMemberStored[] = [...members, { userId, role: invite.role }];
    const updatedInvite: InviteStored = { ...invite, usedAt: now };

    db.prepare(
      `UPDATE flats
       SET status = 'MOVE_IN_OPEN',
           members_json = ?,
           invite_json = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(JSON.stringify(updatedMembers), JSON.stringify(updatedInvite), now, row.id);

    db.prepare(
      'INSERT INTO flat_members (flat_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)',
    ).run(row.id, userId, invite.role, now);

    appendEntryInTx(db, {
      flatId: row.id,
      type: 'PARTY_JOINED',
      phase: null,
      itemId: null,
      actorId: userId,
      actorRole: invite.role,
      payload: { role: invite.role },
      createdAt: now,
    });

    return row.id;
  });

  const updated = db.prepare('SELECT * FROM flats WHERE id = ?').get(flatId) as unknown as FlatRow;
  return hydrateFlatDto(db, updated, userId);
}

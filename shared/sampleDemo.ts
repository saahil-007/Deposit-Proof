import {
  GENESIS_PREV_HASH,
  computeHash,
  type LedgerEntryRecord,
} from './hashchain.ts';
import { type PhaseItemState } from './diff.ts';

function createSampleChain(): LedgerEntryRecord[] {
  const entries: LedgerEntryRecord[] = [];

  const append = (
    draft: Omit<LedgerEntryRecord, 'seq' | 'prevHash' | 'hash'>,
  ) => {
    const seq = entries.length + 1;
    const prevHash = seq === 1 ? GENESIS_PREV_HASH : entries[entries.length - 1].hash;
    const hashable = { ...draft, seq, prevHash };
    entries.push({ ...hashable, hash: computeHash(hashable) });
  };

  append({
    flatId: 'flat_12b_andheri',
    type: 'FLAT_CREATED',
    phase: null,
    itemId: null,
    actorId: 'usr_tenant_01',
    actorRole: 'tenant',
    payload: {
      title: 'Flat 12B, Sea View Residency',
      address: 'Andheri West, Mumbai',
      tenancyStartDate: '2025-07-01',
      depositAmountPaise: 15000000,
      creatorRole: 'tenant',
    },
    createdAt: '2025-07-01T09:12:00.000Z',
  });

  append({
    flatId: 'flat_12b_andheri',
    type: 'PARTY_JOINED',
    phase: null,
    itemId: null,
    actorId: 'usr_landlord_02',
    actorRole: 'landlord',
    payload: { role: 'landlord' },
    createdAt: '2025-07-01T09:24:15.000Z',
  });

  append({
    flatId: 'flat_12b_andheri',
    type: 'ITEM_RECORDED',
    phase: 'MOVE_IN',
    itemId: 'item_wall_paint',
    actorId: 'usr_tenant_01',
    actorRole: 'tenant',
    payload: {
      room: 'Living Room',
      label: 'Wall paint',
      condition: 4,
      notes: 'Clean finish; minor hairline mark near balcony frame',
      photosCount: 2,
    },
    createdAt: '2025-07-01T09:31:40.000Z',
  });

  append({
    flatId: 'flat_12b_andheri',
    type: 'ATTESTATION',
    phase: 'MOVE_IN',
    itemId: 'item_wall_paint',
    actorId: 'usr_landlord_02',
    actorRole: 'landlord',
    payload: {
      targetSeq: 3,
      decision: 'ATTESTED',
    },
    createdAt: '2025-07-01T09:38:05.000Z',
  });

  append({
    flatId: 'flat_12b_andheri',
    type: 'PHASE_LOCK_APPROVED',
    phase: 'MOVE_IN',
    itemId: null,
    actorId: 'usr_landlord_02',
    actorRole: 'landlord',
    payload: { phase: 'MOVE_IN' },
    createdAt: '2025-07-01T10:02:10.000Z',
  });

  append({
    flatId: 'flat_12b_andheri',
    type: 'PHASE_LOCKED',
    phase: 'MOVE_IN',
    itemId: null,
    actorId: null,
    actorRole: 'system',
    payload: {
      phase: 'MOVE_IN',
      itemCount: 4,
      approvedBy: ['usr_tenant_01', 'usr_landlord_02'],
    },
    createdAt: '2025-07-01T10:02:11.000Z',
  });

  return entries;
}

export const SAMPLE_LEDGER_CHAIN = createSampleChain();

export const SAMPLE_MOVE_IN_ITEMS: PhaseItemState[] = [
  {
    itemId: 'item_wall_paint',
    room: 'Living Room',
    label: 'Wall paint',
    condition: 4,
    notes: 'Clean finish; faint scuff near balcony door',
    attestation: 'ATTESTED',
    photosCount: 2,
    seq: 3,
  },
  {
    itemId: 'item_ceiling_fan',
    room: 'Living Room',
    label: 'Ceiling fan',
    condition: 3,
    notes: 'Runs smoothly on speeds 1–5',
    attestation: 'ATTESTED',
    photosCount: 1,
    seq: 5,
  },
  {
    itemId: 'item_granite_counter',
    room: 'Kitchen',
    label: 'Granite countertop',
    condition: 4,
    notes: 'No cracks; sink sealant intact',
    attestation: 'ATTESTED',
    photosCount: 2,
    seq: 7,
  },
  {
    itemId: 'item_geyser',
    room: 'Bathroom',
    label: '15L wall geyser',
    condition: 4,
    notes: 'Heats within 6 minutes, no leakage',
    attestation: 'ATTESTED',
    photosCount: 1,
    seq: 9,
  },
];

export const SAMPLE_MOVE_OUT_ITEMS: PhaseItemState[] = [
  {
    itemId: 'item_wall_paint',
    room: 'Living Room',
    label: 'Wall paint',
    condition: 2,
    notes: 'Dark scuff marks beside sofa wall',
    attestation: 'DISPUTED',
    disputeComment: 'Normal 11-month wear; marks were pre-existing near door frame',
    photosCount: 2,
    seq: 18,
  },
  {
    itemId: 'item_ceiling_fan',
    room: 'Living Room',
    label: 'Ceiling fan',
    condition: 3,
    notes: 'Same condition as move-in',
    attestation: 'ATTESTED',
    photosCount: 1,
    seq: 19,
  },
  {
    itemId: 'item_granite_counter',
    room: 'Kitchen',
    label: 'Granite countertop',
    condition: 5,
    notes: 'Deep cleaned and edges resealed before handover',
    attestation: 'ATTESTED',
    photosCount: 1,
    seq: 20,
  },
];

export const SAMPLE_PUBLIC_REPORT = {
  shareToken: 'demo-12b',
  flatTitle: 'Flat 12B, Sea View Residency',
  locality: 'Andheri West, Mumbai',
  tenancyPeriod: '01 Jul 2025 – 31 May 2026',
  depositAmountPaise: 15000000,
  generatedAt: '2026-06-01T11:15:00.000Z',
  receiptSignature: 'hmac_sha256_94c8e1f0a72b4d8e910c3b6a',
};

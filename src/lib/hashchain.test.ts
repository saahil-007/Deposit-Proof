import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { sha256Hex } from './sha256';
import {
  GENESIS_PREV_HASH,
  canonicalize,
  computeHash,
  verifyChain,
  type LedgerEntryRecord,
} from './hashchain';
import { diffPhases, formatPaiseToInr, type PhaseItemState } from './diff';

function buildEntry(
  seq: number,
  prevHash: string,
  overrides: Partial<Omit<LedgerEntryRecord, 'hash'>> = {},
): LedgerEntryRecord {
  const base: Omit<LedgerEntryRecord, 'hash'> = {
    flatId: 'flat_12b',
    seq,
    type: 'ITEM_RECORDED',
    phase: 'MOVE_IN',
    itemId: `item_${seq}`,
    actorId: 'user_tenant',
    actorRole: 'tenant',
    payload: { room: 'Living Room', label: 'Wall paint', condition: 4, notes: 'Clean finish' },
    prevHash,
    createdAt: '2026-07-01T09:00:00.000Z',
    ...overrides,
  };
  return {
    ...base,
    hash: computeHash(base),
  };
}

test('sha256Hex matches Node crypto SHA-256 output', () => {
  const sample = 'Deposit Proof canonical payload 12345';
  const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
  assert.equal(sha256Hex(sample), expected);
});

test('T-1: canonicalization is key-order independent and deterministic', () => {
  const a = canonicalize({ b: 2, a: 1, nested: { z: true, m: 'ok', u: undefined } });
  const b = canonicalize({ nested: { m: 'ok', z: true }, a: 1, b: 2 });
  assert.equal(a, b);
  assert.equal(a, '{"a":1,"b":2,"nested":{"m":"ok","z":true}}');
});

test('T-2: modifying one payload byte causes verifyChain to fail at exact seq', () => {
  const e1 = buildEntry(1, GENESIS_PREV_HASH, { type: 'FLAT_CREATED', phase: null, itemId: null });
  const e2 = buildEntry(2, e1.hash, { type: 'PARTY_JOINED', phase: null, itemId: null });
  const e3 = buildEntry(3, e2.hash);
  const e4 = buildEntry(4, e3.hash, {
    type: 'ATTESTATION',
    actorId: 'user_landlord',
    actorRole: 'landlord',
    payload: { targetSeq: 3, decision: 'ATTESTED' },
  });

  const validRes = verifyChain([e1, e2, e3, e4], { seq: 4, hash: e4.hash });
  assert.equal(validRes.valid, true);
  assert.equal(validRes.checkedEntries, 4);

  const tampered = [
    e1,
    e2,
    { ...e3, payload: { ...e3.payload, condition: 2 } },
    e4,
  ];
  const brokenRes = verifyChain(tampered, { seq: 4, hash: e4.hash });
  assert.equal(brokenRes.valid, false);
  assert.equal(brokenRes.firstBrokenSeq, 3);
});

test('T-3 & T-4: deleting a middle entry or swapping entries fails chain verification', () => {
  const e1 = buildEntry(1, GENESIS_PREV_HASH, { type: 'FLAT_CREATED', phase: null, itemId: null });
  const e2 = buildEntry(2, e1.hash, { type: 'PARTY_JOINED', phase: null, itemId: null });
  const e3 = buildEntry(3, e2.hash);

  const gapResult = verifyChain([e1, e3]);
  assert.equal(gapResult.valid, false);
  assert.equal(gapResult.firstBrokenSeq, 2);

  const swappedResult = verifyChain([e2, e1, e3]);
  assert.equal(swappedResult.valid, false);
  assert.equal(swappedResult.firstBrokenSeq, 1);
});

test('T-15: diffPhases classifies DEGRADED, UNCHANGED, IMPROVED, NOT_ASSESSED and dispute flags', () => {
  const moveIn: PhaseItemState[] = [
    { itemId: '1', room: 'Living Room', label: 'Wall paint', condition: 4, notes: '', attestation: 'ATTESTED', seq: 3 },
    { itemId: '2', room: 'Living Room', label: 'Ceiling fan', condition: 3, notes: '', attestation: 'ATTESTED', seq: 4 },
    { itemId: '3', room: 'Kitchen', label: 'Granite counter', condition: 4, notes: '', attestation: 'ATTESTED', seq: 5 },
    { itemId: '4', room: 'Bathroom', label: 'Geyser', condition: 4, notes: '', attestation: 'ATTESTED', seq: 6 },
  ];
  const moveOut: PhaseItemState[] = [
    { itemId: '1', room: 'Living Room', label: 'Wall paint', condition: 2, notes: 'Scuff marks', attestation: 'DISPUTED', disputeComment: 'Wear and tear', seq: 11 },
    { itemId: '2', room: 'Living Room', label: 'Ceiling fan', condition: 3, notes: '', attestation: 'ATTESTED', seq: 12 },
    { itemId: '3', room: 'Kitchen', label: 'Granite counter', condition: 5, notes: 'Resealed', attestation: 'ATTESTED', seq: 13 },
  ];

  const diff = diffPhases(moveIn, moveOut);
  assert.equal(diff[0].status, 'DEGRADED');
  assert.equal(diff[0].delta, -2);
  assert.equal(diff[0].hasDispute, true);
  assert.equal(diff[1].status, 'UNCHANGED');
  assert.equal(diff[2].status, 'IMPROVED');
  assert.equal(diff[2].delta, 1);
  assert.equal(diff[3].status, 'NOT_ASSESSED');
  assert.equal(formatPaiseToInr(15000000), '₹1,50,000');
});

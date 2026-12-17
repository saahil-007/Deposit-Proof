import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHash, GENESIS_PREV_HASH, type LedgerEntryRecord } from './hashchain.ts';
import { buildPhaseItemStates } from './itemState.ts';

function makeEntry(
  seq: number,
  prevHash: string,
  partial: Omit<LedgerEntryRecord, 'seq' | 'prevHash' | 'hash'>,
): LedgerEntryRecord {
  const base = { ...partial, seq, prevHash };
  return { ...base, hash: computeHash(base) };
}

test('buildPhaseItemStates handles pending, disputed, superseding reset, and attested transitions', () => {
  const e1 = makeEntry(1, GENESIS_PREV_HASH, {
    flatId: 'flat-1',
    type: 'ITEM_RECORDED',
    phase: 'MOVE_IN',
    itemId: 'item-paint',
    actorId: 'user-tenant',
    actorRole: 'tenant',
    payload: {
      room: 'Living Room',
      label: 'Wall paint',
      condition: 4,
      notes: 'Clean except light mark',
      photos: [],
    },
    createdAt: '2026-01-01T10:00:00.000Z',
  });

  let state = buildPhaseItemStates([e1], 'MOVE_IN');
  assert.equal(state.total, 1);
  assert.equal(state.pending, 1);
  assert.equal(state.items[0].attestation, 'PENDING');

  const e2 = makeEntry(2, e1.hash, {
    flatId: 'flat-1',
    type: 'ATTESTATION',
    phase: 'MOVE_IN',
    itemId: 'item-paint',
    actorId: 'user-landlord',
    actorRole: 'landlord',
    payload: {
      targetSeq: 1,
      decision: 'DISPUTED',
      comment: 'Near balcony frame needs lower score',
    },
    createdAt: '2026-01-01T10:05:00.000Z',
  });

  state = buildPhaseItemStates([e1, e2], 'MOVE_IN');
  assert.equal(state.disputed, 1);
  assert.equal(state.pending, 0);
  assert.equal(state.items[0].attestation, 'DISPUTED');
  assert.equal(state.items[0].disputeComment, 'Near balcony frame needs lower score');

  const e3 = makeEntry(3, e2.hash, {
    flatId: 'flat-1',
    type: 'ITEM_RECORDED',
    phase: 'MOVE_IN',
    itemId: 'item-paint',
    actorId: 'user-tenant',
    actorRole: 'tenant',
    payload: {
      room: 'Living Room',
      label: 'Wall paint',
      condition: 3,
      notes: 'Updated rating after balcony check',
      photos: [],
      supersedesSeq: 1,
    },
    createdAt: '2026-01-01T10:10:00.000Z',
  });

  state = buildPhaseItemStates([e1, e2, e3], 'MOVE_IN');
  assert.equal(state.total, 1);
  assert.equal(state.pending, 1);
  assert.equal(state.disputed, 0);
  assert.equal(state.items[0].seq, 3);
  assert.equal(state.items[0].condition, 3);
  assert.equal(state.items[0].attestation, 'PENDING');
  assert.equal(state.items[0].revisionCount, 2);

  const e4 = makeEntry(4, e3.hash, {
    flatId: 'flat-1',
    type: 'ATTESTATION',
    phase: 'MOVE_IN',
    itemId: 'item-paint',
    actorId: 'user-landlord',
    actorRole: 'landlord',
    payload: {
      targetSeq: 3,
      decision: 'ATTESTED',
    },
    createdAt: '2026-01-01T10:12:00.000Z',
  });

  state = buildPhaseItemStates([e1, e2, e3, e4], 'MOVE_IN');
  assert.equal(state.attested, 1);
  assert.equal(state.pending, 0);
  assert.equal(state.items[0].attestation, 'ATTESTED');
});

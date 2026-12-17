import { sha256Hex } from './sha256.ts';

export const GENESIS_PREV_HASH = '0'.repeat(64);

export type LedgerEntryType =
  | 'FLAT_CREATED'
  | 'PARTY_JOINED'
  | 'ITEM_RECORDED'
  | 'ATTESTATION'
  | 'PHASE_LOCK_APPROVED'
  | 'PHASE_LOCKED';

export type InspectionPhase = 'MOVE_IN' | 'MOVE_OUT' | null;
export type ActorRole = 'tenant' | 'landlord' | 'system';

export interface LedgerEntryRecord {
  flatId: string;
  seq: number;
  type: LedgerEntryType;
  phase: InspectionPhase;
  itemId: string | null;
  actorId: string | null;
  actorRole: ActorRole;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
  createdAt: string;
}

export interface ChainVerificationResult {
  valid: boolean;
  checkedEntries: number;
  firstBrokenSeq: number | null;
  reason: string | null;
  headSeq: number;
  headHash: string;
}

/**
 * Deterministic canonical JSON serialization per PRD §6.6:
 * - Object keys sorted recursively
 * - No whitespace
 * - undefined omitted
 * - Dates formatted as ISO-8601 with milliseconds
 */
export function canonicalize(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => (item === undefined ? 'null' : canonicalize(item)));
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    const pairs = keys.map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`);
    return `{${pairs.join(',')}}`;
  }
  return 'null';
}

export type HashableLedgerEntry = Omit<LedgerEntryRecord, 'hash'>;

export function computeHash(entry: HashableLedgerEntry): string {
  const normalized = {
    flatId: entry.flatId,
    seq: entry.seq,
    type: entry.type,
    phase: entry.phase,
    itemId: entry.itemId,
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    payload: entry.payload,
    prevHash: entry.prevHash,
    createdAt: entry.createdAt,
  };
  return sha256Hex(canonicalize(normalized));
}

export function verifyChain(
  entries: LedgerEntryRecord[],
  expectedHead?: { seq: number; hash: string },
): ChainVerificationResult {
  if (entries.length === 0) {
    return {
      valid: !expectedHead || expectedHead.seq === 0,
      checkedEntries: 0,
      firstBrokenSeq: expectedHead && expectedHead.seq > 0 ? 1 : null,
      reason: expectedHead && expectedHead.seq > 0 ? 'Ledger is empty while chainHead is non-zero' : null,
      headSeq: 0,
      headHash: GENESIS_PREV_HASH,
    };
  }

  let expectedSeq = 1;
  let expectedPrevHash = GENESIS_PREV_HASH;

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry.seq !== expectedSeq) {
      return {
        valid: false,
        checkedEntries: i + 1,
        firstBrokenSeq: expectedSeq,
        reason: `Sequence gap at #${expectedSeq} (found #${entry.seq})`,
        headSeq: entries[entries.length - 1].seq,
        headHash: entries[entries.length - 1].hash,
      };
    }

    if (entry.prevHash !== expectedPrevHash) {
      return {
        valid: false,
        checkedEntries: i + 1,
        firstBrokenSeq: entry.seq,
        reason: `prevHash mismatch at #${entry.seq}`,
        headSeq: entries[entries.length - 1].seq,
        headHash: entries[entries.length - 1].hash,
      };
    }

    const recomputed = computeHash(entry);
    if (entry.hash !== recomputed) {
      return {
        valid: false,
        checkedEntries: i + 1,
        firstBrokenSeq: entry.seq,
        reason: `Payload or metadata hash mismatch at #${entry.seq}`,
        headSeq: entries[entries.length - 1].seq,
        headHash: entries[entries.length - 1].hash,
      };
    }

    expectedSeq += 1;
    expectedPrevHash = entry.hash;
  }

  const last = entries[entries.length - 1];
  if (expectedHead && (expectedHead.seq !== last.seq || expectedHead.hash !== last.hash)) {
    return {
      valid: false,
      checkedEntries: entries.length,
      firstBrokenSeq: last.seq,
      reason: 'Stored chainHead does not match the last ledger entry',
      headSeq: last.seq,
      headHash: last.hash,
    };
  }

  return {
    valid: true,
    checkedEntries: entries.length,
    firstBrokenSeq: null,
    reason: null,
    headSeq: last.seq,
    headHash: last.hash,
  };
}

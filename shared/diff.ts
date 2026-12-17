export type ConditionScore = 1 | 2 | 3 | 4 | 5;

export const CONDITION_LABELS: Record<ConditionScore, string> = {
  5: 'Excellent',
  4: 'Good',
  3: 'Fair',
  2: 'Poor',
  1: 'Damaged',
};

export type AttestationStatus = 'PENDING' | 'ATTESTED' | 'DISPUTED';

export interface PhaseItemState {
  itemId: string;
  room: string;
  label: string;
  condition: ConditionScore;
  notes: string;
  attestation: AttestationStatus;
  disputeComment?: string;
  seq: number;
}

export type DiffStatus = 'DEGRADED' | 'UNCHANGED' | 'IMPROVED' | 'NOT_ASSESSED';

export interface ItemDiffRow {
  itemId: string;
  room: string;
  label: string;
  moveIn: PhaseItemState;
  moveOut: PhaseItemState | null;
  status: DiffStatus;
  delta: number | null;
  hasDispute: boolean;
}

export function diffPhases(
  moveInItems: PhaseItemState[],
  moveOutItems: PhaseItemState[],
): ItemDiffRow[] {
  const moveOutMap = new Map<string, PhaseItemState>();
  for (const item of moveOutItems) {
    moveOutMap.set(item.itemId, item);
  }

  return moveInItems.map((moveIn) => {
    const moveOut = moveOutMap.get(moveIn.itemId) ?? null;
    if (!moveOut) {
      return {
        itemId: moveIn.itemId,
        room: moveIn.room,
        label: moveIn.label,
        moveIn,
        moveOut: null,
        status: 'NOT_ASSESSED',
        delta: null,
        hasDispute: moveIn.attestation === 'DISPUTED',
      };
    }

    const delta = moveOut.condition - moveIn.condition;
    let status: DiffStatus = 'UNCHANGED';
    if (delta < 0) status = 'DEGRADED';
    else if (delta > 0) status = 'IMPROVED';

    return {
      itemId: moveIn.itemId,
      room: moveIn.room,
      label: moveIn.label,
      moveIn,
      moveOut,
      status,
      delta,
      hasDispute: moveIn.attestation === 'DISPUTED' || moveOut.attestation === 'DISPUTED',
    };
  });
}

export function formatPaiseToInr(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `₹${rupees.toLocaleString('en-IN')}`;
}

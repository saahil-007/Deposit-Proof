import { AlertTriangle, Check, Clock, FileCheck2, Lock, XCircle } from 'lucide-react';
import type { FlatStatus } from '../../../shared/validators';

export type FlatStatusBadgeVariant = FlatStatus;

const FLAT_STATUS_CONFIG: Record<
  FlatStatus,
  { label: string; colorClass: string; Icon: typeof Clock }
> = {
  DRAFT: {
    label: 'Awaiting counterparty',
    colorClass: 'border-[#B26A00]/30 bg-[#FFF8EB] text-[#B26A00]',
    Icon: Clock,
  },
  MOVE_IN_OPEN: {
    label: 'Move-in open',
    colorClass: 'border-[#1F4E79]/30 bg-[#EEF4FA] text-[#1F4E79]',
    Icon: Clock,
  },
  MOVE_IN_LOCKED: {
    label: 'Move-in locked',
    colorClass: 'border-[#1B7F4C]/30 bg-[#EEF8F3] text-[#1B7F4C]',
    Icon: Lock,
  },
  MOVE_OUT_OPEN: {
    label: 'Move-out open',
    colorClass: 'border-[#1F4E79]/30 bg-[#EEF4FA] text-[#1F4E79]',
    Icon: Clock,
  },
  MOVE_OUT_LOCKED: {
    label: 'Move-out locked',
    colorClass: 'border-[#1B7F4C]/30 bg-[#EEF8F3] text-[#1B7F4C]',
    Icon: Lock,
  },
  CLOSED: {
    label: 'Report issued',
    colorClass: 'border-[#1B7F4C]/30 bg-[#EEF8F3] text-[#1B7F4C]',
    Icon: FileCheck2,
  },
};

export function FlatStatusChip({ status }: { status: FlatStatus }) {
  const cfg = FLAT_STATUS_CONFIG[status];
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${cfg.colorClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export type ItemChipVariant = 'PENDING' | 'ATTESTED' | 'DISPUTED' | 'LOCKED' | 'VALID' | 'BROKEN';

export function StatusChip({
  variant,
  brokenSeq,
  label,
}: {
  variant: ItemChipVariant;
  brokenSeq?: number | null;
  label?: string;
}) {
  switch (variant) {
    case 'ATTESTED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#1B7F4C]/30 bg-[#EEF8F3] px-2.5 py-1 text-xs font-medium text-[#1B7F4C] whitespace-nowrap shrink-0">
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Attested'}</span>
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#B26A00]/30 bg-[#FFF8EB] px-2.5 py-1 text-xs font-medium text-[#B26A00] whitespace-nowrap shrink-0">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Pending review'}</span>
        </span>
      );
    case 'DISPUTED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-2.5 py-1 text-xs font-medium text-[#B3261E] whitespace-nowrap shrink-0">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Disputed'}</span>
        </span>
      );
    case 'LOCKED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#1F4E79]/30 bg-[#EEF4FA] px-2.5 py-1 text-xs font-medium text-[#1F4E79] whitespace-nowrap shrink-0">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Locked'}</span>
        </span>
      );
    case 'VALID':
      return (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-[6px] border border-[#1B7F4C]/30 bg-[#EEF8F3] px-2.5 py-1 text-xs font-semibold leading-snug text-[#1B7F4C]">
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Integrity valid'}</span>
        </span>
      );
    case 'BROKEN':
      return (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-2.5 py-1 text-xs font-semibold leading-snug text-[#B3261E]">
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? `Integrity failed at #${brokenSeq ?? '?'}`}</span>
        </span>
      );
  }
}

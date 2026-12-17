import React from 'react';
import { Check, AlertTriangle, Clock, Lock, XCircle } from 'lucide-react';

export type StatusVariant =
  | 'pending'
  | 'attested'
  | 'disputed'
  | 'locked'
  | 'valid'
  | 'broken';

interface StatusIndicatorProps {
  variant: StatusVariant;
  label?: string;
  brokenSeq?: number | null;
}

export function StatusIndicator({ variant, label, brokenSeq }: StatusIndicatorProps) {
  switch (variant) {
    case 'attested':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B7F4C] whitespace-nowrap shrink-0">
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Attested'}</span>
        </span>
      );
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B26A00] whitespace-nowrap shrink-0">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Pending review'}</span>
        </span>
      );
    case 'disputed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B3261E] whitespace-nowrap shrink-0">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Disputed'}</span>
        </span>
      );
    case 'locked':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1F4E79] whitespace-nowrap shrink-0">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Locked'}</span>
        </span>
      );
    case 'valid':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B7F4C] whitespace-nowrap shrink-0">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{label ?? 'Integrity valid'}</span>
        </span>
      );
    case 'broken':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B3261E] whitespace-nowrap shrink-0">
          <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{label ?? `Integrity failed at #${brokenSeq ?? '?'}`}</span>
        </span>
      );
  }
}

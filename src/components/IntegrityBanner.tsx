import { RefreshCw } from 'lucide-react';
import type { VerificationDto } from '../api/client';
import { StatusChip } from './StatusChip';

export function IntegrityBanner({
  verification,
  loading,
  onVerify,
}: {
  verification: VerificationDto | undefined;
  loading: boolean;
  onVerify: () => void;
}) {
  const isValid = verification?.valid ?? true;

  return (
    <div
      className={`rounded-[8px] border p-5 ${
        loading
          ? 'border-[#D8DEE8] bg-[#FFFFFF]'
          : isValid
            ? 'border-[#1B7F4C]/30 bg-[#EEF8F3]/60'
            : 'border-[#B3261E]/40 bg-[#FDF2F2]'
      }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          {verification ? (
            <>
              <StatusChip
                variant={verification.valid ? 'VALID' : 'BROKEN'}
                brokenSeq={verification.firstBrokenSeq}
                label={
                  verification.valid
                    ? `Integrity valid · ${verification.checkedEntries} entries & ${verification.checkedPhotos} photos verified`
                    : `Integrity failed at #${verification.firstBrokenSeq ?? '?'}`
                }
              />
              {!verification.valid && verification.reason && (
                <p className="text-sm font-medium text-[#B3261E]">{verification.reason}</p>
              )}
              <p className="font-mono text-xs text-[#5B6677]">
                Head #{verification.headSeq} · {verification.headHash.slice(0, 12)}…
                {verification.headHash.slice(-8)}
              </p>
            </>
          ) : (
            <p className="text-sm text-[#5B6677]">
              {loading ? 'Verifying ledger chain and stored photo digests…' : 'Verification pending.'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onVerify}
          disabled={loading}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] transition-colors hover:bg-[#F5F7FA] disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{loading ? 'Verifying…' : 'Verify chain & photos'}</span>
        </button>
      </div>
    </div>
  );
}

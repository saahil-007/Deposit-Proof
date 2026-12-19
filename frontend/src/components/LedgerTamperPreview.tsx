import { useMemo, useState } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import { SAMPLE_LEDGER_CHAIN } from '../../../shared/sampleDemo';
import { verifyChain } from '../../../shared/hashchain';
import { StatusIndicator } from './StatusIndicator';

function shortHash(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

export function LedgerTamperPreview() {
  const [tampered, setTampered] = useState(false);

  const entries = useMemo(() => {
    if (!tampered) return SAMPLE_LEDGER_CHAIN;
    return SAMPLE_LEDGER_CHAIN.map((entry) =>
      entry.seq === 3
        ? {
            ...entry,
            payload: {
              ...entry.payload,
              condition: 2,
              notes: 'Wall scuffed (edited retroactively)',
            },
          }
        : entry,
    );
  }, [tampered]);

  const head = SAMPLE_LEDGER_CHAIN[SAMPLE_LEDGER_CHAIN.length - 1];
  const verification = useMemo(
    () => verifyChain(entries, { seq: head.seq, hash: head.hash }),
    [entries, head.hash, head.seq],
  );

  return (
    <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] overflow-hidden">
      {/* Verification Result Banner */}
      <div
        className={`flex flex-col gap-3 border-b border-[#D8DEE8] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
          verification.valid ? 'bg-[#1B7F4C]/[0.05]' : 'bg-[#B3261E]/[0.06]'
        }`}
      >
        <div className="min-w-0">
          <StatusIndicator
            variant={verification.valid ? 'valid' : 'broken'}
            brokenSeq={verification.firstBrokenSeq}
            label={
              verification.valid
                ? `Integrity valid · ${verification.checkedEntries} entries verified`
                : `Integrity failed at #${verification.firstBrokenSeq}`
            }
          />
          <p className="mt-1 text-xs text-[#5B6677]">
            {verification.valid
              ? `Head #${verification.headSeq} · ${shortHash(verification.headHash)}`
              : verification.reason}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setTampered((prev) => !prev)}
          className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[6px] px-3.5 py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] ${
            tampered
              ? 'border border-[#D8DEE8] bg-[#FFFFFF] text-[#1A2233] hover:bg-[#F5F7FA]'
              : 'border border-[#B3261E]/30 bg-[#FFFFFF] text-[#B3261E] hover:bg-[#B3261E]/[0.05]'
          }`}
        >
          {tampered ? (
            <>
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Restore original #3</span>
            </>
          ) : (
            <>
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Simulate edit on #3</span>
            </>
          )}
        </button>
      </div>

      {/* Ledger Entries List */}
      <ul className="divide-y divide-[#D8DEE8]" aria-label="Sample flat ledger entries">
        {entries.map((entry) => {
          const isBrokenTarget = !verification.valid && verification.firstBrokenSeq === entry.seq;
          const isDownstream =
            !verification.valid &&
            verification.firstBrokenSeq !== null &&
            entry.seq > verification.firstBrokenSeq;

          return (
            <li
              key={entry.seq}
              className={`px-4 py-3 sm:px-5 ${
                isBrokenTarget ? 'bg-[#B3261E]/[0.04]' : 'bg-[#FFFFFF]'
              }`}
            >
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                  <span className="font-mono text-xs font-semibold text-[#1F4E79] tabular-nums">
                    #{entry.seq}
                  </span>
                  <span className="font-medium text-[#1A2233]">{entry.type}</span>
                  <span className="text-xs text-[#5B6677]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs capitalize text-[#5B6677]">{entry.actorRole}</span>
                  {entry.seq === 3 && (
                    <>
                      <span className="text-xs text-[#5B6677]" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          tampered ? 'text-[#B3261E]' : 'text-[#5B6677]'
                        }`}
                      >
                        Condition {String(entry.payload.condition)}/5
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 font-mono text-xs text-[#5B6677] tabular-nums">
                  <span>{shortHash(entry.hash)}</span>
                </div>
              </div>

              {isBrokenTarget && (
                <p className="mt-1.5 text-xs font-medium text-[#B3261E]">
                  Stored hash no longer matches canonical payload hash. Downstream entries #4–#6
                  cannot trust this state.
                </p>
              )}
              {isDownstream && (
                <p className="mt-1 text-xs text-[#5B6677]">
                  Chained after broken entry #3 via prevHash {shortHash(entry.prevHash)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

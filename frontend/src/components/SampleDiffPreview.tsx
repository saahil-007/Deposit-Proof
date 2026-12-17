import { ArrowDownRight, ArrowUpRight, Minus, HelpCircle } from 'lucide-react';
import {
  CONDITION_LABELS,
  diffPhases,
  type DiffStatus,
  type PhaseItemState,
} from '../../../shared/diff';
import { StatusIndicator } from './StatusIndicator';

interface SampleDiffPreviewProps {
  moveInItems: PhaseItemState[];
  moveOutItems: PhaseItemState[];
}

function ChangeLabel({ status, delta }: { status: DiffStatus; delta: number | null }) {
  switch (status) {
    case 'DEGRADED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#B3261E] tabular-nums whitespace-nowrap">
          <ArrowDownRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Degraded ({delta})</span>
        </span>
      );
    case 'IMPROVED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#1B7F4C] tabular-nums whitespace-nowrap">
          <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Improved (+{delta})</span>
        </span>
      );
    case 'UNCHANGED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#5B6677] tabular-nums whitespace-nowrap">
          <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Unchanged</span>
        </span>
      );
    case 'NOT_ASSESSED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#B26A00] whitespace-nowrap">
          <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Not assessed</span>
        </span>
      );
  }
}

export function SampleDiffPreview({ moveInItems, moveOutItems }: SampleDiffPreviewProps) {
  const rows = diffPhases(moveInItems, moveOutItems);

  return (
    <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] overflow-hidden">
      {/* Desktop & Tablet table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#D8DEE8] bg-[#F5F7FA] text-xs font-semibold text-[#5B6677]">
              <th className="px-5 py-3.5">Room &amp; Item</th>
              <th className="px-5 py-3.5">Move-in condition</th>
              <th className="px-5 py-3.5">Move-out condition</th>
              <th className="px-5 py-3.5">Change</th>
              <th className="px-5 py-3.5">Attestation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8DEE8]">
            {rows.map((row) => (
              <tr key={row.itemId} className="align-top">
                <td className="px-5 py-4">
                  <div className="font-medium text-[#1A2233]">{row.label}</div>
                  <div className="mt-0.5 text-xs text-[#5B6677]">{row.room}</div>
                </td>
                <td className="px-5 py-4 tabular-nums">
                  <div className="font-medium text-[#1A2233]">
                    {CONDITION_LABELS[row.moveIn.condition]} ({row.moveIn.condition})
                  </div>
                  <div className="mt-0.5 text-xs text-[#5B6677] max-w-[26ch]">
                    {row.moveIn.notes}
                  </div>
                </td>
                <td className="px-5 py-4 tabular-nums">
                  {row.moveOut ? (
                    <>
                      <div className="font-medium text-[#1A2233]">
                        {CONDITION_LABELS[row.moveOut.condition]} ({row.moveOut.condition})
                      </div>
                      <div className="mt-0.5 text-xs text-[#5B6677] max-w-[26ch]">
                        {row.moveOut.notes}
                      </div>
                    </>
                  ) : (
                    <span className="text-[#5B6677]">—</span>
                  )}
                </td>
                <td className="px-5 py-4">
                  <ChangeLabel status={row.status} delta={row.delta} />
                </td>
                <td className="px-5 py-4">
                  {row.hasDispute ? (
                    <div>
                      <StatusIndicator variant="disputed" />
                      {row.moveOut?.disputeComment && (
                        <p className="mt-1 text-xs text-[#5B6677] max-w-[24ch]">
                          {row.moveOut.disputeComment}
                        </p>
                      )}
                    </div>
                  ) : row.moveOut ? (
                    <StatusIndicator variant="attested" />
                  ) : (
                    <StatusIndicator variant="pending" label="Awaiting move-out" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked view (zero horizontal overflow) */}
      <ul className="divide-y divide-[#D8DEE8] md:hidden" aria-label="Move-out condition diff">
        {rows.map((row) => (
          <li key={row.itemId} className="p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-[#1A2233]">{row.label}</div>
                <div className="text-xs text-[#5B6677]">{row.room}</div>
              </div>
              <ChangeLabel status={row.status} delta={row.delta} />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <div className="text-[#5B6677]">Move-in</div>
                <div className="mt-0.5 font-medium text-[#1A2233] tabular-nums">
                  {CONDITION_LABELS[row.moveIn.condition]} ({row.moveIn.condition})
                </div>
              </div>
              <div>
                <div className="text-[#5B6677]">Move-out</div>
                <div className="mt-0.5 font-medium text-[#1A2233] tabular-nums">
                  {row.moveOut
                    ? `${CONDITION_LABELS[row.moveOut.condition]} (${row.moveOut.condition})`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="pt-1">
              {row.hasDispute ? (
                <StatusIndicator variant="disputed" />
              ) : row.moveOut ? (
                <StatusIndicator variant="attested" />
              ) : (
                <StatusIndicator variant="pending" label="Awaiting move-out" />
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

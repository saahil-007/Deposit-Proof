import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import {
  CONDITION_LABELS,
  formatPaiseToInr,
  type InspectionAnalytics,
  type OutcomeTier,
} from '../../../shared/diff';

function OutcomeIcon({ tier }: { tier: OutcomeTier }) {
  switch (tier) {
    case 'FULL_REFUND_SUPPORTED':
    case 'BASELINE_READY':
      return <CheckCircle2 className="h-5 w-5 shrink-0 text-[#1B7F4C]" aria-hidden="true" />;
    case 'DISPUTED_REVIEW_REQUIRED':
    case 'DEDUCTION_JUSTIFIED':
      return <ShieldAlert className="h-5 w-5 shrink-0 text-[#B3261E]" aria-hidden="true" />;
    case 'MINOR_WEAR_REVIEW':
      return <AlertTriangle className="h-5 w-5 shrink-0 text-[#B26A00]" aria-hidden="true" />;
    default:
      return <Clock className="h-5 w-5 shrink-0 text-[#1F4E79]" aria-hidden="true" />;
  }
}

function tierToneClasses(tier: OutcomeTier): string {
  switch (tier) {
    case 'FULL_REFUND_SUPPORTED':
    case 'BASELINE_READY':
      return 'border-[#1B7F4C]/30 bg-[#EEF8F3]/60';
    case 'DISPUTED_REVIEW_REQUIRED':
    case 'DEDUCTION_JUSTIFIED':
      return 'border-[#B3261E]/30 bg-[#FDF2F2]/60';
    case 'MINOR_WEAR_REVIEW':
      return 'border-[#B26A00]/30 bg-[#FFF8EB]/70';
    default:
      return 'border-[#1F4E79]/30 bg-[#EEF4FA]/60';
  }
}

export function AnalyticsConclusionPanel({
  analytics,
  depositAmountPaise,
  titlePrefix,
}: {
  analytics: InspectionAnalytics;
  depositAmountPaise: number;
  titlePrefix?: string;
}) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  const deltaSign = analytics.netConditionDeltaPct > 0 ? '+' : '';
  const pointsSign = analytics.netConditionDeltaPoints > 0 ? '+' : '';

  return (
    <section
      aria-label="Live scores and conclusion"
      data-testid="analytics-conclusion-panel"
      className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-5 sm:p-6 space-y-5"
    >
      {/* Top Result Banner */}
      <div
        className={`flex flex-col gap-4 rounded-[6px] border p-4 sm:flex-row sm:items-center sm:justify-between ${tierToneClasses(
          analytics.outcomeTier,
        )}`}
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5">
            <OutcomeIcon tier={analytics.outcomeTier} />
          </div>
          <div>
            <div className="text-xs font-medium text-[#5B6677]">
              {titlePrefix
                ? `${titlePrefix} · `
                : analytics.mode === 'MOVE_IN_PREVIEW'
                  ? 'Move-in baseline · '
                  : 'Cascading conclusion · '}
              {analytics.totalItems} item{analytics.totalItems === 1 ? '' : 's'}
            </div>
            <h2 className="mt-0.5 text-lg font-semibold text-[#1A2233]">
              {analytics.outcomeLabel}
            </h2>
          </div>
        </div>

        <div className="flex items-baseline gap-4 shrink-0 tabular-nums">
          <div className="text-left sm:text-right">
            <div className="text-xs text-[#5B6677]">Overall score</div>
            <div className="text-2xl font-semibold text-[#1A2233]">
              {analytics.overallScorePct}%
            </div>
          </div>
          {analytics.mode === 'MOVE_OUT_DIFF' && (
            <div className="border-l border-[#D8DEE8] pl-4 text-left sm:text-right">
              <div className="text-xs text-[#5B6677]">Condition shift</div>
              <div
                className={`text-lg font-semibold ${
                  analytics.netConditionDeltaPoints < 0
                    ? 'text-[#B3261E]'
                    : analytics.netConditionDeltaPoints > 0
                      ? 'text-[#1B7F4C]'
                      : 'text-[#1A2233]'
                }`}
              >
                {pointsSign}
                {analytics.netConditionDeltaPoints} pts ({deltaSign}
                {analytics.netConditionDeltaPct}%)
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4 Core Cascading Scores */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
        <div className="rounded-[6px] bg-[#F5F7FA] px-4 py-3">
          <div className="text-xs text-[#5B6677]">Move-in condition</div>
          <div className="mt-1 text-lg font-semibold text-[#1A2233]">
            {analytics.moveInScorePct}%
          </div>
        </div>

        <div className="rounded-[6px] bg-[#F5F7FA] px-4 py-3">
          <div className="text-xs text-[#5B6677]">
            {analytics.mode === 'MOVE_IN_PREVIEW' ? 'Assessed items' : 'Move-out condition'}
          </div>
          <div className="mt-1 text-lg font-semibold text-[#1A2233]">
            {analytics.mode === 'MOVE_IN_PREVIEW'
              ? `${analytics.assessedCount}`
              : analytics.moveOutScorePct !== null
                ? `${analytics.moveOutScorePct}%`
                : 'Pending'}
          </div>
        </div>

        <div className="rounded-[6px] bg-[#F5F7FA] px-4 py-3">
          <div className="text-xs text-[#5B6677]">Joint consensus</div>
          <div
            className={`mt-1 text-lg font-semibold ${
              analytics.consensusScorePct === 100
                ? 'text-[#1B7F4C]'
                : analytics.disputedCount > 0
                  ? 'text-[#B3261E]'
                  : 'text-[#1A2233]'
            }`}
          >
            {analytics.consensusScorePct}%
          </div>
        </div>

        <div className="rounded-[6px] bg-[#F5F7FA] px-4 py-3">
          <div className="text-xs text-[#5B6677]">Photo coverage</div>
          <div className="mt-1 text-lg font-semibold text-[#1A2233]">
            {analytics.evidenceCoveragePct}%
          </div>
        </div>
      </div>

      {/* Indicative Financial Impact Row (Move-Out Diff) */}
      {analytics.mode === 'MOVE_OUT_DIFF' && (
        <div className="grid grid-cols-1 gap-3 border-t border-[#D8DEE8] pt-4 sm:grid-cols-3 tabular-nums">
          <div>
            <div className="text-xs text-[#5B6677]">Recorded security deposit</div>
            <div className="mt-0.5 text-base font-semibold text-[#1A2233]">
              {formatPaiseToInr(depositAmountPaise)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5B6677]">Condition-supported refund</div>
            <div className="mt-0.5 text-base font-semibold text-[#1B7F4C]">
              {formatPaiseToInr(analytics.estimatedRefundPaise)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5B6677]">
              Under review holdback ({analytics.suggestedHoldbackPct}%)
            </div>
            <div
              className={`mt-0.5 text-base font-semibold ${
                analytics.estimatedHoldbackPaise > 0 ? 'text-[#B3261E]' : 'text-[#1A2233]'
              }`}
            >
              {formatPaiseToInr(analytics.estimatedHoldbackPaise)}
            </div>
          </div>
        </div>
      )}

      {/* Plain-English Conclusion */}
      <div className="border-t border-[#D8DEE8] pt-4 space-y-1.5">
        <p className="text-sm leading-relaxed text-[#1A2233]">{analytics.conclusionSummary}</p>
        <p className="text-xs font-medium text-[#1F4E79]">
          Next step: {analytics.recommendedAction}
        </p>
      </div>

      {/* Independent Per-Item Impact Breakdown Toggle */}
      {analytics.itemImpacts.length > 0 && (
        <div className="border-t border-[#D8DEE8] pt-3">
          <button
            type="button"
            onClick={() => setBreakdownOpen((prev) => !prev)}
            aria-expanded={breakdownOpen}
            className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-medium text-[#1F4E79] hover:underline"
          >
            <span>
              {breakdownOpen
                ? 'Hide per-item score breakdown'
                : `Inspect per-item impact (${analytics.itemImpacts.length} items)`}
            </span>
            {breakdownOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {breakdownOpen && (
            <ul className="mt-3 divide-y divide-[#D8DEE8] rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA]">
              {analytics.itemImpacts.map((imp) => (
                <li
                  key={imp.itemId}
                  className="flex flex-col gap-1 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="font-medium text-[#1A2233]">
                      {imp.room} · {imp.label}
                    </div>
                    <div className="mt-0.5 text-[#5B6677]">{imp.reason}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums font-medium">
                    <span className="text-[#1A2233]">
                      {CONDITION_LABELS[imp.moveInCondition]} ({imp.moveInCondition}/5)
                      {imp.moveOutCondition !== null
                        ? ` → ${CONDITION_LABELS[imp.moveOutCondition]} (${imp.moveOutCondition}/5)`
                        : ''}
                    </span>
                    {analytics.mode === 'MOVE_OUT_DIFF' && imp.estimatedHoldbackPaise > 0 && (
                      <span className="text-[#B3261E]">
                        {formatPaiseToInr(imp.estimatedHoldbackPaise)} review
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

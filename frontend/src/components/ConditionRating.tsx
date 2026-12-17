import { CONDITION_LABELS, type ConditionScore } from '../../../shared/diff';

const SCORES: ConditionScore[] = [5, 4, 3, 2, 1];

export function ConditionRating({
  value,
  onChange,
  disabled = false,
  idPrefix = 'cond',
}: {
  value: ConditionScore;
  onChange: (next: ConditionScore) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  return (
    <div role="radiogroup" aria-label="Condition rating" className="grid grid-cols-5 gap-2">
      {SCORES.map((score) => {
        const selected = value === score;
        return (
          <button
            key={score}
            id={`${idPrefix}-${score}`}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(score)}
            className={`flex min-h-[52px] flex-col items-center justify-center rounded-[6px] border px-1.5 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] ${
              selected
                ? 'border-[#1F4E79] bg-[#EEF4FA] text-[#1F4E79] font-semibold'
                : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#1A2233] hover:bg-[#F5F7FA]'
            } disabled:opacity-60`}
          >
            <span className="text-sm font-semibold tabular-nums">{score}</span>
            <span className="mt-0.5 text-[11px] leading-tight text-[#5B6677]">
              {CONDITION_LABELS[score]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

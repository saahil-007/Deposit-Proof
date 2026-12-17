import { Check } from 'lucide-react';
import type { FlatStatus } from '../../../shared/validators';

const STEPS: Array<{ key: FlatStatus; label: string }> = [
  { key: 'DRAFT', label: 'Draft' },
  { key: 'MOVE_IN_OPEN', label: 'Move-in' },
  { key: 'MOVE_IN_LOCKED', label: 'Move-in locked' },
  { key: 'MOVE_OUT_OPEN', label: 'Move-out' },
  { key: 'MOVE_OUT_LOCKED', label: 'Move-out locked' },
  { key: 'CLOSED', label: 'Report' },
];

export function ProgressStepper({ status }: { status: FlatStatus }) {
  const currentIndex = STEPS.findIndex((s) => s.key === status);

  return (
    <nav aria-label="Flat workflow progress" className="w-full overflow-x-auto py-1">
      <ol className="flex min-w-[540px] items-center justify-between gap-2">
        {STEPS.map((step, index) => {
          const isComplete = index < currentIndex;
          const isCurrent = index === currentIndex;

          return (
            <li key={step.key} className="flex flex-1 items-center gap-2">
              <div className="flex items-center gap-2 shrink-0">
                <span
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-semibold tabular-nums ${
                    isComplete
                      ? 'border-[#1B7F4C] bg-[#1B7F4C] text-[#FFFFFF]'
                      : isCurrent
                        ? 'border-[#1F4E79] bg-[#1F4E79] text-[#FFFFFF]'
                        : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677]'
                  }`}
                >
                  {isComplete ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
                </span>
                <span
                  className={`text-xs whitespace-nowrap ${
                    isCurrent
                      ? 'font-semibold text-[#1A2233]'
                      : isComplete
                        ? 'font-medium text-[#1B7F4C]'
                        : 'font-normal text-[#5B6677]'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              {index < STEPS.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`h-px flex-1 ${isComplete ? 'bg-[#1B7F4C]' : 'bg-[#D8DEE8]'}`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

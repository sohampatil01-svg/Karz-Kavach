import { Check, Loader2 } from 'lucide-react';

export type ProgressStageStatus = 'pending' | 'active' | 'done' | 'error';

interface ProcessingProgressProps {
  readingStatus: ProgressStageStatus;
  calculatingStatus: ProgressStageStatus;
  lenderStatus: ProgressStageStatus;
}

export function ProcessingProgress({
  readingStatus,
  calculatingStatus,
  lenderStatus,
}: ProcessingProgressProps) {
  const steps: Array<{ label: string; status: ProgressStageStatus }> = [
    { label: 'Reading your document', status: readingStatus },
    { label: 'Calculating the real APR', status: calculatingStatus },
    { label: 'Checking the lender', status: lenderStatus },
  ];

  return (
    <div
      aria-label="Processing progress"
      className="card-elevated rounded-2xl p-4 sm:p-5 animate-fade-in"
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {steps.map((step, idx) => {
          const isDone = step.status === 'done';
          const isActive = step.status === 'active';
          const isError = step.status === 'error';

          return (
            <div
              key={step.label}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                isActive
                  ? 'bg-[#EBF4F7] text-[#0E5A71]'
                  : isDone
                    ? 'bg-[#ECFDF3] text-[#15803D]'
                    : isError
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : 'bg-[#F4F8F9] text-[#5F737E]'
              }`}
            >
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 tabular-nums ${
                  isActive
                    ? 'bg-[#0E5A71] text-white'
                    : isDone
                      ? 'bg-[#15803D] text-white'
                      : isError
                        ? 'bg-[#B91C1C] text-white'
                        : 'bg-white border border-[#CBD7DD] text-[#5F737E]'
                }`}
              >
                {isDone ? (
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                ) : isActive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  idx + 1
                )}
              </div>
              <span className="text-xs sm:text-[13px] font-medium leading-snug">
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

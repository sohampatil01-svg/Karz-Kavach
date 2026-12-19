import type { ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { LoanVerdictResult } from '../types/loan';

interface VerdictCardProps {
  verdict: LoanVerdictResult | null;
  isLoading: boolean;
  error: string | null;
  onRetry?: () => void;
  localizedSummary?: string | null;
  localizedReasons?: string[] | null;
  isLocalizing?: boolean;
  draftActions?: ReactNode;
}

function getVerdictTheme(verdict: LoanVerdictResult['verdict']) {
  switch (verdict) {
    case 'Safe':
      return {
        cardBg: 'bg-[#ECFDF3]',
        border: 'border-[#86EFAC]',
        badgeBg: 'bg-[#15803D] text-white',
        accentText: 'text-[#15803D]',
        titleColor: 'text-[#14532D]',
        divider: 'border-[#BBF7D0]',
        Icon: ShieldCheck,
        fallbackNote: 'No major predatory pricing or harsh restriction flags found in the extracted terms.',
      };
    case 'Risky':
      return {
        cardBg: 'bg-[#FFFBEB]',
        border: 'border-[#FCD34D]',
        badgeBg: 'bg-[#D97706] text-white',
        accentText: 'text-[#B45309]',
        titleColor: 'text-[#78350F]',
        divider: 'border-[#FDE68A]',
        Icon: AlertTriangle,
        fallbackNote: 'Review the flagged rate, upfront fees, or clauses carefully before agreeing.',
      };
    case 'Predatory':
      return {
        cardBg: 'bg-[#FEF2F2]',
        border: 'border-[#FCA5A5]',
        badgeBg: 'bg-[#DC2626] text-white',
        accentText: 'text-[#B91C1C]',
        titleColor: 'text-[#7F1D1D]',
        divider: 'border-[#FECACA]',
        Icon: ShieldAlert,
        fallbackNote: 'Very high borrowing cost or severe terms detected. Strongly consider safer regulated alternatives.',
      };
  }
}

export function VerdictCard({
  verdict,
  isLoading,
  error,
  onRetry,
  localizedSummary,
  localizedReasons,
  isLocalizing = false,
  draftActions,
}: VerdictCardProps) {
  if (!isLoading && !error && !verdict) {
    return null;
  }

  if (isLoading) {
    return (
      <section
        aria-label="Evaluating loan verdict"
        aria-busy="true"
        className="card-elevated rounded-2xl p-5 sm:p-7 space-y-5 animate-fade-in"
      >
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#E8EFF2] animate-pulse shrink-0" />
          <div className="space-y-2 flex-1">
            <div className="h-3 w-24 rounded bg-[#EFF4F6] animate-pulse" />
            <div className="h-7 w-40 rounded bg-[#E4ECEF] animate-pulse" />
            <div className="h-4 w-3/4 rounded bg-[#EFF4F6] animate-pulse" />
          </div>
        </div>
        <div className="space-y-2.5 pt-4 border-t border-[#EBF0F2]">
          <div className="h-4 w-full rounded bg-[#EFF4F6] animate-pulse" />
          <div className="h-4 w-11/12 rounded bg-[#EFF4F6] animate-pulse" />
          <div className="h-4 w-4/5 rounded bg-[#EFF4F6] animate-pulse" />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 shadow-xs animate-fade-in"
      >
        <div className="flex items-start gap-3 min-w-0">
          <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-base font-semibold text-[#7F1D1D]">
              Could not generate verdict
            </h2>
            <p className="text-sm text-[#991B1B] leading-relaxed">{error}</p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#991B1B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        )}
      </section>
    );
  }

  if (!verdict) return null;

  const theme = getVerdictTheme(verdict.verdict);
  const VerdictIcon = theme.Icon;
  const displaySummary =
    localizedSummary && localizedSummary.trim()
      ? localizedSummary
      : verdict.summary || theme.fallbackNote;
  const displayReasons =
    localizedReasons && localizedReasons.length > 0
      ? localizedReasons.slice(0, 3)
      : verdict.reasons.slice(0, 3);

  return (
    <div className="space-y-4 animate-fade-in">
      <section
        aria-label={`Loan verdict: ${verdict.verdict}`}
        className={`rounded-2xl border-2 ${theme.border} ${theme.cardBg} overflow-hidden shadow-[0_8px_28px_rgba(15,30,38,0.06)]`}
      >
        <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-5">
          <div className={`w-14 h-14 rounded-2xl ${theme.badgeBg} flex items-center justify-center shrink-0 shadow-xs`}>
            <VerdictIcon className="w-8 h-8" />
          </div>
          <div className="min-w-0 space-y-1.5 flex-1">
            <p className={`text-xs font-semibold tracking-wide ${theme.accentText}`}>
              Loan Verdict
            </p>
            <h2 className={`font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-none ${theme.titleColor}`}>
              {verdict.verdict}
            </h2>
            {isLocalizing ? (
              <div className="h-4 w-3/4 rounded bg-white/70 animate-pulse mt-2" />
            ) : (
              <p className="text-sm sm:text-[15px] text-[#1F2937] leading-relaxed pt-1">
                {displaySummary}
              </p>
            )}
          </div>
        </div>

        <div className={`px-5 py-4 sm:px-7 sm:py-5 border-t ${theme.divider} bg-white/65`}>
          <p className={`text-xs font-semibold mb-3 ${theme.accentText}`}>
            3 key reasons
          </p>
          {isLocalizing ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-4 w-full rounded bg-[#EBF0F2] animate-pulse" />
              ))}
            </div>
          ) : (
            <ol className="space-y-2.5">
              {displayReasons.map((reason, idx) => (
                <li key={idx} className="flex items-start gap-3 text-sm sm:text-[15px] text-[#0F1E26] leading-relaxed">
                  <span className={`font-mono text-xs font-semibold tabular-nums shrink-0 mt-1 ${theme.accentText}`}>
                    0{idx + 1}.
                  </span>
                  <span>{reason}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="text-[11px] text-[#5F737E] mt-4 pt-3 border-t border-[#0F1E26]/8">
            Informational only, not financial or legal advice.
          </p>
        </div>
      </section>

      {draftActions}
    </div>
  );
}

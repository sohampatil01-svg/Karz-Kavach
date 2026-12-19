import {
  ExternalLink,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { LenderCheckResult } from '../types/loan';

interface LenderCheckCardProps {
  lenderCheck: LenderCheckResult | null;
  isLoading: boolean;
  error: string | null;
  onRetry?: () => void;
}

function getLenderTheme(status: LenderCheckResult['status']) {
  switch (status) {
    case 'Verified':
      return {
        textPrimary: 'text-[#15803D]',
        Icon: ShieldCheck,
      };
    case 'Warning':
      return {
        textPrimary: 'text-[#B91C1C]',
        Icon: ShieldAlert,
      };
    case 'Could not verify':
      return {
        textPrimary: 'text-[#415560]',
        Icon: HelpCircle,
      };
  }
}

export function LoanCheckPanel({
  lenderCheck,
  isLoading,
  error,
  onRetry,
}: LenderCheckCardProps) {
  if (!isLoading && !error && !lenderCheck) {
    return null;
  }

  if (isLoading) {
    return (
      <section
        aria-label="Checking lender registration"
        aria-busy="true"
        className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4 animate-fade-in"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="h-4 w-28 rounded bg-[#E4ECEF] animate-pulse" />
            <div className="h-3 w-44 rounded bg-[#EFF4F6] animate-pulse" />
          </div>
          <div className="h-5 w-20 rounded bg-[#EFF4F6] animate-pulse" />
        </div>
        <div className="h-12 w-full rounded-xl bg-[#F2F6F8] animate-pulse" />
        <p className="text-xs text-[#5F737E]">
          Searching public records and RBI listings to check lender registration…
        </p>
      </section>
    );
  }

  if (error) {
    return (
      <section
        aria-label="Lender check status"
        className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 shadow-xs animate-fade-in"
      >
        <div className="flex items-start gap-3 min-w-0">
          <HelpCircle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <h3 className="font-display text-sm font-semibold text-[#78350F]">
              Lender check
            </h3>
            <p className="text-sm text-[#92400E] leading-relaxed">{error}</p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#E5C169] text-[#78350F] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#FEF3C7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        )}
      </section>
    );
  }

  if (!lenderCheck) return null;

  const theme = getLenderTheme(lenderCheck.status);
  const StatusIcon = theme.Icon;

  return (
    <section
      aria-label={`Lender check: ${lenderCheck.status}`}
      className="card-elevated rounded-2xl overflow-hidden animate-fade-in"
    >
      <div className="px-5 py-4 sm:px-6 border-b border-[#EBF0F2] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-[#0F1E26] leading-snug">
            Lender check
          </h3>
          {lenderCheck.lender_queried && (
            <p className="text-xs text-[#5F737E] mt-0.5 truncate">
              {lenderCheck.lender_queried}
              {lenderCheck.entity_type ? ` · ${lenderCheck.entity_type}` : ''}
            </p>
          )}
        </div>

        <div className={`inline-flex items-center gap-1.5 text-sm font-bold ${theme.textPrimary} shrink-0`}>
          <StatusIcon className="w-4 h-4 shrink-0" />
          <span>{lenderCheck.status}</span>
        </div>
      </div>

      <div className="px-5 py-4 sm:px-6 space-y-4">
        <p className="text-sm text-[#314A57] leading-relaxed">
          {lenderCheck.summary}
        </p>

        {lenderCheck.sources.length > 0 ? (
          <div className="pt-3 border-t border-[#EBF0F2] space-y-2">
            <p className="text-xs font-semibold text-[#5F737E]">
              Sources
            </p>
            <ul className="space-y-1.5">
              {lenderCheck.sources.map((source, idx) => (
                <li key={idx}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] text-[#0E5A71] hover:text-[#0A4354] hover:underline break-all leading-snug py-0.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>{source.title || source.url}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="pt-3 border-t border-[#EBF0F2] text-xs text-[#5F737E]">
            No verifiable web sources returned for this lookup.
          </p>
        )}
      </div>
    </section>
  );
}

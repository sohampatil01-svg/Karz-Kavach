import { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { RealCostCalculation } from '../types/loan';
import { formatCurrencyValue, formatPercentValue } from '../utils/image';

interface RealCostPanelProps {
  calculation: RealCostCalculation | null;
  isLoading: boolean;
  error: string | null;
  onRetry?: () => void;
  isCheckingLoan: boolean;
  hasCheckedLoan: boolean;
  onCheckLoan: () => void;
  showCheckButton?: boolean;
}

export function RealCostPanel({
  calculation,
  isLoading,
  error,
  onRetry,
  isCheckingLoan,
  hasCheckedLoan,
  onCheckLoan,
  showCheckButton = true,
}: RealCostPanelProps) {
  const [showCode, setShowCode] = useState(false);

  if (!isLoading && !error && !calculation) {
    return null;
  }

  if (isLoading) {
    return (
      <section
        aria-label="Calculating real loan cost"
        aria-busy="true"
        className="card-elevated rounded-2xl p-5 sm:p-6 space-y-5 animate-fade-in"
      >
        <div className="space-y-2">
          <div className="h-3.5 w-36 rounded bg-[#EBF2F4] animate-pulse" />
          <div className="h-6 w-64 rounded bg-[#E2ECEF] animate-pulse" />
        </div>
        <div className="space-y-3 pt-2">
          <div className="space-y-1.5">
            <div className="h-3 w-28 rounded bg-[#EFF4F6] animate-pulse" />
            <div className="h-6 w-2/5 rounded-lg bg-[#E4ECEF] animate-pulse" />
          </div>
          <div className="space-y-1.5">
            <div className="h-3 w-24 rounded bg-[#EFF4F6] animate-pulse" />
            <div className="h-6 w-4/5 rounded-lg bg-[#E4ECEF] animate-pulse" />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#EBF0F2]">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="space-y-2 py-1">
              <div className="h-3 w-28 rounded bg-[#EFF4F6] animate-pulse" />
              <div className="h-7 w-32 rounded bg-[#E4ECEF] animate-pulse" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 animate-fade-in"
      >
        <div className="flex items-start gap-3 min-w-0">
          <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <h3 className="font-display text-sm font-semibold text-[#7F1D1D]">
              Could not calculate real APR
            </h3>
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

  if (!calculation) return null;

  if (!calculation.computable) {
    return (
      <section
        aria-label="Real cost calculation notice"
        className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-5 sm:p-6 space-y-2 animate-fade-in"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <div className="space-y-1.5 min-w-0">
            <h3 className="font-display text-sm font-semibold text-[#78350F]">
              Not enough figures to compute true APR
            </h3>
            <p className="text-sm text-[#92400E] leading-relaxed">
              {calculation.explanation ||
                'Upload a clearer page showing the loan amount, EMI (or rate with flat/reducing type), and tenure in months.'}
            </p>
            {calculation.missing_inputs.length > 0 && (
              <p className="text-xs text-[#92400E] pt-1">
                Missing: {calculation.missing_inputs.join(' · ')}
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }

  const symbol = calculation.currency_symbol;
  const advPct = calculation.advertised_rate_percent;
  const realPct = calculation.true_apr_percent;
  const hasComparison = Boolean(calculation.comparison_line);
  const aprGap = realPct !== null && advPct !== null ? realPct - advPct : null;

  const maxBarValue = Math.max(advPct ?? 0, realPct ?? 0, 12);
  const advWidth = advPct !== null && advPct > 0 ? Math.max(6, Math.min(100, (advPct / maxBarValue) * 100)) : 0;
  const realWidth = realPct !== null && realPct > 0 ? Math.max(6, Math.min(100, (realPct / maxBarValue) * 100)) : 0;

  const realBarColor =
    realPct !== null && realPct > 50
      ? 'bg-[#DC2626]'
      : realPct !== null && realPct > 36
        ? 'bg-[#D97706]'
        : 'bg-[#15803D]';

  const realTextColor =
    realPct !== null && realPct > 50
      ? 'text-[#B91C1C]'
      : realPct !== null && realPct > 36
        ? 'text-[#B45309]'
        : 'text-[#15803D]';

  const breakdownRows: Array<{ label: string; value: string; note?: string }> = [
    {
      label: 'Loan amount',
      value: formatCurrencyValue(calculation.principal_amount, symbol),
    },
    {
      label: 'Upfront fees deducted',
      value: formatCurrencyValue(calculation.upfront_fees_total ?? 0, symbol),
    },
    {
      label: 'Net amount received',
      value: formatCurrencyValue(calculation.net_disbursed_amount, symbol),
    },
    {
      label: 'EMI used',
      value: formatCurrencyValue(calculation.emi_amount_used, symbol),
      note: calculation.emi_was_derived ? 'Derived from rate & tenure' : undefined,
    },
    {
      label: 'Tenure',
      value:
        calculation.tenure_months_used !== null
          ? `${calculation.tenure_months_used} ${calculation.tenure_months_used === 1 ? 'month' : 'months'}`
          : '—',
    },
    {
      label: 'Interest paid (above principal)',
      value: formatCurrencyValue(calculation.total_interest_paid, symbol),
    },
  ];

  if (calculation.effective_annual_rate_percent !== null) {
    breakdownRows.push({
      label: 'Effective annual rate (compounded)',
      value: formatPercentValue(calculation.effective_annual_rate_percent),
    });
  }

  return (
    <section
      aria-label="Advertised APR vs Real APR and cost breakdown"
      className="card-elevated rounded-2xl overflow-hidden animate-fade-in"
    >
      {/* APR Comparison Bar Chart */}
      <div className="px-5 py-5 sm:px-6 sm:py-6 border-b border-[#EBF0F2] space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0E5A71]">
            APR comparison
          </p>
          <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F1E26] tracking-tight tabular-nums leading-snug">
            {hasComparison
              ? calculation.comparison_line
              : `Real APR: ${formatPercentValue(realPct)}`}
          </h3>
          {aprGap !== null && Math.abs(aprGap) >= 0.05 && (
            <p className="text-xs sm:text-sm text-[#415560] tabular-nums">
              {aprGap > 0
                ? `You actually pay ${aprGap.toFixed(2)}% more per year than the advertised rate.`
                : `Real APR is ${Math.abs(aprGap).toFixed(2)}% lower per year than the stated rate.`}
            </p>
          )}
        </div>

        {/* Horizontal comparison bars */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
              <span className="font-medium text-[#314A57]">Advertised APR</span>
              <span className="font-mono font-semibold text-[#0E5A71] tabular-nums">
                {advPct !== null ? `${advPct.toFixed(2).replace(/\.00$/, '')}%` : 'Not stated'}
              </span>
            </div>
            <div className="h-7 w-full rounded-xl bg-[#EEF4F6] overflow-hidden">
              {advPct !== null ? (
                <div
                  className="h-full rounded-xl bg-[#0E5A71] transition-all duration-500 ease-out"
                  style={{ width: `${advWidth}%` }}
                  aria-hidden="true"
                />
              ) : (
                <div className="h-full flex items-center px-3 text-[11px] text-[#5F737E]">
                  No rate shown on document
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
              <span className="font-medium text-[#0F1E26]">Real APR</span>
              <span className={`font-mono font-bold tabular-nums ${realTextColor}`}>
                {formatPercentValue(realPct)}
              </span>
            </div>
            <div className="h-7 w-full rounded-xl bg-[#EEF4F6] overflow-hidden">
              <div
                className={`h-full rounded-xl ${realBarColor} transition-all duration-500 ease-out`}
                style={{ width: `${realWidth}%` }}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Three core metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EBF0F2] border-b border-[#EBF0F2] bg-[#FAFDFE]">
        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <div className="text-xs font-medium text-[#5F737E]">Total amount repaid</div>
          <div className="mt-1 font-mono text-xl sm:text-[22px] font-semibold text-[#0F1E26] tabular-nums tracking-tight">
            {formatCurrencyValue(calculation.total_amount_repaid, symbol)}
          </div>
          <div className="text-[11px] text-[#5F737E] mt-0.5 tabular-nums">
            Across {calculation.tenure_months_used ?? '—'} EMIs
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <div className="text-xs font-medium text-[#5F737E]">Total extra paid</div>
          <div className="mt-1 font-mono text-xl sm:text-[22px] font-semibold text-[#D97706] tabular-nums tracking-tight">
            {formatCurrencyValue(calculation.total_extra_paid, symbol)}
          </div>
          <div className="text-[11px] text-[#5F737E] mt-0.5">
            Interest plus upfront fees
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <div className="text-xs font-medium text-[#5F737E]">True APR</div>
          <div className={`mt-1 font-mono text-xl sm:text-[22px] font-bold tabular-nums tracking-tight ${realTextColor}`}>
            {formatPercentValue(realPct)}
          </div>
          <div className="text-[11px] text-[#5F737E] mt-0.5">
            Annualized on net amount
          </div>
        </div>
      </div>

      {/* Supporting breakdown table */}
      <div className="px-5 py-4 sm:px-6">
        <table className="w-full border-collapse text-left">
          <tbody className="divide-y divide-[#EBF0F2]">
            {breakdownRows.map((row) => (
              <tr key={row.label}>
                <td className="py-2.5 pr-4 text-xs sm:text-sm text-[#415560]">
                  <span>{row.label}</span>
                  {row.note && (
                    <span className="block text-[11px] text-[#5F737E] mt-0.5">
                      {row.note}
                    </span>
                  )}
                </td>
                <td className="py-2.5 text-right font-mono text-xs sm:text-sm font-medium text-[#0F1E26] tabular-nums whitespace-nowrap">
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Assumptions & Python transparency */}
      {(calculation.assumptions.length > 0 || calculation.execution_steps.length > 0) && (
        <div className="px-5 py-4 sm:px-6 border-t border-[#EBF0F2] bg-[#F7FAFB] space-y-3">
          {calculation.assumptions.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#314A57]">Calculation notes</p>
              <ul className="space-y-1 text-xs text-[#5F737E] leading-relaxed list-disc pl-4">
                {calculation.assumptions.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {calculation.execution_steps.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowCode((prev) => !prev)}
                className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E5A71] hover:text-[#0A4354] transition-colors cursor-pointer"
                aria-expanded={showCode}
              >
                {showCode ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                <span>{showCode ? 'Hide calculation code' : 'View calculation code'}</span>
              </button>

              {showCode && (
                <div className="mt-2 space-y-3">
                  {calculation.execution_steps.map((step, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl overflow-hidden border border-[#1E3A47] bg-[#0B1D26] text-[#E2EEF3]"
                    >
                      {step.code && (
                        <div className="p-3.5 overflow-x-auto">
                          <div className="text-[11px] font-mono text-[#8FB4C4] mb-2">
                            {step.language || 'python'}
                          </div>
                          <pre className="text-xs leading-relaxed font-mono whitespace-pre-wrap break-words">
                            <code>{step.code}</code>
                          </pre>
                        </div>
                      )}
                      {step.output && (
                        <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#08151C] overflow-x-auto">
                          <div className="text-[11px] font-mono text-[#8FB4C4] mb-1">
                            {step.isError ? 'Error output' : 'Output'}
                          </div>
                          <pre className="text-xs leading-relaxed font-mono text-[#A7F3D0] whitespace-pre-wrap break-words">
                            <code>{step.output}</code>
                          </pre>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Action bar: Check this loan button (available if user wants to run/re-run verdict & lender check) */}
      {showCheckButton && (
        <div className="px-5 py-4 sm:px-6 border-t border-[#EBF0F2] bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-xs text-[#5F737E] leading-relaxed">
            Run a fresh Safe / Risky / Predatory verdict and online lender check.
          </p>
          <button
            type="button"
            onClick={onCheckLoan}
            disabled={isCheckingLoan}
            className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#0E5A71] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#0A4354] active:scale-[0.99] transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCheckingLoan ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Checking loan…</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{hasCheckedLoan ? 'Re-check this loan' : 'Check this loan'}</span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}

import { useState } from 'react';
import { Calculator, Check, Copy, Download, Loader2 } from 'lucide-react';
import type { ExtractedLoanData } from '../types/loan';
import { LOAN_FIELDS } from '../types/loan';
import { buildCsvContent, downloadTextFile, formatFieldValue } from '../utils/image';

interface ExtractionTableProps {
  data: ExtractedLoanData | null;
  isLoading: boolean;
  isCalculating: boolean;
  hasCalculation: boolean;
  onCalculateRealCost: () => void;
}

export function ExtractionTable({
  data,
  isLoading,
  isCalculating,
  hasCalculation,
  onCalculateRealCost,
}: ExtractionTableProps) {
  const [viewMode, setViewMode] = useState<'table' | 'json'>('table');
  const [copied, setCopied] = useState(false);

  const jsonOutput = data ? JSON.stringify(data, null, 2) : '';

  const foundCount = data
    ? LOAN_FIELDS.filter((field) => formatFieldValue(field.key, data[field.key]) !== null).length
    : 0;

  const handleCopyJson = async () => {
    if (!jsonOutput) return;
    try {
      await navigator.clipboard.writeText(jsonOutput);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = jsonOutput;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadCsv = () => {
    if (!data) return;
    const csv = buildCsvContent(data);
    downloadTextFile(csv, 'karz-kavach-loan-terms.csv', 'text/csv;charset=utf-8;');
  };

  return (
    <section
      aria-label="Extracted loan terms"
      className="card-elevated rounded-2xl overflow-hidden animate-fade-in"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6 border-b border-[#EBF0F2]">
        <div className="min-w-0">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#0F1E26] leading-snug">
            Extracted loan details
          </h2>
          {isLoading ? (
            <p className="text-xs text-[#5F737E] mt-0.5">
              Scanning document terms…
            </p>
          ) : data ? (
            <p className="text-xs text-[#5F737E] mt-0.5 tabular-nums">
              {foundCount} of {LOAN_FIELDS.length} fields found
              <span aria-hidden="true" className="mx-1.5">·</span>
              Missing fields set to null
            </p>
          ) : null}
        </div>

        {!isLoading && data && (
          <div className="flex items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="Output format"
              className="inline-flex items-center p-0.5 rounded-lg bg-[#E8F1F4]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'table'}
                onClick={() => setViewMode('table')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white text-[#0E5A71] shadow-xs'
                    : 'text-[#415560] hover:text-[#0F1E26]'
                }`}
              >
                Table
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'json'}
                onClick={() => setViewMode('json')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'json'
                    ? 'bg-white text-[#0E5A71] shadow-xs'
                    : 'text-[#415560] hover:text-[#0F1E26]'
                }`}
              >
                JSON
              </button>
            </div>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="divide-y divide-[#EBF0F2]" aria-busy="true">
          {LOAN_FIELDS.slice(0, 7).map((field) => (
            <div
              key={field.key}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-3.5 sm:px-6"
            >
              <div className="space-y-1.5">
                <div className="h-3.5 w-32 rounded bg-[#E4ECEF] animate-pulse" />
                <div className="h-2.5 w-44 rounded bg-[#EFF4F6] animate-pulse" />
              </div>
              <div className="h-4 w-28 rounded bg-[#E4ECEF] animate-pulse sm:ml-auto" />
            </div>
          ))}
        </div>
      ) : data && viewMode === 'table' ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#EBF0F2] bg-[#F7FAFB]">
                <th
                  scope="col"
                  className="px-5 py-2.5 sm:px-6 text-xs font-semibold text-[#5F737E] w-[42%] sm:w-[38%]"
                >
                  Field
                </th>
                <th
                  scope="col"
                  className="px-5 py-2.5 sm:px-6 text-xs font-semibold text-[#5F737E]"
                >
                  Value
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF0F2]">
              {LOAN_FIELDS.map((field) => {
                const formatted = formatFieldValue(field.key, data[field.key]);
                return (
                  <tr
                    key={field.key}
                    className="align-top transition-colors hover:bg-[#F7FAFB]"
                  >
                    <td className="px-5 py-3.5 sm:px-6">
                      <div className="text-sm font-medium text-[#0F1E26] leading-snug">
                        {field.label}
                      </div>
                      <div className="text-[11px] font-mono text-[#5F737E] mt-0.5 break-words">
                        {field.key}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 sm:px-6">
                      {formatted !== null ? (
                        <div
                          className={`text-sm text-[#0F1E26] leading-relaxed break-words ${
                            field.isMono ? 'font-mono font-medium tabular-nums' : ''
                          } ${field.isLongText ? 'max-w-[52ch]' : ''}`}
                        >
                          {formatted}
                        </div>
                      ) : field.key === 'lender_name' ? (
                        <div className="text-sm font-medium text-[#B45309]">
                          Lender not found in document
                          <span className="font-mono text-xs text-[#7D909B] ml-2 font-normal">
                            null
                          </span>
                        </div>
                      ) : (
                        <div className="text-sm text-[#5F737E] font-mono">
                          null
                          <span className="font-sans text-xs text-[#7D909B] ml-2">
                            Not stated
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : data && viewMode === 'json' ? (
        <div className="bg-[#0B1D26] text-[#E2EEF3] px-5 py-4 sm:px-6 sm:py-5 overflow-x-auto">
          <pre className="text-xs sm:text-[13px] leading-relaxed font-mono tabular-nums whitespace-pre-wrap break-words">
            <code>{jsonOutput}</code>
          </pre>
        </div>
      ) : null}

      {!isLoading && data && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 sm:px-6 border-t border-[#EBF0F2] bg-[#F7FAFB]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyJson}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#C7D7DE] text-[#0F1E26] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#EFF5F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5 text-[#0E5A71]" />}
              <span>{copied ? 'Copied JSON' : 'Copy JSON'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#C7D7DE] text-[#0F1E26] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#EFF5F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0E5A71]" />
              <span>Export CSV</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onCalculateRealCost}
            disabled={isCalculating}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0E5A71] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#0A4354] active:scale-[0.99] transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCalculating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Calculating…</span>
              </>
            ) : (
              <>
                <Calculator className="w-4 h-4 shrink-0" />
                <span>{hasCalculation ? 'Recalculate real cost' : 'Calculate real cost'}</span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}

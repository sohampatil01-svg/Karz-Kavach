import { AlertCircle, Loader2, Square, Volume2 } from 'lucide-react';
import type { SupportedLanguage } from '../types/loan';
import { LanguageSelector } from './LanguageSelector';

interface PlainSummaryCardProps {
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  costSummary: string | null;
  isLocalizing: boolean;
  localizeError: string | null;
  isSpeaking: boolean;
  isTtsLoading: boolean;
  ttsError: string | null;
  onListen: () => void;
}

export function PlainSummaryCard({
  language,
  onLanguageChange,
  costSummary,
  isLocalizing,
  localizeError,
  isSpeaking,
  isTtsLoading,
  ttsError,
  onListen,
}: PlainSummaryCardProps) {
  return (
    <section
      aria-label="Simple summary and language"
      className="card-elevated rounded-2xl p-5 sm:p-6 space-y-4 animate-fade-in"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-[#0F1E26] leading-snug">
            Simple summary
          </h3>
          <p className="text-xs text-[#5F737E] mt-0.5">
            Exact same numbers, explained in everyday words.
          </p>
        </div>

        <LanguageSelector
          value={language}
          onChange={onLanguageChange}
          disabled={isLocalizing}
        />
      </div>

      <div className="pt-3 border-t border-[#EBF0F2] space-y-3">
        {isLocalizing ? (
          <div className="space-y-2" aria-busy="true">
            <div className="h-4 w-full rounded bg-[#EFF4F6] animate-pulse" />
            <div className="h-4 w-5/6 rounded bg-[#EFF4F6] animate-pulse" />
            <div className="h-4 w-2/3 rounded bg-[#EFF4F6] animate-pulse" />
          </div>
        ) : localizeError ? (
          <div
            role="alert"
            className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#991B1B]"
          >
            <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
            <span>{localizeError}</span>
          </div>
        ) : costSummary ? (
          <p className="text-[15px] text-[#0F1E26] leading-relaxed">
            {costSummary}
          </p>
        ) : null}

        {!isLocalizing && !localizeError && costSummary && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onListen}
              disabled={isTtsLoading}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EBF4F7] border border-[#C6DCE3] text-[#0E5A71] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#DDECF1] active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
            >
              {isTtsLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Preparing audio…</span>
                </>
              ) : isSpeaking ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>Listen</span>
                </>
              )}
            </button>
            {ttsError && (
              <span className="text-xs text-[#B91C1C]">{ttsError}</span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

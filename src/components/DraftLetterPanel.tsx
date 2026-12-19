import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileWarning,
  Loader2,
  MessageSquareText,
  RefreshCw,
} from 'lucide-react';
import { LANGUAGE_OPTIONS } from '../types/loan';
import type { DraftType, SupportedLanguage } from '../types/loan';

export interface ActiveDraftState {
  type: DraftType;
  language: SupportedLanguage;
  subject: string;
  body: string;
}

interface DraftLetterPanelProps {
  language: SupportedLanguage;
  activeDraft: ActiveDraftState | null;
  draftingType: DraftType | null;
  draftError: string | null;
  onGenerateDraft: (type: DraftType) => void;
  onDraftChange: (updated: { subject: string; body: string }) => void;
}

export function DraftLetterPanel({
  language,
  activeDraft,
  draftingType,
  draftError,
  onGenerateDraft,
  onDraftChange,
}: DraftLetterPanelProps) {
  const [copied, setCopied] = useState(false);

  const selectedLangLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.id === language)?.nativeLabel ?? 'English';
  const draftLangLabel = activeDraft
    ? LANGUAGE_OPTIONS.find((opt) => opt.id === activeDraft.language)?.nativeLabel ?? activeDraft.language
    : selectedLangLabel;

  const isLanguageMismatch = Boolean(activeDraft && activeDraft.language !== language);

  const handleCopy = async () => {
    if (!activeDraft) return;
    const textToCopy = activeDraft.subject.trim()
      ? `${activeDraft.subject.trim()}\n\n${activeDraft.body.trim()}`
      : activeDraft.body.trim();

    try {
      await navigator.clipboard.writeText(textToCopy);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = textToCopy;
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

  return (
    <div className="space-y-4">
      {/* Two action buttons right after the verdict */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <button
          type="button"
          onClick={() => onGenerateDraft('negotiation')}
          disabled={draftingType !== null}
          className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-white border border-[#C7D7DE] text-[#0F1E26] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#EBF4F7] hover:border-[#0E5A71]/40 active:scale-[0.99] transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          {draftingType === 'negotiation' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#0E5A71]" />
              <span>Drafting message…</span>
            </>
          ) : (
            <>
              <MessageSquareText className="w-4 h-4 shrink-0 text-[#0E5A71]" />
              <span>Draft negotiation message</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onGenerateDraft('complaint')}
          disabled={draftingType !== null}
          className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-white border border-[#F5B7B1] text-[#991B1B] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#FEF2F2] active:scale-[0.99] transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          {draftingType === 'complaint' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#B91C1C]" />
              <span>Drafting complaint…</span>
            </>
          ) : (
            <>
              <FileWarning className="w-4 h-4 shrink-0 text-[#B91C1C]" />
              <span>Draft complaint</span>
            </>
          )}
        </button>
      </div>

      {draftError && (
        <div
          role="alert"
          className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 flex items-start gap-2.5 text-sm text-[#991B1B]"
        >
          <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <span>{draftError}</span>
        </div>
      )}

      {activeDraft && (
        <section
          aria-label={activeDraft.type === 'negotiation' ? 'Editable negotiation message' : 'Editable RBI complaint'}
          className="card-elevated rounded-2xl overflow-hidden animate-fade-in"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-6 border-b border-[#EBF0F2] bg-[#F7FAFB]">
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold text-[#0F1E26] leading-snug">
                {activeDraft.type === 'negotiation'
                  ? 'Negotiation message to lender'
                  : 'RBI portal complaint draft'}
              </h3>
              <p className="text-xs text-[#5F737E] mt-0.5">
                Editable · {draftLangLabel}
                {isLanguageMismatch && (
                  <span> · Language changed to {selectedLangLabel}</span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onGenerateDraft(activeDraft.type)}
                disabled={draftingType !== null}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-[#C7D7DE] text-[#314A57] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#EBF4F7] hover:text-[#0F1E26] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isLanguageMismatch ? `Rewrite in ${selectedLangLabel}` : 'Regenerate'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#0E5A71] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#0A4354] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="px-4 py-4 sm:px-6 space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="draft-subject-input"
                className="block text-xs font-medium text-[#5F737E]"
              >
                Subject
              </label>
              <input
                id="draft-subject-input"
                type="text"
                value={activeDraft.subject}
                onChange={(e) =>
                  onDraftChange({ subject: e.target.value, body: activeDraft.body })
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#C7D7DE] bg-white text-sm text-[#0F1E26] focus:outline-none focus:border-[#0E5A71] focus:ring-1 focus:ring-[#0E5A71]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="draft-body-textarea"
                className="block text-xs font-medium text-[#5F737E]"
              >
                Message
              </label>
              <textarea
                id="draft-body-textarea"
                rows={10}
                value={activeDraft.body}
                onChange={(e) =>
                  onDraftChange({ subject: activeDraft.subject, body: e.target.value })
                }
                className="w-full px-3 py-2.5 rounded-lg border border-[#C7D7DE] bg-white text-sm text-[#0F1E26] leading-relaxed focus:outline-none focus:border-[#0E5A71] focus:ring-1 focus:ring-[#0E5A71] resize-y"
              />
            </div>

            <p className="text-xs text-[#5F737E] leading-relaxed">
              Review the draft and fill in any bracketed placeholders (like your name or loan account ID) before sending.
              {activeDraft.type === 'complaint' && (
                <>
                  {' '}Submit grievances online at{' '}
                  <a
                    href="https://cms.rbi.org.in"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0E5A71] font-medium hover:underline"
                  >
                    cms.rbi.org.in
                  </a>
                  .
                </>
              )}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}

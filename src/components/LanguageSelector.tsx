import { LANGUAGE_OPTIONS } from '../types/loan';
import type { SupportedLanguage } from '../types/loan';

interface LanguageSelectorProps {
  value: SupportedLanguage;
  onChange: (lang: SupportedLanguage) => void;
  disabled?: boolean;
  fullWidthOnMobile?: boolean;
}

export function LanguageSelector({
  value,
  onChange,
  disabled = false,
  fullWidthOnMobile = true,
}: LanguageSelectorProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Summary language"
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#E8F1F4] border border-[#D4E2E7] ${
        fullWidthOnMobile ? 'w-full sm:w-auto' : ''
      }`}
    >
      {LANGUAGE_OPTIONS.map((option) => {
        const isActive = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={isActive}
            disabled={disabled}
            onClick={() => onChange(option.id)}
            className={`flex-1 sm:flex-none min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              isActive
                ? 'bg-[#0E5A71] text-white shadow-xs'
                : 'text-[#314A57] hover:bg-white/70 hover:text-[#0E5A71]'
            }`}
          >
            {option.nativeLabel}
          </button>
        );
      })}
    </div>
  );
}

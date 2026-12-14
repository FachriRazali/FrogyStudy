import React from 'react';
import { Moon, Sun, Languages } from 'lucide-react';
import { useApp } from '../context/AppContext';

export interface ThemeLangToggleProps {
  variant?: 'compact' | 'full';
  className?: string;
}

/**
 * Quick Light/Dark mode + Indonesian/English toggle
 * Designed to fit seamlessly into the LIT Desk & Rail UI, mobile top bar, and Landing navbar.
 */
export function ThemeLangToggle({ variant = 'compact', className = '' }: ThemeLangToggleProps) {
  const { theme, toggleTheme, language, setLanguage } = useApp();
  const isEn = language === 'en';
  const isDark = theme === 'dark';

  if (variant === 'full') {
    return (
      <div className={`flex items-center gap-1.5 ${className}`}>
        {/* Language segmented control: ID | EN */}
        <div
          role="group"
          aria-label={isEn ? 'Switch language' : 'Ganti bahasa'}
          className="inline-flex items-center rounded-full bg-[var(--soft)] border border-[var(--line)] p-0.5 flex-1"
        >
          <button
            type="button"
            onClick={() => setLanguage('id')}
            aria-pressed={!isEn}
            className={`flex-1 min-h-[32px] px-2.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
              !isEn
                ? 'bg-[var(--surface)] text-[var(--brand)] shadow-xs'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            ID
          </button>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            aria-pressed={isEn}
            className={`flex-1 min-h-[32px] px-2.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
              isEn
                ? 'bg-[var(--surface)] text-[var(--brand)] shadow-xs'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            EN
          </button>
        </div>

        {/* Light / Dark mode button */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            isDark
              ? isEn
                ? 'Switch to light mode'
                : 'Ganti ke mode terang'
              : isEn
                ? 'Switch to dark mode'
                : 'Ganti ke mode gelap'
          }
          title={
            isDark
              ? isEn
                ? 'Light mode'
                : 'Mode terang'
              : isEn
                ? 'Dark mode'
                : 'Mode gelap'
          }
          className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-full bg-[var(--soft)] border border-[var(--line)] text-[12px] font-semibold text-[var(--ink)] hover:border-[var(--brand)]/40 transition-colors cursor-pointer shrink-0"
        >
          {isDark ? (
            <>
              <Sun className="w-3.5 h-3.5 text-[var(--action)]" />
              <span>{isEn ? 'Light' : 'Terang'}</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-[var(--brand)]" />
              <span>{isEn ? 'Dark' : 'Gelap'}</span>
            </>
          )}
        </button>
      </div>
    );
  }

  // Compact variant for top headers / mobile bar / landing navbar
  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={() => setLanguage(isEn ? 'id' : 'en')}
        aria-label={isEn ? 'Switch to Bahasa Indonesia' : 'Ganti ke Bahasa Inggris'}
        title={isEn ? 'Switch to Bahasa Indonesia' : 'Ganti ke English'}
        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[12px] font-mono font-semibold text-[var(--ink)] transition-colors cursor-pointer"
      >
        <Languages className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
        <span>{isEn ? 'EN' : 'ID'}</span>
      </button>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={
          isDark
            ? isEn
              ? 'Switch to light mode'
              : 'Ganti ke mode terang'
            : isEn
              ? 'Switch to dark mode'
              : 'Ganti ke mode gelap'
        }
        title={
          isDark
            ? isEn
              ? 'Switch to light mode'
              : 'Ganti ke mode terang'
            : isEn
              ? 'Switch to dark mode'
              : 'Ganti ke mode gelap'
        }
        className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[var(--ink)] transition-colors cursor-pointer shrink-0"
      >
        {isDark ? (
          <Sun className="w-4 h-4 text-[var(--action)]" />
        ) : (
          <Moon className="w-4 h-4 text-[var(--brand)]" />
        )}
      </button>
    </div>
  );
}

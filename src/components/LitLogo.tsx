import React from 'react';

interface LitLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  iconOnly?: boolean;
  className?: string;
}

const ICON_SIZES = {
  sm: 'w-7 h-7',
  md: 'w-8 h-8',
  lg: 'w-10 h-10',
};

const WORD_SIZES = {
  sm: 'text-[19px]',
  md: 'text-[22px]',
  lg: 'text-[28px]',
};

/**
 * LIT (Learn It) wordmark + Indigo square app mark with Coral "L" spark.
 */
export function LitLogo({
  size = 'md',
  showTagline = false,
  iconOnly = false,
  className = '',
}: LitLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className={`${ICON_SIZES[size]} rounded-[10px] shrink-0 overflow-hidden inline-flex items-center justify-center shadow-[0_1px_2px_rgba(27,26,58,0.16)]`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 40 40" className="w-full h-full" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="40" height="40" rx="10" fill="#2E2A88" />
          <path
            d="M12.5 10.5C12.5 9.395 13.395 8.5 14.5 8.5H17C18.105 8.5 19 9.395 19 10.5V25.5H27.5C28.605 25.5 29.5 26.395 29.5 27.5V29.5C29.5 30.605 28.605 31.5 27.5 31.5H14.5C13.395 31.5 12.5 30.605 12.5 29.5V10.5Z"
            fill="#FAF8F5"
          />
          <path
            d="M27.2 8.5L28.4 11.9L31.8 13.1L28.4 14.3L27.2 17.7L26 14.3L22.6 13.1L26 11.9L27.2 8.5Z"
            fill="#FF6F61"
          />
          <circle cx="28" cy="28.5" r="2.2" fill="#FF6F61" />
        </svg>
      </span>
      {!iconOnly && (
        <span className="inline-flex flex-col leading-none">
          <span
            className={`font-display ${WORD_SIZES[size]} font-bold tracking-[-0.03em] text-[var(--brand)]`}
          >
            LIT
          </span>
          {showTagline && (
            <span className="text-[11px] font-medium tracking-[0.02em] text-[var(--muted)] mt-0.5">
              learn it
            </span>
          )}
        </span>
      )}
    </span>
  );
}

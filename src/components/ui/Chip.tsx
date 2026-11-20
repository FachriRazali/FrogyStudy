import React from 'react';

export type ChipVariant = 'default' | 'active' | 'streak' | 'coin' | 'soft';

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChipVariant;
  interactive?: boolean;
  as?: 'button' | 'span';
}

const CHIP_VARIANTS: Record<ChipVariant, string> = {
  default: 'bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] hover:bg-[var(--soft)]',
  active:
    'bg-[var(--green-light)] border border-[var(--green)]/35 text-[var(--green-dark)] dark:text-[#7CE0B0]',
  streak:
    'bg-[var(--yellow-light)] border border-[var(--yellow)]/25 text-[#8A580F] dark:text-[#F6C873]',
  coin:
    'bg-[var(--pink-light)] border border-[var(--pink)]/25 text-[#A82D57] dark:text-[#FF95B8]',
  soft: 'bg-[var(--soft)] border border-[var(--line)] text-[var(--muted)]',
};

export function Chip({
  variant = 'default',
  interactive = false,
  as = 'button',
  className = '',
  children,
  type = 'button',
  ...rest
}: ChipProps) {
  const base = `inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 min-h-[36px] text-[13px] font-semibold transition-all duration-150 whitespace-nowrap tabular-nums ${CHIP_VARIANTS[variant]} ${interactive || as === 'button' ? 'cursor-pointer' : ''} ${className}`;

  if (as === 'span') {
    return (
      <span className={base} {...(rest as React.HTMLAttributes<HTMLSpanElement>)}>
        {children}
      </span>
    );
  }

  return (
    <button type={type} className={base} {...rest}>
      {children}
    </button>
  );
}

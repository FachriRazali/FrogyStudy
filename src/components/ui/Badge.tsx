import React from 'react';

export type BadgeVariant = 'neutral' | 'green' | 'yellow' | 'pink' | 'blue';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--soft)] text-[var(--muted)] border border-[var(--line)]',
  green:
    'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0] border border-[var(--green)]/20',
  yellow:
    'bg-[var(--yellow-light)] text-[#8A580F] dark:text-[#F6C873] border border-[var(--yellow)]/25',
  pink:
    'bg-[var(--pink-light)] text-[#A82D57] dark:text-[#FF95B8] border border-[var(--pink)]/25',
  blue:
    'bg-[var(--blue-light)] text-[#254F9F] dark:text-[#9BC0FF] border border-[var(--blue)]/25',
};

export function Badge({
  variant = 'neutral',
  dot = false,
  className = '',
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium leading-tight whitespace-nowrap ${BADGE_VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

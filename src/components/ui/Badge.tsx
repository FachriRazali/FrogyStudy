import React from 'react';

export type BadgeVariant = 'neutral' | 'brand' | 'action' | 'urgent' | 'success' | 'green' | 'yellow' | 'pink' | 'blue';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--soft)] text-[var(--muted)] border border-[var(--line)]',
  brand: 'bg-[var(--brand-50)] text-[var(--brand)] border border-[var(--brand)]/20',
  action: 'bg-[var(--action-50)] text-[var(--action-deep)] border border-[var(--action)]/25',
  urgent: 'bg-[var(--urgent-50)] text-[var(--urgent)] border border-[var(--urgent)]/25',
  success: 'bg-[var(--success-50)] text-[var(--success)] border border-[var(--success)]/25',
  green: 'bg-[var(--success-50)] text-[var(--success)] border border-[var(--success)]/25',
  yellow: 'bg-[var(--action-50)] text-[var(--action-deep)] border border-[var(--action)]/25',
  pink: 'bg-[var(--action-50)] text-[var(--action-deep)] border border-[var(--action)]/25',
  blue: 'bg-[var(--brand-50)] text-[var(--brand)] border border-[var(--brand)]/20',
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
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold leading-tight whitespace-nowrap ${BADGE_VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

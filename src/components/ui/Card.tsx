import React from 'react';

export type CardTone = 'default' | 'soft' | 'green' | 'yellow' | 'pink';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  hoverable?: boolean;
}

const TONE_CLASSES: Record<CardTone, string> = {
  default: 'bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow-card)]',
  soft: 'bg-[var(--soft)] border border-[var(--line)]',
  green:
    'bg-gradient-to-br from-[var(--green-light)] via-[var(--surface)] to-[var(--green-light)]/70 border border-[var(--green)]/25 shadow-[var(--shadow-card)]',
  yellow: 'bg-[var(--yellow-light)] border border-[var(--yellow)]/25',
  pink: 'bg-[var(--pink-light)] border border-[var(--pink)]/25',
};

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-7',
};

export function Card({
  tone = 'default',
  padding = 'md',
  hoverable = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-[20px] transition-all duration-150 ${TONE_CLASSES[tone]} ${PADDING_CLASSES[padding]} ${
        hoverable ? 'hover:border-[var(--green)]/45 hover:shadow-md' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

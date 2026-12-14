import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';

export type CardTone = 'default' | 'soft' | 'green' | 'yellow' | 'pink' | 'brand' | 'action' | 'urgent';

export interface CardProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'
  > {
  tone?: CardTone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  hoverable?: boolean;
}

const TONE_CLASSES: Record<CardTone, string> = {
  default: 'bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow-card)]',
  soft: 'bg-[var(--soft)] border border-[var(--line)]',
  brand: 'bg-[var(--brand-50)] border border-[var(--brand)]/20',
  action: 'bg-[var(--action-50)] border border-[var(--action)]/25',
  urgent: 'bg-[var(--urgent-50)] border border-[var(--urgent)]/25',
  green: 'bg-[var(--brand-50)] border border-[var(--brand)]/20',
  yellow: 'bg-[var(--action-50)] border border-[var(--action)]/25',
  pink: 'bg-[var(--action-50)] border border-[var(--action)]/25',
};

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({
  tone = 'default',
  padding = 'md',
  hoverable = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const reducedMotion = useReducedMotionPref();
  const isInteractive = hoverable || typeof rest.onClick === 'function';

  if (isInteractive) {
    return (
      <motion.div
        whileHover={reducedMotion ? undefined : { y: -1 }}
        whileTap={reducedMotion || typeof rest.onClick !== 'function' ? undefined : { scale: 0.99 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className={`rounded-[12px] transition-[border-color,box-shadow] duration-150 ${TONE_CLASSES[tone]} ${PADDING_CLASSES[padding]} hover:border-[var(--brand)]/40 hover:shadow-[var(--shadow-soft)] ${className}`}
        {...rest}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <div
      className={`rounded-[12px] transition-colors duration-150 ${TONE_CLASSES[tone]} ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

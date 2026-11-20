import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';

export type CardTone = 'default' | 'soft' | 'green' | 'yellow' | 'pink';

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
  const reducedMotion = useReducedMotionPref();
  const isInteractive = hoverable || typeof rest.onClick === 'function';

  if (isInteractive) {
    return (
      <motion.div
        whileHover={reducedMotion ? undefined : { y: -2 }}
        whileTap={reducedMotion || typeof rest.onClick !== 'function' ? undefined : { scale: 0.99 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className={`rounded-[20px] transition-[border-color,box-shadow] duration-150 ${TONE_CLASSES[tone]} ${PADDING_CLASSES[padding]} hover:border-[var(--green)]/45 hover:shadow-[var(--shadow-soft)] ${className}`}
        {...rest}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <div
      className={`rounded-[20px] transition-colors duration-150 ${TONE_CLASSES[tone]} ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

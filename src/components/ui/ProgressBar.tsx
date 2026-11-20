import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { EASINGS } from '../../lib/motion';

export interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: 'green' | 'yellow' | 'pink';
  height?: 'sm' | 'md' | 'lg';
  ariaLabel?: string;
  className?: string;
}

const TONE_FILL: Record<NonNullable<ProgressBarProps['tone']>, string> = {
  green: 'bg-[var(--green)]',
  yellow: 'bg-[var(--yellow)]',
  pink: 'bg-[var(--pink)]',
};

const HEIGHT_CLASSES: Record<NonNullable<ProgressBarProps['height']>, string> = {
  sm: 'h-2',
  md: 'h-2.5',
  lg: 'h-3.5',
};

export function ProgressBar({
  value,
  max = 100,
  tone = 'green',
  height = 'md',
  ariaLabel = 'Progres belajar',
  className = '',
}: ProgressBarProps) {
  const reducedMotion = useReducedMotionPref();
  const safeMax = max <= 0 ? 100 : max;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  const scale = pct / 100;

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={`w-full rounded-full bg-[var(--soft)] overflow-hidden ${HEIGHT_CLASSES[height]} ${className}`}
    >
      <motion.div
        className={`h-full w-full rounded-full origin-left ${TONE_FILL[tone]}`}
        initial={false}
        animate={{ scaleX: scale }}
        transition={reducedMotion ? { duration: 0.01 } : EASINGS.gentleSpring}
      />
    </div>
  );
}

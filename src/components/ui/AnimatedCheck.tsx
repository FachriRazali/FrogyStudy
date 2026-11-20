import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';

export interface AnimatedCheckProps {
  checked: boolean;
  className?: string;
  size?: number;
}

export function AnimatedCheck({ checked, className = '', size = 18 }: AnimatedCheckProps) {
  const reducedMotion = useReducedMotionPref();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle cx="12" cy="12" r="9.5" opacity={checked ? 1 : 0.65} />
      {checked && (
        <motion.path
          d="M8.5 12.3L10.8 14.6L15.8 9.6"
          initial={reducedMotion ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={
            reducedMotion
              ? { duration: 0.01 }
              : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }
          }
        />
      )}
    </svg>
  );
}

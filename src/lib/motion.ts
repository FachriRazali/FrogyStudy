import type { Variants, Transition } from 'motion/react';

export const DURATIONS = {
  fast: 0.15,
  base: 0.22,
  slow: 0.4,
} as const;

export const EASINGS = {
  easeOut: [0.16, 1, 0.3, 1] as const,
  standard: [0.22, 1, 0.36, 1] as const,
  spring: { type: 'spring', stiffness: 420, damping: 28 } as Transition,
  gentleSpring: { type: 'spring', stiffness: 260, damping: 24 } as Transition,
  toastSpring: { type: 'spring', stiffness: 380, damping: 28, mass: 0.85 } as Transition,
} as const;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: DURATIONS.base,
      ease: EASINGS.easeOut,
    },
  },
  exit: {
    opacity: 0,
    y: 4,
    transition: {
      duration: DURATIONS.fast,
      ease: EASINGS.easeOut,
    },
  },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      duration: DURATIONS.base,
      ease: EASINGS.easeOut,
    },
  },
  exit: {
    opacity: 0,
    transition: {
      duration: DURATIONS.fast,
      ease: EASINGS.easeOut,
    },
  },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.94 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: {
      duration: DURATIONS.base,
      ease: EASINGS.easeOut,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    transition: {
      duration: DURATIONS.fast,
      ease: EASINGS.easeOut,
    },
  },
};

export function stagger(childrenDelay = 0.05, delayChildren = 0): Variants {
  return {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: childrenDelay,
        delayChildren,
      },
    },
  };
}

import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';

export type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'soft' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ButtonProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'
  > {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

/**
 * LIT v0.2 Button system:
 * - primary: Coral (#FF6F61) with Ink (#1B1A3A) text (WCAG AA >= 4.5:1), pill radius (999px), max 1 per screen
 * - brand: Indigo (#2E2A88) secondary solid CTA
 * - secondary: Surface outline button
 */
const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--action)] hover:bg-[var(--action-hover)] text-[var(--ink-on-action)] border border-transparent shadow-[0_1px_2px_rgba(27,26,58,0.12)]',
  brand:
    'bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white dark:text-[#13122B] border border-transparent shadow-[0_1px_2px_rgba(27,26,58,0.12)]',
  secondary:
    'bg-[var(--surface)] hover:bg-[var(--brand-50)] text-[var(--ink)] border border-[var(--line)]',
  soft:
    'bg-[var(--brand-50)] hover:bg-[var(--brand-100)] text-[var(--brand)] border border-transparent',
  ghost:
    'bg-transparent hover:bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--ink)] border border-transparent',
  danger:
    'bg-[var(--urgent-50)] hover:bg-[var(--urgent)] text-[var(--urgent)] hover:text-white border border-[var(--urgent)]/25',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 py-2 text-[14px] gap-1.5',
  md: 'min-h-[44px] px-5 py-2.5 text-[14px] gap-2',
  lg: 'min-h-[48px] px-6 py-3 text-[15px] gap-2',
  xl: 'min-h-[54px] px-7 py-3.5 text-[16px] gap-2.5',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      fullWidth = false,
      leftIcon,
      rightIcon,
      className = '',
      type = 'button',
      disabled,
      children,
      ...rest
    },
    ref
  ) => {
    const reducedMotion = useReducedMotionPref();

    return (
      <motion.button
        ref={ref}
        type={type}
        disabled={disabled}
        whileTap={disabled || reducedMotion ? undefined : { scale: 0.98 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className={`inline-flex items-center justify-center rounded-full font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...rest}
      >
        {leftIcon ? <span className="shrink-0 inline-flex items-center">{leftIcon}</span> : null}
        {children}
        {rightIcon ? <span className="shrink-0 inline-flex items-center">{rightIcon}</span> : null}
      </motion.button>
    );
  }
);

Button.displayName = 'Button';

import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost';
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

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--green)] hover:bg-[var(--green-dark)] text-white border border-transparent shadow-[0_1px_2px_rgba(31,42,36,0.1)] hover:shadow-[0_4px_12px_rgba(47,158,107,0.22)]',
  secondary:
    'bg-[var(--surface)] hover:bg-[var(--soft)] text-[var(--ink)] border border-[var(--line)] shadow-[var(--shadow-card)]',
  soft:
    'bg-[var(--soft)] hover:bg-[var(--line)] text-[var(--ink)] border border-[var(--line)]',
  ghost:
    'bg-transparent hover:bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--ink)] border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-3.5 py-2 text-[14px] gap-1.5',
  md: 'min-h-[44px] px-4 py-2.5 text-[15px] gap-2',
  lg: 'min-h-[48px] px-5 py-3 text-[15px] gap-2',
  xl: 'min-h-[58px] px-7 py-3.5 text-[16px] gap-2.5',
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
        whileTap={disabled || reducedMotion ? undefined : { scale: 0.97 }}
        whileHover={
          disabled || reducedMotion || variant !== 'primary' ? undefined : { y: -1 }
        }
        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className={`inline-flex items-center justify-center rounded-[14px] font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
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

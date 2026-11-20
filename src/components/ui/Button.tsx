import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--green)] hover:bg-[var(--green-dark)] active:scale-[0.99] text-white border border-transparent shadow-[0_1px_2px_rgba(31,42,36,0.1)]',
  secondary:
    'bg-[var(--surface)] hover:bg-[var(--soft)] active:scale-[0.99] text-[var(--ink)] border border-[var(--line)] shadow-[var(--shadow-card)]',
  soft:
    'bg-[var(--soft)] hover:bg-[var(--line)] active:scale-[0.99] text-[var(--ink)] border border-[var(--line)]',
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
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        className={`inline-flex items-center justify-center rounded-[14px] font-semibold transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...rest}
      >
        {leftIcon ? <span className="shrink-0 inline-flex items-center">{leftIcon}</span> : null}
        {children}
        {rightIcon ? <span className="shrink-0 inline-flex items-center">{rightIcon}</span> : null}
      </button>
    );
  }
);

Button.displayName = 'Button';

import React, { useId } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { EASINGS } from '../../lib/motion';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  activeTone?: 'surface' | 'dark';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  activeTone = 'surface',
  size = 'md',
  fullWidth = false,
  ariaLabel = 'Pilihan tampilan',
  className = '',
}: SegmentedControlProps<T>) {
  const pillId = useId();
  const reducedMotion = useReducedMotionPref();

  return (
    <LayoutGroup id={`segmented-group-${pillId}`}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`inline-flex items-center gap-1 p-1 rounded-[14px] bg-[var(--soft)] border border-[var(--line)] ${
          fullWidth ? 'w-full' : ''
        } ${className}`}
      >
        {options.map((option) => {
          const isActive = option.value === value;
          const activeBgClass =
            activeTone === 'dark'
              ? 'bg-[var(--ink)] shadow-[var(--shadow-card)]'
              : 'bg-[var(--surface)] shadow-[var(--shadow-card)]';
          const activeTextClass =
            activeTone === 'dark' ? 'text-[var(--surface)]' : 'text-[var(--ink)]';

          return (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(option.value)}
              className={`relative inline-flex items-center justify-center gap-1.5 rounded-[10px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                size === 'sm' ? 'min-h-[36px] px-3 text-[13px]' : 'min-h-[40px] px-3.5 text-[14px]'
              } ${fullWidth ? 'flex-1' : ''} ${
                isActive ? activeTextClass : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {isActive &&
                (reducedMotion ? (
                  <span
                    className={`absolute inset-0 rounded-[10px] ${activeBgClass}`}
                    aria-hidden="true"
                  />
                ) : (
                  <motion.span
                    layoutId={`segmented-pill-${pillId}`}
                    transition={EASINGS.spring}
                    className={`absolute inset-0 rounded-[10px] ${activeBgClass}`}
                    aria-hidden="true"
                  />
                ))}
              {option.icon ? (
                <span className="relative z-10 shrink-0 inline-flex items-center">
                  {option.icon}
                </span>
              ) : null}
              <span className="relative z-10">{option.label}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

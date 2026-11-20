import React from 'react';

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
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 p-1 rounded-[14px] bg-[var(--soft)] border border-[var(--line)] ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {options.map((option) => {
        const isActive = option.value === value;
        const activeClasses =
          activeTone === 'dark'
            ? 'bg-[var(--ink)] text-[var(--surface)] shadow-[var(--shadow-card)]'
            : 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]';

        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(option.value)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] font-medium transition-all duration-150 cursor-pointer whitespace-nowrap ${
              size === 'sm' ? 'min-h-[36px] px-3 text-[13px]' : 'min-h-[40px] px-3.5 text-[14px]'
            } ${fullWidth ? 'flex-1' : ''} ${
              isActive
                ? activeClasses
                : 'text-[var(--muted)] hover:text-[var(--ink)] bg-transparent'
            }`}
          >
            {option.icon ? <span className="shrink-0 inline-flex items-center">{option.icon}</span> : null}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

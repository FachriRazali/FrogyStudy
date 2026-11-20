import React from 'react';
import { Coins, Flame } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Chip } from './Chip';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  showChips?: boolean;
  onProfileClick?: () => void;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  action,
  showChips = true,
  className = '',
}: PageHeaderProps) {
  const { user, language } = useApp();
  const streakDays = user?.streakCount || 0;
  const coins = user?.coins || 0;

  return (
    <header
      className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6 sm:mb-7 ${className}`}
    >
      <div className="min-w-0">
        <h1 className="text-[26px] sm:text-[28px] leading-[1.2] font-display font-semibold text-[var(--ink)] tracking-tight">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 text-[15px] text-[var(--muted)] leading-snug">{subtitle}</p>
        ) : null}
      </div>

      {(showChips || action) && (
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
          {showChips && (
            <>
              <Chip as="span" variant="streak" aria-label={`Streak ${streakDays} hari`}>
                <Flame className="w-4 h-4 text-[#D97706]" />
                <span>
                  {streakDays} {language === 'en' ? 'days' : 'hari'}
                </span>
              </Chip>
              <Chip as="span" variant="coin" aria-label={`${coins} koin`}>
                <Coins className="w-4 h-4 text-[var(--pink)]" />
                <span>
                  {coins.toLocaleString()} {language === 'en' ? 'coins' : 'koin'}
                </span>
              </Chip>
            </>
          )}
          {action}
        </div>
      )}
    </header>
  );
}

import React from 'react';
import { Coins, Flame } from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { useReward } from '../../context/RewardContext';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { Chip } from './Chip';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  showChips?: boolean;
  onProfileClick?: () => void;
  className?: string;
}

const STREAK_MILESTONES = [7, 30, 100];

export function PageHeader({
  title,
  subtitle,
  action,
  showChips = true,
  className = '',
}: PageHeaderProps) {
  const { user, language } = useApp();
  const { displayCoins, coinBounceKey } = useReward();
  const reducedMotion = useReducedMotionPref();

  const streakDays = user?.streakCount || 0;
  const isMilestone = STREAK_MILESTONES.includes(streakDays) || streakDays >= 7;
  const isExactMilestone = STREAK_MILESTONES.includes(streakDays);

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
              <Chip
                as="span"
                variant="streak"
                aria-label={`Streak ${streakDays} hari`}
                className={
                  isExactMilestone
                    ? 'ring-2 ring-[#F59E0B]/45 shadow-[0_0_12px_rgba(245,158,11,0.28)]'
                    : isMilestone
                      ? 'shadow-[0_0_8px_rgba(245,158,11,0.18)]'
                      : ''
                }
              >
                <motion.span
                  aria-hidden="true"
                  className="inline-flex items-center justify-center"
                  animate={
                    reducedMotion
                      ? undefined
                      : {
                          scale: isMilestone ? [1, 1.14, 0.98, 1.08, 1] : [1, 1.07, 0.98, 1],
                          rotate: [-3, 3, -2, 0],
                        }
                  }
                  transition={
                    reducedMotion
                      ? undefined
                      : {
                          duration: isMilestone ? 1.8 : 2.3,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }
                  }
                >
                  <Flame
                    className={`${
                      isMilestone ? 'w-[18px] h-[18px] text-[#EA580C]' : 'w-4 h-4 text-[#D97706]'
                    }`}
                  />
                </motion.span>
                <span>
                  {streakDays} {language === 'en' ? 'days' : 'hari'}
                </span>
              </Chip>

              <span data-reward-coin-target="true" className="inline-flex">
                <motion.span
                  key={coinBounceKey}
                  initial={
                    !reducedMotion && coinBounceKey > 0 ? { scale: 1 } : false
                  }
                  animate={
                    !reducedMotion && coinBounceKey > 0
                      ? { scale: [1, 1.14, 0.97, 1] }
                      : { scale: 1 }
                  }
                  transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-flex"
                >
                  <Chip as="span" variant="coin" aria-label={`${displayCoins} koin`}>
                    <Coins className="w-4 h-4 text-[var(--pink)]" />
                    <span className="tabular-nums">
                      {displayCoins.toLocaleString()} {language === 'en' ? 'coins' : 'koin'}
                    </span>
                  </Chip>
                </motion.span>
              </span>
            </>
          )}
          {action}
        </div>
      )}
    </header>
  );
}

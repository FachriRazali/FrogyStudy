import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { motion } from 'motion/react';
import { Coins } from 'lucide-react';
import { useApp } from './AppContext';
import { useReducedMotionPref } from './MotionPreferencesContext';
import { sfx } from '../lib/sfx';

export interface TriggerRewardInput {
  coins?: number;
  xp?: number;
  fromElement?: HTMLElement | null;
  withSmallConfetti?: boolean;
  leveledUp?: boolean;
  newLevel?: number;
}

interface FlyingCoin {
  id: string;
  startX: number;
  startY: number;
  midX: number;
  midY: number;
  endX: number;
  endY: number;
  delay: number;
  scale: number;
}

interface RewardContextValue {
  reward: (input: TriggerRewardInput) => void;
  displayCoins: number;
  coinBounceKey: number;
  xpPulseKey: number;
}

const RewardCtx = createContext<RewardContextValue | null>(null);

export function RewardProvider({ children }: { children: React.ReactNode }) {
  const { user, triggerCelebration } = useApp();
  const reducedMotion = useReducedMotionPref();

  const actualCoins = user?.coins ?? 0;
  const [displayCoins, setDisplayCoins] = useState<number>(actualCoins);
  const [coinBounceKey, setCoinBounceKey] = useState(0);
  const [xpPulseKey, setXpPulseKey] = useState(0);
  const [flyingCoins, setFlyingCoins] = useState<FlyingCoin[]>([]);

  const displayCoinsRef = useRef<number>(actualCoins);
  const pendingDelayRef = useRef<number>(0);
  const countRafRef = useRef<number | null>(null);

  useEffect(() => {
    displayCoinsRef.current = displayCoins;
  }, [displayCoins]);

  // Smooth count-up when actualCoins changes
  useEffect(() => {
    const startVal = displayCoinsRef.current;
    if (startVal === actualCoins) return;

    if (reducedMotion || actualCoins < startVal) {
      setDisplayCoins(actualCoins);
      return;
    }

    const delayMs = pendingDelayRef.current;
    pendingDelayRef.current = 0;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const duration = Math.min(620, Math.max(260, (actualCoins - startVal) * 14));
      const startTime = performance.now();
      setCoinBounceKey((k) => k + 1);

      const step = (now: number) => {
        if (cancelled) return;
        const p = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const current = Math.round(startVal + (actualCoins - startVal) * eased);
        setDisplayCoins(current);
        if (p < 1) {
          countRafRef.current = requestAnimationFrame(step);
        } else {
          setDisplayCoins(actualCoins);
        }
      };
      countRafRef.current = requestAnimationFrame(step);
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (countRafRef.current) cancelAnimationFrame(countRafRef.current);
    };
  }, [actualCoins, reducedMotion]);

  const reward = useCallback(
    ({
      coins = 0,
      xp = 0,
      fromElement,
      withSmallConfetti = false,
      leveledUp = false,
      newLevel,
    }: TriggerRewardInput) => {
      if (xp > 0) {
        setXpPulseKey((k) => k + 1);
      }

      if (coins > 0) {
        sfx.play('coin');
      }

      if (leveledUp && newLevel) {
        triggerCelebration({
          kind: 'levelUp',
          level: newLevel,
          xpGained: xp,
          coinsGained: coins,
        });
      }

      if (reducedMotion) {
        setDisplayCoins(user?.coins ?? actualCoins);
        return;
      }

      if (withSmallConfetti && typeof window !== 'undefined') {
        try {
          const rect = fromElement?.getBoundingClientRect();
          const originX = rect ? (rect.left + rect.width / 2) / window.innerWidth : 0.5;
          const originY = rect ? (rect.top + rect.height / 2) / window.innerHeight : 0.6;
          confetti({
            particleCount: 36,
            spread: 58,
            startVelocity: 26,
            scalar: 0.85,
            origin: {
              x: Math.max(0.1, Math.min(0.9, originX)),
              y: Math.max(0.15, Math.min(0.85, originY)),
            },
            colors: ['#2F9E6B', '#EC5F8C', '#F59E0B', '#3B6FD6'],
          });
        } catch {
          // Ignore confetti errors in headless mode
        }
      }

      if (coins > 0 && typeof window !== 'undefined') {
        const targetEl = document.querySelector('[data-reward-coin-target]') as HTMLElement | null;
        const fromRect = fromElement?.getBoundingClientRect();
        const targetRect = targetEl?.getBoundingClientRect();

        if (targetRect) {
          const startX = fromRect
            ? fromRect.left + fromRect.width / 2
            : window.innerWidth * 0.5;
          const startY = fromRect
            ? fromRect.top + fromRect.height / 2
            : window.innerHeight * 0.65;
          const endX = targetRect.left + targetRect.width / 2;
          const endY = targetRect.top + targetRect.height / 2;

          const count = Math.min(8, Math.max(5, Math.ceil(coins / 5)));
          const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const spawned: FlyingCoin[] = Array.from({ length: count }).map((_, i) => {
            const jitterX = (Math.random() - 0.5) * 34;
            const jitterY = (Math.random() - 0.5) * 20;
            const arcLift = 48 + Math.random() * 52;
            const sx = startX + jitterX;
            const sy = startY + jitterY;
            return {
              id: `${batchId}-${i}`,
              startX: sx,
              startY: sy,
              midX: (sx + endX) / 2 + (Math.random() - 0.5) * 70,
              midY: Math.min(sy, endY) - arcLift,
              endX,
              endY,
              delay: i * 0.045,
              scale: 0.9 + Math.random() * 0.25,
            };
          });

          pendingDelayRef.current = 420;
          setFlyingCoins((prev) => [...prev, ...spawned]);

          window.setTimeout(() => {
            setFlyingCoins((prev) => prev.filter((c) => !c.id.startsWith(batchId)));
          }, 980);
        }
      }
    },
    [reducedMotion, triggerCelebration, user?.coins, actualCoins]
  );

  return (
    <RewardCtx.Provider value={{ reward, displayCoins, coinBounceKey, xpPulseKey }}>
      {children}
      <RewardLayer coins={flyingCoins} />
    </RewardCtx.Provider>
  );
}

export function useReward(): RewardContextValue {
  const ctx = useContext(RewardCtx);
  if (!ctx) {
    throw new Error('useReward must be used within RewardProvider');
  }
  return ctx;
}

function RewardLayer({ coins }: { coins: FlyingCoin[] }) {
  if (typeof document === 'undefined' || coins.length === 0) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {coins.map((coin) => (
        <motion.div
          key={coin.id}
          initial={{
            x: coin.startX - 12,
            y: coin.startY - 12,
            scale: 0.4,
            opacity: 0,
          }}
          animate={{
            x: [coin.startX - 12, coin.midX - 12, coin.endX - 12],
            y: [coin.startY - 12, coin.midY - 12, coin.endY - 12],
            scale: [0.5, coin.scale * 1.15, 0.75],
            opacity: [0, 1, 1, 0],
          }}
          transition={{
            duration: 0.64,
            delay: coin.delay,
            times: [0, 0.48, 0.92, 1],
            ease: [0.22, 1, 0.36, 1],
          }}
          className="fixed top-0 left-0 w-6 h-6 rounded-full bg-[var(--yellow-light)] border-2 border-[#D97706] shadow-sm flex items-center justify-center text-[#B7791F] will-change-transform"
        >
          <Coins className="w-3.5 h-3.5" />
        </motion.div>
      ))}
    </div>,
    document.body
  );
}

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { MascotSpecies, resolveMascotSpecies } from '../FrogyMascot';

export type FrogyRigState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'hop'
  | 'wave'
  | 'happy'
  | 'sad'
  | 'sleep'
  | 'read'
  | 'celebrate'
  | 'love'
  | 'appear';

export interface FrogyRigProps {
  state?: FrogyRigState;
  facing?: 'left' | 'right';
  /** Normalized pupil offset in SVG user units (-2.8 to +2.8). */
  lookOffset?: { x: number; y: number };
  size?: number;
  isDragging?: boolean;
  equippedMascot?: string | null;
  equippedHat?: string | null;
  equippedGlasses?: string | null;
}

const RIG_PALETTES: Record<
  MascotSpecies,
  {
    body: string;
    head: string;
    belly: string;
    leg: string;
    foot: string;
    arm: string;
    stroke: string;
    nose: string;
    cheek: string;
  }
> = {
  frogy: {
    body: '#55C47C',
    head: '#55C47C',
    belly: '#F8F3DF',
    leg: '#3B9B5E',
    foot: '#49B671',
    arm: '#55C47C',
    stroke: '#1E5B36',
    nose: '#1E5B36',
    cheek: '#F48FB1',
  },
  neko: {
    body: '#F0A465',
    head: '#F6B176',
    belly: '#FFF6EB',
    leg: '#D88446',
    foot: '#E89B5C',
    arm: '#F0A465',
    stroke: '#5E3820',
    nose: '#FF6B9D',
    cheek: '#FF6B9D',
  },
  shiba: {
    body: '#E5A655',
    head: '#EEB466',
    belly: '#FFF7E8',
    leg: '#C78538',
    foot: '#DDA04F',
    arm: '#E5A655',
    stroke: '#523418',
    nose: '#23201E',
    cheek: '#FF7090',
  },
  usagi: {
    body: '#EEF3FA',
    head: '#F8FBFF',
    belly: '#FFFFFF',
    leg: '#D3DFEE',
    foot: '#E2ECF8',
    arm: '#EEF3FA',
    stroke: '#43536B',
    nose: '#FF70A2',
    cheek: '#FF85B0',
  },
  kuma: {
    body: '#A16E4C',
    head: '#B27C58',
    belly: '#F6E5D4',
    leg: '#7D5134',
    foot: '#966545',
    arm: '#A16E4C',
    stroke: '#422819',
    nose: '#2B1B12',
    cheek: '#FF7296',
  },
  panda: {
    body: '#EEF2F7',
    head: '#FFFFFF',
    belly: '#F8FAFD',
    leg: '#273142',
    foot: '#1E2533',
    arm: '#273142',
    stroke: '#1B2230',
    nose: '#1E2533',
    cheek: '#FF6B9A',
  },
  fukurou: {
    body: '#5D729A',
    head: '#6B82AC',
    belly: '#DCE6F7',
    leg: '#F2B24C',
    foot: '#E59D2C',
    arm: '#53678D',
    stroke: '#24314A',
    nose: '#F59E0B',
    cheek: '#FF79A3',
  },
  kitsune: {
    body: '#EB773C',
    head: '#F6884B',
    belly: '#FFF8F2',
    leg: '#C35723',
    foot: '#DF6D34',
    arm: '#EB773C',
    stroke: '#4D220D',
    nose: '#1F1B18',
    cheek: '#FF6B96',
  },
};

/**
 * Modular animated SVG Mascot rig supporting all 8 AnimalStudy species,
 * equipped hats, and glasses.
 *
 * Swapping for Rive (.riv) later:
 * 1. Install `@rive-app/react-canvas`.
 * 2. Export a Rive artboard with a State Machine named `FrogySM` accepting inputs:
 *    - `state` (number/trigger mapped from FrogyRigState)
 *    - `facing` (boolean: right = true)
 *    - `lookX` / `lookY` (number -1..1 mapped from lookOffset)
 *    - `species` / `hat` / `glasses` (string or enum inputs)
 * 3. Replace the <svg> inside this component with <RiveComponent /> while keeping
 *    the exact FrogyRigProps contract so MascotCompanion requires zero changes.
 */
export function FrogyRig({
  state = 'idle',
  facing = 'right',
  lookOffset = { x: 0, y: 0 },
  size = 76,
  isDragging = false,
  equippedMascot = null,
  equippedHat = null,
  equippedGlasses = null,
}: FrogyRigProps) {
  const reducedMotion = useReducedMotionPref();
  const [blinking, setBlinking] = useState(false);

  const species = resolveMascotSpecies(equippedMascot);
  const p = RIG_PALETTES[species];

  // Blink naturally every 2.8-5.2 seconds when awake
  useEffect(() => {
    if (reducedMotion || state === 'sleep') {
      setBlinking(false);
      return;
    }
    let timeoutId: number;
    let closeId: number;

    const schedule = () => {
      const delay = 2600 + Math.random() * 2200;
      timeoutId = window.setTimeout(() => {
        setBlinking(true);
        closeId = window.setTimeout(() => {
          setBlinking(false);
          schedule();
        }, 140);
      }, delay);
    };

    schedule();
    return () => {
      window.clearTimeout(timeoutId);
      window.clearTimeout(closeId);
    };
  }, [reducedMotion, state]);

  const px = Math.max(-2.6, Math.min(2.6, lookOffset.x));
  const py = Math.max(-2.1, Math.min(2.1, lookOffset.y));
  const effectiveState: FrogyRigState = reducedMotion ? 'idle' : state;

  const isWalking = effectiveState === 'walk';
  const isRunning = effectiveState === 'run';
  const isHopping = effectiveState === 'hop' || effectiveState === 'appear';
  const isLoving = effectiveState === 'love';
  const isCelebrating = effectiveState === 'celebrate' || effectiveState === 'happy' || isLoving;
  const isSleeping = state === 'sleep';
  const isReading = state === 'read';
  const isSad = state === 'sad';
  const isWaving = effectiveState === 'wave';

  const bodyAnim = (() => {
    if (reducedMotion) return {};
    if (isDragging) return { y: [-2, 2, -2], rotate: [-4, 4, -4], scaleY: 0.98 };
    if (isLoving)
      return {
        y: [0, -8, 0],
        scaleX: [1, 1.05, 0.97, 1],
        scaleY: [1, 0.96, 1.05, 1],
      };
    if (isCelebrating)
      return {
        y: [0, -14, 0, -7, 0],
        scaleX: [1, 0.94, 1.07, 0.97, 1],
        scaleY: [1, 1.08, 0.92, 1.04, 1],
      };
    if (isHopping)
      return { y: [0, -16, 0], scaleX: [1, 0.93, 1.08, 1], scaleY: [1, 1.1, 0.9, 1] };
    if (isRunning) return { y: [0, -6, 0], scaleX: [1.03, 0.97, 1.03], scaleY: [0.96, 1.05, 0.96] };
    if (isWalking) return { y: [0, -4, 0], scaleY: [0.97, 1.04, 0.97] };
    if (isSleeping) return { scaleY: [1, 0.96, 1], y: [0, 1.5, 0] };
    if (isSad) return { y: 2, scaleY: 0.95 };
    return { scaleY: [1, 1.045, 1], y: [0, -3.5, 0] };
  })();

  const bodyTransition = (() => {
    if (reducedMotion) return { duration: 0.01 };
    if (isLoving) return { duration: 0.6, repeat: Infinity, ease: 'easeInOut' as const };
    if (isCelebrating)
      return { duration: 0.72, repeat: Infinity, repeatDelay: 0.15, ease: 'easeInOut' as const };
    if (isHopping) return { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const };
    if (isRunning) return { duration: 0.24, repeat: Infinity, ease: 'easeInOut' as const };
    if (isWalking) return { duration: 0.36, repeat: Infinity, ease: 'easeInOut' as const };
    if (isSleeping) return { duration: 2.6, repeat: Infinity, ease: 'easeInOut' as const };
    return { duration: 2.1, repeat: Infinity, ease: 'easeInOut' as const };
  })();

  // Frog eyes sit higher on twin eye bumps; other species sit slightly lower on face
  const eyeCenterY = species === 'frogy' ? 30 : 39;
  const eyeLeftX = 43;
  const eyeRightX = 77;
  const hatAnchorY = species === 'frogy' ? 23 : 24;

  return (
    <div
      className="relative select-none"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Sleep floating Zzz */}
      {isSleeping && !reducedMotion && (
        <div className="pointer-events-none absolute -top-3 right-1 flex gap-0.5 text-[11px] font-bold text-[var(--muted)]">
          {['z', 'z', 'z'].map((ch, idx) => (
            <motion.span
              key={idx}
              initial={{ opacity: 0, y: 4, scale: 0.7 }}
              animate={{ opacity: [0, 0.9, 0], y: [4, -10 - idx * 4], scale: [0.75, 1.05, 0.9] }}
              transition={{
                duration: 2.1,
                delay: idx * 0.45,
                repeat: Infinity,
                ease: 'easeOut',
              }}
            >
              {ch}
            </motion.span>
          ))}
        </div>
      )}

      {/* Run dust puffs */}
      {isRunning && !reducedMotion && (
        <div
          className={`pointer-events-none absolute bottom-1 flex items-center gap-1 ${
            facing === 'right' ? '-left-3' : '-right-3 flex-row-reverse'
          }`}
        >
          {[0, 1].map((idx) => (
            <motion.span
              key={idx}
              animate={{
                opacity: [0.65, 0],
                scale: [0.6, 1.35],
                x: facing === 'right' ? [0, -10] : [0, 10],
              }}
              transition={{
                duration: 0.42,
                delay: idx * 0.16,
                repeat: Infinity,
                ease: 'easeOut',
              }}
              className="w-2.5 h-2.5 rounded-full bg-[var(--ink)]/15"
            />
          ))}
        </div>
      )}

      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        className="overflow-visible block"
      >
        {/* Ground shadow */}
        <motion.ellipse
          cx="60"
          cy="107"
          rx="32"
          ry="7"
          fill="#1F2A24"
          opacity={0.14}
          style={{ transformOrigin: '60px 107px' }}
          animate={
            reducedMotion
              ? { scale: 1 }
              : isHopping || isCelebrating
                ? { scaleX: [1, 0.72, 1], opacity: [0.15, 0.08, 0.15] }
                : isDragging
                  ? { scaleX: 0.55, opacity: 0.06 }
                  : { scaleX: [1, 0.92, 1], opacity: [0.15, 0.11, 0.15] }
          }
          transition={{ duration: isCelebrating ? 0.35 : 2.1, repeat: isCelebrating || !isHopping ? Infinity : 0 }}
        />

        {/* Flip horizontally based on facing direction */}
        <g transform={facing === 'left' ? 'translate(120, 0) scale(-1, 1)' : undefined}>
          {/* Main animated character body */}
          <motion.g
            style={{ transformOrigin: '60px 100px' }}
            animate={bodyAnim}
            transition={bodyTransition}
          >
            {/* Left Leg */}
            <motion.g
              style={{ transformOrigin: '38px 92px' }}
              animate={
                reducedMotion
                  ? {}
                  : isDragging
                    ? { rotate: [-14, 14, -14] }
                    : isRunning
                      ? { rotate: [-24, 24, -24] }
                      : isWalking
                        ? { rotate: [-14, 14, -14] }
                        : isHopping || isCelebrating
                          ? { rotate: 16, y: 2 }
                          : { rotate: 0 }
              }
              transition={{
                duration: isRunning ? 0.24 : isWalking ? 0.36 : 0.28,
                repeat: isDragging || isRunning || isWalking ? Infinity : 0,
                ease: 'easeInOut',
              }}
            >
              <ellipse cx="36" cy="96" rx="11" ry="7" fill={p.leg} stroke={p.stroke} strokeWidth="2.4" />
              <ellipse cx="31" cy="101" rx="9" ry="4.5" fill={p.foot} stroke={p.stroke} strokeWidth="2.1" />
            </motion.g>

            {/* Right Leg */}
            <motion.g
              style={{ transformOrigin: '82px 92px' }}
              animate={
                reducedMotion
                  ? {}
                  : isDragging
                    ? { rotate: [14, -14, 14] }
                    : isRunning
                      ? { rotate: [24, -24, 24] }
                      : isWalking
                        ? { rotate: [14, -14, 14] }
                        : isHopping || isCelebrating
                          ? { rotate: -16, y: 2 }
                          : { rotate: 0 }
              }
              transition={{
                duration: isRunning ? 0.24 : isWalking ? 0.36 : 0.28,
                repeat: isDragging || isRunning || isWalking ? Infinity : 0,
                ease: 'easeInOut',
              }}
            >
              <ellipse cx="84" cy="96" rx="11" ry="7" fill={p.leg} stroke={p.stroke} strokeWidth="2.4" />
              <ellipse cx="89" cy="101" rx="9" ry="4.5" fill={p.foot} stroke={p.stroke} strokeWidth="2.1" />
            </motion.g>

            {/* Torso */}
            <ellipse
              cx="60"
              cy="75"
              rx="33"
              ry="27"
              fill={p.body}
              stroke={p.stroke}
              strokeWidth="2.6"
            />

            {/* Cream / Soft Belly */}
            <ellipse cx="60" cy="80" rx="22" ry="17" fill={p.belly} />

            {/* Owl chest feathers */}
            {species === 'fukurou' && (
              <g stroke="#8CA4CE" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.7">
                <path d="M50 75 Q54 79 58 75" />
                <path d="M62 75 Q66 79 70 75" />
                <path d="M56 83 Q60 87 64 83" />
              </g>
            )}

            {/* Left Arm */}
            <motion.g
              style={{ transformOrigin: '29px 69px' }}
              animate={
                reducedMotion
                  ? {}
                  : isCelebrating
                    ? { rotate: [-42, -72, -42] }
                    : isReading
                      ? { rotate: 24, x: 4 }
                      : isRunning
                        ? { rotate: [-28, 28, -28] }
                        : isWalking
                          ? { rotate: [-14, 14, -14] }
                          : { rotate: [0, -5, 0] }
              }
              transition={{
                duration: isCelebrating ? 0.5 : isRunning ? 0.24 : isWalking ? 0.36 : 2.1,
                repeat: isCelebrating || isRunning || isWalking || !isReading ? Infinity : 0,
                ease: 'easeInOut',
              }}
            >
              <path
                d="M 28 68 C 16 71 14 82 22 86 C 28 89 33 82 32 74 Z"
                fill={p.arm}
                stroke={p.stroke}
                strokeWidth="2.4"
              />
            </motion.g>

            {/* Right Arm (waves when state === 'wave') */}
            <motion.g
              style={{ transformOrigin: '91px 69px' }}
              animate={
                reducedMotion
                  ? {}
                  : isWaving
                    ? { rotate: [-55, -18, -58, -18, -50] }
                    : isCelebrating
                      ? { rotate: [42, 72, 42] }
                      : isReading
                        ? { rotate: -24, x: -4 }
                        : isRunning
                          ? { rotate: [28, -28, 28] }
                          : isWalking
                            ? { rotate: [14, -14, 14] }
                            : { rotate: [0, 5, 0] }
              }
              transition={{
                duration: isWaving ? 0.7 : isCelebrating ? 0.5 : isRunning ? 0.24 : isWalking ? 0.36 : 2.1,
                repeat: isWaving || isCelebrating || isRunning || isWalking || !isReading ? Infinity : 0,
                ease: 'easeInOut',
              }}
            >
              <path
                d="M 92 68 C 104 71 106 82 98 86 C 92 89 87 82 88 74 Z"
                fill={p.arm}
                stroke={p.stroke}
                strokeWidth="2.4"
              />
            </motion.g>

            {/* Head Group */}
            <motion.g
              style={{ transformOrigin: '60px 54px' }}
              animate={
                reducedMotion
                  ? {}
                  : isReading
                    ? { rotate: 4, y: 2 }
                    : isSad
                      ? { rotate: -5, y: 3 }
                      : { rotate: [0, 1.2, 0, -1.2, 0], y: 0 }
              }
              transition={{ duration: 3.4, repeat: !isReading && !isSad ? Infinity : 0, ease: 'easeInOut' }}
            >
              {/* Species Ears Behind Head */}
              {species === 'neko' && (
                <g>
                  <polygon points="29,42 32,14 52,29" fill={p.head} stroke={p.stroke} strokeWidth="2.4" strokeLinejoin="round" />
                  <polygon points="91,42 88,14 68,29" fill={p.head} stroke={p.stroke} strokeWidth="2.4" strokeLinejoin="round" />
                  <polygon points="34,38 36,21 48,30" fill="#FF9EBD" />
                  <polygon points="86,38 84,21 72,30" fill="#FF9EBD" />
                </g>
              )}

              {species === 'shiba' && (
                <g>
                  <polygon points="30,42 31,15 51,29" fill={p.head} stroke={p.stroke} strokeWidth="2.4" strokeLinejoin="round" />
                  <polygon points="90,42 89,15 69,29" fill={p.head} stroke={p.stroke} strokeWidth="2.4" strokeLinejoin="round" />
                  <polygon points="35,38 36,22 47,30" fill="#FFF3DC" />
                  <polygon points="85,38 84,22 73,30" fill="#FFF3DC" />
                </g>
              )}

              {species === 'usagi' && (
                <g>
                  <ellipse cx="42" cy="18" rx="8.5" ry="18" transform="rotate(-10 42 18)" fill={p.head} stroke={p.stroke} strokeWidth="2.2" />
                  <ellipse cx="78" cy="18" rx="8.5" ry="18" transform="rotate(10 78 18)" fill={p.head} stroke={p.stroke} strokeWidth="2.2" />
                  <ellipse cx="42" cy="19" rx="4.5" ry="12" transform="rotate(-10 42 19)" fill="#FFB3CE" />
                  <ellipse cx="78" cy="19" rx="4.5" ry="12" transform="rotate(10 78 19)" fill="#FFB3CE" />
                </g>
              )}

              {species === 'kuma' && (
                <g>
                  <circle cx="35" cy="27" r="11" fill={p.head} stroke={p.stroke} strokeWidth="2.3" />
                  <circle cx="85" cy="27" r="11" fill={p.head} stroke={p.stroke} strokeWidth="2.3" />
                  <circle cx="35" cy="27" r="5.8" fill="#F2D4BA" />
                  <circle cx="85" cy="27" r="5.8" fill="#F2D4BA" />
                </g>
              )}

              {species === 'panda' && (
                <g>
                  <circle cx="34" cy="26" r="11" fill="#232B3A" stroke={p.stroke} strokeWidth="2" />
                  <circle cx="86" cy="26" r="11" fill="#232B3A" stroke={p.stroke} strokeWidth="2" />
                </g>
              )}

              {species === 'fukurou' && (
                <g>
                  <polygon points="28,35 26,14 47,26" fill="#46587C" stroke={p.stroke} strokeWidth="2" strokeLinejoin="round" />
                  <polygon points="92,35 94,14 73,26" fill="#46587C" stroke={p.stroke} strokeWidth="2" strokeLinejoin="round" />
                </g>
              )}

              {species === 'kitsune' && (
                <g>
                  <polygon points="28,42 29,12 52,29" fill={p.head} stroke={p.stroke} strokeWidth="2.3" strokeLinejoin="round" />
                  <polygon points="92,42 91,12 68,29" fill={p.head} stroke={p.stroke} strokeWidth="2.3" strokeLinejoin="round" />
                  <polygon points="29,12 37,22 30,26" fill="#FFF7F0" />
                  <polygon points="91,12 83,22 90,26" fill="#FFF7F0" />
                  <polygon points="34,37 35,23 47,30" fill="#2B221E" opacity="0.82" />
                  <polygon points="86,37 85,23 73,30" fill="#2B221E" opacity="0.82" />
                </g>
              )}

              {/* Head Base */}
              <ellipse
                cx="60"
                cy="48"
                rx="31"
                ry="24"
                fill={p.head}
                stroke={p.stroke}
                strokeWidth="2.6"
              />

              {/* Species Facial Markings */}
              {species === 'shiba' && (
                <>
                  <ellipse cx="47" cy="55" rx="12" ry="10" fill="#FFF7E8" />
                  <ellipse cx="73" cy="55" rx="12" ry="10" fill="#FFF7E8" />
                  <ellipse cx="60" cy="57" rx="16" ry="9" fill="#FFF7E8" />
                  <ellipse cx="44" cy="29" rx="3.4" ry="1.8" fill="#FFF7E8" />
                  <ellipse cx="76" cy="29" rx="3.4" ry="1.8" fill="#FFF7E8" />
                </>
              )}

              {species === 'kitsune' && (
                <path
                  d="M 29 50 Q 46 47 60 56 Q 74 47 91 50 Q 87 70 60 72 Q 33 70 29 50 Z"
                  fill="#FFF8F2"
                />
              )}

              {species === 'kuma' && (
                <ellipse cx="60" cy="53" rx="13" ry="9.5" fill="#F5E2CE" />
              )}

              {species === 'neko' && (
                <g stroke="#CE7534" strokeWidth="2.2" strokeLinecap="round" opacity="0.72">
                  <line x1="56" y1="27" x2="56" y2="33" />
                  <line x1="60" y1="26" x2="60" y2="34" />
                  <line x1="64" y1="27" x2="64" y2="33" />
                </g>
              )}

              {species === 'panda' && (
                <g>
                  <ellipse cx="43" cy="40" rx="10.5" ry="9" transform="rotate(-14 43 40)" fill="#232B3A" />
                  <ellipse cx="77" cy="40" rx="10.5" ry="9" transform="rotate(14 77 40)" fill="#232B3A" />
                </g>
              )}

              {species === 'fukurou' && (
                <g>
                  <circle cx="43" cy="40" r="12.5" fill="#DCE6F7" />
                  <circle cx="77" cy="40" r="12.5" fill="#DCE6F7" />
                </g>
              )}

              {/* Frog Raised Eye Bumps */}
              {species === 'frogy' && (
                <>
                  <circle cx="43" cy="30" r="12" fill={p.head} stroke={p.stroke} strokeWidth="2.6" />
                  <circle cx="77" cy="30" r="12" fill={p.head} stroke={p.stroke} strokeWidth="2.6" />
                  <ellipse cx="60" cy="44" rx="26" ry="15" fill={p.head} />
                </>
              )}

              {/* Cheek Blush */}
              <ellipse
                cx="36"
                cy="52"
                rx={isLoving ? 7 : 5.5}
                ry={isLoving ? 4.2 : 3.2}
                fill={p.cheek}
                opacity={isLoving ? 0.9 : 0.68}
              />
              <ellipse
                cx="84"
                cy="52"
                rx={isLoving ? 7 : 5.5}
                ry={isLoving ? 4.2 : 3.2}
                fill={p.cheek}
                opacity={isLoving ? 0.9 : 0.68}
              />

              {/* Cute floating cheek hearts during 'love' */}
              {isLoving && (
                <g fill="#FF5C8D">
                  <path d="M 18 39 C 18 36 14 35 14 38 C 14 41 18 44 18 44 C 18 44 22 41 22 38 C 22 35 18 36 18 39 Z" />
                  <path d="M 102 39 C 102 36 98 35 98 38 C 98 41 102 44 102 44 C 102 44 106 41 106 38 C 106 35 102 36 102 39 Z" />
                </g>
              )}

              {/* Left Eye */}
              <g>
                <circle
                  cx={eyeLeftX}
                  cy={eyeCenterY}
                  r={species === 'frogy' ? 8.6 : 7.6}
                  fill="#FFFFFF"
                  stroke={species === 'frogy' ? p.stroke : 'none'}
                  strokeWidth="2"
                />
                {isSleeping || blinking ? (
                  <path
                    d={`M ${eyeLeftX - 6.5} ${eyeCenterY + 0.5} Q ${eyeLeftX} ${eyeCenterY + 5} ${eyeLeftX + 6.5} ${eyeCenterY + 0.5}`}
                    fill="none"
                    stroke={p.stroke}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                ) : isCelebrating ? (
                  <path
                    d={`M ${eyeLeftX - 6} ${eyeCenterY + 2} Q ${eyeLeftX} ${eyeCenterY - 6} ${eyeLeftX + 6} ${eyeCenterY + 2}`}
                    fill="none"
                    stroke={p.stroke}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                ) : (
                  <motion.g
                    animate={{ x: px, y: py }}
                    transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                  >
                    <circle cx={eyeLeftX} cy={eyeCenterY} r="4.3" fill="#1F2A24" />
                    <circle cx={eyeLeftX + 1.8} cy={eyeCenterY - 1.8} r="1.5" fill="#FFFFFF" />
                  </motion.g>
                )}
              </g>

              {/* Right Eye */}
              <g>
                <circle
                  cx={eyeRightX}
                  cy={eyeCenterY}
                  r={species === 'frogy' ? 8.6 : 7.6}
                  fill="#FFFFFF"
                  stroke={species === 'frogy' ? p.stroke : 'none'}
                  strokeWidth="2"
                />
                {isSleeping || blinking ? (
                  <path
                    d={`M ${eyeRightX - 6.5} ${eyeCenterY + 0.5} Q ${eyeRightX} ${eyeCenterY + 5} ${eyeRightX + 6.5} ${eyeCenterY + 0.5}`}
                    fill="none"
                    stroke={p.stroke}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                ) : isCelebrating ? (
                  <path
                    d={`M ${eyeRightX - 6} ${eyeCenterY + 2} Q ${eyeRightX} ${eyeCenterY - 6} ${eyeRightX + 6} ${eyeCenterY + 2}`}
                    fill="none"
                    stroke={p.stroke}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                ) : (
                  <motion.g
                    animate={{ x: px, y: py }}
                    transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                  >
                    <circle cx={eyeRightX} cy={eyeCenterY} r="4.3" fill="#1F2A24" />
                    <circle cx={eyeRightX + 1.8} cy={eyeCenterY - 1.8} r="1.5" fill="#FFFFFF" />
                  </motion.g>
                )}
              </g>

              {/* Nose / Beak */}
              {species === 'frogy' ? null : species === 'fukurou' ? (
                <polygon
                  points="56,47 64,47 60,54"
                  fill={p.nose}
                  stroke="#B45309"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              ) : (
                <ellipse cx="60" cy="49" rx="3.4" ry="2.4" fill={p.nose} />
              )}

              {/* Whiskers for cat/bunny/fox */}
              {(species === 'neko' || species === 'usagi' || species === 'kitsune') && (
                <g stroke={p.stroke} strokeWidth="1.5" strokeLinecap="round" opacity="0.5">
                  <line x1="25" y1="50" x2="35" y2="52" />
                  <line x1="24" y1="56" x2="34" y2="56" />
                  <line x1="95" y1="50" x2="85" y2="52" />
                  <line x1="96" y1="56" x2="86" y2="56" />
                </g>
              )}

              {/* Glasses Accessories (supports Shop slugs + legacy aliases) */}
              {(equippedGlasses === 'kacamata-bulat' ||
                equippedGlasses === 'reading-glasses') && (
                <g stroke="#2C2623" strokeWidth="2.2" fill="rgba(255,255,255,0.22)">
                  <circle cx={eyeLeftX} cy={eyeCenterY} r="9.6" />
                  <circle cx={eyeRightX} cy={eyeCenterY} r="9.6" />
                  <path d={`M ${eyeLeftX + 9.6} ${eyeCenterY} Q 60 ${eyeCenterY - 3} ${eyeRightX - 9.6} ${eyeCenterY}`} fill="none" />
                </g>
              )}

              {equippedGlasses === 'kacamata-bintang' && (
                <g>
                  <polygon
                    points={`${eyeLeftX},${eyeCenterY - 12} ${eyeLeftX + 3},${eyeCenterY - 4} ${eyeLeftX + 11},${eyeCenterY - 3} ${eyeLeftX + 5},${eyeCenterY + 2} ${eyeLeftX + 7},${eyeCenterY + 10} ${eyeLeftX},${eyeCenterY + 6} ${eyeLeftX - 7},${eyeCenterY + 10} ${eyeLeftX - 5},${eyeCenterY + 2} ${eyeLeftX - 11},${eyeCenterY - 3} ${eyeLeftX - 3},${eyeCenterY - 4}`}
                    fill="rgba(255, 64, 129, 0.25)"
                    stroke="#FF4081"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <polygon
                    points={`${eyeRightX},${eyeCenterY - 12} ${eyeRightX + 3},${eyeCenterY - 4} ${eyeRightX + 11},${eyeCenterY - 3} ${eyeRightX + 5},${eyeCenterY + 2} ${eyeRightX + 7},${eyeCenterY + 10} ${eyeRightX},${eyeCenterY + 6} ${eyeRightX - 7},${eyeCenterY + 10} ${eyeRightX - 5},${eyeCenterY + 2} ${eyeRightX - 11},${eyeCenterY - 3} ${eyeRightX - 3},${eyeCenterY - 4}`}
                    fill="rgba(255, 64, 129, 0.25)"
                    stroke="#FF4081"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <line x1={eyeLeftX + 9} y1={eyeCenterY - 1} x2={eyeRightX - 9} y2={eyeCenterY - 1} stroke="#FF4081" strokeWidth="2.2" />
                </g>
              )}

              {equippedGlasses === 'kacamata-pixel' && (
                <g>
                  <rect x={eyeLeftX - 11} y={eyeCenterY - 5} width="22" height="10" fill="#0a192f" />
                  <rect x={eyeRightX - 11} y={eyeCenterY - 5} width="22" height="10" fill="#0a192f" />
                  <rect x={eyeLeftX + 11} y={eyeCenterY - 3} width={eyeRightX - eyeLeftX - 22} height="4" fill="#0a192f" />
                  <rect x={eyeLeftX - 7} y={eyeCenterY - 3} width="4" height="2.5" fill="#64ffda" />
                  <rect x={eyeLeftX - 2} y={eyeCenterY} width="4" height="2.5" fill="#FFFFFF" />
                  <rect x={eyeRightX - 7} y={eyeCenterY - 3} width="4" height="2.5" fill="#64ffda" />
                  <rect x={eyeRightX - 2} y={eyeCenterY} width="4" height="2.5" fill="#FFFFFF" />
                </g>
              )}

              {/* Mouth */}
              {isCelebrating ? (
                <path
                  d="M 49 54 Q 60 66 71 54 Z"
                  fill="#EC5F8C"
                  stroke={p.stroke}
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
              ) : isSad ? (
                <path
                  d="M 51 60 Q 60 53 69 60"
                  fill="none"
                  stroke={p.stroke}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              ) : isSleeping ? (
                <circle cx="60" cy="56" r="2.4" fill={p.stroke} />
              ) : species === 'neko' || species === 'usagi' || species === 'shiba' ? (
                <path
                  d="M 51 54 Q 55.5 60 60 54 Q 64.5 60 69 54"
                  fill="none"
                  stroke={p.stroke}
                  strokeWidth="2.3"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M 49 54 Q 60 62 71 54"
                  fill="none"
                  stroke={p.stroke}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              )}

              {/* Hat Accessories (supports all 5 Shop slugs + legacy aliases) */}
              {(equippedHat === 'pita-pink' || equippedHat === 'ribbon-bow') && (
                <g transform={`translate(60, ${hatAnchorY})`}>
                  <path d="M 0 2 C -6 -7 -16 -7 -14 2 C -12 9 -3 6 0 2 Z" fill="#FF4081" stroke="#9F2C52" strokeWidth="1.4" />
                  <path d="M 0 2 C 6 -7 16 -7 14 2 C 12 9 3 6 0 2 Z" fill="#FF4081" stroke="#9F2C52" strokeWidth="1.4" />
                  <circle cx="0" cy="2" r="3.6" fill="#D81B60" />
                </g>
              )}

              {(equippedHat === 'topi-wisuda' || equippedHat === 'graduation-cap') && (
                <g transform={`translate(60, ${hatAnchorY - 4})`}>
                  <polygon points="0,-11 26,-2 0,7 -26,-2" fill="#172a45" stroke="#0a192f" strokeWidth="1.6" />
                  <path d="M -12 3 L -12 10 Q 0 14 12 10 L 12 3 Z" fill="#233554" />
                  <path d="M 0 -2 L 20 3 L 20 13" stroke="#FF4081" strokeWidth="2" strokeLinecap="round" fill="none" />
                  <circle cx="20" cy="14" r="2.6" fill="#FF4081" />
                </g>
              )}

              {equippedHat === 'mahkota-pink' && (
                <g transform={`translate(60, ${hatAnchorY - 2})`}>
                  <path
                    d="M -16 7 L -18 -8 L -7 0 L 0 -12 L 7 0 L 18 -8 L 16 7 Z"
                    fill="#F7C948"
                    stroke="#C9961A"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <circle cx="0" cy="-1" r="2.6" fill="#FF4081" />
                  <circle cx="-10" cy="3" r="1.9" fill="#FF4081" />
                  <circle cx="10" cy="3" r="1.9" fill="#FF4081" />
                </g>
              )}

              {equippedHat === 'headphone-lofi' && (
                <g>
                  <path
                    d="M 27 46 C 27 14 93 14 93 46"
                    stroke="#0a192f"
                    strokeWidth="5"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <path
                    d="M 33 25 C 48 14 72 14 87 25"
                    stroke="#64ffda"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <rect x="21" y="40" width="10" height="18" rx="5" fill="#FF4081" stroke="#0a192f" strokeWidth="1.8" />
                  <rect x="89" y="40" width="10" height="18" rx="5" fill="#FF4081" stroke="#0a192f" strokeWidth="1.8" />
                </g>
              )}

              {equippedHat === 'baret-seni' && (
                <g transform={`translate(60, ${hatAnchorY - 2})`}>
                  <ellipse cx="-1" cy="1" rx="22" ry="9" transform="rotate(-10)" fill="#FF4081" stroke="#C2185B" strokeWidth="1.6" />
                  <path d="M -2 -8 Q 0 -13 4 -10" stroke="#C2185B" strokeWidth="2.2" strokeLinecap="round" fill="none" />
                </g>
              )}
            </motion.g>

            {/* Study Book Prop when state === 'read' */}
            {isReading && (
              <g transform="translate(36, 74)">
                <path
                  d="M 2 5 Q 13 0 24 5 L 24 22 Q 13 17 2 22 Z"
                  fill="#FFFFFF"
                  stroke={p.stroke}
                  strokeWidth="2"
                />
                <path
                  d="M 46 5 Q 35 0 24 5 L 24 22 Q 35 17 46 22 Z"
                  fill="#FFF8EB"
                  stroke={p.stroke}
                  strokeWidth="2"
                />
                <line x1="7" y1="10" x2="19" y2="9" stroke="#2F9E6B" strokeWidth="1.8" strokeLinecap="round" />
                <line x1="7" y1="14" x2="18" y2="13" stroke="#9FB3A4" strokeWidth="1.6" strokeLinecap="round" />
                <line x1="29" y1="9" x2="41" y2="10" stroke="#9FB3A4" strokeWidth="1.6" strokeLinecap="round" />
                <line x1="29" y1="13" x2="39" y2="14" stroke="#9FB3A4" strokeWidth="1.6" strokeLinecap="round" />
              </g>
            )}
          </motion.g>
        </g>
      </svg>
    </div>
  );
}

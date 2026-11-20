import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { sfx } from '../../lib/sfx';

export interface SplitWord {
  word: string;
  chars: string[];
}

/** Splits text into non-breaking words and individual characters for safe inline-block wrapping. */
export function splitText(text: string): SplitWord[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({
      word,
      chars: Array.from(word),
    }));
}

function useFontsReadyGate(): boolean {
  const [ready, setReady] = useState<boolean>(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return true;
    return document.fonts.status === 'loaded';
  });

  useEffect(() => {
    if (ready || typeof document === 'undefined' || !('fonts' in document)) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) setReady(true);
    }, 120);
    document.fonts.ready
      .then(() => {
        if (active) setReady(true);
      })
      .catch(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [ready]);

  return ready;
}

/* ============================================================================ */
/* VARIANT 1: HERO TEXT ANIMATION                                               */
/* ============================================================================ */
interface HeroAnimatedTextProps {
  variant: 'hero';
  fullText: string;
  highlightPhrase: string;
  calmPhrase: string;
  className?: string;
}

/* ============================================================================ */
/* VARIANT 2: LETTER-ASSEMBLE PREVIEW HEADLINE                                  */
/* ============================================================================ */
interface AssembleAnimatedTextProps {
  variant: 'assemble';
  fullText: string;
  assemblePhrase: string;
  restPhrase: string;
  shineWord: string;
  className?: string;
}

/* ============================================================================ */
/* VARIANT 3: STICKER-STAMP TESTIMONIALS HEADLINE                               */
/* ============================================================================ */
interface StickersAnimatedTextProps {
  variant: 'stickers';
  fullText: string;
  introPhrase: string;
  stickers: string[];
  className?: string;
}

export type AnimatedTextProps =
  | HeroAnimatedTextProps
  | AssembleAnimatedTextProps
  | StickersAnimatedTextProps;

export function AnimatedText(props: AnimatedTextProps) {
  const reducedMotion = useReducedMotionPref();
  const fontsReady = useFontsReadyGate();

  if (props.variant === 'hero') {
    return <HeroText {...props} reducedMotion={reducedMotion} fontsReady={fontsReady} />;
  }
  if (props.variant === 'assemble') {
    return <AssembleText {...props} reducedMotion={reducedMotion} fontsReady={fontsReady} />;
  }
  return <StickersText {...props} reducedMotion={reducedMotion} fontsReady={fontsReady} />;
}

/* ---------------------------------------------------------------------------- */
/* Hero implementation                                                          */
/* ---------------------------------------------------------------------------- */
function HeroText({
  fullText,
  highlightPhrase,
  calmPhrase,
  className = '',
  reducedMotion,
  fontsReady,
}: HeroAnimatedTextProps & { reducedMotion: boolean; fontsReady: boolean }) {
  const segments = useMemo(() => {
    const hiIdx = fullText.indexOf(highlightPhrase);
    const calmIdx = fullText.indexOf(calmPhrase);
    if (hiIdx === -1 || calmIdx === -1) {
      return [{ type: 'normal' as const, text: fullText }];
    }

    const items: Array<{ type: 'normal' | 'highlight' | 'calm'; text: string }> = [];
    const points = [
      { idx: hiIdx, len: highlightPhrase.length, type: 'highlight' as const },
      { idx: calmIdx, len: calmPhrase.length, type: 'calm' as const },
    ].sort((a, b) => a.idx - b.idx);

    let cursor = 0;
    for (const p of points) {
      if (p.idx > cursor) {
        items.push({ type: 'normal', text: fullText.slice(cursor, p.idx) });
      }
      items.push({ type: p.type, text: fullText.slice(p.idx, p.idx + p.len) });
      cursor = p.idx + p.len;
    }
    if (cursor < fullText.length) {
      items.push({ type: 'normal', text: fullText.slice(cursor) });
    }
    return items;
  }, [fullText, highlightPhrase, calmPhrase]);

  if (reducedMotion) {
    return (
      <span aria-label={fullText} className={className}>
        {segments.map((seg, i) => {
          if (seg.type === 'highlight') {
            return (
              <span key={i} className="relative inline-block px-1.5 rounded-md bg-[#FFE3A3]/85">
                {seg.text}
              </span>
            );
          }
          if (seg.type === 'calm') {
            return (
              <span key={i} className="relative inline-block text-[var(--green)]">
                {seg.text}
              </span>
            );
          }
          return <span key={i}>{seg.text}</span>;
        })}
      </span>
    );
  }

  let runningWordIndex = 0;

  return (
    <span aria-label={fullText} className={`inline-block ${className}`}>
      <span aria-hidden="true">
        {segments.map((seg, segIdx) => {
          const words = splitText(seg.text);
          const leadingSpace = /^\s/.test(seg.text);
          const trailingSpace = /\s$/.test(seg.text);

          if (seg.type === 'highlight') {
            const phraseStartDelay = runningWordIndex * 0.06;
            const phraseElements = words.map((w, wi) => {
              const delay = runningWordIndex * 0.06;
              runningWordIndex += 1;
              return (
                <React.Fragment key={`${segIdx}-${wi}`}>
                  <motion.span
                    initial={{ opacity: 0, y: 22, filter: 'blur(8px)' }}
                    animate={
                      fontsReady
                        ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                        : { opacity: 0, y: 22, filter: 'blur(8px)' }
                    }
                    transition={{ duration: 0.44, delay, ease: [0.16, 1, 0.3, 1] }}
                    className="inline-block whitespace-nowrap relative z-10"
                  >
                    {w.word}
                  </motion.span>
                  {wi < words.length - 1 ? ' ' : ''}
                </React.Fragment>
              );
            });

            return (
              <React.Fragment key={segIdx}>
                {leadingSpace ? ' ' : ''}
                <span className="relative inline-block px-1.5 mx-0.5 align-baseline">
                  <motion.span
                    initial={{ clipPath: 'inset(0 100% 0 0)', opacity: 0.85 }}
                    animate={
                      fontsReady
                        ? {
                            clipPath: 'inset(0 0% 0 0)',
                            opacity: [0.85, 1, 0.85],
                          }
                        : { clipPath: 'inset(0 100% 0 0)' }
                    }
                    transition={{
                      clipPath: { duration: 0.45, delay: phraseStartDelay + 0.24, ease: [0.22, 1, 0.36, 1] },
                      opacity: { duration: 4, delay: phraseStartDelay + 0.7, repeat: Infinity, ease: 'easeInOut' },
                    }}
                    className="absolute inset-x-0 bottom-0.5 top-1 rounded-md bg-[#FFE3A3] dark:bg-[#B7791F]/40 z-0"
                  />
                  {phraseElements}
                </span>
                {trailingSpace ? ' ' : ''}
              </React.Fragment>
            );
          }

          if (seg.type === 'calm') {
            const calmDelay = runningWordIndex * 0.06;
            const phraseElements = words.map((w, wi) => {
              const delay = runningWordIndex * 0.06;
              runningWordIndex += 1;
              return (
                <React.Fragment key={`${segIdx}-${wi}`}>
                  <motion.span
                    initial={{ opacity: 0, y: 22, filter: 'blur(8px)', color: '#C94A4A', x: 0 }}
                    animate={
                      fontsReady
                        ? {
                            opacity: 1,
                            y: 0,
                            filter: 'blur(0px)',
                            x: [0, -2, 2, -1, 0],
                            color: ['#C94A4A', '#C94A4A', '#2F9E6B'],
                          }
                        : { opacity: 0, y: 22 }
                    }
                    transition={{
                      opacity: { duration: 0.4, delay },
                      y: { duration: 0.44, delay, ease: [0.16, 1, 0.3, 1] },
                      filter: { duration: 0.4, delay },
                      x: { duration: 0.36, delay: calmDelay + 0.28 },
                      color: { duration: 0.55, delay: calmDelay + 0.42, times: [0, 0.45, 1] },
                    }}
                    className="inline-block whitespace-nowrap"
                  >
                    {w.word}
                  </motion.span>
                  {wi < words.length - 1 ? ' ' : ''}
                </React.Fragment>
              );
            });

            return (
              <React.Fragment key={segIdx}>
                {leadingSpace ? ' ' : ''}
                <span className="relative inline-block">
                  {phraseElements}
                  <svg
                    viewBox="0 0 120 10"
                    preserveAspectRatio="none"
                    className="absolute left-0 -bottom-1.5 w-full h-2.5 overflow-visible text-[var(--green)]"
                  >
                    <motion.path
                      d="M 2 6 Q 22 1 42 6 T 82 6 T 118 5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      initial={{ pathLength: 0, opacity: 0 }}
                      animate={
                        fontsReady ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }
                      }
                      transition={{ duration: 0.45, delay: calmDelay + 0.55, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </svg>
                </span>
                {trailingSpace ? ' ' : ''}
              </React.Fragment>
            );
          }

          return (
            <React.Fragment key={segIdx}>
              {leadingSpace ? ' ' : ''}
              {words.map((w, wi) => {
                const delay = runningWordIndex * 0.06;
                runningWordIndex += 1;
                return (
                  <React.Fragment key={`${segIdx}-${wi}`}>
                    <motion.span
                      initial={{ opacity: 0, y: 22, filter: 'blur(8px)' }}
                      animate={
                        fontsReady
                          ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                          : { opacity: 0, y: 22, filter: 'blur(8px)' }
                      }
                      transition={{ duration: 0.44, delay, ease: [0.16, 1, 0.3, 1] }}
                      className="inline-block whitespace-nowrap"
                    >
                      {w.word}
                    </motion.span>
                    {wi < words.length - 1 ? ' ' : ''}
                  </React.Fragment>
                );
              })}
              {trailingSpace ? ' ' : ''}
            </React.Fragment>
          );
        })}
      </span>
    </span>
  );
}

/* ---------------------------------------------------------------------------- */
/* Assemble implementation                                                      */
/* ---------------------------------------------------------------------------- */
function AssembleText({
  fullText,
  assemblePhrase,
  restPhrase,
  shineWord,
  className = '',
  reducedMotion,
  fontsReady,
}: AssembleAnimatedTextProps & { reducedMotion: boolean; fontsReady: boolean }) {
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 0.92', 'center 0.58'],
  });
  const scrubY = useTransform(scrollYProgress, [0, 1], [10, 0]);

  const assembleWords = useMemo(() => splitText(assemblePhrase), [assemblePhrase]);
  const restWords = useMemo(() => splitText(restPhrase), [restPhrase]);

  // Deterministic pseudo-random scatter vectors & shuffled stagger order per character
  const charOffsets = useMemo(() => {
    const total = assembleWords.reduce((sum, w) => sum + w.chars.length, 0);
    const indices = Array.from({ length: total }, (_, i) => i);
    // Deterministic Fisher-Yates shuffle
    for (let i = indices.length - 1; i > 0; i--) {
      const j = (i * 7 + 3) % (i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const orderMap = new Map<number, number>();
    indices.forEach((origIdx, orderPos) => orderMap.set(origIdx, orderPos));

    return Array.from({ length: total }, (_, idx) => {
      const seed = idx + 1;
      const sx = ((seed * 73) % 240) - 120;
      const sy = ((seed * 47) % 120) - 60;
      const rot = ((seed * 31) % 50) - 25;
      return {
        x: sx,
        y: sy,
        rotate: rot,
        delay: (orderMap.get(idx) ?? idx) * 0.015,
      };
    });
  }, [assembleWords]);

  if (reducedMotion) {
    return (
      <span aria-label={fullText} className={className}>
        {fullText}
      </span>
    );
  }

  let charCounter = 0;

  return (
    <span ref={containerRef} aria-label={fullText} className={`inline-block ${className}`}>
      <motion.span style={{ y: scrubY }} aria-hidden="true" className="inline-block">
        {/* Phase 1: Scattered letter assembly */}
        {assembleWords.map((w, wi) => (
          <React.Fragment key={`asm-${wi}`}>
            <span className="inline-block whitespace-nowrap">
              {w.chars.map((ch, ci) => {
                const offset = charOffsets[charCounter] || { x: 0, y: 18, rotate: 0, delay: 0 };
                charCounter += 1;
                return (
                  <motion.span
                    key={`${wi}-${ci}`}
                    initial={{
                      opacity: 0,
                      x: offset.x,
                      y: offset.y,
                      rotate: offset.rotate,
                    }}
                    whileInView={
                      fontsReady
                        ? { opacity: 1, x: 0, y: 0, rotate: 0 }
                        : { opacity: 0 }
                    }
                    viewport={{ once: true, amount: 0.45 }}
                    transition={{
                      type: 'spring',
                      stiffness: 290,
                      damping: 22,
                      delay: offset.delay,
                    }}
                    className="inline-block"
                  >
                    {ch}
                  </motion.span>
                );
              })}
            </span>{' '}
          </React.Fragment>
        ))}

        {/* Phase 2: Smooth word rise + shine/sparkles on target word */}
        {restWords.map((w, wi) => {
          const isShine = w.word.toLowerCase().includes(shineWord.toLowerCase());
          const delay = 0.28 + wi * 0.055;
          return (
            <React.Fragment key={`rest-${wi}`}>
              <motion.span
                initial={{ opacity: 0, y: 14 }}
                whileInView={fontsReady ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
                viewport={{ once: true, amount: 0.45 }}
                transition={{ duration: 0.36, delay, ease: [0.16, 1, 0.3, 1] }}
                className={`inline-block whitespace-nowrap relative ${
                  isShine ? 'text-[var(--green-dark)] dark:text-[#7CE0B0]' : ''
                }`}
              >
                <span className="relative z-10">{w.word}</span>
                {isShine && (
                  <>
                    {/* Single left-to-right shine sweep */}
                    <motion.span
                      initial={{ x: '-110%', opacity: 0 }}
                      whileInView={{ x: '130%', opacity: [0, 0.85, 0] }}
                      viewport={{ once: true, amount: 0.45 }}
                      transition={{ duration: 0.7, delay: delay + 0.25, ease: 'easeInOut' }}
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent -skew-x-12 z-20"
                    />
                    {/* 3 tiny sparkle stars */}
                    {[
                      { top: '-7px', right: '-8px', d: 0.38 },
                      { top: '2px', right: '-14px', d: 0.5 },
                      { bottom: '-4px', left: '-7px', d: 0.58 },
                    ].map((pos, si) => (
                      <motion.svg
                        key={si}
                        width="11"
                        height="11"
                        viewBox="0 0 12 12"
                        initial={{ scale: 0, opacity: 0 }}
                        whileInView={{ scale: [0, 1.25, 0], opacity: [0, 1, 0] }}
                        viewport={{ once: true, amount: 0.45 }}
                        transition={{ duration: 0.65, delay: delay + pos.d }}
                        style={{ top: pos.top, right: pos.right, bottom: pos.bottom, left: pos.left }}
                        className="pointer-events-none absolute text-[#F59E0B]"
                      >
                        <path
                          d="M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z"
                          fill="currentColor"
                        />
                      </motion.svg>
                    ))}
                  </>
                )}
              </motion.span>
              {wi < restWords.length - 1 ? ' ' : ''}
            </React.Fragment>
          );
        })}
      </motion.span>
    </span>
  );
}

/* ---------------------------------------------------------------------------- */
/* Sticker Stamp implementation                                                 */
/* ---------------------------------------------------------------------------- */
const STICKER_STYLES = [
  { bg: 'bg-[#FDE8EF] dark:bg-[#492232]', border: 'border-[#EC5F8C]/35', rotate: -2 },
  { bg: 'bg-[#FFF3D6] dark:bg-[#44351A]', border: 'border-[#B7791F]/35', rotate: 1.8 },
  { bg: 'bg-[#E3F4EA] dark:bg-[#1E3B2C]', border: 'border-[#2F9E6B]/35', rotate: -1.4 },
];

function StickersText({
  fullText,
  introPhrase,
  stickers,
  className = '',
  reducedMotion,
  fontsReady,
}: StickersAnimatedTextProps & { reducedMotion: boolean; fontsReady: boolean }) {
  const playedPopRef = useRef(false);

  const maybePlayStampPop = () => {
    if (playedPopRef.current) return;
    playedPopRef.current = true;
    const hasActivation =
      typeof navigator !== 'undefined' &&
      (navigator as unknown as { userActivation?: { hasBeenActive?: boolean } }).userActivation
        ?.hasBeenActive;
    if (hasActivation) {
      sfx.play('pop');
    }
  };

  if (reducedMotion) {
    return (
      <span aria-label={fullText} className={className}>
        {introPhrase}{' '}
        {stickers.map((st, idx) => {
          const style = STICKER_STYLES[idx % STICKER_STYLES.length];
          return (
            <span
              key={st}
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 mx-1 rounded-[12px] border text-[0.9em] ${style.bg} ${style.border}`}
            >
              <span>{st}</span>
            </span>
          );
        })}
      </span>
    );
  }

  const introWords = splitText(introPhrase);

  return (
    <span aria-label={fullText} className={`inline-block ${className}`}>
      <span aria-hidden="true" className="inline-flex flex-wrap items-center gap-x-2 gap-y-2">
        {introWords.map((w, wi) => (
          <motion.span
            key={`intro-${wi}`}
            initial={{ opacity: 0, y: 10 }}
            whileInView={fontsReady ? { opacity: 1, y: 0 } : { opacity: 0 }}
            viewport={{ once: true, amount: 0.45 }}
            transition={{ duration: 0.3, delay: wi * 0.045 }}
            className="inline-block whitespace-nowrap"
          >
            {w.word}
          </motion.span>
        ))}

        {stickers.map((st, idx) => {
          const style = STICKER_STYLES[idx % STICKER_STYLES.length];
          const delay = 0.16 + idx * 0.25;
          return (
            <motion.span
              key={st}
              initial={{ opacity: 0, scale: 1.6, rotate: style.rotate * 2, y: -6 }}
              whileInView={
                fontsReady
                  ? {
                      opacity: 1,
                      scale: [1.6, 0.96, 1],
                      y: [-6, 2, 0],
                      rotate: style.rotate,
                    }
                  : { opacity: 0 }
              }
              whileHover={{ y: -3, rotate: 0, scale: 1.03 }}
              viewport={{ once: true, amount: 0.45 }}
              transition={{
                duration: 0.34,
                delay,
                times: [0, 0.72, 1],
                ease: [0.22, 1, 0.36, 1],
              }}
              onAnimationStart={() => {
                if (idx === 0) maybePlayStampPop();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-[12px] border shadow-[0_2px_0_rgba(31,42,36,0.08)] whitespace-nowrap ${style.bg} ${style.border}`}
            >
              <span>{st}</span>
              <svg width="14" height="14" viewBox="0 0 18 18" fill="none" className="text-[var(--green)] shrink-0">
                <circle cx="9" cy="9" r="7.5" stroke="currentColor" strokeWidth="1.8" opacity="0.35" />
                <motion.path
                  d="M5.5 9.2L7.8 11.5L12.8 6.5"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  whileInView={{ pathLength: 1 }}
                  viewport={{ once: true, amount: 0.45 }}
                  transition={{ duration: 0.26, delay: delay + 0.18 }}
                />
              </svg>
            </motion.span>
          );
        })}
      </span>
    </span>
  );
}

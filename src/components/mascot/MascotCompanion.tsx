import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { useMotionPreferences, useReducedMotionPref } from '../../context/MotionPreferencesContext';
import { useMascot } from '../../context/MascotContext';
import { sfx } from '../../lib/sfx';
import { FrogyRig, FrogyRigState } from './FrogyRig';

const SPEECH_COOLDOWN_KEY = 'animalstudy_frogy_last_speech_v1';
const FROGY_POS_KEY = 'animalstudy_frogy_pos_v1';
const SPEECH_COOLDOWN_MS = 5 * 60 * 1000;

const FROGY_QUIPS_ID = [
  'Semangat belajarnya hari ini! 🐸',
  'Minum air putih dulu biar tetap fokus ya.',
  'Sedikit demi sedikit pasti selesai!',
  'Jangan lupa istirahat sejenak kalau capek.',
];

const FROGY_QUIPS_EN = [
  'You’ve got this today! 🐸',
  'Take a quick sip of water to stay fresh.',
  'One step at a time adds up fast!',
  'Don’t forget a short breather if you need one.',
];

interface SavedMascotPos {
  x: number;
  y: number;
  pinned: boolean;
}

function readSavedPos(): SavedMascotPos | null {
  try {
    const raw = window.localStorage.getItem(FROGY_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedMascotPos>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return { x: parsed.x, y: parsed.y, pinned: Boolean(parsed.pinned) };
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function writeSavedPos(pos: SavedMascotPos): void {
  try {
    window.localStorage.setItem(FROGY_POS_KEY, JSON.stringify(pos));
  } catch {
    // Ignore storage access errors
  }
}

export function MascotCompanion() {
  const { user, language } = useApp();
  const { showFrogy } = useMotionPreferences();
  const reducedMotion = useReducedMotionPref();
  const {
    isHidden,
    setHidden,
    activityState,
    reaction,
    triggerReaction,
    hopTarget,
    speechBubble,
    say,
    dismissSpeech,
  } = useMascot();

  const location = useLocation();
  const isViewer = location.pathname.startsWith('/viewer');
  const isLanding = location.pathname === '/';

  // Remember user visibility before auto-minimizing inside /viewer/*
  const preViewerHiddenRef = useRef<boolean | null>(null);
  const prevViewerRef = useRef<boolean>(false);

  useEffect(() => {
    if (isViewer && !prevViewerRef.current) {
      preViewerHiddenRef.current = isHidden;
      if (!isHidden) setHidden(true, false);
    } else if (!isViewer && prevViewerRef.current) {
      if (preViewerHiddenRef.current === false) {
        setHidden(false, false);
      }
      preViewerHiddenRef.current = null;
    }
    prevViewerRef.current = isViewer;
  }, [isViewer, isHidden, setHidden]);

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const update = () => setIsTouchDevice(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  const mascotSize = isTouchDevice ? 66 : 74;

  const getDefaultCoords = useCallback(() => {
    if (typeof window === 'undefined') return { x: 272, y: 560 };
    const isDesktop = window.innerWidth >= 1024;
    // Place on bottom-left side of main content by default so bottom-right LofiPlayerDock is always clear
    const defX = isDesktop && !isLanding ? 268 : 16;
    const defY = isDesktop ? window.innerHeight - mascotSize - 18 : window.innerHeight - mascotSize - 98;
    return { x: defX, y: Math.max(16, defY) };
  }, [isLanding, mascotSize]);

  const clampCoords = useCallback(
    (rawX: number, rawY: number, respectAvoidSidebar = false) => {
      if (typeof window === 'undefined') return { x: rawX, y: rawY };
      const minX = respectAvoidSidebar && window.innerWidth >= 1024 && !isLanding ? 256 : 12;
      const maxX = Math.max(minX + 20, window.innerWidth - mascotSize - 12);
      const minY = 12;
      const maxY = Math.max(minY + 20, window.innerHeight - mascotSize - 12);
      return {
        x: Math.max(minX, Math.min(maxX, rawX)),
        y: Math.max(minY, Math.min(maxY, rawY)),
      };
    },
    [isLanding, mascotSize]
  );

  // Full 2D avoidance for elements marked [data-mascot-avoid="true"] (e.g., LofiPlayerDock, BottomTabBar)
  const adjustForAvoidRects = useCallback(
    (desiredX: number, desiredY: number, respectAvoidSidebar = false): { x: number; y: number } => {
      const clamped = clampCoords(desiredX, desiredY, respectAvoidSidebar);
      if (typeof document === 'undefined' || typeof window === 'undefined') return clamped;

      const avoidEls = document.querySelectorAll('[data-mascot-avoid="true"]');
      let x = clamped.x;
      let y = clamped.y;
      const pad = 16;

      avoidEls.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        const mLeft = x;
        const mRight = x + mascotSize;
        const mTop = y;
        const mBottom = y + mascotSize;

        const overlapsX = mRight > rect.left - pad && mLeft < rect.right + pad;
        const overlapsY = mBottom > rect.top - pad && mTop < rect.bottom + pad;

        if (overlapsX && overlapsY) {
          const pushLeft = clampCoords(rect.left - mascotSize - pad, y, respectAvoidSidebar);
          const pushRight = clampCoords(rect.right + pad, y, respectAvoidSidebar);
          const pushUp = clampCoords(x, rect.top - mascotSize - pad, respectAvoidSidebar);

          const candidates = [
            { pos: pushLeft, dist: Math.abs(x - pushLeft.x) + Math.abs(y - pushLeft.y) },
            { pos: pushRight, dist: Math.abs(x - pushRight.x) + Math.abs(y - pushRight.y) },
            { pos: pushUp, dist: Math.abs(x - pushUp.x) + Math.abs(y - pushUp.y) },
          ].filter((c) => {
            const cRight = c.pos.x + mascotSize;
            const cBottom = c.pos.y + mascotSize;
            const stillOverlapsX = cRight > rect.left - pad && c.pos.x < rect.right + pad;
            const stillOverlapsY = cBottom > rect.top - pad && c.pos.y < rect.bottom + pad;
            return !(stillOverlapsX && stillOverlapsY);
          });

          if (candidates.length > 0) {
            candidates.sort((a, b) => a.dist - b.dist);
            x = candidates[0].pos.x;
            y = candidates[0].pos.y;
          }
        }
      });

      return clampCoords(x, y, respectAvoidSidebar);
    },
    [clampCoords, mascotSize]
  );

  // Initialize position from localStorage or safe bottom-left default
  const initialSaved = typeof window !== 'undefined' ? readSavedPos() : null;
  const initialDefaults = getDefaultCoords();
  const startClamped =
    initialSaved && typeof window !== 'undefined'
      ? clampCoords(initialSaved.x, initialSaved.y, false)
      : initialDefaults;

  const xRef = useRef<number>(startClamped.x);
  const yRef = useRef<number>(startClamped.y);
  const targetXRef = useRef<number>(startClamped.x);
  const pinnedRef = useRef<boolean>(initialSaved?.pinned ?? false);

  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastInputTimeRef = useRef<number>(Date.now());
  const rafRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [posX, setPosX] = useState<number>(startClamped.x);
  const [posY, setPosY] = useState<number>(startClamped.y);
  const [isPinned, setIsPinned] = useState<boolean>(initialSaved?.pinned ?? false);
  const [facing, setFacing] = useState<'left' | 'right'>('right');
  const [locomotionState, setLocomotionState] = useState<'idle' | 'walk' | 'run'>('idle');
  const [lookOffset, setLookOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSleeping, setIsSleeping] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [mobileRouteRunIn, setMobileRouteRunIn] = useState<boolean>(false);

  const isDraggingRef = useRef(false);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
    downAt: number;
    moved: boolean;
  } | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const hideTimeoutRef = useRef<number | null>(null);

  // Re-ensure initial spot avoids LofiPlayerDock / BottomTabBar on mount or route change
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!pinnedRef.current) {
      const def = getDefaultCoords();
      const safe = adjustForAvoidRects(def.x, def.y, true);
      xRef.current = safe.x;
      yRef.current = safe.y;
      targetXRef.current = safe.x;
      setPosX(Math.round(safe.x));
      setPosY(Math.round(safe.y));
    } else {
      const safe = adjustForAvoidRects(xRef.current, yRef.current, false);
      xRef.current = safe.x;
      yRef.current = safe.y;
      setPosX(Math.round(safe.x));
      setPosY(Math.round(safe.y));
    }
  }, [location.pathname, getDefaultCoords, adjustForAvoidRects]);

  // Mobile route run-in animation
  useEffect(() => {
    if (!isTouchDevice || reducedMotion || isHidden || !showFrogy || isViewer) return;
    setMobileRouteRunIn(true);
    const tId = window.setTimeout(() => setMobileRouteRunIn(false), 450);
    return () => window.clearTimeout(tId);
  }, [location.pathname, isTouchDevice, reducedMotion, isHidden, showFrogy, isViewer]);

  // Light speech bubble max once every 5 minutes (skip in Viewer or active focus session)
  useEffect(() => {
    if (!showFrogy || isHidden || isViewer || activityState === 'read') return;
    const timer = window.setTimeout(() => {
      try {
        const lastRaw = window.localStorage.getItem(SPEECH_COOLDOWN_KEY);
        const lastTs = lastRaw ? Number(lastRaw) : 0;
        if (Number.isFinite(lastTs) && Date.now() - lastTs < SPEECH_COOLDOWN_MS) return;
        window.localStorage.setItem(SPEECH_COOLDOWN_KEY, String(Date.now()));
      } catch {
        // Ignore storage errors
      }
      const list = language === 'en' ? FROGY_QUIPS_EN : FROGY_QUIPS_ID;
      const quote = list[Math.floor(Math.random() * list.length)];
      say(quote, 4200);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [location.pathname, showFrogy, isHidden, isViewer, activityState, language, say]);

  // Sleep checker (60s idle)
  useEffect(() => {
    if (!showFrogy || isHidden || reducedMotion) {
      setIsSleeping(false);
      return;
    }
    const interval = window.setInterval(() => {
      if (activityState === 'read') {
        setIsSleeping(false);
        return;
      }
      const idleMs = Date.now() - lastInputTimeRef.current;
      if (idleMs >= 60_000) {
        setIsSleeping(true);
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [showFrogy, isHidden, reducedMotion, activityState]);

  // Desktop horizontal roaming loop (when NOT pinned by user drag)
  const startLoop = useCallback(() => {
    if (
      rafRef.current !== null ||
      reducedMotion ||
      isTouchDevice ||
      isHidden ||
      !showFrogy ||
      pinnedRef.current
    ) {
      return;
    }

    const step = () => {
      if (
        document.hidden ||
        isHidden ||
        !showFrogy ||
        reducedMotion ||
        isTouchDevice ||
        pinnedRef.current
      ) {
        rafRef.current = null;
        return;
      }

      if (isDraggingRef.current) {
        rafRef.current = requestAnimationFrame(step);
        return;
      }

      const safeTarget = adjustForAvoidRects(targetXRef.current, yRef.current, true);
      const diff = safeTarget.x - xRef.current;
      const absDiff = Math.abs(diff);

      if (absDiff > 3) {
        const speed = absDiff > 300 ? 0.085 : 0.05;
        const delta = Math.sign(diff) * Math.max(1.2, absDiff * speed);
        const nextX = absDiff <= Math.abs(delta) ? safeTarget.x : xRef.current + delta;
        xRef.current = nextX;
        setPosX(Math.round(nextX));
        setFacing(diff >= 0 ? 'right' : 'left');
        setLocomotionState(absDiff > 300 ? 'run' : 'walk');

        if (pointerPosRef.current) {
          const faceCenterX = nextX + mascotSize / 2;
          const faceCenterY = yRef.current + mascotSize * 0.38;
          const dx = pointerPosRef.current.x - faceCenterX;
          const dy = pointerPosRef.current.y - faceCenterY;
          const dist = Math.hypot(dx, dy) || 1;
          setLookOffset({
            x: (dx / dist) * Math.min(2.6, dist / 90),
            y: (dy / dist) * Math.min(2.1, dist / 90),
          });
        }

        rafRef.current = requestAnimationFrame(step);
      } else {
        setLocomotionState('idle');
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [adjustForAvoidRects, isHidden, isTouchDevice, mascotSize, reducedMotion, showFrogy]);

  // React to programmatic hopToElement (only roam horizontally if not user-pinned)
  useEffect(() => {
    if (!hopTarget || reducedMotion || isTouchDevice || isHidden || !showFrogy) return;
    if (!pinnedRef.current) {
      targetXRef.current = clampCoords(hopTarget.x - mascotSize / 2, yRef.current, true).x;
      startLoop();
    }
    lastInputTimeRef.current = Date.now();
    setIsSleeping(false);
  }, [hopTarget, clampCoords, mascotSize, reducedMotion, isTouchDevice, isHidden, showFrogy, startLoop]);

  // Pointer & activity listeners (eye tracking always works; walking only when unpinned)
  useEffect(() => {
    if (!showFrogy || isHidden || reducedMotion) return;

    const wakeUp = () => {
      lastInputTimeRef.current = Date.now();
      setIsSleeping((was) => (was ? false : was));
    };

    let lastLookUpdate = 0;
    const onPointerMove = (e: PointerEvent) => {
      wakeUp();
      if (isTouchDevice) return;

      pointerPosRef.current = { x: e.clientX, y: e.clientY };

      if (!isDraggingRef.current) {
        const desired = clampCoords(e.clientX - mascotSize / 2, yRef.current, true).x;
        if (!pinnedRef.current && Math.abs(desired - xRef.current) > 48) {
          targetXRef.current = desired;
          startLoop();
        } else {
          // Gentle pupil tracking without moving the mascot from its pinned/resting spot
          const now = performance.now();
          if (now - lastLookUpdate > 45) {
            lastLookUpdate = now;
            const faceCenterX = xRef.current + mascotSize / 2;
            const faceCenterY = yRef.current + mascotSize * 0.38;
            const dx = e.clientX - faceCenterX;
            const dy = e.clientY - faceCenterY;
            const dist = Math.hypot(dx, dy) || 1;
            setLookOffset({
              x: (dx / dist) * Math.min(2.6, dist / 90),
              y: (dy / dist) * Math.min(2.1, dist / 90),
            });
          }
        }
      }
    };

    const onResize = () => {
      const safe = adjustForAvoidRects(xRef.current, yRef.current, !pinnedRef.current);
      xRef.current = safe.x;
      yRef.current = safe.y;
      targetXRef.current = safe.x;
      setPosX(Math.round(safe.x));
      setPosY(Math.round(safe.y));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('keydown', wakeUp, { passive: true });
    window.addEventListener('scroll', wakeUp, { passive: true });
    window.addEventListener('touchstart', wakeUp, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', wakeUp);
      window.removeEventListener('scroll', wakeUp);
      window.removeEventListener('touchstart', wakeUp);
      window.removeEventListener('resize', onResize);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [showFrogy, isHidden, reducedMotion, isTouchDevice, mascotSize, clampCoords, adjustForAvoidRects, startLoop]);

  useEffect(() => {
    return () => {
      if (hideTimeoutRef.current) window.clearTimeout(hideTimeoutRef.current);
    };
  }, []);

  // Free 2D Drag & Tap handlers on Mascot (works on BOTH desktop & touch, even in reduced motion)
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    lastInputTimeRef.current = Date.now();
    setIsSleeping(false);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: xRef.current,
      startY: yRef.current,
      downAt: Date.now(),
      moved: false,
    };
  };

  const handlePointerMoveBtn = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;

    if (!dragStartRef.current.moved && Math.hypot(dx, dy) > 6) {
      dragStartRef.current.moved = true;
      isDraggingRef.current = true;
      setIsDragging(true);
      setLocomotionState('idle');
    }

    if (dragStartRef.current.moved) {
      const next = clampCoords(dragStartRef.current.startX + dx, dragStartRef.current.startY + dy, false);
      if (Math.abs(dx) > 4) setFacing(dx >= 0 ? 'right' : 'left');
      xRef.current = next.x;
      yRef.current = next.y;
      targetXRef.current = next.x;
      setPosX(Math.round(next.x));
      setPosY(Math.round(next.y));
    }
  };

  const handlePointerUpBtn = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;

    if (start?.moved) {
      isDraggingRef.current = false;
      setIsDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      const safe = adjustForAvoidRects(xRef.current, yRef.current, false);
      xRef.current = safe.x;
      yRef.current = safe.y;
      targetXRef.current = safe.x;
      setPosX(Math.round(safe.x));
      setPosY(Math.round(safe.y));

      // Pin mascot where the user dragged it so it never creeps back onto Lofi controls
      pinnedRef.current = true;
      setIsPinned(true);
      writeSavedPos({ x: Math.round(safe.x), y: Math.round(safe.y), pinned: true });

      sfx.play('hop');
      if (!reducedMotion) {
        triggerReaction('hop', 500);
      }
      return;
    }

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    // Double-tap / double-click unpins on desktop so it can follow cursor again
    const now = Date.now();
    if (!isTouchDevice && isPinned && now - lastTapTimeRef.current < 320) {
      if (hideTimeoutRef.current) {
        window.clearTimeout(hideTimeoutRef.current);
        hideTimeoutRef.current = null;
      }
      lastTapTimeRef.current = 0;
      pinnedRef.current = false;
      setIsPinned(false);
      const def = getDefaultCoords();
      const safe = adjustForAvoidRects(def.x, def.y, true);
      xRef.current = safe.x;
      yRef.current = safe.y;
      targetXRef.current = safe.x;
      setPosX(Math.round(safe.x));
      setPosY(Math.round(safe.y));
      writeSavedPos({ x: Math.round(safe.x), y: Math.round(safe.y), pinned: false });
      sfx.play('hop');
      triggerReaction('happy', 600);
      return;
    }
    lastTapTimeRef.current = now;

    // Short tap: wave briefly & minimize to lily-pad
    sfx.play('pop');
    if (reducedMotion) {
      setHidden(true, true);
      return;
    }
    triggerReaction('wave', 420);
    hideTimeoutRef.current = window.setTimeout(() => {
      setHidden(true, true);
      hideTimeoutRef.current = null;
    }, 260);
  };

  const handleRestoreFromLilyPad = () => {
    lastInputTimeRef.current = Date.now();
    setIsSleeping(false);
    sfx.play('hop');
    setHidden(false, true);
    if (!reducedMotion) {
      triggerReaction('appear', 650);
    }
  };

  if (!showFrogy) return null;

  // Determine active rig state cleanly
  let activeRigState: FrogyRigState = 'idle';
  if (reaction && reaction.until > Date.now()) {
    activeRigState = reaction.state;
  } else if (isTouchDevice && mobileRouteRunIn) {
    activeRigState = 'walk';
  } else if (!isTouchDevice && !isPinned && locomotionState !== 'idle') {
    activeRigState = locomotionState;
  } else if (activityState === 'read') {
    activeRigState = 'read';
  } else if (isSleeping) {
    activeRigState = 'sleep';
  }

  // Place lily-pad away from LofiPlayerDock (right on normal pages, left on /viewer)
  const lilyBottomClass = isViewer
    ? 'bottom-24 right-4 lg:bottom-5 lg:right-[212px]'
    : isLanding
      ? 'bottom-4 left-4'
      : 'bottom-24 left-4 lg:bottom-5 lg:left-[264px]';

  const bubbleBelow = posY < 96;
  const companionHint =
    language === 'en'
      ? isPinned && !isTouchDevice
        ? 'Drag to move • Tap to hide • Double-click to follow cursor'
        : 'Drag to move anywhere • Tap to hide'
      : isPinned && !isTouchDevice
        ? 'Geser untuk pindah • Klik untuk sembunyikan • Klik 2x untuk mode ikuti'
        : 'Geser ke mana saja • Klik untuk sembunyikan';
  const callLabel = language === 'en' ? 'Call Mascot' : 'Panggil Maskot';

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-40 pointer-events-none overflow-hidden"
      aria-live="off"
    >
      <AnimatePresence mode="wait">
        {isHidden ? (
          <motion.button
            key="frogy-lilypad"
            type="button"
            onClick={handleRestoreFromLilyPad}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.75 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.75 }}
            whileHover={reducedMotion ? undefined : { scale: 1.08 }}
            whileTap={reducedMotion ? undefined : { scale: 0.94 }}
            transition={{ duration: 0.18 }}
            aria-label={callLabel}
            title={callLabel}
            className={`pointer-events-auto fixed ${lilyBottomClass} w-10 h-10 rounded-full border border-[#2F9E6B]/45 bg-[#E3F4EA] dark:bg-[#1E3A2D] shadow-sm flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--green)]`}
          >
            {/* Lily-pad icon */}
            <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true">
              <path
                d="M 14 14 L 25 10 A 11.5 11.5 0 1 1 21 5 Z"
                fill="#4CC382"
                stroke="#1E6B43"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <circle cx="10.5" cy="11.5" r="1.4" fill="#FFFFFF" opacity="0.6" />
            </svg>
          </motion.button>
        ) : (
          <motion.div
            key="frogy-companion"
            initial={
              reducedMotion
                ? { opacity: 0, x: posX, y: posY }
                : { opacity: 0, scale: 0.8, x: posX, y: posY + 12 }
            }
            animate={{ opacity: 1, scale: 1, x: posX, y: posY }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: posY + 10 }}
            transition={
              isDragging
                ? { duration: 0 }
                : isTouchDevice && mobileRouteRunIn
                  ? { duration: 0.28, ease: [0.16, 1, 0.3, 1] }
                  : { duration: 0.01 }
            }
            style={{ top: 0, left: 0, willChange: 'transform, opacity' }}
            className="fixed flex flex-col items-center"
          >
            {/* Optional Speech Bubble above mascot (or below if near top edge) */}
            {!bubbleBelow && (
              <AnimatePresence>
                {speechBubble && !isViewer && activityState !== 'read' && (
                  <motion.button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dismissSpeech();
                    }}
                    initial={{ opacity: 0, y: 6, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.94 }}
                    transition={{ duration: 0.18 }}
                    className="pointer-events-auto mb-1.5 max-w-[205px] px-3 py-1.5 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink)] shadow-sm text-center cursor-pointer"
                  >
                    {speechBubble.text}
                  </motion.button>
                )}
              </AnimatePresence>
            )}

            <button
              type="button"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMoveBtn}
              onPointerUp={handlePointerUpBtn}
              onPointerCancel={() => {
                dragStartRef.current = null;
                isDraggingRef.current = false;
                setIsDragging(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  sfx.play('pop');
                  setHidden(true, true);
                }
              }}
              aria-label={companionHint}
              title={companionHint}
              className="pointer-events-auto rounded-2xl focus:outline-none focus:ring-2 focus:ring-[var(--green)] cursor-grab active:cursor-grabbing touch-none"
            >
              <FrogyRig
                state={activeRigState}
                facing={facing}
                lookOffset={lookOffset}
                size={mascotSize}
                isDragging={isDragging}
                equippedMascot={user?.equippedMascot ?? null}
                equippedHat={user?.equippedHat ?? null}
                equippedGlasses={user?.equippedGlasses ?? null}
              />
            </button>

            {bubbleBelow && (
              <AnimatePresence>
                {speechBubble && !isViewer && activityState !== 'read' && (
                  <motion.button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dismissSpeech();
                    }}
                    initial={{ opacity: 0, y: -6, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.94 }}
                    transition={{ duration: 0.18 }}
                    className="pointer-events-auto mt-1.5 max-w-[205px] px-3 py-1.5 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink)] shadow-sm text-center cursor-pointer"
                  >
                    {speechBubble.text}
                  </motion.button>
                )}
              </AnimatePresence>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { FrogyRigState } from '../components/mascot/FrogyRig';

const FROGY_HIDDEN_KEY = 'animalstudy_frogy_hidden_v1';

function readHiddenPref(): boolean {
  try {
    return window.localStorage.getItem(FROGY_HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeHiddenPref(hidden: boolean): void {
  try {
    window.localStorage.setItem(FROGY_HIDDEN_KEY, String(hidden));
  } catch {
    // Ignore storage access errors
  }
}

interface MascotReaction {
  state: FrogyRigState;
  until: number;
  token: number;
}

interface HopTarget {
  x: number;
  token: number;
}

interface SpeechBubbleState {
  text: string;
  key: number;
}

interface MascotContextValue {
  isHidden: boolean;
  setHidden: (hidden: boolean, persist?: boolean) => void;
  activityState: 'idle' | 'read' | null;
  setActivityState: (state: 'idle' | 'read' | null) => void;
  reaction: MascotReaction | null;
  triggerReaction: (state: FrogyRigState, durationMs?: number) => void;
  hopTarget: HopTarget | null;
  hopToElement: (el: HTMLElement | null) => void;
  speechBubble: SpeechBubbleState | null;
  say: (text: string, durationMs?: number) => void;
  dismissSpeech: () => void;
}

const MascotCtx = createContext<MascotContextValue | null>(null);

export function MascotProvider({ children }: { children: React.ReactNode }) {
  const [isHidden, setIsHiddenState] = useState<boolean>(() =>
    typeof window !== 'undefined' ? readHiddenPref() : false
  );
  const [activityState, setActivityState] = useState<'idle' | 'read' | null>(null);
  const [reaction, setReaction] = useState<MascotReaction | null>(null);
  const [hopTarget, setHopTarget] = useState<HopTarget | null>(null);
  const [speechBubble, setSpeechBubble] = useState<SpeechBubbleState | null>(null);

  const reactionTimerRef = useRef<number | null>(null);
  const speechTimerRef = useRef<number | null>(null);

  const setHidden = useCallback((hidden: boolean, persist = true) => {
    setIsHiddenState(hidden);
    if (persist) {
      writeHiddenPref(hidden);
    }
  }, []);

  const triggerReaction = useCallback((state: FrogyRigState, durationMs = 1500) => {
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    const token = Date.now() + Math.random();
    setReaction({ state, until: Date.now() + durationMs, token });
    reactionTimerRef.current = window.setTimeout(() => {
      setReaction((curr) => (curr && curr.token === token ? null : curr));
    }, durationMs);
  }, []);

  const hopToElement = useCallback(
    (el: HTMLElement | null) => {
      if (!el || typeof window === 'undefined') return;
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      setHopTarget({ x: centerX, token: Date.now() + Math.random() });
      triggerReaction('hop', 700);
    },
    [triggerReaction]
  );

  const dismissSpeech = useCallback(() => {
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    setSpeechBubble(null);
  }, []);

  const say = useCallback((text: string, durationMs = 4600) => {
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    const key = Date.now();
    setSpeechBubble({ text, key });
    speechTimerRef.current = window.setTimeout(() => {
      setSpeechBubble((curr) => (curr && curr.key === key ? null : curr));
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
      if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    };
  }, []);

  return (
    <MascotCtx.Provider
      value={{
        isHidden,
        setHidden,
        activityState,
        setActivityState,
        reaction,
        triggerReaction,
        hopTarget,
        hopToElement,
        speechBubble,
        say,
        dismissSpeech,
      }}
    >
      {children}
    </MascotCtx.Provider>
  );
}

export function useMascot(): MascotContextValue {
  const ctx = useContext(MascotCtx);
  if (!ctx) {
    throw new Error('useMascot must be used within MascotProvider');
  }
  return ctx;
}

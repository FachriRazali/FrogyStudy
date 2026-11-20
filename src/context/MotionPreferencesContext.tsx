import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const ANIMATIONS_KEY = 'animalstudy_pref_animations_v1';
const SHOW_FROGY_KEY = 'animalstudy_pref_show_frogy_v1';
const SFX_MUTED_KEY = 'animalstudy_sfx_muted_v1';
const LEGACY_SFX_MUTED_KEY = 'frogystudy_sfx_muted_v1';

export const SFX_PREF_EVENT = 'animalstudy-sfx-pref-changed';

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

function writeBoolPref(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage access errors
  }
}

export function getSfxEnabledSync(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const muted =
      window.localStorage.getItem(SFX_MUTED_KEY) === 'true' ||
      window.localStorage.getItem(LEGACY_SFX_MUTED_KEY) === 'true';
    return !muted;
  } catch {
    return true;
  }
}

interface MotionPreferencesValue {
  animationsEnabled: boolean;
  setAnimationsEnabled: (enabled: boolean) => void;
  toggleAnimations: () => void;
  sfxEnabled: boolean;
  setSfxEnabled: (enabled: boolean) => void;
  toggleSfx: () => void;
  showFrogy: boolean;
  setShowFrogy: (show: boolean) => void;
  toggleShowFrogy: () => void;
  osReducedMotion: boolean;
  reducedMotion: boolean;
}

const MotionPreferencesCtx = createContext<MotionPreferencesValue | null>(null);

export function MotionPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [animationsEnabled, setAnimationsEnabledState] = useState<boolean>(() =>
    readBoolPref(ANIMATIONS_KEY, true)
  );
  const [sfxEnabled, setSfxEnabledState] = useState<boolean>(() => getSfxEnabledSync());
  const [showFrogy, setShowFrogyState] = useState<boolean>(() =>
    readBoolPref(SHOW_FROGY_KEY, true)
  );

  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setOsReducedMotion(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    return undefined;
  }, []);

  useEffect(() => {
    const onSfxSync = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') {
        setSfxEnabledState(detail.enabled);
      } else {
        setSfxEnabledState(getSfxEnabledSync());
      }
    };
    window.addEventListener(SFX_PREF_EVENT, onSfxSync);
    return () => window.removeEventListener(SFX_PREF_EVENT, onSfxSync);
  }, []);

  const setAnimationsEnabled = useCallback((enabled: boolean) => {
    setAnimationsEnabledState(enabled);
    writeBoolPref(ANIMATIONS_KEY, enabled);
  }, []);

  const toggleAnimations = useCallback(() => {
    setAnimationsEnabledState((prev) => {
      const next = !prev;
      writeBoolPref(ANIMATIONS_KEY, next);
      return next;
    });
  }, []);

  const setSfxEnabled = useCallback((enabled: boolean) => {
    setSfxEnabledState(enabled);
    writeBoolPref(SFX_MUTED_KEY, !enabled);
    try {
      window.localStorage.setItem(LEGACY_SFX_MUTED_KEY, String(!enabled));
    } catch {
      // Ignore storage access errors
    }
    window.dispatchEvent(new CustomEvent(SFX_PREF_EVENT, { detail: { enabled } }));
  }, []);

  const toggleSfx = useCallback(() => {
    setSfxEnabled(!sfxEnabled);
  }, [sfxEnabled, setSfxEnabled]);

  const setShowFrogy = useCallback((show: boolean) => {
    setShowFrogyState(show);
    writeBoolPref(SHOW_FROGY_KEY, show);
  }, []);

  const toggleShowFrogy = useCallback(() => {
    setShowFrogyState((prev) => {
      const next = !prev;
      writeBoolPref(SHOW_FROGY_KEY, next);
      return next;
    });
  }, []);

  const reducedMotion = osReducedMotion || !animationsEnabled;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    }
  }, [reducedMotion]);

  return (
    <MotionPreferencesCtx.Provider
      value={{
        animationsEnabled,
        setAnimationsEnabled,
        toggleAnimations,
        sfxEnabled,
        setSfxEnabled,
        toggleSfx,
        showFrogy,
        setShowFrogy,
        toggleShowFrogy,
        osReducedMotion,
        reducedMotion,
      }}
    >
      {children}
    </MotionPreferencesCtx.Provider>
  );
}

export function useMotionPreferences(): MotionPreferencesValue {
  const ctx = useContext(MotionPreferencesCtx);
  if (!ctx) {
    throw new Error('useMotionPreferences must be used within MotionPreferencesProvider');
  }
  return ctx;
}

export function useReducedMotionPref(): boolean {
  const ctx = useContext(MotionPreferencesCtx);
  const [fallbackReduced, setFallbackReduced] = useState(false);

  useEffect(() => {
    if (ctx || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setFallbackReduced(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    return undefined;
  }, [ctx]);

  return ctx ? ctx.reducedMotion : fallbackReduced;
}

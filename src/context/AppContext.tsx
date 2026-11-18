import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { apiRequest, setStoredToken } from '../lib/api';
import { DailyQuestItem, RewardEvent, UserProfile } from '../types';

interface ToastMessage {
  id: number;
  title: string;
  subtitle?: string;
  tone?: 'pink' | 'sage' | 'error';
}

interface AppContextValue {
  user: UserProfile | null;
  quests: DailyQuestItem[];
  loadingUser: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  refreshUser: () => Promise<void>;
  refreshQuests: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  syncTick: number;
  triggerReward: (reward: RewardEvent, customTitle?: string) => void;
  showToast: (title: string, subtitle?: string, tone?: 'pink' | 'sage' | 'error') => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  uploadModalOpen: boolean;
  setUploadModalOpen: (open: boolean) => void;
  missionDrawerOpen: boolean;
  setMissionDrawerOpen: (open: boolean) => void;
  logoutToDemo: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [quests, setQuests] = useState<DailyQuestItem[]>([]);
  const [loadingUser, setLoadingUser] = useState(true);
  const [syncTick, setSyncTick] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [missionDrawerOpen, setMissionDrawerOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('frogystudy_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('frogystudy_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshQuests = useCallback(async () => {
    try {
      const data = await apiRequest<{ quests: DailyQuestItem[]; user: UserProfile }>('/api/quests');
      setQuests(data.quests);
      if (data.user) setUser(data.user);
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: UserProfile }>('/api/auth/me');
      setUser(data.user);
    } catch {
      // keep existing state
    } finally {
      setLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    refreshQuests();
  }, [refreshUser, refreshQuests]);

  // Subscribe to real-time SSE sync updates from the backend
  useEffect(() => {
    const es = new EventSource('/api/events');
    const onSync = () => {
      setSyncTick((t) => t + 1);
      refreshUser();
      refreshQuests();
    };
    es.addEventListener('sync', onSync);
    return () => {
      es.removeEventListener('sync', onSync);
      es.close();
    };
  }, [refreshUser, refreshQuests]);

  const showToast = useCallback(
    (title: string, subtitle?: string, tone: 'pink' | 'sage' | 'error' = 'pink') => {
      const id = Date.now();
      setToast({ id, title, subtitle, tone });
      window.setTimeout(() => {
        setToast((curr) => (curr && curr.id === id ? null : curr));
      }, 4600);
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const triggerReward = useCallback(
    (reward: RewardEvent, customTitle?: string) => {
      try {
        confetti({
          particleCount: reward.leveledUp ? 110 : 65,
          spread: 72,
          origin: { y: 0.68 },
          colors: ['#FF4081', '#839174', '#E59524', '#2B8A9E', '#7C5CBF'],
        });
      } catch {
        // Ignore confetti error in headless environments
      }

      const parts: string[] = [];
      if (reward.xpGained > 0) parts.push(`+${reward.xpGained} XP`);
      if (reward.coinsGained > 0) parts.push(`+${reward.coinsGained} Koin`);
      if (reward.streakUpdated) parts.push(`Streak ${reward.newStreak} hari!`);
      if (reward.leveledUp) parts.push(`Naik ke Level ${reward.newLevel}!`);
      if (reward.completedQuests.length > 0) {
        parts.push(`Misi selesai: ${reward.completedQuests[0].title}`);
      }

      showToast(
        customTitle || (reward.leveledUp ? `Level Up! Level ${reward.newLevel}` : 'Materi Tuntas!'),
        parts.join(' · '),
        'pink'
      );
      refreshQuests();
    },
    [showToast, refreshQuests]
  );

  const logoutToDemo = useCallback(async () => {
    setStoredToken(null);
    await refreshUser();
    await refreshQuests();
    setSyncTick((t) => t + 1);
    showToast('Kembali ke akun demo Nadia Putri', undefined, 'sage');
  }, [refreshUser, refreshQuests, showToast]);

  return (
    <AppContext.Provider
      value={{
        user,
        quests,
        loadingUser,
        theme,
        toggleTheme,
        refreshUser,
        refreshQuests,
        setUser,
        syncTick,
        triggerReward,
        showToast,
        toast,
        dismissToast,
        authModalOpen,
        setAuthModalOpen,
        uploadModalOpen,
        setUploadModalOpen,
        missionDrawerOpen,
        setMissionDrawerOpen,
        logoutToDemo,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

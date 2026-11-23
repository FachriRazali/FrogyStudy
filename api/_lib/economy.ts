export const XP_PER_LEVEL = 250;

export const FILE_COMPLETE_REWARD = {
  xp: 50,
  coins: 20,
} as const;

export const QUEST_REWARD_CONFIG: Record<
  string,
  { title: string; targetCount: number; xpReward: number; coinReward: number }
> = {
  daily_checkin: {
    title: 'Klaim bonus kehadiran belajar hari ini',
    targetCount: 1,
    xpReward: 25,
    coinReward: 15,
  },
  complete_file: {
    title: 'Selesaikan 2 materi atau tugas hari ini',
    targetCount: 2,
    xpReward: 60,
    coinReward: 30,
  },
  upload_file: {
    title: 'Unggah file atau buat 1 catatan materi baru',
    targetCount: 1,
    xpReward: 40,
    coinReward: 20,
  },
  save_notes: {
    title: 'Tulis dan simpan catatan di Mode Viewer',
    targetCount: 1,
    xpReward: 35,
    coinReward: 15,
  },
  create_folder: {
    title: 'Buat 1 folder mata kuliah baru di Study Drive',
    targetCount: 1,
    xpReward: 30,
    coinReward: 15,
  },
  customize_frogy: {
    title: 'Beli atau pasang aksesoris di Toko Maskot',
    targetCount: 1,
    xpReward: 35,
    coinReward: 20,
  },
  focus_sprint: {
    title: 'Tuntaskan 1 Sesi Fokus Belajar bersama maskot',
    targetCount: 1,
    xpReward: 55,
    coinReward: 25,
  },
};

export const FOCUS_SESSION_TOLERANCE_MS = 15_000;
export const MAX_DAILY_FOCUS_REWARDS = 8;
export const MAX_DAILY_ARENA_XP = 600;
export const MAX_DAILY_ARENA_COINS = 300;

export function computeServerFocusReward(durationMinutes: number): { xp: number; coins: number } {
  const safeMins = Math.max(1, Math.min(180, Math.round(durationMinutes)));
  const xp = Math.min(150, Math.max(15, Math.round(safeMins * 2)));
  const coins = Math.min(80, Math.max(8, Math.round(safeMins * 1)));
  return { xp, coins };
}

export function computeServerArenaReward(input: {
  mode: 'flashcards' | 'quiz' | 'hunter' | 'boss';
  totalItems: number;
  correctCount: number;
  hunterDefeated?: boolean;
  bossDefeated?: boolean;
}): { xp: number; coins: number } {
  const safeTotal = Math.max(1, Math.min(40, Math.round(input.totalItems)));
  const safeCorrect = Math.max(0, Math.min(safeTotal, Math.round(input.correctCount)));

  if (input.mode === 'flashcards') {
    return {
      xp: Math.min(80, 10 + Math.min(15, safeCorrect) * 2),
      coins: Math.min(40, 5 + Math.min(15, safeCorrect)),
    };
  }

  if (input.mode === 'hunter' || input.mode === 'boss') {
    const defeated = Boolean(input.hunterDefeated ?? input.bossDefeated);
    const victoryBonusXp = defeated ? 70 : 15;
    const victoryBonusCoins = defeated ? 35 : 8;
    return {
      xp: Math.min(200, victoryBonusXp + safeCorrect * 6),
      coins: Math.min(110, victoryBonusCoins + safeCorrect * 3),
    };
  }

  // Standard quiz
  return {
    xp: Math.min(180, 15 + safeCorrect * 8),
    coins: Math.min(90, 8 + safeCorrect * 4),
  };
}

export function calcLevel(xp: number) {
  const safeXp = Math.max(0, Math.floor(xp));
  return {
    level: Math.floor(safeXp / XP_PER_LEVEL) + 1,
    xpInCurrentLevel: safeXp % XP_PER_LEVEL,
    xpForNextLevel: XP_PER_LEVEL,
  };
}

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  CheckCircle2,
  Sparkles,
  BookCheck,
  UploadCloud,
  Edit3,
  FolderPlus,
  ShoppingBag,
  Timer,
  ArrowRight,
  Gift,
  Coins,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { DailyQuestItem, RewardEvent, UserProfile } from '../types';
import { FrogyMascot } from './FrogyMascot';

function getQuestMeta(questKey: string) {
  switch (questKey) {
    case 'daily_checkin':
      return {
        icon: Gift,
        accentBg: 'bg-[#FF4081]/12 text-[#D81B60] dark:bg-[#FF4081]/20 dark:text-[#FF8AB3]',
        barColor: 'bg-[#FF4081]',
        category: 'Kehadiran Harian',
      };
    case 'complete_file':
      return {
        icon: BookCheck,
        accentBg: 'bg-[#3E7B58]/14 text-[#2F6345] dark:bg-[#3E7B58]/25 dark:text-[#86CFA4]',
        barColor: 'bg-[#3E7B58]',
        category: 'Target Utama',
      };
    case 'upload_file':
      return {
        icon: UploadCloud,
        accentBg: 'bg-[#2B8A9E]/14 text-[#206B7B] dark:bg-[#2B8A9E]/25 dark:text-[#7CD0E2]',
        barColor: 'bg-[#2B8A9E]',
        category: 'Study Drive',
      };
    case 'save_notes':
      return {
        icon: Edit3,
        accentBg: 'bg-[#7C5CBF]/14 text-[#5F419B] dark:bg-[#7C5CBF]/25 dark:text-[#B9A4EB]',
        barColor: 'bg-[#7C5CBF]',
        category: 'Mode Viewer',
      };
    case 'create_folder':
      return {
        icon: FolderPlus,
        accentBg: 'bg-[#E59524]/15 text-[#B46E0D] dark:bg-[#E59524]/22 dark:text-[#F6C06B]',
        barColor: 'bg-[#E59524]',
        category: 'Organisasi',
      };
    case 'customize_frogy':
      return {
        icon: ShoppingBag,
        accentBg: 'bg-[#FF4081]/12 text-[#D81B60] dark:bg-[#FF4081]/20 dark:text-[#FF8AB3]',
        barColor: 'bg-[#FF4081]',
        category: 'Frogy Shop',
      };
    default:
      return {
        icon: Timer,
        accentBg: 'bg-[#839174]/18 text-[#4D5D40] dark:bg-[#839174]/25 dark:text-[#C5D4B5]',
        barColor: 'bg-[#839174]',
        category: 'Fokus Sprint',
      };
  }
}

export function MissionDrawer() {
  const {
    missionDrawerOpen,
    setMissionDrawerOpen,
    quests,
    user,
    setUser,
    refreshQuests,
    triggerReward,
    showToast,
    setUploadModalOpen,
  } = useApp();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const navigate = useNavigate();

  const completedCount = quests.filter((q) => q.isCompleted).length;
  const remainingXp = quests
    .filter((q) => !q.isCompleted)
    .reduce((acc, q) => acc + q.xpReward, 0);
  const remainingCoins = quests
    .filter((q) => !q.isCompleted)
    .reduce((acc, q) => acc + q.coinReward, 0);

  const handleDirectClaim = async (questKey: 'daily_checkin' | 'focus_sprint') => {
    setBusyKey(questKey);
    try {
      const res = await apiRequest<{ user: UserProfile; reward: RewardEvent }>('/api/quests/trigger', {
        method: 'POST',
        body: JSON.stringify({ questKey }),
      });
      setUser(res.user);
      triggerReward(
        res.reward,
        questKey === 'daily_checkin' ? 'Bonus Kehadiran Diklaim!' : 'Sesi Fokus Tuntas!'
      );
      await refreshQuests();
    } catch (err: any) {
      showToast('Tidak dapat memproses misi', err.message, 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDoQuest = (quest: DailyQuestItem) => {
    if (quest.questKey === 'daily_checkin') {
      handleDirectClaim('daily_checkin');
      return;
    }
    if (quest.questKey === 'focus_sprint') {
      setMissionDrawerOpen(false);
      navigate('/dashboard?focus=1');
      return;
    }
    setMissionDrawerOpen(false);
    if (quest.questKey === 'upload_file') {
      setUploadModalOpen(true);
    } else if (quest.questKey === 'complete_file' || quest.questKey === 'create_folder') {
      navigate('/drive');
    } else if (quest.questKey === 'save_notes') {
      navigate('/drive');
    } else if (quest.questKey === 'customize_frogy') {
      navigate('/shop');
    }
  };

  // Show active missions first, then completed
  const sortedQuests = [...quests].sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted));

  return (
    <AnimatePresence>
      {missionDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMissionDrawerOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md h-full bg-[#FAF9F7] dark:bg-[#201D1A] border-l border-[#E6E2DA] dark:border-[#342F2A] flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="p-5 border-b border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#25211E]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <FrogyMascot
                    mood={completedCount === quests.length && quests.length > 0 ? 'celebrating' : 'happy'}
                    equippedHat={user?.equippedHat}
                    equippedGlasses={user?.equippedGlasses}
                    equippedBackground={user?.equippedBackground}
                    size="sm"
                  />
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                      Daftar Misi Belajar
                    </h2>
                    <p className="text-xs text-[#6B655D] dark:text-[#A39B91] mt-0.5 font-mono tabular-nums">
                      {completedCount} dari {quests.length} misi selesai hari ini
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMissionDrawerOpen(false)}
                  className="p-2 rounded-xl text-[#7D766D] hover:bg-[#F1EFEA] dark:hover:bg-[#312C27] cursor-pointer"
                  aria-label="Tutup daftar misi"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Earnable Today Summary Strip */}
              <div className="mt-4 p-3 rounded-xl bg-[#FFF3F7] dark:bg-[#331F27] border border-[#FF4081]/20 flex items-center justify-between text-xs">
                <span className="font-medium text-[#7A2845] dark:text-[#FFB3CD]">
                  Potensi hadiah tersisa hari ini
                </span>
                <span className="font-mono font-bold tabular-nums text-[#D81B60] dark:text-[#FF79A8]">
                  +{remainingXp} XP · +{remainingCoins} Koin
                </span>
              </div>
            </div>

            {/* Mission List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {sortedQuests.map((quest) => {
                const meta = getQuestMeta(quest.questKey);
                const Icon = meta.icon;
                const pct = Math.min(100, Math.round((quest.currentCount / quest.targetCount) * 100));

                return (
                  <div
                    key={quest.id}
                    className={`rounded-2xl border p-4 transition-colors ${
                      quest.isCompleted
                        ? 'border-[#839174]/30 bg-[#EEF3EC]/65 dark:bg-[#242B23]/70'
                        : 'border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#26221F]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.accentBg}`}
                      >
                        {quest.isCompleted ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <Icon className="w-4 h-4" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B655D] dark:text-[#9E968C]">
                          <span className="font-medium">{meta.category}</span>
                          <span className="font-mono tabular-nums font-semibold">
                            {quest.currentCount}/{quest.targetCount}
                          </span>
                        </div>

                        <p
                          className={`text-sm font-semibold mt-0.5 ${
                            quest.isCompleted
                              ? 'line-through text-[#7B746B] dark:text-[#8E867C]'
                              : 'text-[#1F1D1A] dark:text-[#F4F1EC]'
                          }`}
                        >
                          {quest.title}
                        </p>

                        <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#EFECE5] dark:bg-[#312C27] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              quest.isCompleted ? 'bg-[#839174]' : meta.barColor
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-mono text-xs tabular-nums">
                            <span className="inline-flex items-center gap-1 font-semibold text-[#D81B60] dark:text-[#FF8AB3]">
                              <Sparkles className="w-3 h-3" />+{quest.xpReward} XP
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-[#A47910] dark:text-[#F5C542]">
                              <Coins className="w-3 h-3" />+{quest.coinReward}
                            </span>
                          </span>

                          {quest.isCompleted ? (
                            <span className="text-xs font-semibold text-[#4F6D3F] dark:text-[#9EC489]">
                              Tuntas ✓
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyKey === quest.questKey}
                              onClick={() => handleDoQuest(quest)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                quest.questKey === 'daily_checkin'
                                  ? 'bg-[#FF4081] hover:bg-[#E73370] text-white'
                                  : 'bg-[#F3F1EC] dark:bg-[#322D28] hover:bg-[#839174] hover:text-white text-[#1F1D1A] dark:text-[#F4F1EC]'
                              }`}
                            >
                              <span>
                                {busyKey === quest.questKey
                                  ? 'Memproses...'
                                  : quest.questKey === 'daily_checkin'
                                    ? 'Klaim Sekarang'
                                    : quest.questKey === 'focus_sprint'
                                      ? 'Mulai Timer'
                                      : 'Kerjakan'}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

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
import { useReward } from '../context/RewardContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { useMascot } from '../context/MascotContext';
import { APP_COPY, localizeQuestTitle } from '../lib/i18n';
import { DailyQuestItem } from '../types';
import { FrogyMascot } from './FrogyMascot';
import { AnimatedCheck, Button, ProgressBar } from './ui';

function getQuestMeta(
  questKey: string,
  categories: (typeof APP_COPY)['id' | 'en']['missions']['categories']
) {
  switch (questKey) {
    case 'daily_checkin':
      return {
        icon: Gift,
        accentBg: 'bg-[var(--pink-light)] text-[var(--pink)]',
        category: categories.daily_checkin,
      };
    case 'complete_file':
      return {
        icon: BookCheck,
        accentBg: 'bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0]',
        category: categories.complete_file,
      };
    case 'upload_file':
      return {
        icon: UploadCloud,
        accentBg: 'bg-[var(--blue-light)] text-[var(--blue)]',
        category: categories.upload_file,
      };
    case 'save_notes':
      return {
        icon: Edit3,
        accentBg: 'bg-[var(--green-light)] text-[var(--green)]',
        category: categories.save_notes,
      };
    case 'create_folder':
      return {
        icon: FolderPlus,
        accentBg: 'bg-[var(--yellow-light)] text-[var(--yellow)]',
        category: categories.create_folder,
      };
    case 'customize_frogy':
      return {
        icon: ShoppingBag,
        accentBg: 'bg-[var(--pink-light)] text-[var(--pink)]',
        category: categories.customize_frogy,
      };
    default:
      return {
        icon: Timer,
        accentBg: 'bg-[var(--green-light)] text-[var(--green)]',
        category: categories.focus_sprint,
      };
  }
}

export function MissionDrawer() {
  const {
    missionDrawerOpen,
    setMissionDrawerOpen,
    quests,
    user,
    triggerMission,
    showToast,
    setUploadModalOpen,
    language,
  } = useApp();
  const { reward } = useReward();
  const reducedMotion = useReducedMotionPref();
  const { triggerReaction } = useMascot();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [flippedKey, setFlippedKey] = useState<string | null>(null);
  const navigate = useNavigate();
  const t = APP_COPY[language].missions;

  const completedCount = quests.filter((q) => q.isCompleted).length;
  const remainingXp = quests
    .filter((q) => !q.isCompleted)
    .reduce((acc, q) => acc + q.xpReward, 0);
  const remainingCoins = quests
    .filter((q) => !q.isCompleted)
    .reduce((acc, q) => acc + q.coinReward, 0);

  const handleDirectClaim = async (
    quest: DailyQuestItem,
    fromEl: HTMLElement | null
  ) => {
    setBusyKey(quest.questKey);
    try {
      await triggerMission(quest.questKey as 'daily_checkin' | 'focus_sprint');
      if (!reducedMotion) {
        setFlippedKey(quest.questKey);
        window.setTimeout(() => setFlippedKey(null), 900);
      }
      reward({
        coins: quest.coinReward,
        xp: quest.xpReward,
        fromElement: fromEl,
        withSmallConfetti: true,
      });
      triggerReaction('happy', 1600);
    } catch (err: any) {
      showToast(t.cannotProcess, err.message, 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDoQuest = (quest: DailyQuestItem, e: React.MouseEvent<HTMLButtonElement>) => {
    if (quest.questKey === 'daily_checkin') {
      void handleDirectClaim(quest, e.currentTarget);
      return;
    }
    if (quest.questKey === 'focus_sprint') {
      setMissionDrawerOpen(false);
      navigate('/lobby');
      return;
    }
    setMissionDrawerOpen(false);
    if (quest.questKey === 'upload_file') {
      setUploadModalOpen(true);
    } else if (
      quest.questKey === 'complete_file' ||
      quest.questKey === 'create_folder' ||
      quest.questKey === 'save_notes'
    ) {
      navigate('/drive');
    } else if (quest.questKey === 'customize_frogy') {
      navigate('/shop');
    }
  };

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
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={reducedMotion ? { opacity: 0 } : { x: '100%' }}
            animate={reducedMotion ? { opacity: 1 } : { x: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { x: '100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            aria-label={t.title}
            className="relative z-10 w-full max-w-md h-full bg-[var(--bg)] border-l border-[var(--line)] flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="p-5 border-b border-[var(--line)] bg-[var(--surface)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <FrogyMascot
                    mood={completedCount === quests.length && quests.length > 0 ? 'celebrating' : 'happy'}
                    equippedMascot={user?.equippedMascot}
                    equippedHat={user?.equippedHat}
                    equippedGlasses={user?.equippedGlasses}
                    equippedBackground={user?.equippedBackground}
                    size="sm"
                  />
                  <div>
                    <h2 className="font-display text-[19px] font-semibold text-[var(--ink)]">
                      {t.title}
                    </h2>
                    <p className="text-[13px] text-[var(--muted)] mt-0.5 tabular-nums">
                      {t.progress(completedCount, quests.length)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMissionDrawerOpen(false)}
                  className="p-2 rounded-xl text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                  aria-label={t.closeAria}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-4 p-3 rounded-[14px] bg-[var(--pink-light)] border border-[var(--pink)]/20 flex items-center justify-between text-[13px]">
                <span className="font-medium text-[#A82D57] dark:text-[#FF95B8]">
                  {t.remainingLabel}
                </span>
                <span className="font-semibold tabular-nums text-[#A82D57] dark:text-[#FF95B8]">
                  {t.xpCoins(remainingXp, remainingCoins)}
                </span>
              </div>
            </div>

            {/* Mission List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3 perspective-1000">
              {sortedQuests.map((quest) => {
                const meta = getQuestMeta(quest.questKey, t.categories);
                const Icon = meta.icon;
                const isFlipping = flippedKey === quest.questKey && !reducedMotion;

                return (
                  <motion.div
                    key={quest.id}
                    animate={isFlipping ? { rotateY: [0, 180, 360], scale: [1, 1.03, 1] } : { rotateY: 0, scale: 1 }}
                    transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                    className={`rounded-[18px] border p-4 transition-colors preserve-3d ${
                      quest.isCompleted
                        ? 'border-[var(--green)]/30 bg-[var(--green-light)]/50'
                        : 'border-[var(--line)] bg-[var(--surface)]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 ${meta.accentBg}`}
                      >
                        {quest.isCompleted ? (
                          <AnimatedCheck checked size={20} />
                        ) : (
                          <Icon className="w-5 h-5" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--muted)]">
                          <span className="font-medium">{meta.category}</span>
                          <span className="tabular-nums font-semibold">
                            {quest.currentCount}/{quest.targetCount}
                          </span>
                        </div>

                        <p
                          className={`text-[15px] font-semibold mt-0.5 ${
                            quest.isCompleted
                              ? 'line-through text-[var(--muted)]'
                              : 'text-[var(--ink)]'
                          }`}
                        >
                          {localizeQuestTitle(quest.questKey, quest.title, language)}
                        </p>

                        <ProgressBar
                          value={quest.currentCount}
                          max={quest.targetCount}
                          height="sm"
                          className="mt-2.5"
                        />

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2.5 text-[13px] tabular-nums">
                            <span className="inline-flex items-center gap-1 font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0]">
                              <Sparkles className="w-3.5 h-3.5" />+{quest.xpReward} XP
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-[#A82D57] dark:text-[#FF95B8]">
                              <Coins className="w-3.5 h-3.5" />+{quest.coinReward}
                            </span>
                          </span>

                          {quest.isCompleted ? (
                            <span className="text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0]">
                              {t.done}
                            </span>
                          ) : (
                            <Button
                              variant={quest.questKey === 'daily_checkin' ? 'primary' : 'soft'}
                              size="sm"
                              disabled={busyKey === quest.questKey}
                              onClick={(e) => handleDoQuest(quest, e)}
                              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                            >
                              {busyKey === quest.questKey
                                ? t.processing
                                : quest.questKey === 'daily_checkin'
                                  ? t.claimNow
                                  : quest.questKey === 'focus_sprint'
                                    ? t.startTimer
                                    : t.doQuest}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

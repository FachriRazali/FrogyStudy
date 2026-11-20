import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Swords,
  Layers,
  CheckCircle2,
  XCircle,
  Sparkles,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Shuffle,
  Volume2,
  VolumeX,
  HelpCircle,
  Trophy,
  Flame,
  Coins,
  ShieldAlert,
  Play,
  RefreshCw,
  BookOpen,
  Zap,
  Heart,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { apiRequest } from '../lib/api';
import { APP_COPY } from '../lib/i18n';
import {
  ARENA_BOSSES,
  ARENA_STARTER_PACKS,
  ArenaBossProfile,
  ArenaFlashcard,
  ArenaQuizQuestion,
  BossId,
  buildRandomizedStarterQuiz,
  localizeArenaBoss,
  localizeStarterPackMeta,
  playArenaSfx,
  randomizeBossDeck,
} from '../lib/arenaData';
import { FrogyMascot } from '../components/FrogyMascot';
import { ArenaBossVisual } from '../components/ArenaBossVisual';
import { extractStudyFileContext } from '../lib/studyTextExtractor';

type ArenaTab = 'flashcards' | 'quiz' | 'boss';
type QuizFormat = 'mcq' | 'true_false' | 'mixed';
type SourceMode = 'starter' | 'file' | 'topic';
type BossBattlePhase = 'TITLE_MENU' | 'PLAYING' | 'VICTORY' | 'GAME_OVER';

interface QuizAnswerRecord {
  questionId: string;
  selectedIndex: number;
  isCorrect: boolean;
}

function getHpStateLabel(
  hp: number,
  maxHp: number,
  hpStates: { safe: string; warn: string; crit: string }
): { label: string; barColor: string; textColor: string } {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio > 0.55) {
    return {
      label: hpStates.safe,
      barColor: 'bg-[#10b981] dark:bg-[#64ffda]',
      textColor: 'text-[#047857] dark:text-[#64ffda]',
    };
  }
  if (ratio > 0.25) {
    return {
      label: hpStates.warn,
      barColor: 'bg-[#f59e0b]',
      textColor: 'text-[#b45309] dark:text-[#fbbf24]',
    };
  }
  return {
    label: hpStates.crit,
    barColor: 'bg-[#ef4444]',
    textColor: 'text-[#dc2626] dark:text-[#fb7185]',
  };
}

export function ArenaPage() {
  const { user, firebaseUser, files, language, awardArenaReward, showToast, triggerCelebration } =
    useApp();
  const [searchParams] = useSearchParams();
  const initialUrlTopic = searchParams.get('topic')?.trim() || '';
  const { sfxMuted: muted, toggleSfxMuted } = useLofiAudio();
  const copy = APP_COPY[language].arena;

  // Primary Arena State
  const [activeTab, setActiveTab] = useState<ArenaTab>(initialUrlTopic ? 'quiz' : 'flashcards');

  // Source / Generator Controls
  const [sourceMode, setSourceMode] = useState<SourceMode>(initialUrlTopic ? 'topic' : 'starter');
  const [starterPackId, setStarterPackId] = useState<string>(ARENA_STARTER_PACKS[0].id);
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [customTopic, setCustomTopic] = useState<string>(initialUrlTopic);
  const [generating, setGenerating] = useState(false);
  const [generatingStage, setGeneratingStage] = useState<string>(copy.generatingStage);
  const [extractedPreviewLabel, setExtractedPreviewLabel] = useState<string>('');
  const [aiError, setAiError] = useState<string | null>(null);

  // Active Decks
  const starterPack = useMemo(
    () => ARENA_STARTER_PACKS.find((p) => p.id === starterPackId) || ARENA_STARTER_PACKS[0],
    [starterPackId]
  );

  const [deckTitle, setDeckTitle] = useState<string>(() => localizeStarterPackMeta(starterPack, language).title);
  const [flashcards, setFlashcards] = useState<ArenaFlashcard[]>(starterPack.flashcards);

  // Quiz State (supports 5, 10, 15, or 20 questions — always randomized)
  const [quizFormat, setQuizFormat] = useState<QuizFormat>('mcq');
  const [quizCount, setQuizCount] = useState<5 | 10 | 15 | 20>(10);
  const [quizShuffleTick, setQuizShuffleTick] = useState(0);
  const [customQuizQuestions, setCustomQuizQuestions] = useState<ArenaQuizQuestion[] | null>(null);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizSelected, setQuizSelected] = useState<number | null>(null);
  const [quizRecords, setQuizRecords] = useState<QuizAnswerRecord[]>([]);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizCombo, setQuizCombo] = useState(0);
  const [quizRewardClaimed, setQuizRewardClaimed] = useState(false);
  const recentQuestionStemsRef = useRef<string[]>([]);

  // Flashcard Interaction State
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [knownCardIds, setKnownCardIds] = useState<Set<string>>(new Set());
  const [reviewCardIds, setReviewCardIds] = useState<Set<string>>(new Set());
  const [flashcardRewardClaimed, setFlashcardRewardClaimed] = useState(false);

  // Boss Battle State
  const [bossDeck, setBossDeck] = useState<ArenaQuizQuestion[]>(starterPack.bossQuestions);
  const [selectedBossId, setSelectedBossId] = useState<BossId>('slime');
  const [battlePhase, setBattlePhase] = useState<BossBattlePhase>('TITLE_MENU');
  const [playerHp, setPlayerHp] = useState(100);
  const [bossHp, setBossHp] = useState(100);
  const [bossQuestionIndex, setBossQuestionIndex] = useState(0);
  const [bossSelectedOpt, setBossSelectedOpt] = useState<number | null>(null);
  const [bossCombo, setBossCombo] = useState(0);
  const [maxComboReached, setMaxComboReached] = useState(0);
  const [bossCorrectCount, setBossCorrectCount] = useState(0);
  const [bossTurnsCount, setBossTurnsCount] = useState(0);
  const [missedBossQuestions, setMissedBossQuestions] = useState<ArenaQuizQuestion[]>([]);
  const [combatLog, setCombatLog] = useState<string>(copy.combatInit);
  const [playerAnim, setPlayerAnim] = useState<'idle' | 'attack' | 'hurt'>('idle');
  const [bossAnim, setBossAnim] = useState<'idle' | 'hit' | 'attack' | 'defeated'>('idle');
  const [floatingPopup, setFloatingPopup] = useState<{
    target: 'player' | 'boss';
    text: string;
    tone: 'crit' | 'hit' | 'hurt';
    key: number;
  } | null>(null);
  const [bossRewardClaimed, setBossRewardClaimed] = useState(false);

  const selectedBoss: ArenaBossProfile = useMemo(() => {
    const raw = ARENA_BOSSES.find((b) => b.id === selectedBossId) || ARENA_BOSSES[0];
    return localizeArenaBoss(raw, language);
  }, [selectedBossId, language]);

  // Ensure a default Study Drive file is preselected when switching to file mode
  useEffect(() => {
    if (!selectedFileId && files.length > 0) {
      setSelectedFileId(files[0].id);
    }
  }, [files, selectedFileId]);

  // Synchronize starter pack when user switches starter pack in starter mode
  const applyStarterPack = useCallback(
    (packId: string) => {
      const pack = ARENA_STARTER_PACKS.find((p) => p.id === packId) || ARENA_STARTER_PACKS[0];
      setStarterPackId(pack.id);
      setDeckTitle(localizeStarterPackMeta(pack, language).title);
      setFlashcards(pack.flashcards);
      setCustomQuizQuestions(null);
      setBossDeck(randomizeBossDeck(pack.bossQuestions));
      setQuizShuffleTick((t) => t + 1);
      setAiError(null);

      // Reset flashcard progress
      setCardIndex(0);
      setIsFlipped(false);
      setShowHint(false);
      setKnownCardIds(new Set());
      setReviewCardIds(new Set());
      setFlashcardRewardClaimed(false);

      // Reset quiz progress
      setQuizIndex(0);
      setQuizSelected(null);
      setQuizRecords([]);
      setQuizFinished(false);
      setQuizCombo(0);
      setQuizRewardClaimed(false);

      // Reset boss back to menu if active
      setBattlePhase('TITLE_MENU');
    },
    [language]
  );

  // Sync starter deck title & initial combat log when switching UI language
  useEffect(() => {
    if (sourceMode === 'starter' && !customQuizQuestions) {
      setDeckTitle(localizeStarterPackMeta(starterPack, language).title);
    }
    if (battlePhase === 'TITLE_MENU') {
      setCombatLog(copy.combatInit);
    }
  }, [language, sourceMode, starterPack, customQuizQuestions, battlePhase, copy.combatInit]);

  // Active Randomized Quiz array (supports 5, 10, 15, or 20 questions)
  const quizQuestions: ArenaQuizQuestion[] = useMemo(() => {
    if (customQuizQuestions && customQuizQuestions.length > 0) {
      return customQuizQuestions;
    }
    return buildRandomizedStarterQuiz(starterPack, quizFormat, quizCount, ARENA_STARTER_PACKS);
  }, [customQuizQuestions, quizFormat, quizCount, starterPack, quizShuffleTick]);

  const resetQuiz = useCallback((nextFormat?: QuizFormat, nextCount?: 5 | 10 | 15 | 20) => {
    if (nextFormat) {
      setQuizFormat(nextFormat);
      setCustomQuizQuestions(null);
    }
    if (nextCount) {
      setQuizCount(nextCount);
      setCustomQuizQuestions(null);
    }
    setQuizShuffleTick((t) => t + 1);
    setQuizIndex(0);
    setQuizSelected(null);
    setQuizRecords([]);
    setQuizFinished(false);
    setQuizCombo(0);
    setQuizRewardClaimed(false);
  }, []);

  // Pre-inspect selected Study Drive file so user sees how much real content is ready
  useEffect(() => {
    if (sourceMode !== 'file' || !selectedFileId) {
      setExtractedPreviewLabel('');
      return;
    }
    const chosenFile = files.find((f) => f.id === selectedFileId);
    if (!chosenFile) {
      setExtractedPreviewLabel('');
      return;
    }
    let cancelled = false;
    setExtractedPreviewLabel(copy.scanningFile);
    extractStudyFileContext(chosenFile, firebaseUser?.uid, language)
      .then((res) => {
        if (cancelled) return;
        if (res.detailLabel) {
          setExtractedPreviewLabel(res.detailLabel);
        } else if (chosenFile.notes?.trim()) {
          setExtractedPreviewLabel(copy.notesAvailable);
        } else {
          setExtractedPreviewLabel(copy.openInDriveFirst);
        }
      })
      .catch(() => {
        if (!cancelled) setExtractedPreviewLabel('');
      });
    return () => {
      cancelled = true;
    };
  }, [sourceMode, selectedFileId, files, firebaseUser?.uid, language, copy]);

  // AI Deck Generation Handler (supports dynamic question counts & anti-repeat randomization)
  const handleGenerateWithAi = async (modeOverride?: ArenaTab) => {
    setAiError(null);
    const chosenFile = sourceMode === 'file' ? files.find((f) => f.id === selectedFileId) : null;
    const topicText =
      sourceMode === 'topic'
        ? customTopic.trim()
        : sourceMode === 'starter'
          ? starterPack.title
          : '';

    if (sourceMode === 'file' && !chosenFile) {
      setAiError(copy.pickFileErr);
      return;
    }
    if (sourceMode === 'topic' && !topicText) {
      setAiError(copy.typeTopicErr);
      return;
    }

    setGenerating(true);
    try {
      let materialExcerpt = '';
      let materialImage: { base64: string; mimeType: string } | null = null;
      const notesExcerpt = chosenFile?.notes || '';

      if (sourceMode === 'file' && chosenFile) {
        setGeneratingStage(copy.readingFileStage);
        const extracted = await extractStudyFileContext(chosenFile, firebaseUser?.uid, language);
        materialExcerpt = extracted.text;
        materialImage = extracted.materialImage;
        if (extracted.detailLabel) {
          setExtractedPreviewLabel(extracted.detailLabel);
        }
        if (!materialExcerpt && !materialImage && notesExcerpt.trim().length < 25) {
          throw new Error(copy.docUnreadableErr(chosenFile.title));
        }
      }

      setGeneratingStage(copy.generatingStage);
      const effectiveTab = modeOverride || activeTab;
      const targetMode = effectiveTab === 'flashcards' ? 'flashcards' : effectiveTab === 'boss' ? 'boss' : 'quiz';
      const requestedQuestionCount =
        targetMode === 'flashcards'
          ? 8
          : targetMode === 'boss'
            ? Math.max(10, quizCount)
            : quizCount;

      const variationSeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

      const data = await apiRequest<{
        deckTitle: string;
        flashcards?: ArenaFlashcard[];
        questions?: ArenaQuizQuestion[];
      }>('/api/arena/generate', {
        method: 'POST',
        body: JSON.stringify({
          mode: targetMode,
          quizFormat,
          questionCount: requestedQuestionCount,
          variationSeed,
          avoidQuestions: recentQuestionStemsRef.current.slice(-15),
          preferredLanguage: language,
          topic: topicText,
          fileTitle: chosenFile?.title,
          materialExcerpt,
          notesExcerpt,
          materialImage,
        }),
      });

      const resolvedDeckTitle = data.deckTitle || chosenFile?.title || topicText;
      setDeckTitle(resolvedDeckTitle);

      if (targetMode === 'flashcards' && data.flashcards && data.flashcards.length > 0) {
        recentQuestionStemsRef.current = [
          ...recentQuestionStemsRef.current,
          ...data.flashcards.map((c) => c.front),
        ].slice(-18);
        setFlashcards(data.flashcards);
        setCardIndex(0);
        setIsFlipped(false);
        setShowHint(false);
        setKnownCardIds(new Set());
        setReviewCardIds(new Set());
        setFlashcardRewardClaimed(false);
        showToast(copy.flashcardsReady, copy.flashcardsReadySub(data.flashcards.length), 'sage');
      } else if (targetMode === 'quiz' && data.questions && data.questions.length > 0) {
        recentQuestionStemsRef.current = [
          ...recentQuestionStemsRef.current,
          ...data.questions.map((q) => q.question),
        ].slice(-18);
        setCustomQuizQuestions(data.questions);
        setQuizIndex(0);
        setQuizSelected(null);
        setQuizRecords([]);
        setQuizFinished(false);
        setQuizCombo(0);
        setQuizRewardClaimed(false);
        showToast(
          copy.quizReady(data.questions.length),
          copy.quizReadySub(resolvedDeckTitle),
          'sage'
        );
      } else if (targetMode === 'boss' && data.questions && data.questions.length > 0) {
        recentQuestionStemsRef.current = [
          ...recentQuestionStemsRef.current,
          ...data.questions.map((q) => q.question),
        ].slice(-18);
        setBossDeck(randomizeBossDeck(data.questions));
        setBattlePhase('TITLE_MENU');
        showToast(copy.bossReady, copy.bossReadySub(data.questions.length), 'pink');
      }
    } catch (err: any) {
      setAiError(err?.message || copy.aiGenErr);
    } finally {
      setGenerating(false);
    }
  };

  // --- FLASHCARD HANDLERS ---
  const currentCard = flashcards[cardIndex] || flashcards[0];

  const goCard = useCallback(
    (delta: number) => {
      if (flashcards.length === 0) return;
      playArenaSfx('click', muted);
      setIsFlipped(false);
      setShowHint(false);
      setCardIndex((prev) => (prev + delta + flashcards.length) % flashcards.length);
    },
    [flashcards.length, muted]
  );

  const flipCard = useCallback(() => {
    playArenaSfx('flip', muted);
    setIsFlipped((prev) => !prev);
  }, [muted]);

  const markCardStatus = useCallback(
    (status: 'known' | 'review') => {
      if (!currentCard) return;
      playArenaSfx(status === 'known' ? 'hit' : 'click', muted);
      setKnownCardIds((prev) => {
        const next = new Set(prev);
        if (status === 'known') next.add(currentCard.id);
        else next.delete(currentCard.id);
        return next;
      });
      setReviewCardIds((prev) => {
        const next = new Set(prev);
        if (status === 'review') next.add(currentCard.id);
        else next.delete(currentCard.id);
        return next;
      });

      if (cardIndex < flashcards.length - 1) {
        setTimeout(() => {
          setIsFlipped(false);
          setShowHint(false);
          setCardIndex((c) => Math.min(flashcards.length - 1, c + 1));
        }, 160);
      }
    },
    [currentCard, cardIndex, flashcards.length, muted]
  );

  const shuffleFlashcards = () => {
    playArenaSfx('click', muted);
    setFlashcards((prev) => [...prev].sort(() => Math.random() - 0.5));
    setCardIndex(0);
    setIsFlipped(false);
    setShowHint(false);
  };

  const resetFlashcards = () => {
    playArenaSfx('click', muted);
    setCardIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setKnownCardIds(new Set());
    setReviewCardIds(new Set());
    setFlashcardRewardClaimed(false);
  };

  // Keyboard navigation for flashcards
  useEffect(() => {
    if (activeTab !== 'flashcards') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        flipCard();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        goCard(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        goCard(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, flipCard, goCard]);

  const allFlashcardsMastered = flashcards.length > 0 && knownCardIds.size === flashcards.length;

  // --- QUIZ 5 SOAL HANDLERS ---
  const currentQuizQ = quizQuestions[quizIndex];
  const quizCorrectCount = quizRecords.filter((r) => r.isCorrect).length;

  const handleSelectQuizOption = (optionIdx: number) => {
    if (!currentQuizQ || quizSelected !== null) return;
    const isCorrect = optionIdx === currentQuizQ.correctIndex;
    setQuizSelected(optionIdx);
    setQuizRecords((prev) => [
      ...prev,
      { questionId: currentQuizQ.id, selectedIndex: optionIdx, isCorrect },
    ]);

    if (isCorrect) {
      const nextCombo = quizCombo + 1;
      setQuizCombo(nextCombo);
      playArenaSfx(nextCombo >= 3 ? 'crit' : 'hit', muted);
    } else {
      setQuizCombo(0);
      playArenaSfx('hurt', muted);
    }
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 >= quizQuestions.length) {
      setQuizFinished(true);
      const passed = quizCorrectCount >= Math.ceil(quizQuestions.length * 0.6);
      playArenaSfx(passed ? 'win' : 'click', muted);
      if (passed && !quizRewardClaimed) {
        const xp = 15 + quizCorrectCount * 8;
        const coins = 8 + quizCorrectCount * 4;
        setQuizRewardClaimed(true);
        awardArenaReward(xp, coins, copy.quizCompleteToast(deckTitle)).catch(() => {});
      }
    } else {
      playArenaSfx('click', muted);
      setQuizIndex((prev) => prev + 1);
      setQuizSelected(null);
    }
  };

  // --- BOSS BATTLE RPG HANDLERS ---
  const currentBossQuestion =
    bossDeck.length > 0 ? bossDeck[bossQuestionIndex % bossDeck.length] : starterPack.bossQuestions[0];

  const startBossBattle = (bossOverride?: ArenaBossProfile) => {
    const rawBoss = bossOverride || selectedBoss;
    const boss = localizeArenaBoss(rawBoss, language);
    playArenaSfx('click', muted);
    setBossDeck((prev) => randomizeBossDeck(prev.length > 0 ? prev : starterPack.bossQuestions));
    setPlayerHp(100);
    setBossHp(boss.maxHp);
    setBossQuestionIndex(0);
    setBossSelectedOpt(null);
    setBossCombo(0);
    setMaxComboReached(0);
    setBossCorrectCount(0);
    setBossTurnsCount(0);
    setMissedBossQuestions([]);
    setCombatLog(copy.combatAppear(boss.name));
    setPlayerAnim('idle');
    setBossAnim('idle');
    setBossRewardClaimed(false);
    setBattlePhase('PLAYING');
  };

  const handleBossAttackAnswer = (optIdx: number) => {
    if (battlePhase !== 'PLAYING' || bossSelectedOpt !== null || !currentBossQuestion) return;

    const isCorrect = optIdx === currentBossQuestion.correctIndex;
    setBossSelectedOpt(optIdx);
    setBossTurnsCount((t) => t + 1);

    if (isCorrect) {
      const nextCombo = bossCombo + 1;
      const isCrit = nextCombo >= 2;
      const diffBonus =
        currentBossQuestion.difficulty === 'hard'
          ? 10
          : currentBossQuestion.difficulty === 'medium'
            ? 5
            : 0;
      const dmg = selectedBoss.basePlayerDamage + (isCrit ? 15 : 0) + diffBonus;
      const nextBossHp = Math.max(0, bossHp - dmg);

      setBossCombo(nextCombo);
      setMaxComboReached((m) => Math.max(m, nextCombo));
      setBossCorrectCount((c) => c + 1);
      setBossHp(nextBossHp);
      setPlayerAnim('attack');
      setBossAnim(nextBossHp === 0 ? 'defeated' : 'hit');
      setFloatingPopup({
        target: 'boss',
        text: isCrit ? `-${dmg} CRIT!` : `-${dmg} DMG`,
        tone: isCrit ? 'crit' : 'hit',
        key: Date.now(),
      });
      setCombatLog(
        isCrit
          ? copy.combatCrit(nextCombo, selectedBoss.name, dmg)
          : copy.combatHit(dmg, selectedBoss.name)
      );
      playArenaSfx(isCrit ? 'crit' : 'hit', muted);

      setTimeout(() => {
        setPlayerAnim('idle');
        if (nextBossHp > 0) setBossAnim('idle');
      }, 360);
    } else {
      const dmg = selectedBoss.bossAttackDamage;
      const nextPlayerHp = Math.max(0, playerHp - dmg);
      setBossCombo(0);
      setPlayerHp(nextPlayerHp);
      setMissedBossQuestions((prev) =>
        prev.some((q) => q.id === currentBossQuestion.id) ? prev : [...prev, currentBossQuestion]
      );
      setBossAnim('attack');
      setPlayerAnim('hurt');
      setFloatingPopup({
        target: 'player',
        text: `-${dmg} HP`,
        tone: 'hurt',
        key: Date.now(),
      });
      setCombatLog(copy.combatMiss(selectedBoss.name, dmg));
      playArenaSfx('hurt', muted);

      setTimeout(() => {
        setBossAnim('idle');
        setPlayerAnim('idle');
      }, 360);
    }
  };

  const handleNextBossTurn = () => {
    if (bossHp <= 0) {
      setBattlePhase('VICTORY');
      playArenaSfx('win', muted);
      if (!bossRewardClaimed) {
        setBossRewardClaimed(true);
        triggerCelebration({
          kind: 'bossDefeat',
          bossName: selectedBoss.name,
          xpGained: selectedBoss.rewardXp,
          coinsGained: selectedBoss.rewardCoins,
        });
        awardArenaReward(
          selectedBoss.rewardXp,
          selectedBoss.rewardCoins,
          copy.bossDefeatedToast(selectedBoss.name)
        ).catch(() => {});
      }
      return;
    }

    if (playerHp <= 0) {
      setBattlePhase('GAME_OVER');
      playArenaSfx('lose', muted);
      return;
    }

    playArenaSfx('click', muted);
    setBossSelectedOpt(null);
    setBossQuestionIndex((prev) => prev + 1);
    setCombatLog(copy.combatNext(selectedBoss.name));
  };

  const playerHpState = getHpStateLabel(playerHp, 100, copy.hpStates);
  const bossHpState = getHpStateLabel(bossHp, selectedBoss.maxHp, copy.hpStates);

  return (
    <div className="space-y-6">
      {/* Arena Header + Mode Switcher */}
      <section className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
              <Swords className="w-4 h-4" />
              <span>{copy.eyebrow}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0a192f] dark:text-[#e6f1ff]">
              {copy.heading}
            </h1>
            <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1]">
              {copy.subheading}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSfxMuted}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              aria-label={muted ? copy.soundOn : copy.soundOff}
            >
              {muted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />}
              <span>{muted ? copy.soundOff : copy.soundOn}</span>
            </button>

            <div className="inline-flex p-1 rounded-xl bg-[#e6f1ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
              {[
                { id: 'flashcards' as ArenaTab, label: copy.tabFlashcards, icon: Layers },
                { id: 'quiz' as ArenaTab, label: copy.tabQuiz, icon: CheckCircle2 },
                { id: 'boss' as ArenaTab, label: copy.tabBoss, icon: Swords },
              ].map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      playArenaSfx('click', muted);
                      setActiveTab(id);
                    }}
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? id === 'boss'
                          ? 'bg-[#FF4081] text-white shadow-xs'
                          : 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                        : 'text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Material Source & Gemini AI Generator Strip */}
        <div className="mt-5 pt-5 border-t border-[#dbe7f7] dark:border-[#233554]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1.5">
                {copy.sourceLabel}
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                {[
                  { id: 'starter' as SourceMode, label: copy.sourceStarter },
                  { id: 'file' as SourceMode, label: copy.sourceFile },
                  { id: 'topic' as SourceMode, label: copy.sourceTopic },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSourceMode(opt.id);
                      setAiError(null);
                    }}
                    className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      sourceMode === opt.id
                        ? 'bg-[#172a45] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                        : 'text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              {sourceMode === 'starter' && (
                <div>
                  <label htmlFor="starter-select" className="block text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1.5">
                    {copy.starterLabel}
                  </label>
                  <select
                    id="starter-select"
                    value={starterPackId}
                    onChange={(e) => applyStarterPack(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-medium text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  >
                    {ARENA_STARTER_PACKS.map((p) => {
                      const meta = localizeStarterPackMeta(p, language);
                      return (
                        <option key={p.id} value={p.id}>
                          {meta.subject} — {meta.title}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {sourceMode === 'file' && (
                <div>
                  <label htmlFor="drive-file-select" className="block text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1.5">
                    {copy.fileLabel}
                  </label>
                  <select
                    id="drive-file-select"
                    value={selectedFileId}
                    onChange={(e) => setSelectedFileId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-medium text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  >
                    {files.length === 0 ? (
                      <option value="">{copy.noDriveFiles}</option>
                    ) : (
                      files.map((f) => (
                        <option key={f.id} value={f.id}>
                          [{f.fileType}] {f.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {sourceMode === 'topic' && (
                <div>
                  <label htmlFor="topic-input" className="block text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1.5">
                    {copy.topicLabel}
                  </label>
                  <input
                    id="topic-input"
                    type="text"
                    value={customTopic}
                    onChange={(e) => setCustomTopic(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleGenerateWithAi();
                    }}
                    placeholder={copy.topicPlaceholder}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] placeholder:text-[#a8b2d1] focus:outline-none focus:border-[#64ffda]"
                  />
                </div>
              )}
            </div>

            <div className="lg:col-span-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleGenerateWithAi()}
                disabled={generating}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] dark:bg-[#64ffda] dark:hover:bg-[#4eeac5] text-white dark:text-[#0a192f] text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                {generating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{generatingStage}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {activeTab === 'flashcards'
                        ? copy.generateFlashcards
                        : activeTab === 'boss'
                          ? copy.generateBoss
                          : copy.generateQuiz(quizCount)}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {aiError && (
            <div className="mt-3 rounded-xl border border-[#ef4444]/40 bg-[#ef4444]/10 px-3.5 py-2.5 text-xs sm:text-sm text-[#b91c1c] dark:text-[#fca5a5] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{aiError}</span>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <BookOpen className="w-3.5 h-3.5 text-[#FF4081]" />
              {copy.activeDeck} <strong className="text-[#0a192f] dark:text-[#e6f1ff]">{deckTitle}</strong>
              {sourceMode === 'file' && extractedPreviewLabel && (
                <span className="ml-1 text-[#0f766e] dark:text-[#64ffda]">
                  · {extractedPreviewLabel}
                </span>
              )}
            </span>
            <span className="font-mono">
              {activeTab === 'flashcards'
                ? copy.cardsCount(flashcards.length)
                : activeTab === 'quiz'
                  ? copy.activeQuestions(quizQuestions.length)
                  : copy.bossAmmo(bossDeck.length)}
            </span>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* TAB 1: INTERACTIVE FLASHCARDS                                         */}
      {/* ===================================================================== */}
      {activeTab === 'flashcards' && (
        <section className="space-y-5">
          {/* Progress & Controls */}
          <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center justify-between text-xs sm:text-sm font-semibold">
                <span className="text-[#0a192f] dark:text-[#e6f1ff]">
                  {copy.cardOf(Math.min(cardIndex + 1, flashcards.length), flashcards.length)}
                </span>
                <span className="font-mono text-[#0f766e] dark:text-[#64ffda]">
                  {copy.knownSummary(knownCardIds.size, flashcards.length, reviewCardIds.size)}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#e6f1ff] dark:bg-[#0a192f] overflow-hidden">
                <div
                  className="h-full bg-[#10b981] dark:bg-[#64ffda] transition-all duration-300"
                  style={{
                    width: `${flashcards.length > 0 ? Math.round((knownCardIds.size / flashcards.length) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={shuffleFlashcards}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{copy.shuffleBtn}</span>
              </button>
              <button
                type="button"
                onClick={resetFlashcards}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>{copy.resetBtn}</span>
              </button>
            </div>
          </div>

          {/* 3D Interactive Flip Card */}
          {currentCard && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div
                onClick={flipCard}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') flipCard();
                }}
                aria-label={copy.clickOrSpace}
                className="group relative min-h-[270px] sm:min-h-[320px] rounded-3xl border-2 border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-6 sm:p-10 shadow-md hover:border-[#64ffda] transition-all cursor-pointer flex flex-col justify-between select-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                      isFlipped
                        ? 'bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda]'
                        : 'bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3]'
                    }`}
                  >
                    {isFlipped ? copy.cardBackBadge : copy.cardFrontBadge}
                  </span>

                  <div className="flex items-center gap-2">
                    {knownCardIds.has(currentCard.id) && (
                      <span className="text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {copy.knownTag}
                      </span>
                    )}
                    <span className="text-xs text-[#4a6285] dark:text-[#a8b2d1] inline-flex items-center gap-1">
                      <RotateCw className="w-3.5 h-3.5" /> {copy.clickOrSpace}
                    </span>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${currentCard.id}-${isFlipped ? 'back' : 'front'}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.16 }}
                    className="my-auto py-6 text-center space-y-4"
                  >
                    <p
                      className={`font-display leading-relaxed ${
                        isFlipped
                          ? 'text-lg sm:text-xl font-semibold text-[#0f766e] dark:text-[#64ffda]'
                          : 'text-xl sm:text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff]'
                      }`}
                    >
                      {isFlipped ? currentCard.back : currentCard.front}
                    </p>

                    {!isFlipped && showHint && (
                      <p className="inline-block rounded-xl bg-[#e6f1ff] dark:bg-[#0a192f] px-4 py-2 text-xs sm:text-sm text-[#324a6d] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554]">
                        💡 {copy.hintPrefix} {currentCard.hint}
                      </p>
                    )}
                  </motion.div>
                </AnimatePresence>

                <div className="flex items-center justify-between pt-2 border-t border-[#e6f1ff] dark:border-[#233554]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      playArenaSfx('click', muted);
                      setShowHint((s) => !s);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#64ffda] cursor-pointer py-1"
                  >
                    <HelpCircle className="w-4 h-4" />
                    <span>{showHint ? copy.hideHint : copy.showHint}</span>
                  </button>

                  <span className="text-xs font-mono text-[#4a6285] dark:text-[#a8b2d1]">
                    {copy.navKeysHint}
                  </span>
                </div>
              </div>

              {/* Flashcard Action Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => goCard(-1)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{copy.prevBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => markCardStatus('review')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 hover:bg-[#f59e0b]/20 text-sm font-semibold text-[#b45309] dark:text-[#fbbf24] cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>{copy.needReviewBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => markCardStatus('known')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] dark:bg-[#64ffda] dark:hover:bg-[#4ce6c2] text-white dark:text-[#0a192f] text-sm font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{copy.knownBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => goCard(1)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
                >
                  <span>{copy.nextBtn}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Mastery Completion Banner */}
              {allFlashcardsMastered && (
                <div className="rounded-2xl border border-[#10b981]/50 bg-[#10b981]/12 dark:bg-[#64ffda]/12 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Trophy className="w-6 h-6 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                    <div>
                      <h3 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                        {copy.allMasteredTitle(flashcards.length)}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#324a6d] dark:text-[#a8b2d1]">
                        {copy.allMasteredSub}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!flashcardRewardClaimed && (
                      <button
                        type="button"
                        onClick={() => {
                          setFlashcardRewardClaimed(true);
                          playArenaSfx('win', muted);
                          awardArenaReward(20, 10, copy.masteredToast).catch(() => {});
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-xs sm:text-sm font-bold cursor-pointer"
                      >
                        <Coins className="w-4 h-4" />
                        <span>{copy.claimMasteryBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('quiz')}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      <span>{copy.goToQuiz}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: INTERACTIVE RANDOMIZED QUIZ (5 / 10 / 15 / 20 QUESTIONS)       */}
      {/* ===================================================================== */}
      {activeTab === 'quiz' && (
        <section className="max-w-3xl mx-auto space-y-5">
          {/* Format & Question Count Picker Bar */}
          <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'mcq' as QuizFormat, label: copy.formatMcq },
                  { id: 'true_false' as QuizFormat, label: copy.formatTf },
                  { id: 'mixed' as QuizFormat, label: copy.formatMixed },
                ].map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => resetQuiz(fmt.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      quizFormat === fmt.id
                        ? 'bg-[#0a192f] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                        : 'bg-[#f4f8ff] dark:bg-[#0a192f] text-[#4a6285] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda]'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 text-xs font-mono">
                {quizCombo >= 2 && (
                  <span className="inline-flex items-center gap-1 text-[#FF4081] font-bold">
                    <Flame className="w-3.5 h-3.5" /> Combo x{quizCombo}
                  </span>
                )}
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    if (sourceMode === 'starter') {
                      playArenaSfx('click', muted);
                      resetQuiz();
                    } else {
                      handleGenerateWithAi('quiz');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[#0f766e] dark:text-[#64ffda] font-semibold cursor-pointer hover:underline disabled:opacity-50"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>{sourceMode === 'starter' ? copy.replayQuiz : copy.reshuffleQuiz}</span>
                </button>
              </div>
            </div>

            {/* Question Count Selector (>5 options: 5, 10, 15, 20) */}
            <div className="pt-2.5 border-t border-[#dbe7f7] dark:border-[#233554] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] mr-1">
                  {copy.questionCountLabel}
                </span>
                {([5, 10, 15, 20] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={generating}
                    onClick={() => resetQuiz(undefined, cnt)}
                    className={`min-h-[34px] min-w-[44px] px-3 py-1 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                      quizCount === cnt
                        ? 'bg-[#FF4081] text-white shadow-xs'
                        : 'bg-[#f4f8ff] dark:bg-[#0a192f] text-[#4a6285] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda]'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>

              {sourceMode !== 'starter' && (
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleGenerateWithAi('quiz')}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-lg bg-[#0f766e] hover:bg-[#0d5f59] dark:bg-[#64ffda] dark:hover:bg-[#4eeac5] text-white dark:text-[#0a192f] text-xs font-bold cursor-pointer disabled:opacity-55"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{copy.generateQuiz(quizCount)}</span>
                </button>
              )}
            </div>
          </div>

          {!quizFinished && currentQuizQ ? (
            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-8 shadow-sm space-y-6">
              {/* Dynamic Progress Bar (supports 5, 10, 15, 20 questions cleanly) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-[#0f766e] dark:text-[#64ffda]">
                    {copy.questionProgress(quizIndex + 1, quizQuestions.length)} ·{' '}
                    {currentQuizQ.type === 'true_false' ? copy.formatTf : copy.formatMcq}
                  </span>
                  <span className="font-mono text-[#4a6285] dark:text-[#a8b2d1]">
                    {copy.correctCounter} {quizCorrectCount}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {quizQuestions.map((q, idx) => {
                    const record = quizRecords[idx];
                    const cls = record
                      ? record.isCorrect
                        ? 'bg-[#10b981] dark:bg-[#64ffda]'
                        : 'bg-[#ef4444]'
                      : idx === quizIndex
                        ? 'bg-[#FF4081]'
                        : 'bg-[#dbe7f7] dark:bg-[#0a192f]';
                    return <div key={q.id} className={`h-2 flex-1 rounded-full transition-colors ${cls}`} />;
                  })}
                </div>
              </div>

              {/* Question Prompt */}
              <h2 className="font-display text-lg sm:text-xl font-bold leading-snug text-[#0a192f] dark:text-[#e6f1ff]">
                {currentQuizQ.question}
              </h2>

              {/* Answer Options */}
              <div
                className={`grid gap-3 ${
                  currentQuizQ.type === 'true_false' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {currentQuizQ.options.map((opt, idx) => {
                  const answered = quizSelected !== null;
                  const isCorrectOpt = idx === currentQuizQ.correctIndex;
                  const isPicked = quizSelected === idx;
                  const letter =
                    currentQuizQ.type === 'true_false'
                      ? (opt.trim().charAt(0) || (idx === 0 ? 'T' : 'F')).toUpperCase()
                      : String.fromCharCode(65 + idx);

                  let btnCls =
                    'border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] hover:border-[#64ffda] text-[#0a192f] dark:text-[#e6f1ff]';
                  if (answered) {
                    if (isCorrectOpt) {
                      btnCls =
                        'border-[#10b981] dark:border-[#64ffda] bg-[#10b981]/14 dark:bg-[#64ffda]/15 text-[#065f46] dark:text-[#64ffda] font-semibold';
                    } else if (isPicked) {
                      btnCls =
                        'border-[#ef4444] bg-[#ef4444]/14 text-[#b91c1c] dark:text-[#fca5a5]';
                    } else {
                      btnCls =
                        'border-[#c5d6ec]/60 dark:border-[#233554]/60 bg-[#f4f8ff]/50 dark:bg-[#0a192f]/50 text-[#4a6285] dark:text-[#a8b2d1] opacity-70';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={answered}
                      onClick={() => handleSelectQuizOption(idx)}
                      className={`w-full min-h-[52px] px-4 py-3 rounded-2xl border-2 text-left text-sm sm:text-base transition-all flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${btnCls}`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-white/90 dark:bg-[#172a45] border border-current/20 flex items-center justify-center text-xs font-mono font-bold shrink-0">
                          {letter}
                        </span>
                        <span className="leading-snug">{opt}</span>
                      </span>
                      {answered && isCorrectOpt && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                      {answered && isPicked && !isCorrectOpt && <XCircle className="w-5 h-5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {/* Instant Explanation + Next CTA */}
              {quizSelected !== null && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#e6f1ff]/70 dark:bg-[#0a192f] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p
                      className={`text-xs font-bold uppercase tracking-wider ${
                        quizSelected === currentQuizQ.correctIndex
                          ? 'text-[#0f766e] dark:text-[#64ffda]'
                          : 'text-[#dc2626] dark:text-[#fb7185]'
                      }`}
                    >
                      {quizSelected === currentQuizQ.correctIndex
                        ? copy.correctFeedback
                        : copy.wrongFeedback}
                    </p>
                    <p className="text-sm text-[#172a45] dark:text-[#e6f1ff] leading-relaxed">
                      {currentQuizQ.explanation}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleNextQuizQuestion}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-sm font-bold shrink-0 cursor-pointer"
                  >
                    <span>
                      {quizIndex + 1 >= quizQuestions.length ? copy.seeResults : copy.nextQuestion}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </motion.div>
              )}
            </div>
          ) : (
            /* Quiz Summary Screen */
            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 sm:p-8 space-y-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#dbe7f7] dark:border-[#233554]">
                <div className="flex items-center gap-4">
                  <FrogyMascot
                    mood={quizCorrectCount >= Math.ceil(quizQuestions.length * 0.6) ? 'celebrating' : 'reminder'}
                    equippedHat={user?.equippedHat ?? null}
                    equippedGlasses={user?.equippedGlasses ?? null}
                    equippedMascot={user?.equippedMascot ?? 'frogy'}
                    size="sm"
                  />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
                      {copy.quizSummaryLabel(quizQuestions.length)}
                    </p>
                    <h2 className="font-display text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                      {copy.scoreLabel(
                        quizCorrectCount,
                        quizQuestions.length,
                        Math.round((quizCorrectCount / Math.max(1, quizQuestions.length)) * 100)
                      )}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                      {quizCorrectCount >= Math.ceil(quizQuestions.length * 0.6)
                        ? copy.quizPassNote
                        : copy.quizRetryNote}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      if (sourceMode === 'starter') {
                        resetQuiz();
                      } else {
                        handleGenerateWithAi('quiz');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer disabled:opacity-55"
                  >
                    <Shuffle className="w-4 h-4" />
                    <span>{sourceMode === 'starter' ? copy.playAgain : copy.reshuffleQuiz}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('boss')}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-sm font-bold cursor-pointer"
                  >
                    <Swords className="w-4 h-4" />
                    <span>{copy.challengeBoss}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {quizQuestions.map((q, idx) => {
                  const rec = quizRecords[idx];
                  const ok = rec?.isCorrect;
                  return (
                    <div
                      key={q.id}
                      className={`rounded-2xl border p-4 space-y-1.5 ${
                        ok
                          ? 'border-[#10b981]/40 bg-[#10b981]/8 dark:bg-[#64ffda]/8'
                          : 'border-[#ef4444]/40 bg-[#ef4444]/8'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                          {idx + 1}. {q.question}
                        </p>
                        {ok ? (
                          <CheckCircle2 className="w-5 h-5 text-[#0f766e] dark:text-[#64ffda] shrink-0" />
                        ) : (
                          <XCircle className="w-5 h-5 text-[#ef4444] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                        {copy.correctAnswerLabel}{' '}
                        <strong className="text-[#0f766e] dark:text-[#64ffda]">
                          {q.options[q.correctIndex]}
                        </strong>
                        {!ok && rec && (
                          <span> · {copy.yourChoiceLabel} {q.options[rec.selectedIndex]}</span>
                        )}
                      </p>
                      <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1]">{q.explanation}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: BOSS BATTLE RPG GAME                                           */}
      {/* ===================================================================== */}
      {activeTab === 'boss' && (
        <section className="space-y-5">
          {/* STATE 1: TITLE_MENU (Select Boss & Start) */}
          {battlePhase === 'TITLE_MENU' && (
            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-8 space-y-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF4081]">
                    <Swords className="w-4 h-4" /> {copy.bossBadge}
                  </span>
                  <h2 className="font-display text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                    {copy.chooseBoss}
                  </h2>
                  <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-1">
                    {copy.chooseBossDesc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => startBossBattle()}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-2xl bg-[#FF4081] hover:bg-[#e73370] text-white font-display text-base font-bold shadow-md transition-transform active:scale-95 cursor-pointer shrink-0"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>{copy.startBattle}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {ARENA_BOSSES.map((rawBoss) => {
                  const boss = localizeArenaBoss(rawBoss, language);
                  const active = boss.id === selectedBossId;
                  return (
                    <button
                      key={boss.id}
                      type="button"
                      onClick={() => {
                        playArenaSfx('click', muted);
                        setSelectedBossId(boss.id);
                      }}
                      className={`text-left rounded-2xl border-2 p-5 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                        active
                          ? 'border-[#FF4081] bg-[#FF4081]/8 dark:bg-[#0a192f] shadow-md'
                          : 'border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/60 hover:border-[#64ffda]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className="inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide text-[#0a192f]"
                            style={{ backgroundColor: boss.accentColor }}
                          >
                            {boss.difficultyLabel}
                          </span>
                          <h3 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-2">
                            {boss.name}
                          </h3>
                          <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                            {boss.subtitle}
                          </p>
                        </div>
                        <ArenaBossVisual bossId={boss.id} state="idle" size="sm" />
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#dbe7f7] dark:border-[#233554] text-xs font-mono">
                        <div className="text-[#4a6285] dark:text-[#a8b2d1]">
                          HP: <strong className="text-[#0a192f] dark:text-[#e6f1ff]">{boss.maxHp}</strong>
                        </div>
                        <div className="text-[#4a6285] dark:text-[#a8b2d1]">
                          {copy.bossDmgLabel} <strong className="text-[#ef4444]">-{boss.bossAttackDamage}</strong>
                        </div>
                        <div className="col-span-2 text-[#0f766e] dark:text-[#64ffda] font-semibold">
                          {copy.rewardLabel(boss.rewardXp, boss.rewardCoins)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STATE 2: PLAYING (Interactive Battle Stage + MCQ Combat Deck) */}
          {battlePhase === 'PLAYING' && currentBossQuestion && (
            <div className="space-y-4">
              {/* Battle Stage Card */}
              <div className="relative overflow-hidden rounded-3xl border-2 border-[#233554] bg-gradient-to-b from-[#0a192f] via-[#102442] to-[#172a45] p-5 sm:p-7 text-[#e6f1ff] shadow-lg">
                {/* Unobtrusive Top HUD */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  {/* Player HP Bar */}
                  <div className="sm:col-span-5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <Heart className="w-3.5 h-3.5 text-[#FF4081] fill-current" />
                        <span>{user?.name?.split(' ')[0] || copy.playerFallback}</span>
                      </span>
                      <span className="font-mono">
                        HP {playerHp}/100 · <span className={playerHpState.textColor}>{playerHpState.label}</span>
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[#060f1d] border border-[#233554] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${playerHpState.barColor}`}
                        style={{ width: `${playerHp}%` }}
                      />
                    </div>
                  </div>

                  {/* Center Round & Combo Badge */}
                  <div className="sm:col-span-2 flex sm:flex-col items-center justify-center gap-2 text-center">
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#172a45] border border-[#2e4a72] font-mono text-[11px] font-bold">
                      {copy.round(bossTurnsCount + 1)}
                    </span>
                    {bossCombo >= 2 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#fbbf24]">
                        <Zap className="w-3.5 h-3.5 fill-current" /> Combo x{bossCombo}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#a8b2d1]">Combo x{bossCombo}</span>
                    )}
                  </div>

                  {/* Boss HP Bar */}
                  <div className="sm:col-span-5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="font-mono">
                        HP {bossHp}/{selectedBoss.maxHp} ·{' '}
                        <span className={bossHpState.textColor}>{bossHpState.label}</span>
                      </span>
                      <span className="truncate">{selectedBoss.name}</span>
                    </div>
                    <div className="h-3 rounded-full bg-[#060f1d] border border-[#233554] overflow-hidden">
                      <div
                        className="h-full bg-[#FF4081] transition-all duration-300"
                        style={{
                          width: `${Math.max(0, Math.round((bossHp / selectedBoss.maxHp) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Arena Fighters Stage */}
                <div className="mt-6 grid grid-cols-2 items-center justify-items-center gap-4 min-h-[165px] sm:min-h-[195px]">
                  {/* Player Fighter */}
                  <div className="relative flex flex-col items-center">
                    <AnimatePresence>
                      {floatingPopup?.target === 'player' && (
                        <motion.span
                          key={floatingPopup.key}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: -18 }}
                          exit={{ opacity: 0, y: -32 }}
                          className="absolute -top-6 z-20 font-display text-lg sm:text-xl font-extrabold text-[#fb7185] drop-shadow"
                        >
                          {floatingPopup.text}
                        </motion.span>
                      )}
                    </AnimatePresence>
                    <div
                      className={`transition-transform duration-200 ${
                        playerAnim === 'attack'
                          ? 'translate-x-5 -translate-y-2 scale-110'
                          : playerAnim === 'hurt'
                            ? '-translate-x-3 rotate-[-8deg] opacity-75'
                            : ''
                      }`}
                    >
                      <FrogyMascot
                        mood={playerAnim === 'hurt' ? 'reminder' : bossCombo >= 2 ? 'celebrating' : 'studying'}
                        equippedHat={user?.equippedHat ?? null}
                        equippedGlasses={user?.equippedGlasses ?? null}
                        equippedMascot={user?.equippedMascot ?? 'frogy'}
                        size="md"
                      />
                    </div>
                  </div>

                  {/* Boss Fighter */}
                  <div className="relative flex flex-col items-center">
                    <AnimatePresence>
                      {floatingPopup?.target === 'boss' && (
                        <motion.span
                          key={floatingPopup.key}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: -20 }}
                          exit={{ opacity: 0, y: -34 }}
                          className={`absolute -top-6 z-20 font-display text-lg sm:text-2xl font-extrabold drop-shadow ${
                            floatingPopup.tone === 'crit' ? 'text-[#fbbf24]' : 'text-[#64ffda]'
                          }`}
                        >
                          {floatingPopup.text}
                        </motion.span>
                      )}
                    </AnimatePresence>
                    <ArenaBossVisual bossId={selectedBoss.id} state={bossAnim} size="lg" />
                  </div>
                </div>

                {/* Combat Log Line */}
                <div className="mt-4 rounded-xl bg-[#060f1d]/75 border border-[#233554] px-4 py-2.5 text-center text-xs sm:text-sm font-medium text-[#e6f1ff]">
                  {combatLog}
                </div>
              </div>

              {/* MCQ Attack Deck */}
              <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-7 space-y-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#e6f1ff] dark:bg-[#0a192f] text-xs font-bold text-[#0f766e] dark:text-[#64ffda]">
                    {currentBossQuestion.difficulty === 'hard'
                      ? copy.attackMcqHard
                      : currentBossQuestion.difficulty === 'medium'
                        ? copy.attackMcqMedium
                        : copy.attackMcqEasy}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBattlePhase('TITLE_MENU')}
                    className="text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#ef4444] cursor-pointer"
                  >
                    {copy.backToBossSelect}
                  </button>
                </div>

                <h3 className="font-display text-lg sm:text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] leading-snug">
                  {currentBossQuestion.question}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentBossQuestion.options.map((opt, idx) => {
                    const answered = bossSelectedOpt !== null;
                    const isRight = idx === currentBossQuestion.correctIndex;
                    const isPicked = bossSelectedOpt === idx;
                    const letter = String.fromCharCode(65 + idx);

                    let cls =
                      'border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] hover:border-[#FF4081] text-[#0a192f] dark:text-[#e6f1ff]';
                    if (answered) {
                      if (isRight) {
                        cls =
                          'border-[#10b981] dark:border-[#64ffda] bg-[#10b981]/14 dark:bg-[#64ffda]/15 text-[#065f46] dark:text-[#64ffda] font-semibold';
                      } else if (isPicked) {
                        cls =
                          'border-[#ef4444] bg-[#ef4444]/14 text-[#b91c1c] dark:text-[#fca5a5]';
                      } else {
                        cls = 'border-[#c5d6ec]/50 dark:border-[#233554]/50 opacity-65';
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={answered}
                        onClick={() => handleBossAttackAnswer(idx)}
                        className={`min-h-[54px] px-4 py-3 rounded-2xl border-2 text-left text-sm sm:text-base flex items-center justify-between gap-3 transition-all cursor-pointer disabled:cursor-default ${cls}`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-white dark:bg-[#172a45] border border-current/20 flex items-center justify-center text-xs font-mono font-bold shrink-0">
                            {letter}
                          </span>
                          <span>{opt}</span>
                        </span>
                        {answered && isRight && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                        {answered && isPicked && !isRight && <XCircle className="w-5 h-5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {bossSelectedOpt !== null && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#e6f1ff]/70 dark:bg-[#0a192f] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                  >
                    <p className="text-sm text-[#172a45] dark:text-[#e6f1ff] leading-relaxed">
                      <strong className="text-[#0f766e] dark:text-[#64ffda]">{copy.explanationPrefix} </strong>
                      {currentBossQuestion.explanation}
                    </p>
                    <button
                      type="button"
                      onClick={handleNextBossTurn}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-sm font-bold shrink-0 cursor-pointer"
                    >
                      <span>
                        {bossHp <= 0
                          ? copy.claimVictory
                          : playerHp <= 0
                            ? copy.viewBattleResult
                            : copy.nextTurn}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </motion.div>
                )}
              </div>
            </div>
          )}

          {/* STATE 3: VICTORY OR GAME_OVER */}
          {(battlePhase === 'VICTORY' || battlePhase === 'GAME_OVER') && (
            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 sm:p-10 space-y-6 shadow-sm">
              <div className="flex flex-col md:flex-row items-center justify-between gap-6 pb-6 border-b border-[#dbe7f7] dark:border-[#233554]">
                <div className="flex items-center gap-5">
                  <FrogyMascot
                    mood={battlePhase === 'VICTORY' ? 'celebrating' : 'reminder'}
                    equippedHat={user?.equippedHat ?? null}
                    equippedGlasses={user?.equippedGlasses ?? null}
                    equippedMascot={user?.equippedMascot ?? 'frogy'}
                    size="md"
                  />
                  <div>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                        battlePhase === 'VICTORY'
                          ? 'text-[#0f766e] dark:text-[#64ffda]'
                          : 'text-[#ef4444]'
                      }`}
                    >
                      {battlePhase === 'VICTORY' ? copy.victoryTag : copy.defeatTag}
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                      {battlePhase === 'VICTORY'
                        ? copy.bossDefeatedTitle(selectedBoss.name)
                        : copy.bossDefeatedByTitle(selectedBoss.name)}
                    </h2>
                    <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-1">
                      {battlePhase === 'VICTORY'
                        ? copy.victoryDesc(selectedBoss.rewardXp, selectedBoss.rewardCoins)
                        : copy.defeatDesc}
                    </p>
                  </div>
                </div>

                <ArenaBossVisual
                  bossId={selectedBoss.id}
                  state={battlePhase === 'VICTORY' ? 'defeated' : 'idle'}
                  size="md"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] p-3.5">
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">{copy.correctAnsCount}</p>
                  <p className="font-mono text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                    {bossCorrectCount}/{bossTurnsCount}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] p-3.5">
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">{copy.highestCombo}</p>
                  <p className="font-mono text-xl font-bold text-[#FF4081] mt-1">x{maxComboReached}</p>
                </div>
                <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] p-3.5">
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">{copy.remainingFrogyHp}</p>
                  <p className="font-mono text-xl font-bold text-[#0f766e] dark:text-[#64ffda] mt-1">
                    {playerHp}%
                  </p>
                </div>
              </div>

              {missedBossQuestions.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {copy.missedHeading(missedBossQuestions.length)}
                  </h3>
                  {missedBossQuestions.map((mq) => (
                    <div
                      key={mq.id}
                      className="rounded-2xl border border-[#ef4444]/35 bg-[#ef4444]/8 p-3.5 text-xs sm:text-sm space-y-1"
                    >
                      <p className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">{mq.question}</p>
                      <p className="text-[#0f766e] dark:text-[#64ffda] font-semibold">
                        {copy.correctAnswerLabel} {mq.options[mq.correctIndex]}
                      </p>
                      <p className="text-[#4a6285] dark:text-[#a8b2d1]">{mq.explanation}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => startBossBattle()}
                  className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-sm font-bold cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>{battlePhase === 'VICTORY' ? copy.fightAgain : copy.tryAgain}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBattlePhase('TITLE_MENU')}
                  className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer"
                >
                  <span>{copy.chooseAnotherBoss}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

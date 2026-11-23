import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Crosshair,
  Target,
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
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useLofiAudio } from '../context/AudioContext';
import { useReward } from '../context/RewardContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { useMascot } from '../context/MascotContext';
import { sfx } from '../lib/sfx';
import { apiRequest } from '../lib/api';
import { APP_COPY } from '../lib/i18n';
import {
  ARENA_HUNTER_TARGETS,
  ARENA_STARTER_PACKS,
  ArenaHunterProfile,
  ArenaFlashcard,
  ArenaQuizQuestion,
  HunterTargetId,
  buildRandomizedStarterQuiz,
  localizeHunterTarget,
  localizeStarterPackMeta,
  playArenaSfx,
  randomizeHunterDeck,
} from '../lib/arenaData';
import { FrogyMascot } from '../components/FrogyMascot';
import { ArenaHunterVisual } from '../components/ArenaBossVisual';
import { FeatureHelpButton, FeatureOnboarding } from '../components/FeatureOnboarding';
import { extractStudyFileContext } from '../lib/studyTextExtractor';
import {
  Badge,
  Button,
  Card,
  PageHeader,
  ProgressBar,
  SegmentedControl,
} from '../components/ui';

type ArenaTab = 'flashcards' | 'quiz' | 'hunter';
type ArenaStep = 'mode' | 'setup' | 'play';
type QuizFormat = 'mcq' | 'true_false' | 'mixed';
type SourceMode = 'starter' | 'file' | 'topic';
type HunterBattlePhase = 'TITLE_MENU' | 'PLAYING' | 'VICTORY' | 'GAME_OVER';

function getHunterRankInfo(xp: number, level: number, isEn: boolean) {
  const tiers = [
    { minLevel: 1, nameId: 'Pelacak Muda', nameEn: 'Scout Hunter', nextXp: 150 },
    { minLevel: 3, nameId: 'Pemburu Jejak', nameEn: 'Field Tracker', nextXp: 400 },
    { minLevel: 6, nameId: 'Vanguard Materi', nameEn: 'Vanguard Hunter', nextXp: 900 },
    { minLevel: 10, nameId: 'Apex Hunter', nameEn: 'Apex Hunter', nextXp: 1800 },
  ];
  let currentIdx = 0;
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (level >= tiers[i].minLevel) {
      currentIdx = i;
      break;
    }
  }
  const current = tiers[currentIdx];
  const next = tiers[currentIdx + 1];
  const progressPct = next
    ? Math.min(100, Math.max(8, Math.round((xp / current.nextXp) * 100)))
    : 100;
  return {
    tierNumber: currentIdx + 1,
    rankName: isEn ? current.nameEn : current.nameId,
    nextRankName: next ? (isEn ? next.nameEn : next.nameId) : isEn ? 'Max Rank' : 'Rank Maksimal',
    xp,
    nextXp: current.nextXp,
    progressPct,
  };
}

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
      barColor: 'bg-[var(--green)]',
      textColor: 'text-[#6EE7B7]',
    };
  }
  if (ratio > 0.25) {
    return {
      label: hpStates.warn,
      barColor: 'bg-[#F59E0B]',
      textColor: 'text-[#FCD34D]',
    };
  }
  return {
    label: hpStates.crit,
    barColor: 'bg-[#EF4444]',
    textColor: 'text-[#FCA5A5]',
  };
}

export function ArenaPage() {
  const { user, firebaseUser, files, language, awardArenaReward, showToast, triggerCelebration } =
    useApp();
  const [searchParams] = useSearchParams();
  const initialUrlTopic = searchParams.get('topic')?.trim() || '';
  const initialUrlMode = (searchParams.get('mode') || '').trim().toLowerCase();
  const initialHunter = initialUrlMode === 'hunter' || initialUrlMode === 'boss';
  const { sfxMuted: muted, toggleSfxMuted } = useLofiAudio();
  const { reward } = useReward();
  const reducedMotion = useReducedMotionPref();
  const { triggerReaction } = useMascot();
  const copy = APP_COPY[language].arena;
  const isEn = language === 'en';

  // Progressive 3-step flow: mode -> setup -> play (1 decision per screen)
  const [arenaStep, setArenaStep] = useState<ArenaStep>(
    initialHunter || initialUrlTopic ? 'setup' : 'mode'
  );
  const [activeTab, setActiveTab] = useState<ArenaTab>(
    initialHunter ? 'hunter' : initialUrlTopic ? 'quiz' : 'flashcards'
  );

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

  const [deckTitle, setDeckTitle] = useState<string>(
    () => localizeStarterPackMeta(starterPack, language).title
  );
  const [flashcards, setFlashcards] = useState<ArenaFlashcard[]>(starterPack.flashcards);

  // Quiz State (defaults to 5 questions per spec, supports 5/10/15/20)
  const [quizFormat, setQuizFormat] = useState<QuizFormat>('mcq');
  const [quizCount, setQuizCount] = useState<5 | 10 | 15 | 20>(5);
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

  // Hunter Challenge State
  const [bossDeck, setBossDeck] = useState<ArenaQuizQuestion[]>(starterPack.bossQuestions);
  const [selectedBossId, setSelectedBossId] = useState<HunterTargetId>('slime');
  const [battlePhase, setBattlePhase] = useState<HunterBattlePhase>('TITLE_MENU');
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
  const [critShakeKey, setCritShakeKey] = useState(0);
  const [bossGhostHp, setBossGhostHp] = useState(100);
  const quizNextBtnRef = useRef<HTMLDivElement | null>(null);
  const bossActionRef = useRef<HTMLDivElement | null>(null);

  const selectedBoss: ArenaHunterProfile = useMemo(() => {
    const raw = ARENA_HUNTER_TARGETS.find((b) => b.id === selectedBossId) || ARENA_HUNTER_TARGETS[0];
    return localizeHunterTarget(raw, language);
  }, [selectedBossId, language]);

  const hunterRank = useMemo(
    () => getHunterRankInfo(user?.xp ?? 0, user?.level ?? 1, isEn),
    [user?.xp, user?.level, isEn]
  );

  useEffect(() => {
    if (!selectedFileId && files.length > 0) {
      setSelectedFileId(files[0].id);
    }
  }, [files, selectedFileId]);

  const applyStarterPack = useCallback(
    (packId: string) => {
      const pack = ARENA_STARTER_PACKS.find((p) => p.id === packId) || ARENA_STARTER_PACKS[0];
      setStarterPackId(pack.id);
      setDeckTitle(localizeStarterPackMeta(pack, language).title);
      setFlashcards(pack.flashcards);
      setCustomQuizQuestions(null);
      setBossDeck(randomizeHunterDeck(pack.bossQuestions));
      setQuizShuffleTick((t) => t + 1);
      setAiError(null);

      setCardIndex(0);
      setIsFlipped(false);
      setShowHint(false);
      setKnownCardIds(new Set());
      setReviewCardIds(new Set());
      setFlashcardRewardClaimed(false);

      setQuizIndex(0);
      setQuizSelected(null);
      setQuizRecords([]);
      setQuizFinished(false);
      setQuizCombo(0);
      setQuizRewardClaimed(false);

      setBattlePhase('TITLE_MENU');
    },
    [language]
  );

  useEffect(() => {
    if (sourceMode === 'starter' && !customQuizQuestions) {
      setDeckTitle(localizeStarterPackMeta(starterPack, language).title);
    }
    if (battlePhase === 'TITLE_MENU') {
      setCombatLog(copy.combatInit);
    }
  }, [language, sourceMode, starterPack, customQuizQuestions, battlePhase, copy.combatInit]);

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

  const handleGenerateWithAi = async (modeOverride?: ArenaTab): Promise<boolean> => {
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
      return false;
    }
    if (sourceMode === 'topic' && !topicText) {
      setAiError(copy.typeTopicErr);
      return false;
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
      const targetMode =
        effectiveTab === 'flashcards'
          ? 'flashcards'
          : effectiveTab === 'hunter'
            ? 'hunter'
            : 'quiz';
      const requestedQuestionCount =
        targetMode === 'flashcards'
          ? 8
          : targetMode === 'hunter'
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
      } else if (targetMode === 'hunter' && data.questions && data.questions.length > 0) {
        recentQuestionStemsRef.current = [
          ...recentQuestionStemsRef.current,
          ...data.questions.map((q) => q.question),
        ].slice(-18);
        setBossDeck(randomizeHunterDeck(data.questions));
        setBattlePhase('TITLE_MENU');
        showToast(copy.bossReady, copy.bossReadySub(data.questions.length), 'pink');
      }
      return true;
    } catch (err: any) {
      setAiError(err?.message || copy.aiGenErr);
      return false;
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

  useEffect(() => {
    if (arenaStep !== 'play' || activeTab !== 'flashcards') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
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
  }, [arenaStep, activeTab, flipCard, goCard]);

  const allFlashcardsMastered = flashcards.length > 0 && knownCardIds.size === flashcards.length;

  // --- QUIZ HANDLERS ---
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
      sfx.play('success', muted);
      playArenaSfx(nextCombo >= 3 ? 'crit' : 'hit', muted);
      triggerReaction('happy', 1200);
    } else {
      setQuizCombo(0);
      sfx.play('wrong', muted);
      playArenaSfx('hurt', muted);
      triggerReaction('sad', 1200);
    }
  };

  const handleNextQuizQuestion = (e?: React.MouseEvent<HTMLButtonElement>) => {
    if (quizIndex + 1 >= quizQuestions.length) {
      setQuizFinished(true);
      const passed = quizCorrectCount >= Math.ceil(quizQuestions.length * 0.6);
      playArenaSfx(passed ? 'win' : 'click', muted);
      if (passed && !quizRewardClaimed) {
        const xp = 15 + quizCorrectCount * 8;
        const coins = 8 + quizCorrectCount * 4;
        setQuizRewardClaimed(true);
        sfx.play('success', muted);
        triggerReaction('celebrate', 2000);
        reward({
          coins,
          xp,
          fromElement: e?.currentTarget ?? quizNextBtnRef.current,
          withSmallConfetti: true,
        });
        awardArenaReward(xp, coins, copy.quizCompleteToast(deckTitle), {
          mode: 'quiz',
          totalItems: quizQuestions.length,
          correctCount: quizCorrectCount,
        }).catch(() => {});
      }
    } else {
      playArenaSfx('click', muted);
      setQuizIndex((prev) => prev + 1);
      setQuizSelected(null);
    }
  };

  // --- HUNTER CHALLENGE HANDLERS ---
  const currentBossQuestion =
    bossDeck.length > 0
      ? bossDeck[bossQuestionIndex % bossDeck.length]
      : starterPack.bossQuestions[0];

  const startBossBattle = (targetOverride?: ArenaHunterProfile) => {
    const rawTarget = targetOverride || selectedBoss;
    const boss = localizeHunterTarget(rawTarget, language);
    playArenaSfx('click', muted);
    setBossDeck((prev) => randomizeHunterDeck(prev.length > 0 ? prev : starterPack.bossQuestions));
    setPlayerHp(100);
    setBossHp(boss.maxHp);
    setBossGhostHp(boss.maxHp);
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
      window.setTimeout(() => setBossGhostHp(nextBossHp), 280);
      if (isCrit && !reducedMotion) {
        setCritShakeKey((k) => k + 1);
      }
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
      sfx.play('success', muted);
      playArenaSfx(isCrit ? 'crit' : 'hit', muted);
      triggerReaction('happy', 1200);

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
      sfx.play('wrong', muted);
      playArenaSfx('hurt', muted);
      triggerReaction('sad', 1200);

      setTimeout(() => {
        setBossAnim('idle');
        setPlayerAnim('idle');
      }, 360);
    }
  };

  const handleNextBossTurn = (e?: React.MouseEvent<HTMLButtonElement>) => {
    if (bossHp <= 0) {
      setBattlePhase('VICTORY');
      sfx.play('levelup', muted);
      playArenaSfx('win', muted);
      triggerReaction('celebrate', 2200);
      if (!bossRewardClaimed) {
        setBossRewardClaimed(true);
        reward({
          coins: selectedBoss.rewardCoins,
          xp: selectedBoss.rewardXp,
          fromElement: e?.currentTarget ?? bossActionRef.current,
          withSmallConfetti: true,
        });
        triggerCelebration({
          kind: 'hunterVictory',
          bossName: selectedBoss.name,
          xpGained: selectedBoss.rewardXp,
          coinsGained: selectedBoss.rewardCoins,
        });
        awardArenaReward(
          selectedBoss.rewardXp,
          selectedBoss.rewardCoins,
          copy.bossDefeatedToast(selectedBoss.name),
          {
            mode: 'hunter',
            totalItems: Math.max(1, bossTurnsCount),
            correctCount: Math.max(1, bossCorrectCount),
            hunterDefeated: true,
          }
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

  const handleSelectModeCard = (tab: ArenaTab) => {
    playArenaSfx('click', muted);
    setActiveTab(tab);
    setAiError(null);
    if (tab === 'quiz') {
      resetQuiz(quizFormat, 5);
    }
    setArenaStep('setup');
  };

  const handleStartPractice = async () => {
    setAiError(null);
    if (sourceMode === 'starter') {
      applyStarterPack(starterPackId);
      if (activeTab === 'hunter') {
        startBossBattle();
      }
      setArenaStep('play');
      return;
    }

    const ok = await handleGenerateWithAi(activeTab);
    if (ok) {
      if (activeTab === 'hunter') {
        startBossBattle();
      }
      setArenaStep('play');
    }
  };

  const playerHpState = getHpStateLabel(playerHp, 100, copy.hpStates);
  const bossHpState = getHpStateLabel(bossHp, selectedBoss.maxHp, copy.hpStates);

  const modeMeta = {
    flashcards: {
      title: copy.tabFlashcards,
      desc: isEn
        ? 'Flip cards one by one to remember key definitions and concepts.'
        : 'Balik kartu satu per satu untuk menghafal istilah dan konsep penting.',
      icon: Layers,
      iconBg: 'bg-[var(--blue-light)] text-[var(--blue)]',
    },
    quiz: {
      title: isEn ? '5-Question Quiz' : 'Kuis 5 Soal',
      desc: isEn
        ? 'Test your understanding with instant explanations after every answer.'
        : 'Uji pemahamanmu dengan pembahasan langsung di setiap jawaban.',
      icon: CheckCircle2,
      iconBg: 'bg-[var(--green-light)] text-[var(--green)]',
    },
    hunter: {
      title: copy.tabBoss,
      desc: isEn
        ? 'Track down study bounties, build critical Hunter combos, and earn bonus coins.'
        : 'Lacak target perburuan soal, bangun combo Hunter, dan raih bonus koin!',
      icon: Crosshair,
      iconBg: 'bg-[var(--pink-light)] text-[var(--pink)]',
    },
  };

  const soundButton = (
    <Button
      variant="secondary"
      size="sm"
      onClick={toggleSfxMuted}
      aria-label={muted ? copy.soundOn : copy.soundOff}
      leftIcon={
        muted ? (
          <VolumeX className="w-4 h-4 text-[#DC2626]" />
        ) : (
          <Volume2 className="w-4 h-4 text-[var(--green)]" />
        )
      }
    >
      {muted ? copy.soundOff : copy.soundOn}
    </Button>
  );

  return (
    <div className="space-y-6">
      <FeatureOnboarding featureKey="hunter" />
      <PageHeader
        title={copy.heading}
        subtitle={
          arenaStep === 'mode'
            ? copy.subheading
            : arenaStep === 'setup'
              ? modeMeta[activeTab].title
              : `${modeMeta[activeTab].title} · ${deckTitle}`
        }
        action={
          <div className="flex items-center gap-2 shrink-0">
            <FeatureHelpButton featureKey="hunter" />
            {soundButton}
          </div>
        }
      />

      {/* ===================================================================== */}
      {/* STEP 1: CHOOSE PRACTICE MODE (3 BIG CARDS)                           */}
      {/* ===================================================================== */}
      {arenaStep === 'mode' && (
        <section className="space-y-5">
          <p className="text-[15px] text-[var(--muted)]">
            {isEn ? 'Step 1 of 2 · Choose how you want to practice today:' : 'Langkah 1 dari 2 · Pilih cara latihan hari ini:'}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(['flashcards', 'quiz', 'hunter'] as ArenaTab[]).map((tabId) => {
              const info = modeMeta[tabId];
              const Icon = info.icon;
              return (
                <Card
                  key={tabId}
                  padding="lg"
                  hoverable
                  onClick={() => handleSelectModeCard(tabId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectModeCard(tabId);
                    }
                  }}
                  className="cursor-pointer flex flex-col justify-between gap-5 min-h-[210px]"
                >
                  <div className="space-y-3.5">
                    <span
                      className={`w-13 h-13 rounded-[16px] inline-flex items-center justify-center ${info.iconBg}`}
                    >
                      <Icon className="w-6 h-6" />
                    </span>
                    <div>
                      <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                        {info.title}
                      </h2>
                      <p className="text-[14px] text-[var(--muted)] mt-1.5 leading-relaxed">
                        {info.desc}
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--green)]">
                    <span>{isEn ? 'Choose' : 'Pilih'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* STEP 2: PICK MATERIAL & START                                         */}
      {/* ===================================================================== */}
      {arenaStep === 'setup' && (
        <section className="max-w-3xl mx-auto space-y-5">
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAiError(null);
                setArenaStep('mode');
              }}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              className="!px-2"
            >
              {isEn ? 'Change mode' : 'Ganti jenis latihan'}
            </Button>
            <Badge variant={activeTab === 'hunter' ? 'pink' : 'green'}>
              {modeMeta[activeTab].title}
            </Badge>
          </div>

          <Card padding="lg" className="space-y-5">
            <div>
              <h2 className="font-display text-[20px] font-semibold text-[var(--ink)]">
                {isEn ? 'Step 2 of 2 · Pick your study material' : 'Langkah 2 dari 2 · Pilih materi latihan'}
              </h2>
              <p className="text-[14px] text-[var(--muted)] mt-1">
                {isEn
                  ? 'Use a ready-made pack, one of your uploaded materials, or any custom topic.'
                  : 'Bisa pakai paket siap belajar, materi yang sudah kamu unggah, atau ketik topik bebas.'}
              </p>
            </div>

            <SegmentedControl
              fullWidth
              value={sourceMode}
              onChange={(val) => {
                setSourceMode(val);
                setAiError(null);
              }}
              ariaLabel={copy.sourceLabel}
              options={[
                { value: 'starter', label: copy.sourceStarter },
                { value: 'file', label: copy.sourceFile },
                { value: 'topic', label: copy.sourceTopic },
              ]}
            />

            {sourceMode === 'starter' && (
              <div>
                <label
                  htmlFor="starter-select"
                  className="block text-[13px] font-semibold text-[var(--muted)] mb-1.5"
                >
                  {copy.starterLabel}
                </label>
                <select
                  id="starter-select"
                  value={starterPackId}
                  onChange={(e) => applyStarterPack(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)] text-[14px] font-medium text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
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
              <div className="space-y-1.5">
                <label
                  htmlFor="drive-file-select"
                  className="block text-[13px] font-semibold text-[var(--muted)]"
                >
                  {copy.fileLabel}
                </label>
                <select
                  id="drive-file-select"
                  value={selectedFileId}
                  onChange={(e) => setSelectedFileId(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)] text-[14px] font-medium text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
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
                {extractedPreviewLabel && (
                  <p className="text-[13px] text-[var(--green-dark)]">{extractedPreviewLabel}</p>
                )}
              </div>
            )}

            {sourceMode === 'topic' && (
              <div>
                <label
                  htmlFor="topic-input"
                  className="block text-[13px] font-semibold text-[var(--muted)] mb-1.5"
                >
                  {copy.topicLabel}
                </label>
                <input
                  id="topic-input"
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleStartPractice();
                  }}
                  placeholder={copy.topicPlaceholder}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>
            )}

            {/* Optional Quiz Options */}
            {activeTab === 'quiz' && (
              <div className="pt-3 border-t border-[var(--line)] grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="block text-[13px] font-semibold text-[var(--muted)] mb-1.5">
                    {copy.questionCountLabel}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {([5, 10, 15, 20] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => resetQuiz(undefined, cnt)}
                        className={`flex-1 min-h-[40px] rounded-[12px] border text-[13px] font-semibold tabular-nums cursor-pointer transition-colors ${
                          quizCount === cnt
                            ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-[13px] font-semibold text-[var(--muted)] mb-1.5">
                    {isEn ? 'Question format' : 'Bentuk soal'}
                  </span>
                  <SegmentedControl
                    size="sm"
                    fullWidth
                    value={quizFormat}
                    onChange={(val) => resetQuiz(val)}
                    options={[
                      { value: 'mcq', label: copy.formatMcq },
                      { value: 'true_false', label: copy.formatTf },
                      { value: 'mixed', label: copy.formatMixed },
                    ]}
                  />
                </div>
              </div>
            )}

            {/* Hunter Target Choice when mode is Hunter */}
            {activeTab === 'hunter' && (
              <div className="pt-3 border-t border-[var(--line)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--muted)]">
                    {copy.chooseBoss}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--green-dark)] tabular-nums">
                    <Target className="w-3.5 h-3.5 text-[var(--pink)]" />
                    <span>
                      {hunterRank.rankName} · {hunterRank.xp}/{hunterRank.nextXp} XP
                    </span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {ARENA_HUNTER_TARGETS.map((rawTarget) => {
                    const boss = localizeHunterTarget(rawTarget, language);
                    const active = boss.id === selectedBossId;
                    return (
                      <button
                        key={boss.id}
                        type="button"
                        onClick={() => {
                          playArenaSfx('click', muted);
                          setSelectedBossId(boss.id);
                        }}
                        className={`text-left rounded-[16px] border p-3.5 transition-all cursor-pointer flex items-center gap-3 ${
                          active
                            ? 'border-[var(--green)] bg-[var(--green-light)]/55 ring-1 ring-[var(--green)]'
                            : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)]'
                        }`}
                      >
                        <ArenaHunterVisual bossId={boss.id} state="idle" size="sm" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-[var(--pink)] truncate">
                            {boss.rankLabel || boss.difficultyLabel}
                          </p>
                          <p className="text-[14px] font-semibold text-[var(--ink)] truncate">
                            {boss.name}
                          </p>
                          <p className="text-[12px] text-[var(--muted)] truncate tabular-nums">
                            {boss.difficultyLabel} · +{boss.rewardCoins} {isEn ? 'coins' : 'koin'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {aiError && (
              <div className="rounded-[14px] border border-[#DC2626]/30 bg-[#FEE2E2] dark:bg-[#3A1E1E] px-4 py-3 text-[13px] text-[#B91C1C] dark:text-[#FCA5A5] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{aiError}</span>
              </div>
            )}

            <div className="pt-2">
              <Button
                variant="primary"
                size="xl"
                fullWidth
                disabled={generating}
                onClick={handleStartPractice}
                leftIcon={
                  generating ? (
                    <RefreshCw className="w-5 h-5 animate-spin" />
                  ) : (
                    <Play className="w-5 h-5 fill-current" />
                  )
                }
              >
                {generating
                  ? generatingStage
                  : activeTab === 'hunter'
                    ? copy.startBattle
                    : isEn
                      ? 'Start Practice'
                      : 'Mulai Latihan'}
              </Button>
            </div>
          </Card>
        </section>
      )}

      {/* ===================================================================== */}
      {/* STEP 3: DISTRACTION-FREE PRACTICE                                     */}
      {/* ===================================================================== */}
      {arenaStep === 'play' && (
        <div className="space-y-5">
          {/* Top Session Breadcrumb */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setArenaStep('setup')}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              className="!px-2"
            >
              {isEn ? 'Change material' : 'Ganti materi / pengaturan'}
            </Button>

            <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
              <BookOpen className="w-4 h-4 text-[var(--green)]" />
              <span className="font-semibold text-[var(--ink)]">{deckTitle}</span>
            </div>
          </div>

          {/* MODE 1: FLASHCARDS */}
          {activeTab === 'flashcards' && (
            <section className="max-w-3xl mx-auto space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center justify-between text-[13px] font-semibold">
                    <span className="text-[var(--ink)] tabular-nums">
                      {copy.cardOf(Math.min(cardIndex + 1, flashcards.length), flashcards.length)}
                    </span>
                    <span className="tabular-nums text-[var(--green-dark)]">
                      {copy.knownSummary(knownCardIds.size, flashcards.length, reviewCardIds.size)}
                    </span>
                  </div>
                  <ProgressBar
                    value={
                      flashcards.length > 0
                        ? Math.round((knownCardIds.size / flashcards.length) * 100)
                        : 0
                    }
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={shuffleFlashcards}
                    leftIcon={<Shuffle className="w-4 h-4" />}
                  >
                    {copy.shuffleBtn}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={resetFlashcards}
                    leftIcon={<RotateCw className="w-4 h-4" />}
                  >
                    {copy.resetBtn}
                  </Button>
                </div>
              </div>

              {currentCard && (
                <div className="space-y-4">
                  <div className="perspective-1000">
                    <motion.div
                      onClick={flipCard}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') flipCard();
                      }}
                      aria-label={copy.clickOrSpace}
                      animate={
                        reducedMotion
                          ? { rotateY: 0 }
                          : { rotateY: isFlipped ? 180 : 0 }
                      }
                      transition={
                        reducedMotion
                          ? { duration: 0.01 }
                          : { type: 'spring', stiffness: 320, damping: 26 }
                      }
                      className="relative min-h-[290px] sm:min-h-[330px] preserve-3d cursor-pointer select-none"
                    >
                      {/* FRONT FACE */}
                      <div
                        className={`backface-hidden absolute inset-0 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)] shadow-[var(--shadow-card)] p-6 sm:p-7 flex flex-col justify-between ${
                          reducedMotion && isFlipped ? 'opacity-0 pointer-events-none' : 'opacity-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="pink">{copy.cardFrontBadge}</Badge>
                          <div className="flex items-center gap-2">
                            {knownCardIds.has(currentCard.id) && (
                              <span className="text-[13px] font-semibold text-[var(--green-dark)] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-4 h-4" /> {copy.knownTag}
                              </span>
                            )}
                            <span className="text-[13px] text-[var(--muted)] inline-flex items-center gap-1">
                              <RotateCw className="w-3.5 h-3.5" /> {copy.clickOrSpace}
                            </span>
                          </div>
                        </div>

                        <div className="my-auto py-5 text-center space-y-4">
                          <p className="font-display text-[21px] sm:text-[25px] font-semibold leading-relaxed text-[var(--ink)]">
                            {currentCard.front}
                          </p>
                          {showHint && (
                            <p className="inline-block rounded-[14px] bg-[var(--yellow-light)] px-4 py-2 text-[13px] text-[var(--ink)] border border-[var(--line)]">
                              💡 {copy.hintPrefix} {currentCard.hint}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-[var(--line)]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playArenaSfx('click', muted);
                              setShowHint((s) => !s);
                            }}
                            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer py-1"
                          >
                            <HelpCircle className="w-4 h-4" />
                            <span>{showHint ? copy.hideHint : copy.showHint}</span>
                          </button>

                          <span className="text-[12px] text-[var(--muted)]">{copy.navKeysHint}</span>
                        </div>
                      </div>

                      {/* BACK FACE */}
                      <div
                        style={reducedMotion ? undefined : { transform: 'rotateY(180deg)' }}
                        className={`backface-hidden absolute inset-0 rounded-[20px] border border-[var(--green)]/45 bg-[var(--green-light)]/45 bg-[var(--surface)] shadow-[var(--shadow-card)] p-6 sm:p-7 flex flex-col justify-between ${
                          reducedMotion && !isFlipped ? 'opacity-0 pointer-events-none' : 'opacity-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="green">{copy.cardBackBadge}</Badge>
                          <span className="text-[13px] text-[var(--muted)] inline-flex items-center gap-1">
                            <RotateCw className="w-3.5 h-3.5" /> {copy.clickOrSpace}
                          </span>
                        </div>

                        <div className="my-auto py-5 text-center">
                          <p className="font-display text-[18px] sm:text-[21px] font-semibold leading-relaxed text-[var(--green-dark)] dark:text-[#7CE0B0]">
                            {currentCard.back}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-[var(--line)]">
                          <span className="text-[12px] text-[var(--muted)]">{copy.navKeysHint}</span>
                          <span className="text-[12px] font-semibold text-[var(--green)]">
                            {isEn ? 'Tap to flip back' : 'Klik untuk balik lagi'}
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => goCard(-1)}
                      leftIcon={<ChevronLeft className="w-4 h-4" />}
                    >
                      {copy.prevBtn}
                    </Button>

                    <div className="flex items-center gap-2 flex-1 justify-center">
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => markCardStatus('review')}
                        leftIcon={<RotateCw className="w-4 h-4 text-[var(--yellow)]" />}
                      >
                        {copy.needReviewBtn}
                      </Button>

                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => markCardStatus('known')}
                        leftIcon={<CheckCircle2 className="w-4 h-4" />}
                      >
                        {copy.knownBtn}
                      </Button>
                    </div>

                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => goCard(1)}
                      rightIcon={<ChevronRight className="w-4 h-4" />}
                    >
                      {copy.nextBtn}
                    </Button>
                  </div>

                  {allFlashcardsMastered && (
                    <Card
                      tone="green"
                      padding="md"
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                    >
                      <div className="flex items-start gap-3">
                        <Trophy className="w-6 h-6 text-[var(--green)] shrink-0 mt-0.5" />
                        <div>
                          <h3 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                            {copy.allMasteredTitle(flashcards.length)}
                          </h3>
                          <p className="text-[13px] text-[var(--muted)]">{copy.allMasteredSub}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {!flashcardRewardClaimed && (
                          <button
                            type="button"
                            onClick={(e) => {
                              setFlashcardRewardClaimed(true);
                              sfx.play('success', muted);
                              playArenaSfx('win', muted);
                              triggerReaction('celebrate', 1800);
                              reward({
                                coins: 10,
                                xp: 20,
                                fromElement: e.currentTarget,
                                withSmallConfetti: true,
                              });
                              awardArenaReward(20, 10, copy.masteredToast, {
                                mode: 'flashcards',
                                totalItems: flashcards.length,
                                correctCount: flashcards.length,
                              }).catch(() => {});
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-[14px] bg-[var(--pink)] text-white text-[14px] font-semibold cursor-pointer"
                          >
                            <Coins className="w-4 h-4" />
                            <span>{copy.claimMasteryBtn}</span>
                          </button>
                        )}
                        <Button
                          variant="primary"
                          size="md"
                          onClick={() => setActiveTab('quiz')}
                          rightIcon={<ChevronRight className="w-4 h-4" />}
                        >
                          {copy.goToQuiz}
                        </Button>
                      </div>
                    </Card>
                  )}
                </div>
              )}
            </section>
          )}

          {/* MODE 2: QUIZ */}
          {activeTab === 'quiz' && (
            <section className="max-w-3xl mx-auto space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {quizCombo >= 2 ? (
                  <Badge variant="pink">
                    <Flame className="w-3.5 h-3.5" /> Combo x{quizCombo}
                  </Badge>
                ) : (
                  <span className="text-[13px] text-[var(--muted)] tabular-nums">
                    {copy.activeQuestions(quizQuestions.length)}
                  </span>
                )}

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={generating}
                  onClick={() => {
                    if (sourceMode === 'starter') {
                      playArenaSfx('click', muted);
                      resetQuiz();
                    } else {
                      void handleGenerateWithAi('quiz');
                    }
                  }}
                  leftIcon={<Shuffle className="w-4 h-4" />}
                >
                  {sourceMode === 'starter' ? copy.replayQuiz : copy.reshuffleQuiz}
                </Button>
              </div>

              {!quizFinished && currentQuizQ ? (
                <Card padding="lg" className="space-y-6">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[13px] font-semibold">
                      <span className="text-[var(--green-dark)] tabular-nums">
                        {copy.questionProgress(quizIndex + 1, quizQuestions.length)} ·{' '}
                        {currentQuizQ.type === 'true_false' ? copy.formatTf : copy.formatMcq}
                      </span>
                      <span className="text-[var(--muted)] tabular-nums">
                        {copy.correctCounter} {quizCorrectCount}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {quizQuestions.map((q, idx) => {
                        const record = quizRecords[idx];
                        const cls = record
                          ? record.isCorrect
                            ? 'bg-[var(--green)]'
                            : 'bg-[#DC2626]'
                          : idx === quizIndex
                            ? 'bg-[var(--ink)]'
                            : 'bg-[var(--soft)]';
                        return <div key={q.id} className={`h-2 flex-1 rounded-full ${cls}`} />;
                      })}
                    </div>
                  </div>

                  <h2 className="font-display text-[20px] sm:text-[22px] font-semibold leading-snug text-[var(--ink)]">
                    {currentQuizQ.question}
                  </h2>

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
                        'border-[var(--line)] bg-[var(--soft)]/70 hover:border-[var(--green)] text-[var(--ink)]';
                      if (answered) {
                        if (isCorrectOpt) {
                          btnCls =
                            'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)] font-semibold';
                        } else if (isPicked) {
                          btnCls =
                            'border-[#DC2626] bg-[#FEE2E2] dark:bg-[#3A1E1E] text-[#B91C1C] dark:text-[#FCA5A5]';
                        } else {
                          btnCls =
                            'border-[var(--line)] bg-[var(--soft)]/40 text-[var(--muted)] opacity-70';
                        }
                      }

                      return (
                        <motion.button
                          key={idx}
                          type="button"
                          disabled={answered}
                          onClick={() => handleSelectQuizOption(idx)}
                          animate={
                            reducedMotion
                              ? undefined
                              : answered && isPicked && isCorrectOpt
                                ? { scale: [1, 1.035, 1] }
                                : answered && isPicked && !isCorrectOpt
                                  ? { x: [0, -8, 8, -6, 6, -3, 0] }
                                  : { scale: 1, x: 0 }
                          }
                          transition={
                            answered && isPicked && !isCorrectOpt
                              ? { duration: 0.3 }
                              : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
                          }
                          whileTap={answered || reducedMotion ? undefined : { scale: 0.98 }}
                          className={`w-full min-h-[54px] px-4 py-3 rounded-[16px] border text-left text-[15px] transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${btnCls}`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span className="w-8 h-8 rounded-[10px] bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center text-[13px] font-bold shrink-0">
                              {letter}
                            </span>
                            <span className="leading-snug">{opt}</span>
                          </span>
                          {answered && isCorrectOpt && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                          {answered && isPicked && !isCorrectOpt && (
                            <XCircle className="w-5 h-5 shrink-0" />
                          )}
                        </motion.button>
                      );
                    })}
                  </div>

                  {quizSelected !== null && (
                    <motion.div
                      ref={quizNextBtnRef}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="pt-4 border-t border-[var(--line)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p
                          className={`text-[13px] font-bold uppercase tracking-wider ${
                            quizSelected === currentQuizQ.correctIndex
                              ? 'text-[var(--green-dark)]'
                              : 'text-[#DC2626]'
                          }`}
                        >
                          {quizSelected === currentQuizQ.correctIndex
                            ? copy.correctFeedback
                            : copy.wrongFeedback}
                        </p>
                        <p className="text-[14px] text-[var(--ink)] leading-relaxed">
                          {currentQuizQ.explanation}
                        </p>
                      </div>

                      <Button
                        variant="primary"
                        size="lg"
                        onClick={(e) => handleNextQuizQuestion(e)}
                        rightIcon={<ChevronRight className="w-4 h-4" />}
                        className="shrink-0"
                      >
                        {quizIndex + 1 >= quizQuestions.length ? copy.seeResults : copy.nextQuestion}
                      </Button>
                    </motion.div>
                  )}
                </Card>
              ) : (
                <Card padding="lg" className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--line)]">
                    <div className="flex items-center gap-4">
                      <FrogyMascot
                        mood={
                          quizCorrectCount >= Math.ceil(quizQuestions.length * 0.6)
                            ? 'celebrating'
                            : 'reminder'
                        }
                        equippedHat={user?.equippedHat ?? null}
                        equippedGlasses={user?.equippedGlasses ?? null}
                        equippedMascot={user?.equippedMascot ?? 'frogy'}
                        size="sm"
                      />
                      <div>
                        <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--green-dark)]">
                          {copy.quizSummaryLabel(quizQuestions.length)}
                        </p>
                        <h2 className="font-display text-[24px] font-semibold text-[var(--ink)] tabular-nums">
                          {copy.scoreLabel(
                            quizCorrectCount,
                            quizQuestions.length,
                            Math.round((quizCorrectCount / Math.max(1, quizQuestions.length)) * 100)
                          )}
                        </h2>
                        <p className="text-[13px] text-[var(--muted)] mt-0.5">
                          {quizCorrectCount >= Math.ceil(quizQuestions.length * 0.6)
                            ? copy.quizPassNote
                            : copy.quizRetryNote}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="md"
                        disabled={generating}
                        onClick={() => {
                          if (sourceMode === 'starter') {
                            resetQuiz();
                          } else {
                            void handleGenerateWithAi('quiz');
                          }
                        }}
                        leftIcon={<Shuffle className="w-4 h-4" />}
                      >
                        {sourceMode === 'starter' ? copy.playAgain : copy.reshuffleQuiz}
                      </Button>
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => {
                          setActiveTab('hunter');
                          startBossBattle();
                        }}
                        leftIcon={<Crosshair className="w-4 h-4" />}
                      >
                        {copy.challengeBoss}
                      </Button>
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--line)]">
                    {quizQuestions.map((q, idx) => {
                      const rec = quizRecords[idx];
                      const ok = rec?.isCorrect;
                      return (
                        <div key={q.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[14px] font-semibold text-[var(--ink)]">
                              {idx + 1}. {q.question}
                            </p>
                            {ok ? (
                              <CheckCircle2 className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                            )}
                          </div>
                          <p className="text-[13px] text-[var(--muted)]">
                            {copy.correctAnswerLabel}{' '}
                            <strong className="text-[var(--green-dark)]">
                              {q.options[q.correctIndex]}
                            </strong>
                            {!ok && rec && (
                              <span className="text-[#DC2626]">
                                {' '}
                                · {copy.yourChoiceLabel} {q.options[rec.selectedIndex]}
                              </span>
                            )}
                          </p>
                          <p className="text-[13px] text-[var(--muted)]">{q.explanation}</p>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}
            </section>
          )}

          {/* MODE 3: HUNTER CHALLENGE */}
          {activeTab === 'hunter' && (
            <section className="space-y-5">
              {battlePhase === 'TITLE_MENU' && (
                <Card padding="lg" className="space-y-6">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--pink)]">
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>{copy.bossBadge}</span>
                      </p>
                      <h2 className="font-display text-[22px] font-semibold text-[var(--ink)] mt-1">
                        {copy.chooseBoss}
                      </h2>
                      <p className="text-[14px] text-[var(--muted)] mt-1">{copy.chooseBossDesc}</p>
                    </div>

                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => startBossBattle()}
                      leftIcon={<Play className="w-5 h-5 fill-current" />}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {copy.startBattle}
                    </Button>
                  </div>

                  {/* Hunter Rank & XP Hunt Progress Bar */}
                  <div className="rounded-[16px] border border-[var(--line)] bg-[var(--soft)]/60 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                      <div className="flex items-center gap-2 font-semibold text-[var(--ink)]">
                        <Target className="w-4 h-4 text-[var(--green)]" />
                        <span>
                          {isEn ? 'Hunter Rank:' : 'Rank Hunter:'}{' '}
                          <span className="text-[var(--green-dark)]">{hunterRank.rankName}</span>
                        </span>
                        <span className="text-[var(--muted)] font-normal">
                          · {isEn ? 'Tier' : 'Tingkat'} {hunterRank.tierNumber}/4
                        </span>
                      </div>
                      <span className="text-[12px] font-semibold text-[var(--muted)] tabular-nums">
                        {hunterRank.xp} / {hunterRank.nextXp} XP{' '}
                        {hunterRank.tierNumber < 4
                          ? isEn
                            ? `→ ${hunterRank.nextRankName}`
                            : `→ ${hunterRank.nextRankName}`
                          : ''}
                      </span>
                    </div>
                    <ProgressBar value={hunterRank.progressPct} max={100} height="sm" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {ARENA_HUNTER_TARGETS.map((rawTarget) => {
                      const boss = localizeHunterTarget(rawTarget, language);
                      const active = boss.id === selectedBossId;
                      return (
                        <button
                          key={boss.id}
                          type="button"
                          onClick={() => {
                            playArenaSfx('click', muted);
                            setSelectedBossId(boss.id);
                          }}
                          className={`text-left rounded-[18px] border p-5 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                            active
                              ? 'border-[var(--green)] bg-[var(--green-light)]/50 ring-1 ring-[var(--green)]'
                              : 'border-[var(--line)] bg-[var(--soft)]/60 hover:border-[var(--green)]/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span
                                className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wide text-[#1F2A24]"
                                style={{ backgroundColor: boss.accentColor }}
                              >
                                {boss.rankLabel || boss.difficultyLabel} · {boss.difficultyLabel}
                              </span>
                              <h3 className="font-display text-[18px] font-semibold text-[var(--ink)] mt-2">
                                {boss.name}
                              </h3>
                              <p className="text-[13px] text-[var(--muted)] mt-0.5">
                                {boss.subtitle}
                              </p>
                            </div>
                            <ArenaHunterVisual bossId={boss.id} state="idle" size="sm" />
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[var(--line)] text-[13px] tabular-nums">
                            <div className="text-[var(--muted)]">
                              HP: <strong className="text-[var(--ink)]">{boss.maxHp}</strong>
                            </div>
                            <div className="text-[var(--muted)]">
                              {copy.bossDmgLabel}{' '}
                              <strong className="text-[#DC2626]">-{boss.bossAttackDamage}</strong>
                            </div>
                            <div className="col-span-2 text-[var(--green-dark)] font-semibold">
                              {copy.rewardLabel(boss.rewardXp, boss.rewardCoins)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Card>
              )}

              {battlePhase === 'PLAYING' && currentBossQuestion && (
                <motion.div
                  key={`stage-shake-${critShakeKey}`}
                  animate={
                    !reducedMotion && critShakeKey > 0
                      ? { x: [0, -4, 4, -3, 3, 0] }
                      : { x: 0 }
                  }
                  transition={{ duration: 0.24 }}
                  className="space-y-4"
                >
                  {/* Battle Stage Card (Atmospheric Dark Forest Stage) */}
                  <div className="relative overflow-hidden rounded-[20px] border border-[var(--line)] bg-gradient-to-b from-[#172620] via-[#1C3229] to-[#233E33] p-5 sm:p-7 text-[#F6F4EE]">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                      {/* Player HP */}
                      <div className="sm:col-span-5 space-y-1.5">
                        <div className="flex items-center justify-between text-[13px] font-semibold">
                          <span className="inline-flex items-center gap-1.5">
                            <Heart className="w-4 h-4 text-[var(--pink)] fill-current" />
                            <span>{user?.name?.split(' ')[0] || copy.playerFallback}</span>
                          </span>
                          <span className="tabular-nums">
                            HP {playerHp}/100 ·{' '}
                            <span className={playerHpState.textColor}>{playerHpState.label}</span>
                          </span>
                        </div>
                        <div className="h-3 rounded-full bg-black/35 overflow-hidden">
                          <div
                            className={`h-full w-full origin-left transition-transform duration-300 ${playerHpState.barColor}`}
                            style={{ transform: `scaleX(${Math.max(0, playerHp / 100)})` }}
                          />
                        </div>
                      </div>

                      {/* Round & Combo */}
                      <div className="sm:col-span-2 flex sm:flex-col items-center justify-center gap-2 text-center">
                        <span className="px-3 py-1 rounded-full bg-white/10 text-[12px] font-semibold tabular-nums">
                          {copy.round(bossTurnsCount + 1)}
                        </span>
                        {bossCombo >= 2 ? (
                          <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[#FCD34D]">
                            <Zap className="w-3.5 h-3.5 fill-current" /> Combo x{bossCombo}
                          </span>
                        ) : (
                          <span className="text-[12px] text-white/70 tabular-nums">
                            Combo x{bossCombo}
                          </span>
                        )}
                      </div>

                      {/* Boss HP with white trailing Damage Ghost bar */}
                      <div className="sm:col-span-5 space-y-1.5">
                        <div className="flex items-center justify-between text-[13px] font-semibold">
                          <span className="tabular-nums">
                            HP {bossHp}/{selectedBoss.maxHp} ·{' '}
                            <span className={bossHpState.textColor}>{bossHpState.label}</span>
                          </span>
                          <span className="truncate">{selectedBoss.name}</span>
                        </div>
                        <div className="relative h-3 rounded-full bg-black/35 overflow-hidden">
                          {/* White trailing damage ghost bar */}
                          <div
                            className="absolute inset-0 bg-white/85 origin-left transition-transform duration-500 ease-out"
                            style={{
                              transform: `scaleX(${Math.max(
                                0,
                                Math.min(1, bossGhostHp / Math.max(1, selectedBoss.maxHp))
                              )})`,
                            }}
                          />
                          {/* Actual Boss HP */}
                          <div
                            className="relative z-10 h-full w-full bg-[var(--pink)] origin-left transition-transform duration-200 ease-out"
                            style={{
                              transform: `scaleX(${Math.max(
                                0,
                                Math.min(1, bossHp / Math.max(1, selectedBoss.maxHp))
                              )})`,
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 grid grid-cols-2 items-center justify-items-center gap-4 min-h-[165px] sm:min-h-[195px]">
                      <div className="relative flex flex-col items-center">
                        <AnimatePresence>
                          {floatingPopup?.target === 'player' && (
                            <motion.span
                              key={floatingPopup.key}
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: -18 }}
                              exit={{ opacity: 0, y: -32 }}
                              className="absolute -top-6 z-20 font-display text-[18px] sm:text-[20px] font-bold text-[#FCA5A5]"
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
                            mood={
                              playerAnim === 'hurt'
                                ? 'reminder'
                                : bossCombo >= 2
                                  ? 'celebrating'
                                  : 'studying'
                            }
                            equippedHat={user?.equippedHat ?? null}
                            equippedGlasses={user?.equippedGlasses ?? null}
                            equippedMascot={user?.equippedMascot ?? 'frogy'}
                            size="md"
                          />
                        </div>
                      </div>

                      <div className="relative flex flex-col items-center">
                        <AnimatePresence>
                          {floatingPopup?.target === 'boss' && (
                            <motion.span
                              key={floatingPopup.key}
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: -20 }}
                              exit={{ opacity: 0, y: -34 }}
                              className={`absolute -top-6 z-20 font-display text-[18px] sm:text-[22px] font-bold ${
                                floatingPopup.tone === 'crit' ? 'text-[#FCD34D]' : 'text-[#6EE7B7]'
                              }`}
                            >
                              {floatingPopup.text}
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <motion.div
                          animate={
                            reducedMotion
                              ? undefined
                              : bossAnim === 'defeated'
                                ? { scale: [1, 1.08, 0.25], opacity: [1, 1, 0], rotate: [0, -8, 18] }
                                : bossAnim === 'hit'
                                  ? { x: [0, -7, 7, -5, 5, 0] }
                                  : { scale: 1, opacity: 1, x: 0, rotate: 0 }
                          }
                          transition={
                            bossAnim === 'defeated'
                              ? { duration: 0.55, ease: 'easeInOut' }
                              : { duration: 0.28 }
                          }
                        >
                          <ArenaHunterVisual bossId={selectedBoss.id} state={bossAnim} size="lg" />
                        </motion.div>
                      </div>
                    </div>

                    <div className="mt-4 rounded-[12px] bg-black/30 px-4 py-2.5 text-center text-[13px] sm:text-[14px] font-medium text-white/95">
                      {combatLog}
                    </div>
                  </div>

                  {/* Hunter Strike Question Card */}
                  <Card padding="lg" className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="green">
                        {currentBossQuestion.difficulty === 'hard'
                          ? copy.attackMcqHard
                          : currentBossQuestion.difficulty === 'medium'
                            ? copy.attackMcqMedium
                            : copy.attackMcqEasy}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => setBattlePhase('TITLE_MENU')}
                        className="text-[13px] font-semibold text-[var(--muted)] hover:text-[#DC2626] cursor-pointer"
                      >
                        {copy.backToBossSelect}
                      </button>
                    </div>

                    <h3 className="font-display text-[19px] sm:text-[21px] font-semibold text-[var(--ink)] leading-snug">
                      {currentBossQuestion.question}
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {currentBossQuestion.options.map((opt, idx) => {
                        const answered = bossSelectedOpt !== null;
                        const isRight = idx === currentBossQuestion.correctIndex;
                        const isPicked = bossSelectedOpt === idx;
                        const letter = String.fromCharCode(65 + idx);

                        let cls =
                          'border-[var(--line)] bg-[var(--soft)]/70 hover:border-[var(--green)] text-[var(--ink)]';
                        if (answered) {
                          if (isRight) {
                            cls =
                              'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)] font-semibold';
                          } else if (isPicked) {
                            cls =
                              'border-[#DC2626] bg-[#FEE2E2] dark:bg-[#3A1E1E] text-[#B91C1C] dark:text-[#FCA5A5]';
                          } else {
                            cls = 'border-[var(--line)] opacity-60';
                          }
                        }

                        return (
                          <motion.button
                            key={idx}
                            type="button"
                            disabled={answered}
                            onClick={() => handleBossAttackAnswer(idx)}
                            animate={
                              reducedMotion
                                ? undefined
                                : answered && isPicked && isRight
                                  ? { scale: [1, 1.035, 1] }
                                  : answered && isPicked && !isRight
                                    ? { x: [0, -8, 8, -6, 6, -3, 0] }
                                    : { scale: 1, x: 0 }
                            }
                            transition={
                              answered && isPicked && !isRight
                                ? { duration: 0.3 }
                                : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
                            }
                            whileTap={answered || reducedMotion ? undefined : { scale: 0.98 }}
                            className={`min-h-[54px] px-4 py-3 rounded-[16px] border text-left text-[15px] flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <span className="w-8 h-8 rounded-[10px] bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center text-[13px] font-bold shrink-0">
                                {letter}
                              </span>
                              <span>{opt}</span>
                            </span>
                            {answered && isRight && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                            {answered && isPicked && !isRight && (
                              <XCircle className="w-5 h-5 shrink-0" />
                            )}
                          </motion.button>
                        );
                      })}
                    </div>

                    {bossSelectedOpt !== null && (
                      <motion.div
                        ref={bossActionRef}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="rounded-[16px] border border-[var(--line)] bg-[var(--soft)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                      >
                        <p className="text-[14px] text-[var(--ink)] leading-relaxed">
                          <strong className="text-[var(--green-dark)]">
                            {copy.explanationPrefix}{' '}
                          </strong>
                          {currentBossQuestion.explanation}
                        </p>
                        <Button
                          variant="primary"
                          size="md"
                          onClick={(e) => handleNextBossTurn(e)}
                          rightIcon={<ChevronRight className="w-4 h-4" />}
                          className="shrink-0"
                        >
                          {bossHp <= 0
                            ? copy.claimVictory
                            : playerHp <= 0
                              ? copy.viewBattleResult
                              : copy.nextTurn}
                        </Button>
                      </motion.div>
                    )}
                  </Card>
                </motion.div>
              )}

              {(battlePhase === 'VICTORY' || battlePhase === 'GAME_OVER') && (
                <Card padding="lg" className="space-y-6">
                  <div className="flex flex-col md:flex-row items-center justify-between gap-6 pb-6 border-b border-[var(--line)]">
                    <div className="flex items-center gap-5">
                      <FrogyMascot
                        mood={battlePhase === 'VICTORY' ? 'celebrating' : 'reminder'}
                        equippedHat={user?.equippedHat ?? null}
                        equippedGlasses={user?.equippedGlasses ?? null}
                        equippedMascot={user?.equippedMascot ?? 'frogy'}
                        size="md"
                      />
                      <div>
                        <Badge variant={battlePhase === 'VICTORY' ? 'green' : 'pink'}>
                          {battlePhase === 'VICTORY' ? copy.victoryTag : copy.defeatTag}
                        </Badge>
                        <h2 className="font-display text-[24px] sm:text-[28px] font-semibold text-[var(--ink)] mt-2">
                          {battlePhase === 'VICTORY'
                            ? copy.bossDefeatedTitle(selectedBoss.name)
                            : copy.bossDefeatedByTitle(selectedBoss.name)}
                        </h2>
                        <p className="text-[14px] text-[var(--muted)] mt-1">
                          {battlePhase === 'VICTORY'
                            ? copy.victoryDesc(selectedBoss.rewardXp, selectedBoss.rewardCoins)
                            : copy.defeatDesc}
                        </p>
                      </div>
                    </div>

                    <ArenaHunterVisual
                      bossId={selectedBoss.id}
                      state={battlePhase === 'VICTORY' ? 'defeated' : 'idle'}
                      size="md"
                    />
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-[var(--line)] py-2 border-y border-[var(--line)] text-center">
                    <div className="px-2">
                      <p className="text-[13px] text-[var(--muted)]">{copy.correctAnsCount}</p>
                      <p className="text-[20px] font-bold tabular-nums text-[var(--ink)] mt-1">
                        {bossCorrectCount}/{bossTurnsCount}
                      </p>
                    </div>
                    <div className="px-2">
                      <p className="text-[13px] text-[var(--muted)]">{copy.highestCombo}</p>
                      <p className="text-[20px] font-bold tabular-nums text-[var(--pink)] mt-1">
                        x{maxComboReached}
                      </p>
                    </div>
                    <div className="px-2">
                      <p className="text-[13px] text-[var(--muted)]">{copy.remainingFrogyHp}</p>
                      <p className="text-[20px] font-bold tabular-nums text-[var(--green-dark)] mt-1">
                        {playerHp}%
                      </p>
                    </div>
                  </div>

                  {missedBossQuestions.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-[15px] font-semibold text-[var(--ink)]">
                        {copy.missedHeading(missedBossQuestions.length)}
                      </h3>
                      <div className="divide-y divide-[var(--line)]">
                        {missedBossQuestions.map((mq) => (
                          <div key={mq.id} className="py-3 first:pt-0 last:pb-0 text-[13px] space-y-1">
                            <p className="font-semibold text-[var(--ink)]">{mq.question}</p>
                            <p className="text-[var(--green-dark)] font-semibold">
                              {copy.correctAnswerLabel} {mq.options[mq.correctIndex]}
                            </p>
                            <p className="text-[var(--muted)]">{mq.explanation}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => startBossBattle()}
                      leftIcon={<RotateCw className="w-4 h-4" />}
                    >
                      {battlePhase === 'VICTORY' ? copy.fightAgain : copy.tryAgain}
                    </Button>
                    <Button
                      variant="secondary"
                      size="lg"
                      onClick={() => setBattlePhase('TITLE_MENU')}
                    >
                      {copy.chooseAnotherBoss}
                    </Button>
                  </div>
                </Card>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

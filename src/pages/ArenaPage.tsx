import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import {
  ARENA_BOSSES,
  ARENA_STARTER_PACKS,
  ArenaBossProfile,
  ArenaFlashcard,
  ArenaQuizQuestion,
  BossId,
  playArenaSfx,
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

function getHpStateLabel(hp: number, maxHp: number): { label: string; barColor: string; textColor: string } {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio > 0.55) {
    return {
      label: 'AMAN',
      barColor: 'bg-[#10b981] dark:bg-[#64ffda]',
      textColor: 'text-[#047857] dark:text-[#64ffda]',
    };
  }
  if (ratio > 0.25) {
    return {
      label: 'WASPADA',
      barColor: 'bg-[#f59e0b]',
      textColor: 'text-[#b45309] dark:text-[#fbbf24]',
    };
  }
  return {
    label: 'KRITIS',
    barColor: 'bg-[#ef4444]',
    textColor: 'text-[#dc2626] dark:text-[#fb7185]',
  };
}

export function ArenaPage() {
  const { user, firebaseUser, files, awardArenaReward, showToast } = useApp();

  // Primary Arena State
  const [activeTab, setActiveTab] = useState<ArenaTab>('flashcards');
  const [muted, setMuted] = useState(false);

  // Source / Generator Controls
  const [sourceMode, setSourceMode] = useState<SourceMode>('starter');
  const [starterPackId, setStarterPackId] = useState<string>(ARENA_STARTER_PACKS[0].id);
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [customTopic, setCustomTopic] = useState<string>('');
  const [generating, setGenerating] = useState(false);
  const [generatingStage, setGeneratingStage] = useState<string>('Menyusun Soal...');
  const [extractedPreviewLabel, setExtractedPreviewLabel] = useState<string>('');
  const [aiError, setAiError] = useState<string | null>(null);

  // Active Decks
  const starterPack = useMemo(
    () => ARENA_STARTER_PACKS.find((p) => p.id === starterPackId) || ARENA_STARTER_PACKS[0],
    [starterPackId]
  );

  const [deckTitle, setDeckTitle] = useState<string>(starterPack.title);
  const [flashcards, setFlashcards] = useState<ArenaFlashcard[]>(starterPack.flashcards);

  // Quiz State
  const [quizFormat, setQuizFormat] = useState<QuizFormat>('mcq');
  const [customQuizQuestions, setCustomQuizQuestions] = useState<ArenaQuizQuestion[] | null>(null);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizSelected, setQuizSelected] = useState<number | null>(null);
  const [quizRecords, setQuizRecords] = useState<QuizAnswerRecord[]>([]);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizCombo, setQuizCombo] = useState(0);
  const [quizRewardClaimed, setQuizRewardClaimed] = useState(false);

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
  const [combatLog, setCombatLog] = useState<string>('Pilih serangan jawaban yang tepat!');
  const [playerAnim, setPlayerAnim] = useState<'idle' | 'attack' | 'hurt'>('idle');
  const [bossAnim, setBossAnim] = useState<'idle' | 'hit' | 'attack' | 'defeated'>('idle');
  const [floatingPopup, setFloatingPopup] = useState<{
    target: 'player' | 'boss';
    text: string;
    tone: 'crit' | 'hit' | 'hurt';
    key: number;
  } | null>(null);
  const [bossRewardClaimed, setBossRewardClaimed] = useState(false);

  const selectedBoss: ArenaBossProfile = useMemo(
    () => ARENA_BOSSES.find((b) => b.id === selectedBossId) || ARENA_BOSSES[0],
    [selectedBossId]
  );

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
      setDeckTitle(pack.title);
      setFlashcards(pack.flashcards);
      setCustomQuizQuestions(null);
      setBossDeck(pack.bossQuestions);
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
    []
  );

  // Active 5-question Quiz array
  const quizQuestions: ArenaQuizQuestion[] = useMemo(() => {
    if (customQuizQuestions && customQuizQuestions.length > 0) {
      return customQuizQuestions;
    }
    if (quizFormat === 'mcq') return starterPack.mcqQuestions;
    if (quizFormat === 'true_false') return starterPack.tfQuestions;
    // mixed 5: 3 MCQ + 2 True/False
    return [
      ...starterPack.mcqQuestions.slice(0, 3),
      ...starterPack.tfQuestions.slice(0, 2),
    ];
  }, [customQuizQuestions, quizFormat, starterPack]);

  const resetQuiz = useCallback((nextFormat?: QuizFormat) => {
    if (nextFormat) {
      setQuizFormat(nextFormat);
      setCustomQuizQuestions(null);
    }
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
    setExtractedPreviewLabel('Memindai isi file...');
    extractStudyFileContext(chosenFile, firebaseUser?.uid)
      .then((res) => {
        if (cancelled) return;
        if (res.detailLabel) {
          setExtractedPreviewLabel(res.detailLabel);
        } else if (chosenFile.notes?.trim()) {
          setExtractedPreviewLabel('Catatan pribadi tersedia');
        } else {
          setExtractedPreviewLabel('Buka file sekali di Study Drive agar teks dapat dibaca AI');
        }
      })
      .catch(() => {
        if (!cancelled) setExtractedPreviewLabel('');
      });
    return () => {
      cancelled = true;
    };
  }, [sourceMode, selectedFileId, files, firebaseUser?.uid]);

  // AI Deck Generation Handler
  const handleGenerateWithAi = async () => {
    setAiError(null);
    const chosenFile = sourceMode === 'file' ? files.find((f) => f.id === selectedFileId) : null;
    const topicText =
      sourceMode === 'topic'
        ? customTopic.trim()
        : sourceMode === 'starter'
          ? starterPack.title
          : '';

    if (sourceMode === 'file' && !chosenFile) {
      setAiError('Pilih materi dari Study Drive terlebih dahulu.');
      return;
    }
    if (sourceMode === 'topic' && !topicText) {
      setAiError('Ketik topik pelajaran yang ingin dibuatkan soal terlebih dahulu.');
      return;
    }

    setGenerating(true);
    try {
      let materialExcerpt = '';
      let materialImage: { base64: string; mimeType: string } | null = null;
      const notesExcerpt = chosenFile?.notes || '';

      if (sourceMode === 'file' && chosenFile) {
        setGeneratingStage('Membaca isi file...');
        const extracted = await extractStudyFileContext(chosenFile, firebaseUser?.uid);
        materialExcerpt = extracted.text;
        materialImage = extracted.materialImage;
        if (extracted.detailLabel) {
          setExtractedPreviewLabel(extracted.detailLabel);
        }
        if (!materialExcerpt && !materialImage && notesExcerpt.trim().length < 25) {
          throw new Error(
            `Isi dokumen "${chosenFile.title}" belum dapat dibaca di perangkat ini. Buka file tersebut sebentar di Study Drive atau ketik topiknya di tab Topik Bebas.`
          );
        }
      }

      setGeneratingStage('Menyusun Soal AI...');
      const targetMode = activeTab === 'flashcards' ? 'flashcards' : activeTab === 'boss' ? 'boss' : 'quiz';
      const data = await apiRequest<{
        deckTitle: string;
        flashcards?: ArenaFlashcard[];
        questions?: ArenaQuizQuestion[];
      }>('/api/arena/generate', {
        method: 'POST',
        body: JSON.stringify({
          mode: targetMode,
          quizFormat,
          topic: topicText,
          fileTitle: chosenFile?.title,
          materialExcerpt,
          notesExcerpt,
          materialImage,
        }),
      });

      setDeckTitle(data.deckTitle || chosenFile?.title || topicText);

      if (targetMode === 'flashcards' && data.flashcards && data.flashcards.length > 0) {
        setFlashcards(data.flashcards);
        setCardIndex(0);
        setIsFlipped(false);
        setShowHint(false);
        setKnownCardIds(new Set());
        setReviewCardIds(new Set());
        setFlashcardRewardClaimed(false);
        showToast('Flashcard AI Siap!', `${data.flashcards.length} kartu hafalan dibuat untukmu`, 'sage');
      } else if (targetMode === 'quiz' && data.questions && data.questions.length > 0) {
        setCustomQuizQuestions(data.questions);
        setQuizIndex(0);
        setQuizSelected(null);
        setQuizRecords([]);
        setQuizFinished(false);
        setQuizCombo(0);
        setQuizRewardClaimed(false);
        showToast('Kuis 5 Soal AI Siap!', `Paket "${data.deckTitle}" siap dikerjakan`, 'sage');
      } else if (targetMode === 'boss' && data.questions && data.questions.length > 0) {
        setBossDeck(data.questions);
        setBattlePhase('TITLE_MENU');
        showToast('Dek Boss Battle AI Siap!', `${data.questions.length} soal serangan siap dipakai`, 'pink');
      }
    } catch (err: any) {
      setAiError(err?.message || 'Gagal membuat soal AI. Periksa koneksi atau konfigurasi server.');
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
        awardArenaReward(xp, coins, `Kuis ${deckTitle} Selesai!`).catch(() => {});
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
    const boss = bossOverride || selectedBoss;
    playArenaSfx('click', muted);
    setPlayerHp(100);
    setBossHp(boss.maxHp);
    setBossQuestionIndex(0);
    setBossSelectedOpt(null);
    setBossCombo(0);
    setMaxComboReached(0);
    setBossCorrectCount(0);
    setBossTurnsCount(0);
    setMissedBossQuestions([]);
    setCombatLog(`${boss.name} muncul! Jawab soal MCQ dengan tepat untuk melancarkan serangan.`);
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
          ? `SERANGAN KRITIKAL x${nextCombo}! Frogy menghantam ${selectedBoss.name} sebesar ${dmg} DMG!`
          : `Tepat sasaran! Serangan Frogy mengurangi ${dmg} HP ${selectedBoss.name}.`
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
      setCombatLog(
        `Meleset! ${selectedBoss.name} membalas menyerangmu (-${dmg} HP). Simak penjelasan di bawah!`
      );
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
        awardArenaReward(
          selectedBoss.rewardXp,
          selectedBoss.rewardCoins,
          `${selectedBoss.name} Tumbang!`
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
    setCombatLog(`Giliran baru! Pilih jawaban MCQ untuk menyerang ${selectedBoss.name}.`);
  };

  const playerHpState = getHpStateLabel(playerHp, 100);
  const bossHpState = getHpStateLabel(bossHp, selectedBoss.maxHp);

  return (
    <div className="space-y-6">
      {/* Arena Header + Mode Switcher */}
      <section className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
              <Swords className="w-4 h-4" />
              <span>FrogyStudy Battle & Active Recall</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0a192f] dark:text-[#e6f1ff]">
              Arena Latihan &amp; Lawan Boss
            </h1>
            <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1]">
              Uji ingatan lewat Flashcard, taklukkan Kuis 5 Soal (MCQ &amp; Benar/Salah), atau kalahkan Boss RPG dari materimu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              aria-label={muted ? 'Nyalakan efek suara' : 'Bisukan efek suara'}
            >
              {muted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />}
              <span>{muted ? 'Suara Mati' : 'Efek Suara'}</span>
            </button>

            <div className="inline-flex p-1 rounded-xl bg-[#e6f1ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
              {[
                { id: 'flashcards' as ArenaTab, label: 'Flashcards', icon: Layers },
                { id: 'quiz' as ArenaTab, label: 'Kuis 5 Soal', icon: CheckCircle2 },
                { id: 'boss' as ArenaTab, label: 'Boss RPG', icon: Swords },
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
                Sumber Materi Latihan
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554]">
                {[
                  { id: 'starter' as SourceMode, label: 'Paket Siap' },
                  { id: 'file' as SourceMode, label: 'Study Drive' },
                  { id: 'topic' as SourceMode, label: 'Topik Bebas' },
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
                    Pilih Paket Materi Bawaan (Langsung Main)
                  </label>
                  <select
                    id="starter-select"
                    value={starterPackId}
                    onChange={(e) => applyStarterPack(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-medium text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  >
                    {ARENA_STARTER_PACKS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.subject} — {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {sourceMode === 'file' && (
                <div>
                  <label htmlFor="drive-file-select" className="block text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1.5">
                    Pilih File dari Study Drive Kamu
                  </label>
                  <select
                    id="drive-file-select"
                    value={selectedFileId}
                    onChange={(e) => setSelectedFileId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-medium text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                  >
                    {files.length === 0 ? (
                      <option value="">Belum ada file di Study Drive</option>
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
                    Masukkan Topik Kuliah / Pelajaran Apa Saja
                  </label>
                  <input
                    id="topic-input"
                    type="text"
                    value={customTopic}
                    onChange={(e) => setCustomTopic(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleGenerateWithAi();
                    }}
                    placeholder="Contoh: Normalisasi Database 3NF, Sistem Operasi Deadlock, atau Hukum Faraday"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] placeholder:text-[#8892b0] focus:outline-none focus:border-[#64ffda]"
                  />
                </div>
              )}
            </div>

            <div className="lg:col-span-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateWithAi}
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
                        ? 'Buat Flashcard AI'
                        : activeTab === 'boss'
                          ? 'Buat Soal Boss AI'
                          : 'Buat 5 Soal AI'}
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

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4a6285] dark:text-[#8892b0]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <BookOpen className="w-3.5 h-3.5 text-[#FF4081]" />
              Dek aktif: <strong className="text-[#0a192f] dark:text-[#e6f1ff]">{deckTitle}</strong>
              {sourceMode === 'file' && extractedPreviewLabel && (
                <span className="ml-1 text-[#0f766e] dark:text-[#64ffda]">
                  · {extractedPreviewLabel}
                </span>
              )}
            </span>
            <span className="font-mono">
              {activeTab === 'flashcards'
                ? `${flashcards.length} kartu hafalan`
                : activeTab === 'quiz'
                  ? `${quizQuestions.length} soal aktif`
                  : `${bossDeck.length} amunisi MCQ Boss`}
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
                  Kartu {Math.min(cardIndex + 1, flashcards.length)} dari {flashcards.length}
                </span>
                <span className="font-mono text-[#0f766e] dark:text-[#64ffda]">
                  Hafal: {knownCardIds.size}/{flashcards.length} · Ulang: {reviewCardIds.size}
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
                <span>Acak</span>
              </button>
              <button
                type="button"
                onClick={resetFlashcards}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Reset</span>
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
                aria-label="Klik untuk membalik kartu flashcard"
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
                    {isFlipped ? 'JAWABAN & PENJELASAN' : 'PERTANYAAN / KONSEP'}
                  </span>

                  <div className="flex items-center gap-2">
                    {knownCardIds.has(currentCard.id) && (
                      <span className="text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Hafal
                      </span>
                    )}
                    <span className="text-xs text-[#4a6285] dark:text-[#8892b0] inline-flex items-center gap-1">
                      <RotateCw className="w-3.5 h-3.5" /> Klik / Spasi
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
                        💡 Petunjuk: {currentCard.hint}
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
                    <span>{showHint ? 'Sembunyikan Petunjuk' : 'Lihat Petunjuk'}</span>
                  </button>

                  <span className="text-xs font-mono text-[#4a6285] dark:text-[#8892b0]">
                    ← Sebelum · Berikut →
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
                  <span>Sebelumnya</span>
                </button>

                <button
                  type="button"
                  onClick={() => markCardStatus('review')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 hover:bg-[#f59e0b]/20 text-sm font-semibold text-[#b45309] dark:text-[#fbbf24] cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>Perlu Ulang</span>
                </button>

                <button
                  type="button"
                  onClick={() => markCardStatus('known')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] dark:bg-[#64ffda] dark:hover:bg-[#4ce6c2] text-white dark:text-[#0a192f] text-sm font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Sudah Hafal</span>
                </button>

                <button
                  type="button"
                  onClick={() => goCard(1)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] cursor-pointer"
                >
                  <span>Berikutnya</span>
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
                        Semua {flashcards.length} Flashcard Sudah Hafal!
                      </h3>
                      <p className="text-xs sm:text-sm text-[#324a6d] dark:text-[#a8b2d1]">
                        Siap menguji pemahamanmu di Kuis 5 Soal atau langsung tantang Boss Battle?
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
                          awardArenaReward(20, 10, 'Semua Flashcard Dikuasai!').catch(() => {});
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-xs sm:text-sm font-bold cursor-pointer"
                      >
                        <Coins className="w-4 h-4" />
                        <span>Klaim +20 XP &amp; +10 Koin</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('quiz')}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      <span>Lanjut ke Kuis 5 Soal</span>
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
      {/* TAB 2: 5-QUESTION INTERACTIVE QUIZ (MCQ / TRUE-FALSE / MIXED)         */}
      {/* ===================================================================== */}
      {activeTab === 'quiz' && (
        <section className="max-w-3xl mx-auto space-y-5">
          {/* Format Picker Bar */}
          <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'mcq' as QuizFormat, label: '5 Pilihan Ganda (MCQ)' },
                { id: 'true_false' as QuizFormat, label: '5 Benar / Salah' },
                { id: 'mixed' as QuizFormat, label: 'Campuran 5 Soal' },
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
                onClick={() => resetQuiz()}
                className="inline-flex items-center gap-1 text-[#0f766e] dark:text-[#64ffda] font-semibold cursor-pointer hover:underline"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Ulangi Kuis</span>
              </button>
            </div>
          </div>

          {!quizFinished && currentQuizQ ? (
            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-8 shadow-sm space-y-6">
              {/* Progress Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-[#0f766e] dark:text-[#64ffda]">
                    Soal {quizIndex + 1} / {quizQuestions.length} ·{' '}
                    {currentQuizQ.type === 'true_false' ? 'Benar / Salah' : 'Pilihan Ganda'}
                  </span>
                  <span className="font-mono text-[#4a6285] dark:text-[#8892b0]">
                    Benar: {quizCorrectCount}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {quizQuestions.map((q, idx) => {
                    const record = quizRecords[idx];
                    const cls = record
                      ? record.isCorrect
                        ? 'bg-[#10b981] dark:bg-[#64ffda]'
                        : 'bg-[#ef4444]'
                      : idx === quizIndex
                        ? 'bg-[#FF4081]'
                        : 'bg-[#dbe7f7] dark:bg-[#0a192f]';
                    return <div key={q.id} className={`h-2 rounded-full transition-colors ${cls}`} />;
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
                        'border-[#c5d6ec]/60 dark:border-[#233554]/60 bg-[#f4f8ff]/50 dark:bg-[#0a192f]/50 text-[#4a6285] dark:text-[#8892b0] opacity-70';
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
                        ? 'Jawaban Tepat!'
                        : 'Kurang Tepat — Catat Penjelasannya:'}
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
                      {quizIndex + 1 >= quizQuestions.length ? 'Lihat Hasil Kuis' : 'Soal Berikutnya'}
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
                    mood={quizCorrectCount >= 3 ? 'celebrating' : 'reminder'}
                    equippedHat={user?.equippedHat ?? null}
                    equippedGlasses={user?.equippedGlasses ?? null}
                    equippedMascot={user?.equippedMascot ?? 'frogy'}
                    size="sm"
                  />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#0f766e] dark:text-[#64ffda]">
                      Ringkasan Kuis 5 Soal
                    </p>
                    <h2 className="font-display text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                      Skor: {quizCorrectCount} / {quizQuestions.length} Benar (
                      {Math.round((quizCorrectCount / Math.max(1, quizQuestions.length)) * 100)}%)
                    </h2>
                    <p className="text-xs sm:text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                      {quizCorrectCount >= 3
                        ? 'Mantap! Hadiah XP & Koin sudah otomatis masuk ke akunmu.'
                        : 'Coba ulas pembahasan di bawah lalu main ulang atau buka Flashcard dulu!'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => resetQuiz()}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4" />
                    <span>Main Lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('boss')}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-sm font-bold cursor-pointer"
                  >
                    <Swords className="w-4 h-4" />
                    <span>Tantang Boss!</span>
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
                        Jawaban benar:{' '}
                        <strong className="text-[#0f766e] dark:text-[#64ffda]">
                          {q.options[q.correctIndex]}
                        </strong>
                        {!ok && rec && (
                          <span> · Pilihanmu: {q.options[rec.selectedIndex]}</span>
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
                    <Swords className="w-4 h-4" /> Boss Battle MCQ
                  </span>
                  <h2 className="font-display text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                    Pilih Boss Lawanmu
                  </h2>
                  <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-1">
                    Jawab MCQ benar berturut-turut untuk memicu serangan Kritikal. Jawaban salah membuat Boss balik menyerang!
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => startBossBattle()}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-2xl bg-[#FF4081] hover:bg-[#e73370] text-white font-display text-base font-bold shadow-md transition-transform active:scale-95 cursor-pointer shrink-0"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>Mulai Pertarungan!</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {ARENA_BOSSES.map((boss) => {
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
                          DMG Boss: <strong className="text-[#ef4444]">-{boss.bossAttackDamage}</strong>
                        </div>
                        <div className="col-span-2 text-[#0f766e] dark:text-[#64ffda] font-semibold">
                          Hadiah: +{boss.rewardXp} XP · +{boss.rewardCoins} Koin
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
                        <span>{user?.name?.split(' ')[0] || 'Pelajar Frogy'}</span>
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
                      Ronde {bossTurnsCount + 1}
                    </span>
                    {bossCombo >= 2 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#fbbf24]">
                        <Zap className="w-3.5 h-3.5 fill-current" /> Combo x{bossCombo}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#8892b0]">Combo x{bossCombo}</span>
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
                    Serangan MCQ · Level{' '}
                    {currentBossQuestion.difficulty === 'hard'
                      ? 'Sulit (+10 Bonus DMG)'
                      : currentBossQuestion.difficulty === 'medium'
                        ? 'Sedang (+5 Bonus DMG)'
                        : 'Dasar'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBattlePhase('TITLE_MENU')}
                    className="text-xs font-semibold text-[#4a6285] dark:text-[#8892b0] hover:text-[#ef4444] cursor-pointer"
                  >
                    Mundur ke Pemilihan Boss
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
                      <strong className="text-[#0f766e] dark:text-[#64ffda]">Penjelasan: </strong>
                      {currentBossQuestion.explanation}
                    </p>
                    <button
                      type="button"
                      onClick={handleNextBossTurn}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#e73370] text-white text-sm font-bold shrink-0 cursor-pointer"
                    >
                      <span>
                        {bossHp <= 0
                          ? 'Klaim Kemenangan!'
                          : playerHp <= 0
                            ? 'Lihat Hasil Pertarungan'
                            : 'Giliran Berikutnya'}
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
                      {battlePhase === 'VICTORY' ? 'Kemenangan Mutlak!' : 'HP Frogy Habis'}
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                      {battlePhase === 'VICTORY'
                        ? `${selectedBoss.name} Berhasil Dikalahkan!`
                        : `Ditaklukkan oleh ${selectedBoss.name}`}
                    </h2>
                    <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-1">
                      {battlePhase === 'VICTORY'
                        ? `Hadiah +${selectedBoss.rewardXp} XP dan +${selectedBoss.rewardCoins} Koin telah ditambahkan ke akunmu!`
                        : 'Jangan menyerah! Pelajari ulang materi yang terlewat di bawah lalu bangkit kembali.'}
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
                  <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">Jawaban Benar</p>
                  <p className="font-mono text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                    {bossCorrectCount}/{bossTurnsCount}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] p-3.5">
                  <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">Combo Tertinggi</p>
                  <p className="font-mono text-xl font-bold text-[#FF4081] mt-1">x{maxComboReached}</p>
                </div>
                <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] p-3.5">
                  <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">Sisa HP Frogy</p>
                  <p className="font-mono text-xl font-bold text-[#0f766e] dark:text-[#64ffda] mt-1">
                    {playerHp}%
                  </p>
                </div>
              </div>

              {missedBossQuestions.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    Catatan Soal yang Sempat Terlewat ({missedBossQuestions.length}):
                  </h3>
                  {missedBossQuestions.map((mq) => (
                    <div
                      key={mq.id}
                      className="rounded-2xl border border-[#ef4444]/35 bg-[#ef4444]/8 p-3.5 text-xs sm:text-sm space-y-1"
                    >
                      <p className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">{mq.question}</p>
                      <p className="text-[#0f766e] dark:text-[#64ffda] font-semibold">
                        Jawaban Benar: {mq.options[mq.correctIndex]}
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
                  <span>{battlePhase === 'VICTORY' ? 'Lawan Lagi' : 'Bangkit & Coba Lagi'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBattlePhase('TITLE_MENU')}
                  className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer"
                >
                  <span>Pilih Boss Lain</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

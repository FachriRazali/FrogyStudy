import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Layers,
  RotateCw,
  Shuffle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { apiRequest } from '../lib/api';
import {
  ARENA_STARTER_PACKS,
  ArenaFlashcard,
  ArenaQuizQuestion,
  buildRandomizedStarterQuiz,
} from '../lib/arenaData';
import { extractStudyFileContext } from '../lib/studyTextExtractor';
import { LitMascot } from '../components/mascot/LitMascot';
import { getMascotDisplayName, getQuizReactionLine } from '../lib/mascotCopy';
import { Button, Card, SegmentedControl } from '../components/ui';

type PracticeMode = 'flashcards' | 'quiz';
type PracticeView = 'home' | 'play';

interface QuizAnswerRecord {
  question: ArenaQuizQuestion;
  selectedIndex: number;
  isCorrect: boolean;
  estimatedPage: number;
}

export function ArenaPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { files, firebaseUser, language, awardArenaReward, showToast } = useApp();
  const { prefs } = useLitWorkspace();
  const isEn = language === 'en';

  const initialFileId = searchParams.get('fileId') || files[0]?.id || '';
  const [selectedFileId, setSelectedFileId] = useState<string>(initialFileId);
  const [starterPackId, setStarterPackId] = useState<string>(ARENA_STARTER_PACKS[0].id);
  const [sourceKind, setSourceKind] = useState<'file' | 'starter'>(
    files.length > 0 ? 'file' : 'starter'
  );
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(5);

  const [view, setView] = useState<PracticeView>('home');
  const [mode, setMode] = useState<PracticeMode>('flashcards');
  const [generating, setGenerating] = useState(false);

  const [deckTitle, setDeckTitle] = useState<string>('');
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null);
  const [flashcards, setFlashcards] = useState<ArenaFlashcard[]>(ARENA_STARTER_PACKS[0].flashcards);
  const [quizQuestions, setQuizQuestions] = useState<ArenaQuizQuestion[]>(() =>
    buildRandomizedStarterQuiz(ARENA_STARTER_PACKS[0], 'mcq', 5)
  );

  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownIds, setKnownIds] = useState<Set<string>>(new Set());
  const [reviewIds, setReviewIds] = useState<Set<string>>(new Set());
  const [fcDone, setFcDone] = useState(false);

  const [qIndex, setQIndex] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [records, setRecords] = useState<QuizAnswerRecord[]>([]);
  const [quizDone, setQuizDone] = useState(false);

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) || files[0] || null,
    [files, selectedFileId]
  );

  const selectedStarter = useMemo(
    () => ARENA_STARTER_PACKS.find((p) => p.id === starterPackId) || ARENA_STARTER_PACKS[0],
    [starterPackId]
  );

  const currentSourceLabel =
    sourceKind === 'file' && selectedFile ? selectedFile.title : selectedStarter.title;

  const mascotName = getMascotDisplayName(prefs.mascotKind, prefs.mascotNickname);

  const startSession = async (chosenMode: PracticeMode) => {
    setMode(chosenMode);
    setCardIndex(0);
    setFlipped(false);
    setKnownIds(new Set());
    setReviewIds(new Set());
    setFcDone(false);
    setQIndex(0);
    setSelectedOpt(null);
    setRecords([]);
    setQuizDone(false);

    if (sourceKind === 'file' && selectedFile) {
      setGenerating(true);
      setActiveMaterialId(selectedFile.id);
      setDeckTitle(selectedFile.title);
      try {
        const extracted = await extractStudyFileContext(
          selectedFile,
          firebaseUser?.uid || 'guest'
        );
        const contextText = (
          extracted.text ||
          selectedFile.contentText ||
          selectedFile.notes ||
          selectedFile.title
        ).slice(0, 14000);

        const data = await apiRequest<{
          flashcards?: ArenaFlashcard[];
          quizQuestions?: ArenaQuizQuestion[];
        }>('/api/arena/generate', {
          method: 'POST',
          body: JSON.stringify({
            topic: selectedFile.title,
            sourceText: contextText,
            questionCount,
            quizFormat: 'mcq',
            language,
          }),
        });

        if (chosenMode === 'flashcards' && Array.isArray(data.flashcards) && data.flashcards.length > 0) {
          setFlashcards(data.flashcards);
          setView('play');
          return;
        }
        if (chosenMode === 'quiz' && Array.isArray(data.quizQuestions) && data.quizQuestions.length > 0) {
          setQuizQuestions(data.quizQuestions);
          setView('play');
          return;
        }
      } catch {
        showToast(
          isEn ? 'Using fallback practice pack' : 'Memakai paket latihan cadangan',
          isEn
            ? 'AI could not process this file yet — practice is still ready to go.'
            : 'Materi belum bisa diproses AI — latihan tetap siap dijalankan.',
          'sage'
        );
      } finally {
        setGenerating(false);
      }
    } else {
      setActiveMaterialId(null);
      setDeckTitle(selectedStarter.title);
    }

    setFlashcards(selectedStarter.flashcards);
    setQuizQuestions(buildRandomizedStarterQuiz(selectedStarter, 'mcq', questionCount));
    setView('play');
  };

  const handleMarkFlashcard = (known: boolean) => {
    const card = flashcards[cardIndex];
    if (!card) return;
    if (known) {
      setKnownIds((prev) => new Set(prev).add(card.id));
    } else {
      setReviewIds((prev) => new Set(prev).add(card.id));
    }
    if (cardIndex + 1 < flashcards.length) {
      setCardIndex((i) => i + 1);
      setFlipped(false);
    } else {
      setFcDone(true);
      const finalKnown = known ? knownIds.size + 1 : knownIds.size;
      void awardArenaReward(
        40,
        20,
        isEn ? 'Flashcard session completed' : 'Sesi Flashcard selesai',
        {
          mode: 'flashcards',
          totalItems: flashcards.length,
          correctCount: finalKnown,
        }
      );
    }
  };

  const handleAnswerQuiz = (optIndex: number) => {
    if (selectedOpt !== null) return;
    const q = quizQuestions[qIndex];
    if (!q) return;
    setSelectedOpt(optIndex);
    const isCorrect = optIndex === q.correctIndex;
    const estimatedPage = Math.max(1, qIndex + 1);
    setRecords((prev) => [...prev, { question: q, selectedIndex: optIndex, isCorrect, estimatedPage }]);
  };

  const handleNextQuestion = () => {
    if (qIndex + 1 < quizQuestions.length) {
      setQIndex((i) => i + 1);
      setSelectedOpt(null);
    } else {
      setQuizDone(true);
      const correctCount = records.filter((r) => r.isCorrect).length;
      void awardArenaReward(
        50 + correctCount * 10,
        25,
        isEn ? 'Practice quiz completed' : 'Kuis Latihan selesai',
        {
          mode: 'quiz',
          totalItems: quizQuestions.length,
          correctCount,
        }
      );
    }
  };

  /* ==================== ENTRY HOME VIEW ==================== */
  if (view === 'home') {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-[26px] font-bold text-[var(--ink)]">
            {isEn ? 'Practice' : 'Latihan'}
          </h1>
          <p className="text-[14px] text-[var(--muted)]">
            {isEn
              ? 'Test your recall with Flashcards or quick Quizzes built directly from your study materials.'
              : 'Uji ingatanmu lewat Flashcard atau Kuis singkat langsung dari materi kuliah.'}
          </p>
        </div>

        {/* Source picker */}
        <Card padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13.5px] font-semibold text-[var(--ink)]">
              {isEn ? 'Material source' : 'Sumber materi'}
            </span>
            <SegmentedControl<'file' | 'starter'>
              size="sm"
              value={sourceKind}
              onChange={setSourceKind}
              ariaLabel={isEn ? 'Choose practice source' : 'Pilih sumber latihan'}
              options={[
                { value: 'file', label: isEn ? `My files (${files.length})` : `Materiku (${files.length})` },
                { value: 'starter', label: isEn ? 'Starter packs' : 'Contoh bawaan' },
              ]}
            />
          </div>

          {sourceKind === 'file' ? (
            files.length > 0 ? (
              <select
                value={selectedFile?.id || ''}
                onChange={(e) => setSelectedFileId(e.target.value)}
                aria-label={isEn ? 'Select study file' : 'Pilih file materi'}
                className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
              >
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title} ({f.fileType})
                  </option>
                ))}
              </select>
            ) : (
              <div className="rounded-[10px] border border-dashed border-[var(--line)] p-4 flex items-center justify-between gap-3">
                <p className="text-[13px] text-[var(--muted)]">
                  {isEn
                    ? 'You have not uploaded any materials yet. Upload a PDF/slide deck or try a starter pack.'
                    : 'Kamu belum mengunggah materi. Unggah PDF/slide atau coba paket contoh bawaan.'}
                </p>
                <Button variant="secondary" size="sm" onClick={() => navigate('/drive')}>
                  {isEn ? 'Upload' : 'Unggah'}
                </Button>
              </div>
            )
          ) : (
            <select
              value={starterPackId}
              onChange={(e) => setStarterPackId(e.target.value)}
              aria-label={isEn ? 'Select starter pack' : 'Pilih paket latihan bawaan'}
              className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
            >
              {ARENA_STARTER_PACKS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[13px] font-medium text-[var(--muted)]">
              {isEn ? 'Quiz question count' : 'Jumlah soal kuis'}
            </span>
            <div className="flex items-center gap-1.5">
              {([5, 10, 15] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setQuestionCount(cnt)}
                  className={`min-h-[36px] px-3 rounded-full font-mono text-[13px] font-semibold tabular-nums cursor-pointer transition-colors ${
                    questionCount === cnt
                      ? 'bg-[var(--brand)] text-white dark:text-[#13122B]'
                      : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>
        </Card>

        {/* Two clean entry cards: Flashcard & Quiz */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card padding="lg" className="flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-[12px] bg-[var(--brand-50)] text-[var(--brand)] flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-[20px] font-bold text-[var(--ink)]">
                  {isEn ? 'Flashcards' : 'Flashcard'}
                </h2>
                <p className="text-[12.5px] font-medium text-[var(--brand)] truncate">
                  {isEn ? 'from' : 'dari'}: {currentSourceLabel}
                </p>
                <p className="text-[13.5px] text-[var(--muted)] leading-relaxed pt-1">
                  {isEn
                    ? 'Flip concept cards one by one and mark which ones you know or need to review.'
                    : 'Balik kartu konsep satu per satu dan tandai mana yang sudah kamu ingat atau perlu diulang.'}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              disabled={generating || (sourceKind === 'file' && !selectedFile)}
              onClick={() => void startSession('flashcards')}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              {generating && mode === 'flashcards'
                ? isEn
                  ? 'Preparing cards...'
                  : 'Menyiapkan kartu...'
                : isEn
                  ? 'Start Flashcards'
                  : 'Mulai Flashcard'}
            </Button>
          </Card>

          <Card padding="lg" className="flex flex-col justify-between gap-5 border-[var(--action)]/25">
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-[12px] bg-[var(--action-50)] text-[var(--action-deep)] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-[20px] font-bold text-[var(--ink)]">
                  {isEn ? 'Quiz' : 'Kuis'}
                </h2>
                <p className="text-[12.5px] font-medium text-[var(--action-deep)] truncate">
                  {isEn ? 'from' : 'dari'}: {currentSourceLabel}
                </p>
                <p className="text-[13.5px] text-[var(--muted)] leading-relaxed pt-1">
                  {isEn
                    ? `${questionCount} multiple-choice questions with short explanations and direct links back to the pages to review.`
                    : `${questionCount} soal pilihan ganda dengan pembahasan singkat dan tautan langsung ke halaman yang perlu diulang.`}
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={generating || (sourceKind === 'file' && !selectedFile)}
              onClick={() => void startSession('quiz')}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              {generating && mode === 'quiz'
                ? isEn
                  ? 'Generating quiz...'
                  : 'Membuat soal...'
                : isEn
                  ? 'Start Quiz'
                  : 'Mulai Kuis'}
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  /* ==================== FLASHCARD PLAY & RESULTS ==================== */
  if (mode === 'flashcards') {
    const total = flashcards.length;
    const card = flashcards[cardIndex];
    const knownCount = knownIds.size;
    const scorePct = total > 0 ? Math.round((knownCount / total) * 100) : 0;
    const reaction = getQuizReactionLine(prefs.mascotKind, scorePct, language);

    if (fcDone) {
      const reviewCards = flashcards.filter((c) => reviewIds.has(c.id));
      return (
        <div className="max-w-[620px] mx-auto space-y-6">
          <Card padding="lg" className="text-center space-y-5">
            <div className="flex justify-center">
              <LitMascot kind={prefs.mascotKind} mood={reaction.mood} size={76} />
            </div>
            <div className="space-y-1">
              <p className="font-mono text-[32px] font-bold tabular-nums text-[var(--brand)]">
                {knownCount}/{total}
              </p>
              <h1 className="font-display text-[22px] font-bold text-[var(--ink)]">
                {reaction.headline}
              </h1>
              <p className="text-[14px] text-[var(--muted)]">{reaction.body}</p>
            </div>

            {reviewCards.length > 0 && (
              <div className="text-left pt-3 border-t border-[var(--line)] space-y-2.5">
                <h2 className="text-[13px] font-semibold uppercase tracking-[0.05em] text-[var(--muted)]">
                  {isEn
                    ? `Concepts to review (${reviewCards.length})`
                    : `Konsep yang perlu diulang (${reviewCards.length})`}
                </h2>
                <div className="space-y-2">
                  {reviewCards.map((c, idx) => (
                    <div
                      key={c.id}
                      className="rounded-[10px] border border-[var(--line)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[var(--ink)]">{c.front}</p>
                        <p className="text-[12.5px] text-[var(--muted)] mt-0.5">{c.back}</p>
                      </div>
                      {activeMaterialId && (
                        <Link
                          to={`/viewer/${activeMaterialId}?page=${idx + 1}`}
                          className="text-[12px] font-semibold text-[var(--brand)] hover:underline shrink-0"
                        >
                          {isEn ? `Open p. ${idx + 1}` : `Buka hal. ${idx + 1}`}
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Button variant="secondary" onClick={() => setView('home')}>
                {isEn ? 'Back to Practice' : 'Kembali ke Latihan'}
              </Button>
              <Button variant="primary" onClick={() => void startSession('flashcards')}>
                {isEn ? 'Retry Flashcards' : 'Ulangi Flashcard'}
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    return (
      <div className="max-w-[620px] mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView('home')}
            className="inline-flex items-center gap-1.5 min-h-[40px] text-[13.5px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isEn ? 'Back' : 'Kembali'}</span>
          </button>
          <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--muted)]">
            {isEn ? `Card ${cardIndex + 1} / ${total}` : `Kartu ${cardIndex + 1} / ${total}`}
          </span>
          <button
            type="button"
            onClick={() => {
              setFlashcards((prev) => [...prev].sort(() => Math.random() - 0.5));
              setCardIndex(0);
              setFlipped(false);
            }}
            aria-label={isEn ? 'Shuffle cards' : 'Acak kartu'}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--brand)] hover:underline cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>{isEn ? 'Shuffle' : 'Acak'}</span>
          </button>
        </div>

        <p className="text-[12.5px] text-[var(--muted)] truncate">
          {isEn ? 'from' : 'dari'}: {deckTitle}
        </p>

        {card && (
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="w-full min-h-[260px] rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-card)] p-7 flex flex-col items-center justify-center text-center gap-4 cursor-pointer hover:border-[var(--brand)]/40 transition-colors"
          >
            <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
              {flipped
                ? isEn
                  ? 'Answer'
                  : 'Jawaban'
                : isEn
                  ? 'Question · Tap to flip'
                  : 'Pertanyaan · Ketuk untuk balik'}
            </span>
            <p className="font-display text-[20px] sm:text-[22px] font-bold text-[var(--ink)] leading-snug max-w-lg">
              {flipped ? card.back : card.front}
            </p>
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--muted)]">
              <RotateCw className="w-3.5 h-3.5" />
              <span>{isEn ? 'Tap card to flip' : 'Ketuk kartu untuk membalik'}</span>
            </span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" size="lg" onClick={() => handleMarkFlashcard(false)}>
            {isEn ? 'Review again' : 'Perlu diulang'}
          </Button>
          <Button variant="primary" size="lg" onClick={() => handleMarkFlashcard(true)}>
            {isEn ? 'Got it' : 'Sudah paham'}
          </Button>
        </div>
      </div>
    );
  }

  /* ==================== QUIZ PLAY & RESULTS ==================== */
  const totalQ = quizQuestions.length;
  const currentQ = quizQuestions[qIndex];
  const correctTotal = records.filter((r) => r.isCorrect).length;
  const scorePct = totalQ > 0 ? Math.round((correctTotal / totalQ) * 100) : 0;
  const reaction = getQuizReactionLine(prefs.mascotKind, scorePct, language);
  const missedRecords = records.filter((r) => !r.isCorrect);

  if (quizDone) {
    const r = 46;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - scorePct / 100);

    return (
      <div className="max-w-[640px] mx-auto space-y-6">
        <Card padding="lg" className="space-y-6">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 112 112" aria-hidden="true">
                <circle cx="56" cy="56" r={r} fill="none" stroke="var(--line)" strokeWidth="8" />
                <circle
                  cx="56"
                  cy="56"
                  r={r}
                  fill="none"
                  stroke={scorePct >= 70 ? 'var(--brand)' : 'var(--action)'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={offset}
                />
              </svg>
              <span className="absolute font-mono text-[24px] font-bold tabular-nums text-[var(--ink)]">
                {scorePct}%
              </span>
            </div>

            <div className="flex items-center gap-3.5 text-center sm:text-left flex-col sm:flex-row">
              <LitMascot kind={prefs.mascotKind} mood={reaction.mood} size={68} />
              <div className="space-y-1">
                <p className="font-mono text-[12px] font-semibold text-[var(--muted)] tabular-nums">
                  {isEn
                    ? `${correctTotal} of ${totalQ} correct · ${mascotName}`
                    : `${correctTotal} dari ${totalQ} benar · ${mascotName}`}
                </p>
                <h1 className="font-display text-[22px] font-bold text-[var(--ink)]">
                  {reaction.headline}
                </h1>
                <p className="text-[13.5px] text-[var(--muted)]">{reaction.body}</p>
              </div>
            </div>
          </div>

          {missedRecords.length > 0 && (
            <div className="pt-4 border-t border-[var(--line)] space-y-3">
              <h2 className="font-display text-[16px] font-bold text-[var(--ink)]">
                {isEn ? 'Concepts to review' : 'Konsep yang perlu diulang'}
              </h2>
              <div className="space-y-2.5">
                {missedRecords.map((rec) => (
                  <div
                    key={rec.question.id}
                    className="rounded-[12px] border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2"
                  >
                    <p className="text-[14px] font-semibold text-[var(--ink)]">
                      {rec.question.question}
                    </p>
                    <p className="text-[13px] text-[var(--success)] font-medium">
                      {isEn ? 'Correct answer' : 'Jawaban benar'}:{' '}
                      {rec.question.options[rec.question.correctIndex]}
                    </p>
                    {rec.question.explanation && (
                      <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                        {rec.question.explanation}
                      </p>
                    )}
                    {activeMaterialId && (
                      <Link
                        to={`/viewer/${activeMaterialId}?page=${rec.estimatedPage}`}
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--brand)] hover:underline pt-1"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>
                          {isEn
                            ? `Open material page ${rec.estimatedPage}`
                            : `Buka materi halaman ${rec.estimatedPage}`}
                        </span>
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={() => setView('home')}>
              {isEn ? 'Back to Practice' : 'Kembali ke Latihan'}
            </Button>
            <Button variant="primary" onClick={() => void startSession('quiz')}>
              {isEn ? 'Try quiz again' : 'Coba kuis lagi'}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-[640px] mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setView('home')}
          className="inline-flex items-center gap-1.5 min-h-[40px] text-[13.5px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isEn ? 'Exit quiz' : 'Keluar kuis'}</span>
        </button>
        <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--brand)]">
          {isEn ? `Question ${qIndex + 1} / ${totalQ}` : `Soal ${qIndex + 1} / ${totalQ}`}
        </span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-[var(--brand-50)] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
          style={{ width: `${Math.round(((qIndex + 1) / Math.max(1, totalQ)) * 100)}%` }}
        />
      </div>

      {currentQ && (
        <Card padding="lg" className="space-y-5">
          <div className="space-y-1.5">
            <p className="text-[12px] font-medium text-[var(--muted)] truncate">
              {isEn ? 'from' : 'dari'}: {deckTitle}
            </p>
            <h2 className="font-display text-[19px] sm:text-[21px] font-bold text-[var(--ink)] leading-snug">
              {currentQ.question}
            </h2>
          </div>

          <div className="space-y-2.5">
            {currentQ.options.map((opt, idx) => {
              const isSelected = selectedOpt === idx;
              const isCorrect = idx === currentQ.correctIndex;
              const answered = selectedOpt !== null;
              let cls =
                'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brand)]/40';
              if (answered) {
                if (isCorrect) {
                  cls = 'border-[var(--success)] bg-[var(--success-50)] text-[var(--ink)]';
                } else if (isSelected) {
                  cls = 'border-[var(--urgent)] bg-[var(--urgent-50)] text-[var(--urgent)]';
                } else {
                  cls = 'border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] opacity-70';
                }
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={answered}
                  onClick={() => handleAnswerQuiz(idx)}
                  className={`w-full text-left min-h-[50px] px-4 py-3 rounded-[12px] border text-[14px] font-medium transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${cls}`}
                >
                  <span>{opt}</span>
                  {answered && isCorrect && (
                    <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
                  )}
                  {answered && isSelected && !isCorrect && (
                    <XCircle className="w-4 h-4 text-[var(--urgent)] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {selectedOpt !== null && (
            <div className="pt-2 space-y-3 border-t border-[var(--line)]">
              {currentQ.explanation && (
                <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">
                  {currentQ.explanation}
                </p>
              )}
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleNextQuestion}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  {qIndex + 1 < totalQ
                    ? isEn
                      ? 'Next question'
                      : 'Soal berikutnya'
                    : isEn
                      ? 'View results'
                      : 'Lihat hasil'}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  Send,
  RotateCcw,
  AlertCircle,
  PanelRightClose,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  BookText,
  Lock,
  BookmarkCheck,
} from 'lucide-react';
import { MarkdownViewer } from './MarkdownViewer';
import { LitMascot } from './mascot/LitMascot';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { getAskMascotLabel, getMascotDisplayName } from '../lib/mascotCopy';
import {
  consumeAiFastQuota,
  getAiQuotaState,
  getCachedSummary,
  saveCachedSummary,
} from '../lib/litStore';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { readEncryptedStorage, writeEncryptedStorage } from '../lib/clientCrypto';

type LitAiMode = 'fast' | 'smart';
type BackendModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  cached?: boolean;
  createdAt: number;
}

interface ViewerMascotBuddyProps {
  fileId: string;
  fileTitle: string;
  fileType: string;
  materialExcerpt?: string;
  notesExcerpt?: string;
  materialImage?: {
    base64: string;
    mimeType: string;
  } | null;
  isCompleted: boolean;
  userName?: string;
  streakCount?: number;
  equippedHat?: string | null;
  equippedGlasses?: string | null;
  equippedMascot?: string | null;
  activityHint?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideFloatingButton?: boolean;
  pendingPrompt?: string | null;
  onPendingPromptConsumed?: () => void;
}

const QUICK_PROMPTS_ID = [
  {
    id: 'summary',
    label: 'Ringkas materi',
    prompt: 'Ringkas materi ini menjadi poin-poin penting yang mudah dipelajari dalam Bahasa Indonesia.',
  },
  {
    id: 'concepts',
    label: 'Konsep kunci',
    prompt: 'Jelaskan 5 konsep atau istilah paling penting dari materi ini secara singkat dan jelas.',
  },
  {
    id: 'questions',
    label: 'Contoh soal',
    prompt: 'Buatkan 3 contoh soal latihan singkat beserta kunci jawaban dan pembahasannya dari materi ini.',
  },
];

const QUICK_PROMPTS_EN = [
  {
    id: 'summary',
    label: 'Summarize',
    prompt: 'Summarize this material into concise, easy-to-study bullet points in English.',
  },
  {
    id: 'concepts',
    label: 'Key concepts',
    prompt: 'Explain the 5 most important concepts or terms from this material clearly and concisely.',
  },
  {
    id: 'questions',
    label: 'Practice Qs',
    prompt: 'Create 3 short practice questions with answers and brief explanations from this material.',
  },
];

export function ViewerMascotBuddy({
  fileId,
  fileTitle,
  fileType,
  materialExcerpt = '',
  notesExcerpt = '',
  materialImage = null,
  isCompleted,
  userName,
  streakCount,
  activityHint,
  open,
  onOpenChange,
  hideFloatingButton = false,
  pendingPrompt = null,
  onPendingPromptConsumed,
}: ViewerMascotBuddyProps) {
  const { user, firebaseUser, language } = useApp();
  const { prefs } = useLitWorkspace();
  const isEn = language === 'en';
  const activeUid = firebaseUser?.uid || user?.id || 'guest';

  const mascotName = getMascotDisplayName(prefs.mascotKind, prefs.mascotNickname);
  const askLabel = getAskMascotLabel(prefs.mascotKind, prefs.mascotNickname, language);
  const quickPrompts = isEn ? QUICK_PROMPTS_EN : QUICK_PROMPTS_ID;

  const [internalOpen, setInternalOpen] = useState(false);
  const chatOpen = open !== undefined ? open : internalOpen;
  const setChatOpen = useCallback(
    (next: boolean) => {
      if (open === undefined) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange]
  );

  const [wideMode, setWideMode] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [aiMode, setAiMode] = useState<LitAiMode>('fast');
  const [quota, setQuota] = useState(() => getAiQuotaState(activeUid));
  const [cachedSummary, setCachedSummaryState] = useState(() => getCachedSummary(activeUid, fileId));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyHydrated, setHistoryHydrated] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setQuota(getAiQuotaState(activeUid));
    setCachedSummaryState(getCachedSummary(activeUid, fileId));
  }, [activeUid, fileId]);

  const buildWelcomeMessage = useCallback((): ChatMessage => {
    const firstName = userName?.trim() ? `, ${userName.trim().split(' ')[0]}` : '';
    return {
      id: `welcome-${fileId}`,
      role: 'model',
      text: isEn
        ? `Hi${firstName}! I am ${mascotName}. Ask me anything about **${fileTitle}** or click **Summarize** below.`
        : `Halo${firstName}! Aku ${mascotName}. Tanya apa saja tentang **${fileTitle}** atau klik **Ringkas materi** di bawah.`,
      createdAt: Date.now(),
    };
  }, [fileId, fileTitle, mascotName, userName, isEn]);

  useEffect(() => {
    let cancelled = false;
    setChatError(null);
    setHistoryHydrated(false);
    (async () => {
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          const parsed = await readEncryptedStorage<ChatMessage[]>(
            window.sessionStorage,
            `lit_chat_${fileId}`,
            'lit_chat',
            activeUid
          );
          if (!cancelled && Array.isArray(parsed) && parsed.length > 0) {
            setMessages(parsed);
            setHistoryHydrated(true);
            return;
          }
        }
      } catch {
        // ignore
      }
      if (!cancelled) {
        setMessages([buildWelcomeMessage()]);
        setHistoryHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fileId, activeUid, buildWelcomeMessage]);

  useEffect(() => {
    if (!historyHydrated || messages.length === 0) return;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      void writeEncryptedStorage(
        window.sessionStorage,
        `lit_chat_${fileId}`,
        messages.slice(-24),
        'lit_chat',
        activeUid
      );
    }
  }, [fileId, activeUid, messages, historyHydrated]);

  useEffect(() => {
    if (chatOpen) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      const timer = window.setTimeout(() => inputRef.current?.focus(), 140);
      return () => window.clearTimeout(timer);
    }
  }, [chatOpen, messages, sending]);

  const handleSendMessage = useCallback(
    async (overrideText?: string, isSummaryRequest = false) => {
      const trimmed = (overrideText ?? inputText).trim();
      if (!trimmed || sending) return;

      if (aiMode === 'smart') {
        setChatError(
          isEn
            ? 'Smart mode (deep analysis) is available in LIT Pro. You can still use Fast mode (Free).'
            : 'Mode Smart (analisis mendalam) tersedia di LIT Pro. Kamu tetap bisa pakai mode Fast (Gratis).'
        );
        return;
      }

      const wantsSummary =
        isSummaryRequest || /ringkas|rangkum|summary|summarize/i.test(trimmed);
      if (wantsSummary && cachedSummary) {
        if (!overrideText) setInputText('');
        setMessages((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text: trimmed, createdAt: Date.now() },
          {
            id: `c-${Date.now()}`,
            role: 'model',
            text: cachedSummary.text,
            cached: true,
            createdAt: Date.now(),
          },
        ]);
        return;
      }

      const currentQuota = getAiQuotaState(activeUid);
      if (currentQuota.fastRemaining <= 0) {
        setQuota(currentQuota);
        return;
      }

      setChatError(null);
      if (!overrideText) setInputText('');

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text: trimmed,
        createdAt: Date.now(),
      };
      const historyForApi = messages
        .filter((m) => !m.id.startsWith('welcome-'))
        .slice(-14)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      setSending(true);

      try {
        const backendModel: BackendModelId = 'gemini-3.1-flash-lite';
        const data = await apiRequest<{ reply: string }>('/api/frogy/chat', {
          method: 'POST',
          body: JSON.stringify({
            message: trimmed,
            history: historyForApi,
            model: backendModel,
            context: {
              userName,
              streakCount,
              fileTitle,
              fileType,
              materialExcerpt: materialExcerpt.slice(0, 24000),
              notesExcerpt: notesExcerpt.slice(0, 4000),
              materialImage: materialImage || undefined,
              isCompleted,
              activityHint,
              preferredLanguage: language,
            },
          }),
        });

        consumeAiFastQuota(activeUid);
        setQuota(getAiQuotaState(activeUid));

        if (wantsSummary && data.reply) {
          const toCache = {
            fileId,
            text: data.reply,
            mode: aiMode,
            cachedAt: new Date().toISOString(),
          };
          saveCachedSummary(activeUid, toCache);
          setCachedSummaryState(toCache);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `model-${Date.now()}`,
            role: 'model',
            text: data.reply,
            createdAt: Date.now(),
          },
        ]);
      } catch (err: any) {
        setChatError(
          err?.message ||
            (isEn
              ? `Could not reach ${mascotName} right now. Please try again in a moment.`
              : `Gagal menghubungi ${mascotName} saat ini. Coba beberapa saat lagi.`)
        );
      } finally {
        setSending(false);
      }
    },
    [
      inputText,
      sending,
      aiMode,
      isEn,
      cachedSummary,
      activeUid,
      messages,
      userName,
      streakCount,
      fileTitle,
      fileType,
      materialExcerpt,
      notesExcerpt,
      materialImage,
      isCompleted,
      activityHint,
      language,
      fileId,
      mascotName,
    ]
  );

  useEffect(() => {
    if (!chatOpen || !pendingPrompt || sending || !historyHydrated) return;
    const promptToRun = pendingPrompt;
    onPendingPromptConsumed?.();
    void handleSendMessage(promptToRun, true);
  }, [chatOpen, pendingPrompt, sending, historyHydrated, onPendingPromptConsumed, handleSendMessage]);

  const handleResetChat = () => {
    setChatError(null);
    setMessages([buildWelcomeMessage()]);
    try {
      sessionStorage.removeItem(`lit_chat_${fileId}`);
    } catch {
      // ignore
    }
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      window.setTimeout(() => setCopiedId((curr) => (curr === msgId ? null : curr)), 1600);
    } catch {
      // ignore
    }
  };

  const quotaExhausted = quota.fastRemaining <= 0;

  return (
    <>
      <AnimatePresence>
        {chatOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setChatOpen(false)}
              className="fixed inset-0 bg-[#1B1A3A]/35 z-40 sm:hidden"
            />

            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              aria-label={askLabel}
              className={`fixed inset-y-0 right-0 z-50 h-[100dvh] flex flex-col border-l border-[var(--line)] bg-[var(--bg)] shadow-2xl transition-[width] duration-200 ${
                wideMode
                  ? 'w-full sm:w-[540px] lg:w-[580px]'
                  : 'w-full sm:w-[420px] lg:w-[440px]'
              }`}
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      prefs.mascotKind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
                    }`}
                  >
                    <LitMascot
                      kind={prefs.mascotKind}
                      mood={quotaExhausted ? 'remind' : sending ? 'focus' : 'happy'}
                      size={32}
                      animate={false}
                    />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-[15.5px] font-bold text-[var(--ink)] truncate">
                      {askLabel}
                    </h2>
                    <p className="text-[12px] text-[var(--muted)] truncate">{fileTitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--soft)] border border-[var(--line)]">
                    <button
                      type="button"
                      onClick={() => {
                        setAiMode('fast');
                        setChatError(null);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                        aiMode === 'fast'
                          ? 'bg-[var(--surface)] text-[var(--brand)] shadow-xs'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      Fast
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiMode('smart')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                        aiMode === 'smart'
                          ? 'bg-[var(--surface)] text-[var(--brand)] shadow-xs'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      <Lock className="w-3 h-3" />
                      <span>Smart</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setWideMode((w) => !w)}
                    className="hidden sm:inline-flex p-2 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                    aria-label={
                      wideMode
                        ? isEn
                          ? 'Normal width'
                          : 'Ukuran normal'
                        : isEn
                          ? 'Expand panel'
                          : 'Perlebar panel'
                    }
                  >
                    {wideMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetChat}
                    className="p-2 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                    aria-label={isEn ? 'Reset chat' : 'Ulang percakapan'}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatOpen(false)}
                    className="p-2 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                    aria-label={isEn ? 'Close panel' : 'Tutup panel'}
                  >
                    <PanelRightClose className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Daily Quota Bar + Cached Summary indicator */}
              <div className="px-4 py-2.5 border-b border-[var(--line)] bg-[var(--bg)] flex items-center justify-between gap-2 text-[12px]">
                <span className="font-mono tabular-nums font-medium text-[var(--muted)]">
                  {isEn ? (
                    <>
                      <strong className={quotaExhausted ? 'text-[var(--urgent)]' : 'text-[var(--ink)]'}>
                        {quota.fastRemaining} of {quota.fastLimit}
                      </strong>{' '}
                      summaries left today
                    </>
                  ) : (
                    <>
                      Sisa{' '}
                      <strong className={quotaExhausted ? 'text-[var(--urgent)]' : 'text-[var(--ink)]'}>
                        {quota.fastRemaining} dari {quota.fastLimit}
                      </strong>{' '}
                      ringkasan hari ini
                    </>
                  )}
                </span>

                {cachedSummary && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--success)] shrink-0">
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Saved summary' : 'Ringkasan tersimpan'}</span>
                  </span>
                )}
              </div>

              {/* Messages Thread */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-[14px] px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                          isUser
                            ? 'bg-[var(--brand)] text-white dark:text-[#13122B]'
                            : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)]'
                        }`}
                      >
                        {msg.cached && (
                          <p className="text-[11px] font-semibold text-[var(--success)] mb-1 flex items-center gap-1">
                            <BookmarkCheck className="w-3 h-3" />
                            <span>
                              {isEn
                                ? 'From saved summary (no quota used)'
                                : 'Dari ringkasan tersimpan (tidak kurangi kuota)'}
                            </span>
                          </p>
                        )}
                        {isUser ? (
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        ) : (
                          <MarkdownViewer content={msg.text} compact />
                        )}
                        {!isUser && !msg.id.startsWith('welcome-') && (
                          <div className="mt-2 pt-1.5 border-t border-[var(--line)]/60 flex justify-end">
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.text)}
                              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--muted)] hover:text-[var(--brand)] cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-[var(--success)]" />
                                  <span>{isEn ? 'Copied' : 'Tersalin'}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>{isEn ? 'Copy' : 'Salin'}</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {sending && (
                  <div className="flex items-center gap-2 text-[13px] text-[var(--muted)] px-1">
                    <Sparkles className="w-4 h-4 text-[var(--brand)] animate-pulse" />
                    <span>
                      {isEn
                        ? `${mascotName} is reading your material...`
                        : `${mascotName} sedang membaca materi...`}
                    </span>
                  </div>
                )}

                {chatError && (
                  <div className="rounded-[12px] border border-[var(--urgent)]/25 bg-[var(--urgent-50)] p-3 flex items-start gap-2 text-[13px] text-[var(--urgent)]">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{chatError}</span>
                  </div>
                )}

                {quotaExhausted && (
                  <div className="rounded-[12px] border border-[var(--action)]/30 bg-[var(--action-50)] p-4 flex items-start gap-3">
                    <LitMascot kind={prefs.mascotKind} mood="remind" size={44} animate={false} />
                    <div className="space-y-1.5">
                      <p className="text-[13.5px] font-bold text-[var(--ink)]">
                        {isEn
                          ? 'Daily quota used — resets tomorrow'
                          : 'Kuota harian habis, reset besok'}
                      </p>
                      <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                        {isEn
                          ? 'You can still read files, take notes, and open saved summaries. Need higher limits for exam prep?'
                          : 'Kamu tetap bisa membaca dokumen, mencatat, dan membuka ringkasan yang sudah tersimpan. Butuh kuota lebih besar untuk persiapan ujian?'}
                      </p>
                      <Link
                        to="/langganan"
                        onClick={() => setChatOpen(false)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-[var(--brand)] text-white dark:text-[#13122B] text-[12.5px] font-semibold mt-1"
                      >
                        {isEn ? 'View LIT Pro' : 'Lihat LIT Pro'}
                      </Link>
                    </div>
                  </div>
                )}

                <div ref={threadEndRef} />
              </div>

              {/* Quick Prompts */}
              <div className="px-4 py-2 border-t border-[var(--line)] bg-[var(--surface)] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {quickPrompts.map((qp) => (
                  <button
                    key={qp.id}
                    type="button"
                    disabled={sending || (quotaExhausted && !(qp.id === 'summary' && cachedSummary))}
                    onClick={() => void handleSendMessage(qp.prompt, qp.id === 'summary')}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full bg-[var(--brand-50)] hover:bg-[var(--brand-100)] text-[var(--brand)] text-[12px] font-semibold whitespace-nowrap transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <BookText className="w-3.5 h-3.5" />
                    <span>{qp.label}</span>
                  </button>
                ))}
              </div>

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMessage();
                }}
                className="p-3 border-t border-[var(--line)] bg-[var(--surface)] flex items-end gap-2 shrink-0"
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  disabled={quotaExhausted || sending}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder={
                    quotaExhausted
                      ? isEn
                        ? 'Daily quota used — resets tomorrow.'
                        : 'Kuota habis untuk hari ini — reset besok.'
                      : isEn
                        ? `Ask ${mascotName} about this material...`
                        : `Tanya ${mascotName} tentang materi ini...`
                  }
                  className="flex-1 min-h-[44px] max-h-[110px] px-3.5 py-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)] resize-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim() || sending || quotaExhausted}
                  aria-label={isEn ? 'Send question' : 'Kirim pertanyaan'}
                  className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--action)] hover:bg-[var(--action-hover)] text-[var(--ink-on-action)] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {!hideFloatingButton && !chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          aria-label={askLabel}
          className="fixed bottom-[82px] lg:bottom-6 right-5 z-30 inline-flex items-center gap-2 min-h-[44px] pl-2 pr-3.5 rounded-full border border-[var(--brand)]/25 bg-[var(--surface)] shadow-[var(--shadow-soft)] hover:border-[var(--brand)] transition-colors cursor-pointer"
        >
          <LitMascot kind={prefs.mascotKind} mood="happy" size={32} animate={false} />
          <span className="text-[13px] font-semibold text-[var(--brand)]">{askLabel}</span>
        </button>
      )}
    </>
  );
}

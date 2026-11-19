import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  Send,
  X,
  MessageCircleHeart,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  PanelRightClose,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  BookText,
} from 'lucide-react';
import { FrogyHalfBody } from './FrogyMascot';
import { MarkdownViewer } from './MarkdownViewer';
import { FrogyMood } from '../types';
import { getStoredToken } from '../lib/api';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';

async function parseApiJson<T>(res: Response, lang: 'id' | 'en' = 'id'): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        lang === 'en'
          ? `Frogy AI endpoint (${res.status}) is unavailable on this server. Make sure the backend API is running.`
          : `Endpoint Frogy AI (${res.status}) tidak tersedia di server ini. Pastikan backend API aktif.`
      );
    }
    throw new Error(
      lang === 'en'
        ? `Server returned an empty response (Status ${res.status}). Please try again shortly.`
        : `Server mengembalikan respons kosong (Status ${res.status}). Coba kirim ulang sebentar lagi.`
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const trimmed = rawText.trim();
    if (trimmed.startsWith('<!') || trimmed.toLowerCase().includes('<html')) {
      throw new Error(
        lang === 'en'
          ? 'Server returned an HTML page instead of JSON API. Ensure /api/frogy endpoint is active.'
          : 'Server mengembalikan halaman HTML alih-alih API JSON. Pastikan endpoint /api/frogy aktif.'
      );
    }
    const preview = trimmed.replace(/\s+/g, ' ').slice(0, 120);
    throw new Error(
      lang === 'en'
        ? `Invalid server response (${res.status})${preview ? `: ${preview}` : '.'}`
        : `Respons server tidak valid (${res.status})${preview ? `: ${preview}` : '.'}`
    );
  }

  if (!res.ok) {
    throw new Error(
      parsed?.error ||
        (lang === 'en'
          ? `Frogy AI request failed (${res.status}).`
          : `Permintaan Frogy AI gagal (${res.status}).`)
    );
  }
  return parsed as T;
}

type FrogyModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: FrogyModelId;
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
}

function renderFormattedText(text: string, isUser = false): React.ReactNode {
  if (isUser) {
    return (
      <div className="space-y-1.5 leading-relaxed">
        {text.split('\n').map((line, i) =>
          line.trim() ? <p key={i}>{line}</p> : <div key={i} className="h-1" />
        )}
      </div>
    );
  }
  return <MarkdownViewer content={text} compact />;
}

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
  equippedHat,
  equippedGlasses,
  equippedMascot,
  activityHint,
}: ViewerMascotBuddyProps) {
  const { language } = useApp();
  const copy = APP_COPY[language].frogy;

  const [chatOpen, setChatOpen] = useState(false);
  const [wideMode, setWideMode] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [bubbleVisible, setBubbleVisible] = useState(false);
  const [bubbleDismissedManually, setBubbleDismissedManually] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [bubbleText, setBubbleText] = useState<string>(copy.encouragements[0]);
  const [bubbleError, setBubbleError] = useState<string | null>(null);
  const [loadingTip, setLoadingTip] = useState(false);

  const [isWaving, setIsWaving] = useState(false);
  const [tapSparkleTick, setTapSparkleTick] = useState(0);

  const [selectedModel, setSelectedModel] = useState<FrogyModelId>('gemini-4-hydrogen');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const waveTimeoutRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const buildWelcomeMessage = useCallback((): ChatMessage => {
    const greetingName = userName?.trim() ? `, ${userName.trim().split(' ')[0]}` : '';
    return {
      id: `welcome-${fileId}`,
      role: 'model',
      text: isCompleted
        ? copy.welcomeCompleted(greetingName, fileTitle)
        : copy.welcomeActive(greetingName, fileTitle, fileType),
      createdAt: Date.now(),
    };
  }, [fileId, fileTitle, fileType, isCompleted, userName, copy]);

  // Restore / reset per-file conversation when fileId changes
  useEffect(() => {
    setBubbleError(null);
    setChatError(null);
    setBubbleDismissedManually(false);
    setBubbleVisible(false);
    setBubbleText(
      isCompleted
        ? language === 'en'
          ? 'Kwak! This file is marked complete! Tap me for a thorough recap or practice quiz.'
          : 'Kwak! Materi ini sudah tuntas! Ketuk aku kalau mau rangkuman lengkap atau kuis singkat.'
        : copy.encouragements[0]
    );

    try {
      const saved = sessionStorage.getItem(`frogy_chat_${fileId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          return;
        }
      }
    } catch {
      // Ignore storage read failure
    }
    setMessages([buildWelcomeMessage()]);
  }, [fileId, isCompleted, language, buildWelcomeMessage, copy.encouragements]);

  // Update localized welcome bubble text if only welcome message exists and language toggles
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id.startsWith('welcome-')) {
        return [buildWelcomeMessage()];
      }
      return prev;
    });
  }, [language, buildWelcomeMessage]);

  // Persist conversation per file in sessionStorage
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      sessionStorage.setItem(`frogy_chat_${fileId}`, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage quota issues
    }
  }, [fileId, messages]);

  // Gentle active-reading encouragement appears calmly only after 2.5 minutes of focus
  useEffect(() => {
    if (chatOpen || bubbleDismissedManually) return;
    const timer = window.setInterval(() => {
      setTipIndex((prev) => {
        const next = (prev + 1) % copy.encouragements.length;
        setBubbleText(copy.encouragements[next]);
        setBubbleError(null);
        setBubbleVisible(true);
        return next;
      });
    }, 150000);
    return () => window.clearInterval(timer);
  }, [chatOpen, bubbleDismissedManually, copy.encouragements]);

  // Auto-scroll chat thread when opened or new messages arrive
  useEffect(() => {
    if (chatOpen) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatOpen, messages, sending]);

  useEffect(() => {
    return () => {
      if (waveTimeoutRef.current) window.clearTimeout(waveTimeoutRef.current);
    };
  }, []);

  const triggerWave = () => {
    if (waveTimeoutRef.current) window.clearTimeout(waveTimeoutRef.current);
    setIsWaving(true);
    setTapSparkleTick((t) => t + 1);
    waveTimeoutRef.current = window.setTimeout(() => {
      setIsWaving(false);
    }, 750);
  };

  const buildRequestContext = () => ({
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
  });

  const handleFetchAiTip = async (kind: 'tip' | 'encouragement' = 'tip') => {
    triggerWave();
    setBubbleVisible(true);
    setBubbleDismissedManually(false);
    setBubbleError(null);
    setLoadingTip(true);

    try {
      const token = getStoredToken();
      const res = await fetch('/api/frogy/tip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          kind,
          context: buildRequestContext(),
        }),
      });
      const data = await parseApiJson<{ tip: string; model?: FrogyModelId }>(res, language);
      setBubbleText(data.tip);
    } catch (err: any) {
      setBubbleError(
        err?.message ||
          (language === 'en'
            ? 'Unable to connect to Gemini service.'
            : 'Tidak dapat terhubung ke layanan Gemini.')
      );
    } finally {
      setLoadingTip(false);
    }
  };

  const openFrogyPanel = () => {
    triggerWave();
    setChatOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 160);
  };

  const handleTapMascot = () => {
    triggerWave();
    if (!chatOpen) {
      const nextIdx = (tipIndex + 1) % copy.encouragements.length;
      setTipIndex(nextIdx);
      setBubbleText(copy.encouragements[nextIdx]);
      setBubbleVisible(true);
      setBubbleDismissedManually(false);
      setChatOpen(true);
      window.setTimeout(() => inputRef.current?.focus(), 160);
    } else {
      setChatOpen(false);
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? inputText).trim();
    if (!trimmed || sending) return;

    setChatError(null);
    if (!overrideText) setInputText('');

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: trimmed,
      createdAt: Date.now(),
    };

    const historyForApi = messages
      .filter((m) => !m.id.startsWith('welcome-'))
      .slice(-18)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);
    triggerWave();

    try {
      const token = getStoredToken();
      const res = await fetch('/api/frogy/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: trimmed,
          history: historyForApi,
          model: selectedModel,
          context: buildRequestContext(),
        }),
      });
      const data = await parseApiJson<{ reply: string; model?: FrogyModelId }>(res, language);

      const modelMsg: ChatMessage = {
        id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'model',
        text: data.reply,
        modelUsed: data.model || selectedModel,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch (err: any) {
      setChatError(
        err?.message ||
          (language === 'en'
            ? 'Failed to reach Frogy AI. Check your connection or API key.'
            : 'Gagal menghubungi Frogy AI. Periksa koneksi atau API key.')
      );
    } finally {
      setSending(false);
    }
  };

  const handleResetChat = () => {
    setChatError(null);
    const fresh = [buildWelcomeMessage()];
    setMessages(fresh);
    try {
      sessionStorage.removeItem(`frogy_chat_${fileId}`);
    } catch {
      // Ignore
    }
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === msgId ? null : curr));
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const mascotMood: FrogyMood = isCompleted
    ? 'celebrating'
    : sending || loadingTip
      ? 'happy'
      : 'studying';

  return (
    <>
      {/* =================================================================== */}
      {/* FULL-HEIGHT RIGHT-SIDE DOCKED PANEL (TOP TO BOTTOM ON RIGHT EDGE)   */}
      {/* =================================================================== */}
      <AnimatePresence>
        {chatOpen && (
          <>
            {/* Mobile backdrop only; desktop stays interactive alongside material */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setChatOpen(false)}
              className="fixed inset-0 bg-[#040c18]/50 z-40 sm:hidden"
            />

            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              aria-label={copy.title}
              className={`fixed inset-y-0 right-0 z-50 h-[100dvh] flex flex-col border-l border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] shadow-2xl transition-[width] duration-200 ${
                wideMode
                  ? 'w-full sm:w-[540px] lg:w-[620px]'
                  : 'w-full sm:w-[440px] lg:w-[480px]'
              }`}
            >
              {/* Panel Header */}
              <div className="px-4 py-3 border-b border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#e6f1ff] dark:bg-[#0a192f] flex items-end justify-center overflow-hidden shrink-0 border border-[#c5d6ec] dark:border-[#233554]">
                    <FrogyHalfBody
                      mood={mascotMood}
                      equippedMascot={equippedMascot}
                      equippedHat={equippedHat}
                      equippedGlasses={equippedGlasses}
                      isWaving={isWaving}
                      width={44}
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                      {copy.title}
                    </h2>
                    <p className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1] truncate">
                      {fileTitle}
                      {materialExcerpt.trim().length > 0
                        ? ` · ${copy.fileRead}`
                        : materialImage?.base64
                          ? ` · ${copy.imageRead}`
                          : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {/* Model Mode Toggle */}
                  <div
                    className="inline-flex items-center p-0.5 rounded-lg bg-[#e6f1ff] dark:bg-[#0a192f] border border-[#c5d6ec]/70 dark:border-[#233554]"
                    title={
                      language === 'en'
                        ? 'Frogy intelligence vs speed mode'
                        : 'Mode kecerdasan vs kecepatan Frogy'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedModel('gemini-4-hydrogen')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        selectedModel === 'gemini-4-hydrogen'
                          ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                          : 'text-[#4a6285] dark:text-[#a8b2d1]'
                      }`}
                    >
                      {copy.modeSmart}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedModel('gemini-3.1-flash-lite')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        selectedModel === 'gemini-3.1-flash-lite'
                          ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                          : 'text-[#4a6285] dark:text-[#a8b2d1]'
                      }`}
                    >
                      {copy.modeFast}
                    </button>
                  </div>

                  {/* Width expand/collapse on sm+ */}
                  <button
                    type="button"
                    onClick={() => setWideMode((w) => !w)}
                    className="hidden sm:inline-flex p-2 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
                    title={wideMode ? copy.normalLabel : copy.wideLabel}
                    aria-label={wideMode ? copy.normalLabel : copy.wideLabel}
                  >
                    {wideMode ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleResetChat}
                    className="p-2 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
                    title={copy.resetTitle}
                    aria-label={copy.resetTitle}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setChatOpen(false)}
                    className="p-2 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
                    title={copy.closeTitle}
                    aria-label={copy.closeTitle}
                  >
                    <PanelRightClose className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Multi-Turn Conversation Thread */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const isLongModelReply = !isUser && msg.text.length > 160;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`rounded-2xl px-4 py-3 text-[13px] sm:text-sm ${
                          isUser
                            ? 'max-w-[85%] bg-[#FF4081] text-white rounded-br-sm'
                            : 'w-full max-w-[96%] bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] text-[#0a192f] dark:text-[#e6f1ff] rounded-bl-sm shadow-2xs'
                        }`}
                      >
                        {renderFormattedText(msg.text, isUser)}

                        {isLongModelReply && (
                          <div className="mt-2.5 pt-2 border-t border-[#e6f1ff] dark:border-[#233554] flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.text)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0f766e] dark:hover:text-[#64ffda] hover:bg-[#f4f8ff] dark:hover:bg-[#0a192f] transition-colors cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#10b981] dark:text-[#64ffda]" />
                                  <span>{copy.copiedBtn}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>{copy.copyBtn}</span>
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
                  <div className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] px-4 py-3 text-xs sm:text-sm text-[#4a6285] dark:text-[#a8b2d1] flex items-center gap-2.5">
                      <span className="inline-flex gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#64ffda] animate-bounce [animation-delay:-0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF4081] animate-bounce [animation-delay:-0.1s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#64ffda] animate-bounce" />
                      </span>
                      <span>{copy.thinking}</span>
                    </div>
                  </div>
                )}

                {chatError && (
                  <div className="rounded-xl border border-[#ef4444]/40 bg-[#fee2e2] dark:bg-[#2b1724] px-3.5 py-2.5 text-xs sm:text-sm text-[#991b1b] dark:text-[#fca5a5] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{chatError}</span>
                  </div>
                )}

                <div ref={threadEndRef} />
              </div>

              {/* Quick Summarization & Active Recall Prompt Bar */}
              <div className="px-3.5 py-2.5 border-t border-[#dbe7f7] dark:border-[#233554] bg-[#e6f1ff] dark:bg-[#112240] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {copy.quickPrompts.map((qp, idx) => (
                  <button
                    key={qp.label}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSendMessage(qp.prompt)}
                    className={`shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 ${
                      idx === 0
                        ? 'bg-[#0f766e] hover:bg-[#0d5f59] dark:bg-[#64ffda] dark:hover:bg-[#4eeac5] text-white dark:text-[#0a192f] font-bold shadow-xs'
                        : 'bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda] text-[#0a192f] dark:text-[#e6f1ff]'
                    }`}
                  >
                    {idx === 0 ? (
                      <BookText className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Sparkles className="w-3 h-3 text-[#FF4081] shrink-0" />
                    )}
                    <span>{qp.label}</span>
                  </button>
                ))}
              </div>

              {/* Message Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="p-3 border-t border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] flex items-end gap-2 shrink-0"
              >
                <textarea
                  ref={inputRef}
                  rows={2}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={copy.placeholder}
                  className="flex-1 min-h-[44px] max-h-32 px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff] placeholder:text-[#64748b] focus:outline-none focus:border-[#64ffda] resize-none"
                />
                <button
                  type="submit"
                  disabled={sending || !inputText.trim()}
                  className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-45 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  aria-label={copy.sendLabel}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* =================================================================== */}
      {/* BOTTOM-LEFT ANCHOR: PEEKING FROGY + TIP BUBBLE & RIGHT-PANEL TRIGGER */}
      {/* =================================================================== */}
      <div className="fixed bottom-0 left-2 sm:left-5 z-40 pointer-events-none flex flex-col items-start">
        <div className="flex flex-col-reverse sm:flex-row items-start sm:items-end gap-1.5 sm:gap-2">
          {/* Interactive Peeking Half-Body Mascot */}
          <div className="relative pointer-events-auto">
            <AnimatePresence>
              {isWaving && (
                <motion.span
                  key={tapSparkleTick}
                  initial={{ opacity: 0, y: 6, scale: 0.85 }}
                  animate={{ opacity: 1, y: -12, scale: 1 }}
                  exit={{ opacity: 0, y: -22, scale: 0.9 }}
                  transition={{ duration: 0.55 }}
                  className="pointer-events-none absolute -top-5 left-2 sm:left-4 px-2 py-0.5 rounded-lg bg-[#FF4081] text-white font-display text-[10px] font-bold shadow-md whitespace-nowrap"
                >
                  Ribbit! ✨
                </motion.span>
              )}
            </AnimatePresence>

            <motion.button
              type="button"
              onClick={handleTapMascot}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.94, y: 2 }}
              aria-label={chatOpen ? copy.closeTitle : copy.askFrogyBtn}
              title={copy.askFrogyBtn}
              className="group relative flex items-end justify-center pt-1 px-1 rounded-t-2xl focus:outline-none cursor-pointer"
            >
              <div className="w-[64px] sm:w-[104px] flex items-end justify-center drop-shadow-[0_6px_14px_rgba(31,29,26,0.18)]">
                <FrogyHalfBody
                  mood={mascotMood}
                  equippedMascot={equippedMascot}
                  equippedHat={equippedHat}
                  equippedGlasses={equippedGlasses}
                  isWaving={isWaving}
                  width={104}
                  className="w-full h-auto"
                />
              </div>

              {!chatOpen && !bubbleVisible && (
                <span className="absolute top-0.5 -right-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-[#FF4081] text-white text-[10px] font-bold shadow-sm">
                  <MessageCircleHeart className="w-3 h-3" />
                  <span className="sm:hidden">AI</span>
                </span>
              )}
            </motion.button>
          </div>

          {/* Floating Study Tip / Frogy-Encouragement Bubble */}
          <AnimatePresence>
            {!chatOpen && bubbleVisible && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.95 }}
                transition={{ duration: 0.18 }}
                className="pointer-events-auto mb-1 sm:mb-2 max-w-[235px] sm:max-w-[285px] rounded-2xl rounded-bl-sm border border-[#c5d6ec] dark:border-[#2e4a72] bg-white/96 dark:bg-[#172a45]/96 backdrop-blur-xs px-3 py-2.5 shadow-lg"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] sm:text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] leading-snug">
                    {loadingTip ? (
                      <span className="text-[#4a6285] dark:text-[#a8b2d1]">
                        {copy.loadingTip}
                      </span>
                    ) : bubbleError ? (
                      <span className="text-[#ef4444] dark:text-[#fca5a5]">{bubbleError}</span>
                    ) : (
                      bubbleText
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBubbleVisible(false);
                      setBubbleDismissedManually(true);
                    }}
                    className="p-1 rounded-md text-[#4a6285] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] cursor-pointer shrink-0"
                    aria-label={language === 'en' ? 'Close tips bubble' : 'Tutup gelembung tips'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={loadingTip}
                    onClick={() => handleFetchAiTip('encouragement')}
                    className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-[#0f766e]/12 dark:bg-[#0a192f] hover:bg-[#0f766e]/20 text-[#0f766e] dark:text-[#64ffda] text-[10px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-2.5 h-2.5 ${loadingTip ? 'animate-spin' : ''}`} />
                    <span>{copy.tipAiBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openFrogyPanel}
                    className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FF4081] hover:bg-[#E73370] text-white text-[10px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <MessageCircleHeart className="w-2.5 h-2.5" />
                    <span>{copy.askFrogyBtn}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Persistent Right-Edge Quick Handle when chat is closed on larger screens */}
      {!chatOpen && (
        <button
          type="button"
          onClick={openFrogyPanel}
          className="hidden sm:inline-flex fixed right-0 top-1/2 -translate-y-1/2 z-30 items-center gap-2 px-3 py-2.5 rounded-l-2xl border border-r-0 border-[#c5d6ec] dark:border-[#2e4a72] bg-white/95 dark:bg-[#172a45]/95 hover:border-[#64ffda] shadow-lg text-xs font-bold text-[#0a192f] dark:text-[#64ffda] cursor-pointer transition-all hover:pr-4"
          title={copy.askFrogyBtn}
        >
          <BookText className="w-4 h-4 text-[#FF4081] shrink-0" />
          <span>{copy.askFrogyBtn}</span>
        </button>
      )}
    </>
  );
}

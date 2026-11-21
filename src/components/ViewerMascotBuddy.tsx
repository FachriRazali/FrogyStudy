import React, { useState, useEffect, useRef, useCallback } from 'react';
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
} from 'lucide-react';
import { FrogyMascot } from './FrogyMascot';
import { MarkdownViewer } from './MarkdownViewer';
import { FrogyMood } from '../types';
import { getStoredToken } from '../lib/api';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { readEncryptedStorage, writeEncryptedStorage } from '../lib/clientCrypto';

async function parseApiJson<T>(res: Response, lang: 'id' | 'en' = 'id'): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    throw new Error(
      lang === 'en'
        ? `Assistant service returned an empty response (${res.status}). Please try again shortly.`
        : `Layanan asisten sedang kosong (${res.status}). Coba kirim ulang sebentar lagi.`
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      lang === 'en'
        ? `Invalid assistant response (${res.status}).`
        : `Respons asisten tidak valid (${res.status}).`
    );
  }

  if (!res.ok) {
    throw new Error(
      parsed?.error ||
        (lang === 'en'
          ? `Assistant request failed (${res.status}).`
          : `Permintaan asisten gagal (${res.status}).`)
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
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideFloatingButton?: boolean;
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
  open,
  onOpenChange,
  hideFloatingButton = false,
}: ViewerMascotBuddyProps) {
  const { language, user, firebaseUser } = useApp();
  const copy = APP_COPY[language].frogy;
  const activeUid = firebaseUser?.uid || user?.id || 'default';

  const [internalOpen, setInternalOpen] = useState(false);
  const chatOpen = open !== undefined ? open : internalOpen;
  const setChatOpen = useCallback(
    (next: boolean) => {
      if (open === undefined) {
        setInternalOpen(next);
      }
      onOpenChange?.(next);
    },
    [open, onOpenChange]
  );

  const [wideMode, setWideMode] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [selectedModel, setSelectedModel] = useState<FrogyModelId>('gemini-4-hydrogen');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyHydrated, setHistoryHydrated] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    setChatError(null);
    setHistoryHydrated(false);
    (async () => {
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          const parsed = await readEncryptedStorage<ChatMessage[]>(
            window.sessionStorage,
            `frogy_chat_${fileId}`,
            'frogy_chat',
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
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id.startsWith('welcome-')) {
        return [buildWelcomeMessage()];
      }
      return prev;
    });
  }, [language, buildWelcomeMessage]);

  useEffect(() => {
    if (!historyHydrated || messages.length === 0) return;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      void writeEncryptedStorage(
        window.sessionStorage,
        `frogy_chat_${fileId}`,
        messages.slice(-30),
        'frogy_chat',
        activeUid
      );
    }
  }, [fileId, activeUid, messages, historyHydrated]);

  useEffect(() => {
    if (chatOpen) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      const timer = window.setTimeout(() => inputRef.current?.focus(), 160);
      return () => window.clearTimeout(timer);
    }
  }, [chatOpen, messages, sending]);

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

  const openFrogyPanel = () => {
    setChatOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 160);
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
            ? 'Could not reach Frogy right now. Please try again.'
            : 'Gagal menghubungi Frogy saat ini. Silakan coba lagi.')
      );
    } finally {
      setSending(false);
    }
  };

  const handleResetChat = () => {
    setChatError(null);
    setMessages([buildWelcomeMessage()]);
    try {
      sessionStorage.removeItem(`frogy_chat_${fileId}`);
    } catch {
      // ignore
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
      // ignore
    }
  };

  const mascotMood: FrogyMood = isCompleted ? 'celebrating' : sending ? 'happy' : 'studying';
  const fabLabel = language === 'en' ? 'Ask Frogy / Summary' : 'Tanya Frogy / Rangkum';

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
              className="fixed inset-0 bg-black/35 z-40 sm:hidden"
            />

            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              aria-label={copy.title}
              className={`fixed inset-y-0 right-0 z-50 h-[100dvh] flex flex-col border-l border-[var(--line)] bg-[var(--bg)] shadow-2xl transition-[width] duration-200 ${
                wideMode
                  ? 'w-full sm:w-[540px] lg:w-[600px]'
                  : 'w-full sm:w-[430px] lg:w-[460px]'
              }`}
            >
              {/* Panel Header */}
              <div className="px-4 py-3.5 border-b border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <FrogyMascot
                    mood={mascotMood}
                    equippedMascot={equippedMascot}
                    equippedHat={equippedHat}
                    equippedGlasses={equippedGlasses}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <h2 className="font-display text-[16px] font-semibold text-[var(--ink)] truncate">
                      {copy.title}
                    </h2>
                    <p className="text-[13px] text-[var(--muted)] truncate">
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
                  <div className="inline-flex items-center p-0.5 rounded-[10px] bg-[var(--soft)] border border-[var(--line)]">
                    <button
                      type="button"
                      onClick={() => setSelectedModel('gemini-4-hydrogen')}
                      className={`px-2.5 py-1 rounded-[8px] text-[12px] font-semibold cursor-pointer transition-colors ${
                        selectedModel === 'gemini-4-hydrogen'
                          ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {copy.modeSmart}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedModel('gemini-3.1-flash-lite')}
                      className={`px-2.5 py-1 rounded-[8px] text-[12px] font-semibold cursor-pointer transition-colors ${
                        selectedModel === 'gemini-3.1-flash-lite'
                          ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {copy.modeFast}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setWideMode((w) => !w)}
                    className="hidden sm:inline-flex p-2 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                    title={wideMode ? copy.normalLabel : copy.wideLabel}
                    aria-label={wideMode ? copy.normalLabel : copy.wideLabel}
                  >
                    {wideMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={handleResetChat}
                    className="p-2 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                    title={copy.resetTitle}
                    aria-label={copy.resetTitle}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setChatOpen(false)}
                    className="p-2 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                    title={copy.closeTitle}
                    aria-label={copy.closeTitle}
                  >
                    <PanelRightClose className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Conversation Thread */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const isLongModelReply = !isUser && msg.text.length > 160;
                  return (
                    <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`rounded-[18px] px-4 py-3 text-[14px] ${
                          isUser
                            ? 'max-w-[85%] bg-[var(--green)] text-white rounded-br-sm'
                            : 'w-full max-w-[96%] bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] rounded-bl-sm'
                        }`}
                      >
                        {renderFormattedText(msg.text, isUser)}

                        {isLongModelReply && (
                          <div className="mt-2.5 pt-2 border-t border-[var(--line)] flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.text)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--green-dark)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[var(--green)]" />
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
                    <div className="rounded-[18px] rounded-bl-sm bg-[var(--surface)] border border-[var(--line)] px-4 py-3 text-[14px] text-[var(--muted)] flex items-center gap-2.5">
                      <span className="inline-flex gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--green)] animate-bounce [animation-delay:-0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--green)] animate-bounce [animation-delay:-0.1s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--green)] animate-bounce" />
                      </span>
                      <span>{copy.thinking}</span>
                    </div>
                  </div>
                )}

                {chatError && (
                  <div className="rounded-[14px] border border-[#ef4444]/40 bg-[#fee2e2] px-3.5 py-2.5 text-[13px] text-[#991b1b] flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{chatError}</span>
                  </div>
                )}

                <div ref={threadEndRef} />
              </div>

              {/* Quick Prompts */}
              <div className="px-3.5 py-2.5 border-t border-[var(--line)] bg-[var(--soft)] flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
                {copy.quickPrompts.map((qp, idx) => (
                  <button
                    key={qp.label}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSendMessage(qp.prompt)}
                    className={`shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 ${
                      idx === 0
                        ? 'bg-[var(--green)] hover:bg-[var(--green-dark)] text-white'
                        : 'bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--green)] text-[var(--ink)]'
                    }`}
                  >
                    {idx === 0 ? (
                      <BookText className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[var(--green)] shrink-0" />
                    )}
                    <span>{qp.label}</span>
                  </button>
                ))}
              </div>

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="p-3 border-t border-[var(--line)] bg-[var(--surface)] flex items-end gap-2 shrink-0"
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
                  className="flex-1 min-h-[44px] max-h-32 px-3.5 py-2.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)]/60 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)] resize-none"
                />
                <button
                  type="submit"
                  disabled={sending || !inputText.trim()}
                  className="min-w-[44px] min-h-[44px] px-3.5 rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] disabled:opacity-45 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  aria-label={copy.sendLabel}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Floating Mascot Button (only shown when caller does not embed trigger in top bar) */}
      {!hideFloatingButton && !chatOpen && (
        <button
          type="button"
          onClick={openFrogyPanel}
          aria-label={fabLabel}
          className="fixed bottom-24 lg:bottom-6 right-5 z-30 inline-flex items-center gap-2.5 min-h-[48px] pl-2 pr-4 py-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)] shadow-[var(--shadow-soft)] text-[14px] font-semibold text-[var(--ink)] transition-all duration-150 cursor-pointer"
        >
          <FrogyMascot
            size="xs"
            mood={mascotMood}
            equippedMascot={equippedMascot}
            equippedHat={equippedHat}
            equippedGlasses={equippedGlasses}
            className="!w-8 !h-8"
          />
          <span>{fabLabel}</span>
        </button>
      )}
    </>
  );
}

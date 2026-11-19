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
  Minimize2,
} from 'lucide-react';
import { FrogyHalfBody } from './FrogyMascot';
import { FrogyMood } from '../types';
import { getStoredToken } from '../lib/api';

async function parseApiJson<T>(res: Response): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        `Endpoint Frogy AI (${res.status}) tidak tersedia di server ini. Pastikan backend API aktif.`
      );
    }
    throw new Error(
      `Server mengembalikan respons kosong (Status ${res.status}). Coba kirim ulang sebentar lagi.`
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const trimmed = rawText.trim();
    if (trimmed.startsWith('<!') || trimmed.toLowerCase().includes('<html')) {
      throw new Error(
        'Server mengembalikan halaman HTML alih-alih API JSON. Pastikan endpoint /api/frogy aktif.'
      );
    }
    const preview = trimmed.replace(/\s+/g, ' ').slice(0, 120);
    throw new Error(
      `Respons server tidak valid (${res.status})${preview ? `: ${preview}` : '.'}`
    );
  }

  if (!res.ok) {
    throw new Error(parsed?.error || `Permintaan Frogy AI gagal (${res.status}).`);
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

const LOCAL_ENCOURAGEMENTS = [
  'Ribbit! Pelan-pelan tapi pasti — pahami satu bagian dulu sebelum lanjut ke halaman berikutnya.',
  'Coba tulis ulang konsep utama pakai bahasamu sendiri di ruang catatan kiri. Otakmu bakal ingat 2x lebih kuat!',
  'Kwak! Tarik napas sebentar, minum air, lalu sorot 3 kata kunci paling penting di materi ini.',
  'Setiap coretan dan catatan kecilmu hari ini bikin pemahamanmu makin tajam. Kamu hebat!',
  'Uji dirimu dengan satu pertanyaan singkat setelah selesai membaca satu sub-bab, ya!',
];

const QUICK_PROMPTS = [
  { label: 'Beri semangat!', prompt: 'Beri aku frogy-encouragement singkat biar makin semangat belajar materi ini!' },
  { label: 'Tips kuasai materi', prompt: 'Kasih 3 tips belajar paling efektif untuk menguasai materi yang sedang kubuka ini.' },
  { label: 'Rangkum inti materi', prompt: 'Bantu rangkum poin-poin paling penting dari materi ini dengan bahasa yang mudah dipahami.' },
  { label: '1 soal latihan', prompt: 'Buatkan 1 soal latihan singkat untuk menguji pemahamanku tentang materi ini (jangan langsung kasih jawabannya dulu).' },
];

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;

        // Simple **bold** inline segments
        const renderInline = (segment: string) => {
          const parts = segment.split(/(\*\*[^*]+\*\*)/g);
          return parts.map((part, idx) => {
            if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
              return (
                <strong key={idx} className="font-semibold">
                  {part.slice(2, -2)}
                </strong>
              );
            }
            return <React.Fragment key={idx}>{part}</React.Fragment>;
          });
        };

        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="text-[#FF4081] font-bold leading-5">•</span>
              <span className="flex-1">{renderInline(trimmed.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }

        if (/^\d+[.)]\s+/.test(trimmed)) {
          const match = trimmed.match(/^(\d+[.)])\s+(.*)$/);
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="font-mono text-[11px] font-bold text-[#5F6E51] dark:text-[#A5B694] mt-0.5">
                {match?.[1]}
              </span>
              <span className="flex-1">{renderInline(match?.[2] || trimmed)}</span>
            </div>
          );
        }

        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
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
  const [chatOpen, setChatOpen] = useState(false);
  const [bubbleVisible, setBubbleVisible] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [bubbleDismissedManually, setBubbleDismissedManually] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [bubbleText, setBubbleText] = useState<string>(LOCAL_ENCOURAGEMENTS[0]);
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
        ? `Ribbit${greetingName}! Materi **${fileTitle}** sudah tuntas! Mau review cepat atau bikin 1 soal uji ingatan bareng Frogy?`
        : `Halo${greetingName}! Aku Frogy di pojok kirimu. Lagi baca **${fileTitle}** (${fileType}), ya? Ketuk tombol cepat di bawah atau ketik pertanyaanmu kapan saja!`,
      createdAt: Date.now(),
    };
  }, [fileId, fileTitle, fileType, isCompleted, userName]);

  // Restore / reset per-file conversation when fileId changes
  useEffect(() => {
    setBubbleError(null);
    setChatError(null);
    setBubbleDismissedManually(false);
    setBubbleVisible(typeof window !== 'undefined' ? window.innerWidth >= 640 : true);
    setBubbleText(
      isCompleted
        ? 'Kwak! Materi ini sudah tuntas! Ketuk aku kalau mau review cepat atau minta quiz singkat.'
        : LOCAL_ENCOURAGEMENTS[0]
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
  }, [fileId, isCompleted, buildWelcomeMessage]);

  // Persist conversation per file in sessionStorage
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      sessionStorage.setItem(`frogy_chat_${fileId}`, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage quota issues
    }
  }, [fileId, messages]);

  // Gentle active-reading encouragement refresh every 95s while studying (only if bubble isn't dismissed & chat is closed)
  useEffect(() => {
    if (chatOpen || bubbleDismissedManually) return;
    const timer = window.setInterval(() => {
      setTipIndex((prev) => {
        const next = (prev + 1) % LOCAL_ENCOURAGEMENTS.length;
        setBubbleText(LOCAL_ENCOURAGEMENTS[next]);
        setBubbleError(null);
        setBubbleVisible(true);
        return next;
      });
    }, 95000);
    return () => window.clearInterval(timer);
  }, [chatOpen, bubbleDismissedManually]);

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
    materialExcerpt: materialExcerpt.slice(0, 12000),
    notesExcerpt: notesExcerpt.slice(0, 2500),
    materialImage: materialImage || undefined,
    isCompleted,
    activityHint,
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
      const data = await parseApiJson<{ tip: string; model?: FrogyModelId }>(res);
      setBubbleText(data.tip);
    } catch (err: any) {
      setBubbleError(err?.message || 'Tidak dapat terhubung ke layanan Gemini.');
    } finally {
      setLoadingTip(false);
    }
  };

  const handleTapMascot = () => {
    triggerWave();

    if (!chatOpen) {
      // Advance a fresh study encouragement/tip in the bubble and open the study buddy chat
      const nextIdx = (tipIndex + 1) % LOCAL_ENCOURAGEMENTS.length;
      setTipIndex(nextIdx);
      setBubbleText(LOCAL_ENCOURAGEMENTS[nextIdx]);
      setBubbleVisible(true);
      setBubbleDismissedManually(false);
      setChatOpen(true);
      window.setTimeout(() => inputRef.current?.focus(), 140);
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
      const data = await parseApiJson<{ reply: string; model?: FrogyModelId }>(res);

      const modelMsg: ChatMessage = {
        id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'model',
        text: data.reply,
        modelUsed: data.model || selectedModel,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch (err: any) {
      setChatError(err?.message || 'Gagal menghubungi Frogy AI. Periksa koneksi atau API key.');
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

  const mascotMood: FrogyMood = isCompleted
    ? 'celebrating'
    : sending || loadingTip
      ? 'happy'
      : 'studying';

  return (
    <div className="fixed bottom-0 left-2 sm:left-5 z-40 pointer-events-none flex flex-col items-start">
      {/* Multi-turn Gemini Study Buddy Chat Popover */}
      <AnimatePresence>
        {chatOpen && (
          <motion.section
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            aria-label="Obrolan Frogy Study Buddy"
            className="pointer-events-auto mb-1.5 w-[calc(100vw-1rem)] max-w-[390px] rounded-2xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] shadow-2xl overflow-hidden flex flex-col max-h-[min(74dvh,520px)]"
          >
            {/* Chat Header */}
            <div className="px-3.5 py-2.5 border-b border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#e6f1ff] dark:bg-[#0a192f] flex items-end justify-center overflow-hidden shrink-0 border border-[#c5d6ec] dark:border-[#233554]">
                  <FrogyHalfBody
                    mood={mascotMood}
                    equippedMascot={equippedMascot}
                    equippedHat={equippedHat}
                    equippedGlasses={equippedGlasses}
                    isWaving={isWaving}
                    width={42}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                      Frogy Study Buddy
                    </h2>
                  </div>
                  <p className="text-[11px] text-[#4a6285] dark:text-[#8892b0] truncate">
                    {fileTitle}
                    {materialExcerpt.trim().length > 0
                      ? ' · Isi file terbaca'
                      : materialImage?.base64
                        ? ' · Gambar materi terbaca'
                        : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {/* Model Mode Toggle */}
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#e6f1ff] dark:bg-[#0a192f]"
                  title="Pilih kecepatan vs kedalaman jawaban Frogy"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedModel('gemini-4-hydrogen')}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                      selectedModel === 'gemini-4-hydrogen'
                        ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                        : 'text-[#4a6285] dark:text-[#8892b0]'
                    }`}
                  >
                    Cerdas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedModel('gemini-3.1-flash-lite')}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                      selectedModel === 'gemini-3.1-flash-lite'
                        ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                        : 'text-[#4a6285] dark:text-[#8892b0]'
                    }`}
                  >
                    Cepat
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleResetChat}
                  className="p-1.5 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
                  title="Mulai percakapan baru"
                  aria-label="Reset percakapan"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  className="p-1.5 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
                  title="Tutup panel chat"
                  aria-label="Tutup panel chat"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Scrollable Multi-Turn Conversation Thread */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[86%] rounded-2xl px-3 py-2 text-xs ${
                        isUser
                          ? 'bg-[#FF4081] text-white rounded-br-sm'
                          : 'bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] text-[#0a192f] dark:text-[#e6f1ff] rounded-bl-sm shadow-2xs'
                      }`}
                    >
                      {renderFormattedText(msg.text)}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] px-3.5 py-2.5 text-xs text-[#4a6285] dark:text-[#a8b2d1] flex items-center gap-2">
                    <span className="inline-flex gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#64ffda] animate-bounce [animation-delay:-0.2s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF4081] animate-bounce [animation-delay:-0.1s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#64ffda] animate-bounce" />
                    </span>
                    <span>Sedang berpikir...</span>
                  </div>
                </div>
              )}

              {chatError && (
                <div className="rounded-xl border border-[#ef4444]/40 bg-[#fee2e2] dark:bg-[#2b1724] px-3 py-2 text-xs text-[#991b1b] dark:text-[#fca5a5] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{chatError}</span>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>

            {/* Quick Encouragement & Study Tip Starters */}
            <div className="px-3 py-2 border-t border-[#dbe7f7] dark:border-[#233554] bg-[#e6f1ff] dark:bg-[#112240] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  disabled={sending}
                  onClick={() => handleSendMessage(qp.prompt)}
                  className="shrink-0 inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda] text-[11px] font-semibold text-[#0a192f] dark:text-[#e6f1ff] whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Sparkles className="w-3 h-3 text-[#FF4081]" />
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
              className="p-2.5 border-t border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] flex items-end gap-2"
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder="Tanya materi, minta tips, atau semangat..."
                className="flex-1 min-h-[40px] max-h-24 px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] placeholder:text-[#64748b] focus:outline-none focus:border-[#64ffda] resize-none"
              />
              <button
                type="submit"
                disabled={sending || !inputText.trim()}
                className="min-w-[40px] min-h-[40px] px-3 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-45 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Kirim pesan ke Frogy"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Bottom-Left Corner Anchor Row: Half-Body Frogy + Speech Bubble (stacks above mascot on mobile to avoid overlapping LofiDock) */}
      <div className="flex flex-col-reverse sm:flex-row items-start sm:items-end gap-1.5 sm:gap-2">
        {/* Interactive Peeking Half-Body Mascot */}
        <div className="relative pointer-events-auto">
          {/* Tap Micro-Reaction Badge */}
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
            aria-label={chatOpen ? 'Tutup obrolan Frogy' : 'Ketuk Frogy untuk tips belajar & obrolan AI'}
            title="Ketuk Frogy untuk tips belajar, semangat, dan tanya materi!"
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
              className="pointer-events-auto mb-1 sm:mb-2 max-w-[235px] sm:max-w-[275px] rounded-2xl rounded-bl-sm border border-[#c5d6ec] dark:border-[#2e4a72] bg-white/96 dark:bg-[#172a45]/96 backdrop-blur-xs px-3 py-2.5 shadow-lg"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] sm:text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] leading-snug">
                  {loadingTip ? (
                    <span className="text-[#4a6285] dark:text-[#a8b2d1]">
                      Lagi merangkai semangat buatmu...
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
                  className="p-1 rounded-md text-[#4a6285] dark:text-[#8892b0] hover:text-[#0a192f] dark:hover:text-[#e6f1ff] cursor-pointer shrink-0"
                  aria-label="Tutup gelembung tips"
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
                  <span>Tips AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerWave();
                    setChatOpen(true);
                    window.setTimeout(() => inputRef.current?.focus(), 140);
                  }}
                  className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FF4081] hover:bg-[#E73370] text-white text-[10px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  <MessageCircleHeart className="w-2.5 h-2.5" />
                  <span>Tanya Frogy</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

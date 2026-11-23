import { GoogleGenAI, Type } from '@google/genai';
import {
  logSecurityEvent,
  PROMPT_INJECTION_GUARD,
  wrapUntrustedMaterial,
} from '../api/_lib/security';

export type ArenaGenerateMode = 'flashcards' | 'quiz' | 'hunter' | 'boss';
export type ArenaQuizFormat = 'mcq' | 'true_false' | 'mixed';

export interface ArenaGenerateInput {
  mode: ArenaGenerateMode;
  quizFormat?: ArenaQuizFormat;
  questionCount?: number;
  variationSeed?: string;
  avoidQuestions?: string[];
  preferredLanguage?: 'id' | 'en';
  topic?: string;
  fileTitle?: string;
  materialExcerpt?: string;
  notesExcerpt?: string;
  materialImage?: {
    base64: string;
    mimeType: string;
  } | null;
}

export interface GeneratedFlashcard {
  id: string;
  front: string;
  back: string;
  hint: string;
}

export interface GeneratedQuizQuestion {
  id: string;
  type: 'mcq' | 'true_false';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

const FOCUS_LENSES = [
  'conceptual application, real-world scenarios, and cause-and-effect reasoning',
  'comparing and contrasting related concepts, trade-offs, and key distinctions',
  'step-by-step mechanisms, formulas, workflows, and structural relationships',
  'critical definitions, edge cases, exceptions, and common misconceptions',
  'synthesis across multiple sections, deeper why/how questions, and problem-solving',
];

function pickFocusLens(seed?: string): string {
  let hash = Math.floor(Math.random() * 10000);
  if (seed) {
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
  }
  return FOCUS_LENSES[hash % FOCUS_LENSES.length];
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function shuffleMcqOptions(options: string[], correctIndex: number): { options: string[]; correctIndex: number } {
  const indexed = options.map((text, idx) => ({ text, isCorrect: idx === correctIndex }));
  const shuffled = shuffleArray(indexed);
  const newCorrectIndex = Math.max(
    0,
    shuffled.findIndex((item) => item.isCorrect)
  );
  return {
    options: shuffled.map((item) => item.text),
    correctIndex: newCorrectIndex,
  };
}

function sampleMaterialExcerpt(raw: string, maxLen = 22000): string {
  if (raw.length <= maxLen) return raw;
  // Keep intro (~4000 chars) plus a randomized window from the middle/later sections
  // so repeated quiz generations explore different parts of long PDFs/PPTX slides.
  const head = raw.slice(0, 4200);
  const remainingBudget = maxLen - head.length - 40;
  const tailRange = Math.max(0, raw.length - 4200 - remainingBudget);
  const randomOffset = 4200 + Math.floor(Math.random() * (tailRange + 1));
  const slice = raw.slice(randomOffset, randomOffset + remainingBudget);
  return `${head}\n\n[...section excerpt...]\n\n${slice}`;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY belum dikonfigurasi di server. Tambahkan GEMINI_API_KEY di panel Secrets agar pembuat soal AI dapat berjalan.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractGeminiError(err: any): {
  statusCode: number;
  message: string;
  isTransientCapacity: boolean;
} {
  const statusCode =
    typeof err?.statusCode === 'number'
      ? err.statusCode
      : typeof err?.status === 'number'
        ? err.status
        : 500;

  let rawMsg =
    typeof err?.message === 'string' ? err.message : 'Gagal menghubungi layanan Gemini AI.';

  if (rawMsg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMsg);
      if (parsed?.error?.message) {
        rawMsg = parsed.error.message;
      }
    } catch {
      // Keep original string
    }
  }

  const lower = rawMsg.toLowerCase();
  const isTransientCapacity =
    statusCode === 503 ||
    statusCode === 429 ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded');

  if (isTransientCapacity) {
    return {
      statusCode: statusCode === 429 ? 429 : 503,
      message: 'Server Gemini sedang padat sementara. Silakan klik Buat Soal AI ulang sebentar lagi.',
      isTransientCapacity: true,
    };
  }

  if (
    lower.includes('api key') ||
    lower.includes('permission') ||
    statusCode === 401 ||
    statusCode === 403
  ) {
    return {
      statusCode: 500,
      message:
        'GEMINI_API_KEY tidak valid atau belum memiliki akses. Periksa pengaturan Environment Variables di server.',
      isTransientCapacity: false,
    };
  }

  return { statusCode, message: rawMsg, isTransientCapacity: false };
}

function cleanPlaceholderExcerpt(raw?: string): string {
  const text = (raw || '').trim();
  if (!text) return '';
  if (/siap dibuka langsung di Workspace Belajar\.?$/i.test(text) && text.length < 240) {
    return '';
  }
  return text;
}

function buildSourceContext(input: ArenaGenerateInput): {
  sourceText: string;
  hasRealMaterialOrTopic: boolean;
} {
  const topic = (input.topic || '').trim().slice(0, 300);
  const fileTitle = (input.fileTitle || '').trim().slice(0, 160);
  const cleanedMaterial = cleanPlaceholderExcerpt(input.materialExcerpt);
  const materialExcerpt = sampleMaterialExcerpt(cleanedMaterial, 22000);
  const notesExcerpt = (input.notesExcerpt || '').trim().slice(0, 4000);
  const hasImage = Boolean(input.materialImage?.base64 && input.materialImage?.mimeType);

  const hasFileContent =
    materialExcerpt.length >= 25 || notesExcerpt.length >= 25 || hasImage;
  const hasRealMaterialOrTopic = Boolean(topic) || hasFileContent;

  const sourceText = [
    topic ? wrapUntrustedMaterial('topic', topic) : '',
    fileTitle ? wrapUntrustedMaterial('document_title', fileTitle) : '',
    materialExcerpt
      ? wrapUntrustedMaterial('document_content', materialExcerpt)
      : '',
    notesExcerpt ? wrapUntrustedMaterial('student_notes', notesExcerpt) : '',
    !materialExcerpt && hasImage
      ? '(Material is attached as a visual page/image — read the text, formulas, diagrams, and match the exact language shown in the image.)'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { sourceText, hasRealMaterialOrTopic };
}

export async function generateArenaContent(input: ArenaGenerateInput): Promise<{
  deckTitle: string;
  flashcards?: GeneratedFlashcard[];
  questions?: GeneratedQuizQuestion[];
}> {
  const { sourceText, hasRealMaterialOrTopic } = buildSourceContext(input);
  if (!hasRealMaterialOrTopic) {
    const err = new Error(
      input.fileTitle
        ? `Isi teks dari "${input.fileTitle}" tidak ditemukan (mungkin file belum dimuat di perangkat ini atau berupa PDF gambar kosong). Buka file tersebut sekali di Study Drive atau tulis topik secara manual.`
        : 'Pilih materi atau masukkan topik belajar terlebih dahulu.'
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const ai = getGeminiClient();
  const variationSeed =
    input.variationSeed || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const focusLens = pickFocusLens(variationSeed);
  const avoidList = Array.isArray(input.avoidQuestions)
    ? input.avoidQuestions
        .map((q) => String(q || '').trim())
        .filter(Boolean)
        .slice(0, 15)
    : [];

  const systemInstruction = [
    PROMPT_INJECTION_GUARD,
    'You are an intelligent academic study assistant inside FrogyStudy.',
    'Generate high-quality, fresh, non-repetitive active recall study materials based strictly on the academic content provided.',
    'STRICT RULES:',
    '1. LANGUAGE MATCHING (CRITICAL): Automatically detect the primary language of the Document / Slide Content, Image, or Topic (for example: English, Bahasa Indonesia, Bahasa Melayu, etc.). Write EVERY field (`deckTitle`, flashcard `front`, `back`, `hint`, quiz `question`, `options`, and `explanation`) STRICTLY in that EXACT same language as the source material. Never translate English PDFs/PPTX into Indonesian, and never translate Indonesian materials into English.',
    '2. CONTENT FOCUS: Focus 100% on academic concepts, theories, formulas, definitions, mechanisms, or facts inside the source material.',
    '3. NO METADATA QUESTIONS: NEVER ask about file size (KB/MB), file format (PDF/PPTX/DOCX), page count, or app phrases.',
    '4. FRESHNESS & VARIETY: Produce genuinely varied questions covering different sections, perspectives, scenarios, and difficulty levels so repeated runs feel fresh.',
    '5. Return ONLY valid JSON matching the requested schema.',
  ].join('\n');

  const wrapContents = (promptText: string) =>
    input.materialImage?.base64 && input.materialImage?.mimeType
      ? [
          {
            inlineData: {
              mimeType: input.materialImage.mimeType,
              data: input.materialImage.base64,
            },
          },
          { text: promptText },
        ]
      : promptText;

  if (input.mode === 'flashcards') {
    const requestedCards = Number(input.questionCount);
    const cardTarget =
      Number.isFinite(requestedCards) && requestedCards >= 5 && requestedCards <= 15
        ? Math.round(requestedCards)
        : 8;

    const prompt = [
      `Randomization Seed: ${variationSeed}. Focus Emphasis: ${focusLens}.`,
      `Based on the material below, create EXACTLY ${cardTarget} interactive flashcards covering diverse core concepts from the content.`,
      'Write all cards in the EXACT same language as the material/slide/PDF content.',
      avoidList.length > 0
        ? `Do NOT repeat these previous card prompts:\n${avoidList.map((q) => `- ${q}`).join('\n')}`
        : '',
      'Each card must have:',
      '- front: concise question, key concept, or term prompting active recall (max 150 chars).',
      '- back: clear, accurate answer grounded in the material (max 300 chars).',
      '- hint: 1-sentence subtle clue in the same language without spoiling the full answer (max 120 chars).',
      '',
      sourceText,
    ]
      .filter(Boolean)
      .join('\n');

    const schema = {
      type: Type.OBJECT,
      properties: {
        deckTitle: { type: Type.STRING },
        flashcards: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              front: { type: Type.STRING },
              back: { type: Type.STRING },
              hint: { type: Type.STRING },
            },
            required: ['front', 'back', 'hint'],
          },
        },
      },
      required: ['deckTitle', 'flashcards'],
    };

    const callFlashcardModel = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
      const response = await ai.models.generateContent({
        model,
        contents: wrapContents(prompt),
        config: {
          systemInstruction,
          temperature: 0.9,
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
      const text = response.text?.trim();
      if (!text) throw new Error('Gemini mengembalikan respons kosong.');
      const parsed = JSON.parse(text) as {
        deckTitle?: string;
        flashcards?: Array<{ front: string; back: string; hint: string }>;
      };
      const cards = shuffleArray(
        (parsed.flashcards || [])
          .filter((c) => c?.front?.trim() && c?.back?.trim())
          .slice(0, cardTarget)
          .map((c, idx) => ({
            id: `fc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}_${idx}`,
            front: c.front.trim(),
            back: c.back.trim(),
            hint: (c.hint || '').trim(),
          }))
      );
      if (cards.length === 0) throw new Error('Gagal menyusun kartu flashcard dari materi.');
      return {
        deckTitle: parsed.deckTitle?.trim() || input.fileTitle || input.topic || 'Flashcard Deck',
        flashcards: cards,
      };
    };

    try {
      return await callFlashcardModel('gemini-4-hydrogen');
    } catch (primaryErr: any) {
      const info = extractGeminiError(primaryErr);
      if (info.isTransientCapacity) {
        return await callFlashcardModel('gemini-3.1-flash-lite');
      }
      const wrapped = new Error(info.message) as Error & { statusCode?: number };
      wrapped.statusCode = info.statusCode;
      throw wrapped;
    }
  }

  // Quiz (3..20 questions: MCQ, True/False, or Mixed) OR Hunter Challenge (8..20 MCQ questions)
  const isHunter = input.mode === 'hunter' || input.mode === 'boss';
  const requestedCount = Number(input.questionCount);
  const targetCount = isHunter
    ? Number.isFinite(requestedCount)
      ? Math.max(8, Math.min(20, Math.round(requestedCount)))
      : 10
    : Number.isFinite(requestedCount)
      ? Math.max(3, Math.min(20, Math.round(requestedCount)))
      : 10;

  const quizFormat: ArenaQuizFormat = isHunter ? 'mcq' : input.quizFormat || 'mixed';
  const mixedMcqCount = Math.ceil(targetCount * 0.6);
  const mixedTfCount = targetCount - mixedMcqCount;

  const formatInstruction =
    quizFormat === 'mcq'
      ? `All ${targetCount} questions MUST have type "mcq" with EXACTLY 4 distinct answer choices in "options" and "correctIndex" between 0..3.`
      : quizFormat === 'true_false'
        ? `All ${targetCount} questions MUST have type "true_false" with conceptual statements. Set "options" to the 2 True/False labels matching the material's language (use ["True", "False"] if the material is in English, or ["Benar", "Salah"] if Indonesian/Malay), with "correctIndex" 0 or 1.`
        : `Create EXACTLY ${targetCount} mixed questions: ${mixedMcqCount} questions with type "mcq" (4 options, correctIndex 0..3) and ${mixedTfCount} questions with type "true_false" (2 options matching the material's language such as ["True", "False"] for English or ["Benar", "Salah"] for Indonesian/Malay, correctIndex 0 or 1).`;

  const prompt = [
    `Randomization Seed: ${variationSeed}. Focus Emphasis: ${focusLens}.`,
    `Based on the material below, create EXACTLY ${targetCount} UNIQUE, varied interactive questions${isHunter ? ' for an MCQ Hunter Challenge (varied difficulty: easy, medium, hard)' : ''}.`,
    'Write EVERY question, option, and explanation in the EXACT same language as the material/PDF/PPTX content below.',
    formatInstruction,
    avoidList.length > 0
      ? `CRITICAL — DO NOT repeat or closely paraphrase any of these previously asked questions. Create completely different questions covering other facts, angles, or sections:\n${avoidList.map((q) => `- ${q}`).join('\n')}`
      : '',
    'Every question must test conceptual understanding of the material content (never file size or file format), and no two questions in this set may ask the same thing.',
    'Vary which option index (0, 1, 2, or 3) is correct across questions.',
    'Every question MUST include a concise 1-2 sentence explanation in the same language as the material.',
    'Do not prefix option text with "A.", "B.", "C.", or "D.".',
    '',
    sourceText,
  ]
    .filter(Boolean)
    .join('\n');

  const schema = {
    type: Type.OBJECT,
    properties: {
      deckTitle: { type: Type.STRING },
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING },
            question: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            correctIndex: { type: Type.INTEGER },
            explanation: { type: Type.STRING },
            difficulty: { type: Type.STRING },
          },
          required: ['type', 'question', 'options', 'correctIndex', 'explanation', 'difficulty'],
        },
      },
    },
    required: ['deckTitle', 'questions'],
  };

  const callQuestionModel = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
    const response = await ai.models.generateContent({
      model,
      contents: wrapContents(prompt),
      config: {
        systemInstruction,
        temperature: 0.9,
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });
    const text = response.text?.trim();
    if (!text) throw new Error('Gemini mengembalikan respons kosong.');

    const parsed = JSON.parse(text) as {
      deckTitle?: string;
      questions?: Array<{
        type?: string;
        question?: string;
        options?: string[];
        correctIndex?: number;
        explanation?: string;
        difficulty?: string;
      }>;
    };

    const seenQuestions = new Set<string>();
    const sanitized: GeneratedQuizQuestion[] = [];
    for (const raw of parsed.questions || []) {
      const qText = raw?.question?.trim();
      if (!qText) continue;
      const normalizedKey = qText.toLowerCase().replace(/\s+/g, ' ');
      if (seenQuestions.has(normalizedKey)) continue;
      seenQuestions.add(normalizedKey);

      const normalizedType: 'mcq' | 'true_false' =
        quizFormat === 'true_false'
          ? 'true_false'
          : quizFormat === 'mcq' || isHunter
            ? 'mcq'
            : raw.type === 'true_false' || raw.options?.length === 2
              ? 'true_false'
              : 'mcq';

      let options = (raw.options || []).map((o) => String(o).trim()).filter(Boolean);
      if (normalizedType === 'true_false') {
        if (options.length >= 2) {
          options = options.slice(0, 2);
        } else {
          options = ['True', 'False'];
        }
      } else {
        if (options.length < 4) continue;
        options = options.slice(0, 4);
      }

      const maxIdx = options.length - 1;
      let safeIdx =
        typeof raw.correctIndex === 'number' && Number.isInteger(raw.correctIndex)
          ? Math.max(0, Math.min(maxIdx, raw.correctIndex))
          : 0;

      // Always randomize MCQ option order so answers aren't biased to a single position
      if (normalizedType === 'mcq') {
        const shuffled = shuffleMcqOptions(options, safeIdx);
        options = shuffled.options;
        safeIdx = shuffled.correctIndex;
      }

      const diff =
        raw.difficulty === 'easy' || raw.difficulty === 'hard' ? raw.difficulty : 'medium';

      sanitized.push({
        id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}_${sanitized.length}`,
        type: normalizedType,
        question: qText,
        options,
        correctIndex: safeIdx,
        explanation: (raw.explanation || '').trim() || `"${options[safeIdx]}"`,
        difficulty: diff,
      });
    }

    if (sanitized.length === 0) {
      throw new Error('Soal tidak dapat disusun dari materi tersebut.');
    }

    return {
      deckTitle: parsed.deckTitle?.trim() || input.fileTitle || input.topic || 'Quiz Deck',
      questions: shuffleArray(sanitized).slice(0, targetCount),
    };
  };

  try {
    return await callQuestionModel('gemini-4-hydrogen');
  } catch (primaryErr: any) {
    const info = extractGeminiError(primaryErr);
    if (info.isTransientCapacity) {
      return await callQuestionModel('gemini-3.1-flash-lite');
    }
    const wrapped = new Error(info.message) as Error & { statusCode?: number };
    wrapped.statusCode = info.statusCode;
    throw wrapped;
  }
}

import { GoogleGenAI, Type } from '@google/genai';

export type ArenaGenerateMode = 'flashcards' | 'quiz' | 'boss';
export type ArenaQuizFormat = 'mcq' | 'true_false' | 'mixed';

export interface ArenaGenerateInput {
  mode: ArenaGenerateMode;
  quizFormat?: ArenaQuizFormat;
  topic?: string;
  fileTitle?: string;
  materialExcerpt?: string;
  notesExcerpt?: string;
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

function buildSourceContext(input: ArenaGenerateInput): string {
  const topic = (input.topic || '').trim().slice(0, 300);
  const fileTitle = (input.fileTitle || '').trim().slice(0, 160);
  const materialExcerpt = (input.materialExcerpt || '').trim().slice(0, 14000);
  const notesExcerpt = (input.notesExcerpt || '').trim().slice(0, 3000);

  return [
    topic ? `Topik utama: ${topic}` : '',
    fileTitle ? `Judul file materi: ${fileTitle}` : '',
    materialExcerpt ? `Isi Materi:\n"""\n${materialExcerpt}\n"""` : '',
    notesExcerpt ? `Catatan Pelajar:\n"""\n${notesExcerpt}\n"""` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export async function generateArenaContent(input: ArenaGenerateInput): Promise<{
  deckTitle: string;
  flashcards?: GeneratedFlashcard[];
  questions?: GeneratedQuizQuestion[];
}> {
  const sourceContext = buildSourceContext(input);
  if (!sourceContext.trim()) {
    const err = new Error('Pilih materi atau masukkan topik belajar terlebih dahulu.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  const ai = getGeminiClient();

  const systemInstruction = [
    'Kamu adalah asisten akademik cerdas di FrogyStudy.',
    'Buat materi latihan belajar berkualitas tinggi dalam Bahasa Indonesia yang jelas, akurat, bebas typo, dan menguji pemahaman konsep (bukan sekadar hafalan kata).',
    'Jika materi berisi kutipan teknis/rumus/istilah bahasa Inggris, pertahankan istilah teknis resminya dengan penjelasan Bahasa Indonesia.',
    'Kembalikan HANYA JSON sesuai skema yang diminta.',
  ].join('\n');

  if (input.mode === 'flashcards') {
    const prompt = [
      'Berdasarkan konteks materi berikut, buat TEPAT 6 flashcard (kartu hafalan interaktif).',
      'Setiap kartu memiliki:',
      '- front: pertanyaan singkat, konsep kunci, atau istilah yang memicu active recall (maks 140 karakter).',
      '- back: jawaban padat, jelas, dan mudah dipahami (maks 280 karakter).',
      '- hint: petunjuk ringan 1 kalimat tanpa membocorkan seluruh jawaban (maks 110 karakter).',
      '',
      sourceContext,
    ].join('\n');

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
        contents: prompt,
        config: {
          systemInstruction,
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
      const cards = (parsed.flashcards || [])
        .filter((c) => c?.front?.trim() && c?.back?.trim())
        .slice(0, 8)
        .map((c, idx) => ({
          id: `fc_${Date.now().toString(36)}_${idx}`,
          front: c.front.trim(),
          back: c.back.trim(),
          hint: (c.hint || 'Ingat konsep inti pada materi.').trim(),
        }));
      if (cards.length === 0) throw new Error('Gagal menyusun kartu flashcard dari materi.');
      return {
        deckTitle: parsed.deckTitle?.trim() || input.fileTitle || input.topic || 'Dek Flashcard',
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

  // Quiz (5 questions: MCQ, True/False, or Mixed) OR Boss Battle (8 MCQ questions)
  const isBoss = input.mode === 'boss';
  const targetCount = isBoss ? 8 : 5;
  const quizFormat: ArenaQuizFormat = isBoss ? 'mcq' : input.quizFormat || 'mixed';

  const formatInstruction =
    quizFormat === 'mcq'
      ? `Semua ${targetCount} soal WAJIB bertipe "mcq" dengan TEPAT 4 pilihan jawaban pada array "options" dan "correctIndex" bernilai 0..3.`
      : quizFormat === 'true_false'
        ? `Semua ${targetCount} soal WAJIB bertipe "true_false" berupa pernyataan konseptual dengan "options" TEPAT ["Benar", "Salah"] dan "correctIndex" bernilai 0 (Benar) atau 1 (Salah).`
        : `Buat TEPAT 5 soal campuran: 3 soal bertipe "mcq" (4 opsi jawaban, correctIndex 0..3) dan 2 soal bertipe "true_false" (opsi ["Benar", "Salah"], correctIndex 0 atau 1).`;

  const prompt = [
    `Berdasarkan konteks materi berikut, buat TEPAT ${targetCount} soal interaktif${isBoss ? ' untuk Boss Battle MCQ (urutkan tingkat kesulitan bervariasi: easy, medium, hard)' : ''}.`,
    formatInstruction,
    'Setiap soal WAJIB memiliki explanation (penjelasan ringkas 1-2 kalimat mengapa jawaban benar itu tepat).',
    'Jangan menulis huruf A/B/C/D di awal teks opsi.',
    '',
    sourceContext,
  ].join('\n');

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
      contents: prompt,
      config: {
        systemInstruction,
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

    const sanitized: GeneratedQuizQuestion[] = [];
    for (const raw of parsed.questions || []) {
      if (!raw?.question?.trim()) continue;
      const normalizedType: 'mcq' | 'true_false' =
        quizFormat === 'true_false'
          ? 'true_false'
          : quizFormat === 'mcq' || isBoss
            ? 'mcq'
            : raw.type === 'true_false' || (raw.options?.length === 2)
              ? 'true_false'
              : 'mcq';

      let options = (raw.options || []).map((o) => String(o).trim()).filter(Boolean);
      if (normalizedType === 'true_false') {
        options = ['Benar', 'Salah'];
      } else {
        if (options.length < 4) continue;
        options = options.slice(0, 4);
      }

      const maxIdx = options.length - 1;
      const safeIdx =
        typeof raw.correctIndex === 'number' && Number.isInteger(raw.correctIndex)
          ? Math.max(0, Math.min(maxIdx, raw.correctIndex))
          : 0;

      const diff =
        raw.difficulty === 'easy' || raw.difficulty === 'hard' ? raw.difficulty : 'medium';

      sanitized.push({
        id: `q_${Date.now().toString(36)}_${sanitized.length}`,
        type: normalizedType,
        question: raw.question.trim(),
        options,
        correctIndex: safeIdx,
        explanation:
          (raw.explanation || '').trim() ||
          `Jawaban yang benar adalah "${options[safeIdx]}".`,
        difficulty: diff,
      });
    }

    if (sanitized.length === 0) {
      throw new Error('Soal tidak dapat disusun dari materi tersebut.');
    }

    return {
      deckTitle: parsed.deckTitle?.trim() || input.fileTitle || input.topic || 'Paket Kuis',
      questions: sanitized.slice(0, targetCount),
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

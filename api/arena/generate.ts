import { GoogleGenAI, Type } from '@google/genai';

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
  const head = raw.slice(0, 4200);
  const remainingBudget = maxLen - head.length - 40;
  const tailRange = Math.max(0, raw.length - 4200 - remainingBudget);
  const randomOffset = 4200 + Math.floor(Math.random() * (tailRange + 1));
  const slice = raw.slice(randomOffset, randomOffset + remainingBudget);
  return `${head}\n\n[...section excerpt...]\n\n${slice}`;
}

function sendJson(res: any, status: number, payload: unknown) {
  if (typeof res?.status === 'function' && typeof res?.json === 'function') {
    res.status(status).json(payload);
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: any): Promise<Record<string, any>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  return await new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk: any) => {
      raw += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('Ukuran permintaan terlalu besar.'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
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
      // ignore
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
        'GEMINI_API_KEY tidak valid atau belum memiliki akses. Periksa pengaturan Environment Variables di Vercel/Secrets.',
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

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Metode tidak diizinkan. Gunakan POST.' });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      sendJson(res, 500, {
        error:
          'GEMINI_API_KEY belum dikonfigurasi di Environment Variables server/Vercel. Tambahkan GEMINI_API_KEY agar pembuat soal AI dapat berjalan.',
      });
      return;
    }

    const body = await readJsonBody(req);
    const mode = body.mode === 'flashcards' || body.mode === 'boss' ? body.mode : 'quiz';
    const quizFormat =
      body.quizFormat === 'mcq' || body.quizFormat === 'true_false' ? body.quizFormat : 'mixed';
    const requestedCount = Number(body.questionCount);
    const variationSeed = String(
      body.variationSeed || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    );
    const avoidList = Array.isArray(body.avoidQuestions)
      ? body.avoidQuestions
          .map((q: any) => String(q || '').trim())
          .filter(Boolean)
          .slice(0, 15)
      : [];
    const focusLens = pickFocusLens(variationSeed);

    const topic = String(body.topic || '').trim().slice(0, 300);
    const fileTitle = String(body.fileTitle || '').trim().slice(0, 160);
    const materialExcerpt = sampleMaterialExcerpt(
      cleanPlaceholderExcerpt(String(body.materialExcerpt || '')),
      22000
    );
    const notesExcerpt = String(body.notesExcerpt || '').trim().slice(0, 4000);
    const materialImage =
      body.materialImage?.base64 && body.materialImage?.mimeType
        ? {
            base64: String(body.materialImage.base64),
            mimeType: String(body.materialImage.mimeType),
          }
        : null;

    const hasRealContent =
      Boolean(topic) ||
      materialExcerpt.length >= 25 ||
      notesExcerpt.length >= 25 ||
      Boolean(materialImage);

    if (!hasRealContent) {
      sendJson(res, 400, {
        error: fileTitle
          ? `Isi teks dari "${fileTitle}" tidak ditemukan (mungkin file belum dimuat di perangkat ini atau berupa PDF scan kosong). Buka file tersebut sekali di Study Drive atau tulis topik secara manual.`
          : 'Pilih materi atau masukkan topik belajar terlebih dahulu.',
      });
      return;
    }

    const sourceContext = [
      topic ? `Topic: ${topic}` : '',
      fileTitle ? `Document Title: ${fileTitle}` : '',
      materialExcerpt
        ? `Document / Slide Content (PRIMARY SOURCE — match this exact language):\n"""\n${materialExcerpt}\n"""`
        : '',
      notesExcerpt ? `Student Notes:\n"""\n${notesExcerpt}\n"""` : '',
      !materialExcerpt && materialImage
        ? '(Material is attached as a visual page/image — read text, formulas, diagrams, and match the exact language shown in the image.)'
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction = [
      'You are an intelligent academic study assistant inside FrogyStudy.',
      'Generate high-quality, fresh, non-repetitive active recall study materials based strictly on the academic content provided.',
      'STRICT RULES:',
      '1. LANGUAGE MATCHING (CRITICAL): Automatically detect the primary language of the Document / Slide Content, Image, or Topic (e.g., English, Bahasa Indonesia, Bahasa Melayu, etc.). Write EVERY field (`deckTitle`, flashcard `front`, `back`, `hint`, quiz `question`, `options`, and `explanation`) STRICTLY in that EXACT same language as the source material. Never translate English PDFs/PPTX into Indonesian, and never translate Indonesian materials into English.',
      '2. CONTENT FOCUS: Focus 100% on academic concepts, theories, formulas, definitions, or facts inside the material.',
      '3. NO METADATA QUESTIONS: NEVER ask about file size (KB/MB), file format, page count, or app phrases.',
      '4. FRESHNESS & VARIETY: Produce genuinely varied questions covering different sections, perspectives, scenarios, and difficulty levels.',
      '5. Return ONLY valid JSON matching the requested schema.',
    ].join('\n');

    const wrapContents = (promptText: string) =>
      materialImage
        ? [
            { inlineData: { mimeType: materialImage.mimeType, data: materialImage.base64 } },
            { text: promptText },
          ]
        : promptText;

    if (mode === 'flashcards') {
      const cardTarget =
        Number.isFinite(requestedCount) && requestedCount >= 5 && requestedCount <= 15
          ? Math.round(requestedCount)
          : 8;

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

      const prompt = [
        `Randomization Seed: ${variationSeed}. Focus Emphasis: ${focusLens}.`,
        `Based on the material below, create EXACTLY ${cardTarget} flashcards (front, back, hint) strictly in the EXACT same language as the source material.`,
        avoidList.length > 0
          ? `Do NOT repeat these previous card prompts:\n${avoidList.map((q) => `- ${q}`).join('\n')}`
          : '',
        sourceContext,
      ]
        .filter(Boolean)
        .join('\n\n');

      const run = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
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
        const parsed = JSON.parse(response.text?.trim() || '{}');
        const flashcards = shuffleArray(
          (parsed.flashcards || [])
            .filter((c: any) => c?.front?.trim() && c?.back?.trim())
            .slice(0, cardTarget)
            .map((c: any, idx: number) => ({
              id: `fc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}_${idx}`,
              front: String(c.front).trim(),
              back: String(c.back).trim(),
              hint: String(c.hint || '').trim(),
            }))
        );
        return {
          deckTitle: String(parsed.deckTitle || fileTitle || topic || 'Flashcard Deck'),
          flashcards,
        };
      };

      try {
        sendJson(res, 200, await run('gemini-4-hydrogen'));
      } catch (err: any) {
        const info = extractGeminiError(err);
        if (info.isTransientCapacity) {
          sendJson(res, 200, await run('gemini-3.1-flash-lite'));
          return;
        }
        sendJson(res, info.statusCode, { error: info.message });
      }
      return;
    }

    const isBoss = mode === 'boss';
    const targetCount = isBoss
      ? Number.isFinite(requestedCount)
        ? Math.max(8, Math.min(20, Math.round(requestedCount)))
        : 10
      : Number.isFinite(requestedCount)
        ? Math.max(3, Math.min(20, Math.round(requestedCount)))
        : 10;

    const effectiveFormat = isBoss ? 'mcq' : quizFormat;
    const mixedMcqCount = Math.ceil(targetCount * 0.6);
    const mixedTfCount = targetCount - mixedMcqCount;

    const formatRule =
      effectiveFormat === 'mcq'
        ? `All ${targetCount} questions MUST have type "mcq" with 4 distinct options and correctIndex 0..3.`
        : effectiveFormat === 'true_false'
          ? `All ${targetCount} questions MUST have type "true_false" with 2 options matching the material language (["True", "False"] for English, ["Benar", "Salah"] for Indonesian/Malay) and correctIndex 0 or 1.`
          : `Create ${mixedMcqCount} "mcq" (4 options) and ${mixedTfCount} "true_false" (2 options matching material language: ["True", "False"] or ["Benar", "Salah"]).`;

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
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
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

    const prompt = [
      `Randomization Seed: ${variationSeed}. Focus Emphasis: ${focusLens}.`,
      `Based on the material below, create EXACTLY ${targetCount} UNIQUE interactive questions testing the material's concepts (never file size or format), strictly in the EXACT same language as the source material.`,
      formatRule,
      avoidList.length > 0
        ? `CRITICAL — DO NOT repeat or closely paraphrase any of these previously asked questions:\n${avoidList.map((q) => `- ${q}`).join('\n')}`
        : '',
      'Vary which option index (0, 1, 2, or 3) is correct across questions. Each question must include a concise explanation in the same language.',
      sourceContext,
    ]
      .filter(Boolean)
      .join('\n\n');

    const runQ = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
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
      const parsed = JSON.parse(response.text?.trim() || '{}');
      const seen = new Set<string>();
      const questions = (parsed.questions || [])
        .map((raw: any, idx: number) => {
          const qText = String(raw?.question || '').trim();
          if (!qText) return null;
          const key = qText.toLowerCase().replace(/\s+/g, ' ');
          if (seen.has(key)) return null;
          seen.add(key);

          const type: 'mcq' | 'true_false' =
            effectiveFormat === 'true_false'
              ? 'true_false'
              : effectiveFormat === 'mcq' || isBoss
                ? 'mcq'
                : raw.type === 'true_false' || raw.options?.length === 2
                  ? 'true_false'
                  : 'mcq';
          let options = Array.isArray(raw.options)
            ? raw.options.map((o: any) => String(o).trim()).filter(Boolean)
            : [];
          if (type === 'true_false') {
            options = options.length >= 2 ? options.slice(0, 2) : ['True', 'False'];
          } else if (options.length < 4) {
            return null;
          } else {
            options = options.slice(0, 4);
          }

          let safeIdx =
            typeof raw.correctIndex === 'number' && Number.isInteger(raw.correctIndex)
              ? Math.max(0, Math.min(options.length - 1, raw.correctIndex))
              : 0;
          if (type === 'mcq') {
            const shuffled = shuffleMcqOptions(options, safeIdx);
            options = shuffled.options;
            safeIdx = shuffled.correctIndex;
          }

          return {
            id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}_${idx}`,
            type,
            question: qText,
            options,
            correctIndex: safeIdx,
            explanation: String(raw.explanation || '').trim() || `"${options[safeIdx]}"`,
            difficulty: raw.difficulty === 'easy' || raw.difficulty === 'hard' ? raw.difficulty : 'medium',
          };
        })
        .filter((q: any) => q && q.question);

      return {
        deckTitle: String(parsed.deckTitle || fileTitle || topic || 'Quiz Deck'),
        questions: shuffleArray(questions).slice(0, targetCount),
      };
    };

    try {
      sendJson(res, 200, await runQ('gemini-4-hydrogen'));
    } catch (err: any) {
      const info = extractGeminiError(err);
      if (info.isTransientCapacity) {
        sendJson(res, 200, await runQ('gemini-3.1-flash-lite'));
        return;
      }
      sendJson(res, info.statusCode, { error: info.message });
    }
  } catch (err: any) {
    const info = extractGeminiError(err);
    sendJson(res, info.statusCode, { error: info.message });
  }
}

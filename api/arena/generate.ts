import { GoogleGenAI, Type } from '@google/genai';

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
    const topic = String(body.topic || '').trim().slice(0, 300);
    const fileTitle = String(body.fileTitle || '').trim().slice(0, 160);
    const materialExcerpt = cleanPlaceholderExcerpt(String(body.materialExcerpt || '')).slice(0, 15000);
    const notesExcerpt = String(body.notesExcerpt || '').trim().slice(0, 3500);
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
      topic ? `Topik utama: ${topic}` : '',
      fileTitle ? `Judul dokumen: ${fileTitle}` : '',
      materialExcerpt
        ? `Isi Dokumen Materi (WAJIB jadi acuan utama soal):\n"""\n${materialExcerpt}\n"""`
        : '',
      notesExcerpt ? `Catatan Pelajar:\n"""\n${notesExcerpt}\n"""` : '',
      !materialExcerpt && materialImage
        ? '(Materi dilampirkan sebagai gambar/halaman dokumen — baca teks, rumus, dan diagram di gambar tersebut.)'
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction = [
      'Kamu adalah asisten akademik cerdas di FrogyStudy.',
      'Buat materi latihan active recall berkualitas tinggi dalam Bahasa Indonesia yang jelas, akurat, dan menguji pemahaman isi konsep dari materi.',
      'ATURAN KETAT:',
      '1. Fokus 100% pada isi akademik (konsep, teori, rumus, definisi, proses, studi kasus) di dalam materi.',
      '2. DILARANG KERAS membuat pertanyaan tentang ukuran file (KB/MB), jenis file, jumlah halaman, atau teks meta aplikasi.',
      '3. Kembalikan HANYA JSON sesuai skema yang diminta.',
    ].join('\n');

    const wrapContents = (promptText: string) =>
      materialImage
        ? [
            { inlineData: { mimeType: materialImage.mimeType, data: materialImage.base64 } },
            { text: promptText },
          ]
        : promptText;

    if (mode === 'flashcards') {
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

      const prompt = `Berdasarkan isi materi berikut, buat TEPAT 6 flashcard (front, back, hint) dalam Bahasa Indonesia tentang konsep inti materi:\n\n${sourceContext}`;

      const run = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
        const response = await ai.models.generateContent({
          model,
          contents: wrapContents(prompt),
          config: { systemInstruction, responseMimeType: 'application/json', responseSchema: schema },
        });
        const parsed = JSON.parse(response.text?.trim() || '{}');
        const flashcards = (parsed.flashcards || [])
          .filter((c: any) => c?.front?.trim() && c?.back?.trim())
          .slice(0, 8)
          .map((c: any, idx: number) => ({
            id: `fc_${Date.now().toString(36)}_${idx}`,
            front: String(c.front).trim(),
            back: String(c.back).trim(),
            hint: String(c.hint || 'Ingat konsep inti materi.').trim(),
          }));
        return {
          deckTitle: String(parsed.deckTitle || fileTitle || topic || 'Dek Flashcard'),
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
    const targetCount = isBoss ? 8 : 5;
    const effectiveFormat = isBoss ? 'mcq' : quizFormat;
    const formatRule =
      effectiveFormat === 'mcq'
        ? `Semua ${targetCount} soal WAJIB bertipe "mcq" dengan 4 opsi dan correctIndex 0..3.`
        : effectiveFormat === 'true_false'
          ? `Semua ${targetCount} soal WAJIB bertipe "true_false" dengan opsi ["Benar", "Salah"] dan correctIndex 0 atau 1.`
          : 'Buat 3 soal "mcq" (4 opsi) dan 2 soal "true_false" (opsi ["Benar", "Salah"]).';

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

    const prompt = `Berdasarkan isi materi berikut, buat TEPAT ${targetCount} soal interaktif yang menguji konsep isi materi (bukan ukuran/format file).\n${formatRule}\nSetiap soal wajib punya explanation ringkas.\n\n${sourceContext}`;

    const runQ = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
      const response = await ai.models.generateContent({
        model,
        contents: wrapContents(prompt),
        config: { systemInstruction, responseMimeType: 'application/json', responseSchema: schema },
      });
      const parsed = JSON.parse(response.text?.trim() || '{}');
      const questions = (parsed.questions || [])
        .map((raw: any, idx: number) => {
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
          if (type === 'true_false') options = ['Benar', 'Salah'];
          else if (options.length < 4) return null;
          else options = options.slice(0, 4);

          const safeIdx =
            typeof raw.correctIndex === 'number' && Number.isInteger(raw.correctIndex)
              ? Math.max(0, Math.min(options.length - 1, raw.correctIndex))
              : 0;
          return {
            id: `q_${Date.now().toString(36)}_${idx}`,
            type,
            question: String(raw.question || '').trim(),
            options,
            correctIndex: safeIdx,
            explanation:
              String(raw.explanation || '').trim() ||
              `Jawaban yang benar adalah "${options[safeIdx]}".`,
            difficulty: raw.difficulty === 'easy' || raw.difficulty === 'hard' ? raw.difficulty : 'medium',
          };
        })
        .filter((q: any) => q && q.question)
        .slice(0, targetCount);

      return {
        deckTitle: String(parsed.deckTitle || fileTitle || topic || 'Paket Kuis'),
        questions,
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

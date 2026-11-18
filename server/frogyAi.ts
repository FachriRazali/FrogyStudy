import { GoogleGenAI } from '@google/genai';

export type FrogyModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface FrogyChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface FrogyContextPayload {
  userName?: string;
  streakCount?: number;
  fileTitle?: string;
  fileType?: string;
  materialExcerpt?: string;
  notesExcerpt?: string;
  materialImage?: {
    base64: string;
    mimeType: string;
  } | null;
  isCompleted?: boolean;
  activityHint?: string;
}

const ALLOWED_MODELS = new Set<FrogyModelId>([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY belum dikonfigurasi di server. Tambahkan GEMINI_API_KEY di panel Secrets agar Frogy AI dapat menjawab.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function resolveModel(requested?: string): FrogyModelId {
  if (requested && ALLOWED_MODELS.has(requested as FrogyModelId)) {
    return requested as FrogyModelId;
  }
  return 'gemini-4-hydrogen';
}

function buildSystemInstruction(ctx: FrogyContextPayload): string {
  const studentName = ctx.userName?.trim() || 'teman belajar';
  const streak = typeof ctx.streakCount === 'number' ? ctx.streakCount : 0;
  const title = ctx.fileTitle?.trim() || 'Materi Belajar';
  const fileType = ctx.fileType?.trim() || 'Dokumen';
  const materialExcerpt = (ctx.materialExcerpt || '').trim().slice(0, 12000);
  const notesExcerpt = (ctx.notesExcerpt || '').trim().slice(0, 2500);
  const hasImage = Boolean(ctx.materialImage?.base64 && ctx.materialImage?.mimeType);

  return [
    'Kamu adalah Frogy, maskot katak kecil yang ceria, hangat, suportif, dan cerdas di aplikasi belajar FrogyStudy.',
    'Peranmu adalah menjadi teman belajar interaktif yang sedang mengintip di pojok kiri layar saat pengguna membaca atau mencatat materi mereka.',
    '',
    'Gaya Komunikasi:',
    '- Gunakan Bahasa Indonesia yang natural, ramah, ringkas, dan menyemangati (sesekali sisipkan ekspresi khas ringan seperti "Ribbit!" atau "Kwak!", jangan berlebihan).',
    '- Berikan tips belajar praktis (active recall, Feynman, chunking, buat coretan/mindmap, cek pemahaman) serta "frogy-encouragements" yang tulus sesuai progres pengguna.',
    '- Jawaban terstruktur rapi dengan paragraf pendek atau poin-poin singkat agar nyaman dibaca di panel chat samping.',
    '- Kamu BISA membaca isi file materi yang dilampirkan di bawah (atau gambar halaman materi jika ada). Gunakan informasi spesifik dari file materi tersebut untuk merangkum, menjelaskan konsep, memberi contoh, atau membuat soal latihan.',
    '- Jika bagian tertentu tidak terlihat di kutipan materi, sampaikan dengan jujur bagian mana yang sudah terbaca dan bagian mana yang belum terlihat.',
    '',
    'Konteks Sesi Belajar Saat Ini:',
    `- Nama pelajar: ${studentName}`,
    `- Streak belajar: ${streak} hari`,
    `- Judul materi: "${title}" (Format: ${fileType})`,
    `- Status materi: ${ctx.isCompleted ? 'Sudah ditandai tuntas' : 'Sedang aktif dipelajari'}`,
    ctx.activityHint ? `- Aktivitas saat ini: ${ctx.activityHint}` : '',
    materialExcerpt
      ? `\nIsi / Kutipan File Materi "${title}":\n"""\n${materialExcerpt}\n"""`
      : hasImage
        ? '\n(File materi dilampirkan sebagai gambar visual — baca teks/diagram di gambar tersebut.)'
        : '\n(Kutipan teks materi tidak tersedia — mungkin file belum selesai dimuat atau berupa dokumen kosong.)',
    notesExcerpt
      ? `\nCatatan pribadi pelajar saat ini:\n"""\n${notesExcerpt}\n"""`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function extractErrorMessage(err: any): { statusCode: number; message: string; isTransientCapacity: boolean } {
  const statusCode =
    typeof err?.statusCode === 'number'
      ? err.statusCode
      : typeof err?.status === 'number'
        ? err.status
        : 500;

  let rawMsg = typeof err?.message === 'string' ? err.message : 'Gagal menghubungi layanan Gemini AI.';

  if (rawMsg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMsg);
      if (parsed?.error?.message) {
        rawMsg = parsed.error.message;
      }
    } catch {
      // Keep original string if not valid JSON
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
      message: 'Server Gemini sedang sangat padat. Silakan coba lagi beberapa detik lagi atau gunakan mode Cepat.',
      isTransientCapacity: true,
    };
  }

  if (lower.includes('api key') || lower.includes('permission') || statusCode === 401 || statusCode === 403) {
    return {
      statusCode: 500,
      message: 'GEMINI_API_KEY tidak valid atau belum memiliki akses. Periksa pengaturan Secrets / Environment Variables.',
      isTransientCapacity: false,
    };
  }

  return { statusCode, message: rawMsg, isTransientCapacity: false };
}

export async function runFrogyChat(params: {
  message: string;
  history?: FrogyChatTurn[];
  model?: string;
  context?: FrogyContextPayload;
}): Promise<{ reply: string; model: FrogyModelId }> {
  const trimmedMessage = params.message?.trim();
  if (!trimmedMessage) {
    const err = new Error('Pesan tidak boleh kosong.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const ai = getGeminiClient();
  const requestedModel = resolveModel(params.model);
  const ctx = params.context || {};
  const systemInstruction = buildSystemInstruction(ctx);

  const safeHistory = (Array.isArray(params.history) ? params.history : [])
    .filter(
      (turn): turn is FrogyChatTurn =>
        Boolean(turn) &&
        (turn.role === 'user' || turn.role === 'model') &&
        typeof turn.text === 'string' &&
        turn.text.trim().length > 0
    )
    .slice(-16)
    .map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text.trim() }],
    }));

  const userMessageParts =
    ctx.materialImage?.base64 && ctx.materialImage?.mimeType
      ? [
          {
            inlineData: {
              mimeType: ctx.materialImage.mimeType,
              data: ctx.materialImage.base64,
            },
          },
          { text: trimmedMessage },
        ]
      : trimmedMessage;

  const callModel = async (modelId: FrogyModelId) => {
    const chat = ai.chats.create({
      model: modelId,
      history: safeHistory,
      config: {
        systemInstruction,
      },
    });
    const response = await chat.sendMessage({ message: userMessageParts });
    const reply = response.text?.trim();
    if (!reply) {
      const err = new Error('Frogy tidak menerima balasan teks dari Gemini.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 502;
      throw err;
    }
    return { reply, model: modelId };
  };

  try {
    return await callModel(requestedModel);
  } catch (primaryErr: any) {
    const info = extractErrorMessage(primaryErr);
    if (requestedModel !== 'gemini-3.1-flash-lite' && info.isTransientCapacity) {
      try {
        return await callModel('gemini-3.1-flash-lite');
      } catch (fallbackErr: any) {
        const fbInfo = extractErrorMessage(fallbackErr);
        const err = new Error(fbInfo.message) as Error & { statusCode?: number };
        err.statusCode = fbInfo.statusCode;
        throw err;
      }
    }
    const err = new Error(info.message) as Error & { statusCode?: number };
    err.statusCode = info.statusCode;
    throw err;
  }
}

export async function generateFrogyTip(params: {
  kind?: 'tip' | 'encouragement';
  context?: FrogyContextPayload;
}): Promise<{ tip: string; model: FrogyModelId }> {
  const ai = getGeminiClient();
  const model: FrogyModelId = 'gemini-3.1-flash-lite';
  const ctx = params.context || {};
  const systemInstruction = buildSystemInstruction(ctx);

  const prompt =
    params.kind === 'encouragement'
      ? `Berikan 1 kalimat singkat "frogy-encouragement" (maksimal 24 kata) yang manis dan menyemangati untuk ${
          ctx.userName || 'pelajar'
        } yang sedang mempelajari "${ctx.fileTitle || 'materi ini'}". Jika isi materi tersedia, sebutkan topik spesifiknya secara singkat. Langsung ke ucapannya tanpa pembuka meta.`
      : `Berikan 1 tips belajar singkat yang relevan & langsung bisa dipraktikkan (maksimal 28 kata) berdasarkan isi materi "${
          ctx.fileTitle || 'materi ini'
        }" (${ctx.fileType || 'dokumen'}). Langsung ke ucapannya dari sudut pandang Frogy tanpa pembuka meta.`;

  const contents =
    ctx.materialImage?.base64 && ctx.materialImage?.mimeType
      ? [
          {
            inlineData: {
              mimeType: ctx.materialImage.mimeType,
              data: ctx.materialImage.base64,
            },
          },
          { text: prompt },
        ]
      : prompt;

  try {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
      },
    });

    const tip = response.text?.trim();
    if (!tip) {
      const err = new Error('Gagal membuat tips belajar dari Gemini.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 502;
      throw err;
    }

    return { tip, model };
  } catch (err: any) {
    const info = extractErrorMessage(err);
    const cleanErr = new Error(info.message) as Error & { statusCode?: number };
    cleanErr.statusCode = info.statusCode;
    throw cleanErr;
  }
}

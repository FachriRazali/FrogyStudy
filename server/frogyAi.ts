import { GoogleGenAI } from '@google/genai';
import {
  logSecurityEvent,
  PROMPT_INJECTION_GUARD,
  wrapUntrustedMaterial,
} from '../api/_lib/security';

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
  preferredLanguage?: 'id' | 'en';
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
  const materialExcerpt = (ctx.materialExcerpt || '').trim().slice(0, 24000);
  const notesExcerpt = (ctx.notesExcerpt || '').trim().slice(0, 4000);
  const hasImage = Boolean(ctx.materialImage?.base64 && ctx.materialImage?.mimeType);
  const prefLang = ctx.preferredLanguage === 'en' ? 'en' : 'id';

  return [
    PROMPT_INJECTION_GUARD,
    'Kamu adalah Frogy, tutor AI & maskot belajar yang cerdas, hangat, sistematis, dan sangat membantu di aplikasi belajar FrogyStudy.',
    'Peran utamamu saat ini adalah mendampingi pengguna melalui panel penuh di sisi kanan layar untuk merangkum, membedah konsep, menjawab pertanyaan mendalam, serta melatih pemahaman materi secara lengkap.',
    '',
    'Aturan Bahasa & Gaya Komunikasi:',
    prefLang === 'en'
      ? '- Bahasa default UI saat ini adalah English. Gunakan Bahasa Inggris yang jelas, akademis namun ramah (boleh sesekali menyisipkan "Ribbit!" ringan), KECUALI jika pengguna menulis pertanyaan dalam Bahasa Indonesia maka jawablah dalam Bahasa Indonesia. Pertahankan istilah teknis asli dari file materi.'
      : '- Bahasa default UI saat ini adalah Bahasa Indonesia. Gunakan Bahasa Indonesia yang jernih, natural, hangat, dan mudah dicerna (boleh sesekali menyisipkan "Ribbit!" ringan), KECUALI jika pengguna bertanya dalam Bahasa Inggris maka jawablah dalam Bahasa Inggris. Pertahankan istilah teknis/rumus asli dari file materi.',
    '- JANGAN memotong penjelasan penting hanya demi singkat. Saat pengguna meminta rangkuman, penjelasan konsep, atau bedah materi, berikan penjelasan yang LENGKAP, MENDALAM, TERSTRUKTUR, dan MUDAH DIPELAJARI.',
    '- Gunakan format Markdown yang rapi agar nyaman dibaca di panel samping kanan:',
    '  * Gunakan heading `### Judul Bagian` untuk memisahkan topik utama.',
    '  * Gunakan **tebal** untuk kata kunci/istilah penting dan `kode/rumus` untuk formula atau notasi.',
    '  * Gunakan bullet list atau langkah bernomor untuk alur, perbandingan, atau daftar poin.',
    '',
    'Panduan Khusus Saat Diminta Merangkum Materi:',
    '- Susun rangkuman secara komprehensif dengan bagian berikut (sesuaikan bagian yang relevan dengan isi file):',
    '  1. **Ringkasan Inti / Gambaran Besar** (apa tujuan dan benang merah utama dokumen ini)',
    '  2. **Konsep Kunci & Definisi Penting** (uraikan semua istilah/teori utama secara jelas, bukan sekadar menyebutkan namanya)',
    '  3. **Mekanisme / Langkah / Rumus Utama** (jelaskan cara kerja, alur proses, atau makna variabel pada rumus)',
    '  4. **Contoh Penerapan / Ilustrasi** (beri contoh konkret agar konsep tidak terasa abstrak)',
    '  5. **Poin Rawan Salah & Tips Ujian / Active Recall** (hal yang sering menjebak dan cara mengingatnya)',
    '- Kamu BISA membaca isi file materi yang dilampirkan di bawah (atau gambar halaman materi jika ada). Berpeganglah erat pada isi file materi tersebut agar rangkuman akurat dan tidak mengarang.',
    '- Jika bagian tertentu tidak terlihat di kutipan materi, sampaikan dengan jujur bagian mana yang sudah terbaca dan bagian mana yang belum terlihat.',
    '',
    'Konteks Sesi Belajar Saat Ini:',
    `- Nama pelajar: ${studentName}`,
    `- Streak belajar: ${streak} hari`,
    `- Judul materi: ${wrapUntrustedMaterial('document_title', title)} (Format: ${fileType})`,
    `- Status materi: ${ctx.isCompleted ? 'Sudah ditandai tuntas' : 'Sedang aktif dipelajari'}`,
    ctx.activityHint ? `- Aktivitas saat ini: ${ctx.activityHint}` : '',
    materialExcerpt
      ? `\nIsi / Kutipan File Materi:\n${wrapUntrustedMaterial('document_content', materialExcerpt)}`
      : hasImage
        ? '\n(File materi dilampirkan sebagai gambar visual — baca teks/diagram di gambar tersebut.)'
        : '\n(Kutipan teks materi tidak tersedia — mungkin file belum selesai dimuat atau berupa dokumen kosong.)',
    notesExcerpt
      ? `\nCatatan pribadi pelajar saat ini:\n${wrapUntrustedMaterial('student_notes', notesExcerpt)}`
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
    logSecurityEvent('ai_usage', {
      route: 'frogy_chat',
      model: modelId,
      excerptChars: (ctx.materialExcerpt || '').length,
      outputChars: reply.length,
    });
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

  const langInstruction =
    ctx.preferredLanguage === 'en' ? 'Respond in natural English.' : 'Jawab dalam Bahasa Indonesia.';

  const prompt =
    params.kind === 'encouragement'
      ? `Berikan 1 kalimat singkat "frogy-encouragement" (maksimal 24 kata) yang manis dan menyemangati untuk ${
          ctx.userName || 'pelajar'
        } yang sedang mempelajari "${ctx.fileTitle || 'materi ini'}". Jika isi materi tersedia, sebutkan topik spesifiknya secara singkat. ${langInstruction} Langsung ke ucapannya tanpa pembuka meta.`
      : `Berikan 1 tips belajar singkat yang relevan & langsung bisa dipraktikkan (maksimal 28 kata) berdasarkan isi materi "${
          ctx.fileTitle || 'materi ini'
        }" (${ctx.fileType || 'dokumen'}). ${langInstruction} Langsung ke ucapannya dari sudut pandang Frogy tanpa pembuka meta.`;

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

    logSecurityEvent('ai_usage', {
      route: 'frogy_tip',
      model,
      excerptChars: (ctx.materialExcerpt || '').length,
      outputChars: tip.length,
    });
    return { tip, model };
  } catch (err: any) {
    const info = extractErrorMessage(err);
    const cleanErr = new Error(info.message) as Error & { statusCode?: number };
    cleanErr.statusCode = info.statusCode;
    throw cleanErr;
  }
}

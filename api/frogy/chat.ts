import { GoogleGenAI } from '@google/genai';

type FrogyModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

interface FrogyChatTurn {
  role: 'user' | 'model';
  text: string;
}

interface FrogyContextPayload {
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
      // Keep rawMsg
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
      message: 'Server Gemini sedang padat sementara. Coba kirim ulang atau pilih mode Cepat.',
      isTransientCapacity: true,
    };
  }

  if (lower.includes('api key') || lower.includes('permission') || statusCode === 401 || statusCode === 403) {
    return {
      statusCode: 500,
      message: 'GEMINI_API_KEY tidak valid atau belum memiliki akses. Periksa pengaturan Environment Variables di Vercel/Secrets.',
      isTransientCapacity: false,
    };
  }

  return { statusCode, message: rawMsg, isTransientCapacity: false };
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
          'GEMINI_API_KEY belum dikonfigurasi di Environment Variables server/Vercel. Tambahkan GEMINI_API_KEY agar Frogy AI dapat menjawab.',
      });
      return;
    }

    const body = await readJsonBody(req);
    const { message, history, model, context } = body as {
      message?: string;
      history?: FrogyChatTurn[];
      model?: string;
      context?: FrogyContextPayload;
    };

    const trimmedMessage = message?.trim();
    if (!trimmedMessage) {
      sendJson(res, 400, { error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const requestedModel: FrogyModelId =
      model && ALLOWED_MODELS.has(model as FrogyModelId)
        ? (model as FrogyModelId)
        : 'gemini-4-hydrogen';

    const ctx = context || {};
    const systemInstruction = buildSystemInstruction(ctx);

    const safeHistory = (Array.isArray(history) ? history : [])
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

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const callModel = async (modelId: FrogyModelId) => {
      const chat = ai.chats.create({
        model: modelId,
        history: safeHistory,
        config: { systemInstruction },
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
      const result = await callModel(requestedModel);
      sendJson(res, 200, result);
    } catch (primaryErr: any) {
      const info = extractErrorMessage(primaryErr);
      if (requestedModel !== 'gemini-3.1-flash-lite' && info.isTransientCapacity) {
        const fallbackResult = await callModel('gemini-3.1-flash-lite');
        sendJson(res, 200, fallbackResult);
        return;
      }
      sendJson(res, info.statusCode, { error: info.message });
    }
  } catch (error: any) {
    const info = extractErrorMessage(error);
    sendJson(res, info.statusCode, { error: info.message });
  }
}

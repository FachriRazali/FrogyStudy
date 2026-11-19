import { GoogleGenAI } from '@google/genai';

type FrogyModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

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

  return [
    'Kamu adalah Frogy, maskot katak kecil yang ceria, hangat, suportif, dan cerdas di aplikasi belajar FrogyStudy.',
    'Peranmu adalah menjadi teman belajar interaktif yang sedang mengintip di pojok kiri layar saat pengguna membaca atau mencatat materi mereka.',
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
        : '',
    notesExcerpt
      ? `\nCatatan pribadi pelajar saat ini:\n"""\n${notesExcerpt}\n"""`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function extractErrorMessage(err: any): { statusCode: number; message: string } {
  const statusCode =
    typeof err?.statusCode === 'number'
      ? err.statusCode
      : typeof err?.status === 'number'
        ? err.status
        : 500;

  let rawMsg = typeof err?.message === 'string' ? err.message : 'Gagal memuat tips Frogy dari Gemini.';
  if (rawMsg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMsg);
      if (parsed?.error?.message) rawMsg = parsed.error.message;
    } catch {
      // Keep rawMsg
    }
  }
  const lower = rawMsg.toLowerCase();
  if (lower.includes('api key') || lower.includes('permission') || statusCode === 401 || statusCode === 403) {
    return {
      statusCode: 500,
      message: 'GEMINI_API_KEY tidak valid atau belum dikonfigurasi di server.',
    };
  }
  return { statusCode, message: rawMsg };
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
    const { kind, context } = body as {
      kind?: 'tip' | 'encouragement';
      context?: FrogyContextPayload;
    };

    const ctx = context || {};
    const model: FrogyModelId = 'gemini-3.1-flash-lite';
    const systemInstruction = buildSystemInstruction(ctx);

    const langInstruction =
      ctx.preferredLanguage === 'en' ? 'Respond in natural English.' : 'Jawab dalam Bahasa Indonesia.';

    const prompt =
      kind === 'encouragement'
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

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const response = await ai.models.generateContent({
      model,
      contents,
      config: { systemInstruction },
    });

    const tip = response.text?.trim();
    if (!tip) {
      sendJson(res, 502, { error: 'Gagal membuat tips belajar dari Gemini.' });
      return;
    }

    sendJson(res, 200, { tip, model });
  } catch (error: any) {
    const info = extractErrorMessage(error);
    sendJson(res, info.statusCode, { error: info.message });
  }
}

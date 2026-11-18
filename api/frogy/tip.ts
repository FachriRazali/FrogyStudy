import { FrogyContextPayload, generateFrogyTip } from '../../server/frogyAi';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Metode tidak diizinkan. Gunakan POST.' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { kind, context } = body as {
      kind?: 'tip' | 'encouragement';
      context?: FrogyContextPayload;
    };

    const result = await generateFrogyTip({
      kind,
      context,
    });

    res.status(200).json(result);
  } catch (error: any) {
    const status =
      typeof error?.statusCode === 'number'
        ? error.statusCode
        : typeof error?.status === 'number'
          ? error.status
          : 500;
    res.status(status).json({
      error: error?.message || 'Gagal memuat tips Frogy dari Gemini.',
    });
  }
}

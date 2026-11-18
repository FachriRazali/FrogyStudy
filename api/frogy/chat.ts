import { FrogyChatTurn, FrogyContextPayload, runFrogyChat } from '../../server/frogyAi';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Metode tidak diizinkan. Gunakan POST.' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { message, history, model, context } = body as {
      message?: string;
      history?: FrogyChatTurn[];
      model?: string;
      context?: FrogyContextPayload;
    };

    const result = await runFrogyChat({
      message: message || '',
      history,
      model,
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
      error: error?.message || 'Gagal menghubungi Frogy AI. Coba lagi sebentar lagi.',
    });
  }
}

import {
  discoverMoodleSite,
  fetchStandardMoodleToken,
  MoodleApiError,
  MoodleTokenExpiredError,
} from '../../lib/moodle';
import {
  connectAndSyncStatelessMoodle,
  getStatelessCourseContents,
  resolveStatelessFileUrl,
  syncStatelessMoodleSession,
} from '../../lib/lms-stateless';

function sendJson(res: any, status: number, payload: unknown) {
  if (typeof res?.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  }
  if (typeof res?.status === 'function' && typeof res?.json === 'function') {
    res.status(status).json(payload);
    return;
  }
  res.statusCode = status;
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
      if (raw.length > 2 * 1024 * 1024) {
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

function resolveSubRoute(req: any): string {
  const slugParam = req.query?.slug;
  if (Array.isArray(slugParam) && slugParam.length > 0) {
    return slugParam.map(String).join('/').replace(/^\/+|\/+$/g, '');
  }
  if (typeof slugParam === 'string' && slugParam.trim()) {
    return slugParam.trim().replace(/^\/+|\/+$/g, '');
  }

  const rawUrl = String(req.url || '');
  const pathname = rawUrl.split('?')[0] || '';
  const match = /^\/api\/lms\/(.+)$/i.exec(pathname);
  if (match?.[1]) {
    return match[1].replace(/^\/+|\/+$/g, '');
  }

  return 'status';
}

function getQueryString(req: any, key: string): string {
  const direct = req.query?.[key];
  if (Array.isArray(direct)) return String(direct[0] || '');
  if (typeof direct === 'string') return direct;

  const rawUrl = String(req.url || '');
  const qIdx = rawUrl.indexOf('?');
  if (qIdx >= 0) {
    const sp = new URLSearchParams(rawUrl.slice(qIdx + 1));
    return sp.get(key) || '';
  }
  return '';
}

function getHeaderString(req: any, key: string): string {
  const lower = key.toLowerCase();
  const val = req.headers?.[lower] ?? req.headers?.[key];
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const method = String(req.method || 'GET').toUpperCase();
    const subRoute = resolveSubRoute(req);

    // 1. GET /api/lms/status
    if (method === 'GET' && (subRoute === 'status' || subRoute === '')) {
      return sendJson(res, 200, {
        connected: false,
        stateless: true,
        connection: null,
        courses: [],
        assignments: [],
        announcements: [],
      });
    }

    // 2. POST /api/lms/discover
    if (method === 'POST' && subRoute === 'discover') {
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
      if (!baseUrl.trim()) {
        return sendJson(res, 400, { error: 'URL LMS kampus wajib diisi.' });
      }
      const discovery = await discoverMoodleSite(baseUrl);
      return sendJson(res, 200, discovery);
    }

    // 3. POST /api/lms/connect/standard
    if (method === 'POST' && subRoute === 'connect/standard') {
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
      const universityName = typeof body.universityName === 'string' ? body.universityName : undefined;
      const username = typeof body.username === 'string' ? body.username : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!baseUrl.trim() || !username.trim() || !password) {
        return sendJson(res, 400, {
          error: 'URL kampus, username/NIM, dan kata sandi wajib diisi.',
        });
      }

      const token = await fetchStandardMoodleToken(baseUrl, username, password);
      const state = await connectAndSyncStatelessMoodle({
        baseUrl,
        universityName,
        authType: 'standard',
        token,
      });
      return sendJson(res, 200, state);
    }

    // 4. POST /api/lms/connect/token
    if (method === 'POST' && subRoute === 'connect/token') {
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
      const universityName = typeof body.universityName === 'string' ? body.universityName : undefined;
      const token = typeof body.token === 'string' ? body.token : '';

      if (!baseUrl.trim() || !token.trim()) {
        return sendJson(res, 400, {
          error: 'URL LMS kampus dan Web Service Token wajib diisi.',
        });
      }

      const state = await connectAndSyncStatelessMoodle({
        baseUrl,
        universityName,
        authType: 'sso',
        token,
      });
      return sendJson(res, 200, state);
    }

    // 5. POST /api/lms/sync
    if (method === 'POST' && subRoute === 'sync') {
      const body = await readJsonBody(req);
      const sessionToken =
        (typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '') ||
        getHeaderString(req, 'x-lms-session');

      if (!sessionToken) {
        return sendJson(res, 401, {
          error: 'Sesi LMS tidak ditemukan atau kedaluwarsa. Silakan hubungkan ulang LMS.',
          expired: true,
        });
      }

      const completedAssignIds = Array.isArray(body.completedAssignIds)
        ? body.completedAssignIds.map(Number).filter(Number.isFinite)
        : undefined;
      const hiddenCourseIds = Array.isArray(body.hiddenCourseIds)
        ? body.hiddenCourseIds.map(Number).filter(Number.isFinite)
        : undefined;

      const state = await syncStatelessMoodleSession(sessionToken, {
        completedAssignIds,
        hiddenCourseIds,
      });
      return sendJson(res, 200, state);
    }

    // 6. PATCH /api/lms/assignments/:id
    const assignMatch = /^assignments\/([^/]+)$/.exec(subRoute);
    if (method === 'PATCH' && assignMatch) {
      const body = await readJsonBody(req);
      return sendJson(res, 200, {
        id: assignMatch[1],
        isCompleted: Boolean(body.isCompleted),
        stateless: true,
      });
    }

    // 7. GET /api/lms/courses/:courseId/contents
    const courseMatch = /^courses\/([^/]+)\/contents$/.exec(subRoute);
    if (method === 'GET' && courseMatch) {
      const sessionToken =
        getHeaderString(req, 'x-lms-session') || getQueryString(req, 'session');
      if (!sessionToken) {
        return sendJson(res, 401, {
          error: 'Sesi LMS kedaluwarsa. Silakan hubungkan ulang akun LMS kampus.',
          expired: true,
        });
      }
      const sections = await getStatelessCourseContents(sessionToken, courseMatch[1]);
      return sendJson(res, 200, { sections });
    }

    // 8. GET /api/lms/file
    if (method === 'GET' && subRoute === 'file') {
      const rawUrl = getQueryString(req, 'url');
      const sessionToken =
        getQueryString(req, 'session') || getHeaderString(req, 'x-lms-session');

      if (!rawUrl) {
        return sendJson(res, 400, { error: 'Parameter url berkas wajib diisi.' });
      }
      if (!sessionToken) {
        return sendJson(res, 401, {
          error: 'Sesi LMS kedaluwarsa untuk mengunduh berkas. Silakan hubungkan ulang LMS.',
        });
      }

      const { authenticatedUrl, filenameHint } = resolveStatelessFileUrl(sessionToken, rawUrl);
      const upstream = await fetch(authenticatedUrl, {
        headers: { 'User-Agent': 'FrogyStudy-LMS/1.0' },
      });

      if (!upstream.ok) {
        return sendJson(res, upstream.status, {
          error: `Gagal mengunduh file dari LMS (${upstream.status}).`,
        });
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const contentLength = upstream.headers.get('content-length');
      const isDownload = getQueryString(req, 'download') === '1';

      res.setHeader('Content-Type', contentType);
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${filenameHint.replace(/"/g, '')}"`
      );
      res.setHeader('Cache-Control', 'private, max-age=300');

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (typeof res.send === 'function') {
        res.status(200).send(buf);
      } else {
        res.statusCode = 200;
        res.end(buf);
      }
      return;
    }

    // 9. POST | DELETE /api/lms/disconnect
    if ((method === 'POST' || method === 'DELETE') && subRoute === 'disconnect') {
      return sendJson(res, 200, { disconnected: true, stateless: true });
    }

    return sendJson(res, 404, { error: `Endpoint LMS /api/lms/${subRoute} tidak ditemukan.` });
  } catch (err: any) {
    if (err instanceof MoodleTokenExpiredError) {
      return sendJson(res, 401, {
        error: err.message,
        expired: true,
      });
    }
    const status = err instanceof MoodleApiError ? err.statusCode : 400;
    return sendJson(res, status, {
      error: err?.message || 'Gagal memproses permintaan LMS.',
    });
  }
}

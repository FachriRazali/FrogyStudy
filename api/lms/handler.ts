import crypto from 'crypto';

// --- JSON & REQUEST HELPERS ---
function sendJson(res: any, status: number, payload: unknown) {
  if (typeof res?.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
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
      try {
        return req.body.trim() ? JSON.parse(req.body) : {};
      } catch {
        return {};
      }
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

function getHeaderString(req: any, key: string): string {
  const lower = key.toLowerCase();
  const val = req.headers?.[lower] ?? req.headers?.[key];
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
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

function resolveSubRoute(req: any): string {
  const slugParam = req.query?.slug;
  if (Array.isArray(slugParam) && slugParam.length > 0) {
    const joined = slugParam.map(String).join('/').replace(/^\/+|\/+$/g, '');
    if (joined && joined !== 'handler') return joined;
  }
  if (typeof slugParam === 'string' && slugParam.trim() && slugParam.trim() !== 'handler') {
    return slugParam.trim().replace(/^\/+|\/+$/g, '');
  }

  const candidateUris = [
    String(req.url || ''),
    getHeaderString(req, 'x-vercel-original-uri'),
    getHeaderString(req, 'x-invoke-path'),
    getHeaderString(req, 'x-forwarded-uri'),
  ];

  for (const uri of candidateUris) {
    if (!uri) continue;
    const pathname = uri.split('?')[0] || '';
    const match = /^\/api\/lms\/(.+)$/i.exec(pathname);
    if (match?.[1]) {
      const cleaned = match[1].replace(/^\/+|\/+$/g, '');
      if (cleaned && cleaned !== 'handler') return cleaned;
    }
  }

  return 'status';
}

// --- AES-256-GCM SESSION ENCRYPTION ---
const ALGORITHM = 'aes-256-gcm';
const PREFIX = 'v1';

function getEncryptionKey(): Buffer {
  const raw = process.env.LMS_ENCRYPTION_KEY?.trim();
  if (!raw || raw === 'replace-with-strong-32-byte-secret-key') {
    const fallbackSeed = process.env.JWT_SECRET || 'frogystudy-local-dev-secret-2026';
    return crypto.createHash('sha256').update(`lms-key:${fallbackSeed}`).digest();
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function encryptToken(plaintext: string): string {
  if (!plaintext) {
    throw new Error('Token tidak boleh kosong untuk dienkripsi.');
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptToken(ciphertext: string): string {
  if (!ciphertext || typeof ciphertext !== 'string') {
    throw new Error('Token terenkripsi tidak valid.');
  }
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Format token terenkripsi tidak dikenali.');
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

// --- MOODLE CLIENT & ERROR CLASSES ---
class MoodleApiError extends Error {
  errorcode?: string;
  statusCode: number;

  constructor(message: string, options?: { errorcode?: string; statusCode?: number }) {
    super(message);
    this.name = 'MoodleApiError';
    this.errorcode = options?.errorcode;
    this.statusCode = options?.statusCode ?? 400;
  }
}

class MoodleTokenExpiredError extends MoodleApiError {
  constructor(message = 'Sesi LMS kedaluwarsa atau token tidak lagi valid.') {
    super(message, { errorcode: 'invalidtoken', statusCode: 401 });
    this.name = 'MoodleTokenExpiredError';
  }
}

interface MoodleSiteInfo {
  userid: number;
  username: string;
  fullname: string;
  sitename: string;
}

const REQUEST_TIMEOUT_MS = 15000;

function isPrivateHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function normalizeMoodleBaseUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new MoodleApiError('URL LMS kampus tidak boleh kosong.', { statusCode: 400 });
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new MoodleApiError('Format URL LMS kampus tidak valid.', { statusCode: 400 });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new MoodleApiError('URL harus menggunakan protokol http:// atau https://.', {
      statusCode: 400,
    });
  }
  if (isPrivateHostname(parsed.hostname)) {
    throw new MoodleApiError('Host lokal atau jaringan privat tidak diizinkan.', {
      statusCode: 400,
    });
  }

  let pathname = parsed.pathname.replace(/\/+$/, '');
  const commonSuffixes = [
    '/login/index.php',
    '/login',
    '/my/courses.php',
    '/my',
    '/user/managetoken.php',
    '/index.php',
  ];
  for (const suffix of commonSuffixes) {
    if (pathname.toLowerCase().endsWith(suffix)) {
      pathname = pathname.slice(0, -suffix.length);
      break;
    }
  }
  pathname = pathname.replace(/\/+$/, '');
  return `${parsed.origin}${pathname}`;
}

function stripHtmlToPlainText(html: string, maxLen = 900): string {
  if (!html) return '';
  const text = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trim()}...`;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'FrogyStudy-LMS/1.0',
        ...(init.headers || {}),
      },
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new MoodleApiError(
        'Koneksi ke server LMS kampus melebihi batas waktu (timeout). Pastikan URL benar dan server kampus dapat diakses.',
        { statusCode: 504 }
      );
    }
    throw new MoodleApiError(
      `Tidak dapat menghubungi server LMS kampus: ${err?.message || 'Koneksi ditolak.'}`,
      { statusCode: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}

async function discoverMoodleSite(rawUrl: string) {
  const baseUrl = normalizeMoodleBaseUrl(rawUrl);
  const endpoint = `${baseUrl}/lib/ajax/service.php?info=tool_mobile_get_public_config`;

  let payload: any = null;
  const postRes = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      {
        index: 0,
        methodname: 'tool_mobile_get_public_config',
        args: {},
      },
    ]),
  });

  if (postRes.ok) {
    try {
      payload = await postRes.json();
    } catch {
      payload = null;
    }
  }

  if (!payload) {
    const getRes = await fetchWithTimeout(endpoint, { method: 'GET' });
    if (getRes.ok) {
      try {
        payload = await getRes.json();
      } catch {
        payload = null;
      }
    }
  }

  const first = Array.isArray(payload) ? payload[0] : payload;
  if (!first || first.error || !first.data) {
    const detail = first?.exception?.message || first?.message;
    throw new MoodleApiError(
      detail ||
        'Situs ini tidak merespons sebagai Moodle dengan Mobile Web Services aktif. Pastikan URL merupakan root situs Moodle kampus.',
      { statusCode: 400 }
    );
  }

  const config = first.data as {
    sitename?: string;
    wwwroot?: string;
    typeoflogin?: number;
    enablemobilewebservice?: number | boolean;
    launchurl?: string;
    showloginform?: number | boolean;
    identityproviders?: Array<{ name?: string }>;
    tool_mobile_qrcodetype?: number;
    logourl?: string;
    compactlogourl?: string;
  };

  if (config.enablemobilewebservice === 0 || config.enablemobilewebservice === false) {
    throw new MoodleApiError(
      'Mobile Web Services belum diaktifkan oleh administrator Moodle kampus ini.',
      { statusCode: 400 }
    );
  }

  const typeoflogin = Number(config.typeoflogin ?? 1);
  const authType: 'standard' | 'sso' = typeoflogin === 1 ? 'standard' : 'sso';
  const resolvedBase = config.wwwroot ? config.wwwroot.replace(/\/+$/, '') : baseUrl;
  const rawLaunchUrl = config.launchurl?.trim() || `${resolvedBase}/admin/tool/mobile/launch.php`;
  const launchUrl = `${rawLaunchUrl}?service=moodle_mobile_app&passport=frogystudy&urlscheme=https`;
  const idpName =
    Array.isArray(config.identityproviders) && config.identityproviders[0]?.name
      ? String(config.identityproviders[0].name)
      : null;

  return {
    baseUrl: resolvedBase,
    sitename: config.sitename || new URL(baseUrl).hostname,
    authType,
    typeoflogin,
    manageTokenUrl: authType === 'sso' ? `${resolvedBase}/user/managetoken.php` : null,
    launchUrl: authType === 'sso' ? launchUrl : null,
    showLoginForm: Boolean(config.showloginform),
    identityProviderName: idpName,
    qrSupported: Number(config.tool_mobile_qrcodetype ?? 0) === 2,
    mobileEnabled: true,
    logoUrl: config.compactlogourl || config.logourl || null,
  };
}

async function fetchStandardMoodleToken(
  baseUrl: string,
  username: string,
  password: string
): Promise<string> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const body = new URLSearchParams({
    username: username.trim(),
    password,
    service: 'moodle_mobile_app',
  });

  const res = await fetchWithTimeout(`${normalizedBase}/login/token.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new MoodleApiError('Respons login Moodle tidak valid.', { statusCode: 502 });
  }

  if (!res.ok || data?.error || !data?.token) {
    throw new MoodleApiError(data?.error || 'Username atau kata sandi LMS tidak cocok.', {
      errorcode: data?.errorcode,
      statusCode: 401,
    });
  }

  return String(data.token);
}

function appendMoodleParams(
  searchParams: URLSearchParams,
  params: Record<string, unknown>,
  prefix = ''
) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const paramKey = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, idx) => {
        if (item !== null && typeof item === 'object') {
          appendMoodleParams(searchParams, item as Record<string, unknown>, `${paramKey}[${idx}]`);
        } else {
          searchParams.append(`${paramKey}[${idx}]`, String(item));
        }
      });
    } else if (typeof value === 'object') {
      appendMoodleParams(searchParams, value as Record<string, unknown>, paramKey);
    } else {
      searchParams.append(paramKey, String(value));
    }
  }
}

async function callMoodleRest<T>(
  baseUrl: string,
  token: string,
  wsfunction: string,
  params: Record<string, unknown> = {}
): Promise<T> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const form = new URLSearchParams({
    wstoken: token.trim(),
    wsfunction,
    moodlewsrestformat: 'json',
  });
  appendMoodleParams(form, params);

  const res = await fetchWithTimeout(`${normalizedBase}/webservice/rest/server.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new MoodleApiError(`Respons Moodle REST untuk ${wsfunction} tidak berupa JSON valid.`, {
      statusCode: 502,
    });
  }

  if (data && typeof data === 'object' && !Array.isArray(data) && (data.exception || data.errorcode)) {
    const code = String(data.errorcode || '');
    const msg = String(data.message || data.error || 'Permintaan Moodle Web Service gagal.');
    if (
      code === 'invalidtoken' ||
      code === 'expiredtoken' ||
      code === 'wsaccessuserdeleted' ||
      msg.toLowerCase().includes('invalid token')
    ) {
      throw new MoodleTokenExpiredError('Sesi LMS kedaluwarsa, silakan hubungkan ulang.');
    }
    throw new MoodleApiError(msg, { errorcode: code, statusCode: 400 });
  }

  return data as T;
}

function recoverHexTokenCandidatesFromLowerBase64(b64Lower: string): string[] {
  const normalized = b64Lower.replace(/-/g, '+').replace(/_/g, '/');
  const clean = normalized.replace(/=+$/, '');
  if (!clean || clean.length < 40 || clean.length > 320) return [];
  const explicitPad = normalized.length - clean.length;
  const padLen = explicitPad > 0 ? explicitPad : (4 - (clean.length % 4)) % 4;
  const isHexOrColon = (b: number) =>
    (b >= 0x30 && b <= 0x39) || (b >= 0x61 && b <= 0x66) || b === 0x3a;

  const prefixCharsLimit = Math.min(clean.length, 96);
  const groupOptions: string[][] = [];
  for (let i = 0; i < prefixCharsLimit; i += 4) {
    const chunk = clean.slice(i, i + 4);
    const isLast = i + 4 >= clean.length;
    const charOpts = chunk
      .split('')
      .map((ch) => (/[a-z]/.test(ch) ? [ch.toUpperCase(), ch.toLowerCase()] : [ch]));

    const validInChunk: string[] = [];
    const seen = new Set<string>();
    const walk = (idx: number, acc: string) => {
      if (idx === charOpts.length) {
        const padded = acc + (isLast ? '='.repeat(padLen) : '');
        try {
          const buf = Buffer.from(padded, 'base64');
          if (buf.length > 0 && Array.from(buf).every(isHexOrColon)) {
            const str = buf.toString('utf8');
            if (!seen.has(str)) {
              seen.add(str);
              validInChunk.push(str);
            }
          }
        } catch {
          // ignore
        }
        return;
      }
      for (const opt of charOpts[idx]) {
        walk(idx + 1, acc + opt);
      }
    };
    walk(0, '');
    if (validInChunk.length === 0) {
      if (groupOptions.length >= 22) break;
      return [];
    }
    groupOptions.push(validInChunk);
  }

  let combinations: string[] = [''];
  for (const opts of groupOptions) {
    const next: string[] = [];
    for (const prefix of combinations) {
      for (const part of opts) {
        next.push(prefix + part);
        if (next.length >= 24) break;
      }
      if (next.length >= 24) break;
    }
    combinations = next;
    if (combinations.length === 0) return [];
  }

  const tokens = new Set<string>();
  for (const full of combinations) {
    if (!full.includes(':::')) continue;
    const parts = full.split(':::');
    const tokenPart = (parts[1] || '').trim().replace(/:+$/, '');
    if (/^[0-9a-f]{16,64}$/.test(tokenPart)) {
      tokens.add(tokenPart);
    }
  }
  return Array.from(tokens);
}

function extractMoodleTokenCandidates(rawInput: string): string[] {
  const cleaned = rawInput.trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!cleaned) return [];

  const collapsed = cleaned.replace(/\s+/g, '');
  const tokenParamMatch = /(?:^|[?&#/])(?:ws)?token=([^&#/]+)/i.exec(collapsed);
  let candidate = tokenParamMatch ? tokenParamMatch[1] : collapsed;
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // ignore malformed encoding
  }
  candidate = candidate.replace(/^\/+|\/+$/g, '');

  if (/^[A-Za-z0-9+/=_-]{24,}$/.test(candidate) && !/^[a-f0-9]{32}$/i.test(candidate)) {
    try {
      const padded = candidate.replace(/-/g, '+').replace(/_/g, '/');
      const decoded = Buffer.from(padded, 'base64').toString('utf8');
      if (decoded.includes(':::')) {
        const parts = decoded.split(':::');
        if (parts[1] && /^[A-Za-z0-9_-]{16,128}$/.test(parts[1].trim())) {
          return [parts[1].trim()];
        }
      }
    } catch {
      // ignore
    }
    if (!/[A-Z]/.test(candidate) && (tokenParamMatch || candidate.length >= 48)) {
      const recovered = recoverHexTokenCandidatesFromLowerBase64(candidate);
      if (recovered.length > 0) return recovered;
    }
  }

  return [candidate];
}

async function exchangeQrLoginForToken(
  baseUrl: string,
  qrLoginKey: string,
  userId: number
): Promise<string> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const res = await fetchWithTimeout(
    `${normalizedBase}/lib/ajax/service-nologin.php?info=tool_mobile_get_tokens_for_qr_login`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'MoodleMobile',
      },
      body: JSON.stringify([
        {
          index: 0,
          methodname: 'tool_mobile_get_tokens_for_qr_login',
          args: { qrloginkey: qrLoginKey.trim(), userid: userId },
        },
      ]),
    }
  );

  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    throw new MoodleApiError('Gagal memproses respons QR Login Moodle.', { statusCode: 502 });
  }

  const first = Array.isArray(payload) ? payload[0] : payload;
  if (!first || first.error || !first.data?.token) {
    throw new MoodleApiError(
      first?.exception?.message ||
        'Link QR Login tidak valid atau sudah kedaluwarsa. Muat ulang QR code di halaman profil Moodle.',
      { statusCode: 401 }
    );
  }
  return String(first.data.token);
}

async function validateMoodleToken(
  baseUrl: string,
  rawToken: string
): Promise<{ siteInfo: MoodleSiteInfo; cleanToken: string }> {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    throw new MoodleApiError('Token Moodle tidak boleh kosong.', { statusCode: 400 });
  }

  let candidates: string[];
  const qrMatch = /qrlogin=([^&\s]+).*?userid=(\d+)|userid=(\d+).*?qrlogin=([^&\s]+)/i.exec(trimmed);
  if (qrMatch) {
    const qrKey = decodeURIComponent(qrMatch[1] || qrMatch[4]);
    const uid = Number(qrMatch[2] || qrMatch[3]);
    candidates = [await exchangeQrLoginForToken(baseUrl, qrKey, uid)];
  } else {
    candidates = extractMoodleTokenCandidates(trimmed).slice(0, 8);
  }

  let lastErr: unknown = null;
  for (const cleanToken of candidates) {
    try {
      const info = await callMoodleRest<MoodleSiteInfo>(
        baseUrl,
        cleanToken,
        'core_webservice_get_site_info'
      );
      if (info && typeof info.userid === 'number') {
        return { siteInfo: info, cleanToken };
      }
    } catch (err) {
      lastErr = err;
      if (!(err instanceof MoodleTokenExpiredError)) throw err;
    }
  }

  if (lastErr instanceof MoodleTokenExpiredError) {
    throw new MoodleApiError(
      'Token ditolak oleh Moodle (Invalid token). Pastikan kamu menyalin Key untuk layanan "Moodle mobile web service" — bukan kunci "RSS" atau "Calendar" — dan jika sudah lama tidak dipakai klik "Reset" pada baris Moodle mobile web service di Security Keys, atau tempel URL "https://token=..." dari langkah SSO.',
      { errorcode: 'invalidtoken', statusCode: 401 }
    );
  }

  throw new MoodleApiError('Token LMS gagal memverifikasi informasi pengguna Moodle.', {
    statusCode: 401,
  });
}

async function getMoodleUserCourses(baseUrl: string, token: string, moodleUserId: number) {
  const rawCourses = await callMoodleRest<any[]>(
    baseUrl,
    token,
    'core_enrol_get_users_courses',
    { userid: moodleUserId }
  );
  if (!Array.isArray(rawCourses)) return [];

  const nowSec = Math.floor(Date.now() / 1000);
  const active = rawCourses.filter((c) => {
    if (c.visible === 0) return false;
    if (c.hidden === true) return false;
    if (typeof c.enddate === 'number' && c.enddate > 0 && c.enddate < nowSec - 240 * 86400) {
      return false;
    }
    return true;
  });

  const chosen = active.length > 0 ? active : rawCourses;
  return chosen.map((c) => ({
    moodleCourseId: Number(c.id),
    shortname: String(c.shortname || `COURSE-${c.id}`),
    fullname: String(c.fullname || c.displayname || c.shortname || `Mata Kuliah ${c.id}`),
  }));
}

async function getMoodleAssignments(baseUrl: string, token: string, courseIds: number[]) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results: Array<{
    moodleAssignId: number;
    moodleCourseId: number;
    title: string;
    description: string;
    dueDate: string | null;
    courseUrl: string;
  }> = [];
  const seenAssignIds = new Set<number>();

  if (courseIds.length > 0) {
    try {
      const assignRes = await callMoodleRest<{
        courses?: Array<{
          id: number;
          assignments?: Array<{
            id: number;
            cmid?: number;
            name: string;
            intro?: string;
            duedate?: number;
          }>;
        }>;
      }>(normalizedBase, token, 'mod_assign_get_assignments', { courseids: courseIds });

      for (const course of assignRes?.courses || []) {
        for (const a of course.assignments || []) {
          const assignId = Number(a.id);
          if (!assignId || seenAssignIds.has(assignId)) continue;
          seenAssignIds.add(assignId);
          const cmid = a.cmid || assignId;
          results.push({
            moodleAssignId: assignId,
            moodleCourseId: Number(course.id),
            title: String(a.name || 'Tugas Tanpa Judul'),
            description: stripHtmlToPlainText(a.intro || '', 1200),
            dueDate: a.duedate && a.duedate > 0 ? new Date(a.duedate * 1000).toISOString() : null,
            courseUrl: `${normalizedBase}/mod/assign/view.php?id=${cmid}`,
          });
        }
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }

  if (results.length === 0) {
    try {
      const afterTs = Math.floor(Date.now() / 1000) - 14 * 86400;
      const calRes = await callMoodleRest<{
        events?: Array<{
          id: number;
          instance?: number;
          name?: string;
          description?: string;
          timesort?: number;
          url?: string;
          course?: { id: number };
        }>;
      }>(normalizedBase, token, 'core_calendar_get_action_events_by_timesort', {
        timesortfrom: afterTs,
        limitnum: 40,
      });

      for (const ev of calRes?.events || []) {
        const courseId = Number(ev.course?.id || 0);
        if (!courseId || (courseIds.length > 0 && !courseIds.includes(courseId))) continue;
        const evId = Number(ev.instance || ev.id);
        if (!evId || seenAssignIds.has(evId)) continue;
        seenAssignIds.add(evId);
        results.push({
          moodleAssignId: evId,
          moodleCourseId: courseId,
          title: String(ev.name || 'Aktivitas Tenggat LMS'),
          description: stripHtmlToPlainText(ev.description || '', 1200),
          dueDate: ev.timesort && ev.timesort > 0 ? new Date(ev.timesort * 1000).toISOString() : null,
          courseUrl: ev.url || `${normalizedBase}/course/view.php?id=${courseId}`,
        });
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }

  return results;
}

async function getMoodleAnnouncements(baseUrl: string, token: string, courseIds: number[]) {
  if (courseIds.length === 0) return [];
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);

  let forums: Array<{ id: number; course: number; type: string }> = [];
  try {
    forums = await callMoodleRest<Array<{ id: number; course: number; type: string }>>(
      normalizedBase,
      token,
      'mod_forum_get_forums_by_courses',
      { courseids: courseIds }
    );
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return [];
  }
  if (!Array.isArray(forums)) return [];

  const newsForums = forums.filter((f) => f.type === 'news').slice(0, 15);
  const announcements: Array<{
    moodleDiscussionId: number;
    moodleCourseId: number;
    title: string;
    message: string;
    author: string;
    postedAt: string;
  }> = [];

  await Promise.all(
    newsForums.map(async (forum) => {
      try {
        const res = await callMoodleRest<{
          discussions?: Array<{
            id: number;
            discussion?: number;
            name?: string;
            subject?: string;
            message?: string;
            userfullname?: string;
            timemodified?: number;
            created?: number;
          }>;
        }>(normalizedBase, token, 'mod_forum_get_forum_discussions', {
          forumid: forum.id,
          perpage: 6,
          page: 0,
        });

        for (const d of res?.discussions || []) {
          const discussionId = Number(d.discussion || d.id);
          if (!discussionId) continue;
          const ts = Number(d.timemodified || d.created || Math.floor(Date.now() / 1000));
          announcements.push({
            moodleDiscussionId: discussionId,
            moodleCourseId: Number(forum.course),
            title: String(d.name || d.subject || 'Pengumuman Mata Kuliah'),
            message: String(d.message || ''),
            author: String(d.userfullname || 'Dosen / Pengajar'),
            postedAt: new Date(ts * 1000).toISOString(),
          });
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );

  return announcements;
}

async function getMoodleCourseContents(baseUrl: string, token: string, moodleCourseId: number) {
  const rawSections = await callMoodleRest<any[]>(
    baseUrl,
    token,
    'core_course_get_contents',
    { courseid: moodleCourseId }
  );
  if (!Array.isArray(rawSections)) return [];

  return rawSections
    .filter((s) => s.visible !== 0)
    .map((section) => ({
      id: Number(section.id),
      name: String(section.name || 'Topik Perkuliahan'),
      summary: String(section.summary || ''),
      modules: (Array.isArray(section.modules) ? section.modules : [])
        .filter((m: any) => m.visible !== 0)
        .map((m: any) => ({
          id: Number(m.id),
          name: String(m.name || 'Materi'),
          modname: String(m.modname || 'resource'),
          modplural: m.modplural ? String(m.modplural) : undefined,
          description: m.description ? stripHtmlToPlainText(m.description, 400) : undefined,
          url: m.url ? String(m.url) : undefined,
          files: (Array.isArray(m.contents) ? m.contents : [])
            .filter((f: any) => f.type === 'file' && f.fileurl)
            .map((f: any) => ({
              filename: String(f.filename || 'file'),
              fileurl: String(f.fileurl),
              filesize: Number(f.filesize || 0),
              mimetype: String(f.mimetype || 'application/octet-stream'),
              timemodified: Number(f.timemodified || 0),
            })),
        })),
    }))
    .filter((s) => s.modules.length > 0 || s.summary.trim().length > 0);
}

// --- STATELESS SESSION HELPERS ---
interface EncryptedSessionPayload {
  v: 1;
  baseUrl: string;
  universityName: string;
  authType: 'standard' | 'sso';
  moodleUserId: number;
  moodleFullName: string;
  token: string;
}

function decodeStatelessSession(sessionToken: string): EncryptedSessionPayload {
  if (!sessionToken || typeof sessionToken !== 'string') {
    throw new MoodleTokenExpiredError('Sesi LMS tidak ditemukan. Silakan hubungkan ulang LMS.');
  }
  let raw: string;
  try {
    raw = decryptToken(sessionToken.trim());
  } catch {
    throw new MoodleTokenExpiredError('Sesi LMS kedaluwarsa atau tidak valid. Silakan hubungkan ulang.');
  }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MoodleTokenExpiredError('Format sesi LMS tidak valid. Silakan hubungkan ulang.');
  }
  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.baseUrl !== 'string' ||
    typeof parsed.token !== 'string' ||
    typeof parsed.moodleUserId !== 'number'
  ) {
    throw new MoodleTokenExpiredError('Data sesi LMS tidak lengkap. Silakan hubungkan ulang.');
  }
  return parsed as EncryptedSessionPayload;
}

async function fetchAndBuildStatelessState(
  session: EncryptedSessionPayload,
  sessionToken: string,
  options?: { completedAssignIds?: number[]; hiddenCourseIds?: number[] }
) {
  const coursesRaw = await getMoodleUserCourses(
    session.baseUrl,
    session.token,
    session.moodleUserId
  );
  const courseIds = coursesRaw.map((c) => c.moodleCourseId);

  const [assignmentsRaw, announcementsRaw] = await Promise.all([
    getMoodleAssignments(session.baseUrl, session.token, courseIds),
    getMoodleAnnouncements(session.baseUrl, session.token, courseIds),
  ]);

  const hiddenSet = new Set(
    Array.isArray(options?.hiddenCourseIds) ? options!.hiddenCourseIds.map(Number) : []
  );
  const completedSet = new Set(
    Array.isArray(options?.completedAssignIds) ? options!.completedAssignIds.map(Number) : []
  );

  const courseByMoodleId = new Map<
    number,
    { id: string; shortname: string; fullname: string }
  >();

  const courses = coursesRaw
    .map((c) => {
      const id = `scourse_${c.moodleCourseId}`;
      courseByMoodleId.set(c.moodleCourseId, {
        id,
        shortname: c.shortname,
        fullname: c.fullname,
      });
      return {
        id,
        moodleCourseId: c.moodleCourseId,
        shortname: c.shortname,
        fullname: c.fullname,
        isHidden: hiddenSet.has(c.moodleCourseId),
      };
    })
    .sort((a, b) => a.shortname.localeCompare(b.shortname) || a.fullname.localeCompare(b.fullname));

  const assignments = assignmentsRaw
    .map((a) => {
      const c = courseByMoodleId.get(a.moodleCourseId);
      if (!c) return null;
      return {
        id: `sassign_${a.moodleAssignId}`,
        courseId: c.id,
        courseShortname: c.shortname,
        courseFullname: c.fullname,
        moodleAssignId: a.moodleAssignId,
        title: a.title,
        description: a.description || '',
        dueDate: a.dueDate || null,
        courseUrl: a.courseUrl,
        isCompleted: completedSet.has(a.moodleAssignId),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (!a.dueDate && !b.dueDate) return a.title.localeCompare(b.title);
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);
    });

  const announcements = announcementsRaw
    .map((n) => {
      const c = courseByMoodleId.get(n.moodleCourseId);
      if (!c) return null;
      return {
        id: `sann_${n.moodleDiscussionId}`,
        courseId: c.id,
        courseShortname: c.shortname,
        courseFullname: c.fullname,
        moodleDiscussionId: n.moodleDiscussionId,
        title: n.title,
        message: n.message || '',
        author: n.author || 'Dosen',
        postedAt: n.postedAt,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt));

  return {
    connected: true,
    stateless: true,
    sessionToken,
    connection: {
      id: `lms_stateless_${session.moodleUserId}`,
      universityName: session.universityName,
      baseUrl: session.baseUrl,
      authType: session.authType,
      moodleUserId: session.moodleUserId,
      moodleFullName: session.moodleFullName,
      status: 'active' as const,
      lastSyncedAt: new Date().toISOString(),
    },
    courses,
    assignments,
    announcements,
  };
}

// --- MAIN SERVERLESS HANDLER ---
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
      const universityName =
        typeof body.universityName === 'string' ? body.universityName : undefined;
      const username = typeof body.username === 'string' ? body.username : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!baseUrl.trim() || !username.trim() || !password) {
        return sendJson(res, 400, {
          error: 'URL kampus, username/NIM, dan kata sandi wajib diisi.',
        });
      }

      const token = await fetchStandardMoodleToken(baseUrl, username, password);
      const normalizedUrl = normalizeMoodleBaseUrl(baseUrl);
      const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, token);
      const payload: EncryptedSessionPayload = {
        v: 1,
        baseUrl: normalizedUrl,
        universityName: universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname,
        authType: 'standard',
        moodleUserId: siteInfo.userid,
        moodleFullName: siteInfo.fullname || siteInfo.username || 'Mahasiswa',
        token: cleanToken,
      };
      const sessionToken = encryptToken(JSON.stringify(payload));
      const state = await fetchAndBuildStatelessState(payload, sessionToken);
      return sendJson(res, 200, state);
    }

    // 4. POST /api/lms/connect/token
    if (method === 'POST' && subRoute === 'connect/token') {
      const body = await readJsonBody(req);
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
      const universityName =
        typeof body.universityName === 'string' ? body.universityName : undefined;
      const rawToken = typeof body.token === 'string' ? body.token : '';

      if (!baseUrl.trim() || !rawToken.trim()) {
        return sendJson(res, 400, {
          error: 'URL LMS kampus dan Web Service Token wajib diisi.',
        });
      }

      const normalizedUrl = normalizeMoodleBaseUrl(baseUrl);
      const { siteInfo, cleanToken } = await validateMoodleToken(normalizedUrl, rawToken);
      const payload: EncryptedSessionPayload = {
        v: 1,
        baseUrl: normalizedUrl,
        universityName: universityName?.trim() || siteInfo.sitename || new URL(normalizedUrl).hostname,
        authType: 'sso',
        moodleUserId: siteInfo.userid,
        moodleFullName: siteInfo.fullname || siteInfo.username || 'Mahasiswa',
        token: cleanToken,
      };
      const sessionToken = encryptToken(JSON.stringify(payload));
      const state = await fetchAndBuildStatelessState(payload, sessionToken);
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

      const session = decodeStatelessSession(sessionToken);
      const completedAssignIds = Array.isArray(body.completedAssignIds)
        ? body.completedAssignIds.map(Number).filter(Number.isFinite)
        : undefined;
      const hiddenCourseIds = Array.isArray(body.hiddenCourseIds)
        ? body.hiddenCourseIds.map(Number).filter(Number.isFinite)
        : undefined;

      const state = await fetchAndBuildStatelessState(session, sessionToken, {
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
      const session = decodeStatelessSession(sessionToken);
      const numericStr = String(courseMatch[1] || '').replace(/^scourse_/, '').trim();
      const moodleCourseId = Number(numericStr);
      if (!Number.isFinite(moodleCourseId) || moodleCourseId <= 0) {
        return sendJson(res, 400, { error: 'ID mata kuliah LMS tidak valid.' });
      }
      const sections = await getMoodleCourseContents(session.baseUrl, session.token, moodleCourseId);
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

      const session = decodeStatelessSession(sessionToken);
      let parsedFile: URL;
      let parsedBase: URL;
      try {
        parsedFile = new URL(rawUrl);
        parsedBase = new URL(session.baseUrl);
      } catch {
        return sendJson(res, 400, { error: 'URL berkas LMS tidak valid.' });
      }
      if (parsedFile.origin !== parsedBase.origin) {
        return sendJson(res, 403, { error: 'URL berkas tidak berasal dari domain LMS yang terhubung.' });
      }

      parsedFile.searchParams.set('token', session.token);
      const pathParts = parsedFile.pathname.split('/').filter(Boolean);
      const filenameHint = decodeURIComponent(pathParts[pathParts.length - 1] || 'materi-lms');

      const upstream = await fetch(parsedFile.toString(), {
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

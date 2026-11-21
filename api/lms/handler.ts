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
      if (raw.length > 12 * 1024 * 1024) {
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

// --- AES-256-GCM SESSION ENCRYPTION (v2 HKDF + AAD, v1 backward compatible) ---
const ALGORITHM = 'aes-256-gcm';
const V1_PREFIX = 'v1';
const V2_PREFIX = 'v2';

function getMasterKey(): Buffer {
  const raw = process.env.LMS_ENCRYPTION_KEY?.trim();
  if (raw && raw !== 'replace-with-strong-32-byte-secret-key') {
    return /^[0-9a-fA-F]{64}$/.test(raw)
      ? Buffer.from(raw, 'hex')
      : crypto.createHash('sha256').update(raw, 'utf8').digest();
  }
  const fallbackSeed = process.env.JWT_SECRET || 'frogystudy-local-dev-secret-2026';
  return crypto.createHash('sha256').update(`lms-master:${fallbackSeed}`, 'utf8').digest();
}

function deriveSessionKey(purpose = 'lms-session'): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      getMasterKey(),
      Buffer.from('animalstudy-hkdf-salt-v2', 'utf8'),
      Buffer.from(`animalstudy:${purpose}`, 'utf8'),
      32
    )
  );
}

function getLegacyV1Key(): Buffer {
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

function encryptToken(plaintext: string, purpose = 'lms-session'): string {
  if (!plaintext) {
    throw new Error('Token tidak boleh kosong untuk dienkripsi.');
  }
  const key = deriveSessionKey(purpose);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(`animalstudy:${purpose}:v2`, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${V2_PREFIX}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptToken(ciphertext: string, purpose = 'lms-session'): string {
  if (!ciphertext || typeof ciphertext !== 'string') {
    throw new Error('Token terenkripsi tidak valid.');
  }
  const parts = ciphertext.split(':');
  if (parts.length !== 4) {
    throw new Error('Format token terenkripsi tidak dikenali.');
  }
  const [version, ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');

  if (version === V2_PREFIX) {
    const key = deriveSessionKey(purpose);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(Buffer.from(`animalstudy:${purpose}:v2`, 'utf8'));
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  }

  if (version === V1_PREFIX) {
    const key = getLegacyV1Key();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  }

  throw new Error('Versi token terenkripsi tidak dikenali.');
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

async function getMoodleAssignments(
  baseUrl: string,
  token: string,
  courseIds: number[],
  moodleUserId?: number
) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results: Array<{
    moodleAssignId: number;
    moodleCourseId: number;
    title: string;
    description: string;
    dueDate: string | null;
    courseUrl: string;
    submissionStatus?: string;
    gradingStatus?: string;
    isSubmitted?: boolean;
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

  if (moodleUserId && results.length > 0) {
    const toCheck = results.slice(0, 30);
    const chunkSize = 6;
    for (let i = 0; i < toCheck.length; i += chunkSize) {
      const batch = toCheck.slice(i, i + chunkSize);
      await Promise.all(
        batch.map(async (item) => {
          try {
            const subData = await callMoodleRest<any>(
              normalizedBase,
              token,
              'mod_assign_get_submission_status',
              { assignid: item.moodleAssignId, userid: moodleUserId }
            );
            const attempt = subData?.lastattempt;
            const submission = attempt?.submission;
            const rawStatus = String(submission?.status || 'new').toLowerCase();
            const rawGrading = String(attempt?.gradingstatus || 'notgraded').toLowerCase();
            const hasGrade = Boolean(subData?.feedback?.gradefordisplay);
            const isSubmitted =
              rawStatus === 'submitted' || rawGrading === 'graded' || hasGrade;

            item.submissionStatus =
              rawGrading === 'graded' || hasGrade ? 'graded' : rawStatus;
            item.gradingStatus = rawGrading;
            item.isSubmitted = isSubmitted;
          } catch (err) {
            if (err instanceof MoodleTokenExpiredError) throw err;
          }
        })
      );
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
          instance: m.instance ? Number(m.instance) : undefined,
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

async function getMoodleAssignmentSubmission(
  baseUrl: string,
  token: string,
  assignId: number,
  moodleUserId: number
) {
  const data = await callMoodleRest<any>(
    baseUrl,
    token,
    'mod_assign_get_submission_status',
    { assignid: assignId, userid: moodleUserId }
  );

  const attempt = data?.lastattempt;
  const submission = attempt?.submission;
  const plugins: any[] = Array.isArray(submission?.plugins) ? submission.plugins : [];

  let onlineText = '';
  const submittedFiles: any[] = [];

  for (const p of plugins) {
    if (p.type === 'onlinetext') {
      const editorField = (p.editorfields || []).find((f: any) => f.name === 'onlinetext');
      if (editorField?.text) {
        onlineText = stripHtmlToPlainText(String(editorField.text), 4000);
      }
    }
    if (p.type === 'file') {
      for (const area of p.fileareas || []) {
        for (const f of area.files || []) {
          if (!f.fileurl) continue;
          submittedFiles.push({
            filename: String(f.filename || 'file'),
            fileurl: String(f.fileurl),
            filesize: Number(f.filesize || 0),
            mimetype: String(f.mimetype || 'application/octet-stream'),
            timemodified: Number(f.timemodified || 0),
          });
        }
      }
    }
  }

  let feedbackHtml = '';
  const feedbackPlugins: any[] = Array.isArray(data?.feedback?.plugins) ? data.feedback.plugins : [];
  for (const fp of feedbackPlugins) {
    if (fp.type === 'comments') {
      const editor = (fp.editorfields || [])[0];
      if (editor?.text) feedbackHtml = String(editor.text);
    }
  }

  return {
    assignId,
    status: String(submission?.status || 'new'),
    gradingStatus: String(attempt?.gradingstatus || 'notgraded'),
    canSubmit: Boolean(attempt?.cansubmit ?? true),
    canEdit: Boolean(attempt?.canedit ?? true),
    grade: data?.feedback?.gradefordisplay
      ? stripHtmlToPlainText(String(data.feedback.gradefordisplay), 120)
      : null,
    feedbackHtml,
    onlineText,
    submittedFiles,
    timemodified:
      submission?.timemodified && Number(submission.timemodified) > 0
        ? new Date(Number(submission.timemodified) * 1000).toISOString()
        : null,
  };
}

async function uploadMoodleDraftFile(
  baseUrl: string,
  token: string,
  fileName: string,
  fileBuffer: Buffer,
  mimeType: string
): Promise<number> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const uploadUrl = new URL(`${normalizedBase}/webservice/upload.php`);
  uploadUrl.searchParams.set('token', token.trim());
  uploadUrl.searchParams.set('itemid', '0');

  const formData = new FormData();
  const blob = new Blob([new Uint8Array(fileBuffer)], {
    type: mimeType || 'application/octet-stream',
  });
  formData.append('file_1', blob, fileName);

  const res = await fetchWithTimeout(uploadUrl.toString(), {
    method: 'POST',
    body: formData,
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new MoodleApiError('Gagal mengunggah berkas ke server Moodle.', { statusCode: 502 });
  }

  if (data?.error || data?.exception) {
    throw new MoodleApiError(
      data?.error || data?.message || 'Moodle menolak berkas yang diunggah.',
      { statusCode: 400 }
    );
  }

  const first = Array.isArray(data) ? data[0] : data;
  const itemId = Number(first?.itemid || 0);
  if (!itemId) {
    throw new MoodleApiError('Moodle tidak mengembalikan ID draft berkas.', { statusCode: 502 });
  }
  return itemId;
}

async function submitMoodleAssignment(input: {
  baseUrl: string;
  token: string;
  assignId: number;
  moodleUserId: number;
  onlineText?: string;
  fileName?: string;
  fileBuffer?: Buffer;
  fileMime?: string;
  finalize?: boolean;
}) {
  const plugindata: Record<string, unknown> = {};

  if (typeof input.onlineText === 'string' && input.onlineText.trim().length > 0) {
    const htmlBody = input.onlineText
      .trim()
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`)
      .join('');
    plugindata.onlinetext_editor = { text: htmlBody, format: 1, itemid: 0 };
  }

  if (input.fileBuffer && input.fileName) {
    const draftItemId = await uploadMoodleDraftFile(
      input.baseUrl,
      input.token,
      input.fileName,
      input.fileBuffer,
      input.fileMime || 'application/octet-stream'
    );
    plugindata.files_filemanager = draftItemId;
  }

  if (Object.keys(plugindata).length === 0) {
    throw new MoodleApiError('Isi teks jawaban atau lampirkan file sebelum mengirim tugas.', {
      statusCode: 400,
    });
  }

  await callMoodleRest<any>(input.baseUrl, input.token, 'mod_assign_save_submission', {
    assignmentid: input.assignId,
    plugindata,
  });

  if (input.finalize) {
    try {
      await callMoodleRest<any>(input.baseUrl, input.token, 'mod_assign_submit_for_grading', {
        assignmentid: input.assignId,
        acceptsubmissionstatement: 1,
      });
    } catch {
      // Save succeeded
    }
  }

  const submission = await getMoodleAssignmentSubmission(
    input.baseUrl,
    input.token,
    input.assignId,
    input.moodleUserId
  );

  return { submitted: true, finalized: Boolean(input.finalize), submission };
}

async function getMoodleAttendanceOverview(
  baseUrl: string,
  token: string,
  moodleUserId: number,
  courses: Array<{ moodleCourseId: number; shortname: string; fullname: string }>
) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));
  const sessions: any[] = [];
  const activities: any[] = [];
  const seenSessionIds = new Set<number>();
  const seenActivityIds = new Set<number>();
  let wsSupported = false;

  try {
    const todayCourses = await callMoodleRest<any[]>(
      normalizedBase,
      token,
      'mod_attendance_get_courses_with_today_sessions',
      { userid: moodleUserId }
    );
    if (Array.isArray(todayCourses)) {
      wsSupported = true;
      for (const courseEntry of todayCourses) {
        const cid = Number(courseEntry.id || courseEntry.courseid || 0);
        const courseMeta = courseMap.get(cid);
        const attInstances = Array.isArray(courseEntry.attendance_instances)
          ? courseEntry.attendance_instances
          : [];
        for (const att of attInstances) {
          const attId = Number(att.id || 0);
          const cmid = Number(att.cmid || 0);
          if (attId && !seenActivityIds.has(attId)) {
            seenActivityIds.add(attId);
            activities.push({
              cmid,
              instanceId: attId,
              name: String(att.name || 'Presensi'),
              courseId: cid,
              courseShortname: courseMeta?.shortname || String(courseEntry.shortname || `COURSE-${cid}`),
              courseFullname: courseMeta?.fullname || String(courseEntry.fullname || ''),
              url: cmid
                ? `${normalizedBase}/mod/attendance/view.php?id=${cmid}`
                : `${normalizedBase}/course/view.php?id=${cid}`,
            });
          }

          for (const s of Array.isArray(att.today_sessions) ? att.today_sessions : []) {
            const sid = Number(s.id || 0);
            if (!sid || seenSessionIds.has(sid)) continue;
            seenSessionIds.add(sid);
            const statuses = Array.isArray(s.statuses)
              ? s.statuses.map((st: any) => ({
                  id: Number(st.id),
                  acronym: String(st.acronym || 'H'),
                  description: String(st.description || 'Hadir'),
                }))
              : [];
            sessions.push({
              sessionId: sid,
              attendanceId: attId,
              courseId: cid,
              courseShortname: courseMeta?.shortname || `COURSE-${cid}`,
              courseFullname: courseMeta?.fullname || '',
              sessionDate: s.sessdate ? new Date(Number(s.sessdate) * 1000).toISOString() : new Date().toISOString(),
              durationMinutes: Math.round(Number(s.duration || 3600) / 60),
              description: stripHtmlToPlainText(String(s.description || ''), 300),
              statusLabel: s.statusid
                ? statuses.find((x: any) => x.id === Number(s.statusid))?.description || 'Tercatat'
                : null,
              statusAcronym: s.statusid
                ? statuses.find((x: any) => x.id === Number(s.statusid))?.acronym || null
                : null,
              canTakeAttendance: !s.statusid,
              hasPassword: Boolean(s.studentpassword || s.studentscanmark),
              statuses,
              url: cmid
                ? `${normalizedBase}/mod/attendance/view.php?id=${cmid}`
                : `${normalizedBase}/course/view.php?id=${cid}`,
            });
          }
        }
      }
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }

  await Promise.all(
    courses.slice(0, 16).map(async (course) => {
      try {
        const sections = await getMoodleCourseContents(normalizedBase, token, course.moodleCourseId);
        for (const sec of sections) {
          for (const mod of sec.modules) {
            if (mod.modname !== 'attendance') continue;
            const instanceId = Number(mod.instance || mod.id);
            if (!seenActivityIds.has(instanceId)) {
              seenActivityIds.add(instanceId);
              activities.push({
                cmid: mod.id,
                instanceId,
                name: mod.name,
                courseId: course.moodleCourseId,
                courseShortname: course.shortname,
                courseFullname: course.fullname,
                url: mod.url || `${normalizedBase}/mod/attendance/view.php?id=${mod.id}`,
              });
            }
            if (mod.instance) {
              try {
                const rawSessions = await callMoodleRest<any[]>(
                  normalizedBase,
                  token,
                  'mod_attendance_get_sessions',
                  { attendanceid: mod.instance }
                );
                if (Array.isArray(rawSessions)) {
                  wsSupported = true;
                  for (const s of rawSessions.slice(0, 15)) {
                    const sid = Number(s.id || 0);
                    if (!sid || seenSessionIds.has(sid)) continue;
                    seenSessionIds.add(sid);
                    const statuses = Array.isArray(s.statuses)
                      ? s.statuses.map((st: any) => ({
                          id: Number(st.id),
                          acronym: String(st.acronym || 'H'),
                          description: String(st.description || 'Hadir'),
                        }))
                      : [];
                    const logMatch = Array.isArray(s.attendance_log)
                      ? s.attendance_log.find((l: any) => Number(l.studentid) === moodleUserId)
                      : null;
                    const matchedStatus = logMatch
                      ? statuses.find((x: any) => x.id === Number(logMatch.statusid))
                      : undefined;
                    sessions.push({
                      sessionId: sid,
                      attendanceId: Number(mod.instance),
                      courseId: course.moodleCourseId,
                      courseShortname: course.shortname,
                      courseFullname: course.fullname,
                      sessionDate: s.sessdate
                        ? new Date(Number(s.sessdate) * 1000).toISOString()
                        : new Date().toISOString(),
                      durationMinutes: Math.round(Number(s.duration || 3600) / 60),
                      description: stripHtmlToPlainText(String(s.description || mod.name), 300),
                      statusLabel: matchedStatus?.description || null,
                      statusAcronym: matchedStatus?.acronym || null,
                      canTakeAttendance:
                        (Boolean(s.studentscanmark) || Boolean(s.autoassignstatus)) && !matchedStatus,
                      hasPassword: Boolean(s.studentpassword),
                      statuses,
                      url: mod.url || `${normalizedBase}/mod/attendance/view.php?id=${mod.id}`,
                    });
                  }
                }
              } catch (innerErr) {
                if (innerErr instanceof MoodleTokenExpiredError) throw innerErr;
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );

  sessions.sort((a, b) => {
    if (a.canTakeAttendance !== b.canTakeAttendance) {
      return a.canTakeAttendance ? -1 : 1;
    }
    return b.sessionDate.localeCompare(a.sessionDate);
  });
  return { wsSupported, sessions, activities };
}

function parseAttendanceCodeInput(rawInput?: string): {
  sessid?: number;
  qrpass?: string;
  rawPassword?: string;
} {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return {};
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('qrpass=') || trimmed.includes('sessid=')) {
      const urlObj = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(`https://dummy.local/att?${trimmed.replace(/^\?/, '')}`);
      const sessStr = urlObj.searchParams.get('sessid');
      const qrStr = urlObj.searchParams.get('qrpass') || urlObj.searchParams.get('password');
      return {
        sessid: sessStr ? Number(sessStr) : undefined,
        qrpass: qrStr ? qrStr.trim() : undefined,
        rawPassword: qrStr ? qrStr.trim() : undefined,
      };
    }
  } catch {
    // ignore
  }
  return { rawPassword: trimmed };
}

async function autoCheckInMoodleAttendance(input: {
  baseUrl: string;
  token: string;
  moodleUserId: number;
  courses: Array<{ moodleCourseId: number; shortname: string; fullname: string }>;
  preferredAcronyms?: string[];
  qrOrPassword?: string;
  passwordMap?: Record<number, string>;
  coursePasswordMap?: Record<number, string>;
  courseIds?: number[];
}) {
  const overview = await getMoodleAttendanceOverview(
    input.baseUrl,
    input.token,
    input.moodleUserId,
    input.courses
  );
  const parsedCode = parseAttendanceCodeInput(input.qrOrPassword);
  const preferred = (
    input.preferredAcronyms?.length
      ? input.preferredAcronyms
      : ['H', 'P', 'HADIR', 'PRESENT']
  ).map((a) => a.toUpperCase());

  const openSessions = overview.sessions.filter((s) => {
    if (!s.canTakeAttendance) return false;
    if (Array.isArray(input.courseIds) && input.courseIds.length > 0 && !input.courseIds.includes(s.courseId)) {
      return false;
    }
    if (parsedCode.sessid && s.sessionId !== parsedCode.sessid) {
      return false;
    }
    return true;
  });

  const results: any[] = [];
  let submittedCount = 0;

  for (const session of openSessions) {
    if (!session.statuses || session.statuses.length === 0) continue;

    const chosenStatus =
      session.statuses.find(
        (st: any) =>
          preferred.includes(st.acronym.toUpperCase()) ||
          preferred.some((p) => st.description.toUpperCase().includes(p))
      ) || session.statuses[0];

    const sessionPass =
      input.passwordMap?.[session.sessionId] ||
      input.coursePasswordMap?.[session.courseId] ||
      input.passwordMap?.[session.courseId] ||
      (parsedCode.sessid === session.sessionId ? parsedCode.qrpass : undefined) ||
      parsedCode.rawPassword;

    if (session.hasPassword && !sessionPass) {
      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: chosenStatus.description,
        statusAcronym: chosenStatus.acronym,
        outcome: 'needs_password',
        url: session.url,
      });
      continue;
    }

    try {
      const params: Record<string, unknown> = {
        sessionid: session.sessionId,
        studentid: input.moodleUserId,
        statusid: chosenStatus.id,
        takenbyid: input.moodleUserId,
      };
      if (sessionPass?.trim()) {
        params.password = sessionPass.trim();
      }
      await callMoodleRest<any>(input.baseUrl, input.token, 'mod_attendance_update_user_status', params);
      submittedCount += 1;
      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: chosenStatus.description,
        statusAcronym: chosenStatus.acronym,
        outcome: 'submitted',
        url: session.url,
      });
    } catch (err: any) {
      if (err instanceof MoodleTokenExpiredError) throw err;
      const errCode = String(err?.errorcode || '').toLowerCase();
      const msg = String(err?.message || '');
      const isAccessDenied =
        errCode === 'accessexception' ||
        /access|permission|capability|not allowed/i.test(msg);
      const isPasswordErr = /password|qr|code|salah|incorrect/i.test(msg);

      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: chosenStatus.description,
        statusAcronym: chosenStatus.acronym,
        outcome: isPasswordErr
          ? 'needs_password'
          : isAccessDenied
            ? 'blocked_by_campus'
            : 'failed',
        message: msg,
        url: session.url,
      });
    }
  }

  return {
    wsSupported: overview.wsSupported,
    totalOpen: openSessions.length,
    submittedCount,
    results,
  };
}

async function getMoodleGradesOverview(
  baseUrl: string,
  token: string,
  moodleUserId: number,
  courses: Array<{ moodleCourseId: number; shortname: string; fullname: string }>
) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results: any[] = [];
  await Promise.all(
    courses.slice(0, 8).map(async (course) => {
      try {
        const res = await callMoodleRest<{ usergrades?: Array<{ gradeitems?: any[] }> }>(
          normalizedBase,
          token,
          'gradereport_user_get_grade_items',
          { courseid: course.moodleCourseId, userid: moodleUserId }
        );
        for (const item of res?.usergrades?.[0]?.gradeitems || []) {
          const itemName = String(item.itemname || (item.itemtype === 'course' ? 'Total Mata Kuliah' : '')).trim();
          if (!itemName) continue;
          results.push({
            id: Number(item.id || results.length + 1),
            courseId: course.moodleCourseId,
            courseShortname: course.shortname,
            courseFullname: course.fullname,
            itemName,
            itemModule: String(item.itemmodule || item.itemtype || 'grade'),
            gradeFormatted: stripHtmlToPlainText(String(item.gradeformatted || '-'), 40) || '-',
            percentageFormatted: stripHtmlToPlainText(String(item.percentageformatted || '-'), 24) || '-',
            gradeMax: typeof item.grademax === 'number' ? item.grademax : null,
            feedback: stripHtmlToPlainText(String(item.feedback || ''), 400),
          });
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );
  return results;
}

async function getMoodleQuizzesOverview(
  baseUrl: string,
  token: string,
  courses: Array<{ moodleCourseId: number; shortname: string; fullname: string }>
) {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseIds = courses.map((c) => c.moodleCourseId);
  if (courseIds.length === 0) return [];
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));
  try {
    const res = await callMoodleRest<{ quizzes?: any[] }>(
      normalizedBase,
      token,
      'mod_quiz_get_quizzes_by_courses',
      { courseids: courseIds }
    );
    return (res?.quizzes || []).map((q: any) => {
      const cid = Number(q.course);
      const c = courseMap.get(cid);
      const cmid = Number(q.coursemodule || q.id);
      return {
        id: Number(q.id),
        cmid,
        courseId: cid,
        courseShortname: c?.shortname || `COURSE-${cid}`,
        courseFullname: c?.fullname || '',
        name: String(q.name || 'Kuis LMS'),
        intro: stripHtmlToPlainText(String(q.intro || ''), 500),
        timeOpen: q.timeopen && Number(q.timeopen) > 0 ? new Date(Number(q.timeopen) * 1000).toISOString() : null,
        timeClose: q.timeclose && Number(q.timeclose) > 0 ? new Date(Number(q.timeclose) * 1000).toISOString() : null,
        timeLimitMinutes: Math.round(Number(q.timelimit || 0) / 60),
        attemptsAllowed: Number(q.attempts || 0),
        url: `${normalizedBase}/mod/quiz/view.php?id=${cmid}`,
      };
    });
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return [];
  }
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
  autoCreds?: {
    username: string;
    password: string;
  };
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

async function runStatelessWithRefresh<T>(
  sessionToken: string,
  fn: (session: EncryptedSessionPayload, currentTokenString: string) => Promise<T>
): Promise<T> {
  const session = decodeStatelessSession(sessionToken);
  try {
    return await fn(session, sessionToken);
  } catch (err) {
    if (
      err instanceof MoodleTokenExpiredError &&
      session.autoCreds?.username &&
      session.autoCreds?.password
    ) {
      const freshToken = await fetchStandardMoodleToken(
        session.baseUrl,
        session.autoCreds.username,
        session.autoCreds.password
      );
      const { cleanToken } = await validateMoodleToken(session.baseUrl, freshToken);
      const nextPayload: EncryptedSessionPayload = {
        ...session,
        token: cleanToken,
      };
      const nextSessionToken = encryptToken(JSON.stringify(nextPayload));
      return await fn(nextPayload, nextSessionToken);
    }
    throw err;
  }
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
    getMoodleAssignments(session.baseUrl, session.token, courseIds, session.moodleUserId),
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
        isCompleted: Boolean(completedSet.has(a.moodleAssignId) || a.isSubmitted),
        submissionStatus: a.submissionStatus || 'new',
        gradingStatus: a.gradingStatus || 'notgraded',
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
      const headerSession = getHeaderString(req, 'x-lms-session');
      if (headerSession) {
        try {
          const state = await runStatelessWithRefresh(headerSession, (s, tok) =>
            fetchAndBuildStatelessState(s, tok)
          );
          return sendJson(res, 200, state);
        } catch {
          // Fall through to unconnected stateless status
        }
      }
      return sendJson(res, 200, {
        connected: false,
        stateless: true,
        connection: null,
        courses: [],
        assignments: [],
        announcements: [],
      });
    }

    // 1b. POST /api/lms/restore
    if (method === 'POST' && subRoute === 'restore') {
      const body = await readJsonBody(req);
      const sessionToken =
        (typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '') ||
        getHeaderString(req, 'x-lms-session');
      if (!sessionToken) {
        return sendJson(res, 401, {
          error: 'Sesi LMS tidak ditemukan. Silakan hubungkan ulang LMS.',
          expired: true,
        });
      }
      const completedAssignIds = Array.isArray(body.completedAssignIds)
        ? body.completedAssignIds.map(Number).filter(Number.isFinite)
        : undefined;
      const hiddenCourseIds = Array.isArray(body.hiddenCourseIds)
        ? body.hiddenCourseIds.map(Number).filter(Number.isFinite)
        : undefined;

      const state = await runStatelessWithRefresh(sessionToken, (s, tok) =>
        fetchAndBuildStatelessState(s, tok, { completedAssignIds, hiddenCourseIds })
      );
      return sendJson(res, 200, state);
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
      const rememberCredentials = body.rememberCredentials !== false;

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
        ...(rememberCredentials ? { autoCreds: { username: username.trim(), password } } : {}),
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

      const completedAssignIds = Array.isArray(body.completedAssignIds)
        ? body.completedAssignIds.map(Number).filter(Number.isFinite)
        : undefined;
      const hiddenCourseIds = Array.isArray(body.hiddenCourseIds)
        ? body.hiddenCourseIds.map(Number).filter(Number.isFinite)
        : undefined;

      const state = await runStatelessWithRefresh(sessionToken, (session, activeTok) =>
        fetchAndBuildStatelessState(session, activeTok, {
          completedAssignIds,
          hiddenCourseIds,
        })
      );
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

    // 6b. PATCH /api/lms/courses/:id/visibility
    const courseVisMatch = /^courses\/([^/]+)\/visibility$/.exec(subRoute);
    if (method === 'PATCH' && courseVisMatch) {
      const body = await readJsonBody(req);
      return sendJson(res, 200, {
        id: courseVisMatch[1],
        isHidden: Boolean(body.isHidden),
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

    // 9. GET /api/lms/assignments/:assignId/submission
    const assignSubMatch = /^assignments\/([^/]+)\/submission$/.exec(subRoute);
    if (method === 'GET' && assignSubMatch) {
      const sessionToken =
        getHeaderString(req, 'x-lms-session') || getQueryString(req, 'session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const assignId = Number(String(assignSubMatch[1]).replace(/^sassign_/, '').trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return sendJson(res, 400, { error: 'ID tugas LMS tidak valid.' });
      }
      const submission = await getMoodleAssignmentSubmission(
        session.baseUrl,
        session.token,
        assignId,
        session.moodleUserId
      );
      return sendJson(res, 200, { submission });
    }

    // 10. POST /api/lms/assignments/:assignId/submit
    const assignSubmitMatch = /^assignments\/([^/]+)\/submit$/.exec(subRoute);
    if (method === 'POST' && assignSubmitMatch) {
      const body = await readJsonBody(req);
      const sessionToken =
        (typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '') ||
        getHeaderString(req, 'x-lms-session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const assignId = Number(String(assignSubmitMatch[1]).replace(/^sassign_/, '').trim());
      if (!Number.isFinite(assignId) || assignId <= 0) {
        return sendJson(res, 400, { error: 'ID tugas LMS tidak valid.' });
      }
      let fileBuffer: Buffer | undefined;
      if (typeof body.fileBase64 === 'string' && body.fileBase64.trim() && body.fileName) {
        const cleanB64 = body.fileBase64.includes(',') ? body.fileBase64.split(',')[1] : body.fileBase64;
        fileBuffer = Buffer.from(cleanB64, 'base64');
      }
      const result = await submitMoodleAssignment({
        baseUrl: session.baseUrl,
        token: session.token,
        assignId,
        moodleUserId: session.moodleUserId,
        onlineText: typeof body.onlineText === 'string' ? body.onlineText : undefined,
        fileName: typeof body.fileName === 'string' ? body.fileName.trim() : undefined,
        fileBuffer,
        fileMime: typeof body.fileMime === 'string' ? body.fileMime : undefined,
        finalize: Boolean(body.finalize),
      });
      return sendJson(res, 200, result);
    }

    // 11. GET /api/lms/attendance
    if (method === 'GET' && subRoute === 'attendance') {
      const sessionToken =
        getHeaderString(req, 'x-lms-session') || getQueryString(req, 'session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const data = await getMoodleAttendanceOverview(
        session.baseUrl,
        session.token,
        session.moodleUserId,
        coursesRaw
      );
      return sendJson(res, 200, data);
    }

    // 12. POST /api/lms/attendance/submit
    if (method === 'POST' && subRoute === 'attendance/submit') {
      const body = await readJsonBody(req);
      const sessionToken =
        (typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '') ||
        getHeaderString(req, 'x-lms-session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const sessionId = Number(body.sessionId || 0);
      const statusId = Number(body.statusId || 0);
      if (!sessionId || !statusId) {
        return sendJson(res, 400, { error: 'Session ID dan status presensi wajib dipilih.' });
      }
      const params: Record<string, unknown> = {
        sessionid: sessionId,
        studentid: session.moodleUserId,
        statusid: statusId,
        takenbyid: session.moodleUserId,
      };
      if (typeof body.password === 'string' && body.password.trim()) {
        params.password = body.password.trim();
      }
      await callMoodleRest<any>(session.baseUrl, session.token, 'mod_attendance_update_user_status', params);
      return sendJson(res, 200, { ok: true, sessionId, statusId });
    }

    // 12b. POST /api/lms/attendance/auto-checkin
    if (method === 'POST' && subRoute === 'attendance/auto-checkin') {
      const body = await readJsonBody(req);
      const sessionToken =
        (typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '') ||
        getHeaderString(req, 'x-lms-session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const result = await runStatelessWithRefresh(sessionToken, async (session) => {
        const coursesRaw = await getMoodleUserCourses(
          session.baseUrl,
          session.token,
          session.moodleUserId
        );
        return await autoCheckInMoodleAttendance({
          baseUrl: session.baseUrl,
          token: session.token,
          moodleUserId: session.moodleUserId,
          courses: coursesRaw,
          preferredAcronyms: Array.isArray(body.preferredAcronyms)
            ? body.preferredAcronyms.map(String)
            : undefined,
          qrOrPassword: typeof body.qrOrPassword === 'string' ? body.qrOrPassword : undefined,
          passwordMap:
            body.passwordMap && typeof body.passwordMap === 'object' ? body.passwordMap : undefined,
          coursePasswordMap:
            body.coursePasswordMap && typeof body.coursePasswordMap === 'object'
              ? body.coursePasswordMap
              : undefined,
          courseIds: Array.isArray(body.courseIds)
            ? body.courseIds.map(Number).filter(Number.isFinite)
            : undefined,
        });
      });
      return sendJson(res, 200, result);
    }

    // 13. GET /api/lms/academic-overview
    if (method === 'GET' && subRoute === 'academic-overview') {
      const sessionToken =
        getHeaderString(req, 'x-lms-session') || getQueryString(req, 'session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const coursesRaw = await getMoodleUserCourses(
        session.baseUrl,
        session.token,
        session.moodleUserId
      );
      const courseIds = coursesRaw.map((c) => c.moodleCourseId);
      const [grades, quizzes, forumsRaw] = await Promise.all([
        getMoodleGradesOverview(session.baseUrl, session.token, session.moodleUserId, coursesRaw),
        getMoodleQuizzesOverview(session.baseUrl, session.token, coursesRaw),
        courseIds.length > 0
          ? callMoodleRest<any[]>(session.baseUrl, session.token, 'mod_forum_get_forums_by_courses', {
              courseids: courseIds,
            }).catch(() => [])
          : Promise.resolve([]),
      ]);
      const forums = Array.isArray(forumsRaw)
        ? forumsRaw.map((f) => ({
            id: Number(f.id),
            courseId: Number(f.course),
            name: String(f.name || 'Forum'),
            type: String(f.type || 'general'),
          }))
        : [];
      return sendJson(res, 200, { grades, quizzes, forums });
    }

    // 14. GET /api/lms/forums/:discussionId/posts
    const forumPostsMatch = /^forums\/([^/]+)\/posts$/.exec(subRoute);
    if (method === 'GET' && forumPostsMatch) {
      const sessionToken =
        getHeaderString(req, 'x-lms-session') || getQueryString(req, 'session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const discussionId = Number(forumPostsMatch[1]);
      const resPosts = await callMoodleRest<{ posts?: any[] }>(
        session.baseUrl,
        session.token,
        'mod_forum_get_discussion_posts',
        { discussionid: discussionId }
      );
      const posts = (resPosts?.posts || []).map((p: any) => ({
        id: Number(p.id),
        parentId: Number(p.parentid || 0),
        subject: String(p.subject || ''),
        message: String(p.message || ''),
        author: String(p.author?.fullname || p.userfullname || 'Pengguna LMS'),
        createdAt: p.timecreated
          ? new Date(Number(p.timecreated) * 1000).toISOString()
          : new Date().toISOString(),
        canReply: Boolean(p.capabilities?.reply ?? true),
      }));
      return sendJson(res, 200, { posts });
    }

    // 15. POST /api/lms/forums/reply
    if (method === 'POST' && subRoute === 'forums/reply') {
      const body = await readJsonBody(req);
      const sessionToken =
        (typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '') ||
        getHeaderString(req, 'x-lms-session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const postId = Number(body.postId || 0);
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!postId || !message) {
        return sendJson(res, 400, { error: 'Isi pesan balasan wajib diisi.' });
      }
      const replyRes = await callMoodleRest<{ postid?: number }>(
        session.baseUrl,
        session.token,
        'mod_forum_add_discussion_post',
        {
          postid: postId,
          subject: (typeof body.subject === 'string' ? body.subject.trim() : '') || 'Re: Diskusi',
          message: `<p>${message.replace(/\n/g, '<br />')}</p>`,
        }
      );
      return sendJson(res, 200, { postId: Number(replyRes?.postid || postId) });
    }

    // 16. POST /api/lms/forums/create
    if (method === 'POST' && subRoute === 'forums/create') {
      const body = await readJsonBody(req);
      const sessionToken =
        (typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '') ||
        getHeaderString(req, 'x-lms-session');
      if (!sessionToken) {
        return sendJson(res, 401, { error: 'Sesi LMS kedaluwarsa.', expired: true });
      }
      const session = decodeStatelessSession(sessionToken);
      const forumId = Number(body.forumId || 0);
      const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!forumId || !subject || !message) {
        return sendJson(res, 400, { error: 'Forum, judul, dan isi diskusi wajib diisi.' });
      }
      const createRes = await callMoodleRest<{ discussionid?: number }>(
        session.baseUrl,
        session.token,
        'mod_forum_add_discussion',
        {
          forumid: forumId,
          subject,
          message: `<p>${message.replace(/\n/g, '<br />')}</p>`,
        }
      );
      return sendJson(res, 200, { discussionId: Number(createRes?.discussionid || 0) });
    }

    // 17. POST | DELETE /api/lms/disconnect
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

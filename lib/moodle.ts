export class MoodleApiError extends Error {
  errorcode?: string;
  statusCode: number;

  constructor(message: string, options?: { errorcode?: string; statusCode?: number }) {
    super(message);
    this.name = 'MoodleApiError';
    this.errorcode = options?.errorcode;
    this.statusCode = options?.statusCode ?? 400;
  }
}

export class MoodleTokenExpiredError extends MoodleApiError {
  constructor(message = 'Sesi LMS kedaluwarsa atau token tidak lagi valid.') {
    super(message, { errorcode: 'invalidtoken', statusCode: 401 });
    this.name = 'MoodleTokenExpiredError';
  }
}

export interface MoodleDiscoveryResult {
  baseUrl: string;
  sitename: string;
  authType: 'standard' | 'sso';
  typeoflogin: number;
  manageTokenUrl: string | null;
  launchUrl: string | null;
  showLoginForm: boolean;
  identityProviderName: string | null;
  qrSupported: boolean;
  mobileEnabled: boolean;
  logoUrl: string | null;
}

export interface MoodleSiteInfo {
  userid: number;
  username: string;
  fullname: string;
  sitename: string;
  userpictureurl?: string;
}

export interface NormalizedCourse {
  moodleCourseId: number;
  shortname: string;
  fullname: string;
}

export interface NormalizedAssignment {
  moodleAssignId: number;
  moodleCourseId: number;
  title: string;
  description: string;
  dueDate: string | null;
  courseUrl: string;
}

export interface NormalizedAnnouncement {
  moodleDiscussionId: number;
  moodleCourseId: number;
  title: string;
  message: string;
  author: string;
  postedAt: string;
}

export interface NormalizedModuleFile {
  filename: string;
  fileurl: string;
  filesize: number;
  mimetype: string;
  timemodified: number;
}

export interface NormalizedCourseModule {
  id: number;
  name: string;
  modname: string;
  modplural?: string;
  description?: string;
  url?: string;
  files: NormalizedModuleFile[];
}

export interface NormalizedCourseSection {
  id: number;
  name: string;
  summary: string;
  modules: NormalizedCourseModule[];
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

/**
 * Validates and normalizes user-entered Moodle URL:
 * - Prepends https:// if missing
 * - Strips trailing slashes & common Moodle login/dashboard suffixes
 * - Rejects non-HTTP(S) schemes and private/loopback SSRF targets
 */
export function normalizeMoodleBaseUrl(rawInput: string): string {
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

export function stripHtmlToPlainText(html: string, maxLen = 900): string {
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

export async function discoverMoodleSite(rawUrl: string): Promise<MoodleDiscoveryResult> {
  const baseUrl = normalizeMoodleBaseUrl(rawUrl);
  const endpoint = `${baseUrl}/lib/ajax/service.php?info=tool_mobile_get_public_config`;

  let payload: any = null;

  // Standard Moodle AJAX service call (POST array)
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

  // Fallback GET for older/proxied Moodle configurations
  if (!payload) {
    const getRes = await fetchWithTimeout(
      `${baseUrl}/lib/ajax/service.php?info=tool_mobile_get_public_config`,
      { method: 'GET' }
    );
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
  const resolvedBase = config.wwwroot
    ? config.wwwroot.replace(/\/+$/, '')
    : baseUrl;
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

export async function fetchStandardMoodleToken(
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
    throw new MoodleApiError(
      data?.error || 'Username atau kata sandi LMS tidak cocok.',
      {
        errorcode: data?.errorcode,
        statusCode: 401,
      }
    );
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

export async function callMoodleRest<T>(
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

  // First 67-68 chars of decoded text cover 32-char md5 + ":::" + 32-char token (~92 base64 chars)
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
      // If we already parsed signature:::token (>= 67 chars) and hit a 3rd :::privatetoken part, stop cleanly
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

/**
 * Extracts usable Moodle Web Service token candidates from:
 * - Raw 32-char hex token
 * - https://token=<base64>/ (even when Chrome lowercases the hostname!) or moodlemobile://token=<base64>
 * - Base64-encoded "<signature>:::<token>:::<privatetoken>" strings
 */
export function extractMoodleTokenCandidates(rawInput: string): string[] {
  const cleaned = rawInput.trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!cleaned) return [];

  const collapsed = cleaned.replace(/\s+/g, '');
  const tokenParamMatch = /(?:^|[?&#/])(?:ws)?token=([^&#/]+)/i.exec(collapsed);
  let candidate = tokenParamMatch ? tokenParamMatch[1] : collapsed;
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // keep original candidate if malformed percent-encoding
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
      // Not normal base64; try lowercased recovery below
    }

    if (!/[A-Z]/.test(candidate) && (tokenParamMatch || candidate.length >= 48)) {
      const recovered = recoverHexTokenCandidatesFromLowerBase64(candidate);
      if (recovered.length > 0) {
        return recovered;
      }
    }
  }

  return [candidate];
}

export function extractMoodleToken(rawInput: string): string {
  return extractMoodleTokenCandidates(rawInput)[0] || '';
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
          args: {
            qrloginkey: qrLoginKey.trim(),
            userid: userId,
          },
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

export async function validateMoodleToken(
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
      if (!(err instanceof MoodleTokenExpiredError)) {
        throw err;
      }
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

export async function getMoodleUserCourses(
  baseUrl: string,
  token: string,
  moodleUserId: number
): Promise<NormalizedCourse[]> {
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
    // Filter out very old ended courses (> 240 days past enddate) if enddate is set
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

export async function getMoodleAssignments(
  baseUrl: string,
  token: string,
  courseIds: number[]
): Promise<NormalizedAssignment[]> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results: NormalizedAssignment[] = [];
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
      }>(normalizedBase, token, 'mod_assign_get_assignments', {
        courseids: courseIds,
      });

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
      // Fallback below when mod_assign_get_assignments is disabled by campus admin
    }
  }

  // Fallback / enrichment via core_calendar_get_action_events_by_timesort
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

export async function getMoodleAnnouncements(
  baseUrl: string,
  token: string,
  courseIds: number[]
): Promise<NormalizedAnnouncement[]> {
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
  const announcements: NormalizedAnnouncement[] = [];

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
        // Skip single restricted forum cleanly
      }
    })
  );

  return announcements;
}

export async function getMoodleCourseContents(
  baseUrl: string,
  token: string,
  moodleCourseId: number
): Promise<NormalizedCourseSection[]> {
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

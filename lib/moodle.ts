import dns from 'dns/promises';
import net from 'net';
import {
  calculateAttendanceSummary,
  classifyMoodleStatusAcronym,
} from '../src/lib/attendanceMath';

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
  submissionStatus?: string;
  gradingStatus?: string;
  isSubmitted?: boolean;
}

export interface NormalizedAnnouncement {
  moodleDiscussionId: number;
  moodleCourseId: number;
  forumId?: number;
  title: string;
  message: string;
  author: string;
  postedAt: string;
  pinned?: boolean;
  isUnread?: boolean;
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
  instance?: number;
  name: string;
  modname: string;
  modplural?: string;
  description?: string;
  url?: string;
  externalUrl?: string;
  pageContentHtml?: string;
  completed?: boolean;
  files: NormalizedModuleFile[];
}

export interface NormalizedCourseSection {
  id: number;
  name: string;
  summary: string;
  modules: NormalizedCourseModule[];
}

export interface NormalizedRubricCriterion {
  id: number;
  description: string;
  maxScore: number | null;
  score: number | null;
  remark: string;
  levels?: Array<{ score: number; definition: string }>;
}

export interface NormalizedAssignmentSubmission {
  assignId: number;
  status: string;
  gradingStatus: string;
  canSubmit: boolean;
  canEdit: boolean;
  locked: boolean;
  allowOnlineText: boolean;
  allowFileUpload: boolean;
  grade: string | null;
  feedbackHtml: string;
  onlineText: string;
  submittedFiles: NormalizedModuleFile[];
  rubricCriteria?: NormalizedRubricCriterion[];
  timemodified: string | null;
}

export interface NormalizedAttendanceStatusOption {
  id: number;
  acronym: string;
  description: string;
}

export interface NormalizedCourseGroup {
  courseId: number;
  groupId: number;
  name: string;
}

export type AttendanceSessionType = 'lecture' | 'tutorial';

export interface NormalizedAttendanceSession {
  sessionId: number;
  attendanceId: number;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  sessionDate: string;
  durationMinutes: number;
  description: string;
  activityName?: string;
  sectionName?: string;
  sessionType?: AttendanceSessionType;
  groupId?: number | null;
  groupName?: string | null;
  isMyGroup?: boolean;
  statusId?: number | null;
  statusLabel: string | null;
  statusAcronym: string | null;
  canTakeAttendance: boolean;
  canEdit?: boolean;
  hasPassword: boolean;
  statuses: NormalizedAttendanceStatusOption[];
  url: string;
}

export interface NormalizedAttendanceActivity {
  cmid: number;
  instanceId: number;
  name: string;
  sectionName?: string;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  sessionType?: AttendanceSessionType;
  groupName?: string | null;
  url: string;
}

export interface NormalizedGradeItem {
  id: number;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  itemName: string;
  itemModule: string;
  gradeFormatted: string;
  percentageFormatted: string;
  gradeMax: number | null;
  gradeRaw?: number | null;
  gradeMin?: number | null;
  weightFormatted?: string;
  rangeFormatted?: string;
  categoryName?: string;
  feedback: string;
}

export interface NormalizedQuiz {
  id: number;
  cmid: number;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  name: string;
  intro: string;
  timeOpen: string | null;
  timeClose: string | null;
  timeLimitMinutes: number;
  attemptsAllowed: number;
  bestGrade?: number | null;
  gradeMax?: number | null;
  attemptsCount?: number;
  lastAttemptState?: string | null;
  url: string;
}

export interface NormalizedForumPost {
  id: number;
  parentId: number;
  subject: string;
  message: string;
  author: string;
  createdAt: string;
  canReply: boolean;
}

export interface NormalizedCalendarEvent {
  id: number;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  title: string;
  description: string;
  eventType: string;
  moduleName: string;
  startAt: string;
  endAt: string | null;
  url: string;
}

export interface NormalizedCourseGroupMember {
  id: number;
  fullname: string;
  email?: string;
  profileImageUrl?: string;
  role?: string;
}

export interface NormalizedCourseGroupDetail {
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  groupId: number;
  name: string;
  description: string;
  members: NormalizedCourseGroupMember[];
  membersRestricted?: boolean;
}

export interface NormalizedNotification {
  id: number;
  subject: string;
  shortMessage: string;
  fullMessage: string;
  component: string;
  eventType: string;
  createdAt: string;
  isRead: boolean;
  contextUrl: string | null;
  senderName: string | null;
}

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_MOODLE_JSON_BYTES = 5 * 1024 * 1024;

function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    const v4 = ip.slice('::ffff:'.length);
    return isPrivateIpAddress(v4);
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe80:') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) {
      return true; // Unique local fc00::/7
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

function isPrivateHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower === 'metadata.google.internal' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }
  if (net.isIP(lower)) {
    return isPrivateIpAddress(lower);
  }
  return false;
}

export async function assertSafeMoodleUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new MoodleApiError('Format URL LMS tidak valid.', { statusCode: 400 });
  }

  if (parsed.protocol !== 'https:') {
    throw new MoodleApiError('Koneksi LMS wajib menggunakan protokol HTTPS yang terenkripsi.', {
      statusCode: 400,
    });
  }

  if (parsed.username || parsed.password) {
    throw new MoodleApiError('URL LMS tidak boleh mengandung kredensial.', { statusCode: 400 });
  }

  if (parsed.port && parsed.port !== '443') {
    throw new MoodleApiError('Port URL LMS tidak diizinkan (gunakan port standar HTTPS 443).', {
      statusCode: 400,
    });
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isPrivateHostname(host)) {
    throw new MoodleApiError('Host lokal atau jaringan privat tidak diizinkan.', {
      statusCode: 400,
    });
  }

  if (!net.isIP(host)) {
    try {
      const resolved = await dns.lookup(host, { all: true, verbatim: true });
      if (!resolved || resolved.length === 0) {
        throw new MoodleApiError('Domain server LMS tidak ditemukan.', { statusCode: 400 });
      }
      for (const entry of resolved) {
        if (isPrivateIpAddress(entry.address)) {
          throw new MoodleApiError('Alamat IP server LMS mengarah ke jaringan privat.', {
            statusCode: 400,
          });
        }
      }
    } catch (err) {
      if (err instanceof MoodleApiError) throw err;
      throw new MoodleApiError('Gagal memverifikasi alamat DNS server LMS kampus.', {
        statusCode: 400,
      });
    }
  }

  return parsed;
}

/**
 * Validates and normalizes user-entered Moodle URL:
 * - Enforces HTTPS only (prepends https:// if scheme omitted, rejects http://)
 * - Strips trailing slashes & common Moodle login/dashboard suffixes
 * - Rejects credentials, non-443 ports, and private/loopback hostnames
 */
export function normalizeMoodleBaseUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new MoodleApiError('URL LMS kampus tidak boleh kosong.', { statusCode: 400 });
  }

  if (/^http:\/\//i.test(trimmed)) {
    throw new MoodleApiError(
      'URL LMS kampus wajib menggunakan https:// demi melindungi token dan sesi Anda.',
      { statusCode: 400 }
    );
  }

  const withProtocol = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new MoodleApiError('Format URL LMS kampus tidak valid.', { statusCode: 400 });
  }

  if (parsed.protocol !== 'https:') {
    throw new MoodleApiError('URL harus menggunakan protokol https://.', {
      statusCode: 400,
    });
  }

  if (parsed.username || parsed.password) {
    throw new MoodleApiError('URL LMS tidak boleh menyertakan username atau kata sandi.', {
      statusCode: 400,
    });
  }

  if (parsed.port && parsed.port !== '443') {
    throw new MoodleApiError('Port URL LMS tidak diizinkan.', { statusCode: 400 });
  }

  if (isPrivateHostname(parsed.hostname.replace(/^\[|\]$/g, ''))) {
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
  await assertSafeMoodleUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'FrogyStudy-LMS/1.0',
        ...(init.headers || {}),
      },
    });
    const contentLength = Number(res.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_MOODLE_JSON_BYTES) {
      throw new MoodleApiError('Respons server LMS melebihi batas ukuran yang diizinkan.', {
        statusCode: 502,
      });
    }
    return res;
  } catch (err: any) {
    if (err instanceof MoodleApiError) throw err;
    if (err?.name === 'AbortError') {
      throw new MoodleApiError(
        'Koneksi ke server LMS kampus melebihi batas waktu (10 detik). Pastikan URL benar dan server kampus dapat diakses.',
        { statusCode: 504 }
      );
    }
    throw new MoodleApiError(
      'Tidak dapat menghubungi server LMS kampus. Periksa URL HTTPS dan ketersediaan server.',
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
  let resolvedBase = baseUrl;
  if (config.wwwroot) {
    try {
      resolvedBase = normalizeMoodleBaseUrl(config.wwwroot);
    } catch {
      resolvedBase = baseUrl;
    }
  }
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
  courseIds: number[],
  moodleUserId?: number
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
          modulename?: string;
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
        if (ev.modulename && ev.modulename !== 'assign') continue;
        const courseId = Number(ev.course?.id || 0);
        if (!courseId || (courseIds.length > 0 && !courseIds.includes(courseId))) continue;
        const evId = Number(ev.instance || 0);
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

  // Enrich with real Moodle submission status so already-submitted tasks are never marked Overdue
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
            // Ignore single-assignment permission/non-assign ID errors gracefully
          }
        })
      );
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

  const newsForums = forums
    .filter((f) => f.type === 'news')
    .concat(forums.filter((f) => f.type !== 'news'))
    .slice(0, 25);
  const announcements: NormalizedAnnouncement[] = [];
  const seenDiscussionIds = new Set<number>();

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
            pinned?: boolean | number;
            timeread?: number;
            unread?: boolean;
          }>;
        }>(normalizedBase, token, 'mod_forum_get_forum_discussions', {
          forumid: forum.id,
          perpage: 8,
          page: 0,
        });

        for (const d of res?.discussions || []) {
          const discussionId = Number(d.discussion || d.id);
          if (!discussionId || seenDiscussionIds.has(discussionId)) continue;
          seenDiscussionIds.add(discussionId);
          const ts = Number(d.timemodified || d.created || Math.floor(Date.now() / 1000));
          const isUnread =
            typeof d.unread === 'boolean'
              ? d.unread
              : typeof d.timeread === 'number'
                ? Number(d.timeread) === 0
                : false;
          announcements.push({
            moodleDiscussionId: discussionId,
            moodleCourseId: Number(forum.course),
            forumId: Number(forum.id),
            title: String(d.name || d.subject || 'Pengumuman Mata Kuliah'),
            message: String(d.message || ''),
            author: String(d.userfullname || 'Dosen / Pengajar'),
            postedAt: new Date(ts * 1000).toISOString(),
            pinned: Boolean(d.pinned),
            isUnread,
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

  const sections: NormalizedCourseSection[] = rawSections
    .filter((s) => s.visible !== 0)
    .map((section) => ({
      id: Number(section.id),
      name: String(section.name || 'Topik Perkuliahan'),
      summary: String(section.summary || ''),
      modules: (Array.isArray(section.modules) ? section.modules : [])
        .filter((m: any) => m.visible !== 0)
        .map((m: any) => {
          const rawContents = Array.isArray(m.contents) ? m.contents : [];
          const urlEntry = rawContents.find((c: any) => c.type === 'url' && c.fileurl);
          const pageContentEntry = rawContents.find(
            (c: any) => (c.type === 'content' || c.filename === 'index.html') && c.content
          );
          const completionState = m.completiondata?.state;
          const completed =
            typeof completionState === 'number'
              ? completionState === 1 || completionState === 2
              : undefined;
          return {
            id: Number(m.id),
            instance: m.instance ? Number(m.instance) : undefined,
            name: String(m.name || 'Materi'),
            modname: String(m.modname || 'resource'),
            modplural: m.modplural ? String(m.modplural) : undefined,
            description: m.description ? stripHtmlToPlainText(m.description, 400) : undefined,
            url: m.url ? String(m.url) : undefined,
            externalUrl: urlEntry?.fileurl
              ? String(urlEntry.fileurl)
              : m.modname === 'url' && m.url
                ? String(m.url)
                : undefined,
            pageContentHtml: pageContentEntry?.content ? String(pageContentEntry.content) : undefined,
            completed,
            files: rawContents
              .filter((f: any) => f.type === 'file' && f.fileurl)
              .map((f: any) => ({
                filename: String(f.filename || 'file'),
                fileurl: String(f.fileurl),
                filesize: Number(f.filesize || 0),
                mimetype: String(f.mimetype || 'application/octet-stream'),
                timemodified: Number(f.timemodified || 0),
              })),
          };
        }),
    }))
    .filter((s) => s.modules.length > 0 || s.summary.trim().length > 0);

  // Enrich mod_page modules lacking inline HTML via mod_page_get_pages_by_courses
  const pagesWithoutHtml = sections
    .flatMap((s) => s.modules)
    .filter((m) => m.modname === 'page' && !m.pageContentHtml);
  if (pagesWithoutHtml.length > 0) {
    try {
      const pageRes = await callMoodleRest<{ pages?: Array<{ coursemodule?: number; id?: number; content?: string }> }>(
        baseUrl,
        token,
        'mod_page_get_pages_by_courses',
        { courseids: [moodleCourseId] }
      );
      const byCmid = new Map<number, string>();
      const byInst = new Map<number, string>();
      for (const p of pageRes?.pages || []) {
        if (!p.content) continue;
        if (p.coursemodule) byCmid.set(Number(p.coursemodule), String(p.content));
        if (p.id) byInst.set(Number(p.id), String(p.content));
      }
      for (const m of pagesWithoutHtml) {
        m.pageContentHtml = byCmid.get(m.id) || (m.instance ? byInst.get(m.instance) : undefined);
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }

  return sections;
}

export async function toggleMoodleActivityCompletion(
  baseUrl: string,
  token: string,
  cmid: number,
  completed: boolean
): Promise<{ ok: boolean; cmid: number; completed: boolean; fallbackWebOnly?: boolean }> {
  try {
    await callMoodleRest<any>(
      baseUrl,
      token,
      'core_completion_update_activity_completion_status_manually',
      {
        cmid,
        completed: completed ? 1 : 0,
      }
    );
    return { ok: true, cmid, completed };
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return { ok: true, cmid, completed, fallbackWebOnly: true };
  }
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function extractMoodleWarningMessage(result: unknown): string | null {
  const warnings = Array.isArray(result)
    ? result
    : result && typeof result === 'object' && Array.isArray((result as any).warnings)
      ? (result as any).warnings
      : [];
  if (warnings.length === 0) return null;
  const first = warnings[0];
  if (!first || typeof first !== 'object') return null;
  const msg = String(first.message || first.warningcode || '').trim();
  return msg || null;
}

function formatMoodleSubmissionError(err: unknown, fallbackMessage: string): MoodleApiError {
  if (err instanceof MoodleTokenExpiredError) {
    return err;
  }
  if (err instanceof MoodleApiError) {
    if (err.errorcode === 'accessexception' || err.errorcode === 'nopermission') {
      return new MoodleApiError(
        'Server Moodle kampus membatasi pengiriman tugas melalui API eksternal. Silakan gunakan tombol "Buka di LMS" untuk mengumpulkan langsung.',
        { errorcode: err.errorcode, statusCode: 403 }
      );
    }
    if (err.errorcode === 'submissionnoteditable' || err.errorcode === 'locked') {
      return new MoodleApiError(
        'Pengumpulan tugas ini sedang dikunci atau sudah terkumpul permanen di Moodle.',
        { errorcode: err.errorcode, statusCode: 400 }
      );
    }
    return err;
  }
  return new MoodleApiError(
    err instanceof Error && err.message ? err.message : fallbackMessage,
    { statusCode: 400 }
  );
}

export async function getMoodleAssignmentSubmission(
  baseUrl: string,
  token: string,
  assignId: number,
  moodleUserId: number
): Promise<NormalizedAssignmentSubmission> {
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
  const submittedFiles: NormalizedModuleFile[] = [];
  let hasOnlineTextPlugin = false;
  let hasFilePlugin = false;

  for (const p of plugins) {
    if (p.type === 'onlinetext') {
      hasOnlineTextPlugin = true;
      const editorField = (p.editorfields || []).find((f: any) => f.name === 'onlinetext');
      if (editorField?.text) {
        onlineText = stripHtmlToPlainText(String(editorField.text), 4000);
      }
    }
    if (p.type === 'file') {
      hasFilePlugin = true;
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
  const rubricCriteria: NormalizedRubricCriterion[] = [];
  const feedbackPlugins: any[] = Array.isArray(data?.feedback?.plugins) ? data.feedback.plugins : [];
  for (const fp of feedbackPlugins) {
    if (fp.type === 'comments') {
      const editor = (fp.editorfields || [])[0];
      if (editor?.text) {
        feedbackHtml = String(editor.text);
      }
    }
    const rawCriteria =
      fp?.rubric?.criteria ||
      fp?.gradingform?.criteria ||
      fp?.criteria ||
      (Array.isArray(fp?.fileareas) ? [] : null);
    if (Array.isArray(rawCriteria)) {
      for (let i = 0; i < rawCriteria.length; i++) {
        const c = rawCriteria[i];
        if (!c || typeof c !== 'object') continue;
        const levels = Array.isArray(c.levels)
          ? c.levels.map((lv: any) => ({
              score: Number(lv.score ?? 0),
              definition: stripHtmlToPlainText(String(lv.definition || ''), 300),
            }))
          : undefined;
        const inferredMax =
          c.maxscore !== undefined
            ? Number(c.maxscore)
            : levels && levels.length > 0
              ? Math.max(...levels.map((l: { score: number }) => l.score))
              : null;
        rubricCriteria.push({
          id: Number(c.id || i + 1),
          description: stripHtmlToPlainText(String(c.description || `Kriteria ${i + 1}`), 400),
          maxScore: Number.isFinite(inferredMax) ? inferredMax : null,
          score: c.score !== undefined && c.score !== null ? Number(c.score) : null,
          remark: stripHtmlToPlainText(String(c.remark || c.feedback || ''), 400),
          levels,
        });
      }
    }
  }

  // Also parse Moodle gradinginfo.rubric if exposed on feedback
  const gradingRubric = data?.feedback?.grade?.rubric || data?.gradinginfo?.rubric;
  if (Array.isArray(gradingRubric?.criteria) && rubricCriteria.length === 0) {
    for (let i = 0; i < gradingRubric.criteria.length; i++) {
      const c = gradingRubric.criteria[i];
      const levels = Array.isArray(c.levels)
        ? c.levels.map((lv: any) => ({
            score: Number(lv.score ?? 0),
            definition: stripHtmlToPlainText(String(lv.definition || ''), 300),
          }))
        : undefined;
      rubricCriteria.push({
        id: Number(c.id || i + 1),
        description: stripHtmlToPlainText(String(c.description || `Kriteria ${i + 1}`), 400),
        maxScore: levels && levels.length > 0 ? Math.max(...levels.map((l: { score: number }) => l.score)) : null,
        score: c.score !== undefined && c.score !== null ? Number(c.score) : null,
        remark: stripHtmlToPlainText(String(c.remark || ''), 400),
        levels,
      });
    }
  }

  const locked = Boolean(attempt?.locked);
  const allowOnlineText = plugins.length > 0 ? hasOnlineTextPlugin : true;
  const allowFileUpload = plugins.length > 0 ? hasFilePlugin : true;

  return {
    assignId,
    status: String(submission?.status || 'new'),
    gradingStatus: String(attempt?.gradingstatus || 'notgraded'),
    canSubmit: Boolean(attempt?.cansubmit ?? true) && !locked,
    canEdit: Boolean(attempt?.canedit ?? true) && !locked,
    locked,
    allowOnlineText,
    allowFileUpload,
    grade: data?.feedback?.gradefordisplay
      ? stripHtmlToPlainText(String(data.feedback.gradefordisplay), 120)
      : null,
    feedbackHtml,
    onlineText,
    submittedFiles,
    rubricCriteria: rubricCriteria.length > 0 ? rubricCriteria : undefined,
    timemodified:
      submission?.timemodified && Number(submission.timemodified) > 0
        ? new Date(Number(submission.timemodified) * 1000).toISOString()
        : null,
  };
}

export async function uploadMoodleDraftFile(
  baseUrl: string,
  token: string,
  fileName: string,
  fileBuffer: Buffer,
  mimeType: string
): Promise<number> {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new MoodleApiError('Berkas kosong (0 byte) tidak dapat diunggah.', { statusCode: 400 });
  }
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const cleanToken = token.trim();
  const uploadUrl = new URL(`${normalizedBase}/webservice/upload.php`);
  uploadUrl.searchParams.set('token', cleanToken);
  uploadUrl.searchParams.set('itemid', '0');

  const formData = new FormData();
  formData.append('token', cleanToken);
  formData.append('itemid', '0');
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
    throw new MoodleApiError(
      `Gagal mengunggah berkas ke server Moodle (${res.status}).`,
      { statusCode: 502 }
    );
  }

  const first = Array.isArray(data) ? data[0] : data;
  const errCode = String(first?.errorcode || data?.errorcode || '');
  const errMsg = first?.error || first?.message || data?.error || data?.message;

  if (errCode === 'invalidtoken' || errCode === 'expiredtoken') {
    throw new MoodleTokenExpiredError('Sesi LMS kedaluwarsa, silakan hubungkan ulang.');
  }

  if (!res.ok || data?.error || data?.exception || first?.error || first?.exception) {
    throw new MoodleApiError(
      String(errMsg || 'Moodle menolak berkas yang diunggah.'),
      { errorcode: errCode || undefined, statusCode: 400 }
    );
  }

  const itemId = Number(first?.itemid || 0);
  if (!itemId) {
    throw new MoodleApiError('Moodle tidak mengembalikan ID draft berkas.', { statusCode: 502 });
  }
  return itemId;
}

export async function submitMoodleAssignment(input: {
  baseUrl: string;
  token: string;
  assignId: number;
  moodleUserId: number;
  onlineText?: string;
  fileName?: string;
  fileBuffer?: Buffer;
  fileMime?: string;
  finalize?: boolean;
}): Promise<{
  submitted: boolean;
  finalized: boolean;
  submission: NormalizedAssignmentSubmission;
}> {
  const plugindata: Record<string, unknown> = {};
  const trimmedText = typeof input.onlineText === 'string' ? input.onlineText.trim() : '';

  if (trimmedText.length > 0) {
    const htmlBody = trimmedText
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtmlText(p).replace(/\n/g, '<br />')}</p>`)
      .join('');
    plugindata.onlinetext_editor = {
      text: htmlBody,
      format: 1,
      itemid: 0,
    };
  }

  if (input.fileBuffer && input.fileName) {
    if (input.fileBuffer.length === 0) {
      throw new MoodleApiError('Berkas kosong (0 byte) tidak dapat diunggah.', { statusCode: 400 });
    }
    const draftItemId = await uploadMoodleDraftFile(
      input.baseUrl,
      input.token,
      input.fileName,
      input.fileBuffer,
      input.fileMime || 'application/octet-stream'
    );
    plugindata.files_filemanager = draftItemId;
  }

  let hasDraftToFinalizeOnly = false;
  if (Object.keys(plugindata).length === 0) {
    if (input.finalize) {
      const current = await getMoodleAssignmentSubmission(
        input.baseUrl,
        input.token,
        input.assignId,
        input.moodleUserId
      );
      if (current.locked || (!current.canEdit && !current.canSubmit)) {
        throw new MoodleApiError(
          'Pengumpulan tugas ini sudah dikunci atau tidak dapat diubah lagi di Moodle.',
          { statusCode: 400 }
        );
      }
      if (current.onlineText.trim().length > 0 || current.submittedFiles.length > 0) {
        hasDraftToFinalizeOnly = true;
      }
    }

    if (!hasDraftToFinalizeOnly) {
      throw new MoodleApiError('Isi teks jawaban atau lampirkan file sebelum mengirim tugas.', {
        statusCode: 400,
      });
    }
  }

  if (!hasDraftToFinalizeOnly) {
    let saveRes: unknown;
    try {
      saveRes = await callMoodleRest<any>(input.baseUrl, input.token, 'mod_assign_save_submission', {
        assignmentid: input.assignId,
        plugindata,
      });
    } catch (err) {
      throw formatMoodleSubmissionError(err, 'Gagal menyimpan jawaban tugas ke Moodle.');
    }

    const saveWarning = extractMoodleWarningMessage(saveRes);
    if (saveWarning) {
      throw new MoodleApiError(`Moodle menolak penyimpanan tugas: ${saveWarning}`, {
        statusCode: 400,
      });
    }
  }

  let finalizeErr: unknown = null;
  let finalizeWarning: string | null = null;
  if (input.finalize) {
    try {
      const gradeRes = await callMoodleRest<any>(
        input.baseUrl,
        input.token,
        'mod_assign_submit_for_grading',
        {
          assignmentid: input.assignId,
          acceptsubmissionstatement: 1,
        }
      );
      finalizeWarning = extractMoodleWarningMessage(gradeRes);
    } catch (err) {
      if (err instanceof MoodleApiError && err.errorcode === 'invalidparameter') {
        try {
          const retryRes = await callMoodleRest<any>(
            input.baseUrl,
            input.token,
            'mod_assign_submit_for_grading',
            { assignmentid: input.assignId }
          );
          finalizeWarning = extractMoodleWarningMessage(retryRes);
        } catch (retryErr) {
          finalizeErr = retryErr;
        }
      } else {
        finalizeErr = err;
      }
    }
  }

  const submission = await getMoodleAssignmentSubmission(
    input.baseUrl,
    input.token,
    input.assignId,
    input.moodleUserId
  );

  const normalizedStatus = submission.status.toLowerCase();
  const isNowSubmitted =
    normalizedStatus === 'submitted' || submission.gradingStatus.toLowerCase() === 'graded';

  if (input.finalize && !isNowSubmitted && (finalizeErr || finalizeWarning)) {
    if (finalizeErr) {
      const formatted = formatMoodleSubmissionError(
        finalizeErr,
        'Draft tersimpan, namun finalisasi pengumpulan di Moodle gagal.'
      );
      throw new MoodleApiError(
        hasDraftToFinalizeOnly
          ? formatted.message
          : `Draft tersimpan, tetapi pengumpulan final gagal: ${formatted.message}`,
        { errorcode: formatted.errorcode, statusCode: formatted.statusCode }
      );
    }
    throw new MoodleApiError(
      hasDraftToFinalizeOnly
        ? `Gagal mengumpulkan tugas: ${finalizeWarning}`
        : `Draft tersimpan, tetapi pengumpulan final ditolak Moodle: ${finalizeWarning}`,
      { statusCode: 400 }
    );
  }

  return {
    submitted: true,
    finalized: Boolean(input.finalize) && (isNowSubmitted || (!finalizeErr && !finalizeWarning)),
    submission,
  };
}

export function extractOccLabel(text?: string | null): string | null {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const patterns = [
    /\b(?:tutorial|tut|lab|lecture|lec|amali|kuliah)?\s*(?:occ(?:urrence)?)\s*[-:#]?\s*([0-9]+[a-z]?|[a-z])\b/i,
    /\b(?:occ)\s*([0-9]+[a-z]?)\b/i,
    /\b(?:tutorial|tut|group|kumpulan)\s*[-:#]?\s*([0-9]+[a-z]?)\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(raw);
    if (m?.[0]) {
      return m[0].replace(/\s+/g, ' ').trim();
    }
  }
  return null;
}

export function normalizeOccToken(text?: string | null): string {
  return String(text || '')
    .toLowerCase()
    .replace(/occurrence/g, 'occ')
    .replace(/\b20\d{2}\s*\/\s*20\d{2}(?:[_-]\d+)?\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function extractOccNumberTokenServer(text?: string | null): string | null {
  const clean = normalizeOccToken(text);
  if (!clean) return null;
  const m = /\b(?:occ|oc|group|grp|kumpulan|tut|tutorial|g)\s*0*([0-9]+[a-z]?)\b/i.exec(clean);
  if (m) return m[1].toLowerCase();
  const solo = /^0*([0-9]+[a-z]?)$/.exec(clean);
  return solo ? solo[1].toLowerCase() : null;
}

export function classifyAttendanceSessionType(input: {
  activityName?: string | null;
  sectionName?: string | null;
  description?: string | null;
  groupName?: string | null;
  groupId?: number | null;
}): AttendanceSessionType {
  const combined =
    `${input.activityName || ''} ${input.sectionName || ''} ${input.description || ''} ${input.groupName || ''}`.trim();
  if (
    /\b(?:tutorial|tut|tuto|lab|labs|laboratory|amali|praktikum|bengkel|workshop)(?:\s*[-:#]?\s*\d+[a-z]?)?\b/i.test(
      combined
    )
  ) {
    return 'tutorial';
  }
  if (
    /\b(?:lecture|lec|lect|kuliah|syarahan|plenary)(?:\s*[-:#]?\s*\d+[a-z]?)?\b/i.test(
      combined
    )
  ) {
    return 'lecture';
  }
  if (
    (input.groupId && input.groupId > 0) ||
    /\b(?:occ(?:urrence)?|group|kumpulan)\s*[-:#]?\s*(?:[0-9]+[a-z]?|[a-z])\b/i.test(combined)
  ) {
    return 'tutorial';
  }
  return 'lecture';
}

export function sessionMatchesTutorialOcc(
  targetOcc: string | undefined | null,
  session: {
    groupId?: number | null;
    groupName?: string | null;
    description?: string | null;
    activityName?: string | null;
    isMyGroup?: boolean;
  }
): boolean {
  const cleanTarget = normalizeOccToken(targetOcc);
  if (!cleanTarget || cleanTarget === 'all' || cleanTarget === 'semua') {
    return session.isMyGroup !== false;
  }

  const compactTarget = cleanTarget.replace(/\s+/g, '');
  const targetNum = extractOccNumberTokenServer(cleanTarget);
  const targetOccCompact = targetNum ? `occ${targetNum}` : null;

  const haystack = [session.groupName, session.description, session.activityName]
    .filter(Boolean)
    .map((v) => normalizeOccToken(v))
    .join(' ');
  const compactHaystack = haystack.replace(/\s+/g, '');
  const haystackNum = extractOccNumberTokenServer(haystack);

  if (
    haystack.includes(cleanTarget) ||
    compactHaystack.includes(compactTarget) ||
    (targetOccCompact && compactHaystack.includes(targetOccCompact)) ||
    (targetNum && haystackNum && targetNum === haystackNum)
  ) {
    return true;
  }

  // If session explicitly belongs to another Occ or another Moodle group, exclude it
  if (session.isMyGroup === false) return false;
  const detectedInSession = extractOccLabel(
    `${session.groupName || ''} ${session.description || ''} ${session.activityName || ''}`
  );
  if (detectedInSession) {
    const normDetected = normalizeOccToken(detectedInSession).replace(/\s+/g, '');
    const detectedNum = extractOccNumberTokenServer(detectedInSession);
    if (targetNum && detectedNum && detectedNum !== targetNum) {
      return false;
    }
    if (!targetNum && normDetected !== compactTarget) {
      return false;
    }
  }

  // Common session (groupId === 0) or unknown group without conflicting Occ tag stays visible
  return true;
}

async function getMoodleCourseUserGroups(
  baseUrl: string,
  token: string,
  moodleUserId: number,
  courseIds: number[]
): Promise<{
  userGroups: NormalizedCourseGroup[];
  groupsByCourse: Map<number, Map<number, string>>;
}> {
  const userGroups: NormalizedCourseGroup[] = [];
  const groupsByCourse = new Map<number, Map<number, string>>();

  await Promise.all(
    courseIds.slice(0, 40).map(async (courseId) => {
      try {
        const res = await callMoodleRest<{
          groups?: Array<{ id: number; name: string; courseid?: number }>;
        }>(baseUrl, token, 'core_group_get_course_user_groups', {
          courseid: courseId,
          userid: moodleUserId,
        });
        const list = Array.isArray(res?.groups) ? res.groups : [];
        if (list.length > 0) {
          const map = new Map<number, string>();
          for (const g of list) {
            const gid = Number(g.id || 0);
            const name = String(g.name || '').trim();
            if (!gid || !name) continue;
            map.set(gid, name);
            userGroups.push({ courseId, groupId: gid, name });
          }
          if (map.size > 0) {
            groupsByCourse.set(courseId, map);
          }
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );

  return { userGroups, groupsByCourse };
}

export interface NormalizedAttendanceCourseSummary {
  moodleCourseId: number;
  shortname: string;
  fullname: string;
  hasAttendanceModule: boolean;
  present: number;
  late: number;
  excused: number;
  absent: number;
  totalLogged: number;
  percentage: number;
  syncSource: 'spectrum' | 'manual';
  apiRestricted: boolean;
  restrictionReason: string | null;
}

export async function getMoodleAttendanceOverview(
  baseUrl: string,
  token: string,
  moodleUserId: number,
  courses: NormalizedCourse[]
): Promise<{
  wsSupported: boolean;
  sessions: NormalizedAttendanceSession[];
  activities: NormalizedAttendanceActivity[];
  userGroups: NormalizedCourseGroup[];
  courseSummaries: NormalizedAttendanceCourseSummary[];
}> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));
  const sessions: NormalizedAttendanceSession[] = [];
  const activities: NormalizedAttendanceActivity[] = [];
  const seenSessionIds = new Set<number>();
  const seenActivityIds = new Set<number>();
  const hasAttendanceModuleMap = new Map<number, boolean>();
  const apiRestrictedMap = new Map<number, string>();
  let wsSupported = false;

  const { userGroups, groupsByCourse } = await getMoodleCourseUserGroups(
    normalizedBase,
    token,
    moodleUserId,
    courses.map((c) => c.moodleCourseId)
  );

  const resolveGroupMeta = (
    courseId: number,
    rawGroupId: unknown,
    rawGroupName: unknown,
    description: string,
    activityName: string
  ) => {
    const gid = Number(rawGroupId || 0) || 0;
    const userCourseGroupMap = groupsByCourse.get(courseId);
    const resolvedFromUserGroups = gid > 0 ? userCourseGroupMap?.get(gid) : undefined;
    const explicitGroupName =
      (typeof rawGroupName === 'string' && rawGroupName.trim()) ||
      resolvedFromUserGroups ||
      extractOccLabel(description) ||
      extractOccLabel(activityName) ||
      null;

    let isMyGroup: boolean | undefined;
    if (gid === 0) {
      isMyGroup = true;
    } else if (userCourseGroupMap && userCourseGroupMap.size > 0) {
      if (userCourseGroupMap.has(gid)) {
        isMyGroup = true;
      } else {
        const hasTutorialLikeGroup = Array.from(userCourseGroupMap.values()).some((gName) =>
          /\b(?:occ(?:urrence)?|tut(?:orial)?|lab|group|kumpulan)\b/i.test(gName)
        );
        if (hasTutorialLikeGroup) {
          isMyGroup = false;
        }
      }
    }

    return {
      groupId: gid > 0 ? gid : null,
      groupName: explicitGroupName,
      isMyGroup,
    };
  };

  // 1. Try mod_attendance_get_courses_with_today_sessions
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
          const attName = String(att.name || 'Presensi');
          const attGroupName = extractOccLabel(attName);
          if (attId && !seenActivityIds.has(attId)) {
            seenActivityIds.add(attId);
            activities.push({
              cmid,
              instanceId: attId,
              name: attName,
              courseId: cid,
              courseShortname: courseMeta?.shortname || String(courseEntry.shortname || `COURSE-${cid}`),
              courseFullname: courseMeta?.fullname || String(courseEntry.fullname || ''),
              sessionType: classifyAttendanceSessionType({
                activityName: attName,
                groupName: attGroupName,
              }),
              groupName: attGroupName,
              url: cmid
                ? `${normalizedBase}/mod/attendance/view.php?id=${cmid}`
                : `${normalizedBase}/course/view.php?id=${cid}`,
            });
          }

          const rawSessions = Array.isArray(att.today_sessions) ? att.today_sessions : [];
          for (const s of rawSessions) {
            const sid = Number(s.id || 0);
            if (!sid || seenSessionIds.has(sid)) continue;
            seenSessionIds.add(sid);
            const statuses: NormalizedAttendanceStatusOption[] = Array.isArray(s.statuses)
              ? s.statuses.map((st: any) => ({
                  id: Number(st.id),
                  acronym: String(st.acronym || 'H'),
                  description: String(st.description || 'Hadir'),
                }))
              : [];
            const currentStatusId = s.statusid ? Number(s.statusid) : null;
            const matched = currentStatusId
              ? statuses.find((x) => x.id === currentStatusId)
              : undefined;
            const studentsCanMark =
              s.studentscanmark === undefined ? true : Boolean(s.studentscanmark);
            const cleanDesc = stripHtmlToPlainText(String(s.description || ''), 300);
            const groupMeta = resolveGroupMeta(
              cid,
              s.groupid,
              s.groupname || s.group?.name,
              cleanDesc,
              attName
            );
            sessions.push({
              sessionId: sid,
              attendanceId: attId,
              courseId: cid,
              courseShortname: courseMeta?.shortname || String(courseEntry.shortname || `COURSE-${cid}`),
              courseFullname: courseMeta?.fullname || String(courseEntry.fullname || ''),
              sessionDate: s.sessdate ? new Date(Number(s.sessdate) * 1000).toISOString() : new Date().toISOString(),
              durationMinutes: Math.round(Number(s.duration || 3600) / 60),
              description: cleanDesc,
              activityName: attName,
              sessionType: classifyAttendanceSessionType({
                activityName: attName,
                description: cleanDesc,
                groupName: groupMeta.groupName,
                groupId: groupMeta.groupId,
              }),
              groupId: groupMeta.groupId,
              groupName: groupMeta.groupName,
              isMyGroup: groupMeta.isMyGroup,
              statusId: currentStatusId,
              statusLabel: currentStatusId ? matched?.description || 'Tercatat' : null,
              statusAcronym: currentStatusId ? matched?.acronym || null : null,
              canTakeAttendance: studentsCanMark && !currentStatusId,
              canEdit: studentsCanMark,
              hasPassword: Boolean(s.studentpassword),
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

  // 2. Scan course contents across up to 24 courses to find any mod_attendance modules
  const nowSec = Math.floor(Date.now() / 1000);
  await Promise.all(
    courses.slice(0, 40).map(async (course) => {
      try {
        const sections = await getMoodleCourseContents(normalizedBase, token, course.moodleCourseId);
        const userCourseGroupMap = groupsByCourse.get(course.moodleCourseId);
        for (const sec of sections) {
          for (const mod of sec.modules) {
            if (mod.modname !== 'attendance') continue;
            hasAttendanceModuleMap.set(course.moodleCourseId, true);
            const instanceId = Number(mod.instance || mod.id);
            const modGroupName = extractOccLabel(mod.name) || extractOccLabel(sec.name);
            const resolvedActivityType = classifyAttendanceSessionType({
              activityName: mod.name,
              sectionName: sec.name,
              description: mod.description,
              groupName: modGroupName,
            });
            if (!seenActivityIds.has(instanceId)) {
              seenActivityIds.add(instanceId);
              activities.push({
                cmid: mod.id,
                instanceId,
                name: mod.name,
                sectionName: sec.name,
                courseId: course.moodleCourseId,
                courseShortname: course.shortname,
                courseFullname: course.fullname,
                sessionType: resolvedActivityType,
                groupName: modGroupName,
                url: mod.url || `${normalizedBase}/mod/attendance/view.php?id=${mod.id}`,
              });
            } else {
              const existingAct = activities.find((a) => a.instanceId === instanceId);
              if (existingAct) {
                existingAct.sectionName = existingAct.sectionName || sec.name;
                existingAct.groupName = existingAct.groupName || modGroupName;
                if (resolvedActivityType === 'tutorial') {
                  existingAct.sessionType = 'tutorial';
                }
              }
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
                  const prioritizedSessions = [...rawSessions].sort((a, b) => {
                    const aGid = Number(a.groupid || 0);
                    const bGid = Number(b.groupid || 0);
                    const aIsMyGroup =
                      aGid === 0 || !userCourseGroupMap || userCourseGroupMap.has(aGid);
                    const bIsMyGroup =
                      bGid === 0 || !userCourseGroupMap || userCourseGroupMap.has(bGid);
                    if (aIsMyGroup !== bIsMyGroup) return aIsMyGroup ? -1 : 1;

                    const aOpen = Boolean(a.studentscanmark) || Boolean(a.autoassignstatus);
                    const bOpen = Boolean(b.studentscanmark) || Boolean(b.autoassignstatus);
                    if (aOpen !== bOpen) return aOpen ? -1 : 1;
                    const aDiff = Math.abs(Number(a.sessdate || 0) - nowSec);
                    const bDiff = Math.abs(Number(b.sessdate || 0) - nowSec);
                    return aDiff - bDiff;
                  });
                  for (const s of prioritizedSessions.slice(0, 400)) {
                    const sid = Number(s.id || 0);
                    if (!sid || seenSessionIds.has(sid)) continue;
                    seenSessionIds.add(sid);
                    const statuses: NormalizedAttendanceStatusOption[] = Array.isArray(s.statuses)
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
                      ? statuses.find((x) => x.id === Number(logMatch.statusid))
                      : undefined;
                    const canSelfMark = Boolean(s.studentscanmark) || Boolean(s.autoassignstatus);
                    const cleanDesc = stripHtmlToPlainText(String(s.description || mod.name), 300);
                    const groupMeta = resolveGroupMeta(
                      course.moodleCourseId,
                      s.groupid,
                      s.groupname || s.group?.name,
                      cleanDesc,
                      mod.name
                    );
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
                      description: cleanDesc,
                      activityName: mod.name,
                      sectionName: sec.name,
                      sessionType: classifyAttendanceSessionType({
                        activityName: mod.name,
                        sectionName: sec.name,
                        description: cleanDesc,
                        groupName: groupMeta.groupName,
                        groupId: groupMeta.groupId,
                      }),
                      groupId: groupMeta.groupId,
                      groupName: groupMeta.groupName,
                      isMyGroup: groupMeta.isMyGroup,
                      statusId: matchedStatus?.id ?? (logMatch?.statusid ? Number(logMatch.statusid) : null),
                      statusLabel: matchedStatus?.description || null,
                      statusAcronym: matchedStatus?.acronym || null,
                      canTakeAttendance: canSelfMark && !matchedStatus,
                      canEdit: canSelfMark,
                      hasPassword: Boolean(s.studentpassword),
                      statuses,
                      url: mod.url || `${normalizedBase}/mod/attendance/view.php?id=${mod.id}`,
                    });
                  }
                }
              } catch (innerErr: any) {
                if (innerErr instanceof MoodleTokenExpiredError) throw innerErr;
                apiRestrictedMap.set(
                  course.moodleCourseId,
                  innerErr instanceof Error && innerErr.message
                    ? innerErr.message
                    : 'SPeCTRUM mod_attendance API dibatasi pada kursus ini.'
                );
              }
            }
          }
        }
      } catch (err: any) {
        if (err instanceof MoodleTokenExpiredError) throw err;
        if (!apiRestrictedMap.has(course.moodleCourseId)) {
          apiRestrictedMap.set(
            course.moodleCourseId,
            err instanceof Error && err.message
              ? err.message
              : 'Tidak dapat membaca konten kursus dari SPeCTRUM.'
          );
        }
      }
    })
  );

  // Put user's group & open self-check-in sessions first, then newest date
  sessions.sort((a, b) => {
    const aMine = a.isMyGroup !== false;
    const bMine = b.isMyGroup !== false;
    if (aMine !== bMine) return aMine ? -1 : 1;
    if (a.canTakeAttendance !== b.canTakeAttendance) {
      return a.canTakeAttendance ? -1 : 1;
    }
    return b.sessionDate.localeCompare(a.sessionDate);
  });

  const courseSummaries: NormalizedAttendanceCourseSummary[] = courses.map((course) => {
    const cid = course.moodleCourseId;
    const courseSessions = sessions.filter((s) => s.courseId === cid);
    const courseActivities = activities.filter((a) => a.courseId === cid);
    const hasModule =
      hasAttendanceModuleMap.get(cid) === true ||
      courseActivities.length > 0 ||
      courseSessions.length > 0;
    const restrictionReason = apiRestrictedMap.get(cid) || null;
    const apiRestricted = Boolean(restrictionReason) || (hasModule && courseSessions.length === 0 && !wsSupported);

    let present = 0;
    let late = 0;
    let excused = 0;
    let absent = 0;
    for (const s of courseSessions) {
      if (!s.statusAcronym && !s.statusLabel) continue;
      const bucket = classifyMoodleStatusAcronym(s.statusAcronym, s.statusLabel);
      if (bucket === 'present') present += 1;
      else if (bucket === 'late') late += 1;
      else if (bucket === 'excused') excused += 1;
      else absent += 1;
    }
    const summary = calculateAttendanceSummary({
      present,
      late,
      excused,
      absent,
      totalRequiredClasses: 14,
      minThresholdPercent: 80,
    });
    const syncSource: 'spectrum' | 'manual' =
      !apiRestricted && hasModule && (courseSessions.length > 0 || wsSupported)
        ? 'spectrum'
        : 'manual';

    return {
      moodleCourseId: cid,
      shortname: course.shortname,
      fullname: course.fullname,
      hasAttendanceModule: hasModule,
      present,
      late,
      excused,
      absent,
      totalLogged: summary.loggedTotal,
      percentage: summary.loggedTotal > 0 ? summary.currentPercentage : 100,
      syncSource,
      apiRestricted,
      restrictionReason:
        restrictionReason ||
        (!hasModule
          ? 'Belum ada modul mod_attendance aktif pada kursus SPeCTRUM ini — mode manual aktif.'
          : apiRestricted
            ? 'SPeCTRUM mod_attendance API dibatasi — beralih ke mode manual.'
            : null),
    };
  });

  return { wsSupported, sessions, activities, userGroups, courseSummaries };
}

function formatAttendanceSubmitError(err: unknown): MoodleApiError {
  if (err instanceof MoodleTokenExpiredError) return err;
  if (err instanceof MoodleApiError) {
    const code = String(err.errorcode || '').toLowerCase();
    if (
      code === 'accessexception' ||
      code === 'nopermission' ||
      /access|permission|capability/i.test(err.message)
    ) {
      return new MoodleApiError(
        'Server Moodle kampus membatasi pencatatan presensi lewat API eksternal (izin role mahasiswa dibatasi). Gunakan "Simpan di Web" untuk mengisi & mengedit di sini, atau buka halaman Moodle.',
        { errorcode: 'accessexception', statusCode: 403 }
      );
    }
    return err;
  }
  return new MoodleApiError(
    err instanceof Error && err.message ? err.message : 'Gagal mencatat presensi ke Moodle.',
    { statusCode: 400 }
  );
}

export async function submitMoodleAttendance(input: {
  baseUrl: string;
  token: string;
  moodleUserId: number;
  sessionId: number;
  statusId: number;
  password?: string;
}) {
  if (
    !Number.isFinite(input.sessionId) ||
    input.sessionId <= 0 ||
    !Number.isFinite(input.statusId) ||
    input.statusId <= 0
  ) {
    throw new MoodleApiError('ID sesi atau status presensi Moodle tidak valid.', { statusCode: 400 });
  }
  const baseParams: Record<string, unknown> = {
    sessionid: input.sessionId,
    studentid: input.moodleUserId,
    statusid: input.statusId,
    takenbyid: input.moodleUserId,
  };
  const trimmedPass = input.password?.trim();
  const paramsWithPass: Record<string, unknown> = trimmedPass
    ? { ...baseParams, password: trimmedPass }
    : baseParams;

  try {
    await callMoodleRest<any>(
      input.baseUrl,
      input.token,
      'mod_attendance_update_user_status',
      paramsWithPass
    );
  } catch (err) {
    if (trimmedPass && err instanceof MoodleApiError && err.errorcode === 'invalidparameter') {
      try {
        await callMoodleRest<any>(
          input.baseUrl,
          input.token,
          'mod_attendance_update_user_status',
          baseParams
        );
      } catch (retryErr) {
        throw formatAttendanceSubmitError(retryErr);
      }
    } else {
      throw formatAttendanceSubmitError(err);
    }
  }
  return { ok: true, sessionId: input.sessionId, statusId: input.statusId };
}

export function parseAttendanceCodeInput(rawInput?: string): {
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
    // Fallback to raw string password
  }
  return { rawPassword: trimmed };
}

export interface AutoCheckInSessionResult {
  sessionId: number;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  statusLabel: string | null;
  statusAcronym: string | null;
  outcome: 'submitted' | 'needs_password' | 'blocked_by_campus' | 'failed';
  message?: string;
  url: string;
}

export async function autoCheckInMoodleAttendance(input: {
  baseUrl: string;
  token: string;
  moodleUserId: number;
  courses: NormalizedCourse[];
  preferredAcronyms?: string[];
  qrOrPassword?: string;
  passwordMap?: Record<number, string>;
  coursePasswordMap?: Record<number, string>;
  occByCourse?: Record<number, string>;
  onlyMyGroup?: boolean;
  sessionType?: 'all' | AttendanceSessionType;
  courseIds?: number[];
}): Promise<{
  wsSupported: boolean;
  totalOpen: number;
  submittedCount: number;
  results: AutoCheckInSessionResult[];
}> {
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
    const resolvedType =
      s.sessionType ||
      classifyAttendanceSessionType({
        activityName: s.activityName,
        description: s.description,
        groupName: s.groupName,
        groupId: s.groupId,
      });
    if (input.sessionType === 'lecture' || input.sessionType === 'tutorial') {
      if (resolvedType !== input.sessionType) return false;
    }
    if (input.onlyMyGroup !== false && s.isMyGroup === false) {
      return false;
    }
    const targetOcc = input.occByCourse?.[s.courseId];
    if (targetOcc && resolvedType !== 'lecture' && !sessionMatchesTutorialOcc(targetOcc, s)) {
      return false;
    }
    if (parsedCode.sessid && s.sessionId !== parsedCode.sessid) {
      return false;
    }
    return true;
  });

  const results: AutoCheckInSessionResult[] = [];
  let submittedCount = 0;

  for (const session of openSessions) {
    if (!session.statuses || session.statuses.length === 0) {
      results.push({
        sessionId: session.sessionId,
        courseId: session.courseId,
        courseShortname: session.courseShortname,
        courseFullname: session.courseFullname,
        statusLabel: 'Present',
        statusAcronym: 'P',
        outcome: 'blocked_by_campus',
        message:
          'Opsi status absensi tidak diekspos oleh SPeCTRUM API untuk sesi ini — gunakan simpan di Tracker atau buka halaman SPeCTRUM.',
        url: session.url,
      });
      continue;
    }

    const chosenStatus =
      session.statuses.find(
        (st) =>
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
      await submitMoodleAttendance({
        baseUrl: input.baseUrl,
        token: input.token,
        moodleUserId: input.moodleUserId,
        sessionId: session.sessionId,
        statusId: chosenStatus.id,
        password: sessionPass,
      });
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

export async function getMoodleGradesOverview(
  baseUrl: string,
  token: string,
  moodleUserId: number,
  courses: NormalizedCourse[]
): Promise<NormalizedGradeItem[]> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results: NormalizedGradeItem[] = [];

  await Promise.all(
    courses.slice(0, 40).map(async (course) => {
      try {
        const res = await callMoodleRest<{ usergrades?: Array<{ gradeitems?: any[] }> }>(
          normalizedBase,
          token,
          'gradereport_user_get_grade_items',
          { courseid: course.moodleCourseId, userid: moodleUserId }
        );
        const items = res?.usergrades?.[0]?.gradeitems || [];
        const categoryNames = new Map<number, string>();
        for (const item of items) {
          if (item.itemtype === 'category' && item.categoryid) {
            categoryNames.set(
              Number(item.categoryid),
              stripHtmlToPlainText(String(item.itemname || ''), 80)
            );
          }
        }
        for (const item of items) {
          const itemName = String(
            item.itemname || (item.itemtype === 'course' ? 'Total Mata Kuliah' : '')
          ).trim();
          if (!itemName) continue;
          const gradeFormatted = stripHtmlToPlainText(String(item.gradeformatted || '-'), 40) || '-';
          const percentageFormatted =
            stripHtmlToPlainText(String(item.percentageformatted || '-'), 24) || '-';
          const weightFormatted = item.weightformatted
            ? stripHtmlToPlainText(String(item.weightformatted), 24)
            : undefined;
          const rangeFormatted = item.rangeformatted
            ? stripHtmlToPlainText(String(item.rangeformatted), 40)
            : undefined;
          results.push({
            id: Number(item.id || results.length + 1),
            courseId: course.moodleCourseId,
            courseShortname: course.shortname,
            courseFullname: course.fullname,
            itemName,
            itemModule: String(item.itemmodule || item.itemtype || 'grade'),
            gradeFormatted,
            percentageFormatted,
            gradeMax: typeof item.grademax === 'number' ? item.grademax : null,
            gradeRaw: typeof item.graderaw === 'number' ? item.graderaw : null,
            gradeMin: typeof item.grademin === 'number' ? item.grademin : null,
            weightFormatted,
            rangeFormatted,
            categoryName:
              item.categoryid && categoryNames.has(Number(item.categoryid))
                ? categoryNames.get(Number(item.categoryid))
                : undefined,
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

export async function getMoodleQuizzesOverview(
  baseUrl: string,
  token: string,
  courses: NormalizedCourse[],
  moodleUserId?: number
): Promise<NormalizedQuiz[]> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseIds = courses.map((c) => c.moodleCourseId);
  if (courseIds.length === 0) return [];
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));

  let quizzes: NormalizedQuiz[] = [];
  try {
    const res = await callMoodleRest<{ quizzes?: any[] }>(
      normalizedBase,
      token,
      'mod_quiz_get_quizzes_by_courses',
      { courseids: courseIds }
    );
    quizzes = (res?.quizzes || []).map((q: any) => {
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
        timeOpen:
          q.timeopen && Number(q.timeopen) > 0 ? new Date(Number(q.timeopen) * 1000).toISOString() : null,
        timeClose:
          q.timeclose && Number(q.timeclose) > 0 ? new Date(Number(q.timeclose) * 1000).toISOString() : null,
        timeLimitMinutes: Math.round(Number(q.timelimit || 0) / 60),
        attemptsAllowed: Number(q.attempts || 0),
        gradeMax: typeof q.grade === 'number' ? Number(q.grade) : null,
        url: `${normalizedBase}/mod/quiz/view.php?id=${cmid}`,
      };
    });
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return [];
  }

  if (moodleUserId && quizzes.length > 0) {
    const slice = quizzes.slice(0, 25);
    const chunkSize = 5;
    for (let i = 0; i < slice.length; i += chunkSize) {
      await Promise.all(
        slice.slice(i, i + chunkSize).map(async (q) => {
          try {
            const [attemptsRes, bestRes] = await Promise.all([
              callMoodleRest<{ attempts?: any[] }>(
                normalizedBase,
                token,
                'mod_quiz_get_user_attempts',
                { quizid: q.id, userid: moodleUserId, status: 'all' }
              ).catch((err) => {
                if (err instanceof MoodleTokenExpiredError) throw err;
                return null;
              }),
              callMoodleRest<{ hasgrade?: boolean; grade?: number | string }>(
                normalizedBase,
                token,
                'mod_quiz_get_user_best_grade',
                { quizid: q.id, userid: moodleUserId }
              ).catch((err) => {
                if (err instanceof MoodleTokenExpiredError) throw err;
                return null;
              }),
            ]);

            if (attemptsRes && Array.isArray(attemptsRes.attempts)) {
              q.attemptsCount = attemptsRes.attempts.length;
              const last = attemptsRes.attempts[attemptsRes.attempts.length - 1];
              if (last?.state) q.lastAttemptState = String(last.state);
            }
            if (bestRes && bestRes.hasgrade && bestRes.grade !== undefined && bestRes.grade !== null) {
              const num = Number(bestRes.grade);
              if (Number.isFinite(num)) q.bestGrade = num;
            }
          } catch (err) {
            if (err instanceof MoodleTokenExpiredError) throw err;
          }
        })
      );
    }
  }

  return quizzes;
}

export async function getMoodleForumPosts(
  baseUrl: string,
  token: string,
  discussionId: number
): Promise<NormalizedForumPost[]> {
  const res = await callMoodleRest<{ posts?: any[] }>(
    baseUrl,
    token,
    'mod_forum_get_discussion_posts',
    { discussionid: discussionId }
  );
  return (res?.posts || []).map((p: any) => ({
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
}

export async function replyMoodleForumPost(
  baseUrl: string,
  token: string,
  postId: number,
  subject: string,
  message: string
): Promise<{ postId: number }> {
  const res = await callMoodleRest<{ postid?: number }>(
    baseUrl,
    token,
    'mod_forum_add_discussion_post',
    {
      postid: postId,
      subject: subject.trim() || 'Re: Diskusi',
      message: `<p>${message.trim().replace(/\n/g, '<br />')}</p>`,
    }
  );
  return { postId: Number(res?.postid || postId) };
}

export async function getMoodleCourseForums(
  baseUrl: string,
  token: string,
  courseIds: number[]
): Promise<Array<{ id: number; courseId: number; name: string; type: string }>> {
  if (courseIds.length === 0) return [];
  try {
    const forums = await callMoodleRest<any[]>(baseUrl, token, 'mod_forum_get_forums_by_courses', {
      courseids: courseIds,
    });
    if (!Array.isArray(forums)) return [];
    return forums.map((f) => ({
      id: Number(f.id),
      courseId: Number(f.course),
      name: String(f.name || 'Forum'),
      type: String(f.type || 'general'),
    }));
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return [];
  }
}

export async function createMoodleForumDiscussion(
  baseUrl: string,
  token: string,
  forumId: number,
  subject: string,
  message: string
): Promise<{ discussionId: number }> {
  const res = await callMoodleRest<{ discussionid?: number }>(
    baseUrl,
    token,
    'mod_forum_add_discussion',
    {
      forumid: forumId,
      subject: subject.trim(),
      message: `<p>${message.trim().replace(/\n/g, '<br />')}</p>`,
    }
  );
  return { discussionId: Number(res?.discussionid || 0) };
}

export async function getMoodleCalendarEvents(
  baseUrl: string,
  token: string,
  courses: NormalizedCourse[]
): Promise<NormalizedCalendarEvent[]> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const courseMap = new Map(courses.map((c) => [c.moodleCourseId, c]));
  const courseIds = courses.map((c) => c.moodleCourseId);
  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = nowSec - 14 * 86400;
  const endSec = nowSec + 60 * 86400;

  const eventsById = new Map<number, NormalizedCalendarEvent>();

  try {
    const calRes = await callMoodleRest<{ events?: any[] }>(
      normalizedBase,
      token,
      'core_calendar_get_calendar_events',
      {
        events: {
          courseids: courseIds.length > 0 ? courseIds : undefined,
        },
        options: {
          timestart: startSec,
          timeend: endSec,
          userevents: 1,
          siteevents: 1,
        },
      }
    );

    for (const ev of calRes?.events || []) {
      const id = Number(ev.id || 0);
      if (!id) continue;
      const cid = Number(ev.courseid || ev.course?.id || 0);
      const course = courseMap.get(cid);
      const startTs = Number(ev.timestart || 0);
      if (!startTs) continue;
      const duration = Number(ev.timeduration || 0);
      eventsById.set(id, {
        id,
        courseId: cid,
        courseShortname: course?.shortname || (cid ? `COURSE-${cid}` : 'SPeCTRUM'),
        courseFullname: course?.fullname || String(ev.course?.fullname || 'Academic Calendar'),
        title: String(ev.name || 'Acara Akademik'),
        description: stripHtmlToPlainText(String(ev.description || ''), 600),
        eventType: String(ev.eventtype || 'course'),
        moduleName: String(ev.modulename || ev.eventtype || 'calendar'),
        startAt: new Date(startTs * 1000).toISOString(),
        endAt: duration > 0 ? new Date((startTs + duration) * 1000).toISOString() : null,
        url: String(
          ev.url ||
            (cid
              ? `${normalizedBase}/course/view.php?id=${cid}`
              : `${normalizedBase}/calendar/view.php`)
        ),
      });
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }

  try {
    const actionRes = await callMoodleRest<{ events?: any[] }>(
      normalizedBase,
      token,
      'core_calendar_get_action_events_by_timesort',
      {
        timesortfrom: startSec,
        timesortto: endSec,
        limitnum: 50,
      }
    );
    for (const ev of actionRes?.events || []) {
      const id = Number(ev.id || 0);
      if (!id || eventsById.has(id)) continue;
      const cid = Number(ev.course?.id || ev.courseid || 0);
      const course = courseMap.get(cid);
      const startTs = Number(ev.timesort || ev.timestart || 0);
      if (!startTs) continue;
      const duration = Number(ev.timeduration || 0);
      eventsById.set(id, {
        id,
        courseId: cid,
        courseShortname: course?.shortname || String(ev.course?.shortname || (cid ? `COURSE-${cid}` : 'SPeCTRUM')),
        courseFullname: course?.fullname || String(ev.course?.fullname || 'Academic Calendar'),
        title: String(ev.name || 'Aktivitas LMS'),
        description: stripHtmlToPlainText(String(ev.description || ''), 600),
        eventType: String(ev.eventtype || 'action'),
        moduleName: String(ev.modulename || 'calendar'),
        startAt: new Date(startTs * 1000).toISOString(),
        endAt: duration > 0 ? new Date((startTs + duration) * 1000).toISOString() : null,
        url: String(
          ev.url ||
            (cid
              ? `${normalizedBase}/course/view.php?id=${cid}`
              : `${normalizedBase}/calendar/view.php`)
        ),
      });
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }

  return Array.from(eventsById.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export async function getMoodleCourseGroupsWithMembers(
  baseUrl: string,
  token: string,
  moodleUserId: number,
  courses: NormalizedCourse[]
): Promise<NormalizedCourseGroupDetail[]> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const details: NormalizedCourseGroupDetail[] = [];

  await Promise.all(
    courses.slice(0, 30).map(async (course) => {
      try {
        const res = await callMoodleRest<{
          groups?: Array<{ id: number; name: string; description?: string }>;
        }>(normalizedBase, token, 'core_group_get_course_user_groups', {
          courseid: course.moodleCourseId,
          userid: moodleUserId,
        });

        const groups = Array.isArray(res?.groups) ? res.groups : [];
        for (const g of groups) {
          const gid = Number(g.id || 0);
          if (!gid) continue;
          let members: NormalizedCourseGroupMember[] = [];
          let membersRestricted = false;

          try {
            const memRes = await callMoodleRest<Array<{ groupid: number; userids?: number[] }>>(
              normalizedBase,
              token,
              'core_group_get_group_members',
              { groupids: [gid] }
            );
            const userIds = Array.isArray(memRes?.[0]?.userids)
              ? memRes[0].userids.slice(0, 40)
              : [];
            if (userIds.length > 0) {
              try {
                const users = await callMoodleRest<any[]>(
                  normalizedBase,
                  token,
                  'core_user_get_users_by_id',
                  { userids: userIds }
                );
                members = (Array.isArray(users) ? users : []).map((u) => ({
                  id: Number(u.id),
                  fullname: String(u.fullname || `${u.firstname || ''} ${u.lastname || ''}`.trim() || `User ${u.id}`),
                  email: u.email ? String(u.email) : undefined,
                  profileImageUrl: u.profileimageurlsmall ? String(u.profileimageurlsmall) : undefined,
                }));
              } catch (userErr) {
                if (userErr instanceof MoodleTokenExpiredError) throw userErr;
                membersRestricted = true;
              }
            }
          } catch (memErr) {
            if (memErr instanceof MoodleTokenExpiredError) throw memErr;
            // Fallback: try enrolled users filtered by groupid
            try {
              const enrolled = await callMoodleRest<any[]>(
                normalizedBase,
                token,
                'core_enrol_get_enrolled_users',
                {
                  courseid: course.moodleCourseId,
                  options: [{ name: 'groupid', value: gid }],
                }
              );
              members = (Array.isArray(enrolled) ? enrolled : []).slice(0, 40).map((u) => ({
                id: Number(u.id),
                fullname: String(u.fullname || `User ${u.id}`),
                email: u.email ? String(u.email) : undefined,
                profileImageUrl: u.profileimageurlsmall ? String(u.profileimageurlsmall) : undefined,
                role: Array.isArray(u.roles) && u.roles[0]?.shortname ? String(u.roles[0].shortname) : undefined,
              }));
            } catch (enrolErr) {
              if (enrolErr instanceof MoodleTokenExpiredError) throw enrolErr;
              membersRestricted = true;
            }
          }

          details.push({
            courseId: course.moodleCourseId,
            courseShortname: course.shortname,
            courseFullname: course.fullname,
            groupId: gid,
            name: String(g.name || `Group ${gid}`),
            description: stripHtmlToPlainText(String(g.description || ''), 300),
            members,
            membersRestricted,
          });
        }
      } catch (err) {
        if (err instanceof MoodleTokenExpiredError) throw err;
      }
    })
  );

  return details;
}

export async function getMoodleNotifications(
  baseUrl: string,
  token: string,
  moodleUserId: number
): Promise<NormalizedNotification[]> {
  const normalizedBase = normalizeMoodleBaseUrl(baseUrl);
  const results: NormalizedNotification[] = [];
  const seenIds = new Set<number>();

  try {
    const res = await callMoodleRest<{ notifications?: any[] }>(
      normalizedBase,
      token,
      'message_popup_get_popup_notifications',
      {
        useridto: moodleUserId,
        newestfirst: 1,
        limit: 30,
        offset: 0,
      }
    );
    for (const n of res?.notifications || []) {
      const id = Number(n.id || 0);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const ts = Number(n.timecreated || Math.floor(Date.now() / 1000));
      results.push({
        id,
        subject: stripHtmlToPlainText(String(n.subject || 'Notifikasi SPeCTRUM'), 200),
        shortMessage: stripHtmlToPlainText(
          String(n.shortenedsubject || n.smallmessage || n.fullmessage || ''),
          240
        ),
        fullMessage: stripHtmlToPlainText(String(n.fullmessage || n.smallmessage || ''), 1200),
        component: String(n.component || 'moodle'),
        eventType: String(n.eventtype || 'notification'),
        createdAt: new Date(ts * 1000).toISOString(),
        isRead: Boolean(n.read),
        contextUrl: n.contexturl ? String(n.contexturl) : null,
        senderName: n.userfromfullname ? String(n.userfromfullname) : null,
      });
    }
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
  }

  // Fallback / supplement with recent conversations if available
  if (results.length < 10) {
    try {
      const convRes = await callMoodleRest<{ conversations?: any[] }>(
        normalizedBase,
        token,
        'core_message_get_conversations',
        { userid: moodleUserId, limitfrom: 0, limitnum: 10 }
      );
      for (const conv of convRes?.conversations || []) {
        const lastMsg = Array.isArray(conv.messages) ? conv.messages[0] : null;
        if (!lastMsg) continue;
        const synthId = Number(lastMsg.id || 0) + 900_000_000;
        if (seenIds.has(synthId)) continue;
        seenIds.add(synthId);
        const sender =
          Array.isArray(conv.members) && conv.members[0]?.fullname
            ? String(conv.members[0].fullname)
            : String(conv.name || 'Pesan SPeCTRUM');
        results.push({
          id: synthId,
          subject: `Pesan dari ${sender}`,
          shortMessage: stripHtmlToPlainText(String(lastMsg.text || ''), 240),
          fullMessage: stripHtmlToPlainText(String(lastMsg.text || ''), 1200),
          component: 'core_message',
          eventType: 'instantmessage',
          createdAt: lastMsg.timecreated
            ? new Date(Number(lastMsg.timecreated) * 1000).toISOString()
            : new Date().toISOString(),
          isRead: Boolean(conv.isread),
          contextUrl: `${normalizedBase}/message/index.php`,
          senderName: sender,
        });
      }
    } catch (err) {
      if (err instanceof MoodleTokenExpiredError) throw err;
    }
  }

  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function markMoodleNotificationRead(
  baseUrl: string,
  token: string,
  notificationId: number
): Promise<{ ok: boolean }> {
  try {
    await callMoodleRest<any>(
      baseUrl,
      token,
      'core_message_mark_notification_read',
      { notificationid: notificationId }
    );
    return { ok: true };
  } catch (err) {
    if (err instanceof MoodleTokenExpiredError) throw err;
    return { ok: true };
  }
}

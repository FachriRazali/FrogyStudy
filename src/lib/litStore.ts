import { LitMascotKind } from '../components/mascot/LitMascot';
import { CalendarReminderItem } from '../types';
import { LmsCachedDeadline, LmsCachedSnapshot } from './lmsSyncHelper';

export interface LitUserPreferences {
  mascotKind: LitMascotKind;
  mascotNickname: string;
  minimalMode: boolean;
  onboardingDone: boolean;
  selectedCampusId: string;
  lmsConsentAccepted: boolean;
  reminderPrefs: {
    h3Enabled: boolean;
    h1Enabled: boolean;
    webNotifEnabled: boolean;
    emailEnabled: boolean;
  };
  dailyFocusTargetMinutes: number;
}

export interface ExamPlanItem {
  id: string;
  courseName: string;
  examDate: string; // YYYY-MM-DD
  examType: 'UTS' | 'UAS';
  topics: string[];
  createdAt: string;
}

export interface LastOpenedMaterial {
  fileId: string;
  title: string;
  courseName: string;
  currentPage: number;
  totalPages: number;
  updatedAt: string;
}

export interface IcalEventItem {
  id: string;
  title: string;
  courseShortname: string;
  dueDate: string; // ISO
  notes?: string;
  isCompleted: boolean;
}

export interface UnifiedDeadline {
  id: string;
  title: string;
  courseShortname: string;
  dueDate: string; // ISO
  isCompleted: boolean;
  notes?: string;
  source: 'lms' | 'manual' | 'ical';
  linkedFileId?: string | null;
  courseUrl?: string | null;
  snoozedUntil?: string | null;
}

export type DeadlineUrgency = 'crimson' | 'coral' | 'indigo' | 'done';

export interface CampusOption {
  id: string;
  name: string;
  lmsName: string;
  baseUrl?: string;
  supported: boolean;
  note?: string;
}

export const SUPPORTED_CAMPUSES: CampusOption[] = [
  {
    id: 'um-spectrum',
    name: 'Universiti Malaya (UM)',
    lmsName: 'SPeCTRUM (Moodle)',
    baseUrl: 'https://spectrum.um.edu.my',
    supported: true,
    note: 'Teruji penuh — sinkronisasi mata kuliah, tugas & kalender.',
  },
  {
    id: 'ui-emas',
    name: 'Universitas Indonesia (UI)',
    lmsName: 'EMAS',
    supported: false,
    note: 'Belum didukung — kamu tetap bisa tambah tugas manual atau impor iCal.',
  },
  {
    id: 'itb-edunex',
    name: 'Institut Teknologi Bandung (ITB)',
    lmsName: 'Edunex',
    supported: false,
    note: 'Belum didukung — kamu tetap bisa tambah tugas manual atau impor iCal.',
  },
  {
    id: 'ugm-elok',
    name: 'Universitas Gadjah Mada (UGM)',
    lmsName: 'eLOK',
    supported: false,
    note: 'Belum didukung — kamu tetap bisa tambah tugas manual atau impor iCal.',
  },
  {
    id: 'its-myits',
    name: 'Institut Teknologi Sepuluh Nopember (ITS)',
    lmsName: 'myITS Classroom',
    supported: false,
    note: 'Belum didukung — kamu tetap bisa tambah tugas manual atau impor iCal.',
  },
  {
    id: 'binus-maya',
    name: 'Universitas Bina Nusantara (BINUS)',
    lmsName: 'BINUSMAYA',
    supported: false,
    note: 'Belum didukung — kamu tetap bisa tambah tugas manual atau impor iCal.',
  },
];

export const DEFAULT_LIT_PREFS: LitUserPreferences = {
  mascotKind: 'sala',
  mascotNickname: '',
  minimalMode: false,
  onboardingDone: false,
  selectedCampusId: 'um-spectrum',
  lmsConsentAccepted: false,
  reminderPrefs: {
    h3Enabled: true,
    h1Enabled: true,
    webNotifEnabled: false,
    emailEnabled: false,
  },
  dailyFocusTargetMinutes: 50,
};

const PREFS_KEY = (uid: string) => `lit_prefs_v1_${uid}`;
const EXAMS_KEY = (uid: string) => `lit_exams_v1_${uid}`;
const LAST_MAT_KEY = (uid: string) => `lit_last_material_v1_${uid}`;
const ICAL_KEY = (uid: string) => `lit_ical_events_v1_${uid}`;
const LMS_DONE_KEY = (uid: string) => `lit_lms_completed_v1_${uid}`;
const SNOOZE_KEY = (uid: string) => `lit_snoozed_v1_${uid}`;
const AI_QUOTA_KEY = (uid: string) => `lit_ai_quota_v1_${uid}`;
const SUMMARY_CACHE_KEY = (uid: string, fileId: string) => `lit_summary_cache_v1_${uid}_${fileId}`;
const WAITLIST_KEY = 'lit_campus_waitlist_v1';

export const LIT_PREFS_EVENT = 'lit:prefs-updated';
export const AI_FAST_DAILY_LIMIT = 5;

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLitPrefs(uid: string): LitUserPreferences {
  const saved = safeReadJson<Partial<LitUserPreferences>>(PREFS_KEY(uid), {});
  return {
    ...DEFAULT_LIT_PREFS,
    ...saved,
    mascotKind: saved.mascotKind === 'lumi' ? 'lumi' : 'sala',
    reminderPrefs: {
      ...DEFAULT_LIT_PREFS.reminderPrefs,
      ...(saved.reminderPrefs || {}),
    },
  };
}

export function saveLitPrefs(uid: string, patch: Partial<LitUserPreferences>): LitUserPreferences {
  const current = loadLitPrefs(uid);
  const next: LitUserPreferences = {
    ...current,
    ...patch,
    reminderPrefs: {
      ...current.reminderPrefs,
      ...(patch.reminderPrefs || {}),
    },
  };
  safeWriteJson(PREFS_KEY(uid), next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIT_PREFS_EVENT, { detail: { uid, prefs: next } }));
  }
  return next;
}

export function loadExamPlans(uid: string): ExamPlanItem[] {
  return safeReadJson<ExamPlanItem[]>(EXAMS_KEY(uid), []);
}

export function saveExamPlans(uid: string, plans: ExamPlanItem[]) {
  safeWriteJson(EXAMS_KEY(uid), plans);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIT_PREFS_EVENT, { detail: { uid } }));
  }
}

export function loadLastOpenedMaterial(uid: string): LastOpenedMaterial | null {
  return safeReadJson<LastOpenedMaterial | null>(LAST_MAT_KEY(uid), null);
}

export function saveLastOpenedMaterial(uid: string, item: LastOpenedMaterial) {
  safeWriteJson(LAST_MAT_KEY(uid), item);
}

export function loadIcalEvents(uid: string): IcalEventItem[] {
  return safeReadJson<IcalEventItem[]>(ICAL_KEY(uid), []);
}

export function saveIcalEvents(uid: string, events: IcalEventItem[]) {
  safeWriteJson(ICAL_KEY(uid), events);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIT_PREFS_EVENT, { detail: { uid } }));
  }
}

export function loadLmsCompletedMap(uid: string): Record<string, boolean> {
  return safeReadJson<Record<string, boolean>>(LMS_DONE_KEY(uid), {});
}

export function setLmsTaskCompleted(uid: string, taskId: string, done: boolean) {
  const map = loadLmsCompletedMap(uid);
  map[taskId] = done;
  safeWriteJson(LMS_DONE_KEY(uid), map);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIT_PREFS_EVENT, { detail: { uid } }));
  }
}

export function loadSnoozedMap(uid: string): Record<string, string> {
  return safeReadJson<Record<string, string>>(SNOOZE_KEY(uid), {});
}

export function snoozeTaskOneDay(uid: string, taskId: string, currentDueIso: string): string {
  const base = new Date(currentDueIso);
  const next = Number.isNaN(base.getTime()) ? new Date() : base;
  next.setDate(next.getDate() + 1);
  const iso = next.toISOString();
  const map = loadSnoozedMap(uid);
  map[taskId] = iso;
  safeWriteJson(SNOOZE_KEY(uid), map);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIT_PREFS_EVENT, { detail: { uid } }));
  }
  return iso;
}

/* ---------- Daily AI Quota & Cached Summaries ---------- */
interface AiQuotaRecord {
  date: string;
  fastUsed: number;
  smartUsed: number;
}

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function getAiQuotaState(uid: string): {
  date: string;
  fastUsed: number;
  fastLimit: number;
  fastRemaining: number;
} {
  const today = getTodayKey();
  const rec = safeReadJson<AiQuotaRecord | null>(AI_QUOTA_KEY(uid), null);
  const fastUsed = rec && rec.date === today ? rec.fastUsed : 0;
  return {
    date: today,
    fastUsed,
    fastLimit: AI_FAST_DAILY_LIMIT,
    fastRemaining: Math.max(0, AI_FAST_DAILY_LIMIT - fastUsed),
  };
}

export function consumeAiFastQuota(uid: string): {
  allowed: boolean;
  fastRemaining: number;
} {
  const state = getAiQuotaState(uid);
  if (state.fastRemaining <= 0) {
    return { allowed: false, fastRemaining: 0 };
  }
  const nextUsed = state.fastUsed + 1;
  safeWriteJson(AI_QUOTA_KEY(uid), {
    date: state.date,
    fastUsed: nextUsed,
    smartUsed: 0,
  });
  return {
    allowed: true,
    fastRemaining: Math.max(0, AI_FAST_DAILY_LIMIT - nextUsed),
  };
}

export interface CachedSummary {
  fileId: string;
  text: string;
  mode: 'fast' | 'smart';
  cachedAt: string;
}

export function getCachedSummary(uid: string, fileId: string): CachedSummary | null {
  return safeReadJson<CachedSummary | null>(SUMMARY_CACHE_KEY(uid, fileId), null);
}

export function saveCachedSummary(uid: string, summary: CachedSummary) {
  safeWriteJson(SUMMARY_CACHE_KEY(uid, summary.fileId), summary);
}

export function saveCampusWaitlistEntry(email: string, campusName: string) {
  const list = safeReadJson<Array<{ email: string; campusName: string; createdAt: string }>>(
    WAITLIST_KEY,
    []
  );
  list.push({ email: email.trim(), campusName: campusName.trim(), createdAt: new Date().toISOString() });
  safeWriteJson(WAITLIST_KEY, list.slice(-50));
}

/* ---------- Strict HTTPS / Anti-SSRF URL Validation (PRD §7) ---------- */
export function validateSafeLmsUrl(rawUrl: string): { ok: boolean; normalized?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, error: 'Masukkan alamat LMS kampusmu.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return { ok: false, error: 'Format tautan tidak valid. Contoh: https://spectrum.um.edu.my' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Demi keamanan, LMS harus menggunakan HTTPS.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return { ok: false, error: 'Alamat jaringan lokal/internal tidak diperbolehkan.' };
  }
  if (!host.includes('.')) {
    return { ok: false, error: 'Gunakan domain portal kampus yang valid.' };
  }
  return { ok: true, normalized: parsed.origin };
}

/* ---------- Client-side iCal (.ics) Parser ---------- */
function parseIcsDate(raw: string): string | null {
  const clean = raw.trim().replace(/^.*:/, '');
  // Format YYYYMMDDTHHMMSSZ or YYYYMMDD
  const m = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return null;
  const [, y, mo, d, hh = '23', mm = '59', ss = '00', z] = m;
  const iso = `${y}-${mo}-${d}T${hh}:${mm}:${ss}${z ? 'Z' : ''}`;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

export function parseIcsContent(icsText: string): IcalEventItem[] {
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
  const items: IcalEventItem[] = [];

  blocks.forEach((block, idx) => {
    const body = block.split('END:VEVENT')[0] || '';
    const lines = body.split(/\r?\n/);
    let summary = '';
    let dtStart = '';
    let dtDue = '';
    let categories = '';
    let description = '';
    let uid = '';

    for (const line of lines) {
      if (line.startsWith('SUMMARY')) summary = line.replace(/^SUMMARY[^:]*:/, '').trim();
      else if (line.startsWith('DTSTART')) dtStart = line;
      else if (line.startsWith('DUE')) dtDue = line;
      else if (line.startsWith('CATEGORIES')) categories = line.replace(/^CATEGORIES[^:]*:/, '').trim();
      else if (line.startsWith('DESCRIPTION')) description = line.replace(/^DESCRIPTION[^:]*:/, '').trim();
      else if (line.startsWith('UID')) uid = line.replace(/^UID[^:]*:/, '').trim();
    }

    const dueIso = parseIcsDate(dtDue || dtStart);
    if (!summary || !dueIso) return;

    items.push({
      id: `ical_${uid || idx}_${dueIso.slice(0, 10)}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
      title: summary.replace(/\\,/g, ',').replace(/\\n/g, ' '),
      courseShortname: (categories || 'Kalender').split(',')[0].trim().slice(0, 32) || 'Kalender',
      dueDate: dueIso,
      notes: description.replace(/\\n/g, '\n').slice(0, 300) || undefined,
      isCompleted: false,
    });
  });

  return items;
}

/* ---------- Deadline Urgency & Countdown Formatting (PRD §2) ---------- */
export function getDeadlineUrgency(dueIso: string, isCompleted: boolean): DeadlineUrgency {
  if (isCompleted) return 'done';
  const now = new Date();
  const due = new Date(dueIso);
  if (Number.isNaN(due.getTime())) return 'indigo';

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;
  const dueMs = due.getTime();

  // Hari ini atau terlambat => Crimson
  if (dueMs <= endOfToday) return 'crimson';
  // H-3 sampai H-1 => Coral
  const diffDays = (dueMs - startOfToday) / (24 * 60 * 60 * 1000);
  if (diffDays <= 4) return 'coral';
  // > 3 hari => Indigo
  return 'indigo';
}

export function formatDeadlineCountdown(
  dueIso: string,
  isCompleted = false,
  lang: 'id' | 'en' = 'id'
): string {
  const isEn = lang === 'en';
  if (isCompleted) return isEn ? 'Done' : 'Selesai';
  const now = new Date();
  const due = new Date(dueIso);
  if (Number.isNaN(due.getTime())) return isEn ? 'No due date' : 'Tanpa tanggal';

  const diffMs = due.getTime() - now.getTime();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDue = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const dayDiff = Math.round((startOfDue - startOfToday) / (24 * 60 * 60 * 1000));
  const locale = isEn ? 'en-US' : 'id-ID';

  if (diffMs < 0) {
    const lateDays = Math.max(1, Math.abs(dayDiff));
    if (isEn) return dayDiff === 0 ? 'Overdue today' : `${lateDays}d overdue`;
    return dayDiff === 0 ? 'Terlambat hari ini' : `Terlambat ${lateDays} hari`;
  }
  if (dayDiff === 0) {
    const hrs = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    if (isEn) {
      if (hrs <= 0) return `in ${Math.max(1, mins)}m`;
      return `in ${hrs}h ${mins}m`;
    }
    if (hrs <= 0) return `${Math.max(1, mins)} mnt lagi`;
    return `${hrs}j ${mins}m lagi`;
  }
  if (dayDiff === 1) {
    const timeStr = due.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    return isEn ? `Tomorrow · ${timeStr}` : `Besok · ${timeStr}`;
  }
  if (dayDiff <= 7) {
    return isEn ? `D-${dayDiff}` : `H-${dayDiff}`;
  }
  return due.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

export function getUrgencyColorClasses(urgency: DeadlineUrgency): {
  text: string;
  badge: string;
  bar: string;
} {
  switch (urgency) {
    case 'crimson':
      return {
        text: 'text-[var(--urgent)]',
        badge: 'bg-[var(--urgent-50)] text-[var(--urgent)]',
        bar: 'bg-[var(--urgent)]',
      };
    case 'coral':
      // Never coral (#FF6F61) text on white: use --action-deep (#C2453A)
      return {
        text: 'text-[var(--action-deep)]',
        badge: 'bg-[var(--action-50)] text-[var(--action-deep)]',
        bar: 'bg-[var(--action)]',
      };
    case 'done':
      return {
        text: 'text-[var(--success)]',
        badge: 'bg-[var(--success-50)] text-[var(--success)]',
        bar: 'bg-[var(--success)]',
      };
    default:
      return {
        text: 'text-[var(--brand)]',
        badge: 'bg-[var(--brand-50)] text-[var(--brand)]',
        bar: 'bg-[var(--brand)]',
      };
  }
}

export function aggregateDeadlines(
  uid: string,
  lmsSnapshot: LmsCachedSnapshot | null,
  reminders: CalendarReminderItem[]
): UnifiedDeadline[] {
  const lmsDoneMap = loadLmsCompletedMap(uid);
  const snoozedMap = loadSnoozedMap(uid);
  const icalEvents = loadIcalEvents(uid);
  const result: UnifiedDeadline[] = [];

  // 1. LMS Synced Assignments
  if (lmsSnapshot?.assignments) {
    lmsSnapshot.assignments.forEach((a: LmsCachedDeadline) => {
      if (!a.dueDate) return;
      const done = lmsDoneMap[a.id] ?? Boolean(a.isCompleted);
      const effectiveDue = snoozedMap[a.id] || a.dueDate;
      result.push({
        id: a.id,
        title: a.title,
        courseShortname: a.courseShortname || 'LMS',
        dueDate: effectiveDue,
        isCompleted: done,
        notes: a.description,
        source: 'lms',
        courseUrl: a.courseUrl || null,
        snoozedUntil: snoozedMap[a.id] || null,
      });
    });
  }

  // 2. Manual Tasks (Firestore reminders collection)
  reminders.forEach((r) => {
    const effectiveDue = snoozedMap[r.id] || r.dueDate;
    result.push({
      id: r.id,
      title: r.title,
      courseShortname: r.courseShortname || 'Umum',
      dueDate: effectiveDue,
      isCompleted: r.isCompleted,
      notes: r.notes,
      source: 'manual',
      snoozedUntil: snoozedMap[r.id] || null,
    });
  });

  // 3. Imported iCal Events
  icalEvents.forEach((ev) => {
    const effectiveDue = snoozedMap[ev.id] || ev.dueDate;
    result.push({
      id: ev.id,
      title: ev.title,
      courseShortname: ev.courseShortname || 'Kalender',
      dueDate: effectiveDue,
      isCompleted: ev.isCompleted,
      notes: ev.notes,
      source: 'ical',
      snoozedUntil: snoozedMap[ev.id] || null,
    });
  });

  return result.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
}

export const COURSE_DOT_COLORS = [
  '#2E2A88',
  '#FF6F61',
  '#9B1B30',
  '#2F8F6B',
  '#5E5B7A',
  '#4F46E5',
];

export function getCourseColor(courseName: string): string {
  let hash = 0;
  for (let i = 0; i < courseName.length; i++) {
    hash = (hash * 31 + courseName.charCodeAt(i)) | 0;
  }
  return COURSE_DOT_COLORS[Math.abs(hash) % COURSE_DOT_COLORS.length];
}

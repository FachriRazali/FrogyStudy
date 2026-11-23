import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  Award,
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderPlus,
  Globe,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Pin,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlink,
  UploadCloud,
  UserCheck,
  Users,
  Eye,
  EyeOff,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FeatureHelpButton, FeatureOnboarding } from '../components/FeatureOnboarding';
import { ManualAttendanceTracker } from '../components/ManualAttendanceTracker';
import { ScheduleGatedAttendance } from '../components/ScheduleGatedAttendance';
import { apiFetchBlob, getFreshIdToken } from '../lib/api';
import { evaluateSessionWindow, formatCountdownMs } from '../lib/attendanceSchedule';
import { APP_COPY } from '../lib/i18n';
import { clearLmsCalendarSnapshot, saveLmsCalendarSnapshot } from '../lib/lmsSyncHelper';
import { readEncryptedStorage, writeEncryptedStorage } from '../lib/clientCrypto';
import {
  AttendanceCourseItem,
  AttendanceRecordItem,
  AttendanceScheduleItem,
  LmsCalendarEventItem,
  LmsCourseGroupDetail,
  LmsNotificationItem,
  LmsRubricCriterion,
  RewardEvent,
} from '../types';

interface DiscoveryResponse {
  baseUrl: string;
  sitename: string;
  authType: 'standard' | 'sso';
  typeoflogin: number;
  manageTokenUrl: string | null;
  launchUrl: string | null;
  showLoginForm: boolean;
  identityProviderName: string | null;
  qrSupported?: boolean;
  mobileEnabled: boolean;
  logoUrl: string | null;
}

interface LmsConnection {
  id: string;
  universityName: string;
  baseUrl: string;
  authType: 'standard' | 'sso';
  moodleUserId: number;
  moodleFullName: string;
  status: 'active' | 'expired';
  lastSyncedAt: string;
}

interface SyncedCourse {
  id: string;
  moodleCourseId: number;
  shortname: string;
  fullname: string;
  isHidden: boolean;
}

interface SyncedAssignment {
  id: string;
  courseId: string;
  courseShortname: string;
  courseFullname: string;
  moodleAssignId: number;
  title: string;
  description: string;
  dueDate: string | null;
  courseUrl: string;
  isCompleted: boolean;
  submissionStatus?: string;
  gradingStatus?: string;
}

interface SyncedAnnouncement {
  id: string;
  courseId: string;
  courseShortname: string;
  courseFullname: string;
  moodleDiscussionId: number;
  forumId?: number | null;
  pinned?: boolean;
  isUnread?: boolean;
  title: string;
  message: string;
  author: string;
  postedAt: string;
}

interface LmsState {
  connected: boolean;
  stateless?: boolean;
  connection: LmsConnection | null;
  courses: SyncedCourse[];
  assignments: SyncedAssignment[];
  announcements: SyncedAnnouncement[];
}

const STATELESS_STORAGE_PREFIX = 'frogystudy_lms_cache_v2_';

async function readCachedLmsState(uid: string): Promise<LmsState | null> {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !uid || uid === 'guest') return null;
    const parsed = await readEncryptedStorage<LmsState>(
      window.localStorage,
      `${STATELESS_STORAGE_PREFIX}${uid}`,
      'lms_stateless_state',
      uid
    );
    if (parsed && parsed.connected && parsed.connection) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeCachedLmsState(uid: string, nextState: LmsState | null): Promise<void> {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !uid || uid === 'guest') return;
    const key = `${STATELESS_STORAGE_PREFIX}${uid}`;
    if (!nextState || !nextState.connected) {
      window.localStorage.removeItem(key);
      return;
    }
    const sanitizedState: LmsState = {
      connected: nextState.connected,
      stateless: nextState.stateless,
      connection: nextState.connection,
      courses: nextState.courses,
      assignments: nextState.assignments,
      announcements: nextState.announcements,
    };
    await writeEncryptedStorage(window.localStorage, key, sanitizedState, 'lms_stateless_state', uid);
  } catch {
    // ignore storage quota errors
  }
}

interface ModuleFile {
  filename: string;
  fileurl: string;
  filesize: number;
  mimetype: string;
  timemodified: number;
}

interface CourseModule {
  id: number;
  name: string;
  modname: string;
  modplural?: string;
  description?: string;
  url?: string;
  externalUrl?: string | null;
  pageContentHtml?: string | null;
  completed?: boolean;
  files: ModuleFile[];
}

interface CourseSection {
  id: number;
  name: string;
  summary: string;
  modules: CourseModule[];
}

interface RubricCriterionItem extends LmsRubricCriterion {
  levels?: Array<{ score: number; definition: string }>;
}

interface AssignmentSubmissionInfo {
  assignId: number;
  status: string;
  gradingStatus: string;
  canSubmit: boolean;
  canEdit: boolean;
  locked?: boolean;
  allowOnlineText?: boolean;
  allowFileUpload?: boolean;
  grade: string | null;
  feedbackHtml: string;
  onlineText: string;
  submittedFiles: ModuleFile[];
  rubricCriteria?: RubricCriterionItem[];
  timemodified: string | null;
}

const MAX_DIRECT_SUBMISSION_BYTES = 3 * 1024 * 1024; // 3 MB raw (~4.1 MB base64 JSON, under Vercel 4.5 MB limit)

function resolveMoodleAssignId(assign: SyncedAssignment | null | undefined): number {
  if (!assign) return 0;
  const direct = Number(assign.moodleAssignId);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const parsed = Number(String(assign.id || '').replace(/^sassign_/, '').trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

type AttendanceSessionType = 'lecture' | 'tutorial';
type AttendanceSpaceMode = 'both' | 'lecture' | 'tutorial';

interface AttendanceStatusOption {
  id: number;
  acronym: string;
  description: string;
}

interface AttendanceSessionItem {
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
  statuses: AttendanceStatusOption[];
  url: string;
}

interface AttendanceActivityItem {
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

interface CourseGroupItem {
  courseId: number;
  groupId: number;
  name: string;
}

interface PersonalCourseAttendance {
  present: number;
  late: number;
  excused: number;
  absent: number;
}

type AttendanceStatusKey = keyof PersonalCourseAttendance;

interface WebSessionOverride {
  statusKey: AttendanceStatusKey;
  statusLabel: string;
  statusAcronym: string;
  sessionType?: AttendanceSessionType;
  occ?: string;
  note?: string;
  source: 'moodle' | 'web';
  updatedAt: string;
}

interface AttendanceEntryRecord {
  id: string;
  courseId: string;
  courseShortname: string;
  sessionType?: AttendanceSessionType;
  occ?: string;
  date: string;
  status: AttendanceStatusKey;
  note: string;
  source: 'moodle' | 'web';
  moodleSessionId?: number;
  updatedAt: string;
}

interface StoredWebAttendanceData {
  sessionOverrides: Record<string, WebSessionOverride>;
  entries: AttendanceEntryRecord[];
  courseOccMap?: Record<string, string>;
  filterSessionsByOcc?: boolean;
  sessionTypeOverrides?: Record<string, AttendanceSessionType>;
  personalLectureAttendance?: Record<string, PersonalCourseAttendance>;
  personalTutorialAttendance?: Record<string, PersonalCourseAttendance>;
}

interface GradeOverviewItem {
  id: number;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  itemName: string;
  itemModule: string;
  gradeFormatted: string;
  percentageFormatted: string;
  gradeRaw?: number | null;
  gradeMin?: number | null;
  gradeMax: number | null;
  weightFormatted?: string;
  rangeFormatted?: string;
  categoryName?: string;
  feedback: string;
}

interface QuizOverviewItem {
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
  gradeMax?: number | null;
  attemptsCount?: number;
  bestGrade?: number | null;
  lastAttemptState?: string;
  url: string;
}

interface CourseForumItem {
  id: number;
  courseId: number;
  name: string;
  type: string;
}

interface ForumThreadPost {
  id: number;
  parentId: number;
  subject: string;
  message: string;
  author: string;
  createdAt: string;
  canReply: boolean;
}

const ATTENDANCE_LOG_PREFIX = 'frogystudy_lms_attendance_log_v1_';
const AUTO_ATTEND_PREFS_PREFIX = 'frogystudy_lms_auto_attend_v1_';

type AutoAttendRole = 'present' | 'late' | 'excused';

interface AutoAttendScheduleRule {
  id: string;
  moodleCourseId: number;
  enabled: boolean;
  dayOfWeek: number; // -1 = Every day, 0..6 = Sun..Sat
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  useTimeWindow: boolean;
  password: string;
  tutorialOcc?: string;
  sessionType?: 'all' | AttendanceSessionType;
  role: AutoAttendRole;
}

interface AutoAttendPrefs {
  autoEnabled: boolean;
  preferredRole: AutoAttendRole;
  selectedCourseIds: number[];
  globalPassword: string;
  rules: AutoAttendScheduleRule[];
  recordedSessionIds: number[];
}

interface AutoCheckInSessionResult {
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

function parseMinutesFromHHMM(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function isRuleActiveAt(rule: AutoAttendScheduleRule, now: Date): boolean {
  if (!rule.enabled) return false;
  if (rule.dayOfWeek !== -1 && rule.dayOfWeek !== now.getDay()) return false;
  if (!rule.useTimeWindow) return true;
  const start = parseMinutesFromHHMM(rule.startTime);
  const end = parseMinutesFromHHMM(rule.endTime);
  if (start === null || end === null) return true;
  const curr = now.getHours() * 60 + now.getMinutes();
  if (start <= end) {
    return curr >= start && curr <= end;
  }
  return curr >= start || curr <= end;
}

const DEFAULT_AUTO_ATTEND_PREFS: AutoAttendPrefs = {
  autoEnabled: false,
  preferredRole: 'present',
  selectedCourseIds: [],
  globalPassword: '',
  rules: [],
  recordedSessionIds: [],
};

function normalizeAutoAttendPrefs(parsed: Partial<AutoAttendPrefs> | null): AutoAttendPrefs {
  if (!parsed) return { ...DEFAULT_AUTO_ATTEND_PREFS };
  const rules: AutoAttendScheduleRule[] = Array.isArray(parsed.rules)
    ? parsed.rules
        .filter((r) => r && Number.isFinite(Number(r.moodleCourseId)))
        .map((r, idx) => ({
          id: typeof r.id === 'string' && r.id ? r.id : `rule_${idx}_${Date.now()}`,
          moodleCourseId: Number(r.moodleCourseId),
          enabled: r.enabled !== false,
          dayOfWeek: Number.isFinite(Number(r.dayOfWeek)) ? Number(r.dayOfWeek) : -1,
          startTime: typeof r.startTime === 'string' && r.startTime ? r.startTime : '08:00',
          endTime: typeof r.endTime === 'string' && r.endTime ? r.endTime : '10:00',
          useTimeWindow: r.useTimeWindow !== false,
          password: typeof r.password === 'string' ? r.password : '',
          tutorialOcc: typeof r.tutorialOcc === 'string' ? r.tutorialOcc : '',
          sessionType:
            r.sessionType === 'lecture' || r.sessionType === 'tutorial' ? r.sessionType : 'all',
          role: r.role === 'late' || r.role === 'excused' ? r.role : 'present',
        }))
    : [];
  return {
    autoEnabled: Boolean(parsed.autoEnabled),
    preferredRole:
      parsed.preferredRole === 'late' || parsed.preferredRole === 'excused'
        ? parsed.preferredRole
        : 'present',
    selectedCourseIds: Array.isArray(parsed.selectedCourseIds)
      ? parsed.selectedCourseIds.map(Number).filter(Number.isFinite)
      : [],
    globalPassword: typeof parsed.globalPassword === 'string' ? parsed.globalPassword : '',
    rules,
    recordedSessionIds: Array.isArray(parsed.recordedSessionIds)
      ? parsed.recordedSessionIds.map(Number).filter(Number.isFinite)
      : [],
  };
}

async function readAutoAttendPrefs(uid: string): Promise<AutoAttendPrefs> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_AUTO_ATTEND_PREFS };
    }
    const primary = await readEncryptedStorage<Partial<AutoAttendPrefs>>(
      window.localStorage,
      `${AUTO_ATTEND_PREFS_PREFIX}${uid}`,
      'lms_auto_attend',
      uid
    );
    const parsed =
      primary ||
      (await readEncryptedStorage<Partial<AutoAttendPrefs>>(
        window.localStorage,
        `${AUTO_ATTEND_PREFS_PREFIX}last_active`,
        'lms_auto_attend',
        'last_active'
      ));
    return normalizeAutoAttendPrefs(parsed);
  } catch {
    return { ...DEFAULT_AUTO_ATTEND_PREFS };
  }
}

async function writeAutoAttendPrefs(uid: string, prefs: AutoAttendPrefs): Promise<void> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    await Promise.all([
      writeEncryptedStorage(
        window.localStorage,
        `${AUTO_ATTEND_PREFS_PREFIX}${uid}`,
        prefs,
        'lms_auto_attend',
        uid
      ),
      writeEncryptedStorage(
        window.localStorage,
        `${AUTO_ATTEND_PREFS_PREFIX}last_active`,
        prefs,
        'lms_auto_attend',
        'last_active'
      ),
    ]);
  } catch {
    // ignore
  }
}

function getPreferredAcronymsForRole(role: AutoAttendRole): string[] {
  if (role === 'late') return ['T', 'L', 'TERLAMBAT', 'LATE'];
  if (role === 'excused') return ['I', 'E', 'IZIN', 'EXCUSED'];
  return ['H', 'P', 'HADIR', 'PRESENT'];
}

async function readPersonalAttendance(
  uid: string
): Promise<Record<string, PersonalCourseAttendance>> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const primary = await readEncryptedStorage<Record<string, PersonalCourseAttendance>>(
      window.localStorage,
      `${ATTENDANCE_LOG_PREFIX}${uid}`,
      'lms_attendance_log',
      uid
    );
    const parsed =
      primary ||
      (await readEncryptedStorage<Record<string, PersonalCourseAttendance>>(
        window.localStorage,
        `${ATTENDANCE_LOG_PREFIX}last_active`,
        'lms_attendance_log',
        'last_active'
      ));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writePersonalAttendance(
  uid: string,
  data: Record<string, PersonalCourseAttendance>
): Promise<void> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    await Promise.all([
      writeEncryptedStorage(
        window.localStorage,
        `${ATTENDANCE_LOG_PREFIX}${uid}`,
        data,
        'lms_attendance_log',
        uid
      ),
      writeEncryptedStorage(
        window.localStorage,
        `${ATTENDANCE_LOG_PREFIX}last_active`,
        data,
        'lms_attendance_log',
        'last_active'
      ),
    ]);
  } catch {
    // ignore
  }
}

const ATTENDANCE_WEB_DATA_PREFIX = 'frogystudy_lms_attendance_web_v1_';

function toLocalDateTimeInput(isoOrDate?: string): string {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return toLocalDateTimeInput();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function mapAcronymOrLabelToStatusKey(
  acronym?: string | null,
  label?: string | null
): AttendanceStatusKey {
  const combined = `${acronym || ''} ${label || ''}`.toUpperCase();
  if (/\b(T|L)\b|TERLAMBAT|\bLATE\b/.test(combined)) return 'late';
  if (/\b(I|E)\b|IZIN|EXCUSED/.test(combined)) return 'excused';
  if (/\bA\b|ALPA|ALPHA|ABSENT|TIDAK HADIR/.test(combined)) return 'absent';
  return 'present';
}

function getWebStatusMeta(status: AttendanceStatusKey, isEn: boolean) {
  switch (status) {
    case 'late':
      return {
        acronym: isEn ? 'L' : 'T',
        label: isEn ? 'Late' : 'Terlambat',
        badgeCls: 'bg-[var(--yellow-light)] text-[var(--yellow)] border-[var(--yellow)]/30',
      };
    case 'excused':
      return {
        acronym: isEn ? 'E' : 'I',
        label: isEn ? 'Excused' : 'Izin',
        badgeCls: 'bg-[var(--blue-light)] text-[var(--blue)] border-[var(--blue)]/30',
      };
    case 'absent':
      return {
        acronym: 'A',
        label: isEn ? 'Absent' : 'Absen',
        badgeCls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
      };
    default:
      return {
        acronym: isEn ? 'P' : 'H',
        label: isEn ? 'Present' : 'Hadir',
        badgeCls: 'bg-[var(--green-light)] text-[var(--green-dark)] border-[var(--green)]/25',
      };
  }
}

const COMMON_TUTORIAL_OCC_PRESETS = ['Occ 1', 'Occ 2', 'Occ 3', 'Occ 4', 'Occ 5', 'Occ 6'];

function extractOccLabelClient(text?: string | null): string | null {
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

function normalizeOccTokenClient(text?: string | null): string {
  return String(text || '')
    .toLowerCase()
    .replace(/occurrence/g, 'occ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function doesOccMatchTarget(candidateOcc: string | undefined | null, targetOcc: string | undefined | null): boolean {
  const cleanTarget = normalizeOccTokenClient(targetOcc);
  if (!cleanTarget || cleanTarget === 'all' || cleanTarget === 'semua') return true;
  const cleanCandidate = normalizeOccTokenClient(candidateOcc);
  if (!cleanCandidate) return true;
  const compactTarget = cleanTarget.replace(/\s+/g, '');
  const compactCandidate = cleanCandidate.replace(/\s+/g, '');
  const targetNum = /\bocc\s*([0-9]+[a-z]?)\b/i.exec(cleanTarget);
  const candNum = /\bocc\s*([0-9]+[a-z]?)\b/i.exec(cleanCandidate);
  if (targetNum && candNum) {
    return targetNum[1] === candNum[1];
  }
  return (
    cleanCandidate.includes(cleanTarget) ||
    cleanTarget.includes(cleanCandidate) ||
    compactCandidate.includes(compactTarget)
  );
}

function doesSessionMatchTutorialOcc(
  targetOcc: string | undefined | null,
  session: {
    groupId?: number | null;
    groupName?: string | null;
    description?: string | null;
    activityName?: string | null;
    isMyGroup?: boolean;
  }
): boolean {
  const cleanTarget = normalizeOccTokenClient(targetOcc);
  if (!cleanTarget || cleanTarget === 'all' || cleanTarget === 'semua') {
    return session.isMyGroup !== false;
  }

  const compactTarget = cleanTarget.replace(/\s+/g, '');
  const occNumMatch = /\bocc\s*([0-9]+[a-z]?)\b/i.exec(cleanTarget);
  const targetOccCompact = occNumMatch ? `occ${occNumMatch[1]}` : null;

  const haystack = [session.groupName, session.description, session.activityName]
    .filter(Boolean)
    .map((v) => normalizeOccTokenClient(v))
    .join(' ');
  const compactHaystack = haystack.replace(/\s+/g, '');

  if (
    haystack.includes(cleanTarget) ||
    compactHaystack.includes(compactTarget) ||
    (targetOccCompact && compactHaystack.includes(targetOccCompact))
  ) {
    return true;
  }

  if (session.isMyGroup === false) return false;
  const detectedInSession = extractOccLabelClient(
    `${session.groupName || ''} ${session.description || ''} ${session.activityName || ''}`
  );
  if (detectedInSession) {
    const normDetected = normalizeOccTokenClient(detectedInSession).replace(/\s+/g, '');
    if (normDetected !== compactTarget && (!targetOccCompact || !normDetected.includes(targetOccCompact))) {
      return false;
    }
  }

  return true;
}

function classifyAttendanceSessionTypeClient(input: {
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

function isGenericAttendanceActivityClient(act: AttendanceActivityItem): boolean {
  const combined = `${act.name || ''} ${act.sectionName || ''} ${act.groupName || ''}`.trim();
  const hasExplicitLecture =
    /\b(?:lecture|lec|lect|kuliah|syarahan|plenary)(?:\s*[-:#]?\s*\d+[a-z]?)?\b/i.test(
      combined
    );
  const hasExplicitTutorial =
    /\b(?:tutorial|tut|tuto|lab|labs|laboratory|amali|praktikum|bengkel|workshop)(?:\s*[-:#]?\s*\d+[a-z]?)?\b/i.test(
      combined
    ) ||
    /\b(?:occ(?:urrence)?|group|kumpulan)\s*[-:#]?\s*(?:[0-9]+[a-z]?|[a-z])\b/i.test(combined);
  return !hasExplicitLecture && !hasExplicitTutorial;
}

function resolveEntrySessionType(entry: {
  sessionType?: AttendanceSessionType;
  occ?: string | null;
  note?: string | null;
}): AttendanceSessionType {
  if (entry.sessionType === 'lecture' || entry.sessionType === 'tutorial') {
    return entry.sessionType;
  }
  const combined = `${entry.occ || ''} ${entry.note || ''}`.trim();
  if (/\b(tutorial|tut|lab|amali|praktikum|occ(?:urrence)?)\b/i.test(combined) || Boolean(entry.occ?.trim())) {
    return 'tutorial';
  }
  return 'lecture';
}

function emptyCourseAttendance(): PersonalCourseAttendance {
  return { present: 0, late: 0, excused: 0, absent: 0 };
}

function mergePersonalAttendanceMaps(
  lectureMap: Record<string, PersonalCourseAttendance>,
  tutorialMap: Record<string, PersonalCourseAttendance>
): Record<string, PersonalCourseAttendance> {
  const merged: Record<string, PersonalCourseAttendance> = {};
  const keys = new Set([...Object.keys(lectureMap), ...Object.keys(tutorialMap)]);
  for (const k of keys) {
    const lec = lectureMap[k] || emptyCourseAttendance();
    const tut = tutorialMap[k] || emptyCourseAttendance();
    merged[k] = {
      present: lec.present + tut.present,
      late: lec.late + tut.late,
      excused: lec.excused + tut.excused,
      absent: lec.absent + tut.absent,
    };
  }
  return merged;
}

function computeAttendanceStats(
  courses: SyncedCourse[],
  map: Record<string, PersonalCourseAttendance>
) {
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;
  for (const c of courses) {
    const log = map[c.id];
    if (!log) continue;
    present += log.present;
    late += log.late;
    excused += log.excused;
    absent += log.absent;
  }
  const attended = present + late + excused;
  const total = attended + absent;
  return {
    present,
    late,
    excused,
    absent,
    total,
    rate: total > 0 ? Math.round((attended / total) * 100) : 100,
  };
}

async function readStoredWebAttendanceData(uid: string): Promise<StoredWebAttendanceData> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { sessionOverrides: {}, entries: [], courseOccMap: {}, filterSessionsByOcc: true };
    }
    const primary = await readEncryptedStorage<StoredWebAttendanceData>(
      window.localStorage,
      `${ATTENDANCE_WEB_DATA_PREFIX}${uid}`,
      'lms_attendance_web',
      uid
    );
    const parsed =
      primary ||
      (await readEncryptedStorage<StoredWebAttendanceData>(
        window.localStorage,
        `${ATTENDANCE_WEB_DATA_PREFIX}last_active`,
        'lms_attendance_web',
        'last_active'
      ));
    return {
      sessionOverrides:
        parsed?.sessionOverrides && typeof parsed.sessionOverrides === 'object'
          ? parsed.sessionOverrides
          : {},
      entries: Array.isArray(parsed?.entries) ? parsed.entries : [],
      courseOccMap:
        parsed?.courseOccMap && typeof parsed.courseOccMap === 'object'
          ? parsed.courseOccMap
          : {},
      filterSessionsByOcc: parsed?.filterSessionsByOcc !== false,
      sessionTypeOverrides:
        parsed?.sessionTypeOverrides && typeof parsed.sessionTypeOverrides === 'object'
          ? parsed.sessionTypeOverrides
          : {},
      personalLectureAttendance:
        parsed?.personalLectureAttendance && typeof parsed.personalLectureAttendance === 'object'
          ? parsed.personalLectureAttendance
          : undefined,
      personalTutorialAttendance:
        parsed?.personalTutorialAttendance && typeof parsed.personalTutorialAttendance === 'object'
          ? parsed.personalTutorialAttendance
          : undefined,
    };
  } catch {
    return { sessionOverrides: {}, entries: [], courseOccMap: {}, filterSessionsByOcc: true };
  }
}

async function writeStoredWebAttendanceData(
  uid: string,
  data: StoredWebAttendanceData
): Promise<void> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const trimmed: StoredWebAttendanceData = {
      sessionOverrides: data.sessionOverrides,
      entries: data.entries.slice(0, 200),
      courseOccMap: data.courseOccMap || {},
      filterSessionsByOcc: data.filterSessionsByOcc !== false,
      sessionTypeOverrides: data.sessionTypeOverrides || {},
      personalLectureAttendance: data.personalLectureAttendance,
      personalTutorialAttendance: data.personalTutorialAttendance,
    };
    await Promise.all([
      writeEncryptedStorage(
        window.localStorage,
        `${ATTENDANCE_WEB_DATA_PREFIX}${uid}`,
        trimmed,
        'lms_attendance_web',
        uid
      ),
      writeEncryptedStorage(
        window.localStorage,
        `${ATTENDANCE_WEB_DATA_PREFIX}last_active`,
        trimmed,
        'lms_attendance_web',
        'last_active'
      ),
    ]);
  } catch {
    // ignore
  }
}

const UNIVERSITY_PRESETS = [
  {
    id: 'um-spectrum',
    name: 'Universiti Malaya — SPeCTRUM',
    short: 'UM SPeCTRUM',
    url: 'https://spectrum.um.edu.my',
    badgeKey: 'ssoTag' as const,
  },
  {
    id: 'ukm-folio',
    name: 'UKM — UKMFolio',
    short: 'UKMFolio',
    url: 'https://ukmfolio.ukm.my',
    badge: 'Moodle LMS',
  },
  {
    id: 'ui-emas',
    name: 'Universitas Indonesia — EMAS 2',
    short: 'EMAS2 UI',
    url: 'https://emas2.ui.ac.id',
    badge: 'SSO / Moodle',
  },
  {
    id: 'custom',
    nameKey: 'customCampusName' as const,
    shortKey: 'customCampusShort' as const,
    url: '',
    badge: 'Universal',
  },
];

type ActiveTab =
  | 'deadlines'
  | 'attendance'
  | 'grades'
  | 'announcements'
  | 'courses'
  | 'calendar'
  | 'groups';
type SortOrder = 'due_asc' | 'course_asc' | 'status_urgent';
type LmsCopy = (typeof APP_COPY)['id' | 'en']['lms'];

function getDueBadge(
  dueDate: string | null,
  isCompleted: boolean,
  t: LmsCopy,
  submissionStatus?: string,
  gradingStatus?: string
) {
  const subNorm = String(submissionStatus || '').toLowerCase();
  const gradNorm = String(gradingStatus || '').toLowerCase();

  if (gradNorm === 'graded' || subNorm === 'graded') {
    return {
      label: t.dueBadges.graded,
      className:
        'bg-[var(--green-light)] text-[var(--green-dark)] border-[var(--green)]/25',
    };
  }
  if (subNorm === 'submitted') {
    return {
      label: t.dueBadges.submitted,
      className:
        'bg-[var(--green-light)] text-[var(--green-dark)] border-[var(--green)]/25',
    };
  }
  if (isCompleted) {
    return {
      label: t.dueBadges.done,
      className:
        'bg-[var(--green-light)] text-[var(--green-dark)] border-[var(--green)]/25',
    };
  }
  if (!dueDate) {
    return {
      label: t.dueBadges.noDue,
      className: 'bg-[var(--soft)] text-[var(--muted)] border-[var(--line)]',
    };
  }
  const dueMs = new Date(dueDate).getTime();
  const nowMs = Date.now();
  const diffHours = (dueMs - nowMs) / (1000 * 60 * 60);
  const diffDays = Math.ceil((dueMs - nowMs) / (1000 * 60 * 60 * 24));

  if (diffHours < 0) {
    return {
      label: t.dueBadges.overdue,
      className: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
    };
  }
  if (diffHours <= 24) {
    return {
      label: diffHours <= 6 ? t.dueBadges.soon : t.dueBadges.today,
      className: 'bg-[var(--yellow-light)] text-[var(--yellow)] border-[var(--yellow)]/30',
    };
  }
  if (diffDays <= 2) {
    return {
      label: t.dueBadges.tomorrow,
      className: 'bg-[var(--yellow-light)] text-[var(--yellow)] border-[var(--yellow)]/30',
    };
  }
  return {
    label: t.dueBadges.inDays(diffDays),
    className:
      'bg-[var(--green-light)] text-[var(--green-dark)] border-[var(--green)]/25',
  };
}

function formatDueDate(iso: string | null, t: LmsCopy): string {
  if (!iso) return t.noDueDate;
  return new Date(iso).toLocaleString(t.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LmsIntegrationPage({ embedded = false }: { embedded?: boolean } = {}) {
  const {
    user,
    firebaseUser,
    authReady,
    folders,
    reminders,
    addReminder,
    uploadStudyFile,
    createQuickNote,
    language,
    showToast,
    setAuthModalOpen,
    triggerReward,
    attendanceCourses,
    attendanceRecords,
    upsertAttendanceTrackerCourse,
    logAttendanceTrackerRecord,
    applySyncedTrackerSnapshot,
  } = useApp();
  const navigate = useNavigate();
  const t = APP_COPY[language].lms;
  const activeUid = firebaseUser?.uid || user?.id || 'guest';
  const stateRef = React.useRef<LmsState | null>(null);

  const lmsFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      const token = await getFreshIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const res = await fetch(url, { ...options, headers, credentials: 'include' });
      const rawText = await res.text();
      let data: any = null;
      if (rawText.trim()) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }

      if (!data || typeof data !== 'object') {
        const contentType = res.headers.get('content-type') || 'unknown';
        throw new Error(
          res.status >= 500
            ? t.serverError(res.status)
            : t.invalidJsonError(res.status, contentType.split(';')[0])
        );
      }

      if (!res.ok) {
        if (res.status === 401 && !data?.expired) {
          setAuthModalOpen(true);
        }
        const err = new Error(data?.error || t.requestFailedError(res.status)) as Error & {
          expired?: boolean;
          state?: LmsState;
        };
        err.expired = Boolean(data?.expired);
        err.state = data?.state;
        throw err;
      }
      return data as T;
    },
    [t, setAuthModalOpen]
  );

  const [state, setState] = useState<LmsState | null>(null);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [reconnectingMode, setReconnectingMode] = useState(false);

  // Onboarding wizard states
  const [selectedPreset, setSelectedPreset] = useState<string>('um-spectrum');
  const [baseUrlInput, setBaseUrlInput] = useState('https://spectrum.um.edu.my');
  const [universityNameInput, setUniversityNameInput] = useState('Universiti Malaya — SPeCTRUM');
  const [discovering, setDiscovering] = useState(false);
  const [discovery, setDiscovery] = useState<DiscoveryResponse | null>(null);
  const [wizardError, setWizardError] = useState<string | null>(null);

  // Auth Step 2 inputs (campus passwords are never stored client or server side)
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ssoTokenInput, setSsoTokenInput] = useState('');
  const [showSsoToken, setShowSsoToken] = useState(false);
  const [ssoAltMode, setSsoAltMode] = useState<'token' | 'standard'>('token');
  const [connecting, setConnecting] = useState(false);

  // Connected dashboard states
  const [activeTab, setActiveTab] = useState<ActiveTab>('deadlines');
  const [syncing, setSyncing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'pending'>('pending');
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('due_asc');
  const [showHiddenCourses, setShowHiddenCourses] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [syncingReminders, setSyncingReminders] = useState(false);
  const [lmsHeaderMenuOpen, setLmsHeaderMenuOpen] = useState(false);
  const [lmsToolbarMenuOpen, setLmsToolbarMenuOpen] = useState(false);
  const [openAssignMenuId, setOpenAssignMenuId] = useState<string | null>(null);
  const [openCourseMenuId, setOpenCourseMenuId] = useState<string | null>(null);

  useEffect(() => {
    const closeMenus = () => {
      setLmsHeaderMenuOpen(false);
      setLmsToolbarMenuOpen(false);
      setOpenAssignMenuId(null);
      setOpenCourseMenuId(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-lms-menu]')) {
        closeMenus();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Course materials states
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [courseSections, setCourseSections] = useState<Record<string, CourseSection[]>>({});
  const [loadingCourseId, setLoadingCourseId] = useState<string | null>(null);
  const [courseLoadError, setCourseLoadError] = useState<Record<string, string>>({});
  const [savingFileKey, setSavingFileKey] = useState<string | null>(null);

  // Assignment Submission Modal states
  const [submissionModalAssign, setSubmissionModalAssign] = useState<SyncedAssignment | null>(null);
  const [submissionInfo, setSubmissionInfo] = useState<AssignmentSubmissionInfo | null>(null);
  const [loadingSubmission, setLoadingSubmission] = useState(false);
  const [submissionText, setSubmissionText] = useState('');
  const [submissionFile, setSubmissionFile] = useState<File | null>(null);
  const [submittingAssign, setSubmittingAssign] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [creatingNoteAssignId, setCreatingNoteAssignId] = useState<string | null>(null);
  const submissionErrorRef = React.useRef<HTMLDivElement | null>(null);

  // Attendance & Auto-Input Attendance states
  const [attendanceData, setAttendanceData] = useState<{
    wsSupported: boolean;
    sessions: AttendanceSessionItem[];
    activities: AttendanceActivityItem[];
    userGroups?: CourseGroupItem[];
  } | null>(null);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [syncingTrackerAttendance, setSyncingTrackerAttendance] = useState(false);
  const [standaloneAttendanceMode, setStandaloneAttendanceMode] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [selectedSessionStatus, setSelectedSessionStatus] = useState<Record<number, number>>({});
  const [sessionPassword, setSessionPassword] = useState<Record<number, string>>({});
  const [submittingSessionId, setSubmittingSessionId] = useState<number | null>(null);
  const [attendanceSpace, setAttendanceSpace] = useState<AttendanceSpaceMode>('both');
  const [personalAttendance, setPersonalAttendance] = useState<
    Record<string, PersonalCourseAttendance>
  >({});
  const [personalLectureAttendance, setPersonalLectureAttendance] = useState<
    Record<string, PersonalCourseAttendance>
  >({});
  const [personalTutorialAttendance, setPersonalTutorialAttendance] = useState<
    Record<string, PersonalCourseAttendance>
  >({});
  const [autoPrefs, setAutoPrefs] = useState<AutoAttendPrefs>(() => ({
    ...DEFAULT_AUTO_ATTEND_PREFS,
  }));
  const [autoPrefsHydrated, setAutoPrefsHydrated] = useState(false);
  const [autoQrInput, setAutoQrInput] = useState('');
  const [runningAutoAttend, setRunningAutoAttend] = useState<false | 'all' | AttendanceSessionType>(false);
  const [autoAttendResults, setAutoAttendResults] = useState<AutoCheckInSessionResult[]>([]);
  const [manualLogCourseId, setManualLogCourseId] = useState<string>('');
  const [manualLogOcc, setManualLogOcc] = useState<string>('');
  const [manualLogOccEdited, setManualLogOccEdited] = useState<boolean>(false);
  const [manualLogStatus, setManualLogStatus] = useState<keyof PersonalCourseAttendance>('present');
  const [manualLogDate, setManualLogDate] = useState<string>(() => toLocalDateTimeInput());
  const [manualLogNote, setManualLogNote] = useState<string>('');
  const [lectureManualDraft, setLectureManualDraft] = useState<{
    courseId: string;
    occ: string;
    status: AttendanceStatusKey;
    date: string;
    note: string;
  }>(() => ({
    courseId: '',
    occ: '',
    status: 'present',
    date: toLocalDateTimeInput(),
    note: '',
  }));
  const [webSessionOverrides, setWebSessionOverrides] = useState<Record<string, WebSessionOverride>>({});
  const [sessionTypeOverrides, setSessionTypeOverrides] = useState<Record<string, AttendanceSessionType>>({});
  const [attendanceEntries, setAttendanceEntries] = useState<AttendanceEntryRecord[]>([]);
  const [courseOccMap, setCourseOccMap] = useState<Record<string, string>>({});
  const [filterSessionsByOcc, setFilterSessionsByOcc] = useState<boolean>(true);
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [sessionFallbackKey, setSessionFallbackKey] = useState<Record<number, AttendanceStatusKey>>({});
  const [sessionNotes, setSessionNotes] = useState<Record<number, string>>({});
  const [sessionErrors, setSessionErrors] = useState<Record<number, { message: string; blockedByCampus: boolean }>>({});
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [confirmDuplicateFillKey, setConfirmDuplicateFillKey] = useState<string | null>(null);
  const [activityDraftStatus, setActivityDraftStatus] = useState<AttendanceStatusKey>('present');
  const [activityDraftOcc, setActivityDraftOcc] = useState<string>('');
  const [activityDraftDate, setActivityDraftDate] = useState<string>(() => toLocalDateTimeInput());
  const [activityDraftNote, setActivityDraftNote] = useState<string>('');
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseEditCounts, setCourseEditCounts] = useState<PersonalCourseAttendance>({
    present: 0,
    late: 0,
    excused: 0,
    absent: 0,
  });
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryEditDraft, setEntryEditDraft] = useState<{
    status: AttendanceStatusKey;
    sessionType: AttendanceSessionType;
    occ: string;
    date: string;
    note: string;
  }>({ status: 'present', sessionType: 'tutorial', occ: '', date: '', note: '' });
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [showTutorialOccEditor, setShowTutorialOccEditor] = useState(false);
  const [showAutoAttendDetails, setShowAutoAttendDetails] = useState(false);
  const autoRunOnTabRef = React.useRef(false);
  const lastAutoBgRunRef = React.useRef<number>(0);

  // Grades, Quizzes & Forums states
  const [academicOverview, setAcademicOverview] = useState<{
    grades: GradeOverviewItem[];
    quizzes: QuizOverviewItem[];
    forums: CourseForumItem[];
  } | null>(null);
  const [loadingAcademic, setLoadingAcademic] = useState(false);
  const [academicError, setAcademicError] = useState<string | null>(null);

  // Forum thread reply & new discussion states
  const [expandedDiscussionId, setExpandedDiscussionId] = useState<number | null>(null);
  const [forumPostsByDiscussion, setForumPostsByDiscussion] = useState<
    Record<number, ForumThreadPost[]>
  >({});
  const [loadingDiscussionId, setLoadingDiscussionId] = useState<number | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<number | null>(null);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const [newTopicForumId, setNewTopicForumId] = useState<number>(0);
  const [newTopicSubject, setNewTopicSubject] = useState('');
  const [newTopicMessage, setNewTopicMessage] = useState('');
  const [creatingTopic, setCreatingTopic] = useState(false);
  const [unreadAnnouncementsOnly, setUnreadAnnouncementsOnly] = useState(false);
  const [togglingCmid, setTogglingCmid] = useState<number | null>(null);
  const [previewPageModule, setPreviewPageModule] = useState<{
    courseName: string;
    mod: CourseModule;
  } | null>(null);

  // SPeCTRUM Calendar, Groups, Schedules & Notifications states
  const [calendarEvents, setCalendarEvents] = useState<LmsCalendarEventItem[]>([]);
  const [loadingCalendar, setLoadingCalendar] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarLoaded, setCalendarLoaded] = useState(false);
  const [attendanceSchedules, setAttendanceSchedules] = useState<AttendanceScheduleItem[]>([]);

  const [courseGroups, setCourseGroups] = useState<LmsCourseGroupDetail[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [groupsLoaded, setGroupsLoaded] = useState(false);

  const [notifications, setNotifications] = useState<LmsNotificationItem[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const syncCalendarCache = useCallback(
    (nextState: LmsState, extra?: { calendarEvents?: LmsCalendarEventItem[]; schedules?: AttendanceScheduleItem[] }) => {
      if (!nextState.connected) return;
      saveLmsCalendarSnapshot(activeUid, {
        connected: true,
        universityName: nextState.connection?.universityName,
        baseUrl: nextState.connection?.baseUrl,
        lastSyncedAt: nextState.connection?.lastSyncedAt,
        courses: nextState.courses || [],
        assignments: (nextState.assignments || []).map((a) => ({
          id: a.id,
          courseId: a.courseId,
          courseShortname: a.courseShortname,
          courseFullname: a.courseFullname,
          title: a.title,
          description: a.description,
          dueDate: a.dueDate,
          courseUrl: a.courseUrl,
          isCompleted: a.isCompleted,
          submissionStatus: a.submissionStatus,
          gradingStatus: a.gradingStatus,
          source: 'lms' as const,
        })),
        calendarEvents: extra?.calendarEvents ?? calendarEvents,
        schedules: extra?.schedules ?? attendanceSchedules,
      });
    },
    [activeUid, attendanceSchedules, calendarEvents]
  );

  const applySyncedState = useCallback(
    (nextState: LmsState) => {
      if (nextState.connected) {
        writeCachedLmsState(activeUid, nextState);
        syncCalendarCache(nextState);
      }
      setState(nextState);
      if (nextState.connected && nextState.courses.length > 0) {
        setExpandedCourseId((prev) => prev || nextState.courses[0].id);
        setManualLogCourseId((prev) => prev || nextState.courses[0].id);
      }
    },
    [activeUid, syncCalendarCache]
  );

  const loadStatus = useCallback(async () => {
    if (!firebaseUser) {
      setState({
        connected: false,
        connection: null,
        courses: [],
        assignments: [],
        announcements: [],
      });
      setLoadingInitial(false);
      return;
    }

    const savedLocal = await readCachedLmsState(activeUid);
    if (savedLocal) {
      setState((prev) => prev ?? savedLocal);
      setLoadingInitial(false);
    } else {
      setLoadingInitial(true);
    }

    try {
      const data = await lmsFetch<LmsState>('/api/lms/status');
      applySyncedState(data);
    } catch (err: any) {
      if (savedLocal) {
        setState(savedLocal);
      } else {
        showToast(t.loadStatusErrToast, err?.message || t.tryAgainSub, 'error');
      }
    } finally {
      setLoadingInitial(false);
    }
  }, [firebaseUser, activeUid, applySyncedState, lmsFetch, showToast, t]);

  useEffect(() => {
    if (!authReady) return;
    loadStatus();
  }, [authReady, loadStatus]);

  const getPresetName = (preset: (typeof UNIVERSITY_PRESETS)[number]) =>
    'name' in preset && preset.name
      ? preset.name
      : language === 'en'
        ? 'Other Moodle University'
        : 'Kampus Moodle Lainnya';

  const getPresetBadge = (preset: (typeof UNIVERSITY_PRESETS)[number]) =>
    'badgeKey' in preset && preset.badgeKey ? t[preset.badgeKey] : preset.badge || '';

  const handleSelectPreset = (preset: (typeof UNIVERSITY_PRESETS)[number]) => {
    setSelectedPreset(preset.id);
    setDiscovery(null);
    setWizardError(null);
    if (preset.url) {
      setBaseUrlInput(preset.url);
      setUniversityNameInput(getPresetName(preset));
    } else {
      setBaseUrlInput('');
      setUniversityNameInput('');
    }
  };

  const handleDiscover = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setWizardError(null);
    if (!baseUrlInput.trim()) {
      setWizardError(t.enterUrlErr);
      return;
    }
    setDiscovering(true);
    try {
      const res = await lmsFetch<DiscoveryResponse>('/api/lms/discover', {
        method: 'POST',
        body: JSON.stringify({ baseUrl: baseUrlInput.trim() }),
      });
      setDiscovery(res);
      setBaseUrlInput(res.baseUrl);
      setSsoAltMode('token');
      if (!universityNameInput.trim()) {
        setUniversityNameInput(res.sitename);
      }
      showToast(
        t.detectedToastTitle,
        `${res.sitename} (${res.authType === 'sso' ? t.ssoTag : t.standardTag})`,
        'sage'
      );
    } catch (err: any) {
      setDiscovery(null);
      setWizardError(err?.message || t.detectedFailErr);
    } finally {
      setDiscovering(false);
    }
  };

  const handleConnectStandard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discovery) return;
    setWizardError(null);
    setConnecting(true);
    try {
      const nextState = await lmsFetch<LmsState>('/api/lms/connect/standard', {
        method: 'POST',
        body: JSON.stringify({
          baseUrl: discovery.baseUrl,
          universityName: universityNameInput.trim() || discovery.sitename,
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      setPasswordInput('');
      applySyncedState(nextState);
      setReconnectingMode(false);
      setDiscovery(null);
      showToast(
        t.connectedToastTitle,
        t.connectedToastSub(nextState.courses.length, nextState.assignments.length),
        'pink'
      );
    } catch (err: any) {
      setWizardError(err?.message || t.standardAuthErr);
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discovery) return;
    setWizardError(null);

    const trimmedToken = ssoTokenInput.trim();
    const collapsedToken = trimmedToken.replace(/\s+/g, '');
    if (/^(https?:\/\/|moodlemobile:\/\/)?(ws)?token=\/?$/i.test(collapsedToken)) {
      setWizardError(t.tokenPrefixErr);
      return;
    }

    setConnecting(true);
    try {
      const nextState = await lmsFetch<LmsState>('/api/lms/connect/token', {
        method: 'POST',
        body: JSON.stringify({
          baseUrl: discovery.baseUrl,
          universityName: universityNameInput.trim() || discovery.sitename,
          token: trimmedToken,
        }),
      });
      setSsoTokenInput('');
      applySyncedState(nextState);
      setReconnectingMode(false);
      setDiscovery(null);
      showToast(
        t.connectedToastTitle,
        t.connectedToastSub(nextState.courses.length, nextState.assignments.length),
        'pink'
      );
    } catch (err: any) {
      setWizardError(err?.message || t.tokenInvalidErr);
    } finally {
      setConnecting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const syncBody = JSON.stringify({
        completedAssignIds: (state?.assignments || [])
          .filter((a) => a.isCompleted)
          .map((a) => a.moodleAssignId),
        hiddenCourseIds: (state?.courses || [])
          .filter((c) => c.isHidden)
          .map((c) => c.moodleCourseId),
      });
      const nextState = await lmsFetch<LmsState>('/api/lms/sync', {
        method: 'POST',
        body: syncBody,
      });
      applySyncedState(nextState);
      showToast(
        t.syncDoneToast,
        t.syncDoneSub(nextState.courses.length, nextState.assignments.length, nextState.announcements.length),
        'sage'
      );
      if (autoPrefs.autoEnabled) {
        void handleRunAutoAttendance({ silentIfNoOpen: true, scheduledOnly: true });
      }
    } catch (err: any) {
      if (err?.expired && err?.state) {
        applySyncedState(err.state);
      } else if (err?.expired && state?.connection) {
        const expiredState: LmsState = {
          ...state,
          connection: { ...state.connection, status: 'expired' },
        };
        setState(expiredState);
        writeCachedLmsState(activeUid, expiredState);
      }
      showToast(t.syncFailToast, err?.message || t.tryAgainSub, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await lmsFetch('/api/lms/connection', { method: 'DELETE' });
      writeCachedLmsState(activeUid, null);
      clearLmsCalendarSnapshot(activeUid);
      setState({
        connected: false,
        connection: null,
        courses: [],
        assignments: [],
        announcements: [],
      });
      setCourseSections({});
      setConfirmDisconnect(false);
      setReconnectingMode(false);
      setDiscovery(null);
      showToast(t.disconnectedToast, t.disconnectedSub, 'sage');
    } catch (err: any) {
      showToast(t.disconnectErrToast, err?.message || t.tryAgainSub, 'error');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleToggleAssignment = async (assignment: SyncedAssignment) => {
    const nextCompleted = !assignment.isCompleted;
    setState((prev) => {
      if (!prev) return prev;
      const next: LmsState = {
        ...prev,
        assignments: prev.assignments.map((a) =>
          a.id === assignment.id ? { ...a, isCompleted: nextCompleted } : a
        ),
      };
      if (next.stateless) {
        writeCachedLmsState(activeUid, next);
      }
      syncCalendarCache(next);
      return next;
    });
    try {
      await lmsFetch(`/api/lms/assignments/${assignment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isCompleted: nextCompleted }),
      });
    } catch (err: any) {
      // Revert optimistic toggle
      setState((prev) => {
        if (!prev) return prev;
        const reverted: LmsState = {
          ...prev,
          assignments: prev.assignments.map((a) =>
            a.id === assignment.id ? { ...a, isCompleted: !nextCompleted } : a
          ),
        };
        if (reverted.stateless) {
          writeCachedLmsState(activeUid, reverted);
        }
        syncCalendarCache(reverted);
        return reverted;
      });
      showToast(t.saveTaskErrToast, err?.message, 'error');
    }
  };

  const fetchCourseMaterials = useCallback(
    async (courseId: string, force = false) => {
      if (!force && courseSections[courseId]) return;
      setLoadingCourseId(courseId);
      setCourseLoadError((prev) => ({ ...prev, [courseId]: '' }));
      try {
        const res = await lmsFetch<{ sections: CourseSection[] }>(
          `/api/lms/courses/${courseId}/contents`
        );
        setCourseSections((prev) => ({ ...prev, [courseId]: res.sections || [] }));
      } catch (err: any) {
        setCourseLoadError((prev) => ({
          ...prev,
          [courseId]: err?.message || t.loadModulesErr,
        }));
      } finally {
        setLoadingCourseId((curr) => (curr === courseId ? null : curr));
      }
    },
    [courseSections, lmsFetch, t.loadModulesErr]
  );

  useEffect(() => {
    if (activeTab === 'courses' && expandedCourseId && state?.connected) {
      fetchCourseMaterials(expandedCourseId);
    }
  }, [activeTab, expandedCourseId, state?.connected, fetchCourseMaterials]);

  useEffect(() => {
    let cancelled = false;
    setAutoPrefsHydrated(false);
    void Promise.all([
      readPersonalAttendance(activeUid),
      readAutoAttendPrefs(activeUid),
      readStoredWebAttendanceData(activeUid),
    ]).then(([attendance, prefs, webData]) => {
      if (cancelled) return;
      let nextLecture = webData.personalLectureAttendance;
      let nextTutorial = webData.personalTutorialAttendance;
      if (!nextLecture && !nextTutorial) {
        const lecInit: Record<string, PersonalCourseAttendance> = {};
        const tutInit: Record<string, PersonalCourseAttendance> = {};
        for (const entry of webData.entries) {
          const eType = resolveEntrySessionType(entry);
          const target = eType === 'tutorial' ? tutInit : lecInit;
          if (!target[entry.courseId]) target[entry.courseId] = emptyCourseAttendance();
          target[entry.courseId][entry.status] += 1;
        }
        for (const [cid, counts] of Object.entries(attendance)) {
          const lec = lecInit[cid] || emptyCourseAttendance();
          const tut = tutInit[cid] || emptyCourseAttendance();
          for (const field of ['present', 'late', 'excused', 'absent'] as const) {
            const diff = Math.max(0, (counts[field] || 0) - (lec[field] + tut[field]));
            if (diff > 0) {
              if (!lecInit[cid]) lecInit[cid] = emptyCourseAttendance();
              lecInit[cid][field] += diff;
            }
          }
        }
        nextLecture = lecInit;
        nextTutorial = tutInit;
      }
      const resolvedLecture = nextLecture || {};
      const resolvedTutorial = nextTutorial || {};
      const merged = mergePersonalAttendanceMaps(resolvedLecture, resolvedTutorial);
      setPersonalLectureAttendance(resolvedLecture);
      setPersonalTutorialAttendance(resolvedTutorial);
      setPersonalAttendance(Object.keys(merged).length > 0 ? merged : attendance);
      setAutoPrefs(prefs);
      setAutoQrInput(prefs.globalPassword);
      setWebSessionOverrides(webData.sessionOverrides);
      setSessionTypeOverrides(webData.sessionTypeOverrides || {});
      setAttendanceEntries(webData.entries);
      setCourseOccMap(webData.courseOccMap || {});
      setFilterSessionsByOcc(webData.filterSessionsByOcc !== false);
      setAutoPrefsHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [activeUid]);

  const getEffectiveSessionType = useCallback(
    (session: AttendanceSessionItem): AttendanceSessionType => {
      const override = sessionTypeOverrides[`sess_${session.sessionId}`];
      if (override) return override;
      if (session.sessionType) return session.sessionType;
      return classifyAttendanceSessionTypeClient({
        activityName: session.activityName,
        sectionName: session.sectionName,
        description: session.description,
        groupName: session.groupName,
        groupId: session.groupId,
      });
    },
    [sessionTypeOverrides]
  );

  const getEffectiveActivityType = useCallback(
    (act: AttendanceActivityItem): AttendanceSessionType => {
      const override = sessionTypeOverrides[`act_${act.instanceId}`];
      if (override) return override;
      if (act.sessionType) return act.sessionType;
      return classifyAttendanceSessionTypeClient({
        activityName: act.name,
        sectionName: act.sectionName,
        groupName: act.groupName,
      });
    },
    [sessionTypeOverrides]
  );

  const recordSessionInPersonalLog = useCallback(
    (
      moodleCourseId: number,
      role: AutoAttendRole,
      sessionId?: number,
      sessionType: AttendanceSessionType = 'lecture'
    ) => {
      const targetCourse = state?.courses.find((c) => c.moodleCourseId === moodleCourseId);
      if (!targetCourse) return;
      if (sessionId && autoPrefs.recordedSessionIds.includes(sessionId)) return;

      const nextLecture =
        sessionType === 'lecture'
          ? {
              ...personalLectureAttendance,
              [targetCourse.id]: {
                ...(personalLectureAttendance[targetCourse.id] || emptyCourseAttendance()),
                [role]:
                  (personalLectureAttendance[targetCourse.id]?.[role] || 0) + 1,
              },
            }
          : personalLectureAttendance;
      const nextTutorial =
        sessionType === 'tutorial'
          ? {
              ...personalTutorialAttendance,
              [targetCourse.id]: {
                ...(personalTutorialAttendance[targetCourse.id] || emptyCourseAttendance()),
                [role]:
                  (personalTutorialAttendance[targetCourse.id]?.[role] || 0) + 1,
              },
            }
          : personalTutorialAttendance;
      const nextMerged = mergePersonalAttendanceMaps(nextLecture, nextTutorial);
      setPersonalLectureAttendance(nextLecture);
      setPersonalTutorialAttendance(nextTutorial);
      setPersonalAttendance(nextMerged);
      writePersonalAttendance(activeUid, nextMerged);
      void writeStoredWebAttendanceData(activeUid, {
        sessionOverrides: webSessionOverrides,
        entries: attendanceEntries,
        courseOccMap,
        filterSessionsByOcc,
        sessionTypeOverrides,
        personalLectureAttendance: nextLecture,
        personalTutorialAttendance: nextTutorial,
      });

      if (sessionId) {
        setAutoPrefs((prev) => {
          if (prev.recordedSessionIds.includes(sessionId)) return prev;
          const next = {
            ...prev,
            recordedSessionIds: [...prev.recordedSessionIds.slice(-200), sessionId],
          };
          writeAutoAttendPrefs(activeUid, next);
          return next;
        });
      }
    },
    [
      activeUid,
      attendanceEntries,
      autoPrefs.recordedSessionIds,
      courseOccMap,
      filterSessionsByOcc,
      personalLectureAttendance,
      personalTutorialAttendance,
      sessionTypeOverrides,
      state?.courses,
      webSessionOverrides,
    ]
  );

  const handleRunAutoAttendance = useCallback(
    async (options?: {
      overrideQr?: string;
      silentIfNoOpen?: boolean;
      scheduledOnly?: boolean;
      sessionType?: 'all' | AttendanceSessionType;
    }) => {
      const silentIfNoOpen = Boolean(options?.silentIfNoOpen);
      const scheduledOnly = Boolean(options?.scheduledOnly);
      const targetSpaceType: 'all' | AttendanceSessionType = options?.sessionType || 'all';
      const now = new Date();

      const selectedCourseObj =
        selectedCourseFilter !== 'all'
          ? state?.courses.find((c) => c.id === selectedCourseFilter)
          : undefined;

      // Build per-course password & Tutorial Occ maps from rules + courseOccMap
      const coursePasswordMap: Record<number, string> = {};
      const occByCourse: Record<number, string> = {};
      for (const c of state?.courses || []) {
        const occVal = courseOccMap[c.id]?.trim();
        if (occVal) occByCourse[c.moodleCourseId] = occVal;
      }
      const enabledRulesByCourse = new Map<number, AutoAttendScheduleRule[]>();
      for (const rule of autoPrefs.rules) {
        if (rule.password.trim()) {
          coursePasswordMap[rule.moodleCourseId] = rule.password.trim();
        }
        if (rule.tutorialOcc?.trim()) {
          occByCourse[rule.moodleCourseId] = rule.tutorialOcc.trim();
        }
        if (rule.enabled) {
          const list = enabledRulesByCourse.get(rule.moodleCourseId) || [];
          list.push(rule);
          enabledRulesByCourse.set(rule.moodleCourseId, list);
        }
      }

      // Resolve eligible course IDs
      let targetCourseIds: number[] | undefined;
      if (scheduledOnly) {
        const candidateIds = new Set<number>(autoPrefs.selectedCourseIds);
        for (const cid of enabledRulesByCourse.keys()) {
          candidateIds.add(cid);
        }
        const activeCourseIds: number[] = [];
        for (const cid of candidateIds) {
          const courseRules = enabledRulesByCourse.get(cid);
          if (courseRules && courseRules.length > 0) {
            if (courseRules.some((r) => isRuleActiveAt(r, now))) {
              activeCourseIds.push(cid);
            }
          } else if (autoPrefs.selectedCourseIds.includes(cid)) {
            activeCourseIds.push(cid);
          }
        }
        if (activeCourseIds.length === 0) {
          return;
        }
        targetCourseIds = activeCourseIds;
      } else if (selectedCourseObj) {
        targetCourseIds = [selectedCourseObj.moodleCourseId];
      } else if (autoPrefs.selectedCourseIds.length > 0) {
        targetCourseIds = autoPrefs.selectedCourseIds;
      }

      setRunningAutoAttend(targetSpaceType);
      try {
        const res = await lmsFetch<{
          wsSupported: boolean;
          totalOpen: number;
          submittedCount: number;
          results: AutoCheckInSessionResult[];
        }>('/api/lms/attendance/auto-checkin', {
          method: 'POST',
          body: JSON.stringify({
            preferredAcronyms: getPreferredAcronymsForRole(autoPrefs.preferredRole),
            qrOrPassword: (options?.overrideQr ?? autoQrInput).trim() || undefined,
            passwordMap: sessionPassword,
            coursePasswordMap: Object.keys(coursePasswordMap).length > 0 ? coursePasswordMap : undefined,
            occByCourse: Object.keys(occByCourse).length > 0 ? occByCourse : undefined,
            onlyMyGroup: filterSessionsByOcc,
            sessionType: targetSpaceType,
            courseIds: targetCourseIds,
          }),
        });

        setAutoAttendResults(res.results || []);

        const submittedItems = (res.results || []).filter((r) => r.outcome === 'submitted');
        if (submittedItems.length > 0) {
          const submittedMap = new Map(submittedItems.map((r) => [r.sessionId, r]));
          setAttendanceData((prev) =>
            prev
              ? {
                  ...prev,
                  sessions: prev.sessions.map((s) => {
                    const hit = submittedMap.get(s.sessionId);
                    return hit
                      ? {
                          ...s,
                          canTakeAttendance: false,
                          statusLabel: hit.statusLabel || t.attendanceRecordedBadge,
                          statusAcronym: hit.statusAcronym || 'H',
                        }
                      : s;
                  }),
                }
              : prev
          );
          for (const item of submittedItems) {
            const matchedSess = attendanceData?.sessions.find(
              (s) => s.sessionId === item.sessionId
            );
            const resolvedSessType: AttendanceSessionType = matchedSess
              ? getEffectiveSessionType(matchedSess)
              : targetSpaceType === 'tutorial'
                ? 'tutorial'
                : 'lecture';
            recordSessionInPersonalLog(
              item.courseId,
              autoPrefs.preferredRole,
              item.sessionId,
              resolvedSessType
            );
          }
        }

        if (res.totalOpen === 0) {
          if (!silentIfNoOpen) {
            showToast(t.autoAttendTitle, t.autoAttendNoOpen, 'sage');
          }
        } else {
          showToast(
            t.autoAttendTitle,
            t.autoAttendDoneToast(res.submittedCount, res.totalOpen),
            res.submittedCount > 0 ? 'sage' : 'pink'
          );
        }
      } catch (err: any) {
        if (!silentIfNoOpen) {
          showToast(t.submitFailToast, err?.message || t.attendanceFallbackHint, 'error');
        }
      } finally {
        setRunningAutoAttend(false);
      }
    },
    [
      attendanceData?.sessions,
      autoPrefs.preferredRole,
      autoPrefs.rules,
      autoPrefs.selectedCourseIds,
      autoQrInput,
      courseOccMap,
      filterSessionsByOcc,
      getEffectiveSessionType,
      lmsFetch,
      recordSessionInPersonalLog,
      selectedCourseFilter,
      sessionPassword,
      showToast,
      state?.courses,
      t,
    ]
  );

  const fetchAttendance = useCallback(async () => {
    setLoadingAttendance(true);
    setAttendanceError(null);
    try {
      const res = await lmsFetch<{
        wsSupported: boolean;
        sessions: AttendanceSessionItem[];
        activities: AttendanceActivityItem[];
        userGroups?: CourseGroupItem[];
      }>('/api/lms/attendance');
      setAttendanceData(res);

      // Auto-populate Tutorial Occ for courses where Moodle returns the user's enrolled group
      if (Array.isArray(res.userGroups) && res.userGroups.length > 0 && state?.courses?.length) {
        setCourseOccMap((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const course of state.courses) {
            if (next[course.id]?.trim()) continue;
            const groups = res.userGroups!.filter((g) => g.courseId === course.moodleCourseId);
            if (groups.length === 0) continue;
            const preferred =
              groups.find((g) => /\b(occ|tut|tutorial|group|kumpulan)\b/i.test(g.name)) ||
              groups[0];
            if (preferred?.name) {
              next[course.id] = preferred.name;
              changed = true;
            }
          }
          if (changed && autoPrefsHydrated) {
            void writeStoredWebAttendanceData(activeUid, {
              sessionOverrides: webSessionOverrides,
              entries: attendanceEntries,
              courseOccMap: next,
              filterSessionsByOcc,
              sessionTypeOverrides,
              personalLectureAttendance,
              personalTutorialAttendance,
            });
          }
          return changed ? next : prev;
        });
      }
    } catch (err: any) {
      setAttendanceError(err?.message || t.requestFailedError(400));
    } finally {
      setLoadingAttendance(false);
    }
  }, [
    activeUid,
    attendanceEntries,
    autoPrefsHydrated,
    filterSessionsByOcc,
    lmsFetch,
    personalLectureAttendance,
    personalTutorialAttendance,
    sessionTypeOverrides,
    state?.courses,
    t,
    webSessionOverrides,
  ]);

  const handleSyncAttendanceNow = useCallback(async () => {
    setSyncingTrackerAttendance(true);
    setAttendanceError(null);
    try {
      const res = await lmsFetch<{
        wsSupported: boolean;
        sessions: AttendanceSessionItem[];
        activities: AttendanceActivityItem[];
        userGroups?: CourseGroupItem[];
        tracker?: {
          courses: AttendanceCourseItem[];
          records: AttendanceRecordItem[];
        };
      }>('/api/lms/attendance/sync', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setAttendanceData(res);

      if (Array.isArray(res.userGroups) && res.userGroups.length > 0 && state?.courses?.length) {
        setCourseOccMap((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const course of state.courses) {
            if (next[course.id]?.trim()) continue;
            const groups = res.userGroups!.filter((g) => g.courseId === course.moodleCourseId);
            if (groups.length === 0) continue;
            const preferred =
              groups.find((g) => /\b(occ|tut|tutorial|group|kumpulan)\b/i.test(g.name)) ||
              groups[0];
            if (preferred?.name) {
              next[course.id] = preferred.name;
              changed = true;
            }
          }
          if (changed && autoPrefsHydrated) {
            void writeStoredWebAttendanceData(activeUid, {
              sessionOverrides: webSessionOverrides,
              entries: attendanceEntries,
              courseOccMap: next,
              filterSessionsByOcc,
              sessionTypeOverrides,
              personalLectureAttendance,
              personalTutorialAttendance,
            });
          }
          return changed ? next : prev;
        });
      }

      if (res.tracker && Array.isArray(res.tracker.courses) && Array.isArray(res.tracker.records)) {
        await applySyncedTrackerSnapshot(res.tracker.courses, res.tracker.records);
      }

      const courseCount = res.tracker?.courses?.length ?? state?.courses?.length ?? 0;
      const sessionCount = res.sessions?.length ?? 0;
      showToast(
        language === 'en' ? 'Attendance synced with SPeCTRUM!' : 'Kehadiran disinkronkan dengan SPeCTRUM!',
        language === 'en'
          ? `${courseCount} courses · ${sessionCount} sessions updated`
          : `${courseCount} matkul · ${sessionCount} sesi diperbarui`,
        'sage'
      );
    } catch (err: any) {
      if (err?.expired && state?.connection) {
        const expiredState: LmsState = {
          ...state,
          connection: { ...state.connection, status: 'expired' },
        };
        setState(expiredState);
        void writeCachedLmsState(activeUid, expiredState);
      }
      const msg = err?.message || t.requestFailedError(400);
      setAttendanceError(msg);
      showToast(
        language === 'en' ? 'Attendance sync failed' : 'Sinkronisasi kehadiran gagal',
        msg,
        'error'
      );
    } finally {
      setSyncingTrackerAttendance(false);
    }
  }, [
    activeUid,
    applySyncedTrackerSnapshot,
    attendanceEntries,
    autoPrefsHydrated,
    filterSessionsByOcc,
    language,
    lmsFetch,
    personalLectureAttendance,
    personalTutorialAttendance,
    sessionTypeOverrides,
    showToast,
    state,
    t,
    webSessionOverrides,
  ]);

  const mirrorWebFillToTracker = useCallback(
    async (input: {
      moodleCourseId?: number | null;
      courseCode: string;
      courseName: string;
      sessionType: AttendanceSessionType;
      occ?: string | null;
      status: AttendanceStatusKey;
      sessionDate: string;
      note?: string;
      source?: 'spectrum' | 'manual';
      moodleSessionId?: number | null;
    }) => {
      try {
        const matched = attendanceCourses.find((c) => {
          if (c.sessionType !== input.sessionType) return false;
          if (input.moodleCourseId != null && c.moodleCourseId === input.moodleCourseId) return true;
          return c.courseCode.trim().toLowerCase() === input.courseCode.trim().toLowerCase();
        });
        const targetCourse =
          matched ||
          (await upsertAttendanceTrackerCourse({
            moodleCourseId: input.moodleCourseId ?? null,
            courseCode: input.courseCode,
            courseName: input.courseName || input.courseCode,
            sessionType: input.sessionType,
            occ: input.occ ?? null,
            totalRequiredClasses: 14,
            minThresholdPercent: 80,
            syncSource: 'manual',
          }));
        await logAttendanceTrackerRecord({
          attendanceCourseId: targetCourse.id,
          sessionDate: input.sessionDate.slice(0, 32),
          status: input.status,
          note: input.note || '',
          occ: input.occ ?? targetCourse.occ ?? null,
          source: input.source || 'manual',
          moodleSessionId: input.moodleSessionId ?? null,
        });
      } catch {
        // Non-blocking background sync into unified course tracker
      }
    },
    [attendanceCourses, logAttendanceTrackerRecord, upsertAttendanceTrackerCourse]
  );

  const fetchAcademicOverview = useCallback(async () => {
    setLoadingAcademic(true);
    setAcademicError(null);
    try {
      const res = await lmsFetch<{
        grades: GradeOverviewItem[];
        quizzes: QuizOverviewItem[];
        forums: CourseForumItem[];
      }>('/api/lms/academic-overview');
      setAcademicOverview(res);
      if (res.forums?.length && !newTopicForumId) {
        setNewTopicForumId(res.forums[0].id);
      }
    } catch (err: any) {
      setAcademicError(err?.message || t.requestFailedError(400));
    } finally {
      setLoadingAcademic(false);
    }
  }, [lmsFetch, newTopicForumId, t]);

  useEffect(() => {
    if (activeTab === 'attendance' && state?.connected && !attendanceData && !loadingAttendance) {
      void fetchAttendance();
    }
  }, [activeTab, state?.connected, attendanceData, loadingAttendance, fetchAttendance]);

  useEffect(() => {
    if (
      activeTab === 'attendance' &&
      state?.connected &&
      autoPrefsHydrated &&
      autoPrefs.autoEnabled &&
      !autoRunOnTabRef.current
    ) {
      autoRunOnTabRef.current = true;
      lastAutoBgRunRef.current = Date.now();
      void handleRunAutoAttendance({ silentIfNoOpen: true, scheduledOnly: true });
    }
  }, [activeTab, state?.connected, autoPrefsHydrated, autoPrefs.autoEnabled, handleRunAutoAttendance]);

  // 1s live countdown clock tick + 180s throttled background auto-attendance check
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      setClockTick(nowMs);
      if (!state?.connected || !autoPrefs.autoEnabled) return;
      if (nowMs - lastAutoBgRunRef.current < 180_000) return;
      lastAutoBgRunRef.current = nowMs;
      void handleRunAutoAttendance({ silentIfNoOpen: true, scheduledOnly: true });
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [state?.connected, autoPrefs.autoEnabled, handleRunAutoAttendance]);

  const fetchNotifications = useCallback(async () => {
    setLoadingNotifications(true);
    try {
      const res = await lmsFetch<{
        notifications: LmsNotificationItem[];
        unreadCount: number;
      }>('/api/lms/notifications');
      setNotifications(Array.isArray(res.notifications) ? res.notifications : []);
      setUnreadNotifCount(typeof res.unreadCount === 'number' ? res.unreadCount : 0);
    } catch {
      // ignore passive notification fetch errors
    } finally {
      setLoadingNotifications(false);
    }
  }, [lmsFetch]);

  const handleMarkNotificationRead = async (notificationId: number) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    );
    setUnreadNotifCount((prev) => Math.max(0, prev - 1));
    try {
      await lmsFetch('/api/lms/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ notificationId }),
      });
    } catch {
      // non-blocking
    }
  };

  const fetchCalendarData = useCallback(async () => {
    setLoadingCalendar(true);
    setCalendarError(null);
    try {
      const [calRes, schedRes] = await Promise.all([
        lmsFetch<{ events: LmsCalendarEventItem[] }>('/api/lms/calendar'),
        lmsFetch<{ schedules: AttendanceScheduleItem[] }>('/api/lms/attendance/schedules'),
      ]);
      const evs = Array.isArray(calRes.events) ? calRes.events : [];
      const scheds = Array.isArray(schedRes.schedules) ? schedRes.schedules : [];
      setCalendarEvents(evs);
      setAttendanceSchedules(scheds);
      setCalendarLoaded(true);
      if (stateRef.current?.connected) {
        syncCalendarCache(stateRef.current, { calendarEvents: evs, schedules: scheds });
      }
    } catch (err: any) {
      setCalendarError(err?.message || t.requestFailedError(400));
    } finally {
      setLoadingCalendar(false);
    }
  }, [lmsFetch, syncCalendarCache, t]);

  const fetchCourseGroups = useCallback(async () => {
    setLoadingGroups(true);
    setGroupsError(null);
    try {
      const res = await lmsFetch<{ groups: LmsCourseGroupDetail[] }>('/api/lms/groups');
      setCourseGroups(Array.isArray(res.groups) ? res.groups : []);
      setGroupsLoaded(true);
    } catch (err: any) {
      setGroupsError(err?.message || t.requestFailedError(400));
    } finally {
      setLoadingGroups(false);
    }
  }, [lmsFetch, t]);

  const handleToggleModuleCompletion = async (course: SyncedCourse, mod: CourseModule) => {
    const nextCompleted = !mod.completed;
    setTogglingCmid(mod.id);
    setCourseSections((prev) => ({
      ...prev,
      [course.id]: (prev[course.id] || []).map((sec) => ({
        ...sec,
        modules: sec.modules.map((m) =>
          m.id === mod.id ? { ...m, completed: nextCompleted } : m
        ),
      })),
    }));
    try {
      const res = await lmsFetch<{
        completed: boolean;
        reward?: RewardEvent | null;
      }>('/api/lms/courses/completion', {
        method: 'POST',
        body: JSON.stringify({
          cmid: mod.id,
          courseId: course.moodleCourseId,
          completed: nextCompleted,
        }),
      });
      if (res.reward) {
        triggerReward(
          res.reward,
          language === 'en' ? `Completed: ${mod.name}` : `Selesai: ${mod.name}`
        );
      }
    } catch (err: any) {
      setCourseSections((prev) => ({
        ...prev,
        [course.id]: (prev[course.id] || []).map((sec) => ({
          ...sec,
          modules: sec.modules.map((m) =>
            m.id === mod.id ? { ...m, completed: !nextCompleted } : m
          ),
        })),
      }));
      showToast(t.saveTaskErrToast, err?.message, 'error');
    } finally {
      setTogglingCmid(null);
    }
  };

  useEffect(() => {
    if (state?.connected) {
      void fetchNotifications();
    }
  }, [state?.connected, fetchNotifications]);

  useEffect(() => {
    if (
      (activeTab === 'grades' || activeTab === 'announcements') &&
      state?.connected &&
      !academicOverview &&
      !loadingAcademic
    ) {
      void fetchAcademicOverview();
    }
  }, [activeTab, state?.connected, academicOverview, loadingAcademic, fetchAcademicOverview]);

  useEffect(() => {
    if (activeTab === 'calendar' && state?.connected && !calendarLoaded && !loadingCalendar) {
      void fetchCalendarData();
    }
  }, [activeTab, state?.connected, calendarLoaded, loadingCalendar, fetchCalendarData]);

  useEffect(() => {
    if (activeTab === 'groups' && state?.connected && !groupsLoaded && !loadingGroups) {
      void fetchCourseGroups();
    }
  }, [activeTab, state?.connected, groupsLoaded, loadingGroups, fetchCourseGroups]);

  const focusSubmissionError = useCallback((message: string) => {
    setSubmissionError(message);
    window.requestAnimationFrame(() => {
      submissionErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, []);

  const handleOpenSubmissionModal = async (assign: SyncedAssignment) => {
    const assignId = resolveMoodleAssignId(assign);
    setSubmissionModalAssign(assign);
    setSubmissionInfo(null);
    setSubmissionText('');
    setSubmissionFile(null);
    setSubmissionError(null);
    if (!assignId) {
      setLoadingSubmission(false);
      focusSubmissionError(
        language === 'en'
          ? 'Assignment ID is unavailable. Click Sync Now and try again, or open the assignment directly in LMS.'
          : 'ID tugas LMS tidak tersedia. Tekan Sync Sekarang lalu coba lagi, atau buka tugas langsung di LMS.'
      );
      return;
    }
    setLoadingSubmission(true);
    try {
      const res = await lmsFetch<{ submission: AssignmentSubmissionInfo }>(
        `/api/lms/assignments/${assignId}/submission`
      );
      setSubmissionInfo(res.submission);
      setSubmissionText(res.submission?.onlineText || '');
      const liveStatus = String(res.submission?.status || 'new').toLowerCase();
      const liveGrading = String(res.submission?.gradingStatus || 'notgraded').toLowerCase();
      const liveDone =
        liveStatus === 'submitted' || liveGrading === 'graded' || Boolean(res.submission?.grade);
      setState((prev) => {
        if (!prev) return prev;
        const next: LmsState = {
          ...prev,
          assignments: prev.assignments.map((a) =>
            a.id === assign.id
              ? {
                  ...a,
                  submissionStatus: liveGrading === 'graded' ? 'graded' : liveStatus,
                  gradingStatus: liveGrading,
                  isCompleted: a.isCompleted || liveDone,
                }
              : a
          ),
        };
        if (next.stateless) writeCachedLmsState(activeUid, next);
        syncCalendarCache(next);
        return next;
      });
    } catch (err: any) {
      focusSubmissionError(err?.message || t.submitFailToast);
    } finally {
      setLoadingSubmission(false);
    }
  };

  const handleSubmitAssignmentToMoodle = async (finalize: boolean) => {
    if (!submissionModalAssign || submittingAssign) return;
    setSubmissionError(null);

    const assignId = resolveMoodleAssignId(submissionModalAssign);
    if (!assignId) {
      focusSubmissionError(
        language === 'en'
          ? 'Assignment ID is invalid. Please re-sync or use Open in LMS.'
          : 'ID tugas LMS tidak valid. Silakan Sync ulang atau gunakan Buka di LMS.'
      );
      return;
    }

    if (submissionInfo?.locked || (submissionInfo && !submissionInfo.canEdit && !submissionInfo.canSubmit)) {
      focusSubmissionError(
        language === 'en'
          ? 'This assignment is locked or already finalized in Moodle. Use Open in LMS to inspect details.'
          : 'Tugas ini sedang dikunci atau sudah dikumpulkan final di Moodle. Gunakan Buka di LMS untuk melihat detailnya.'
      );
      return;
    }

    const canSendText = submissionInfo?.allowOnlineText !== false;
    const trimmedText = canSendText ? submissionText.trim() : '';
    const hasExistingDraft = Boolean(
      submissionInfo &&
        (submissionInfo.onlineText.trim().length > 0 || submissionInfo.submittedFiles.length > 0)
    );

    if (!trimmedText && !submissionFile && !(finalize && hasExistingDraft)) {
      const msg =
        language === 'en'
          ? 'Enter an online text response or choose a file before submitting.'
          : 'Isi teks jawaban atau pilih file lampiran terlebih dahulu sebelum mengirim.';
      focusSubmissionError(msg);
      return;
    }

    if (submissionFile) {
      if (submissionFile.size === 0) {
        focusSubmissionError(
          language === 'en'
            ? 'Selected file is empty (0 bytes) and cannot be uploaded.'
            : 'File yang dipilih kosong (0 byte) sehingga tidak dapat diunggah.'
        );
        return;
      }
      if (submissionFile.size > MAX_DIRECT_SUBMISSION_BYTES) {
        focusSubmissionError(
          language === 'en'
            ? 'File exceeds 3 MB limit for direct submission. Please use Open in LMS for larger files.'
            : 'Ukuran file melebihi batas 3 MB untuk pengiriman langsung. Gunakan Buka di LMS untuk file lebih besar.'
        );
        return;
      }
    }

    setSubmittingAssign(true);
    try {
      let fileBase64: string | undefined;
      if (submissionFile) {
        fileBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(submissionFile);
        });
      }

      const res = await lmsFetch<{
        submitted: boolean;
        finalized: boolean;
        submission: AssignmentSubmissionInfo;
      }>(`/api/lms/assignments/${assignId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          onlineText: canSendText ? submissionText : undefined,
          fileBase64,
          fileName: submissionFile?.name,
          fileMime: submissionFile?.type || 'application/octet-stream',
          finalize,
        }),
      });

      setSubmissionInfo(res.submission);
      setSubmissionFile(null);
      if (typeof res.submission?.onlineText === 'string') {
        setSubmissionText(res.submission.onlineText);
      }
      const nextSubStatus = String(res.submission?.status || (finalize ? 'submitted' : 'draft'));
      const nextGradStatus = String(res.submission?.gradingStatus || 'notgraded');
      const isNowDone = nextSubStatus.toLowerCase() === 'submitted' || nextGradStatus.toLowerCase() === 'graded';
      setState((prev) => {
        if (!prev) return prev;
        const next: LmsState = {
          ...prev,
          assignments: prev.assignments.map((a) =>
            a.id === submissionModalAssign.id
              ? {
                  ...a,
                  submissionStatus: nextSubStatus,
                  gradingStatus: nextGradStatus,
                  isCompleted: a.isCompleted || isNowDone,
                }
              : a
          ),
        };
        if (next.stateless) writeCachedLmsState(activeUid, next);
        syncCalendarCache(next);
        return next;
      });
      const successTitle = finalize
        ? t.submitSuccessToast
        : language === 'en'
          ? 'Assignment draft saved to LMS!'
          : 'Draft tugas tersimpan di LMS!';
      showToast(successTitle, submissionModalAssign.title, 'sage');
    } catch (err: any) {
      const msg = err?.message || t.submitFailToast;
      focusSubmissionError(msg);
      showToast(t.submitFailToast, msg, 'error');
    } finally {
      setSubmittingAssign(false);
    }
  };

  const handleCreateStudyNoteFromTask = async (assign: SyncedAssignment) => {
    setCreatingNoteAssignId(assign.id);
    try {
      const matchedFolder = folders.find(
        (f) =>
          f.name.toLowerCase() === assign.courseShortname.toLowerCase() ||
          f.name.toLowerCase() === assign.courseFullname.toLowerCase()
      );
      const mdContent = [
        `# ${assign.title}`,
        '',
        `- **${assign.courseShortname}** · ${assign.courseFullname}`,
        `- ${t.dueLabel} ${formatDueDate(assign.dueDate, t)}`,
        '',
        assign.description ? `## Deskripsi\n${assign.description}` : '',
        '',
        '## Catatan & Poin Jawaban',
        '- ',
      ]
        .filter(Boolean)
        .join('\n');
      const created = await createQuickNote(
        `${assign.courseShortname}: ${assign.title}`,
        mdContent,
        matchedFolder?.id || null
      );
      if (created) {
        navigate(`/viewer/${created.id}`);
      }
    } finally {
      setCreatingNoteAssignId(null);
    }
  };

  const persistWebAttendance = useCallback(
    (
      nextOverrides: Record<string, WebSessionOverride>,
      nextEntries: AttendanceEntryRecord[],
      nextCourseOccMap: Record<string, string> = courseOccMap,
      nextFilterByOcc: boolean = filterSessionsByOcc,
      nextSessionTypeOverrides: Record<string, AttendanceSessionType> = sessionTypeOverrides,
      nextLectureMap: Record<string, PersonalCourseAttendance> = personalLectureAttendance,
      nextTutorialMap: Record<string, PersonalCourseAttendance> = personalTutorialAttendance
    ) => {
      void writeStoredWebAttendanceData(activeUid, {
        sessionOverrides: nextOverrides,
        entries: nextEntries,
        courseOccMap: nextCourseOccMap,
        filterSessionsByOcc: nextFilterByOcc,
        sessionTypeOverrides: nextSessionTypeOverrides,
        personalLectureAttendance: nextLectureMap,
        personalTutorialAttendance: nextTutorialMap,
      });
    },
    [
      activeUid,
      courseOccMap,
      filterSessionsByOcc,
      personalLectureAttendance,
      personalTutorialAttendance,
      sessionTypeOverrides,
    ]
  );

  const handleSwitchMoodleItemType = useCallback(
    (itemKey: string, nextType: AttendanceSessionType) => {
      setSessionTypeOverrides((prev) => {
        const next = { ...prev, [itemKey]: nextType };
        persistWebAttendance(
          webSessionOverrides,
          attendanceEntries,
          courseOccMap,
          filterSessionsByOcc,
          next,
          personalLectureAttendance,
          personalTutorialAttendance
        );
        return next;
      });
      showToast(
        nextType === 'lecture'
          ? language === 'en'
            ? 'Moved to Lecture Attendance'
            : 'Dipindahkan ke Absen Lecture'
          : language === 'en'
            ? 'Moved to Tutorial Attendance'
            : 'Dipindahkan ke Absen Tutorial',
        undefined,
        'sage'
      );
    },
    [
      attendanceEntries,
      courseOccMap,
      filterSessionsByOcc,
      language,
      persistWebAttendance,
      personalLectureAttendance,
      personalTutorialAttendance,
      showToast,
      webSessionOverrides,
    ]
  );

  const handleUpdateCourseOcc = useCallback(
    (courseId: string, nextOcc: string) => {
      setCourseOccMap((prev) => {
        const next = { ...prev, [courseId]: nextOcc };
        if (!nextOcc.trim()) {
          delete next[courseId];
        }
        persistWebAttendance(webSessionOverrides, attendanceEntries, next, filterSessionsByOcc);
        return next;
      });
      const firstVisibleCourseId = (state?.courses || []).find(
        (c) => showHiddenCourses || !c.isHidden
      )?.id;
      if (courseId === (manualLogCourseId || firstVisibleCourseId)) {
        setManualLogOcc(nextOcc);
      }
    },
    [
      attendanceEntries,
      filterSessionsByOcc,
      manualLogCourseId,
      persistWebAttendance,
      showHiddenCourses,
      state?.courses,
      webSessionOverrides,
    ]
  );

  const handleToggleFilterByOcc = useCallback(
    (nextVal: boolean) => {
      setFilterSessionsByOcc(nextVal);
      persistWebAttendance(webSessionOverrides, attendanceEntries, courseOccMap, nextVal);
    },
    [attendanceEntries, courseOccMap, persistWebAttendance, webSessionOverrides]
  );

  const applyTypedAttendanceDelta = useCallback(
    (
      changes: Array<{
        spaceType: AttendanceSessionType;
        courseId: string;
        field: keyof PersonalCourseAttendance | 'reset';
        delta?: number;
        setCounts?: PersonalCourseAttendance;
      }>,
      overrideOverrides: Record<string, WebSessionOverride> = webSessionOverrides,
      overrideEntries: AttendanceEntryRecord[] = attendanceEntries
    ) => {
      const nextLec: Record<string, PersonalCourseAttendance> = { ...personalLectureAttendance };
      const nextTut: Record<string, PersonalCourseAttendance> = { ...personalTutorialAttendance };

      for (const ch of changes) {
        const targetMap = ch.spaceType === 'tutorial' ? nextTut : nextLec;
        if (ch.setCounts) {
          targetMap[ch.courseId] = { ...ch.setCounts };
          continue;
        }
        const curr = targetMap[ch.courseId] || emptyCourseAttendance();
        if (ch.field === 'reset') {
          targetMap[ch.courseId] = emptyCourseAttendance();
        } else {
          const step = ch.delta ?? 1;
          targetMap[ch.courseId] = {
            ...curr,
            [ch.field]: Math.max(0, curr[ch.field] + step),
          };
        }
      }

      const nextMerged = mergePersonalAttendanceMaps(nextLec, nextTut);
      setPersonalLectureAttendance(nextLec);
      setPersonalTutorialAttendance(nextTut);
      setPersonalAttendance(nextMerged);
      writePersonalAttendance(activeUid, nextMerged);
      persistWebAttendance(
        overrideOverrides,
        overrideEntries,
        courseOccMap,
        filterSessionsByOcc,
        sessionTypeOverrides,
        nextLec,
        nextTut
      );
    },
    [
      activeUid,
      attendanceEntries,
      courseOccMap,
      filterSessionsByOcc,
      persistWebAttendance,
      personalLectureAttendance,
      personalTutorialAttendance,
      sessionTypeOverrides,
      webSessionOverrides,
    ]
  );

  const upsertSessionWebRecord = useCallback(
    (params: {
      session: AttendanceSessionItem;
      statusKey: AttendanceStatusKey;
      statusLabel: string;
      statusAcronym: string;
      note?: string;
      source: 'moodle' | 'web';
      spaceType?: AttendanceSessionType;
    }) => {
      const { session, statusKey, statusLabel, statusAcronym, note, source, spaceType } = params;
      const key = String(session.sessionId);
      const prevOverride = webSessionOverrides[key];
      const hadMoodleStatus = Boolean(session.statusLabel);
      const prevStatusKey: AttendanceStatusKey | null = prevOverride
        ? prevOverride.statusKey
        : hadMoodleStatus && autoPrefs.recordedSessionIds.includes(session.sessionId)
          ? mapAcronymOrLabelToStatusKey(session.statusAcronym, session.statusLabel)
          : null;

      const resolvedSessionType = spaceType || getEffectiveSessionType(session);
      const prevSessionType: AttendanceSessionType =
        prevOverride?.sessionType || resolvedSessionType;

      const courseKey = `scourse_${session.courseId}`;
      const matchedCourse = state?.courses.find(
        (c) =>
          c.moodleCourseId === session.courseId ||
          c.shortname.toLowerCase() === session.courseShortname.toLowerCase()
      );
      const resolvedCourseId = matchedCourse?.id || courseKey;
      const resolvedOcc =
        resolvedSessionType === 'tutorial'
          ? session.groupName?.trim() || courseOccMap[resolvedCourseId]?.trim() || undefined
          : session.groupName?.trim() || undefined;

      const nowIso = new Date().toISOString();
      const nextOverrides: Record<string, WebSessionOverride> = {
        ...webSessionOverrides,
        [key]: {
          statusKey,
          statusLabel,
          statusAcronym,
          sessionType: resolvedSessionType,
          occ: resolvedOcc,
          note: note?.trim() || undefined,
          source,
          updatedAt: nowIso,
        },
      };

      const existingEntryIdx = attendanceEntries.findIndex(
        (e) => e.moodleSessionId === session.sessionId
      );
      let nextEntries: AttendanceEntryRecord[];
      if (existingEntryIdx >= 0) {
        nextEntries = attendanceEntries.map((e, idx) =>
          idx === existingEntryIdx
            ? {
                ...e,
                sessionType: resolvedSessionType,
                occ: resolvedOcc ?? e.occ,
                status: statusKey,
                note: note?.trim() ?? e.note,
                source,
                updatedAt: nowIso,
              }
            : e
        );
      } else {
        const entry: AttendanceEntryRecord = {
          id: `att_sess_${session.sessionId}_${Date.now()}`,
          courseId: resolvedCourseId,
          courseShortname: session.courseShortname,
          sessionType: resolvedSessionType,
          occ: resolvedOcc,
          date: toLocalDateTimeInput(session.sessionDate),
          status: statusKey,
          note: note?.trim() || session.description || '',
          source,
          moodleSessionId: session.sessionId,
          updatedAt: nowIso,
        };
        nextEntries = [entry, ...attendanceEntries];
      }

      const deltas: Array<{
        spaceType: AttendanceSessionType;
        courseId: string;
        field: keyof PersonalCourseAttendance;
        delta: number;
      }> = [];
      if (prevStatusKey) {
        deltas.push({
          spaceType: prevSessionType,
          courseId: resolvedCourseId,
          field: prevStatusKey,
          delta: -1,
        });
      }
      deltas.push({
        spaceType: resolvedSessionType,
        courseId: resolvedCourseId,
        field: statusKey,
        delta: 1,
      });

      setWebSessionOverrides(nextOverrides);
      setAttendanceEntries(nextEntries);
      applyTypedAttendanceDelta(deltas, nextOverrides, nextEntries);
    },
    [
      applyTypedAttendanceDelta,
      attendanceEntries,
      autoPrefs.recordedSessionIds,
      courseOccMap,
      getEffectiveSessionType,
      state?.courses,
      webSessionOverrides,
    ]
  );

  const handleSaveSessionWebOnly = (
    session: AttendanceSessionItem,
    spaceType?: AttendanceSessionType
  ) => {
    const selectedMoodleId =
      selectedSessionStatus[session.sessionId] ??
      session.statusId ??
      session.statuses[0]?.id;
    const matchedMoodleOpt =
      session.statuses.find((s) => s.id === selectedMoodleId) || null;
    const statusKey: AttendanceStatusKey =
      sessionFallbackKey[session.sessionId] ??
      (matchedMoodleOpt
        ? mapAcronymOrLabelToStatusKey(matchedMoodleOpt.acronym, matchedMoodleOpt.description)
        : 'present');
    const meta = getWebStatusMeta(statusKey, language === 'en');
    upsertSessionWebRecord({
      session,
      statusKey,
      statusLabel: matchedMoodleOpt?.description || meta.label,
      statusAcronym: matchedMoodleOpt?.acronym || meta.acronym,
      note: sessionNotes[session.sessionId],
      source: 'web',
      spaceType,
    });
    setSessionErrors((prev) => {
      const next = { ...prev };
      delete next[session.sessionId];
      return next;
    });
    const resolvedSpace = spaceType || getEffectiveSessionType(session);
    const matchedCourse = state?.courses.find(
      (c) =>
        c.moodleCourseId === session.courseId ||
        c.shortname.toLowerCase() === session.courseShortname.toLowerCase()
    );
    void mirrorWebFillToTracker({
      moodleCourseId: session.courseId,
      courseCode: session.courseShortname,
      courseName: matchedCourse?.fullname || session.courseShortname,
      sessionType: resolvedSpace,
      occ: session.groupName || (matchedCourse ? courseOccMap[matchedCourse.id] : undefined) || null,
      status: statusKey,
      sessionDate: session.sessionDate || new Date().toISOString(),
      note: sessionNotes[session.sessionId] || session.description || session.activityName,
      source: 'manual',
      moodleSessionId: session.sessionId,
    });
    setEditingSessionId(null);
    showToast(
      language === 'en' ? 'Attendance saved in web!' : 'Presensi disimpan di web!',
      `${session.courseShortname} · ${matchedMoodleOpt?.description || meta.label}`,
      'sage'
    );
  };

  const handleSubmitMoodleAttendance = async (session: AttendanceSessionItem) => {
    const statusId =
      selectedSessionStatus[session.sessionId] || session.statusId || session.statuses[0]?.id;
    if (!statusId) {
      handleSaveSessionWebOnly(session);
      return;
    }
    setSubmittingSessionId(session.sessionId);
    setSessionErrors((prev) => {
      const next = { ...prev };
      delete next[session.sessionId];
      return next;
    });
    try {
      await lmsFetch('/api/lms/attendance/submit', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: session.sessionId,
          statusId,
          password: sessionPassword[session.sessionId] || undefined,
        }),
      });
      const chosenStatus = session.statuses.find((s) => s.id === statusId);
      const statusKey = mapAcronymOrLabelToStatusKey(
        chosenStatus?.acronym,
        chosenStatus?.description
      );
      setAttendanceData((prev) =>
        prev
          ? {
              ...prev,
              sessions: prev.sessions.map((s) =>
                s.sessionId === session.sessionId
                  ? {
                      ...s,
                      statusId,
                      canTakeAttendance: false,
                      statusLabel: chosenStatus?.description || t.attendanceRecordedBadge,
                      statusAcronym: chosenStatus?.acronym || 'H',
                    }
                  : s
              ),
            }
          : prev
      );
      upsertSessionWebRecord({
        session,
        statusKey,
        statusLabel: chosenStatus?.description || t.attendanceRecordedBadge,
        statusAcronym: chosenStatus?.acronym || 'H',
        note: sessionNotes[session.sessionId],
        source: 'moodle',
      });
      const matchedCourse = state?.courses.find(
        (c) =>
          c.moodleCourseId === session.courseId ||
          c.shortname.toLowerCase() === session.courseShortname.toLowerCase()
      );
      void mirrorWebFillToTracker({
        moodleCourseId: session.courseId,
        courseCode: session.courseShortname,
        courseName: matchedCourse?.fullname || session.courseShortname,
        sessionType: getEffectiveSessionType(session),
        occ: session.groupName || (matchedCourse ? courseOccMap[matchedCourse.id] : undefined) || null,
        status: statusKey,
        sessionDate: session.sessionDate || new Date().toISOString(),
        note: sessionNotes[session.sessionId] || session.description || session.activityName,
        source: 'spectrum',
        moodleSessionId: session.sessionId,
      });
      setEditingSessionId(null);
      showToast(t.attendanceSuccessToast, session.courseShortname, 'sage');
    } catch (err: any) {
      const msg = err?.message || t.attendanceFallbackHint;
      const blockedByCampus =
        /accessexception|permission|capability|membatasi|dibatasi|403/i.test(msg);
      setSessionErrors((prev) => ({
        ...prev,
        [session.sessionId]: { message: msg, blockedByCampus },
      }));
      showToast(
        language === 'en' ? 'Moodle API rejected check-in' : 'Presensi ke Moodle ditolak',
        msg,
        'error'
      );
    } finally {
      setSubmittingSessionId(null);
    }
  };

  const getCourseAttendanceFillState = useCallback(
    (
      spaceType: AttendanceSessionType,
      courseMatch: {
        id?: string;
        moodleCourseId?: number;
        shortname: string;
      },
      targetDateTime?: string,
      targetOcc?: string
    ) => {
      const shortLower = courseMatch.shortname.toLowerCase();
      const todayYmd = toLocalDateTimeInput().slice(0, 10);
      const targetYmd = (targetDateTime || toLocalDateTimeInput()).slice(0, 10);
      const cleanTargetOcc = (targetOcc || '').trim();

      const matchingEntries = attendanceEntries.filter(
        (e) =>
          resolveEntrySessionType(e) === spaceType &&
          ((courseMatch.id && e.courseId === courseMatch.id) ||
            e.courseShortname.toLowerCase() === shortLower)
      );

      const matchedSessionIds = new Set<number>();
      for (const e of matchingEntries) {
        if (e.moodleSessionId) matchedSessionIds.add(e.moodleSessionId);
      }

      type RecordItem = {
        statusKey: AttendanceStatusKey;
        statusLabel: string;
        source: 'moodle' | 'web';
        ymd: string;
        occ?: string;
        note?: string;
        sortTime: string;
      };

      const recordedSessions: RecordItem[] = [];
      for (const s of attendanceData?.sessions || []) {
        if (matchedSessionIds.has(s.sessionId)) continue;
        if (getEffectiveSessionType(s) !== spaceType) continue;
        const sameCourse =
          (courseMatch.moodleCourseId && s.courseId === courseMatch.moodleCourseId) ||
          s.courseShortname.toLowerCase() === shortLower;
        if (!sameCourse) continue;
        const ov = webSessionOverrides[String(s.sessionId)];
        const statusLabel = ov?.statusLabel || s.statusLabel;
        if (!statusLabel) continue;
        const statusKey: AttendanceStatusKey =
          ov?.statusKey ||
          mapAcronymOrLabelToStatusKey(s.statusAcronym, s.statusLabel);
        recordedSessions.push({
          statusKey,
          statusLabel,
          source: ov?.source || 'moodle',
          ymd: toLocalDateTimeInput(s.sessionDate).slice(0, 10),
          occ: ov?.occ || s.groupName || undefined,
          note: ov?.note || s.description || undefined,
          sortTime: ov?.updatedAt || s.sessionDate,
        });
      }

      const allRecords: RecordItem[] = [
        ...matchingEntries.map((e) => {
          const meta = getWebStatusMeta(e.status, language === 'en');
          return {
            statusKey: e.status,
            statusLabel: meta.label,
            source: e.source,
            ymd: (e.date || '').slice(0, 10),
            occ: e.occ,
            note: e.note,
            sortTime: e.updatedAt || e.date || '',
          };
        }),
        ...recordedSessions,
      ].sort((a, b) => b.sortTime.localeCompare(a.sortTime));

      const matchesOccIfApplicable = (r: RecordItem) => {
        if (spaceType !== 'tutorial' || !cleanTargetOcc || !r.occ) return true;
        return doesOccMatchTarget(r.occ, cleanTargetOcc);
      };

      const todayMatches = allRecords.filter(
        (r) => r.ymd === todayYmd && matchesOccIfApplicable(r)
      );
      const dateMatches = allRecords.filter(
        (r) => r.ymd === targetYmd && matchesOccIfApplicable(r)
      );

      return {
        latest: allRecords[0] || null,
        totalCount: allRecords.length,
        todayMatches,
        dateMatches,
      };
    },
    [
      attendanceData?.sessions,
      attendanceEntries,
      getEffectiveSessionType,
      language,
      webSessionOverrides,
    ]
  );

  const handleAdjustTypedAttendance = (
    spaceType: AttendanceSessionType,
    courseKey: string,
    field: keyof PersonalCourseAttendance | 'reset',
    delta = 1
  ) => {
    applyTypedAttendanceDelta([{ spaceType, courseId: courseKey, field, delta }]);
  };

  const handleQuickLogTypedWithOcc = (spaceType: AttendanceSessionType, course: SyncedCourse) => {
    const occVal = spaceType === 'tutorial' ? courseOccMap[course.id]?.trim() || undefined : undefined;
    const todayDateTime = toLocalDateTimeInput();
    const fillState = getCourseAttendanceFillState(spaceType, course, todayDateTime, occVal);
    const quickDupKey = `quick::${spaceType}::${course.id}::${todayDateTime.slice(0, 10)}::${occVal || ''}`;
    if (fillState.todayMatches.length > 0 && confirmDuplicateFillKey !== quickDupKey) {
      setConfirmDuplicateFillKey(quickDupKey);
      showToast(
        language === 'en'
          ? `Warning: ${course.shortname} attendance already filled today (${fillState.todayMatches[0].statusLabel})`
          : `Peringatan: Presensi ${course.shortname} hari ini sudah diisi (${fillState.todayMatches[0].statusLabel})`,
        language === 'en'
          ? 'Click "+1" again if you want to record another entry.'
          : 'Klik "+1" sekali lagi jika tetap ingin menambah presensi.',
        'pink'
      );
      return;
    }
    setConfirmDuplicateFillKey(null);
    const entry: AttendanceEntryRecord = {
      id: `att_quick_${spaceType}_${course.id}_${Date.now()}`,
      courseId: course.id,
      courseShortname: course.shortname,
      sessionType: spaceType,
      occ: occVal,
      date: todayDateTime,
      status: 'present',
      note:
        spaceType === 'lecture'
          ? language === 'en'
            ? 'Lecture'
            : 'Lecture / Kuliah'
          : occVal || 'Tutorial',
      source: 'web',
      updatedAt: new Date().toISOString(),
    };
    const nextEntries = [entry, ...attendanceEntries];
    setAttendanceEntries(nextEntries);
    applyTypedAttendanceDelta(
      [{ spaceType, courseId: course.id, field: 'present', delta: 1 }],
      webSessionOverrides,
      nextEntries
    );
  };

  const handleSaveTypedCourseEditCounts = (
    spaceType: AttendanceSessionType,
    courseId: string
  ) => {
    const sanitized: PersonalCourseAttendance = {
      present: Math.max(0, Math.floor(Number(courseEditCounts.present) || 0)),
      late: Math.max(0, Math.floor(Number(courseEditCounts.late) || 0)),
      excused: Math.max(0, Math.floor(Number(courseEditCounts.excused) || 0)),
      absent: Math.max(0, Math.floor(Number(courseEditCounts.absent) || 0)),
    };
    applyTypedAttendanceDelta([
      { spaceType, courseId, field: 'present', setCounts: sanitized },
    ]);
    setEditingCourseId(null);
    showToast(
      language === 'en' ? 'Attendance counts updated!' : 'Rekap kehadiran diperbarui!',
      undefined,
      'sage'
    );
  };

  const handleSaveActivityWebAttendance = (
    act: AttendanceActivityItem,
    targetSpaceType?: AttendanceSessionType
  ) => {
    const matchedCourse = state?.courses.find(
      (c) =>
        c.moodleCourseId === act.courseId ||
        c.shortname.toLowerCase() === act.courseShortname.toLowerCase()
    );
    const courseId = matchedCourse?.id || `scourse_${act.courseId}`;
    const resolvedType = targetSpaceType || getEffectiveActivityType(act);
    const resolvedOcc =
      resolvedType === 'tutorial'
        ? activityDraftOcc.trim() || act.groupName?.trim() || courseOccMap[courseId]?.trim() || undefined
        : activityDraftOcc.trim() || act.groupName?.trim() || undefined;
    const effectiveDate = activityDraftDate || toLocalDateTimeInput();
    const fillState = getCourseAttendanceFillState(
      resolvedType,
      { id: courseId, moodleCourseId: act.courseId, shortname: act.courseShortname },
      effectiveDate,
      resolvedOcc
    );
    const dupKey = `act::${resolvedType}::${act.instanceId}::${effectiveDate.slice(0, 10)}::${resolvedOcc || ''}`;
    if (fillState.dateMatches.length > 0 && confirmDuplicateFillKey !== dupKey) {
      setConfirmDuplicateFillKey(dupKey);
      showToast(
        language === 'en'
          ? `Warning: Attendance already filled (${fillState.dateMatches[0].statusLabel})`
          : `Peringatan: Presensi sudah diisi (${fillState.dateMatches[0].statusLabel})`,
        language === 'en'
          ? 'Click "Save Anyway" to record another entry.'
          : 'Klik "Tetap Simpan" untuk mencatat lagi.',
        'pink'
      );
      return;
    }
    setConfirmDuplicateFillKey(null);
    const entry: AttendanceEntryRecord = {
      id: `att_act_${act.instanceId}_${Date.now()}`,
      courseId,
      courseShortname: act.courseShortname,
      sessionType: resolvedType,
      occ: resolvedOcc,
      date: effectiveDate,
      status: activityDraftStatus,
      note: activityDraftNote.trim() || act.name,
      source: 'web',
      updatedAt: new Date().toISOString(),
    };
    const nextEntries = [entry, ...attendanceEntries];
    setAttendanceEntries(nextEntries);
    applyTypedAttendanceDelta(
      [{ spaceType: resolvedType, courseId, field: activityDraftStatus, delta: 1 }],
      webSessionOverrides,
      nextEntries
    );
    void mirrorWebFillToTracker({
      moodleCourseId: act.courseId,
      courseCode: act.courseShortname,
      courseName: matchedCourse?.fullname || act.courseShortname,
      sessionType: resolvedType,
      occ: resolvedOcc || null,
      status: activityDraftStatus,
      sessionDate: effectiveDate,
      note: entry.note,
      source: 'manual',
    });
    setEditingActivityId(null);
    setActivityDraftNote('');
    showToast(
      language === 'en' ? 'Attendance recorded in web!' : 'Presensi dicatat di web!',
      resolvedOcc ? `${act.courseShortname} · ${resolvedOcc}` : act.courseShortname,
      'sage'
    );
  };

  const handleSaveCourseWebAttendance = (
    course: SyncedCourse,
    spaceType: AttendanceSessionType
  ) => {
    const resolvedOcc =
      spaceType === 'tutorial'
        ? activityDraftOcc.trim() || courseOccMap[course.id]?.trim() || undefined
        : activityDraftOcc.trim() || undefined;
    const effectiveDate = activityDraftDate || toLocalDateTimeInput();
    const fillState = getCourseAttendanceFillState(spaceType, course, effectiveDate, resolvedOcc);
    const dupKey = `course::${editingActivityId || course.id}::${effectiveDate.slice(0, 10)}::${resolvedOcc || ''}`;
    if (fillState.dateMatches.length > 0 && confirmDuplicateFillKey !== dupKey) {
      setConfirmDuplicateFillKey(dupKey);
      showToast(
        language === 'en'
          ? `Warning: ${course.shortname} attendance already filled (${fillState.dateMatches[0].statusLabel})`
          : `Peringatan: Presensi ${course.shortname} sudah diisi (${fillState.dateMatches[0].statusLabel})`,
        language === 'en'
          ? 'Click "Save Anyway" to record another entry.'
          : 'Klik "Tetap Simpan" untuk mencatat lagi.',
        'pink'
      );
      return;
    }
    setConfirmDuplicateFillKey(null);
    const entry: AttendanceEntryRecord = {
      id: `att_course_${spaceType}_${course.id}_${Date.now()}`,
      courseId: course.id,
      courseShortname: course.shortname,
      sessionType: spaceType,
      occ: resolvedOcc,
      date: effectiveDate,
      status: activityDraftStatus,
      note:
        activityDraftNote.trim() ||
        (spaceType === 'tutorial' ? 'Tutorial' : 'Lecture'),
      source: 'web',
      updatedAt: new Date().toISOString(),
    };
    const nextEntries = [entry, ...attendanceEntries];
    setAttendanceEntries(nextEntries);
    applyTypedAttendanceDelta(
      [{ spaceType, courseId: course.id, field: activityDraftStatus, delta: 1 }],
      webSessionOverrides,
      nextEntries
    );
    void mirrorWebFillToTracker({
      moodleCourseId: course.moodleCourseId,
      courseCode: course.shortname,
      courseName: course.fullname || course.shortname,
      sessionType: spaceType,
      occ: resolvedOcc || null,
      status: activityDraftStatus,
      sessionDate: effectiveDate,
      note: entry.note,
      source: 'manual',
    });
    setEditingActivityId(null);
    setActivityDraftNote('');
    showToast(
      language === 'en' ? 'Attendance recorded in web!' : 'Presensi dicatat di web!',
      resolvedOcc ? `${course.shortname} · ${resolvedOcc}` : course.shortname,
      'sage'
    );
  };

  const handleSaveEditedEntry = (entry: AttendanceEntryRecord) => {
    const oldType = resolveEntrySessionType(entry);
    const nextType = entryEditDraft.sessionType;
    const nextOcc = entryEditDraft.occ.trim() || undefined;
    const nextEntries = attendanceEntries.map((item) =>
      item.id === entry.id
        ? {
            ...item,
            sessionType: nextType,
            occ: nextOcc,
            status: entryEditDraft.status,
            date: entryEditDraft.date || item.date,
            note: entryEditDraft.note.trim(),
            updatedAt: new Date().toISOString(),
          }
        : item
    );
    setAttendanceEntries(nextEntries);
    if (entry.status !== entryEditDraft.status || oldType !== nextType) {
      applyTypedAttendanceDelta(
        [
          { spaceType: oldType, courseId: entry.courseId, field: entry.status, delta: -1 },
          {
            spaceType: nextType,
            courseId: entry.courseId,
            field: entryEditDraft.status,
            delta: 1,
          },
        ],
        webSessionOverrides,
        nextEntries
      );
    } else {
      persistWebAttendance(webSessionOverrides, nextEntries);
    }
    setEditingEntryId(null);
    showToast(
      language === 'en' ? 'Attendance entry updated!' : 'Catatan presensi diperbarui!',
      entry.courseShortname,
      'sage'
    );
  };

  const handleDeleteEntry = (entry: AttendanceEntryRecord) => {
    const nextEntries = attendanceEntries.filter((item) => item.id !== entry.id);
    const entryType = resolveEntrySessionType(entry);
    setAttendanceEntries(nextEntries);
    applyTypedAttendanceDelta(
      [{ spaceType: entryType, courseId: entry.courseId, field: entry.status, delta: -1 }],
      webSessionOverrides,
      nextEntries
    );
    if (editingEntryId === entry.id) {
      setEditingEntryId(null);
    }
  };

  const handleToggleAutoCourse = (moodleCourseId: number) => {
    setAutoPrefs((prev) => {
      const exists = prev.selectedCourseIds.includes(moodleCourseId);
      const nextIds = exists
        ? prev.selectedCourseIds.filter((id) => id !== moodleCourseId)
        : [...prev.selectedCourseIds, moodleCourseId];
      const next = { ...prev, selectedCourseIds: nextIds };
      writeAutoAttendPrefs(activeUid, next);
      return next;
    });
  };

  const handleSelectAllAutoCourses = (selectAll: boolean) => {
    setAutoPrefs((prev) => {
      const next = {
        ...prev,
        selectedCourseIds: selectAll ? visibleCourses.map((c) => c.moodleCourseId) : [],
      };
      writeAutoAttendPrefs(activeUid, next);
      return next;
    });
  };

  const handleAddAutoRule = () => {
    const defaultCourse =
      selectedCourseObj ?? visibleCourses[0] ?? state?.courses[0];
    if (!defaultCourse) return;
    const newRule: AutoAttendScheduleRule = {
      id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      moodleCourseId: defaultCourse.moodleCourseId,
      enabled: true,
      dayOfWeek: -1,
      startTime: '08:00',
      endTime: '10:00',
      useTimeWindow: true,
      password: '',
      tutorialOcc: courseOccMap[defaultCourse.id] || '',
      sessionType: attendanceSpace === 'both' ? 'all' : attendanceSpace,
      role: autoPrefs.preferredRole,
    };
    setAutoPrefs((prev) => {
      const selectedCourseIds = prev.selectedCourseIds.includes(defaultCourse.moodleCourseId)
        ? prev.selectedCourseIds
        : [...prev.selectedCourseIds, defaultCourse.moodleCourseId];
      const next = {
        ...prev,
        selectedCourseIds,
        rules: [...prev.rules, newRule],
      };
      writeAutoAttendPrefs(activeUid, next);
      return next;
    });
  };

  const handleUpdateAutoRule = (ruleId: string, patch: Partial<AutoAttendScheduleRule>) => {
    setAutoPrefs((prev) => {
      const next = {
        ...prev,
        rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
      };
      writeAutoAttendPrefs(activeUid, next);
      return next;
    });
  };

  const handleDeleteAutoRule = (ruleId: string) => {
    setAutoPrefs((prev) => {
      const next = {
        ...prev,
        rules: prev.rules.filter((r) => r.id !== ruleId),
      };
      writeAutoAttendPrefs(activeUid, next);
      return next;
    });
  };

  const handleManualTypedAttendanceLog = (
    e: React.FormEvent,
    spaceType: AttendanceSessionType
  ) => {
    e.preventDefault();
    const fallbackCourseId = visibleCourses[0]?.id || state?.courses[0]?.id || '';
    if (spaceType === 'lecture') {
      const targetId =
        lectureManualDraft.courseId || filteredCourses[0]?.id || fallbackCourseId;
      if (!targetId) return;
      const course = (state?.courses || []).find((c) => c.id === targetId);
      const resolvedOcc = lectureManualDraft.occ.trim() || undefined;
      const effectiveDate = lectureManualDraft.date || toLocalDateTimeInput();
      const fillState = getCourseAttendanceFillState(
        'lecture',
        {
          id: targetId,
          moodleCourseId: course?.moodleCourseId,
          shortname: course?.shortname || targetId,
        },
        effectiveDate,
        resolvedOcc
      );
      const manualLecKey = `manual::lecture::${targetId}::${effectiveDate.slice(0, 10)}::${resolvedOcc || ''}`;
      if (fillState.dateMatches.length > 0 && confirmDuplicateFillKey !== manualLecKey) {
        setConfirmDuplicateFillKey(manualLecKey);
        showToast(
          language === 'en'
            ? `Warning: ${course?.shortname || targetId} attendance already filled (${fillState.dateMatches[0].statusLabel})`
            : `Peringatan: Presensi ${course?.shortname || targetId} sudah diisi (${fillState.dateMatches[0].statusLabel})`,
          language === 'en'
            ? 'Click "Save Anyway" to record another entry.'
            : 'Klik "Tetap Simpan" untuk mencatat lagi.',
          'pink'
        );
        return;
      }
      setConfirmDuplicateFillKey(null);
      const entry: AttendanceEntryRecord = {
        id: `att_lec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        courseId: targetId,
        courseShortname: course?.shortname || targetId,
        sessionType: 'lecture',
        occ: resolvedOcc,
        date: effectiveDate,
        status: lectureManualDraft.status,
        note:
          lectureManualDraft.note.trim() ||
          (language === 'en' ? 'Lecture' : 'Lecture / Kuliah'),
        source: 'web',
        updatedAt: new Date().toISOString(),
      };
      const nextEntries = [entry, ...attendanceEntries];
      setAttendanceEntries(nextEntries);
      applyTypedAttendanceDelta(
        [{ spaceType: 'lecture', courseId: targetId, field: lectureManualDraft.status, delta: 1 }],
        webSessionOverrides,
        nextEntries
      );
      setLectureManualDraft((prev) => ({ ...prev, note: '' }));
      showToast(
        t.manualEntrySavedToast,
        `${course?.shortname || ''} · Lecture`,
        'sage'
      );
      return;
    }

    const targetId =
      manualLogCourseId && filteredCourses.some((c) => c.id === manualLogCourseId)
        ? manualLogCourseId
        : filteredCourses[0]?.id || fallbackCourseId;
    if (!targetId) return;
    const course = (state?.courses || []).find((c) => c.id === targetId);
    const resolvedOcc =
      (manualLogOccEdited ? manualLogOcc : manualLogOcc || courseOccMap[targetId] || '').trim() ||
      undefined;
    const effectiveDate = manualLogDate || toLocalDateTimeInput();
    const fillState = getCourseAttendanceFillState(
      'tutorial',
      {
        id: targetId,
        moodleCourseId: course?.moodleCourseId,
        shortname: course?.shortname || targetId,
      },
      effectiveDate,
      resolvedOcc
    );
    const manualTutKey = `manual::tutorial::${targetId}::${effectiveDate.slice(0, 10)}::${resolvedOcc || ''}`;
    if (fillState.dateMatches.length > 0 && confirmDuplicateFillKey !== manualTutKey) {
      setConfirmDuplicateFillKey(manualTutKey);
      showToast(
        language === 'en'
          ? `Warning: ${course?.shortname || targetId} attendance already filled (${fillState.dateMatches[0].statusLabel})`
          : `Peringatan: Presensi ${course?.shortname || targetId} sudah diisi (${fillState.dateMatches[0].statusLabel})`,
        language === 'en'
          ? 'Click "Save Anyway" to record another entry.'
          : 'Klik "Tetap Simpan" untuk mencatat lagi.',
        'pink'
      );
      return;
    }
    setConfirmDuplicateFillKey(null);
    const entry: AttendanceEntryRecord = {
      id: `att_tut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: targetId,
      courseShortname: course?.shortname || targetId,
      sessionType: 'tutorial',
      occ: resolvedOcc,
      date: effectiveDate,
      status: manualLogStatus,
      note: manualLogNote.trim() || (resolvedOcc ? `Tutorial ${resolvedOcc}` : 'Tutorial'),
      source: 'web',
      updatedAt: new Date().toISOString(),
    };
    const nextEntries = [entry, ...attendanceEntries];
    setAttendanceEntries(nextEntries);
    applyTypedAttendanceDelta(
      [{ spaceType: 'tutorial', courseId: targetId, field: manualLogStatus, delta: 1 }],
      webSessionOverrides,
      nextEntries
    );
    setManualLogNote('');
    showToast(
      t.manualEntrySavedToast,
      resolvedOcc ? `${course?.shortname || ''} · Tutorial ${resolvedOcc}` : `${course?.shortname || ''} · Tutorial`,
      'sage'
    );
  };

  const handleToggleDiscussionPosts = async (discussionId: number) => {
    if (expandedDiscussionId === discussionId) {
      setExpandedDiscussionId(null);
      return;
    }
    setExpandedDiscussionId(discussionId);
    if (forumPostsByDiscussion[discussionId]) return;
    setLoadingDiscussionId(discussionId);
    try {
      const res = await lmsFetch<{ posts: ForumThreadPost[] }>(
        `/api/lms/forums/${discussionId}/posts`
      );
      setForumPostsByDiscussion((prev) => ({ ...prev, [discussionId]: res.posts || [] }));
    } catch (err: any) {
      showToast(t.requestFailedError(400), err?.message, 'error');
    } finally {
      setLoadingDiscussionId(null);
    }
  };

  const handleSendForumReply = async (discussionId: number, rootPostId: number, subject: string) => {
    const message = (replyDrafts[discussionId] || '').trim();
    if (!message) return;
    setSendingReplyId(discussionId);
    try {
      await lmsFetch('/api/lms/forums/reply', {
        method: 'POST',
        body: JSON.stringify({
          postId: rootPostId,
          subject: `Re: ${subject}`,
          message,
        }),
      });
      setReplyDrafts((prev) => ({ ...prev, [discussionId]: '' }));
      const refreshed = await lmsFetch<{ posts: ForumThreadPost[] }>(
        `/api/lms/forums/${discussionId}/posts`
      );
      setForumPostsByDiscussion((prev) => ({ ...prev, [discussionId]: refreshed.posts || [] }));
      showToast(t.sendReplyBtn, subject, 'sage');
    } catch (err: any) {
      showToast(t.submitFailToast, err?.message, 'error');
    } finally {
      setSendingReplyId(null);
    }
  };

  const handleCreateForumTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicForumId || !newTopicSubject.trim() || !newTopicMessage.trim()) return;
    setCreatingTopic(true);
    try {
      await lmsFetch('/api/lms/forums/create', {
        method: 'POST',
        body: JSON.stringify({
          forumId: newTopicForumId,
          subject: newTopicSubject.trim(),
          message: newTopicMessage.trim(),
        }),
      });
      setNewTopicOpen(false);
      setNewTopicSubject('');
      setNewTopicMessage('');
      showToast(t.postDiscussionBtn, newTopicSubject.trim(), 'sage');
      await handleSyncNow();
    } catch (err: any) {
      showToast(t.submitFailToast, err?.message, 'error');
    } finally {
      setCreatingTopic(false);
    }
  };

  const handleSaveCourseFileToDrive = async (
    course: SyncedCourse,
    file: ModuleFile,
    key: string
  ) => {
    setSavingFileKey(key);
    try {
      const proxyUrl = buildSecureProxyUrl(file.fileurl, true);
      const { blob } = await apiFetchBlob(proxyUrl);
      const fileObj = new File([blob], file.filename, {
        type: file.mimetype || blob.type || 'application/octet-stream',
      });
      const matchedFolder = folders.find(
        (f) =>
          f.name.toLowerCase() === course.shortname.toLowerCase() ||
          f.name.toLowerCase() === course.fullname.toLowerCase()
      );
      const cleanTitle = file.filename.replace(/\.[^.]+$/, '');
      const saved = await uploadStudyFile(fileObj, cleanTitle, matchedFolder?.id || null);
      if (saved) {
        showToast(t.savedToDriveToast, file.filename, 'sage');
      }
    } catch (err: any) {
      showToast(t.submitFailToast, err?.message || t.loadModulesErr, 'error');
    } finally {
      setSavingFileKey(null);
    }
  };

  const handleStartReconnect = () => {
    if (state?.connection) {
      setBaseUrlInput(state.connection.baseUrl);
      setUniversityNameInput(state.connection.universityName);
      setSelectedPreset('custom');
    }
    setDiscovery(null);
    setWizardError(null);
    setReconnectingMode(true);
  };

  const handleToggleCourseVisibility = async (course: SyncedCourse) => {
    const nextHidden = !course.isHidden;
    setState((prev) => {
      if (!prev) return prev;
      const next: LmsState = {
        ...prev,
        courses: prev.courses.map((c) =>
          c.id === course.id ? { ...c, isHidden: nextHidden } : c
        ),
      };
      if (next.stateless) writeCachedLmsState(activeUid, next);
      syncCalendarCache(next);
      return next;
    });
    try {
      await lmsFetch(`/api/lms/courses/${course.id}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ isHidden: nextHidden }),
      });
    } catch (err: any) {
      showToast(t.requestFailedError(400), err?.message, 'error');
    }
  };

  const handleExportIcsCalendar = () => {
    const events: string[] = [];
    const formatIcsUtc = (iso: string) => {
      const d = new Date(iso);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
    };
    const escapeIcs = (str: string) =>
      str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

    for (const a of state?.assignments || []) {
      if (!a.dueDate || a.isCompleted) continue;
      if (selectedCourseFilter !== 'all' && a.courseId !== selectedCourseFilter) continue;
      const dt = formatIcsUtc(a.dueDate);
      events.push(
        [
          'BEGIN:VEVENT',
          `UID:lms-assign-${a.moodleAssignId}@animalstudy`,
          `DTSTAMP:${formatIcsUtc(new Date().toISOString())}`,
          `DTSTART:${dt}`,
          `DTEND:${dt}`,
          `SUMMARY:${escapeIcs(`[${a.courseShortname}] ${a.title}`)}`,
          `DESCRIPTION:${escapeIcs(a.description || a.courseUrl)}`,
          `URL:${a.courseUrl}`,
          'END:VEVENT',
        ].join('\r\n')
      );
    }

    for (const q of academicOverview?.quizzes || []) {
      if (!q.timeClose) continue;
      const matchedCourse = state?.courses.find((c) => c.moodleCourseId === q.courseId);
      if (selectedCourseFilter !== 'all' && matchedCourse?.id !== selectedCourseFilter) continue;
      const dt = formatIcsUtc(q.timeClose);
      events.push(
        [
          'BEGIN:VEVENT',
          `UID:lms-quiz-${q.id}@animalstudy`,
          `DTSTAMP:${formatIcsUtc(new Date().toISOString())}`,
          `DTSTART:${dt}`,
          `DTEND:${dt}`,
          `SUMMARY:${escapeIcs(`[Quiz ${q.courseShortname}] ${q.name}`)}`,
          `URL:${q.url}`,
          'END:VEVENT',
        ].join('\r\n')
      );
    }

    const icsBody = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Animal Study//LMS Schedule//EN',
      ...events,
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([icsBody], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'animal-study-lms-deadlines.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(t.exportIcsDoneToast, undefined, 'sage');
  };

  const handleSyncDeadlinesToReminders = async () => {
    setSyncingReminders(true);
    try {
      const existingKeys = new Set(
        reminders.map((r) => `${r.title.trim().toLowerCase()}::${r.dueDate.slice(0, 16)}`)
      );
      const nowMs = Date.now();
      const candidates = (state?.assignments || []).filter((a) => {
        if (a.isCompleted || !a.dueDate) return false;
        if (selectedCourseFilter !== 'all' && a.courseId !== selectedCourseFilter) return false;
        const dueMs = new Date(a.dueDate).getTime();
        if (dueMs < nowMs - 86400000) return false;
        const key = `${a.title.trim().toLowerCase()}::${a.dueDate.slice(0, 16)}`;
        return !existingKeys.has(key);
      });

      if (candidates.length === 0) {
        showToast(t.syncRemindersBtn, t.syncRemindersNoneToast, 'sage');
        return;
      }

      for (const item of candidates.slice(0, 20)) {
        await addReminder({
          title: item.title,
          courseShortname: item.courseShortname,
          dueDate: item.dueDate!,
        });
      }
      showToast(t.syncRemindersBtn, t.syncRemindersDoneToast(Math.min(candidates.length, 20)), 'sage');
    } finally {
      setSyncingReminders(false);
    }
  };

  const selectedCourseObj = useMemo(
    () => (state?.courses || []).find((c) => c.id === selectedCourseFilter) || null,
    [state?.courses, selectedCourseFilter]
  );

  const hiddenCoursesCount = useMemo(
    () => (state?.courses || []).filter((c) => c.isHidden).length,
    [state?.courses]
  );

  const visibleCourses = useMemo(
    () => (state?.courses || []).filter((c) => showHiddenCourses || !c.isHidden),
    [state?.courses, showHiddenCourses]
  );

  const hiddenCourseIdsSet = useMemo(
    () => new Set((state?.courses || []).filter((c) => c.isHidden).map((c) => c.id)),
    [state?.courses]
  );

  const filteredAssignments = useMemo(() => {
    const list = state?.assignments || [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = list.filter((a) => {
      if (selectedCourseFilter !== 'all' && a.courseId !== selectedCourseFilter) return false;
      if (selectedCourseFilter === 'all' && !showHiddenCourses && hiddenCourseIdsSet.has(a.courseId)) {
        return false;
      }
      if (assignmentFilter === 'pending' && a.isCompleted) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.courseShortname.toLowerCase().includes(q) ||
        a.courseFullname.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'course_asc') {
        const cmp = a.courseShortname.localeCompare(b.courseShortname);
        if (cmp !== 0) return cmp;
      } else if (sortOrder === 'status_urgent') {
        if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
      }
      if (!a.dueDate && !b.dueDate) return a.title.localeCompare(b.title);
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);
    });
  }, [
    state?.assignments,
    selectedCourseFilter,
    showHiddenCourses,
    hiddenCourseIdsSet,
    assignmentFilter,
    searchQuery,
    sortOrder,
  ]);

  const urgentDeadlinesCount = useMemo(() => {
    const nowMs = Date.now();
    const cutoff = nowMs + 48 * 3600 * 1000;
    return (state?.assignments || []).filter((a) => {
      if (a.isCompleted || !a.dueDate) return false;
      if (selectedCourseFilter !== 'all' && a.courseId !== selectedCourseFilter) return false;
      const ms = new Date(a.dueDate).getTime();
      return ms >= nowMs && ms <= cutoff;
    }).length;
  }, [state?.assignments, selectedCourseFilter]);

  const filteredAnnouncements = useMemo(() => {
    const list = state?.announcements || [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = list.filter((n) => {
      if (selectedCourseFilter !== 'all' && n.courseId !== selectedCourseFilter) return false;
      if (unreadAnnouncementsOnly && !n.isUnread) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.courseShortname.toLowerCase().includes(q) ||
        n.courseFullname.toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q)
      );
    });
    if (sortOrder === 'course_asc') {
      return [...filtered].sort(
        (a, b) => a.courseShortname.localeCompare(b.courseShortname) || b.postedAt.localeCompare(a.postedAt)
      );
    }
    return [...filtered].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.postedAt.localeCompare(a.postedAt);
    });
  }, [state?.announcements, searchQuery, selectedCourseFilter, sortOrder, unreadAnnouncementsOnly]);

  const filteredCourses = useMemo(() => {
    const list = visibleCourses;
    const q = searchQuery.trim().toLowerCase();
    return list.filter((c) => {
      if (selectedCourseFilter !== 'all' && c.id !== selectedCourseFilter) return false;
      if (!q) return true;
      return c.shortname.toLowerCase().includes(q) || c.fullname.toLowerCase().includes(q);
    });
  }, [visibleCourses, searchQuery, selectedCourseFilter]);

  const courseIdByMoodleId = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of state?.courses || []) {
      map.set(c.moodleCourseId, c.id);
    }
    return map;
  }, [state?.courses]);

  const occOptionsByCourse = useMemo(() => {
    const map = new Map<number, string[]>();
    const addOption = (courseId: number, val?: string | null) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      const list = map.get(courseId) || [];
      if (!list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
        list.push(clean);
        map.set(courseId, list);
      }
    };
    for (const g of attendanceData?.userGroups || []) {
      addOption(g.courseId, g.name);
    }
    for (const s of attendanceData?.sessions || []) {
      addOption(s.courseId, s.groupName);
    }
    for (const a of attendanceData?.activities || []) {
      addOption(a.courseId, a.groupName);
    }
    for (const c of state?.courses || []) {
      addOption(c.moodleCourseId, courseOccMap[c.id]);
    }
    return map;
  }, [
    attendanceData?.activities,
    attendanceData?.sessions,
    attendanceData?.userGroups,
    courseOccMap,
    state?.courses,
  ]);

  const { lectureSessions, tutorialSessions, hiddenOtherOccSessionsCount } = useMemo(() => {
    const list = attendanceData?.sessions || [];
    const q = searchQuery.trim().toLowerCase();
    let hiddenTutorialCount = 0;
    const lec: AttendanceSessionItem[] = [];
    const tut: AttendanceSessionItem[] = [];

    for (const s of list) {
      if (selectedCourseObj && s.courseId !== selectedCourseObj.moodleCourseId) continue;
      if (q) {
        const hit =
          s.courseShortname.toLowerCase().includes(q) ||
          s.courseFullname.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          String(s.activityName || '').toLowerCase().includes(q) ||
          String(s.groupName || '').toLowerCase().includes(q);
        if (!hit) continue;
      }

      const sType = getEffectiveSessionType(s);
      if (sType === 'lecture') {
        lec.push(s);
      } else {
        if (filterSessionsByOcc) {
          const courseKey = courseIdByMoodleId.get(s.courseId) || `scourse_${s.courseId}`;
          const targetOcc = courseOccMap[courseKey];
          if (!doesSessionMatchTutorialOcc(targetOcc, s)) {
            hiddenTutorialCount += 1;
            continue;
          }
        }
        tut.push(s);
      }
    }

    return {
      lectureSessions: lec,
      tutorialSessions: tut,
      hiddenOtherOccSessionsCount: hiddenTutorialCount,
    };
  }, [
    attendanceData?.sessions,
    courseIdByMoodleId,
    courseOccMap,
    filterSessionsByOcc,
    getEffectiveSessionType,
    searchQuery,
    selectedCourseObj,
  ]);

  const { lectureActivities, tutorialActivities } = useMemo(() => {
    const list = attendanceData?.activities || [];
    const q = searchQuery.trim().toLowerCase();
    const lec: AttendanceActivityItem[] = [];
    const tut: AttendanceActivityItem[] = [];

    const matchesFilter = (a: AttendanceActivityItem): boolean => {
      if (selectedCourseObj && a.courseId !== selectedCourseObj.moodleCourseId) return false;
      if (q) {
        const hit =
          a.courseShortname.toLowerCase().includes(q) ||
          a.courseFullname.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          String(a.sectionName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    };

    const tutCountByCourse = new Map<number, number>();
    for (const a of list) {
      if (!matchesFilter(a)) continue;
      if (getEffectiveActivityType(a) === 'tutorial') {
        tutCountByCourse.set(a.courseId, (tutCountByCourse.get(a.courseId) || 0) + 1);
      }
    }

    for (const a of list) {
      if (!matchesFilter(a)) continue;
      const aType = getEffectiveActivityType(a);
      if (aType === 'lecture') {
        lec.push(a);
      } else {
        if (filterSessionsByOcc && a.groupName && (tutCountByCourse.get(a.courseId) || 0) > 1) {
          const courseKey = courseIdByMoodleId.get(a.courseId) || `scourse_${a.courseId}`;
          const targetOcc = courseOccMap[courseKey];
          if (targetOcc && !doesOccMatchTarget(a.groupName, targetOcc)) {
            continue;
          }
        }
        tut.push(a);
      }
    }

    const coursesWithTutAct = new Set<number>(tut.map((a) => a.courseId));

    for (const a of lec) {
      if (coursesWithTutAct.has(a.courseId)) continue;
      if (sessionTypeOverrides[`act_${a.instanceId}`] === 'lecture') continue;
      if (!isGenericAttendanceActivityClient(a)) continue;
      if (filterSessionsByOcc && a.groupName) {
        const courseKey = courseIdByMoodleId.get(a.courseId) || `scourse_${a.courseId}`;
        const targetOcc = courseOccMap[courseKey];
        if (targetOcc && !doesOccMatchTarget(a.groupName, targetOcc)) {
          continue;
        }
      }
      tut.push(a);
    }

    return { lectureActivities: lec, tutorialActivities: tut };
  }, [
    attendanceData?.activities,
    courseIdByMoodleId,
    courseOccMap,
    filterSessionsByOcc,
    getEffectiveActivityType,
    searchQuery,
    selectedCourseObj,
    sessionTypeOverrides,
  ]);

  const tutorialOccStatsByCourse = useMemo(() => {
    const map: Record<string, Record<string, PersonalCourseAttendance>> = {};
    for (const entry of attendanceEntries) {
      if (resolveEntrySessionType(entry) !== 'tutorial') continue;
      const occName = entry.occ?.trim();
      if (!occName) continue;
      if (!map[entry.courseId]) map[entry.courseId] = {};
      if (!map[entry.courseId][occName]) {
        map[entry.courseId][occName] = { present: 0, late: 0, excused: 0, absent: 0 };
      }
      map[entry.courseId][occName][entry.status] += 1;
    }
    return map;
  }, [attendanceEntries]);

  const { lectureEntries, tutorialEntries } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const lec: AttendanceEntryRecord[] = [];
    const tut: AttendanceEntryRecord[] = [];

    for (const entry of attendanceEntries) {
      if (selectedCourseFilter !== 'all' && entry.courseId !== selectedCourseFilter) {
        continue;
      }
      if (q) {
        const hit =
          entry.courseShortname.toLowerCase().includes(q) ||
          entry.note.toLowerCase().includes(q) ||
          String(entry.occ || '').toLowerCase().includes(q);
        if (!hit) continue;
      }
      const eType = resolveEntrySessionType(entry);
      if (eType === 'lecture') {
        lec.push(entry);
      } else {
        if (filterSessionsByOcc) {
          const targetOcc = courseOccMap[entry.courseId];
          if (targetOcc && entry.occ && !doesOccMatchTarget(entry.occ, targetOcc)) {
            continue;
          }
        }
        tut.push(entry);
      }
    }

    return { lectureEntries: lec, tutorialEntries: tut };
  }, [
    attendanceEntries,
    courseOccMap,
    filterSessionsByOcc,
    searchQuery,
    selectedCourseFilter,
  ]);

  const filteredGrades = useMemo(() => {
    const list = academicOverview?.grades || [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = list.filter((g) => {
      if (selectedCourseObj && g.courseId !== selectedCourseObj.moodleCourseId) return false;
      if (!q) return true;
      return (
        g.itemName.toLowerCase().includes(q) ||
        g.courseShortname.toLowerCase().includes(q) ||
        g.courseFullname.toLowerCase().includes(q)
      );
    });
    if (sortOrder === 'course_asc') {
      return [...filtered].sort((a, b) => a.courseShortname.localeCompare(b.courseShortname));
    }
    return filtered;
  }, [academicOverview?.grades, selectedCourseObj, searchQuery, sortOrder]);

  const filteredQuizzes = useMemo(() => {
    const list = academicOverview?.quizzes || [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = list.filter((qz) => {
      if (selectedCourseObj && qz.courseId !== selectedCourseObj.moodleCourseId) return false;
      if (!q) return true;
      return (
        qz.name.toLowerCase().includes(q) ||
        qz.courseShortname.toLowerCase().includes(q) ||
        qz.courseFullname.toLowerCase().includes(q)
      );
    });
    if (sortOrder === 'course_asc') {
      return [...filtered].sort((a, b) => a.courseShortname.localeCompare(b.courseShortname));
    }
    return filtered;
  }, [academicOverview?.quizzes, selectedCourseObj, searchQuery, sortOrder]);

  const gradeStats = useMemo(() => {
    let sumPct = 0;
    let countPct = 0;
    for (const g of filteredGrades) {
      const m = /([\d.,]+)\s*%/.exec(g.percentageFormatted || '');
      if (m) {
        const val = Number(m[1].replace(',', '.'));
        if (Number.isFinite(val)) {
          sumPct += val;
          countPct += 1;
        }
      }
    }
    return {
      count: countPct,
      avg: countPct > 0 ? (sumPct / countPct).toFixed(1) : null,
    };
  }, [filteredGrades]);

  const lectureStats = useMemo(
    () => computeAttendanceStats(filteredCourses, personalLectureAttendance),
    [filteredCourses, personalLectureAttendance]
  );

  const tutorialStats = useMemo(
    () => computeAttendanceStats(filteredCourses, personalTutorialAttendance),
    [filteredCourses, personalTutorialAttendance]
  );

  const overallAttendanceStats = useMemo(
    () =>
      computeAttendanceStats(
        filteredCourses,
        mergePersonalAttendanceMaps(personalLectureAttendance, personalTutorialAttendance)
      ),
    [filteredCourses, personalLectureAttendance, personalTutorialAttendance]
  );

  const openLectureSessionsCount = useMemo(
    () =>
      lectureSessions.filter(
        (s) => s.canTakeAttendance && !webSessionOverrides[String(s.sessionId)]?.statusLabel && !s.statusLabel
      ).length,
    [lectureSessions, webSessionOverrides]
  );

  const openTutorialSessionsCount = useMemo(
    () =>
      tutorialSessions.filter(
        (s) => s.canTakeAttendance && !webSessionOverrides[String(s.sessionId)]?.statusLabel && !s.statusLabel
      ).length,
    [tutorialSessions, webSessionOverrides]
  );

  const pendingAssignmentsCount = useMemo(
    () =>
      (state?.assignments || []).filter((a) => {
        if (selectedCourseFilter !== 'all' && a.courseId !== selectedCourseFilter) return false;
        return !a.isCompleted;
      }).length,
    [state?.assignments, selectedCourseFilter]
  );

  const nextDeadlineTask = useMemo(() => {
    const list = (state?.assignments || []).filter((a) => !a.isCompleted && a.dueDate);
    list.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
    const nowMs = Date.now();
    return list.find((a) => new Date(a.dueDate!).getTime() >= nowMs - 12 * 3600 * 1000) || list[0] || null;
  }, [state?.assignments]);

  const autoAttendGlance = useMemo(() => {
    const now = new Date(clockTick);
    const enabledRules = autoPrefs.rules.filter((r) => r.enabled);
    const activeRulesNow = enabledRules.filter((r) => isRuleActiveAt(r, now));
    const uniqueScheduledCourses = new Set<number>([
      ...autoPrefs.selectedCourseIds,
      ...enabledRules.map((r) => r.moodleCourseId),
    ]);
    return {
      enabledCourseCount: uniqueScheduledCourses.size,
      totalRuleCount: enabledRules.length,
      activeRuleCount: activeRulesNow.length,
    };
  }, [autoPrefs.rules, autoPrefs.selectedCourseIds, clockTick]);

  const buildSecureProxyUrl = (fileurl: string, download = false) => {
    const params = new URLSearchParams({
      url: fileurl,
    });
    if (download) params.set('download', '1');
    return `/api/lms/file?${params.toString()}`;
  };

  const handleAccessLmsFile = async (fileurl: string, filename: string, download = false) => {
    try {
      const { blob } = await apiFetchBlob(buildSecureProxyUrl(fileurl, download));
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      if (download) {
        a.download = filename || 'materi-lms';
      } else {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err: any) {
      showToast(t.submitFailToast, err?.message || t.loadModulesErr, 'error');
    }
  };

  const renderAttendanceSpaceSection = (spaceType: AttendanceSessionType) => {
    const isLecture = spaceType === 'lecture';
    const spaceSessions = isLecture ? lectureSessions : tutorialSessions;
    const spaceActivities = isLecture ? lectureActivities : tutorialActivities;
    const spacePersonalMap = isLecture ? personalLectureAttendance : personalTutorialAttendance;
    const spaceEntries = isLecture ? lectureEntries : tutorialEntries;
    const spaceStats = isLecture ? lectureStats : tutorialStats;
    const openSpaceCount = isLecture ? openLectureSessionsCount : openTutorialSessionsCount;

    const spaceTitle = isLecture
      ? language === 'en'
        ? 'Lecture Attendance Space'
        : 'Ruang Absen Lecture / Kuliah'
      : language === 'en'
        ? 'Tutorial Attendance Space (Occ)'
        : 'Ruang Absen Tutorial (Occ)';

    const spaceSub = isLecture
      ? language === 'en'
        ? 'Separate check-in, weekly count, and history for lectures without Tutorial Occ restrictions.'
        : 'Ruang presensi khusus kuliah / lecture — tidak terfilter oleh grup Tutorial Occ.'
      : language === 'en'
        ? 'Filtered by your Tutorial Occ per course with per-Occ tracking and separate tutorial counters.'
        : 'Ruang presensi khusus tutorial — mengikuti grup Tutorial Occ per mata kuliah.';

    const badgeAccent = isLecture
      ? 'bg-[var(--blue-light)] text-[var(--blue)]'
      : 'bg-[var(--green-light)] text-[var(--green-dark)]';

    const iconBoxAccent = isLecture
      ? 'bg-[var(--blue-light)] text-[var(--blue)]'
      : 'bg-[var(--green-light)] text-[var(--green-dark)]';

    const oppositeLabel = isLecture
      ? language === 'en'
        ? 'Move to Tutorial'
        : 'Pindah ke Tutorial'
      : language === 'en'
        ? 'Move to Lecture'
        : 'Pindah ke Lecture';

    return (
      <div
        key={spaceType}
        className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] overflow-hidden divide-y divide-[var(--line)]"
      >
        {/* Dedicated Space Header */}
        <div className="px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 ${iconBoxAccent}`}
            >
              {isLecture ? (
                <GraduationCap className="w-5 h-5" />
              ) : (
                <UserCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h4 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                  {spaceTitle}
                </h4>
                {openSpaceCount > 0 && (
                  <span className="px-2 py-0.5 rounded-[8px] text-[11.5px] font-bold bg-[var(--pink-light)] text-[var(--pink)] whitespace-nowrap">
                    {openSpaceCount}{' '}
                    {language === 'en' ? 'open in Moodle' : 'sesi buka'}
                  </span>
                )}
              </div>
              <p className="text-[13px] text-[var(--muted)] mt-0.5">{spaceSub}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-[13px] font-bold tabular-nums whitespace-nowrap ${badgeAccent}`}
            >
              <span>{spaceStats.rate}%</span>
              <span className="font-medium opacity-80">
                ({spaceStats.present + spaceStats.late + spaceStats.excused}/{spaceStats.total})
              </span>
            </div>
            <button
              type="button"
              disabled={Boolean(runningAutoAttend)}
              onClick={() => handleRunAutoAttendance({ sessionType: spaceType })}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-[10px] text-white text-[12.5px] font-bold disabled:opacity-60 whitespace-nowrap cursor-pointer transition-colors ${
                isLecture
                  ? 'bg-[var(--blue)] hover:opacity-90'
                  : 'bg-[var(--green)] hover:bg-[var(--green-dark)]'
              }`}
            >
              {runningAutoAttend === spaceType ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t.autoAttendRunning}</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  <span>
                    {isLecture
                      ? language === 'en'
                        ? 'Auto Check-In Lecture'
                        : 'Auto-Absen Lecture'
                      : language === 'en'
                        ? 'Auto Check-In Tutorial'
                        : 'Auto-Absen Tutorial'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tutorial Occ per Course Selector (Tutorial Space Only) */}
        {!isLecture && visibleCourses.length > 0 && (() => {
          const configuredCourses = filteredCourses.filter((c) => Boolean(courseOccMap[c.id]?.trim()));
          const isOccExpanded = showTutorialOccEditor || configuredCourses.length === 0;
          return (
            <div className="px-4 sm:px-6 py-4 bg-[var(--soft)]/25 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="font-display text-[14.5px] font-semibold text-[var(--ink)]">
                      {language === 'en'
                        ? 'My Tutorial Occ / Group per Course'
                        : 'Tutorial Occ / Grup Saya per Mata Kuliah'}
                    </h5>
                    <span className="text-[12px] text-[var(--muted)] tabular-nums">
                      · {configuredCourses.length}/{filteredCourses.length}{' '}
                      {language === 'en' ? 'configured' : 'diatur'}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[var(--muted)] mt-0.5">
                    {language === 'en'
                      ? 'Set your Tutorial Occ (e.g. Occ 1, Occ 2) so Tutorial sessions, auto check-in, and tutorial logs follow your group.'
                      : 'Atur Tutorial Occ kamu (mis. Occ 1, Occ 2) agar sesi Tutorial, auto-absen, dan log tutorial mengikuti grupmu.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <label className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[var(--ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={filterSessionsByOcc}
                      onChange={(e) => handleToggleFilterByOcc(e.target.checked)}
                      className="w-4 h-4 accent-[var(--green)] rounded cursor-pointer"
                    />
                    <span>
                      {language === 'en'
                        ? 'Filter by my Tutorial Occ'
                        : 'Filter sesuai Tutorial Occ saya'}
                    </span>
                  </label>

                  {configuredCourses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowTutorialOccEditor((v) => !v)}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] font-semibold text-[var(--ink)] hover:border-[var(--green)] cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--green)]" />
                      <span>
                        {isOccExpanded
                          ? language === 'en'
                            ? 'Done Editing'
                            : 'Selesai'
                          : language === 'en'
                            ? 'Configure Occ'
                            : 'Atur Occ'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {!isOccExpanded && configuredCourses.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {filteredCourses.map((course) => {
                    const occVal = courseOccMap[course.id]?.trim();
                    return (
                      <button
                        key={course.id}
                        type="button"
                        onClick={() => setShowTutorialOccEditor(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] text-[12px] hover:border-[var(--green)] cursor-pointer transition-colors"
                      >
                        <span className="font-semibold text-[var(--blue)]">{course.shortname}</span>
                        <span className="text-[var(--muted)]">·</span>
                        <span className={occVal ? 'font-semibold text-[var(--ink)]' : 'text-[var(--muted)]'}>
                          {occVal || (language === 'en' ? 'All Occ' : 'Semua')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {isOccExpanded && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {filteredCourses.map((course) => {
                    const currentOcc = courseOccMap[course.id] || '';
                    const detectedGroups = (attendanceData?.userGroups || []).filter(
                      (g) => g.courseId === course.moodleCourseId
                    );
                    const occSuggestions = Array.from(
                      new Set([
                        ...(occOptionsByCourse.get(course.moodleCourseId) || []),
                        ...COMMON_TUTORIAL_OCC_PRESETS,
                      ])
                    );
                    const listId = `occ-datalist-${course.id}`;
                    return (
                      <div
                        key={course.id}
                        className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[12px] font-bold text-[var(--blue)]">
                              {course.shortname}
                            </span>
                            <p className="text-[13px] font-semibold text-[var(--ink)] truncate">
                              {course.fullname}
                            </p>
                          </div>
                          {detectedGroups.length > 0 && (
                            <span className="px-2 py-0.5 rounded-[8px] text-[11px] font-semibold bg-[var(--green-light)] text-[var(--green-dark)] shrink-0 whitespace-nowrap">
                              {language === 'en' ? 'Moodle:' : 'LMS:'}{' '}
                              {detectedGroups.map((g) => g.name).join(', ')}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            list={listId}
                            value={currentOcc}
                            onChange={(e) => handleUpdateCourseOcc(course.id, e.target.value)}
                            placeholder={
                              language === 'en'
                                ? 'All Occ / Type e.g. Occ 2...'
                                : 'Semua Occ / Ketik mis. Occ 2...'
                            }
                            className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)]/60 text-[13px] font-semibold text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                          />
                          <datalist id={listId}>
                            {occSuggestions.map((opt) => (
                              <option key={opt} value={opt} />
                            ))}
                          </datalist>
                          {currentOcc && (
                            <button
                              type="button"
                              onClick={() => handleUpdateCourseOcc(course.id, '')}
                              className="min-h-[38px] px-2.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer shrink-0"
                            >
                              {language === 'en' ? 'All' : 'Semua'}
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {(detectedGroups.length > 0
                            ? detectedGroups.map((g) => g.name)
                            : COMMON_TUTORIAL_OCC_PRESETS.slice(0, 4)
                          ).map((preset) => {
                            const active =
                              normalizeOccTokenClient(currentOcc) === normalizeOccTokenClient(preset);
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => handleUpdateCourseOcc(course.id, active ? '' : preset)}
                                className={`px-2.5 py-1 rounded-[8px] text-[11.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'bg-[var(--green)] border-[var(--green)] text-white'
                                    : 'bg-[var(--soft)]/70 border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                                }`}
                              >
                                {preset}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Moodle Sessions & Activities for this Space */}
        {(() => {
          const sessionAttendanceIds = new Set(spaceSessions.map((s) => s.attendanceId));
          const spaceActivitiesWithoutSessions = spaceActivities.filter(
            (act) => !sessionAttendanceIds.has(act.instanceId)
          );
          const coveredCourseIds = new Set<string>();
          for (const s of spaceSessions) {
            coveredCourseIds.add(String(s.courseId));
            const mappedId = courseIdByMoodleId.get(s.courseId);
            if (mappedId) coveredCourseIds.add(mappedId);
            if (s.courseShortname) coveredCourseIds.add(s.courseShortname.toLowerCase());
          }
          for (const act of spaceActivitiesWithoutSessions) {
            coveredCourseIds.add(String(act.courseId));
            const mappedId = courseIdByMoodleId.get(act.courseId);
            if (mappedId) coveredCourseIds.add(mappedId);
            if (act.courseShortname) coveredCourseIds.add(act.courseShortname.toLowerCase());
          }
          const fallbackCoursesForSpace = filteredCourses.filter(
            (c) =>
              !coveredCourseIds.has(c.id) &&
              !coveredCourseIds.has(String(c.moodleCourseId)) &&
              !coveredCourseIds.has(c.shortname.toLowerCase())
          );
          const hasMoodleBlock =
            (attendanceData &&
              (spaceSessions.length > 0 ||
                spaceActivitiesWithoutSessions.length > 0 ||
                (!isLecture && hiddenOtherOccSessionsCount > 0))) ||
            fallbackCoursesForSpace.length > 0;
          if (!hasMoodleBlock) {
            return !loadingAttendance ? (
              <div className="px-4 sm:px-6 py-4 text-[13px] text-[var(--muted)]">
                {isLecture
                  ? language === 'en'
                    ? 'No active Moodle Lecture sessions detected. You can record Lecture attendance below or move a Moodle activity here if needed.'
                    : 'Belum ada sesi Moodle Lecture yang terdeteksi. Kamu tetap bisa catat absen Lecture di bawah atau pindahkan sesi Moodle ke sini.'
                  : language === 'en'
                    ? 'No active Moodle Tutorial sessions detected for your Occ. You can record Tutorial attendance below or move a Moodle activity here if needed.'
                    : 'Belum ada sesi Moodle Tutorial yang terdeteksi untuk Occ kamu. Kamu tetap bisa catat absen Tutorial di bawah atau pindahkan sesi Moodle ke sini.'}
              </div>
            ) : null;
          }
          return (
          <div className="px-4 sm:px-6 py-4 space-y-3.5">
            {attendanceData && !attendanceData.wsSupported && (
              <div className="rounded-[12px] border border-[var(--yellow)]/35 bg-[var(--yellow-light)] px-3.5 py-2.5 text-[13px] text-[var(--yellow)]">
                {t.attendanceFallbackHint}
              </div>
            )}

            {!isLecture && hiddenOtherOccSessionsCount > 0 && (
              <div className="rounded-[12px] border border-[var(--line)] bg-[var(--soft)]/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--muted)]">
                <span>
                  {language === 'en'
                    ? `Showing Tutorial sessions matching your Occ (${hiddenOtherOccSessionsCount} session(s) from other Occs hidden).`
                    : `Menampilkan sesi Tutorial sesuai Occ kamu (${hiddenOtherOccSessionsCount} sesi dari Occ lain disembunyikan).`}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleFilterByOcc(false)}
                  className="font-semibold text-[var(--green-dark)] hover:underline cursor-pointer"
                >
                  {language === 'en' ? 'Show all Occs' : 'Tampilkan Semua Occ'}
                </button>
              </div>
            )}

            {spaceSessions.map((session) => {
              const override = webSessionOverrides[String(session.sessionId)];
              const effectiveLabel = override?.statusLabel || session.statusLabel;
              const effectiveSource = override?.source || (session.statusLabel ? 'moodle' : null);
              const hasMoodleStatuses = session.statuses.length > 0;
              const selectedId =
                selectedSessionStatus[session.sessionId] ??
                session.statusId ??
                session.statuses[0]?.id ??
                0;
              const selectedWebKey: AttendanceStatusKey =
                sessionFallbackKey[session.sessionId] ??
                override?.statusKey ??
                (session.statusLabel
                  ? mapAcronymOrLabelToStatusKey(session.statusAcronym, session.statusLabel)
                  : 'present');
              const windowEval = evaluateSessionWindow(
                {
                  sessionDate: session.sessionDate,
                  durationMinutes: session.durationMinutes,
                  allowEarlyMinutes: 0,
                  lateAfterMinutes: 15,
                  timezone: 'Asia/Kuala_Lumpur',
                },
                clockTick
              );
              const isManualCourseMode = attendanceCourses.some(
                (c) =>
                  c.syncSource === 'manual' &&
                  ((c.moodleCourseId && c.moodleCourseId === session.courseId) ||
                    c.courseCode.toLowerCase() === session.courseShortname.toLowerCase())
              );
              const isWindowOpen = windowEval.state === 'active' || session.canTakeAttendance;
              const canEditAfterClose = windowEval.state === 'closed' && isManualCourseMode;
              const isEditing =
                editingSessionId === session.sessionId && (isWindowOpen || canEditAfterClose);
              const showForm =
                (windowEval.state !== 'upcoming' &&
                  ((isWindowOpen && !effectiveLabel) || isEditing)) ||
                false;
              const errInfo = sessionErrors[session.sessionId];
              const sessionCourseKey =
                courseIdByMoodleId.get(session.courseId) || `scourse_${session.courseId}`;
              const configuredOcc = courseOccMap[sessionCourseKey];
              const occBadgeLabel =
                session.groupName ||
                (!isLecture && (session.groupId === null || session.groupId === 0)
                  ? language === 'en'
                    ? 'All / General'
                    : 'Umum / Semua'
                  : null);

              return (
                <article
                  key={session.sessionId}
                  className="rounded-[14px] border border-[var(--line)] bg-[var(--soft)]/25 p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
                        <span className="font-bold text-[var(--blue)]">
                          {session.courseShortname}
                        </span>
                        <span className="text-[var(--muted)]">·</span>
                        <span className="font-semibold text-[var(--muted)]">
                          {isLecture ? 'Lecture' : 'Tutorial'}
                        </span>
                        {occBadgeLabel && (
                          <>
                            <span className="text-[var(--muted)]">·</span>
                            <span className="font-semibold text-[var(--ink)]">{occBadgeLabel}</span>
                          </>
                        )}
                        {!isLecture &&
                          configuredOcc &&
                          session.groupName &&
                          doesOccMatchTarget(session.groupName, configuredOcc) && (
                            <>
                              <span className="text-[var(--muted)]">·</span>
                              <span className="font-semibold text-[var(--green-dark)]">
                                {language === 'en' ? 'Your Occ' : 'Occ Kamu'}
                              </span>
                            </>
                          )}
                        {effectiveLabel ? (
                          (() => {
                            const recKey =
                              override?.statusKey ||
                              mapAcronymOrLabelToStatusKey(session.statusAcronym, effectiveLabel);
                            const recMeta = getWebStatusMeta(recKey, language === 'en');
                            return (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[11.5px] font-semibold border whitespace-nowrap ${recMeta.badgeCls}`}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>
                                  {effectiveLabel} ({effectiveSource === 'web' ? 'Web' : 'Moodle'})
                                </span>
                              </span>
                            );
                          })()
                        ) : windowEval.state === 'upcoming' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[11.5px] font-semibold border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] whitespace-nowrap tabular-nums">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>
                              {language === 'en'
                                ? `Upcoming · Opens at ${windowEval.opensAtLabel} (${formatCountdownMs(windowEval.remainingToOpenMs)})`
                                : `Akan Datang · Buka ${windowEval.opensAtLabel} (${formatCountdownMs(windowEval.remainingToOpenMs)})`}
                            </span>
                          </span>
                        ) : isWindowOpen ? (
                          <span className="px-2 py-0.5 rounded-[8px] text-[11.5px] font-semibold bg-[var(--green-light)] text-[var(--green-dark)] whitespace-nowrap tabular-nums">
                            {language === 'en'
                              ? `Open · Closes in ${formatCountdownMs(windowEval.remainingToCloseMs)}`
                              : `Buka · Tutup ${formatCountdownMs(windowEval.remainingToCloseMs)}`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[11.5px] font-semibold border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] whitespace-nowrap">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>
                              {language === 'en'
                                ? `Closed · Ended at ${windowEval.closesAtLabel}`
                                : `Ditutup · Selesai ${windowEval.closesAtLabel}`}
                            </span>
                          </span>
                        )}
                      </div>
                      <p className="text-[14.5px] font-bold text-[var(--ink)]">
                        {session.description || session.courseFullname}
                      </p>
                      <p className="text-[12.5px] tabular-nums text-[var(--muted)]">
                        {formatDueDate(session.sessionDate, t)} · {session.durationMinutes}m
                        {session.activityName && session.activityName !== session.description
                          ? ` · ${session.activityName}`
                          : ''}
                      </p>
                      {override?.note && (
                        <p className="text-[12px] text-[var(--muted)]">
                          {language === 'en' ? 'Note:' : 'Catatan:'} {override.note}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleSwitchMoodleItemType(
                            `sess_${session.sessionId}`,
                            isLecture ? 'tutorial' : 'lecture'
                          )
                        }
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span>{oppositeLabel}</span>
                      </button>

                      {/* STRICT GATING: Check-In / Fill button rendered ONLY when window is active, OR Manual Override when closed in Manual Mode */}
                      {isWindowOpen && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingSessionId(null);
                            } else {
                              setEditingSessionId(session.sessionId);
                              if (override?.note && !sessionNotes[session.sessionId]) {
                                setSessionNotes((prev) => ({
                                  ...prev,
                                  [session.sessionId]: override.note || '',
                                }));
                              }
                            }
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[12.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {isEditing
                              ? language === 'en'
                                ? 'Close'
                                : 'Tutup'
                              : effectiveLabel
                                ? language === 'en'
                                  ? 'Update Check In'
                                  : 'Perbarui Absen'
                                : language === 'en'
                                  ? 'Check In / Fill in Web'
                                  : 'Check In / Isi di Web'}
                          </span>
                        </button>
                      )}

                      {!isWindowOpen && canEditAfterClose && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingSessionId(null);
                            } else {
                              setEditingSessionId(session.sessionId);
                              if (override?.note && !sessionNotes[session.sessionId]) {
                                setSessionNotes((prev) => ({
                                  ...prev,
                                  [session.sessionId]: override.note || '',
                                }));
                              }
                            }
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[var(--ink)] text-[12.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[var(--yellow)]" />
                          <span>
                            {isEditing
                              ? language === 'en'
                                ? 'Close'
                                : 'Tutup'
                              : language === 'en'
                                ? 'Manual Override'
                                : 'Override Manual'}
                          </span>
                        </button>
                      )}

                      <a
                        href={session.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] whitespace-nowrap"
                      >
                        <span>{t.openAttendancePage}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {showForm && (() => {
                    const canSubmitToMoodle =
                      hasMoodleStatuses && (session.canTakeAttendance || Boolean(session.canEdit));
                    const preferWebPrimary = !session.canTakeAttendance;
                    return (
                    <div className="space-y-2.5 pt-3 border-t border-[var(--line)]">
                      {effectiveLabel && (
                        <div className="rounded-[12px] border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                          <span>
                            {language === 'en'
                              ? `Warning: Attendance for this session is already filled (${effectiveLabel} · ${effectiveSource === 'web' ? 'Web' : 'Moodle'}). Saving again will overwrite the existing status.`
                              : `Peringatan: Presensi sesi ini sudah diisi (${effectiveLabel} · ${effectiveSource === 'web' ? 'Web' : 'Moodle'}). Menyimpan lagi akan memperbarui status yang sudah ada.`}
                          </span>
                        </div>
                      )}
                      {!canSubmitToMoodle && (
                        <p className="text-[12px] text-[var(--muted)]">
                          {language === 'en'
                            ? 'Moodle self check-in is closed for this session. Record or edit your status in FrogyStudy Web below.'
                            : 'Absen mandiri Moodle untuk sesi ini sedang ditutup. Catat atau edit status kehadiranmu di Web di bawah.'}
                        </p>
                      )}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        {hasMoodleStatuses ? (
                          <select
                            value={selectedId}
                            onChange={(e) => {
                              const nextId = Number(e.target.value);
                              const opt = session.statuses.find((s) => s.id === nextId);
                              setSelectedSessionStatus((prev) => ({
                                ...prev,
                                [session.sessionId]: nextId,
                              }));
                              if (opt) {
                                setSessionFallbackKey((prev) => ({
                                  ...prev,
                                  [session.sessionId]: mapAcronymOrLabelToStatusKey(
                                    opt.acronym,
                                    opt.description
                                  ),
                                }));
                              }
                            }}
                            className="min-h-[42px] px-3 py-1.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                          >
                            {session.statuses.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.description} ({st.acronym})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <select
                            value={selectedWebKey}
                            onChange={(e) =>
                              setSessionFallbackKey((prev) => ({
                                ...prev,
                                [session.sessionId]: e.target.value as AttendanceStatusKey,
                              }))
                            }
                            className="min-h-[42px] px-3 py-1.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                          >
                            <option value="present">{t.presentShort}</option>
                            <option value="late">{t.lateShort}</option>
                            <option value="excused">{t.excusedShort}</option>
                            <option value="absent">{t.absentShort}</option>
                          </select>
                        )}

                        {canSubmitToMoodle && (
                          <div className="relative flex-1 min-w-0">
                            <KeyRound className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={sessionPassword[session.sessionId] || ''}
                              onChange={(e) =>
                                setSessionPassword((prev) => ({
                                  ...prev,
                                  [session.sessionId]: e.target.value,
                                }))
                              }
                              placeholder={t.attendancePasswordPlaceholder}
                              className="w-full min-h-[42px] pl-9 pr-3 py-1.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                            />
                          </div>
                        )}

                        <input
                          type="text"
                          value={sessionNotes[session.sessionId] || ''}
                          onChange={(e) =>
                            setSessionNotes((prev) => ({
                              ...prev,
                              [session.sessionId]: e.target.value,
                            }))
                          }
                          placeholder={
                            language === 'en'
                              ? 'Session note (optional)...'
                              : 'Catatan sesi (opsional)...'
                          }
                          className="flex-1 min-w-0 min-h-[42px] px-3 py-1.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canSubmitToMoodle && !preferWebPrimary && (
                          <button
                            type="button"
                            disabled={submittingSessionId === session.sessionId}
                            onClick={() => handleSubmitMoodleAttendance(session)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[12px] bg-[var(--green)] hover:bg-[var(--green-dark)] disabled:opacity-60 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
                          >
                            {submittingSessionId === session.sessionId ? (
                              <span>{t.markingAttendanceBtn}</span>
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4" />
                                <span>
                                  {effectiveLabel
                                    ? language === 'en'
                                      ? 'Update in Moodle'
                                      : 'Perbarui di Moodle'
                                    : t.markAttendanceBtn}
                                </span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={submittingSessionId === session.sessionId}
                          onClick={() => handleSaveSessionWebOnly(session, spaceType)}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[12px] text-[13px] whitespace-nowrap cursor-pointer transition-colors ${
                            preferWebPrimary || !canSubmitToMoodle
                              ? 'bg-[var(--green)] hover:bg-[var(--green-dark)] text-white font-bold'
                              : 'border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] font-semibold text-[var(--ink)]'
                          }`}
                        >
                          <Check
                            className={`w-4 h-4 ${
                              preferWebPrimary || !canSubmitToMoodle
                                ? 'text-white'
                                : 'text-[var(--green)]'
                            }`}
                          />
                          <span>
                            {language === 'en' ? 'Save in Web' : 'Simpan di Web'}
                          </span>
                        </button>

                        {canSubmitToMoodle && preferWebPrimary && (
                          <button
                            type="button"
                            disabled={submittingSessionId === session.sessionId}
                            onClick={() => handleSubmitMoodleAttendance(session)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] disabled:opacity-60 text-[var(--ink)] text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <CheckCircle2 className="w-4 h-4 text-[var(--green)]" />
                            <span>
                              {submittingSessionId === session.sessionId
                                ? t.markingAttendanceBtn
                                : effectiveLabel
                                  ? language === 'en'
                                    ? 'Update in Moodle'
                                    : 'Perbarui di Moodle'
                                  : t.markAttendanceBtn}
                            </span>
                          </button>
                        )}

                        {isEditing && (
                          <button
                            type="button"
                            onClick={() => setEditingSessionId(null)}
                            className="min-h-[40px] px-3 py-2 rounded-[12px] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                          >
                            {language === 'en' ? 'Cancel' : 'Batal'}
                          </button>
                        )}
                      </div>

                      {errInfo && (
                        <div className="rounded-[12px] border border-rose-500/35 bg-rose-500/10 p-3 text-[13px] text-rose-700 dark:text-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <p className="min-w-0">{errInfo.message}</p>
                          <button
                            type="button"
                            onClick={() => handleSaveSessionWebOnly(session, spaceType)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[var(--surface)] border border-[var(--line)] text-[12px] font-bold text-[var(--ink)] hover:border-[var(--green)] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5 text-[var(--green)]" />
                            <span>
                              {language === 'en'
                                ? 'Save in Web Instead'
                                : 'Simpan di Web Saja'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                    );
                  })()}
                </article>
              );
            })}

            {(spaceActivitiesWithoutSessions.length > 0 || fallbackCoursesForSpace.length > 0) && (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {spaceActivitiesWithoutSessions.map((act) => {
                  const actEditKey = `${spaceType}::${act.instanceId}`;
                  const isFillingActivity = editingActivityId === actEditKey;
                  const matchedActCourse = state?.courses.find(
                    (c) =>
                      c.moodleCourseId === act.courseId ||
                      c.shortname.toLowerCase() === act.courseShortname.toLowerCase()
                  );
                  const actCourseKey =
                    matchedActCourse?.id ||
                    courseIdByMoodleId.get(act.courseId) ||
                    `scourse_${act.courseId}`;
                  const defaultActOcc = !isLecture
                    ? act.groupName || courseOccMap[actCourseKey] || ''
                    : act.groupName || '';
                  const recordedForActivityState = getCourseAttendanceFillState(
                    spaceType,
                    {
                      id: actCourseKey,
                      moodleCourseId: act.courseId,
                      shortname: act.courseShortname,
                    },
                    isFillingActivity ? activityDraftDate : undefined,
                    isFillingActivity ? activityDraftOcc : defaultActOcc
                  );
                  const latestRecord = recordedForActivityState.latest;
                  const latestMeta = latestRecord
                    ? getWebStatusMeta(latestRecord.statusKey, language === 'en')
                    : null;
                  const filledToday = recordedForActivityState.todayMatches.length > 0;
                  const actDupKey = `act::${spaceType}::${act.instanceId}::${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)}::${(activityDraftOcc.trim() || defaultActOcc || '').trim()}`;
                  const actAlreadyFilledOnDate = recordedForActivityState.dateMatches.length > 0;
                  const isActConfirmingDup = confirmDuplicateFillKey === actDupKey;
                  const actOccListId = `act-occ-datalist-${spaceType}-${act.instanceId}`;
                  const actOccOptions = Array.from(
                    new Set([
                      ...(occOptionsByCourse.get(act.courseId) || []),
                      ...COMMON_TUTORIAL_OCC_PRESETS,
                    ])
                  );
                  return (
                    <div
                      key={`${spaceType}-${act.courseId}-${act.instanceId}`}
                      className="rounded-[14px] border border-[var(--line)] bg-[var(--soft)]/25 p-3.5 sm:p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px]">
                            <span className="font-bold text-[var(--blue)]">
                              {act.courseShortname}
                            </span>
                            <span className="text-[var(--muted)]">·</span>
                            <span className="font-semibold text-[var(--muted)]">
                              {isLecture ? 'Lecture' : 'Tutorial'}
                            </span>
                            {defaultActOcc && (
                              <>
                                <span className="text-[var(--muted)]">·</span>
                                <span className="font-semibold text-[var(--green-dark)]">
                                  {defaultActOcc}
                                </span>
                              </>
                            )}
                            {latestRecord && latestMeta ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[11px] font-semibold border whitespace-nowrap ${latestMeta.badgeCls}`}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>
                                  {filledToday
                                    ? language === 'en'
                                      ? `Filled Today · ${latestRecord.statusLabel}`
                                      : `Sudah Diisi Hari Ini · ${latestRecord.statusLabel}`
                                    : language === 'en'
                                      ? `Filled (${recordedForActivityState.totalCount}) · ${latestRecord.statusLabel}`
                                      : `Sudah Diisi (${recordedForActivityState.totalCount}) · ${latestRecord.statusLabel}`}
                                </span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-[8px] text-[11px] font-semibold border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] whitespace-nowrap">
                                {language === 'en' ? 'Not Filled' : 'Belum Diisi'}
                              </span>
                            )}
                          </div>
                          <p className="text-[14px] font-bold text-[var(--ink)] truncate">
                            {act.name}
                          </p>
                          {latestRecord && (
                            <p className="text-[12px] text-[var(--muted)] truncate">
                              {language === 'en' ? 'Last saved:' : 'Terakhir disimpan:'}{' '}
                              {latestRecord.occ ? `${latestRecord.occ} · ` : ''}
                              {latestRecord.ymd ? `${latestRecord.ymd} · ` : ''}
                              {latestRecord.note || latestRecord.statusLabel}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleSwitchMoodleItemType(
                              `act_${act.instanceId}`,
                              isLecture ? 'tutorial' : 'lecture'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] text-[11.5px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>{oppositeLabel}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDuplicateFillKey(null);
                            if (isFillingActivity) {
                              setEditingActivityId(null);
                            } else {
                              setEditingActivityId(actEditKey);
                              setActivityDraftStatus('present');
                              setActivityDraftOcc(defaultActOcc);
                              setActivityDraftDate(toLocalDateTimeInput());
                              setActivityDraftNote('');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[12.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>
                            {isFillingActivity
                              ? language === 'en'
                                ? 'Close'
                                : 'Tutup'
                              : language === 'en'
                                ? 'Fill in Web'
                                : 'Isi di Web'}
                          </span>
                        </button>
                        <a
                          href={act.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[var(--ink)] text-[12.5px] font-semibold whitespace-nowrap transition-colors"
                        >
                          <span>{t.openAttendancePage}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      {isFillingActivity && (
                        <div className="pt-3 border-t border-[var(--line)] space-y-2.5">
                          {actAlreadyFilledOnDate && (
                            <div className="rounded-[10px] border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:text-amber-200 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                              <span>
                                {language === 'en'
                                  ? `Warning: Attendance for ${act.courseShortname}${activityDraftOcc.trim() ? ` (${activityDraftOcc.trim()})` : ''} on ${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)} is already filled (${recordedForActivityState.dateMatches[0].statusLabel}${recordedForActivityState.dateMatches[0].note ? ` · "${recordedForActivityState.dateMatches[0].note}"` : ''}).`
                                  : `Peringatan: Presensi ${act.courseShortname}${activityDraftOcc.trim() ? ` (${activityDraftOcc.trim()})` : ''} tanggal ${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)} sudah diisi (${recordedForActivityState.dateMatches[0].statusLabel}${recordedForActivityState.dateMatches[0].note ? ` · "${recordedForActivityState.dateMatches[0].note}"` : ''}).`}
                              </span>
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              value={activityDraftStatus}
                              onChange={(e) =>
                                setActivityDraftStatus(e.target.value as AttendanceStatusKey)
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                            >
                              <option value="present">{t.presentShort}</option>
                              <option value="late">{t.lateShort}</option>
                              <option value="excused">{t.excusedShort}</option>
                              <option value="absent">{t.absentShort}</option>
                            </select>
                            <div className="min-w-0">
                              <input
                                type="text"
                                list={!isLecture ? actOccListId : undefined}
                                value={activityDraftOcc}
                                onChange={(e) => {
                                  setConfirmDuplicateFillKey(null);
                                  setActivityDraftOcc(e.target.value);
                                }}
                                placeholder={
                                  isLecture
                                    ? language === 'en'
                                      ? 'Class/Tag (optional)'
                                      : 'Grup/Tag (opsional)'
                                    : language === 'en'
                                      ? 'Tutorial Occ (e.g. Occ 2)'
                                      : 'Tutorial Occ (mis. Occ 2)'
                                }
                                className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                              />
                              {!isLecture && (
                                <datalist id={actOccListId}>
                                  {actOccOptions.map((opt) => (
                                    <option key={opt} value={opt} />
                                  ))}
                                </datalist>
                              )}
                            </div>
                            <input
                              type="datetime-local"
                              value={activityDraftDate}
                              onChange={(e) => {
                                setConfirmDuplicateFillKey(null);
                                setActivityDraftDate(e.target.value);
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                            />
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={activityDraftNote}
                              onChange={(e) => setActivityDraftNote(e.target.value)}
                              placeholder={
                                language === 'en'
                                  ? 'Meeting note (e.g. Week 8)...'
                                  : 'Catatan pertemuan (mis. Pertemuan 8)...'
                              }
                              className="flex-1 min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveActivityWebAttendance(act, spaceType)}
                              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] text-white text-[13px] font-bold whitespace-nowrap cursor-pointer ${
                                isActConfirmingDup
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-[var(--green)] hover:bg-[var(--green-dark)]'
                              }`}
                            >
                              {isActConfirmingDup ? (
                                <AlertTriangle className="w-4 h-4" />
                              ) : (
                                <Check className="w-4 h-4" />
                              )}
                              <span>
                                {isActConfirmingDup
                                  ? language === 'en'
                                    ? 'Save Anyway'
                                    : 'Tetap Simpan'
                                  : language === 'en'
                                    ? 'Save Attendance'
                                    : 'Simpan Presensi'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDuplicateFillKey(null);
                                setEditingActivityId(null);
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-[10px] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                            >
                              {language === 'en' ? 'Cancel' : 'Batal'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {fallbackCoursesForSpace.map((course) => {
                  const courseCardKey = `${spaceType}::course::${course.id}`;
                  const isFillingCourse = editingActivityId === courseCardKey;
                  const defaultCourseOcc = !isLecture ? courseOccMap[course.id] || '' : '';
                  const courseFillState = getCourseAttendanceFillState(
                    spaceType,
                    course,
                    isFillingCourse ? activityDraftDate : undefined,
                    isFillingCourse ? activityDraftOcc : defaultCourseOcc
                  );
                  const latestRecord = courseFillState.latest;
                  const latestMeta = latestRecord
                    ? getWebStatusMeta(latestRecord.statusKey, language === 'en')
                    : null;
                  const filledToday = courseFillState.todayMatches.length > 0;
                  const courseDupKey = `course::${courseCardKey}::${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)}::${(activityDraftOcc.trim() || defaultCourseOcc || '').trim()}`;
                  const courseAlreadyFilledOnDate = courseFillState.dateMatches.length > 0;
                  const isCourseConfirmingDup = confirmDuplicateFillKey === courseDupKey;
                  const courseOccListId = `course-occ-datalist-${spaceType}-${course.id}`;
                  const courseOccOptions = Array.from(
                    new Set([
                      ...(occOptionsByCourse.get(course.moodleCourseId) || []),
                      ...COMMON_TUTORIAL_OCC_PRESETS,
                    ])
                  );
                  return (
                    <div
                      key={courseCardKey}
                      className="rounded-[14px] border border-[var(--line)] bg-[var(--soft)]/25 p-3.5 sm:p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px]">
                            <span className="font-bold text-[var(--blue)]">
                              {course.shortname}
                            </span>
                            <span className="text-[var(--muted)]">·</span>
                            <span className="font-semibold text-[var(--muted)]">
                              {isLecture ? 'Lecture' : 'Tutorial'}
                            </span>
                            {defaultCourseOcc && (
                              <>
                                <span className="text-[var(--muted)]">·</span>
                                <span className="font-semibold text-[var(--green-dark)]">
                                  {defaultCourseOcc}
                                </span>
                              </>
                            )}
                            {latestRecord && latestMeta ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[11px] font-semibold border whitespace-nowrap ${latestMeta.badgeCls}`}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>
                                  {filledToday
                                    ? language === 'en'
                                      ? `Filled Today · ${latestRecord.statusLabel}`
                                      : `Sudah Diisi Hari Ini · ${latestRecord.statusLabel}`
                                    : language === 'en'
                                      ? `Filled (${courseFillState.totalCount}) · ${latestRecord.statusLabel}`
                                      : `Sudah Diisi (${courseFillState.totalCount}) · ${latestRecord.statusLabel}`}
                                </span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-[8px] text-[11px] font-semibold border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] whitespace-nowrap">
                                {language === 'en' ? 'Not Filled' : 'Belum Diisi'}
                              </span>
                            )}
                          </div>
                          <p className="text-[14px] font-bold text-[var(--ink)] truncate">
                            {course.fullname}
                          </p>
                          {latestRecord && (
                            <p className="text-[12px] text-[var(--muted)] truncate">
                              {language === 'en' ? 'Last saved:' : 'Terakhir disimpan:'}{' '}
                              {latestRecord.occ ? `${latestRecord.occ} · ` : ''}
                              {latestRecord.ymd ? `${latestRecord.ymd} · ` : ''}
                              {latestRecord.note || latestRecord.statusLabel}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDuplicateFillKey(null);
                            if (isFillingCourse) {
                              setEditingActivityId(null);
                            } else {
                              setEditingActivityId(courseCardKey);
                              setActivityDraftStatus('present');
                              setActivityDraftOcc(defaultCourseOcc);
                              setActivityDraftDate(toLocalDateTimeInput());
                              setActivityDraftNote('');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[12.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>
                            {isFillingCourse
                              ? language === 'en'
                                ? 'Close'
                                : 'Tutup'
                              : language === 'en'
                                ? 'Fill in Web'
                                : 'Isi di Web'}
                          </span>
                        </button>
                        {state?.connection?.baseUrl && (
                          <a
                            href={`${state.connection.baseUrl.replace(/\/+$/, '')}/course/view.php?id=${course.moodleCourseId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[var(--ink)] text-[12.5px] font-semibold whitespace-nowrap transition-colors"
                          >
                            <span>{t.openAttendancePage}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>

                      {isFillingCourse && (
                        <div className="pt-3 border-t border-[var(--line)] space-y-2.5">
                          {courseAlreadyFilledOnDate && (
                            <div className="rounded-[10px] border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:text-amber-200 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                              <span>
                                {language === 'en'
                                  ? `Warning: Attendance for ${course.shortname}${activityDraftOcc.trim() ? ` (${activityDraftOcc.trim()})` : ''} on ${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)} is already filled (${courseFillState.dateMatches[0].statusLabel}${courseFillState.dateMatches[0].note ? ` · "${courseFillState.dateMatches[0].note}"` : ''}).`
                                  : `Peringatan: Presensi ${course.shortname}${activityDraftOcc.trim() ? ` (${activityDraftOcc.trim()})` : ''} tanggal ${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)} sudah diisi (${courseFillState.dateMatches[0].statusLabel}${courseFillState.dateMatches[0].note ? ` · "${courseFillState.dateMatches[0].note}"` : ''}).`}
                              </span>
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              value={activityDraftStatus}
                              onChange={(e) =>
                                setActivityDraftStatus(e.target.value as AttendanceStatusKey)
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                            >
                              <option value="present">{t.presentShort}</option>
                              <option value="late">{t.lateShort}</option>
                              <option value="excused">{t.excusedShort}</option>
                              <option value="absent">{t.absentShort}</option>
                            </select>
                            <div className="min-w-0">
                              <input
                                type="text"
                                list={!isLecture ? courseOccListId : undefined}
                                value={activityDraftOcc}
                                onChange={(e) => {
                                  setConfirmDuplicateFillKey(null);
                                  setActivityDraftOcc(e.target.value);
                                }}
                                placeholder={
                                  isLecture
                                    ? language === 'en'
                                      ? 'Class/Tag (optional)'
                                      : 'Grup/Tag (opsional)'
                                    : language === 'en'
                                      ? 'Tutorial Occ (e.g. Occ 2)'
                                      : 'Tutorial Occ (mis. Occ 2)'
                                }
                                className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                              />
                              {!isLecture && (
                                <datalist id={courseOccListId}>
                                  {courseOccOptions.map((opt) => (
                                    <option key={opt} value={opt} />
                                  ))}
                                </datalist>
                              )}
                            </div>
                            <input
                              type="datetime-local"
                              value={activityDraftDate}
                              onChange={(e) => {
                                setConfirmDuplicateFillKey(null);
                                setActivityDraftDate(e.target.value);
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                            />
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={activityDraftNote}
                              onChange={(e) => setActivityDraftNote(e.target.value)}
                              placeholder={
                                language === 'en'
                                  ? 'Meeting note (e.g. Week 8)...'
                                  : 'Catatan pertemuan (mis. Pertemuan 8)...'
                              }
                              className="flex-1 min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveCourseWebAttendance(course, spaceType)}
                              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] text-white text-[13px] font-semibold whitespace-nowrap cursor-pointer ${
                                isCourseConfirmingDup
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-[var(--green)] hover:bg-[var(--green-dark)]'
                              }`}
                            >
                              {isCourseConfirmingDup ? (
                                <AlertTriangle className="w-4 h-4" />
                              ) : (
                                <Check className="w-4 h-4" />
                              )}
                              <span>
                                {isCourseConfirmingDup
                                  ? language === 'en'
                                    ? 'Save Anyway'
                                    : 'Tetap Simpan'
                                  : language === 'en'
                                    ? 'Save Attendance'
                                    : 'Simpan Presensi'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDuplicateFillKey(null);
                                setEditingActivityId(null);
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-[10px] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                            >
                              {language === 'en' ? 'Cancel' : 'Batal'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          );
        })()}

        {/* Quick Manual Entry Form for this Space */}
        {visibleCourses.length > 0 && (() => {
          const quickTargetCourseId = isLecture
            ? lectureManualDraft.courseId || filteredCourses[0]?.id || visibleCourses[0]?.id || ''
            : manualLogCourseId && filteredCourses.some((c) => c.id === manualLogCourseId)
              ? manualLogCourseId
              : filteredCourses[0]?.id || visibleCourses[0]?.id || '';
          const quickTargetCourse =
            (state?.courses || []).find((c) => c.id === quickTargetCourseId) ||
            visibleCourses[0];
          const quickTargetOcc = isLecture
            ? lectureManualDraft.occ
            : manualLogOccEdited
              ? manualLogOcc
              : manualLogOcc || courseOccMap[quickTargetCourseId] || '';
          const quickTargetDate = isLecture ? lectureManualDraft.date : manualLogDate;
          const quickFormFillState = quickTargetCourse
            ? getCourseAttendanceFillState(
                spaceType,
                quickTargetCourse,
                quickTargetDate,
                quickTargetOcc
              )
            : null;
          const quickManualDupKey = `manual::${spaceType}::${quickTargetCourseId}::${(quickTargetDate || toLocalDateTimeInput()).slice(0, 10)}::${quickTargetOcc.trim()}`;
          const isQuickManualConfirmingDup = confirmDuplicateFillKey === quickManualDupKey;
          const isQuickAlreadyFilled = Boolean(
            quickFormFillState && quickFormFillState.dateMatches.length > 0
          );

          return (
          <form
            onSubmit={(e) => handleManualTypedAttendanceLog(e, spaceType)}
            className="px-4 sm:px-6 py-4 bg-[var(--soft)]/15 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3">
              <div className="xl:col-span-4 min-w-0">
                <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                  {isLecture
                    ? language === 'en'
                      ? 'Quick Lecture Log · Course'
                      : 'Catat Absen Lecture · Mata Kuliah'
                    : language === 'en'
                      ? 'Quick Tutorial Log · Course'
                      : 'Catat Absen Tutorial · Mata Kuliah'}
                </label>
                <select
                  value={quickTargetCourseId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setConfirmDuplicateFillKey(null);
                    if (isLecture) {
                      setLectureManualDraft((prev) => ({ ...prev, courseId: nextId }));
                    } else {
                      setManualLogCourseId(nextId);
                      setManualLogOcc(courseOccMap[nextId] || '');
                      setManualLogOccEdited(false);
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                >
                  {visibleCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.shortname} — {c.fullname}
                    </option>
                  ))}
                </select>
              </div>

              <div className="xl:col-span-3 min-w-0">
                <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                  {isLecture
                    ? language === 'en'
                      ? 'Session / Group (opt.)'
                      : 'Sesi / Kelompok (ops.)'
                    : 'Tutorial Occ'}
                </label>
                <input
                  type="text"
                  value={quickTargetOcc}
                  onChange={(e) => {
                    const val = e.target.value;
                    setConfirmDuplicateFillKey(null);
                    if (isLecture) {
                      setLectureManualDraft((prev) => ({ ...prev, occ: val }));
                    } else {
                      setManualLogOcc(val);
                      setManualLogOccEdited(true);
                    }
                  }}
                  placeholder={
                    isLecture
                      ? language === 'en'
                        ? 'e.g. Week 7 / Hall A'
                        : 'mis. Pertemuan 7'
                      : language === 'en'
                        ? 'e.g. Occ 2'
                        : 'mis. Occ 2'
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>

              <div className="xl:col-span-2 min-w-0">
                <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                  {t.manualEntryStatusLabel}
                </label>
                <select
                  value={isLecture ? lectureManualDraft.status : manualLogStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value as AttendanceStatusKey;
                    if (isLecture) {
                      setLectureManualDraft((prev) => ({ ...prev, status: nextStatus }));
                    } else {
                      setManualLogStatus(nextStatus);
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                >
                  <option value="present">{t.presentShort}</option>
                  <option value="late">{t.lateShort}</option>
                  <option value="excused">{t.excusedShort}</option>
                  <option value="absent">{t.absentShort}</option>
                </select>
              </div>

              <div className="xl:col-span-3 min-w-0">
                <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                  {language === 'en' ? 'Date & Time' : 'Tanggal & Jam'}
                </label>
                <input
                  type="datetime-local"
                  value={quickTargetDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setConfirmDuplicateFillKey(null);
                    if (isLecture) {
                      setLectureManualDraft((prev) => ({ ...prev, date: val }));
                    } else {
                      setManualLogDate(val);
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>
            </div>

            {isQuickAlreadyFilled && quickFormFillState && quickTargetCourse && (
              <div className="rounded-[10px] border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                <span>
                  {language === 'en'
                    ? `Warning: Attendance for ${quickTargetCourse.shortname}${quickTargetOcc.trim() ? ` (${quickTargetOcc.trim()})` : ''} on ${(quickTargetDate || toLocalDateTimeInput()).slice(0, 10)} is already filled (${quickFormFillState.dateMatches[0].statusLabel}${quickFormFillState.dateMatches[0].note ? ` · "${quickFormFillState.dateMatches[0].note}"` : ''}).`
                    : `Peringatan: Presensi ${quickTargetCourse.shortname}${quickTargetOcc.trim() ? ` (${quickTargetOcc.trim()})` : ''} tanggal ${(quickTargetDate || toLocalDateTimeInput()).slice(0, 10)} sudah diisi (${quickFormFillState.dateMatches[0].statusLabel}${quickFormFillState.dateMatches[0].note ? ` · "${quickFormFillState.dateMatches[0].note}"` : ''}).`}
                </span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={isLecture ? lectureManualDraft.note : manualLogNote}
                onChange={(e) => {
                  const val = e.target.value;
                  if (isLecture) {
                    setLectureManualDraft((prev) => ({ ...prev, note: val }));
                  } else {
                    setManualLogNote(val);
                  }
                }}
                placeholder={
                  isLecture
                    ? language === 'en'
                      ? 'Lecture note (e.g. Week 8 Slide Topic)...'
                      : 'Catatan kuliah (mis. Pertemuan 8, QR)...'
                    : language === 'en'
                      ? 'Tutorial note (e.g. Lab Exercise 4)...'
                      : 'Catatan tutorial (mis. Latihan 4, Praktikum)...'
                }
                className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
              />
              <button
                type="submit"
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[10px] text-white text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isQuickManualConfirmingDup
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : isLecture
                      ? 'bg-[var(--blue)] hover:opacity-90'
                      : 'bg-[var(--green)] hover:bg-[var(--green-dark)]'
                }`}
              >
                {isQuickManualConfirmingDup ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>
                  {isQuickManualConfirmingDup
                    ? language === 'en'
                      ? 'Save Anyway'
                      : 'Tetap Simpan'
                    : isLecture
                      ? language === 'en'
                        ? 'Save Lecture'
                        : 'Simpan Lecture'
                      : language === 'en'
                        ? 'Save Tutorial'
                        : 'Simpan Tutorial'}
                </span>
              </button>
            </div>
          </form>
          );
        })()}

        {/* Per-Course Counters for this Space */}
        <div className="px-4 sm:px-6 py-4 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-1">
            <h5 className="font-display text-[14.5px] font-semibold text-[var(--ink)]">
              {isLecture
                ? language === 'en'
                  ? 'Course Lecture Recap & Quick Fill'
                  : 'Rekap & Isi Presensi Lecture per Mata Kuliah'
                : language === 'en'
                  ? 'Course Tutorial Recap & Quick Fill'
                  : 'Rekap & Isi Presensi Tutorial per Mata Kuliah'}
            </h5>
            <span className="text-[12px] text-[var(--muted)] tabular-nums">
              {filteredCourses.length} {language === 'en' ? 'courses' : 'matkul'}
            </span>
          </div>

          <div className="divide-y divide-[var(--line)]">
            {filteredCourses.map((course) => {
              const log = spacePersonalMap[course.id] || emptyCourseAttendance();
              const totalSessions = log.present + log.late + log.excused + log.absent;
              const attendPct =
                totalSessions > 0
                  ? Math.round(((log.present + log.late + log.excused) / totalSessions) * 100)
                  : 100;
              const editCourseKey = `${spaceType}::${course.id}`;
              const courseRowFillKey = `${spaceType}::rowfill::${course.id}`;
              const isEditingCourse = editingCourseId === editCourseKey;
              const isFillingCourseRow = editingActivityId === courseRowFillKey;
              const activeOcc = !isLecture ? courseOccMap[course.id]?.trim() : undefined;
              const courseOccBreakdown = !isLecture ? tutorialOccStatsByCourse[course.id] || {} : {};
              const occEntries = Object.entries(courseOccBreakdown);
              const rowOccListId = `row-occ-datalist-${spaceType}-${course.id}`;
              const rowOccOptions = Array.from(
                new Set([
                  ...(occOptionsByCourse.get(course.moodleCourseId) || []),
                  ...COMMON_TUTORIAL_OCC_PRESETS,
                ])
              );
              const rowFillState = getCourseAttendanceFillState(
                spaceType,
                course,
                isFillingCourseRow ? activityDraftDate : undefined,
                isFillingCourseRow ? activityDraftOcc : activeOcc
              );
              const rowLatest = rowFillState.latest;
              const rowLatestMeta = rowLatest
                ? getWebStatusMeta(rowLatest.statusKey, language === 'en')
                : null;
              const rowFilledToday = rowFillState.todayMatches.length > 0;
              const todayYmd = toLocalDateTimeInput().slice(0, 10);
              const quickRowDupKey = `quick::${spaceType}::${course.id}::${todayYmd}::${activeOcc || ''}`;
              const isQuickRowConfirmingDup = confirmDuplicateFillKey === quickRowDupKey;
              const rowFormDupKey = `course::${courseRowFillKey}::${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)}::${(activityDraftOcc.trim() || activeOcc || '').trim()}`;
              const isRowFormConfirmingDup = confirmDuplicateFillKey === rowFormDupKey;
              const rowAlreadyFilledOnDate = rowFillState.dateMatches.length > 0;

              return (
                <div key={editCourseKey} className="py-4 first:pt-2 last:pb-1 space-y-3">
                  {/* Row 1: Course Info + Primary Actions (Zero overlap, clean flex-1 min-w-0) */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
                        <span className="font-bold text-[var(--blue)]">
                          {course.shortname}
                        </span>
                        <span className="text-[var(--muted)]">·</span>
                        <span
                          className={`font-bold tabular-nums ${
                            isLecture ? 'text-[var(--blue)]' : 'text-[var(--green-dark)]'
                          }`}
                        >
                          {attendPct}%
                        </span>
                        {activeOcc && (
                          <>
                            <span className="text-[var(--muted)]">·</span>
                            <span className="font-semibold text-[var(--ink)]">{activeOcc}</span>
                          </>
                        )}
                        {rowLatest && rowLatestMeta ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[11px] font-semibold border whitespace-nowrap ${rowLatestMeta.badgeCls}`}
                          >
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>
                              {rowFilledToday
                                ? language === 'en'
                                  ? `Filled Today · ${rowLatest.statusLabel}`
                                  : `Sudah Diisi Hari Ini · ${rowLatest.statusLabel}`
                                : `${rowLatest.statusLabel} (${rowFillState.totalCount}x)`}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-[8px] text-[11px] font-semibold border border-[var(--line)] bg-[var(--soft)]/60 text-[var(--muted)] whitespace-nowrap">
                            {language === 'en' ? 'Status: Not Filled' : 'Status: Belum Diisi'}
                          </span>
                        )}
                      </div>

                      <p className="text-[14.5px] font-bold text-[var(--ink)] leading-snug">
                        {course.fullname}
                      </p>

                      {rowLatest && (
                        <p className="text-[12px] text-[var(--muted)] truncate">
                          {language === 'en' ? 'Last attendance:' : 'Presensi terakhir:'}{' '}
                          {rowLatest.statusLabel}
                          {rowLatest.occ ? ` · ${rowLatest.occ}` : ''}
                          {rowLatest.ymd ? ` · ${rowLatest.ymd}` : ''}
                          {rowLatest.note ? ` · ${rowLatest.note}` : ''}
                        </p>
                      )}

                      {occEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {occEntries.map(([occName, counts]) => {
                            const occTotal =
                              counts.present + counts.late + counts.excused + counts.absent;
                            const occPct =
                              occTotal > 0
                                ? Math.round(
                                    ((counts.present + counts.late + counts.excused) / occTotal) *
                                      100
                                  )
                                : 100;
                            return (
                              <span
                                key={occName}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--soft)]/60 text-[11.5px] font-semibold text-[var(--muted)] whitespace-nowrap tabular-nums"
                              >
                                <span className="text-[var(--ink)]">{occName}</span>
                                <span>·</span>
                                <span>
                                  {counts.present}H · {counts.late}T · {counts.excused}I ·{' '}
                                  {counts.absent}A ({occPct}%)
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDuplicateFillKey(null);
                          if (isFillingCourseRow) {
                            setEditingActivityId(null);
                          } else {
                            setEditingActivityId(courseRowFillKey);
                            setActivityDraftStatus('present');
                            setActivityDraftOcc(activeOcc || '');
                            setActivityDraftDate(toLocalDateTimeInput());
                            setActivityDraftNote('');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[36px] rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white px-3 py-1.5 text-[12.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>
                          {isFillingCourseRow
                            ? language === 'en'
                              ? 'Close'
                              : 'Tutup'
                            : language === 'en'
                              ? 'Fill in Web'
                              : 'Isi di Web'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickLogTypedWithOcc(spaceType, course)}
                        className={`inline-flex items-center gap-1 min-h-[36px] rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold hover:opacity-90 whitespace-nowrap cursor-pointer ${
                          isQuickRowConfirmingDup
                            ? 'bg-amber-600 text-white'
                            : badgeAccent
                        }`}
                      >
                        {isQuickRowConfirmingDup
                          ? language === 'en'
                            ? 'Confirm +1 Anyway'
                            : 'Konfirmasi +1 Lagi'
                          : activeOcc
                            ? `${t.quickLogPresentBtn} (${activeOcc})`
                            : t.quickLogPresentBtn}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingCourse) {
                            setEditingCourseId(null);
                          } else {
                            setEditingCourseId(editCourseKey);
                            setCourseEditCounts({ ...log });
                          }
                        }}
                        className="inline-flex items-center gap-1 min-h-[36px] rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--ink)] hover:border-[var(--green)] whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3 h-3 text-[var(--green)]" />
                        <span>{language === 'en' ? 'Edit Counts' : 'Edit Rekap'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAdjustTypedAttendance(spaceType, course.id, 'reset')}
                        className="min-h-[36px] px-2.5 py-1 rounded-[10px] text-[12px] font-semibold text-[var(--muted)] hover:text-rose-600 hover:bg-rose-500/10 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        {t.resetCounter}
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Dedicated 4-Column Counter Grid (Zero Overflow / Zero Clipping) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        ['present', t.presentShort, 'text-[var(--green-dark)]'],
                        ['late', t.lateShort, 'text-[var(--yellow)]'],
                        ['excused', t.excusedShort, 'text-[var(--blue)]'],
                        ['absent', t.absentShort, 'text-rose-600 dark:text-rose-300'],
                      ] as const
                    ).map(([field, label, colorCls]) => (
                      <div
                        key={field}
                        className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)]/45 px-3 py-1.5 text-[12.5px]"
                      >
                        <span className={`font-semibold truncate ${colorCls}`}>{label}</span>
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleAdjustTypedAttendance(spaceType, course.id, field, -1)
                            }
                            className="w-6 h-6 rounded-[6px] hover:bg-black/10 dark:hover:bg-white/10 font-bold cursor-pointer flex items-center justify-center"
                          >
                            -
                          </button>
                          <span className="font-bold tabular-nums min-w-[18px] text-center text-[var(--ink)]">
                            {log[field]}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleAdjustTypedAttendance(spaceType, course.id, field, 1)
                            }
                            className="w-6 h-6 rounded-[6px] hover:bg-black/10 dark:hover:bg-white/10 font-bold cursor-pointer flex items-center justify-center"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {isQuickRowConfirmingDup && (
                    <div className="rounded-[10px] border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-300" />
                        <span>
                          {language === 'en'
                            ? `Warning: ${course.shortname} attendance is already filled today (${rowFillState.todayMatches[0]?.statusLabel || rowLatest?.statusLabel || 'Present'}). Click "Confirm +1 Anyway" if you want to record another entry.`
                            : `Peringatan: Presensi ${course.shortname} hari ini sudah diisi (${rowFillState.todayMatches[0]?.statusLabel || rowLatest?.statusLabel || 'Hadir'}). Klik "Konfirmasi +1 Lagi" jika tetap ingin menambah.`}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmDuplicateFillKey(null)}
                        className="text-[12px] font-bold underline cursor-pointer"
                      >
                        {language === 'en' ? 'Dismiss' : 'Tutup'}
                      </button>
                    </div>
                  )}

                  {isFillingCourseRow && (
                    <div className="rounded-[12px] border border-[var(--line)] bg-[var(--soft)]/45 p-3.5 space-y-2.5">
                      {rowAlreadyFilledOnDate && (
                        <div className="rounded-[10px] border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                          <span>
                            {language === 'en'
                              ? `Warning: Attendance for ${course.shortname}${activityDraftOcc.trim() ? ` (${activityDraftOcc.trim()})` : ''} on ${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)} is already filled (${rowFillState.dateMatches[0].statusLabel}${rowFillState.dateMatches[0].note ? ` · "${rowFillState.dateMatches[0].note}"` : ''}).`
                              : `Peringatan: Presensi ${course.shortname}${activityDraftOcc.trim() ? ` (${activityDraftOcc.trim()})` : ''} tanggal ${(activityDraftDate || toLocalDateTimeInput()).slice(0, 10)} sudah diisi (${rowFillState.dateMatches[0].statusLabel}${rowFillState.dateMatches[0].note ? ` · "${rowFillState.dateMatches[0].note}"` : ''}).`}
                          </span>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={activityDraftStatus}
                          onChange={(e) =>
                            setActivityDraftStatus(e.target.value as AttendanceStatusKey)
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                        >
                          <option value="present">{t.presentShort}</option>
                          <option value="late">{t.lateShort}</option>
                          <option value="excused">{t.excusedShort}</option>
                          <option value="absent">{t.absentShort}</option>
                        </select>
                        <div className="min-w-0">
                          <input
                            type="text"
                            list={!isLecture ? rowOccListId : undefined}
                            value={activityDraftOcc}
                            onChange={(e) => {
                              setConfirmDuplicateFillKey(null);
                              setActivityDraftOcc(e.target.value);
                            }}
                            placeholder={
                              isLecture
                                ? language === 'en'
                                  ? 'Class/Tag (optional)'
                                  : 'Grup/Tag (opsional)'
                                : language === 'en'
                                  ? 'Tutorial Occ (e.g. Occ 2)'
                                  : 'Tutorial Occ (mis. Occ 2)'
                            }
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                          />
                          {!isLecture && (
                            <datalist id={rowOccListId}>
                              {rowOccOptions.map((opt) => (
                                <option key={opt} value={opt} />
                              ))}
                            </datalist>
                          )}
                        </div>
                        <input
                          type="datetime-local"
                          value={activityDraftDate}
                          onChange={(e) => {
                            setConfirmDuplicateFillKey(null);
                            setActivityDraftDate(e.target.value);
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                        />
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={activityDraftNote}
                          onChange={(e) => setActivityDraftNote(e.target.value)}
                          placeholder={
                            language === 'en'
                              ? 'Meeting note (e.g. Week 8)...'
                              : 'Catatan pertemuan (mis. Pertemuan 8)...'
                          }
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCourseWebAttendance(course, spaceType)}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] text-white text-[13px] font-bold whitespace-nowrap cursor-pointer ${
                            isRowFormConfirmingDup
                              ? 'bg-amber-600 hover:bg-amber-700'
                              : 'bg-[var(--green)] hover:bg-[var(--green-dark)]'
                          }`}
                        >
                          {isRowFormConfirmingDup ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : (
                            <Check className="w-4 h-4" />
                          )}
                          <span>
                            {isRowFormConfirmingDup
                              ? language === 'en'
                                ? 'Save Anyway'
                                : 'Tetap Simpan'
                              : language === 'en'
                                ? 'Save Attendance'
                                : 'Simpan Presensi'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDuplicateFillKey(null);
                            setEditingActivityId(null);
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-[10px] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {language === 'en' ? 'Cancel' : 'Batal'}
                        </button>
                      </div>
                    </div>
                  )}

                  {isEditingCourse && (
                    <div className="rounded-[12px] border border-[var(--line)] bg-[var(--soft)]/45 p-3.5 flex flex-wrap items-end gap-2.5">
                      {(
                        [
                          ['present', t.presentShort],
                          ['late', t.lateShort],
                          ['excused', t.excusedShort],
                          ['absent', t.absentShort],
                        ] as const
                      ).map(([field, label]) => (
                        <label
                          key={field}
                          className="flex flex-col gap-1 text-[12px] font-semibold text-[var(--muted)]"
                        >
                          <span>{label}</span>
                          <input
                            type="number"
                            min={0}
                            value={courseEditCounts[field]}
                            onChange={(e) =>
                              setCourseEditCounts((prev) => ({
                                ...prev,
                                [field]: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-20 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-bold tabular-nums text-[var(--ink)]"
                          />
                        </label>
                      ))}
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => setEditingCourseId(null)}
                          className="min-h-[36px] px-3 py-1.5 rounded-[10px] text-[12.5px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {language === 'en' ? 'Cancel' : 'Batal'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveTypedCourseEditCounts(spaceType, course.id)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-3.5 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[12.5px] font-bold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{language === 'en' ? 'Save' : 'Simpan'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Editable History for this Space */}
        {spaceEntries.length > 0 && (
          <div className="px-4 sm:px-6 py-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h5 className="font-display text-[14.5px] font-semibold text-[var(--ink)]">
                {isLecture
                  ? language === 'en'
                    ? 'Lecture Attendance History (Editable)'
                    : 'Riwayat Absen Lecture (Bisa Diedit)'
                  : language === 'en'
                    ? 'Tutorial Attendance History (Editable)'
                    : 'Riwayat Absen Tutorial (Bisa Diedit)'}
              </h5>
              <span className="text-[12px] text-[var(--muted)] tabular-nums">
                {spaceEntries.length} {language === 'en' ? 'entries' : 'catatan'}
              </span>
            </div>
            <div className="divide-y divide-[var(--line)]">
              {spaceEntries.slice(0, 30).map((entry) => {
                const meta = getWebStatusMeta(entry.status, language === 'en');
                const isEditingEntry = editingEntryId === entry.id;
                return (
                  <div key={entry.id} className="py-2.5 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                          <span className="font-bold text-[var(--blue)]">
                            {entry.courseShortname}
                          </span>
                          <span className="text-[var(--muted)]">·</span>
                          <span className="font-semibold text-[var(--muted)]">
                            {isLecture ? 'Lecture' : 'Tutorial'}
                          </span>
                          {entry.occ && (
                            <>
                              <span className="text-[var(--muted)]">·</span>
                              <span className="font-semibold text-[var(--ink)]">
                                {entry.occ}
                              </span>
                            </>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-[8px] font-semibold border whitespace-nowrap ${meta.badgeCls}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-[var(--muted)] tabular-nums">
                            {entry.date ? new Date(entry.date).toLocaleString(t.locale) : ''}
                          </span>
                        </div>
                        {entry.note && (
                          <p className="text-[13px] text-[var(--ink)] truncate">{entry.note}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditingEntry) {
                              setEditingEntryId(null);
                            } else {
                              setEditingEntryId(entry.id);
                              setEntryEditDraft({
                                status: entry.status,
                                sessionType: resolveEntrySessionType(entry),
                                occ:
                                  entry.occ ||
                                  (resolveEntrySessionType(entry) === 'tutorial'
                                    ? courseOccMap[entry.courseId] || ''
                                    : ''),
                                date: entry.date,
                                note: entry.note,
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] text-[12px] font-semibold text-[var(--ink)] hover:border-[var(--green)] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3 text-[var(--green)]" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry)}
                          aria-label={language === 'en' ? 'Delete entry' : 'Hapus catatan'}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditingEntry && (
                      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--soft)]/45 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-center">
                        <select
                          value={entryEditDraft.sessionType}
                          onChange={(e) =>
                            setEntryEditDraft((prev) => ({
                              ...prev,
                              sessionType: e.target.value as AttendanceSessionType,
                            }))
                          }
                          className="lg:col-span-2 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                        >
                          <option value="lecture">Lecture</option>
                          <option value="tutorial">Tutorial</option>
                        </select>
                        <select
                          value={entryEditDraft.status}
                          onChange={(e) =>
                            setEntryEditDraft((prev) => ({
                              ...prev,
                              status: e.target.value as AttendanceStatusKey,
                            }))
                          }
                          className="lg:col-span-2 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                        >
                          <option value="present">{t.presentShort}</option>
                          <option value="late">{t.lateShort}</option>
                          <option value="excused">{t.excusedShort}</option>
                          <option value="absent">{t.absentShort}</option>
                        </select>
                        <input
                          type="text"
                          value={entryEditDraft.occ}
                          onChange={(e) =>
                            setEntryEditDraft((prev) => ({ ...prev, occ: e.target.value }))
                          }
                          placeholder={
                            entryEditDraft.sessionType === 'tutorial'
                              ? 'Tutorial Occ...'
                              : language === 'en'
                                ? 'Group / Tag...'
                                : 'Grup / Tag...'
                          }
                          className="lg:col-span-2 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                        />
                        <input
                          type="datetime-local"
                          value={entryEditDraft.date}
                          onChange={(e) =>
                            setEntryEditDraft((prev) => ({ ...prev, date: e.target.value }))
                          }
                          className="lg:col-span-3 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                        />
                        <input
                          type="text"
                          value={entryEditDraft.note}
                          onChange={(e) =>
                            setEntryEditDraft((prev) => ({ ...prev, note: e.target.value }))
                          }
                          placeholder={language === 'en' ? 'Note...' : 'Catatan...'}
                          className="sm:col-span-2 lg:col-span-3 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                        />
                        <div className="sm:col-span-2 lg:col-span-12 flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingEntryId(null)}
                            className="min-h-[34px] px-3 py-1 rounded-[10px] text-[12px] font-semibold text-[var(--muted)] cursor-pointer"
                          >
                            {language === 'en' ? 'Cancel' : 'Batal'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditedEntry(entry)}
                            className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 rounded-[10px] bg-[var(--green)] text-white text-[12px] font-bold cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{language === 'en' ? 'Save' : 'Simpan'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (loadingInitial) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-[var(--muted)]">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--green)]" />
        <p className="text-[14px] font-medium">{t.loading}</p>
      </div>
    );
  }

  const showOnboardingWizard = !state?.connected || reconnectingMode;
  const activeGuideKey =
    activeTab === 'attendance' || (showOnboardingWizard && standaloneAttendanceMode)
      ? 'attendance'
      : 'spectrum';

  return (
    <div className="space-y-5 sm:space-y-6">
      <FeatureOnboarding featureKey={activeGuideKey} />
      {/* Page Hero Banner */}
      {!embedded ? (
        <section className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-[12px] bg-[var(--blue-light)] flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5 text-[var(--blue)]" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-[22px] sm:text-[26px] font-semibold text-[var(--ink)] tracking-tight">
                    {t.title}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[12px] font-semibold bg-[var(--green-light)] text-[var(--green-dark)] whitespace-nowrap">
                    <Globe className="w-3 h-3" />
                    {t.badge}
                  </span>
                </div>
                <p className="text-[14px] text-[var(--muted)] mt-1 max-w-2xl">
                  {t.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
              <FeatureHelpButton featureKey={activeGuideKey} />
              {reconnectingMode && state?.connected && (
                <button
                  type="button"
                  onClick={() => setReconnectingMode(false)}
                  className="min-h-[38px] px-4 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
                >
                  {t.backToDashboard}
                </button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <div className="flex items-center justify-end gap-2">
          <FeatureHelpButton featureKey={activeGuideKey} />
          {reconnectingMode && state?.connected && (
            <button
              type="button"
              onClick={() => setReconnectingMode(false)}
              className="min-h-[38px] px-4 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
            >
              {t.backToDashboard}
            </button>
          )}
        </div>
      )}

      {/* STATE 1: ONBOARDING / RECONNECT WIZARD (OR STANDALONE MANUAL ATTENDANCE) */}
      {showOnboardingWizard ? (
        <div className="space-y-5">
          <div className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[13px] text-[var(--muted)]">
              <UserCheck className="w-4 h-4 text-[var(--green)] shrink-0" />
              <span>
                {language === 'en'
                  ? 'Need to log attendance right now without SPeCTRUM? Use Manual Attendance Tracker anytime.'
                  : 'Butuh mencatat kehadiran sekarang tanpa menghubungkan SPeCTRUM? Buka Mode Manual kapan saja.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setStandaloneAttendanceMode((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] hover:border-[var(--green)] text-[13px] font-semibold text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <ClipboardCheck className="w-4 h-4 text-[var(--green)]" />
              <span>
                {standaloneAttendanceMode
                  ? language === 'en'
                    ? 'Back to SPeCTRUM Setup'
                    : 'Kembali ke Setup SPeCTRUM'
                  : language === 'en'
                    ? 'Open Attendance Tracker (Manual)'
                    : 'Buka Pelacak Kehadiran (Manual)'}
              </span>
            </button>
          </div>

          {standaloneAttendanceMode ? (
            <ManualAttendanceTracker
              connectedToSpectrum={Boolean(state?.connected)}
              spectrumExpired={state?.connection?.status === 'expired'}
              onReconnectSpectrum={() => setStandaloneAttendanceMode(false)}
            />
          ) : (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Step 1 & Step 2 Wizard */}
          <div className="lg:col-span-8 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-6">
            {/* Step 1: Select University or Custom URL */}
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-[10px] bg-[var(--green)] text-white tabular-nums text-[14px] font-semibold flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <h2 className="font-display text-[17px] sm:text-[18px] font-semibold text-[var(--ink)]">
                    {t.step1Title}
                  </h2>
                  <p className="text-[13px] text-[var(--muted)]">
                    {t.step1Sub}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {UNIVERSITY_PRESETS.map((preset) => {
                  const active = selectedPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`text-left p-3.5 rounded-[12px] border transition-colors cursor-pointer min-h-[64px] flex items-center justify-between gap-2 ${
                        active
                          ? 'border-[var(--green)] bg-[var(--green-light)]/50'
                          : 'border-[var(--line)] bg-[var(--soft)]/45 hover:border-[var(--green)]/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[var(--ink)] truncate">
                          {getPresetName(preset)}
                        </p>
                        <p className="text-[12px] text-[var(--muted)] truncate mt-0.5">
                          {preset.url || t.customDomainHint}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-[8px] text-[11px] font-semibold bg-[var(--surface)] border border-[var(--line)] text-[var(--muted)] shrink-0 whitespace-nowrap">
                        {getPresetBadge(preset)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleDiscover} className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5">
                      {t.urlLabel}
                    </label>
                    <div className="relative">
                      <Link2 className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={baseUrlInput}
                        onChange={(e) => {
                          setBaseUrlInput(e.target.value);
                          setDiscovery(null);
                        }}
                        placeholder="https://spectrum.um.edu.my"
                        className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)] focus:bg-[var(--surface)]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5">
                      {t.campusNameLabel}
                    </label>
                    <input
                      type="text"
                      value={universityNameInput}
                      onChange={(e) => setUniversityNameInput(e.target.value)}
                      placeholder={t.campusNamePlaceholder}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)] focus:bg-[var(--surface)]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={discovering}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] disabled:opacity-60 text-white text-[14px] font-semibold transition-colors cursor-pointer"
                  >
                    {discovering ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{t.detecting}</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>{t.detectBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {wizardError && (
              <div className="rounded-[16px] border border-rose-500/35 bg-rose-500/10 p-3.5 flex items-start gap-2.5 text-[13px] text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{wizardError}</span>
              </div>
            )}

            {/* Step 2: Dynamic Auth Form based on discovery */}
            {discovery && (
              <div className="pt-5 border-t border-[var(--line)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-[12px] bg-[var(--green)] text-white tabular-nums text-[14px] font-semibold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div>
                      <h2 className="font-display text-[17px] sm:text-[18px] font-semibold text-[var(--ink)]">
                        {discovery.authType === 'standard'
                          ? t.step2StandardTitle
                          : t.step2SsoTitle}
                      </h2>
                      <p className="text-[13px] text-[var(--muted)]">
                        {t.detectedSite} <strong className="text-[var(--ink)]">{discovery.sitename}</strong> ({discovery.baseUrl})
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-[8px] text-[12px] font-semibold bg-[var(--blue-light)] text-[var(--blue)] whitespace-nowrap">
                    {discovery.authType === 'standard'
                      ? t.standardTag
                      : t.ssoTypeBadge(discovery.typeoflogin)}
                  </span>
                </div>

                {discovery.authType === 'standard' || (discovery.showLoginForm && ssoAltMode === 'standard') ? (
                  <div className="space-y-3.5">
                    {discovery.authType === 'sso' && discovery.showLoginForm && (
                      <div className="flex flex-wrap items-center gap-2 pb-1">
                        <button
                          type="button"
                          onClick={() => setSsoAltMode('token')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-[10px] border border-[var(--line)] text-[13px] font-semibold text-[var(--muted)] hover:border-[var(--green)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {t.backToSsoToken}
                        </button>
                      </div>
                    )}
                    <form onSubmit={handleConnectStandard} className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5">
                            {t.usernameLabel}
                          </label>
                          <input
                            type="text"
                            required
                            value={usernameInput}
                            onChange={(e) => setUsernameInput(e.target.value)}
                            placeholder={t.usernamePlaceholder}
                            className="w-full min-h-[42px] px-3.5 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)] focus:bg-[var(--surface)]"
                          />
                        </div>
                        <div>
                          <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5">
                            {t.passwordLabel}
                          </label>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              value={passwordInput}
                              onChange={(e) => setPasswordInput(e.target.value)}
                              placeholder="••••••••"
                              className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)] focus:bg-[var(--surface)]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((p) => !p)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--muted)] cursor-pointer"
                              aria-label={t.togglePasswordAria}
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <p className="text-[13px] text-[var(--muted)] flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[var(--green)] shrink-0" />
                        {t.passwordPrivacyNote}
                      </p>

                      <button
                        type="submit"
                        disabled={connecting}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[14px] font-semibold disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {connecting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{t.connectingBtn}</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{t.connectStandardBtn}</span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Visual Step-by-Step SSO Guide */}
                    <div className="rounded-[14px] border border-[var(--line)] bg-[var(--soft)] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--blue)]">
                          {t.ssoGuideTitle(discovery.sitename)}
                        </p>
                        {discovery.showLoginForm && (
                          <button
                            type="button"
                            onClick={() => setSsoAltMode('standard')}
                            className="px-3 py-1.5 rounded-[10px] bg-[var(--surface)] border border-[var(--line)] text-[13px] font-semibold text-[var(--ink)] hover:border-[var(--green)] cursor-pointer"
                          >
                            {t.usePasswordBtn}
                          </button>
                        )}
                      </div>

                      <div className="rounded-[10px] border border-[var(--yellow)]/30 bg-[var(--yellow-light)] p-3 text-[13px] text-[var(--yellow)] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--yellow)]" />
                        <span>
                          <strong>{t.ssoWarningPrefix}</strong> {t.ssoWarningBody}
                        </span>
                      </div>

                      <ol className="space-y-3 text-[14px] text-[var(--ink)]">
                        <li className="flex items-start gap-2.5">
                          <span className="w-6 h-6 rounded-[8px] bg-[var(--blue-light)] text-[var(--blue)] tabular-nums text-[12px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                            1
                          </span>
                          <div className="space-y-2 flex-1">
                            <span>{t.ssoStep1Text(discovery.identityProviderName)}</span>
                            <div className="flex flex-wrap gap-2">
                              {discovery.launchUrl && (
                                <a
                                  href={discovery.launchUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold transition-colors"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                  <span>{t.ssoBtn1}</span>
                                </a>
                              )}
                              <a
                                href={discovery.manageTokenUrl || `${discovery.baseUrl}/user/managetoken.php`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--soft)] text-[13px] font-semibold transition-colors"
                              >
                                <KeyRound className="w-4 h-4 text-[var(--blue)]" />
                                <span>{t.ssoBtn2}</span>
                              </a>
                            </div>
                          </div>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-6 h-6 rounded-[8px] bg-[var(--blue-light)] text-[var(--blue)] tabular-nums text-[12px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                            2
                          </span>
                          <span>{t.ssoStep2Text}</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-6 h-6 rounded-[8px] bg-[var(--blue-light)] text-[var(--blue)] tabular-nums text-[12px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                            3
                          </span>
                          <span>{t.ssoStep3Text}</span>
                        </li>
                      </ol>
                    </div>

                    <form onSubmit={handleConnectToken} className="space-y-3">
                      <div>
                        <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5">
                          {t.tokenInputLabel}
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type={showSsoToken ? 'text' : 'password'}
                            required
                            value={ssoTokenInput}
                            onChange={(e) => setSsoTokenInput(e.target.value)}
                            placeholder={t.tokenInputPlaceholder}
                            className="w-full min-h-[42px] pl-10 pr-10 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)] focus:bg-[var(--surface)]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSsoToken((s) => !s)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--muted)] cursor-pointer"
                            aria-label={t.toggleTokenAria}
                          >
                            {showSsoToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {ssoTokenInput.trim() && (
                          <p className="mt-1.5 text-[13px] text-[var(--muted)]">
                            {/^(https?:\/\/|moodlemobile:\/\/)?(ws)?token=\/?$/i.test(
                              ssoTokenInput.replace(/\s+/g, '')
                            )
                              ? t.tokenPrefixWarn
                              : /token=|^[A-Za-z0-9+/=_-]{48,}$/i.test(
                                    ssoTokenInput.replace(/\s+/g, '')
                                  )
                                ? t.tokenPayloadOk
                                : /^[a-f0-9]{32}$/i.test(ssoTokenInput.replace(/\s+/g, ''))
                                  ? t.tokenHexOk
                                  : t.tokenFormatHint}
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={connecting}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[14px] font-semibold disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {connecting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{t.verifyingBtn}</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{t.verifyBtn}</span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Security & Features Info */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3.5">
              <div className="flex items-center gap-2 text-[var(--green-dark)]">
                <ShieldCheck className="w-5 h-5" />
                <h3 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                  {t.securityTitle}
                </h3>
              </div>
              <ul className="space-y-2.5 text-[14px] text-[var(--muted)]">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
                  <span>{t.secBullet1}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
                  <span>{t.secBullet2}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
                  <span>{t.secBullet3}</span>
                </li>
              </ul>
            </div>

            <div className="rounded-[20px] border border-[var(--line)] bg-[var(--yellow-light)] p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-[var(--yellow)]">
                <Sparkles className="w-4 h-4" />
                <h3 className="font-display text-[16px] font-semibold text-[var(--ink)]">
                  {t.compatTitle}
                </h3>
              </div>
              <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                {t.compatBody}
              </p>
            </div>
          </aside>
        </section>
          )}
        </div>
      ) : (
        /* STATE 2: CONNECTED UNIFIED LMS DASHBOARD */
        <div className="space-y-5">
          {/* Expired Token Banner */}
          {state.connection?.status === 'expired' && (
            <div className="rounded-[20px] border border-[var(--yellow)]/40 bg-[var(--yellow-light)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-[var(--yellow)] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[14px] font-semibold text-[var(--ink)]">
                    {t.expiredBannerTitle}
                  </p>
                  <p className="text-[13px] text-[var(--muted)] mt-0.5">
                    {t.expiredBannerSub}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStartReconnect}
                className="min-h-[44px] px-4 py-2 rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold shrink-0 cursor-pointer"
              >
                {t.reconnectBtn}
              </button>
            </div>
          )}

          {/* Connection Header & Minimalist Unboxed KPI Overview */}
          <section className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-5 shadow-[0_1px_4px_rgba(31,42,36,0.04)]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      state.connection?.status === 'expired'
                        ? 'text-[var(--yellow)]'
                        : 'text-[var(--green-dark)]'
                    }`}
                  >
                    {state.connection?.status === 'expired' ? (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {state.connection?.status === 'expired' ? t.statusExpired : t.statusConnected}
                    </span>
                  </span>
                  <span className="text-[var(--muted)]">·</span>
                  <span className="text-[var(--muted)]">
                    {state.connection?.authType === 'sso' ? t.authSsoLabel : t.authStandardLabel}
                  </span>
                  <span className="text-[var(--muted)]">·</span>
                  <span className="tabular-nums text-[var(--muted)]">
                    {t.lastSync}{' '}
                    {state.connection?.lastSyncedAt
                      ? new Date(state.connection.lastSyncedAt).toLocaleString(t.locale, {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '-'}
                  </span>
                </div>

                <h2 className="font-display text-[18px] sm:text-[20px] font-semibold text-[var(--ink)] truncate">
                  {state.connection?.universityName}
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[var(--green)]" />
                    <strong className="text-[var(--ink)]">
                      {state.connection?.moodleFullName}
                    </strong>
                  </span>
                  <span className="text-[var(--muted)]">·</span>
                  <a
                    href={state.connection?.baseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline text-[var(--blue)] truncate max-w-[260px]"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{state.connection?.baseUrl}</span>
                  </a>
                </div>
              </div>

              {/* Clean Header Actions: Notifications Bell + Sync CTA + Overflow Menu */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="relative" data-lms-menu>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      if (!notifOpen) void fetchNotifications();
                    }}
                    aria-label={language === 'en' ? 'SPeCTRUM Notifications' : 'Notifikasi SPeCTRUM'}
                    className="relative inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--green)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadNotifCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--pink)] text-white text-[10.5px] font-bold tabular-nums flex items-center justify-center">
                        {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-xl p-3 space-y-2.5 z-40">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
                        <span className="font-display text-[14px] font-semibold text-[var(--ink)]">
                          {language === 'en' ? 'SPeCTRUM Notifications' : 'Notifikasi SPeCTRUM'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void fetchNotifications()}
                          className="text-[12px] font-semibold text-[var(--green-dark)] hover:underline cursor-pointer"
                        >
                          {t.reloadBtn}
                        </button>
                      </div>

                      {loadingNotifications && notifications.length === 0 ? (
                        <div className="py-6 flex items-center justify-center gap-2 text-[12.5px] text-[var(--muted)]">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{t.loading}</span>
                        </div>
                      ) : notifications.length === 0 ? (
                        <p className="text-[12.5px] text-[var(--muted)] py-4 text-center">
                          {language === 'en' ? 'No SPeCTRUM notifications yet.' : 'Belum ada notifikasi SPeCTRUM.'}
                        </p>
                      ) : (
                        <div className="max-h-72 overflow-y-auto divide-y divide-[var(--line)] pr-1">
                          {notifications.slice(0, 15).map((notif) => (
                            <div
                              key={notif.id}
                              className={`py-2.5 first:pt-1 last:pb-1 space-y-1 ${
                                notif.isRead ? 'opacity-70' : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-[13px] font-semibold text-[var(--ink)] leading-snug">
                                  {notif.subject}
                                </p>
                                {!notif.isRead && (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkNotificationRead(notif.id)}
                                    className="text-[11px] font-semibold text-[var(--green-dark)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {language === 'en' ? 'Mark read' : 'Tandai dibaca'}
                                  </button>
                                )}
                              </div>
                              <p className="text-[12px] text-[var(--muted)] line-clamp-2">
                                {notif.shortMessage}
                              </p>
                              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--muted)]">
                                <span>
                                  {new Date(notif.createdAt).toLocaleString(t.locale, {
                                    day: 'numeric',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                                {notif.contextUrl && (
                                  <a
                                    href={notif.contextUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[var(--blue)] hover:underline inline-flex items-center gap-0.5"
                                  >
                                    <span>{language === 'en' ? 'Open' : 'Buka'}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncing}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] sm:text-[14px] font-semibold disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? t.syncingBtn : t.syncNowBtn}</span>
                </button>

                <div className="relative" data-lms-menu>
                  <button
                    type="button"
                    onClick={() => setLmsHeaderMenuOpen((v) => !v)}
                    aria-label={APP_COPY[language].nav.moreActions}
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--green)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {lmsHeaderMenuOpen && (
                    <div className="absolute right-0 mt-2 w-56 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-xl p-2 space-y-1 z-40">
                      <Link
                        to="/calendar"
                        onClick={() => setLmsHeaderMenuOpen(false)}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
                      >
                        <CalendarClock className="w-4 h-4 text-[var(--blue)]" />
                        <span>{APP_COPY[language].nav.calendarFull}</span>
                      </Link>

                      {!confirmDisconnect ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnect(true)}
                          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer text-left"
                        >
                          <Unlink className="w-4 h-4" />
                          <span>{t.disconnectBtn}</span>
                        </button>
                      ) : (
                        <div className="p-2.5 rounded-[12px] bg-rose-500/10 space-y-2">
                          <p className="text-[12px] font-semibold text-rose-700 dark:text-rose-300">
                            {t.disconnectBtn}?
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={disconnecting}
                              onClick={handleDisconnect}
                              className="flex-1 py-2 rounded-[10px] bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-semibold cursor-pointer"
                            >
                              {disconnecting ? t.disconnectingBtn : t.confirmDisconnectBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDisconnect(false)}
                              className="px-2.5 py-2 rounded-[10px] text-[12px] font-semibold text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
                            >
                              {t.cancelBtn}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Unboxed Hairline 4-Metric KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)] pt-4 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setActiveTab('deadlines')}
                className="text-left px-3 py-2 lg:first:pl-0 hover:bg-[var(--soft)]/60 rounded-[12px] lg:rounded-none transition-colors cursor-pointer"
              >
                <p className="text-[13px] font-medium text-[var(--muted)]">
                  {t.kpiPendingTasks}
                </p>
                <p className="font-display text-[22px] font-semibold tabular-nums text-[var(--yellow)] mt-0.5">
                  {pendingAssignmentsCount}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className="text-left px-3 py-2 hover:bg-[var(--soft)]/60 rounded-[12px] lg:rounded-none transition-colors cursor-pointer"
              >
                <p className="text-[13px] font-medium text-[var(--muted)]">
                  {t.kpiAutoAttend}
                </p>
                <p
                  className={`font-display text-[17px] sm:text-[18px] font-semibold tabular-nums mt-1 truncate ${
                    autoPrefs.autoEnabled
                      ? 'text-[var(--green-dark)]'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  {autoPrefs.autoEnabled
                    ? t.kpiAutoOn(autoAttendGlance.enabledCourseCount)
                    : t.kpiAutoOff}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('courses')}
                className="text-left px-3 py-2 hover:bg-[var(--soft)]/60 rounded-[12px] lg:rounded-none transition-colors cursor-pointer"
              >
                <p className="text-[13px] font-medium text-[var(--muted)]">
                  {t.kpiCourses}
                </p>
                <p className="font-display text-[22px] font-semibold tabular-nums text-[var(--ink)] mt-0.5">
                  {state.courses.length}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('announcements')}
                className="text-left px-3 py-2 lg:last:pr-0 hover:bg-[var(--soft)]/60 rounded-[12px] lg:rounded-none transition-colors cursor-pointer"
              >
                <p className="text-[13px] font-medium text-[var(--muted)]">
                  {t.kpiAnnouncements}
                </p>
                <p className="font-display text-[22px] font-semibold tabular-nums text-[var(--blue)] mt-0.5">
                  {state.announcements.length}
                </p>
              </button>
            </div>

            {/* Clean 1-Line Glance Summary (Zero nested inner boxes) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-4 border-t border-[var(--line)]">
              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--yellow)] flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.glanceNextDeadlineTitle}</span>
                  </p>
                  {nextDeadlineTask ? (
                    <p className="text-[13px] font-medium text-[var(--ink)] truncate mt-0.5">
                      {nextDeadlineTask.title}{' '}
                      <span className="text-[var(--muted)] tabular-nums">
                        · {nextDeadlineTask.courseShortname} · {formatDueDate(nextDeadlineTask.dueDate, t)}
                      </span>
                    </p>
                  ) : (
                    <p className="text-[13px] text-[var(--green-dark)] mt-0.5">
                      {t.glanceNoDeadline}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    nextDeadlineTask
                      ? handleOpenSubmissionModal(nextDeadlineTask)
                      : setActiveTab('deadlines')
                  }
                  className="text-[13px] font-semibold text-[var(--green-dark)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {nextDeadlineTask ? t.submitTaskBtn : t.tabDeadlines} →
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--blue)] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.glanceAutoAttendTitle}</span>
                  </p>
                  <p className="text-[13px] font-medium text-[var(--ink)] truncate mt-0.5">
                    {autoAttendGlance.totalRuleCount === 0 && autoAttendGlance.enabledCourseCount === 0
                      ? t.glanceNoRules
                      : autoPrefs.autoEnabled && autoAttendGlance.activeRuleCount > 0
                        ? `${t.glanceActiveNow} (${autoAttendGlance.activeRuleCount})`
                        : t.glanceScheduledCount(
                            autoAttendGlance.totalRuleCount || autoAttendGlance.enabledCourseCount
                          )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('attendance')}
                  className="text-[13px] font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.tabAttendance} →
                </button>
              </div>
            </div>
          </section>

          {/* Minimalist Underline Tabs & Search */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[var(--line)]">
            <div className="flex items-center gap-5 overflow-x-auto no-scrollbar -mb-px">
              {(
                [
                  { key: 'deadlines', label: t.tabDeadlines, icon: CalendarClock, count: pendingAssignmentsCount },
                  { key: 'attendance', label: t.tabAttendance, icon: ClipboardCheck },
                  { key: 'grades', label: t.tabGrades, icon: Award },
                  { key: 'announcements', label: t.tabAnnouncements, icon: Megaphone, count: state.announcements.length },
                  { key: 'courses', label: t.tabCourses, icon: BookOpen, count: state.courses.length },
                  { key: 'calendar', label: language === 'en' ? 'Calendar' : 'Kalender', icon: CalendarDays },
                  { key: 'groups', label: language === 'en' ? 'Groups & Occ' : 'Grup & Occ', icon: Users },
                ] as Array<{
                  key: ActiveTab;
                  label: string;
                  icon: React.ComponentType<{ className?: string }>;
                  count?: number;
                }>
              ).map(({ key, label, icon: Icon, count }) => {
                const active = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`inline-flex items-center gap-2 py-3 text-[14px] whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--green)] text-[var(--green-dark)] font-semibold'
                        : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)] font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                    {count !== undefined && (
                      <span className="text-[12px] tabular-nums opacity-75">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64 shrink-0 pb-2 lg:pb-1.5">
              <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)]"
              />
            </div>
          </div>

          {/* Unboxed Course Filter, Sort & Overflow Options */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] px-3 min-h-[44px] max-w-full">
                <BookOpen className="w-4 h-4 text-[var(--blue)] shrink-0" />
                <select
                  aria-label={t.allCoursesFilter}
                  value={selectedCourseFilter}
                  onChange={(e) => setSelectedCourseFilter(e.target.value)}
                  className="bg-transparent text-[13px] font-semibold text-[var(--ink)] focus:outline-none max-w-[200px] sm:max-w-[240px] truncate py-1 cursor-pointer"
                >
                  <option value="all" className="bg-[var(--surface)] text-[var(--ink)]">
                    {t.allCoursesFilter} ({visibleCourses.length})
                  </option>
                  {visibleCourses.map((c) => (
                    <option key={c.id} value={c.id} className="bg-[var(--surface)] text-[var(--ink)]">
                      {c.shortname} — {c.fullname}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] px-3 min-h-[44px]">
                <SlidersHorizontal className="w-4 h-4 text-[var(--green)] shrink-0" />
                <select
                  aria-label={t.sortLabel}
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(e.target.value as 'due_asc' | 'course_asc' | 'status_urgent')
                  }
                  className="bg-transparent text-[13px] font-semibold text-[var(--ink)] focus:outline-none py-1 cursor-pointer"
                >
                  <option value="due_asc" className="bg-[var(--surface)] text-[var(--ink)]">
                    {t.sortByDue}
                  </option>
                  <option value="course_asc" className="bg-[var(--surface)] text-[var(--ink)]">
                    {t.sortByCourse}
                  </option>
                  <option value="status_urgent" className="bg-[var(--surface)] text-[var(--ink)]">
                    {t.sortByStatus}
                  </option>
                </select>
              </div>
            </div>

            <div className="relative shrink-0" data-lms-menu>
              <button
                type="button"
                onClick={() => setLmsToolbarMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
              >
                <span>{APP_COPY[language].nav.moreActions}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </button>

              {lmsToolbarMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-xl p-2 space-y-1 z-40">
                  <button
                    type="button"
                    onClick={() => {
                      setLmsToolbarMenuOpen(false);
                      handleExportIcsCalendar();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                  >
                    <CalendarPlus className="w-4 h-4 text-[var(--blue)]" />
                    <span>{t.exportIcsBtn}</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncingReminders}
                    onClick={() => {
                      setLmsToolbarMenuOpen(false);
                      handleSyncDeadlinesToReminders();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                  >
                    {syncingReminders ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--green)]" />
                    ) : (
                      <BellRing className="w-4 h-4 text-[var(--green)]" />
                    )}
                    <span>{t.syncRemindersBtn}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* TAB 1: UPCOMING DEADLINES & SUBMISSION */}
          {activeTab === 'deadlines' && (
            <section className="space-y-4">
              {urgentDeadlinesCount > 0 && (
                <div className="rounded-[20px] border border-[var(--yellow)]/35 bg-[var(--yellow-light)] px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-[var(--yellow)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-[var(--yellow)]">
                        {t.urgentBannerTitle}
                      </p>
                      <p className="text-[13px] text-[var(--ink)]/85">
                        {t.urgentBannerSub(urgentDeadlinesCount)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-[var(--muted)]">
                  {t.deadlinesSortHint}
                </p>
                <div className="inline-flex rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAssignmentFilter('pending')}
                    className={`px-3 py-1 rounded-[8px] text-[13px] font-semibold cursor-pointer transition-colors ${
                      assignmentFilter === 'pending'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {t.filterPending}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignmentFilter('all')}
                    className={`px-3 py-1 rounded-[8px] text-[13px] font-semibold cursor-pointer transition-colors ${
                      assignmentFilter === 'all'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {t.filterAll}
                  </button>
                </div>
              </div>

              {filteredAssignments.length === 0 ? (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[var(--green)] mx-auto" />
                  <p className="text-[15px] font-bold text-[var(--ink)]">
                    {assignmentFilter === 'pending' ? t.emptyPending : t.emptyAllTasks}
                  </p>
                  <p className="text-[13px] text-[var(--muted)]">
                    {t.emptyTasksHint}
                  </p>
                </div>
              ) : (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)]">
                  {filteredAssignments.map((assign) => {
                    const badge = getDueBadge(
                      assign.dueDate,
                      assign.isCompleted,
                      t,
                      assign.submissionStatus,
                      assign.gradingStatus
                    );
                    const isDraft =
                      assign.submissionStatus === 'draft' && !assign.isCompleted;
                    const menuOpen = openAssignMenuId === assign.id;
                    return (
                      <article
                        key={assign.id}
                        className={`p-4 sm:p-5 transition-colors hover:bg-[var(--soft)]/25 ${
                          assign.isCompleted ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => handleToggleAssignment(assign)}
                              aria-label={
                                language === 'en'
                                  ? assign.isCompleted
                                    ? `Mark ${assign.title} incomplete`
                                    : `Mark ${assign.title} complete`
                                  : assign.isCompleted
                                    ? `Tandai ${assign.title} belum selesai`
                                    : `Tandai ${assign.title} selesai`
                              }
                              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                assign.isCompleted
                                  ? 'bg-[var(--green)] border-[var(--green)] text-white'
                                  : 'border-[var(--line)] bg-[var(--soft)] hover:border-[var(--green)]'
                              }`}
                            >
                              {assign.isCompleted && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                            </button>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                                <span className="font-bold text-[var(--blue)] whitespace-nowrap">
                                  {assign.courseShortname}
                                </span>
                                {isDraft && (
                                  <>
                                    <span className="text-[var(--muted)]">·</span>
                                    <span className="font-semibold text-[var(--blue)] whitespace-nowrap">
                                      {t.dueBadges.draft}
                                    </span>
                                  </>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded-[8px] font-semibold border whitespace-nowrap ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              </div>

                              <h3
                                className={`text-[15px] font-bold text-[var(--ink)] leading-snug ${
                                  assign.isCompleted ? 'line-through' : ''
                                }`}
                              >
                                {assign.title}
                              </h3>

                              <p className="text-[12px] tabular-nums text-[var(--muted)]">
                                {t.dueLabel} {formatDueDate(assign.dueDate, t)}
                              </p>
                            </div>
                          </div>

                          {/* 1 Primary Submit CTA + Overflow Menu */}
                          <div className="flex items-center gap-2 shrink-0 pl-8 sm:pl-0">
                            <button
                              type="button"
                              onClick={() => handleOpenSubmissionModal(assign)}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <UploadCloud className="w-4 h-4" />
                              <span>{t.submitTaskBtn}</span>
                            </button>

                            <div className="relative" data-lms-menu>
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenAssignMenuId((id) => (id === assign.id ? null : assign.id))
                                }
                                aria-label={APP_COPY[language].nav.moreActions}
                                className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer transition-colors"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>

                              {menuOpen && (
                                <div className="absolute right-0 mt-1.5 w-56 rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-xl p-1.5 space-y-0.5 z-30">
                                  <button
                                    type="button"
                                    disabled={creatingNoteAssignId === assign.id}
                                    onClick={() => {
                                      setOpenAssignMenuId(null);
                                      handleCreateStudyNoteFromTask(assign);
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                                  >
                                    <NotebookPen className="w-4 h-4 text-[var(--green)]" />
                                    <span>{t.studyTaskBtn}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenAssignMenuId(null);
                                      navigate(
                                        `/arena?topic=${encodeURIComponent(`${assign.courseShortname}: ${assign.title}`)}`
                                      );
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                                  >
                                    <Sparkles className="w-4 h-4 text-[var(--yellow)]" />
                                    <span>{t.practiceQuizBtn}</span>
                                  </button>

                                  <a
                                    href={assign.courseUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => setOpenAssignMenuId(null)}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
                                  >
                                    <ExternalLink className="w-4 h-4 text-[var(--blue)]" />
                                    <span>{t.openInLms}</span>
                                  </a>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: ATTENDANCE (SEPARATE LECTURE & TUTORIAL SPACES + SMART AUTO-INPUT) */}
          {activeTab === 'attendance' && (
            <section className="space-y-5">
              {/* Top Header + Space Switcher + Dual Hairline Split */}
              <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] overflow-hidden divide-y divide-[var(--line)]">
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                  <div className="min-w-0">
                    <h3 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                      {t.attendanceTitle}
                    </h3>
                    <p className="text-[13px] text-[var(--muted)] mt-0.5">
                      {language === 'en'
                        ? 'Lecture and Tutorial (Occ) attendance are managed in two separate workspaces so counts, Moodle sessions, and schedules never mix.'
                        : 'Absen Lecture dan absen Tutorial (Occ) dipisah dalam dua ruang kerja agar hitungan kehadiran, sesi Moodle, dan riwayat tidak tercampur.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="inline-flex rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-1">
                      {(
                        [
                          ['both', language === 'en' ? 'Both' : 'Keduanya'],
                          ['lecture', 'Lecture'],
                          ['tutorial', language === 'en' ? 'Tutorial (Occ)' : 'Tutorial'],
                        ] as const
                      ).map(([mode, label]) => {
                        const active = attendanceSpace === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setAttendanceSpace(mode)}
                            className={`px-3 py-1 rounded-[8px] text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                                : 'text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSyncAttendanceNow()}
                      disabled={loadingAttendance || syncingTrackerAttendance}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] disabled:opacity-60 text-white text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          loadingAttendance || syncingTrackerAttendance ? 'animate-spin' : ''
                        }`}
                      />
                      <span>
                        {loadingAttendance || syncingTrackerAttendance
                          ? language === 'en'
                            ? 'Syncing...'
                            : 'Menyinkronkan...'
                          : language === 'en'
                            ? 'Sync Now'
                            : 'Sync Sekarang'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Hairline 2-Column Space Selector (Zero nested cards) */}
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--line)]">
                  <button
                    type="button"
                    onClick={() =>
                      setAttendanceSpace((prev) => (prev === 'lecture' ? 'both' : 'lecture'))
                    }
                    className={`text-left px-4 sm:px-5 py-3.5 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      attendanceSpace === 'lecture'
                        ? 'bg-[var(--blue-light)]/40'
                        : 'hover:bg-[var(--soft)]/45'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-[10px] bg-[var(--blue-light)] flex items-center justify-center shrink-0">
                        <GraduationCap className="w-4 h-4 text-[var(--blue)]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold text-[var(--ink)]">
                          {language === 'en' ? 'Lecture Attendance' : 'Absen Lecture / Kuliah'}
                        </p>
                        <p className="text-[12px] text-[var(--muted)] tabular-nums">
                          {lectureStats.present}H · {lectureStats.late}T · {lectureStats.excused}I ·{' '}
                          {lectureStats.absent}A
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-display text-[20px] font-bold tabular-nums text-[var(--blue)]">
                        {lectureStats.rate}%
                      </span>
                      {openLectureSessionsCount > 0 && (
                        <p className="text-[11px] font-semibold text-[var(--pink)] whitespace-nowrap">
                          {openLectureSessionsCount} {language === 'en' ? 'open' : 'sesi buka'}
                        </p>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setAttendanceSpace((prev) => (prev === 'tutorial' ? 'both' : 'tutorial'))
                    }
                    className={`text-left px-4 sm:px-5 py-3.5 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      attendanceSpace === 'tutorial'
                        ? 'bg-[var(--green-light)]/40'
                        : 'hover:bg-[var(--soft)]/45'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-[10px] bg-[var(--green-light)] flex items-center justify-center shrink-0">
                        <UserCheck className="w-4 h-4 text-[var(--green-dark)]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold text-[var(--ink)]">
                          {language === 'en' ? 'Tutorial Attendance (Occ)' : 'Absen Tutorial (Occ)'}
                        </p>
                        <p className="text-[12px] text-[var(--muted)] tabular-nums">
                          {tutorialStats.present}H · {tutorialStats.late}T · {tutorialStats.excused}I ·{' '}
                          {tutorialStats.absent}A
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-display text-[20px] font-bold tabular-nums text-[var(--green-dark)]">
                        {tutorialStats.rate}%
                      </span>
                      {openTutorialSessionsCount > 0 && (
                        <p className="text-[11px] font-semibold text-[var(--pink)] whitespace-nowrap">
                          {openTutorialSessionsCount} {language === 'en' ? 'open' : 'sesi buka'}
                        </p>
                      )}
                    </div>
                  </button>
                </div>
              </div>

              {/* Schedule-Gated SPeCTRUM Class Check-In & Recurring Timetable Builder */}
              <ScheduleGatedAttendance
                courses={visibleCourses}
                attendanceCourses={attendanceCourses}
                attendanceRecords={attendanceRecords}
                courseOccMap={courseOccMap}
                language={language}
                lmsFetch={lmsFetch}
                selectedSpace={attendanceSpace}
                clockTick={clockTick}
                onSchedulesChange={(nextScheds) => {
                  setAttendanceSchedules(nextScheds);
                  if (state?.connected) {
                    syncCalendarCache(state, { schedules: nextScheds });
                  }
                }}
                onCheckInComplete={() => fetchAttendance()}
              />

              {/* Persistent Course & UM 80% Threshold Attendance Tracker (SPeCTRUM Sync + Manual CRUD) */}
              <ManualAttendanceTracker
                connectedToSpectrum={Boolean(state?.connected)}
                spectrumExpired={state?.connection?.status === 'expired'}
                onSyncNow={handleSyncAttendanceNow}
                syncingNow={syncingTrackerAttendance || loadingAttendance}
                onReconnectSpectrum={handleStartReconnect}
                filterSpace={attendanceSpace}
                searchQuery={searchQuery}
              />

              {/* Scheduled Smart Auto-Input Attendance Panel */}
              <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] overflow-hidden divide-y divide-[var(--line)]">
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-[10px] bg-[var(--green-light)] flex items-center justify-center shrink-0">
                      <Zap className="w-4 h-4 text-[var(--green-dark)]" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-display text-[15px] font-semibold text-[var(--ink)]">
                        {t.autoAttendTitle}
                      </h4>
                      <p className="text-[12px] text-[var(--muted)] mt-0.5">{t.autoAttendDesc}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowAutoAttendDetails((v) => !v)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] hover:bg-[var(--surface)] text-[12px] font-semibold text-[var(--ink)] cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--green-dark)]" />
                      <span className="tabular-nums">
                        {language === 'en'
                          ? `Courses & Schedule (${autoPrefs.selectedCourseIds.length} · ${autoPrefs.rules.length})`
                          : `Matkul & Jadwal (${autoPrefs.selectedCourseIds.length} · ${autoPrefs.rules.length})`}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          showAutoAttendDetails ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--ink)] cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={autoPrefs.autoEnabled}
                        onChange={(e) => {
                          const next = { ...autoPrefs, autoEnabled: e.target.checked };
                          setAutoPrefs(next);
                          writeAutoAttendPrefs(activeUid, next);
                        }}
                        className="w-4 h-4 accent-[var(--green)] rounded cursor-pointer"
                      />
                      <span>{t.autoAttendToggle}</span>
                    </label>
                  </div>
                </div>

                {showAutoAttendDetails && (
                  <>
                    {/* Course Picker for Auto Check-In */}
                    {visibleCourses.length > 0 && (
                      <div className="p-4 sm:p-5 bg-[var(--soft)]/35 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-bold text-[var(--ink)]">
                            {t.autoAttendCoursesTitle}
                          </p>
                          <div className="flex items-center gap-2 text-[12px]">
                            <button
                              type="button"
                              onClick={() => handleSelectAllAutoCourses(true)}
                              className="font-semibold text-[var(--green-dark)] hover:underline cursor-pointer"
                            >
                              {t.selectAllCourses}
                            </button>
                            <span className="text-[var(--muted)]">·</span>
                            <button
                              type="button"
                              onClick={() => handleSelectAllAutoCourses(false)}
                              className="font-semibold text-[var(--muted)] hover:underline cursor-pointer"
                            >
                              {t.deselectAllCourses}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {visibleCourses.map((course) => {
                            const checked = autoPrefs.selectedCourseIds.includes(
                              course.moodleCourseId
                            );
                            return (
                              <button
                                key={course.id}
                                type="button"
                                onClick={() => handleToggleAutoCourse(course.moodleCourseId)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
                                  checked
                                    ? 'bg-[var(--green-light)] border-[var(--green)]/40 text-[var(--green-dark)]'
                                    : 'bg-[var(--surface)] border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                                }`}
                              >
                                {checked && <Check className="w-3.5 h-3.5 shrink-0" />}
                                <span>{course.shortname}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Scheduled Time Windows & Per-Course Passwords */}
                    <div className="p-4 sm:p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-[var(--green)]" />
                          <p className="text-[13px] font-bold text-[var(--ink)]">
                            {t.autoAttendScheduleTitle}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddAutoRule}
                          disabled={visibleCourses.length === 0}
                          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-[10px] bg-[var(--green-light)] hover:bg-[var(--green)] hover:text-white disabled:opacity-50 text-[var(--green-dark)] text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t.addRuleBtn.replace(/^\+\s*/, '')}</span>
                        </button>
                      </div>

                      {autoPrefs.rules.length > 0 && (
                        <div className="divide-y divide-[var(--line)]">
                          {autoPrefs.rules.map((rule) => {
                            const isActiveNow = isRuleActiveAt(rule, new Date(clockTick));
                            return (
                              <div key={rule.id} className="py-3 first:pt-1 last:pb-1 space-y-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={rule.enabled}
                                    onChange={(e) =>
                                      handleUpdateAutoRule(rule.id, { enabled: e.target.checked })
                                    }
                                    className="w-4 h-4 accent-[var(--green)] rounded cursor-pointer shrink-0"
                                  />

                                  <select
                                    value={rule.moodleCourseId}
                                    onChange={(e) => {
                                      const nextCid = Number(e.target.value);
                                      const matchedCourseId = courseIdByMoodleId.get(nextCid);
                                      const defaultOcc = matchedCourseId
                                        ? courseOccMap[matchedCourseId]
                                        : '';
                                      handleUpdateAutoRule(rule.id, {
                                        moodleCourseId: nextCid,
                                        tutorialOcc: rule.tutorialOcc?.trim()
                                          ? rule.tutorialOcc
                                          : defaultOcc || '',
                                      });
                                    }}
                                    className="flex-1 min-w-[160px] min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                                  >
                                    {visibleCourses.map((c) => (
                                      <option key={c.id} value={c.moodleCourseId}>
                                        {c.shortname} — {c.fullname}
                                      </option>
                                    ))}
                                  </select>

                                  <select
                                    value={rule.sessionType || 'all'}
                                    onChange={(e) =>
                                      handleUpdateAutoRule(rule.id, {
                                        sessionType: e.target.value as 'all' | AttendanceSessionType,
                                      })
                                    }
                                    className="min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                                  >
                                    <option value="all">
                                      {language === 'en' ? 'All Types' : 'Semua (Lec & Tut)'}
                                    </option>
                                    <option value="lecture">Lecture</option>
                                    <option value="tutorial">Tutorial</option>
                                  </select>

                                  <select
                                    value={rule.dayOfWeek}
                                    onChange={(e) =>
                                      handleUpdateAutoRule(rule.id, {
                                        dayOfWeek: Number(e.target.value),
                                      })
                                    }
                                    className="min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                                  >
                                    <option value={-1}>{t.everyDayLabel}</option>
                                    {t.dayNames.map((dayLabel, idx) => (
                                      <option key={dayLabel} value={idx}>
                                        {dayLabel}
                                      </option>
                                    ))}
                                  </select>

                                  <span
                                    className={`text-[12px] font-semibold whitespace-nowrap px-2.5 py-0.5 rounded-[8px] ${
                                      isActiveNow
                                        ? 'bg-[var(--green-light)] text-[var(--green-dark)]'
                                        : 'bg-[var(--soft)] text-[var(--muted)]'
                                    }`}
                                  >
                                    {isActiveNow
                                      ? t.autoAttendActiveNow
                                      : t.autoAttendWaitingSchedule}
                                  </span>

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAutoRule(rule.id)}
                                    aria-label="Delete rule"
                                    className="p-2 rounded-[10px] text-[var(--muted)] hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>

                                <div className="flex flex-col md:flex-row md:items-center gap-2 pl-6">
                                  <label className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--muted)] whitespace-nowrap cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={rule.useTimeWindow}
                                      onChange={(e) =>
                                        handleUpdateAutoRule(rule.id, {
                                          useTimeWindow: e.target.checked,
                                        })
                                      }
                                      className="w-3.5 h-3.5 accent-[var(--green)] rounded cursor-pointer"
                                    />
                                    <span>{t.useTimeWindowLabel}</span>
                                  </label>

                                  {rule.useTimeWindow && (
                                    <div className="flex items-center gap-1.5 text-[13px] tabular-nums">
                                      <span className="text-[12px] text-[var(--muted)]">
                                        {t.startTimeLabel}
                                      </span>
                                      <input
                                        type="time"
                                        value={rule.startTime}
                                        onChange={(e) =>
                                          handleUpdateAutoRule(rule.id, {
                                            startTime: e.target.value,
                                          })
                                        }
                                        className="min-h-[34px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] tabular-nums"
                                      />
                                      <span className="text-[12px] text-[var(--muted)]">
                                        {t.endTimeLabel}
                                      </span>
                                      <input
                                        type="time"
                                        value={rule.endTime}
                                        onChange={(e) =>
                                          handleUpdateAutoRule(rule.id, {
                                            endTime: e.target.value,
                                          })
                                        }
                                        className="min-h-[34px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] tabular-nums"
                                      />
                                    </div>
                                  )}

                                  {rule.sessionType !== 'lecture' && (
                                    <input
                                      type="text"
                                      value={rule.tutorialOcc || ''}
                                      onChange={(e) =>
                                        handleUpdateAutoRule(rule.id, {
                                          tutorialOcc: e.target.value,
                                        })
                                      }
                                      placeholder={
                                        language === 'en'
                                          ? 'Tutorial Occ (e.g. Occ 2)'
                                          : 'Tutorial Occ (mis. Occ 2)'
                                      }
                                      className="w-full md:w-40 min-h-[36px] px-3 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                                    />
                                  )}

                                  <div className="relative flex-1 min-w-[160px]">
                                    <KeyRound className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                      type="text"
                                      value={rule.password}
                                      onChange={(e) =>
                                        handleUpdateAutoRule(rule.id, { password: e.target.value })
                                      }
                                      placeholder={t.coursePasswordPlaceholder}
                                      className="w-full min-h-[36px] pl-8 pr-3 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* Preset Status, Global Fallback Password/QR, Run Now */}
                <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center gap-2.5">
                  <div className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] px-3.5 min-h-[40px] shrink-0">
                    <span className="text-[12px] font-semibold text-[var(--muted)] whitespace-nowrap">
                      {t.autoAttendStatusPreset}
                    </span>
                    <select
                      aria-label={t.autoAttendStatusPreset}
                      value={autoPrefs.preferredRole}
                      onChange={(e) => {
                        const next = {
                          ...autoPrefs,
                          preferredRole: e.target.value as AutoAttendRole,
                        };
                        setAutoPrefs(next);
                        writeAutoAttendPrefs(activeUid, next);
                      }}
                      className="bg-transparent text-[13px] font-bold text-[var(--ink)] focus:outline-none cursor-pointer"
                    >
                      <option value="present" className="bg-[var(--surface)]">
                        {t.autoAttendRolePresent}
                      </option>
                      <option value="late" className="bg-[var(--surface)]">
                        {t.autoAttendRoleLate}
                      </option>
                      <option value="excused" className="bg-[var(--surface)]">
                        {t.autoAttendRoleExcused}
                      </option>
                    </select>
                  </div>

                  <div className="relative flex-1 min-w-0">
                    <QrCode className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={autoQrInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAutoQrInput(val);
                        const next = { ...autoPrefs, globalPassword: val };
                        setAutoPrefs(next);
                        writeAutoAttendPrefs(activeUid, next);
                      }}
                      placeholder={t.autoAttendQrPlaceholder}
                      className="w-full min-h-[40px] pl-10 pr-3.5 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(runningAutoAttend)}
                    onClick={() =>
                      handleRunAutoAttendance({
                        sessionType: attendanceSpace === 'both' ? 'all' : attendanceSpace,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    {runningAutoAttend ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{t.autoAttendRunning}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>{t.autoAttendRunBtn}</span>
                      </>
                    )}
                  </button>
                </div>

                {autoAttendResults.length > 0 && (
                  <div className="p-4 sm:p-5 bg-[var(--soft)]/35 space-y-2">
                    {autoAttendResults.map((r) => {
                      const matchedSess = attendanceData?.sessions.find(
                        (s) => s.sessionId === r.sessionId
                      );
                      const fallbackSessType: AttendanceSessionType = matchedSess
                        ? getEffectiveSessionType(matchedSess)
                        : attendanceSpace === 'tutorial'
                          ? 'tutorial'
                          : 'lecture';
                      return (
                        <div
                          key={r.sessionId}
                          className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-[var(--blue)]">
                                {r.courseShortname}
                              </span>
                              <span className="text-[var(--muted)]">·</span>
                              <span className="text-[12px] font-semibold text-[var(--muted)]">
                                {fallbackSessType === 'lecture' ? 'Lecture' : 'Tutorial'}
                              </span>
                              {r.outcome === 'submitted' ? (
                                <span className="px-2 py-0.5 rounded-[8px] text-[12px] font-semibold bg-[var(--green-light)] text-[var(--green-dark)] whitespace-nowrap">
                                  {t.attendanceRecordedBadge}
                                  {r.statusLabel ? `: ${r.statusLabel}` : ''}
                                </span>
                              ) : r.outcome === 'needs_password' ? (
                                <span className="px-2 py-0.5 rounded-[8px] text-[12px] font-semibold bg-[var(--yellow-light)] text-[var(--yellow)] whitespace-nowrap">
                                  {t.autoAttendNeedsPassPrefix} {r.message}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-[8px] text-[12px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 whitespace-nowrap">
                                  {t.autoAttendBlockedPrefix} {r.message}
                                </span>
                              )}
                            </div>
                          </div>

                          {r.outcome !== 'submitted' && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <a
                                href={r.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] whitespace-nowrap"
                              >
                                <span>{t.openAttendancePage}</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  recordSessionInPersonalLog(
                                    r.courseId,
                                    autoPrefs.preferredRole,
                                    r.sessionId,
                                    fallbackSessType
                                  );
                                  showToast(t.markViaPortalAndLog, r.courseShortname, 'sage');
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-[var(--green-light)] text-[var(--green-dark)] font-semibold whitespace-nowrap cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{t.markViaPortalAndLog}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {loadingAttendance && !attendanceData && (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 flex items-center justify-center gap-2 text-[13px] text-[var(--muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.loadingAttendance}</span>
                </div>
              )}

              {attendanceError && (
                <div className="rounded-[20px] border border-rose-500/35 bg-rose-500/10 p-4 text-[13px] text-rose-700 dark:text-rose-300">
                  {attendanceError}
                </div>
              )}

              {/* Separate Attendance Spaces: Lecture & Tutorial */}
              <div className="space-y-5">
                {(attendanceSpace === 'both' || attendanceSpace === 'lecture') &&
                  renderAttendanceSpaceSection('lecture')}
                {(attendanceSpace === 'both' || attendanceSpace === 'tutorial') &&
                  renderAttendanceSpaceSection('tutorial')}
              </div>
            </section>
          )}

          {/* TAB 3: GRADES & QUIZZES */}
          {activeTab === 'grades' && (
            <section className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                  {t.gradesTitle} & {t.quizzesTitle}
                </h3>
                <button
                  type="button"
                  onClick={fetchAcademicOverview}
                  disabled={loadingAcademic}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAcademic ? 'animate-spin' : ''}`} />
                  <span>{t.loadAcademicBtn}</span>
                </button>
              </div>

              {loadingAcademic && !academicOverview ? (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 flex items-center justify-center gap-2 text-[13px] text-[var(--muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.loadingAcademic}</span>
                </div>
              ) : academicError ? (
                <div className="rounded-[20px] border border-rose-500/35 bg-rose-500/10 p-4 text-[13px] text-rose-700 dark:text-rose-300">
                  {academicError}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Grades Table */}
                  <div className="lg:col-span-7 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-[16px] font-semibold text-[var(--ink)] flex items-center gap-2">
                        <Award className="w-4 h-4 text-[var(--yellow)]" />
                        <span>{t.gradesTitle}</span>
                      </h4>
                      {gradeStats.count > 0 && gradeStats.avg !== null && (
                        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[8px] bg-[var(--yellow-light)] text-[12px] tabular-nums font-bold text-[var(--yellow)]">
                          <span>
                            {t.gradeSummaryAvg}: {gradeStats.avg}%
                          </span>
                          <span>·</span>
                          <span>
                            {t.gradeSummaryCount}: {gradeStats.count}
                          </span>
                        </div>
                      )}
                    </div>

                    {!academicOverview || filteredGrades.length === 0 ? (
                      <p className="text-[13px] text-[var(--muted)] py-4">
                        {t.emptyGrades}
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {/* Continuous Assessment Course Progress Bars */}
                        {(() => {
                          const byCourse = new Map<
                            number,
                            { shortname: string; pcts: number[]; totalPct: number | null }
                          >();
                          for (const g of filteredGrades) {
                            const entry = byCourse.get(g.courseId) || {
                              shortname: g.courseShortname,
                              pcts: [],
                              totalPct: null,
                            };
                            const m = /([\d.,]+)\s*%/.exec(g.percentageFormatted || '');
                            const pctVal = m ? Number(m[1].replace(',', '.')) : NaN;
                            if (Number.isFinite(pctVal)) {
                              if (g.itemModule === 'course') {
                                entry.totalPct = pctVal;
                              } else {
                                entry.pcts.push(pctVal);
                              }
                            }
                            byCourse.set(g.courseId, entry);
                          }
                          const summaries = Array.from(byCourse.entries())
                            .map(([courseId, v]) => {
                              const pct =
                                v.totalPct !== null
                                  ? v.totalPct
                                  : v.pcts.length > 0
                                    ? v.pcts.reduce((a, b) => a + b, 0) / v.pcts.length
                                    : null;
                              return { courseId, shortname: v.shortname, pct };
                            })
                            .filter((x) => x.pct !== null);
                          if (summaries.length === 0) return null;
                          return (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-3 border-b border-[var(--line)]">
                              {summaries.map((s) => {
                                const clamped = Math.max(0, Math.min(100, Number(s.pct || 0)));
                                return (
                                  <div
                                    key={s.courseId}
                                    className="rounded-[12px] border border-[var(--line)] bg-[var(--soft)]/40 p-3 space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between text-[12.5px]">
                                      <span className="font-bold text-[var(--blue)] truncate">
                                        {s.shortname}
                                      </span>
                                      <span className="font-bold tabular-nums text-[var(--green-dark)]">
                                        {clamped.toFixed(1)}%
                                      </span>
                                    </div>
                                    <div className="h-2 rounded-full bg-[var(--line)]/60 overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-[var(--green)] transition-all"
                                        style={{ width: `${clamped}%` }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}

                        <div className="divide-y divide-[var(--line)]">
                          {filteredGrades.slice(0, 60).map((g, idx) => (
                            <div
                              key={`${g.courseId}-${g.id}-${idx}`}
                              className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 text-[12px]">
                                  <span className="font-semibold text-[var(--blue)]">
                                    {g.courseShortname}
                                  </span>
                                  {g.categoryName && (
                                    <>
                                      <span className="text-[var(--muted)]">·</span>
                                      <span className="text-[var(--muted)]">{g.categoryName}</span>
                                    </>
                                  )}
                                  {g.weightFormatted && (
                                    <>
                                      <span className="text-[var(--muted)]">·</span>
                                      <span className="tabular-nums text-[var(--muted)]">
                                        {language === 'en' ? 'Weight' : 'Bobot'}: {g.weightFormatted}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <p className="text-[14px] font-semibold text-[var(--ink)] truncate">
                                  {g.itemName}
                                </p>
                                {g.rangeFormatted && (
                                  <p className="text-[11.5px] tabular-nums text-[var(--muted)]">
                                    {language === 'en' ? 'Range' : 'Rentang'}: {g.rangeFormatted}
                                  </p>
                                )}
                                {g.feedback && (
                                  <p className="text-[12px] text-[var(--muted)] truncate">
                                    {g.feedback}
                                  </p>
                                )}
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                <p className="text-[15px] font-bold text-[var(--ink)]">
                                  {g.gradeFormatted}
                                </p>
                                {g.percentageFormatted !== '-' && (
                                  <p className="text-[12px] font-semibold text-[var(--green-dark)]">
                                    {g.percentageFormatted}
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Quizzes List */}
                  <div className="lg:col-span-5 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
                    <h4 className="font-display text-[16px] font-semibold text-[var(--ink)] flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-[var(--green)]" />
                      <span>{t.quizzesTitle}</span>
                    </h4>

                    {!academicOverview || filteredQuizzes.length === 0 ? (
                      <p className="text-[13px] text-[var(--muted)] py-4">
                        {t.emptyQuizzes}
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--line)]">
                        {filteredQuizzes.map((q) => (
                          <div key={q.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-[var(--blue)]">
                                {q.courseShortname}
                              </span>
                              <span className="text-[12px] tabular-nums text-[var(--muted)]">
                                {q.timeLimitMinutes > 0
                                  ? t.quizTimeLimit(q.timeLimitMinutes)
                                  : t.quizNoLimit}
                              </span>
                            </div>
                            <p className="text-[14px] font-bold text-[var(--ink)]">
                              {q.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] tabular-nums text-[var(--muted)]">
                              {q.attemptsCount !== undefined && (
                                <span>
                                  {language === 'en' ? 'Attempts' : 'Percobaan'}:{' '}
                                  <strong className="text-[var(--ink)]">
                                    {q.attemptsCount}
                                    {q.attemptsAllowed > 0 ? `/${q.attemptsAllowed}` : ''}
                                  </strong>
                                </span>
                              )}
                              {q.bestGrade !== undefined && q.bestGrade !== null && (
                                <>
                                  <span>·</span>
                                  <span className="font-semibold text-[var(--green-dark)]">
                                    {language === 'en' ? 'Score' : 'Skor'}: {q.bestGrade}
                                    {q.gradeMax ? ` / ${q.gradeMax}` : ''}
                                  </span>
                                </>
                              )}
                            </div>
                            {(q.timeOpen || q.timeClose) && (
                              <p className="text-[12px] tabular-nums text-[var(--muted)]">
                                {q.timeOpen ? `${language === 'en' ? 'Opens' : 'Buka'}: ${formatDueDate(q.timeOpen, t)}` : ''}
                                {q.timeOpen && q.timeClose ? ' · ' : ''}
                                {q.timeClose ? `${t.dueLabel} ${formatDueDate(q.timeClose, t)}` : ''}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                              <a
                                href={q.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] hover:underline whitespace-nowrap"
                              >
                                <span>{t.openQuizBtn}</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/arena?mode=hunter&topic=${encodeURIComponent(`${q.courseShortname}: ${q.name}`)}`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--pink)] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>
                                  {language === 'en'
                                    ? 'Practice in Hunter Mode'
                                    : 'Latih di Hunter Mode'}
                                </span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 4: ANNOUNCEMENTS & INTERACTIVE FORUMS */}
          {activeTab === 'announcements' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="text-[13px] font-medium text-[var(--muted)] tabular-nums">
                    {t.kpiAnnouncements}: {filteredAnnouncements.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUnreadAnnouncementsOnly((v) => !v)}
                    className={`min-h-[34px] px-3 py-1 rounded-[10px] border text-[12px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      unreadAnnouncementsOnly
                        ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)]'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {language === 'en' ? 'Unread only' : 'Belum dibaca saja'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setNewTopicOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t.newDiscussionBtn}</span>
                </button>
              </div>

              {newTopicOpen && (
                <form
                  onSubmit={handleCreateForumTopic}
                  className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-[16px] font-semibold text-[var(--ink)]">
                      {t.newDiscussionTitle}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setNewTopicOpen(false)}
                      className="p-2 rounded-[10px] text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5">
                      {t.selectForumLabel}
                    </label>
                    <select
                      value={newTopicForumId}
                      onChange={(e) => setNewTopicForumId(Number(e.target.value))}
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                    >
                      {(academicOverview?.forums || []).map((f) => {
                        const course = state.courses.find((c) => c.moodleCourseId === f.courseId);
                        return (
                          <option key={f.id} value={f.id}>
                            {course ? `${course.shortname} — ` : ''}
                            {f.name}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <input
                    type="text"
                    required
                    value={newTopicSubject}
                    onChange={(e) => setNewTopicSubject(e.target.value)}
                    placeholder={t.discussionSubjectLabel}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                  />

                  <textarea
                    rows={3}
                    required
                    value={newTopicMessage}
                    onChange={(e) => setNewTopicMessage(e.target.value)}
                    placeholder={t.discussionMessageLabel}
                    className="w-full p-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                  />

                  <button
                    type="submit"
                    disabled={creatingTopic || !newTopicForumId}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    <span>{creatingTopic ? t.markingAttendanceBtn : t.postDiscussionBtn}</span>
                  </button>
                </form>
              )}

              {filteredAnnouncements.length === 0 ? (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center space-y-2">
                  <Megaphone className="w-8 h-8 text-[var(--blue)] mx-auto" />
                  <p className="text-[15px] font-bold text-[var(--ink)]">
                    {t.emptyAnnouncements}
                  </p>
                  <p className="text-[13px] text-[var(--muted)]">
                    {t.emptyAnnouncementsSub}
                  </p>
                </div>
              ) : (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)] overflow-hidden">
                  {filteredAnnouncements.map((item) => {
                    const cleanHtml = DOMPurify.sanitize(item.message || '', {
                      USE_PROFILES: { html: true },
                      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
                      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
                    });
                    const isThreadOpen = expandedDiscussionId === item.moodleDiscussionId;
                    const posts = forumPostsByDiscussion[item.moodleDiscussionId] || [];
                    const rootPostId = posts[0]?.id || 0;
                    return (
                      <article
                        key={item.id}
                        className="p-4 sm:p-5 space-y-2.5 hover:bg-[var(--soft)]/20 transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                            <span className="font-bold text-[var(--blue)]">
                              {item.courseShortname}
                            </span>
                            {item.pinned && (
                              <>
                                <span className="text-[var(--muted)]">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-[var(--yellow)]">
                                  <Pin className="w-3 h-3" />
                                  <span>{language === 'en' ? 'Pinned' : 'Disematkan'}</span>
                                </span>
                              </>
                            )}
                            {item.isUnread && (
                              <>
                                <span className="text-[var(--muted)]">·</span>
                                <span className="font-semibold text-[var(--pink)]">
                                  {language === 'en' ? 'Unread' : 'Baru'}
                                </span>
                              </>
                            )}
                            <span className="text-[var(--muted)]">·</span>
                            <span className="font-medium text-[var(--muted)]">
                              {t.byAuthor}{' '}
                              <strong className="text-[var(--ink)]">
                                {item.author}
                              </strong>
                            </span>
                          </div>
                          <span className="text-[12px] tabular-nums text-[var(--muted)]">
                            {new Date(item.postedAt).toLocaleString(t.locale, {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <h3 className="font-display text-[16px] font-semibold text-[var(--ink)]">
                          {item.title}
                        </h3>

                        {cleanHtml && (
                          <div
                            className="text-[14px] text-[var(--ink)]/90 leading-relaxed space-y-2 [&_a]:text-[var(--green-dark)] [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-1.5"
                            dangerouslySetInnerHTML={{ __html: cleanHtml }}
                          />
                        )}

                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => handleToggleDiscussionPosts(item.moodleDiscussionId)}
                            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] hover:underline cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>{isThreadOpen ? t.hideRepliesBtn : t.viewRepliesBtn}</span>
                          </button>
                        </div>

                        {isThreadOpen && (
                          <div className="mt-2 pt-3 border-t border-[var(--line)] space-y-3">
                            {loadingDiscussionId === item.moodleDiscussionId ? (
                              <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>{t.loading}</span>
                              </div>
                            ) : (
                              <>
                                {posts.slice(1).map((post) => {
                                  const postHtml = DOMPurify.sanitize(post.message || '', {
                                    USE_PROFILES: { html: true },
                                    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
                                    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
                                  });
                                  return (
                                    <div
                                      key={post.id}
                                      className="border-l-2 border-[var(--green)]/40 pl-3.5 py-1 space-y-1"
                                    >
                                      <div className="flex items-center justify-between text-[12px] text-[var(--muted)]">
                                        <strong className="text-[var(--ink)]">
                                          {post.author}
                                        </strong>
                                        <span className="tabular-nums">
                                          {formatDueDate(post.createdAt, t)}
                                        </span>
                                      </div>
                                      <div
                                        className="text-[13px] text-[var(--ink)]/90"
                                        dangerouslySetInnerHTML={{ __html: postHtml }}
                                      />
                                    </div>
                                  );
                                })}

                                {rootPostId > 0 && (
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={replyDrafts[item.moodleDiscussionId] || ''}
                                      onChange={(e) =>
                                        setReplyDrafts((prev) => ({
                                          ...prev,
                                          [item.moodleDiscussionId]: e.target.value,
                                        }))
                                      }
                                      placeholder={t.replyPlaceholder}
                                      className="flex-1 min-h-[40px] px-3.5 py-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--green)]"
                                    />
                                    <button
                                      type="button"
                                      disabled={sendingReplyId === item.moodleDiscussionId}
                                      onClick={() =>
                                        handleSendForumReply(
                                          item.moodleDiscussionId,
                                          rootPostId,
                                          item.title
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold cursor-pointer transition-colors"
                                    >
                                      <Send className="w-3.5 h-3.5" />
                                      <span>{t.sendReplyBtn}</span>
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 5: COURSES & MATERIALS */}
          {activeTab === 'courses' && (
            <section className="space-y-3">
              {hiddenCoursesCount > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowHiddenCourses((s) => !s)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {showHiddenCourses ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                    <span>{t.showHiddenCourses(hiddenCoursesCount)}</span>
                  </button>
                </div>
              )}

              {filteredCourses.length === 0 ? (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center space-y-2">
                  <FolderOpen className="w-8 h-8 text-[var(--green)] mx-auto" />
                  <p className="text-[15px] font-bold text-[var(--ink)]">
                    {t.emptyCourses}
                  </p>
                </div>
              ) : (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)]">
                  {filteredCourses.map((course) => {
                    const isExpanded = expandedCourseId === course.id;
                    const sections = courseSections[course.id];
                    const isLoading = loadingCourseId === course.id;
                    const loadErr = courseLoadError[course.id];
                    const courseAssignCount = state.assignments.filter(
                      (a) => a.courseId === course.id && !a.isCompleted
                    ).length;

                    return (
                      <div
                        key={course.id}
                        className={course.isHidden ? 'opacity-70' : ''}
                      >
                        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--soft)]/20 transition-colors">
                          <button
                            type="button"
                            onClick={() => {
                              const nextId = isExpanded ? null : course.id;
                              setExpandedCourseId(nextId);
                              if (nextId) fetchCourseMaterials(nextId);
                            }}
                            className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                                <span className="font-bold text-[var(--green-dark)]">
                                  {course.shortname}
                                </span>
                                {courseAssignCount > 0 && (
                                  <>
                                    <span className="text-[var(--muted)]">·</span>
                                    <span className="font-semibold text-[var(--yellow)] tabular-nums">
                                      {t.activeTasksPill(courseAssignCount)}
                                    </span>
                                  </>
                                )}
                              </div>
                              <h3 className="font-display text-[15px] sm:text-[16px] font-semibold text-[var(--ink)] truncate">
                                {course.fullname}
                              </h3>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 text-[var(--muted)]">
                              <span className="hidden md:inline text-[13px] font-medium whitespace-nowrap">
                                {isExpanded ? t.hideMaterials : t.viewMaterials}
                              </span>
                              {isExpanded ? (
                                <ChevronDown className="w-5 h-5" />
                              ) : (
                                <ChevronRight className="w-5 h-5" />
                              )}
                            </div>
                          </button>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="relative" data-lms-menu>
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenCourseMenuId((id) => (id === course.id ? null : course.id))
                                }
                                aria-label={APP_COPY[language].nav.moreActions}
                                className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer transition-colors"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>

                              {openCourseMenuId === course.id && (
                                <div className="absolute right-0 mt-1.5 w-52 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] shadow-xl p-1.5 space-y-0.5 z-30">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenCourseMenuId(null);
                                      navigate(
                                        `/arena?topic=${encodeURIComponent(`${course.shortname} - ${course.fullname}`)}`
                                      );
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                                  >
                                    <Sparkles className="w-4 h-4 text-[var(--yellow)]" />
                                    <span>{t.practiceQuizBtn}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenCourseMenuId(null);
                                      handleToggleCourseVisibility(course);
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer text-left"
                                  >
                                    {course.isHidden ? (
                                      <>
                                        <Eye className="w-4 h-4 text-[var(--green)]" />
                                        <span>{t.unhideCourseBtn}</span>
                                      </>
                                    ) : (
                                      <>
                                        <EyeOff className="w-4 h-4 text-[var(--muted)]" />
                                        <span>{t.hideCourseBtn}</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-[var(--line)] bg-[var(--soft)]/30 px-4 sm:px-5 py-4 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-semibold text-[var(--muted)]">
                                {t.courseModulesLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => fetchCourseMaterials(course.id, true)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] hover:underline cursor-pointer"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                                <span>{t.reloadBtn}</span>
                              </button>
                            </div>

                            {isLoading && !sections ? (
                              <div className="py-6 flex items-center justify-center gap-2 text-[13px] text-[var(--muted)]">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>{t.loadingModules}</span>
                              </div>
                            ) : loadErr ? (
                              <div className="rounded-[14px] border border-rose-500/30 bg-rose-500/10 p-3 text-[13px] text-rose-600 dark:text-rose-300">
                                {loadErr}
                              </div>
                            ) : !sections || sections.length === 0 ? (
                              <p className="text-[13px] text-[var(--muted)] py-3">
                                {t.noModules}
                              </p>
                            ) : (
                              <div className="divide-y divide-[var(--line)]">
                                {sections.map((section) => (
                                  <div key={section.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                                    <h4 className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                                      {section.name}
                                    </h4>

                                    <div className="divide-y divide-[var(--line)]/60">
                                      {section.modules.map((mod) => (
                                        <div key={mod.id} className="py-2.5 first:pt-1 last:pb-1 space-y-2">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                              <button
                                                type="button"
                                                disabled={togglingCmid === mod.id}
                                                onClick={() => handleToggleModuleCompletion(course, mod)}
                                                aria-label={
                                                  language === 'en'
                                                    ? `Mark ${mod.name} as completed`
                                                    : `Tandai ${mod.name} selesai`
                                                }
                                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                                  mod.completed
                                                    ? 'bg-[var(--green)] border-[var(--green)] text-white'
                                                    : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)]'
                                                }`}
                                              >
                                                {togglingCmid === mod.id ? (
                                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                                ) : mod.completed ? (
                                                  <Check className="w-3 h-3 stroke-[2.5]" />
                                                ) : null}
                                              </button>
                                              <FileText className="w-4 h-4 text-[var(--blue)] shrink-0" />
                                              <span
                                                className={`text-[14px] font-semibold truncate ${
                                                  mod.completed
                                                    ? 'text-[var(--muted)] line-through'
                                                    : 'text-[var(--ink)]'
                                                }`}
                                              >
                                                {mod.name}
                                              </span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                                              {mod.modname === 'page' && mod.pageContentHtml && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setPreviewPageModule({
                                                      courseName: `${course.shortname} — ${course.fullname}`,
                                                      mod,
                                                    })
                                                  }
                                                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--blue)] hover:underline whitespace-nowrap cursor-pointer"
                                                >
                                                  <BookOpen className="w-3.5 h-3.5" />
                                                  <span>{language === 'en' ? 'Read Page' : 'Baca Halaman'}</span>
                                                </button>
                                              )}
                                              {mod.externalUrl && (
                                                <a
                                                  href={mod.externalUrl}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--blue)] hover:underline whitespace-nowrap"
                                                >
                                                  <Link2 className="w-3.5 h-3.5" />
                                                  <span>{language === 'en' ? 'Open Link' : 'Buka Tautan'}</span>
                                                </a>
                                              )}
                                              {mod.url && (
                                                <a
                                                  href={mod.url}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--green-dark)] hover:underline whitespace-nowrap"
                                                >
                                                  <span>{t.openModule}</span>
                                                  <ExternalLink className="w-3.5 h-3.5" />
                                                </a>
                                              )}
                                            </div>
                                          </div>

                                          {mod.files.length > 0 && (
                                            <div className="pl-6 space-y-1.5">
                                              {mod.files.map((file, idx) => (
                                                <div
                                                  key={`${mod.id}-${idx}`}
                                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5"
                                                >
                                                  <div className="min-w-0">
                                                    <p className="text-[13px] font-semibold text-[var(--ink)] truncate">
                                                      {file.filename}
                                                    </p>
                                                    <p className="text-[12px] tabular-nums text-[var(--muted)]">
                                                      {formatBytes(file.filesize)} · {file.mimetype}
                                                    </p>
                                                  </div>

                                                  <div className="flex flex-wrap items-center gap-2 shrink-0 text-[12px] font-semibold">
                                                    <button
                                                      type="button"
                                                      disabled={savingFileKey === `${mod.id}-${idx}`}
                                                      onClick={() =>
                                                        handleSaveCourseFileToDrive(
                                                          course,
                                                          file,
                                                          `${mod.id}-${idx}`
                                                        )
                                                      }
                                                      className="inline-flex items-center gap-1 text-[var(--blue)] hover:underline disabled:opacity-60 cursor-pointer"
                                                    >
                                                      {savingFileKey === `${mod.id}-${idx}` ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                      ) : (
                                                        <FolderPlus className="w-3.5 h-3.5" />
                                                      )}
                                                      <span>{t.saveToDriveBtn}</span>
                                                    </button>
                                                    <span className="text-[var(--line)]">·</span>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        handleAccessLmsFile(file.fileurl, file.filename, false)
                                                      }
                                                      className="inline-flex items-center gap-1 text-[var(--green-dark)] hover:underline cursor-pointer"
                                                    >
                                                      <ExternalLink className="w-3.5 h-3.5" />
                                                      <span>{t.openFile}</span>
                                                    </button>
                                                    <span className="text-[var(--line)]">·</span>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        handleAccessLmsFile(file.fileurl, file.filename, true)
                                                      }
                                                      className="inline-flex items-center gap-1 text-[var(--ink)] hover:underline cursor-pointer"
                                                    >
                                                      <Download className="w-3.5 h-3.5" />
                                                      <span>{t.downloadFile}</span>
                                                    </button>
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 6: UNIFIED ACADEMIC CALENDAR */}
          {activeTab === 'calendar' && (
            <section className="space-y-4">
              <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-[var(--green-dark)]" />
                    <span>
                      {language === 'en'
                        ? 'Unified SPeCTRUM Academic Calendar'
                        : 'Kalender Akademik Terpadu SPeCTRUM'}
                    </span>
                  </h4>
                  <p className="text-[12.5px] text-[var(--muted)] mt-0.5">
                    {language === 'en'
                      ? 'Combines official Moodle calendar events, assignment deadlines, quizzes, and your weekly class schedules.'
                      : 'Menggabungkan event kalender Moodle, deadline tugas, kuis, dan jadwal kelas mingguanmu.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={loadingCalendar}
                    onClick={() => void fetchCalendarData()}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingCalendar ? 'animate-spin' : ''}`} />
                    <span>{t.reloadBtn}</span>
                  </button>
                  <Link
                    to="/calendar"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold whitespace-nowrap"
                  >
                    <span>{APP_COPY[language].nav.calendarFull}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              {loadingCalendar && !calendarLoaded ? (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 flex items-center justify-center gap-2 text-[14px] text-[var(--muted)]">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--green)]" />
                  <span>{t.loading}</span>
                </div>
              ) : calendarError ? (
                <div className="rounded-[20px] border border-rose-500/35 bg-rose-500/10 p-4 text-[13px] text-rose-700 dark:text-rose-300">
                  {calendarError}
                </div>
              ) : (() => {
                const combinedItems: Array<{
                  id: string;
                  courseShortname: string;
                  title: string;
                  startAt: string;
                  kind: string;
                  url: string | null;
                }> = [
                  ...calendarEvents.map((ev) => ({
                    id: `ev_${ev.id}`,
                    courseShortname: ev.courseShortname || 'SPeCTRUM',
                    title: ev.title,
                    startAt: ev.startAt,
                    kind: ev.moduleName || ev.eventType || 'event',
                    url: ev.url || null,
                  })),
                  ...state.assignments
                    .filter((a) => a.dueDate)
                    .map((a) => ({
                      id: `as_${a.id}`,
                      courseShortname: a.courseShortname,
                      title: a.title,
                      startAt: a.dueDate!,
                      kind: language === 'en' ? 'Assignment Due' : 'Deadline Tugas',
                      url: a.courseUrl || null,
                    })),
                  ...(academicOverview?.quizzes || [])
                    .filter((q) => q.timeClose)
                    .map((q) => ({
                      id: `qz_${q.id}`,
                      courseShortname: q.courseShortname,
                      title: q.name,
                      startAt: q.timeClose!,
                      kind: language === 'en' ? 'Quiz Close' : 'Batas Kuis',
                      url: q.url || null,
                    })),
                ]
                  .filter((item) => {
                    if (selectedCourseObj && item.courseShortname !== selectedCourseObj.shortname) {
                      return false;
                    }
                    const q = searchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      item.title.toLowerCase().includes(q) ||
                      item.courseShortname.toLowerCase().includes(q)
                    );
                  })
                  .sort((a, b) => a.startAt.localeCompare(b.startAt));

                return combinedItems.length === 0 ? (
                  <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center space-y-2">
                    <CalendarDays className="w-8 h-8 text-[var(--blue)] mx-auto" />
                    <p className="text-[15px] font-bold text-[var(--ink)]">
                      {language === 'en' ? 'No upcoming calendar events' : 'Belum ada agenda kalender mendatang'}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)]">
                    {combinedItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-[12px]">
                            <span className="font-bold text-[var(--blue)]">
                              {item.courseShortname}
                            </span>
                            <span className="text-[var(--muted)]">·</span>
                            <span className="font-semibold text-[var(--green-dark)] capitalize">
                              {item.kind}
                            </span>
                            <span className="text-[var(--muted)]">·</span>
                            <span className="tabular-nums text-[var(--muted)]">
                              {formatDueDate(item.startAt, t)}
                            </span>
                          </div>
                          <p className="text-[14.5px] font-bold text-[var(--ink)] mt-0.5 truncate">
                            {item.title}
                          </p>
                        </div>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--green-dark)] hover:underline whitespace-nowrap shrink-0"
                          >
                            <span>{t.openInLms}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </section>
          )}

          {/* TAB 7: GROUPS, OCC & COURSE ROSTERS */}
          {activeTab === 'groups' && (
            <section className="space-y-4">
              <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
                    <Users className="w-4 h-4 text-[var(--blue)]" />
                    <span>
                      {language === 'en'
                        ? 'Enrolled Occurrences & Study Groups'
                        : 'Grup Kuliah, Tutorial Occ & Peserta'}
                    </span>
                  </h4>
                  <p className="text-[12.5px] text-[var(--muted)] mt-0.5">
                    {language === 'en'
                      ? 'Synced directly from SPeCTRUM course group memberships.'
                      : 'Disinkronkan langsung dari daftar grup & Occ SPeCTRUM mata kuliahmu.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={loadingGroups}
                  onClick={() => void fetchCourseGroups()}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingGroups ? 'animate-spin' : ''}`} />
                  <span>{t.reloadBtn}</span>
                </button>
              </div>

              {loadingGroups && !groupsLoaded ? (
                <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 flex items-center justify-center gap-2 text-[14px] text-[var(--muted)]">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--green)]" />
                  <span>{t.loading}</span>
                </div>
              ) : groupsError ? (
                <div className="rounded-[20px] border border-rose-500/35 bg-rose-500/10 p-4 text-[13px] text-rose-700 dark:text-rose-300">
                  {groupsError}
                </div>
              ) : (() => {
                const filteredGrp = courseGroups.filter((g) => {
                  if (selectedCourseObj && g.courseId !== selectedCourseObj.moodleCourseId) {
                    return false;
                  }
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    g.name.toLowerCase().includes(q) ||
                    g.courseShortname.toLowerCase().includes(q) ||
                    g.courseFullname.toLowerCase().includes(q)
                  );
                });

                if (filteredGrp.length === 0) {
                  return (
                    <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center space-y-2">
                      <Users className="w-8 h-8 text-[var(--blue)] mx-auto" />
                      <p className="text-[15px] font-bold text-[var(--ink)]">
                        {language === 'en'
                          ? 'No course groups or Occ assigned in SPeCTRUM yet'
                          : 'Belum ada grup atau Occ yang tercatat di SPeCTRUM'}
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredGrp.map((grp) => (
                      <div
                        key={`${grp.courseId}-${grp.groupId}`}
                        className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[12px] font-bold text-[var(--blue)]">
                              {grp.courseShortname}
                            </span>
                            <h5 className="font-display text-[16px] font-semibold text-[var(--ink)] truncate">
                              {grp.name}
                            </h5>
                            <p className="text-[12px] text-[var(--muted)] truncate">
                              {grp.courseFullname}
                            </p>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-[8px] bg-[var(--green-light)] text-[var(--green-dark)] text-[11.5px] font-semibold tabular-nums whitespace-nowrap shrink-0">
                            {grp.members.length} {language === 'en' ? 'members' : 'anggota'}
                          </span>
                        </div>

                        {grp.description && (
                          <p className="text-[12.5px] text-[var(--muted)]">
                            {grp.description}
                          </p>
                        )}

                        {grp.membersRestricted ? (
                          <p className="text-[12px] text-[var(--muted)] rounded-[10px] border border-[var(--line)] bg-[var(--soft)]/40 p-2.5">
                            {language === 'en'
                              ? 'Member list visibility is restricted by SPeCTRUM permissions for this course.'
                              : 'Daftar anggota grup dibatasi oleh izin SPeCTRUM untuk mata kuliah ini.'}
                          </p>
                        ) : grp.members.length > 0 ? (
                          <div className="max-h-48 overflow-y-auto divide-y divide-[var(--line)]/60 pr-1">
                            {grp.members.map((m) => {
                              const anyMember = m as any;
                              const avatarUrl = anyMember.profileImageUrl || m.profileimageurl;
                              const roleText = anyMember.role || m.roles?.[0] || '';
                              return (
                                <div key={m.id} className="py-1.5 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {avatarUrl ? (
                                      <img
                                        src={avatarUrl}
                                        alt={m.fullname}
                                        className="w-6 h-6 rounded-full object-cover shrink-0"
                                      />
                                    ) : (
                                      <div className="w-6 h-6 rounded-full bg-[var(--soft)] text-[var(--muted)] text-[11px] font-bold flex items-center justify-center shrink-0">
                                        {m.fullname.slice(0, 1).toUpperCase()}
                                      </div>
                                    )}
                                    <span className="text-[13px] font-medium text-[var(--ink)] truncate">
                                      {m.fullname}
                                    </span>
                                  </div>
                                  {roleText && (
                                    <span className="text-[11px] text-[var(--muted)] capitalize whitespace-nowrap shrink-0">
                                      {roleText}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </section>
          )}
        </div>
      )}

      {/* ASSIGNMENT SUBMISSION MODAL */}
      {submissionModalAssign &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lms-submit-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !submittingAssign) {
                setSubmissionModalAssign(null);
              }
            }}
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
          <div className="w-full max-w-xl rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--green-dark)]">
                  {submissionModalAssign.courseShortname} · {t.submitModalTitle}
                </p>
                <h3
                  id="lms-submit-modal-title"
                  className="font-display text-[19px] font-semibold text-[var(--ink)] mt-0.5"
                >
                  {submissionModalAssign.title}
                </h3>
                <p className="text-[13px] tabular-nums text-[var(--muted)] mt-0.5">
                  {t.dueLabel} {formatDueDate(submissionModalAssign.dueDate, t)}
                </p>
              </div>
              <button
                type="button"
                disabled={submittingAssign}
                onClick={() => setSubmissionModalAssign(null)}
                aria-label="Close"
                className="p-2 rounded-[12px] text-[var(--muted)] hover:bg-[var(--soft)] disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingSubmission ? (
              <div className="py-8 flex items-center justify-center gap-2 text-[13px] text-[var(--muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--green)]" />
                <span>{t.loadingSubmission}</span>
              </div>
            ) : (
              <>
                {submissionInfo && (
                  <div className="rounded-[16px] border border-[var(--line)] bg-[var(--soft)] p-3.5 space-y-2 text-[13px]">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <p className="text-[var(--muted)]">{t.submissionStatusLabel}</p>
                        <p className="font-bold text-[var(--ink)] capitalize">
                          {submissionInfo.status}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--muted)]">{t.gradingStatusLabel}</p>
                        <p className="font-bold text-[var(--ink)] capitalize">
                          {submissionInfo.gradingStatus}
                        </p>
                      </div>
                      {submissionInfo.grade && (
                        <div>
                          <p className="text-[var(--muted)]">{t.gradeLabel}</p>
                          <p className="font-bold text-[var(--green-dark)]">
                            {submissionInfo.grade}
                          </p>
                        </div>
                      )}
                    </div>

                    {submissionInfo.submittedFiles.length > 0 && (
                      <div className="pt-2 border-t border-[var(--line)] space-y-1">
                        <p className="font-semibold text-[var(--ink)]">
                          {t.submittedFilesLabel}:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {submissionInfo.submittedFiles.map((sf, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleAccessLmsFile(sf.fileurl, sf.filename, true)}
                              className="inline-flex items-center gap-1 text-[var(--blue)] hover:underline font-medium cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{sf.filename}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {submissionInfo.rubricCriteria && submissionInfo.rubricCriteria.length > 0 && (
                      <div className="pt-2 border-t border-[var(--line)] space-y-2">
                        <p className="font-semibold text-[var(--ink)] flex items-center gap-1.5">
                          <ClipboardList className="w-3.5 h-3.5 text-[var(--blue)]" />
                          <span>
                            {language === 'en' ? 'Grading Rubric' : 'Rubrik Penilaian'}
                          </span>
                        </p>
                        <div className="space-y-1.5">
                          {submissionInfo.rubricCriteria.map((rc) => (
                            <div
                              key={rc.id}
                              className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-2.5 text-[12px] space-y-1"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-semibold text-[var(--ink)]">
                                  {rc.description}
                                </span>
                                {rc.score !== null && (
                                  <span className="font-bold tabular-nums text-[var(--green-dark)] whitespace-nowrap shrink-0">
                                    {rc.score}
                                    {rc.maxScore !== null ? ` / ${rc.maxScore}` : ''}
                                  </span>
                                )}
                              </div>
                              {rc.remark && (
                                <p className="text-[var(--muted)]">{rc.remark}</p>
                              )}
                              {rc.levels && rc.levels.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px] text-[var(--muted)]">
                                  {rc.levels.map((lv, lIdx) => (
                                    <span
                                      key={lIdx}
                                      className="px-1.5 py-0.5 rounded bg-[var(--soft)] tabular-nums"
                                    >
                                      {lv.score}pt: {lv.definition}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {submissionInfo.feedbackHtml && (
                      <div className="pt-2 border-t border-[var(--line)]">
                        <p className="font-semibold text-[var(--ink)] mb-1">
                          {t.lecturerFeedbackLabel}:
                        </p>
                        <div
                          className="text-[13px] text-[var(--ink)]/90"
                          dangerouslySetInnerHTML={{
                            __html: DOMPurify.sanitize(submissionInfo.feedbackHtml, {
                              USE_PROFILES: { html: true },
                              FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
                              FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
                            }),
                          }}
                        />
                      </div>
                    )}

                    {(submissionInfo.locked ||
                      (!submissionInfo.canEdit && !submissionInfo.canSubmit)) && (
                      <div className="pt-2 border-t border-[var(--line)] text-[13px] text-[var(--yellow)] font-medium">
                        {language === 'en'
                          ? 'Submissions are currently locked or finalized in Moodle.'
                          : 'Pengumpulan tugas sedang dikunci atau sudah dikumpulkan final di Moodle.'}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  {submissionInfo?.allowOnlineText !== false && (
                    <div>
                      <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5">
                        {t.onlineTextLabel}
                      </label>
                      <textarea
                        rows={4}
                        value={submissionText}
                        disabled={
                          submittingAssign || Boolean(submissionInfo && !submissionInfo.canEdit)
                        }
                        onChange={(e) => {
                          setSubmissionText(e.target.value);
                          if (submissionError) setSubmissionError(null);
                        }}
                        placeholder={t.onlineTextPlaceholder}
                        className="w-full p-3.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)]/70 disabled:opacity-60 focus:outline-none focus:border-[var(--green)]"
                      />
                    </div>
                  )}

                  {submissionInfo?.allowFileUpload !== false && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="block text-[13px] font-semibold text-[var(--ink)]">
                          {t.attachFileLabel}{' '}
                          <span className="font-normal text-[var(--muted)]">
                            ({language === 'en' ? 'Max 3 MB' : 'Maks. 3 MB'})
                          </span>
                        </label>
                        {submissionFile && (
                          <button
                            type="button"
                            disabled={submittingAssign}
                            onClick={() => setSubmissionFile(null)}
                            className="text-[12px] font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            {language === 'en' ? 'Remove file' : 'Hapus file'}
                          </button>
                        )}
                      </div>
                      <label
                        className={`flex items-center justify-between gap-2 min-h-[48px] px-3.5 py-2 rounded-[14px] border border-dashed border-[var(--line)] bg-[var(--soft)] text-[13px] ${
                          submissionInfo && !submissionInfo.canEdit
                            ? 'opacity-60 cursor-not-allowed'
                            : 'cursor-pointer hover:border-[var(--green)]'
                        }`}
                      >
                        <span className="truncate text-[var(--ink)] font-medium">
                          {submissionFile
                            ? `${submissionFile.name} (${formatBytes(submissionFile.size)})`
                            : t.chooseUploadFile}
                        </span>
                        <UploadCloud className="w-4 h-4 text-[var(--green)] shrink-0" />
                        <input
                          type="file"
                          className="sr-only"
                          disabled={
                            submittingAssign || Boolean(submissionInfo && !submissionInfo.canEdit)
                          }
                          onChange={(e) => {
                            const picked = e.target.files?.[0] || null;
                            e.target.value = '';
                            if (!picked) return;
                            if (picked.size === 0) {
                              setSubmissionFile(null);
                              focusSubmissionError(
                                language === 'en'
                                  ? 'Selected file is empty (0 bytes) and cannot be uploaded.'
                                  : 'File yang dipilih kosong (0 byte) sehingga tidak dapat diunggah.'
                              );
                              return;
                            }
                            if (picked.size > MAX_DIRECT_SUBMISSION_BYTES) {
                              setSubmissionFile(null);
                              focusSubmissionError(
                                language === 'en'
                                  ? 'File exceeds 3 MB limit for direct submission. Please use Open in LMS for larger files.'
                                  : 'Ukuran file melebihi batas 3 MB untuk pengiriman langsung. Gunakan Buka di LMS untuk file lebih besar.'
                              );
                              return;
                            }
                            setSubmissionError(null);
                            setSubmissionFile(picked);
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {submissionError && (
                  <div
                    ref={submissionErrorRef}
                    role="alert"
                    className="rounded-[14px] border border-rose-500/35 bg-rose-500/10 p-3 text-[13px] text-rose-700 dark:text-rose-300 space-y-1.5"
                  >
                    <p>{submissionError}</p>
                    <a
                      href={submissionModalAssign.courseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      <span>{t.openInLms}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--line)]">
                  <a
                    href={submissionModalAssign.courseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--blue)] hover:underline"
                  >
                    <span>{t.openInLms}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={
                        submittingAssign ||
                        loadingSubmission ||
                        Boolean(submissionInfo && !submissionInfo.canEdit)
                      }
                      onClick={() => handleSubmitAssignmentToMoodle(false)}
                      className="min-h-[44px] px-4 py-2 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      {t.saveDraftBtn}
                    </button>

                    <button
                      type="button"
                      disabled={
                        submittingAssign ||
                        loadingSubmission ||
                        Boolean(
                          submissionInfo &&
                            (submissionInfo.locked ||
                              (!submissionInfo.canEdit && !submissionInfo.canSubmit))
                        )
                      }
                      onClick={() => handleSubmitAssignmentToMoodle(true)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[13px] font-bold cursor-pointer transition-colors"
                    >
                      {submittingAssign ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{t.submittingBtn}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>{t.submitFinalBtn}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>,
          document.body
        )}

      {/* INLINE MOD_PAGE READER MODAL */}
      {previewPageModule &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lms-page-reader-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPreviewPageModule(null);
            }}
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-2xl rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 shadow-xl max-h-[85vh] overflow-y-auto space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--line)]">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-[var(--blue)] truncate">
                    {previewPageModule.courseName}
                  </p>
                  <h3
                    id="lms-page-reader-title"
                    className="font-display text-[18px] font-semibold text-[var(--ink)] mt-0.5"
                  >
                    {previewPageModule.mod.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewPageModule(null)}
                  aria-label="Close"
                  className="p-2 rounded-[10px] text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div
                className="text-[14px] text-[var(--ink)] leading-relaxed space-y-2 [&_a]:text-[var(--green-dark)] [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2"
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(previewPageModule.mod.pageContentHtml || '', {
                    USE_PROFILES: { html: true },
                    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
                    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
                  }),
                }}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

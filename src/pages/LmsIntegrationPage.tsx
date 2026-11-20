import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  Award,
  BellRing,
  BookOpen,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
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
  NotebookPen,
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
  Eye,
  EyeOff,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getStoredToken } from '../lib/api';
import { APP_COPY } from '../lib/i18n';
import { clearLmsCalendarSnapshot, saveLmsCalendarSnapshot } from '../lib/lmsSyncHelper';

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
  title: string;
  message: string;
  author: string;
  postedAt: string;
}

interface LmsState {
  connected: boolean;
  stateless?: boolean;
  sessionToken?: string;
  connection: LmsConnection | null;
  courses: SyncedCourse[];
  assignments: SyncedAssignment[];
  announcements: SyncedAnnouncement[];
}

const STATELESS_STORAGE_PREFIX = 'frogystudy_lms_stateless_v1_';
const STATELESS_LAST_KEY = 'frogystudy_lms_stateless_last_v1';

function readStatelessLmsState(uid: string): LmsState | null {
  try {
    const raw =
      localStorage.getItem(`${STATELESS_STORAGE_PREFIX}${uid}`) ||
      localStorage.getItem(STATELESS_LAST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LmsState;
    if (parsed && parsed.connected && parsed.connection && parsed.sessionToken) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStatelessLmsState(uid: string, nextState: LmsState | null) {
  try {
    const key = `${STATELESS_STORAGE_PREFIX}${uid}`;
    if (!nextState || !nextState.connected || !nextState.sessionToken) {
      localStorage.removeItem(key);
      localStorage.removeItem(STATELESS_LAST_KEY);
      return;
    }
    const serialized = JSON.stringify(nextState);
    localStorage.setItem(key, serialized);
    localStorage.setItem(STATELESS_LAST_KEY, serialized);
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
  files: ModuleFile[];
}

interface CourseSection {
  id: number;
  name: string;
  summary: string;
  modules: CourseModule[];
}

interface AssignmentSubmissionInfo {
  assignId: number;
  status: string;
  gradingStatus: string;
  canSubmit: boolean;
  canEdit: boolean;
  grade: string | null;
  feedbackHtml: string;
  onlineText: string;
  submittedFiles: ModuleFile[];
  timemodified: string | null;
}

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
  statusLabel: string | null;
  statusAcronym: string | null;
  canTakeAttendance: boolean;
  hasPassword: boolean;
  statuses: AttendanceStatusOption[];
  url: string;
}

interface AttendanceActivityItem {
  cmid: number;
  instanceId: number;
  name: string;
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  url: string;
}

interface PersonalCourseAttendance {
  present: number;
  late: number;
  excused: number;
  absent: number;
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
  gradeMax: number | null;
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

function readAutoAttendPrefs(uid: string): AutoAttendPrefs {
  try {
    const raw =
      localStorage.getItem(`${AUTO_ATTEND_PREFS_PREFIX}${uid}`) ||
      localStorage.getItem(`${AUTO_ATTEND_PREFS_PREFIX}last_active`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AutoAttendPrefs>;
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
              role:
                r.role === 'late' || r.role === 'excused'
                  ? r.role
                  : 'present',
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
  } catch {
    // ignore
  }
  return {
    autoEnabled: false,
    preferredRole: 'present',
    selectedCourseIds: [],
    globalPassword: '',
    rules: [],
    recordedSessionIds: [],
  };
}

function writeAutoAttendPrefs(uid: string, prefs: AutoAttendPrefs) {
  try {
    const serialized = JSON.stringify(prefs);
    localStorage.setItem(`${AUTO_ATTEND_PREFS_PREFIX}${uid}`, serialized);
    localStorage.setItem(`${AUTO_ATTEND_PREFS_PREFIX}last_active`, serialized);
  } catch {
    // ignore
  }
}

function getPreferredAcronymsForRole(role: AutoAttendRole): string[] {
  if (role === 'late') return ['T', 'L', 'TERLAMBAT', 'LATE'];
  if (role === 'excused') return ['I', 'E', 'IZIN', 'EXCUSED'];
  return ['H', 'P', 'HADIR', 'PRESENT'];
}

function readPersonalAttendance(uid: string): Record<string, PersonalCourseAttendance> {
  try {
    const raw =
      localStorage.getItem(`${ATTENDANCE_LOG_PREFIX}${uid}`) ||
      localStorage.getItem(`${ATTENDANCE_LOG_PREFIX}last_active`);
    return raw ? (JSON.parse(raw) as Record<string, PersonalCourseAttendance>) : {};
  } catch {
    return {};
  }
}

function writePersonalAttendance(uid: string, data: Record<string, PersonalCourseAttendance>) {
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(`${ATTENDANCE_LOG_PREFIX}${uid}`, serialized);
    localStorage.setItem(`${ATTENDANCE_LOG_PREFIX}last_active`, serialized);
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

type ActiveTab = 'deadlines' | 'attendance' | 'grades' | 'announcements' | 'courses';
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
        'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (subNorm === 'submitted') {
    return {
      label: t.dueBadges.submitted,
      className:
        'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (isCompleted) {
    return {
      label: t.dueBadges.done,
      className:
        'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (!dueDate) {
    return {
      label: t.dueBadges.noDue,
      className: 'bg-slate-500/12 text-[#4a6285] dark:text-[#a8b2d1] border-slate-500/25',
    };
  }
  const dueMs = new Date(dueDate).getTime();
  const nowMs = Date.now();
  const diffHours = (dueMs - nowMs) / (1000 * 60 * 60);
  const diffDays = Math.ceil((dueMs - nowMs) / (1000 * 60 * 60 * 24));

  if (diffHours < 0) {
    return {
      label: t.dueBadges.overdue,
      className: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
    };
  }
  if (diffHours <= 24) {
    return {
      label: diffHours <= 6 ? t.dueBadges.soon : t.dueBadges.today,
      className: 'bg-[#FF4081]/15 text-[#D81B60] dark:text-[#FF8AB3] border-[#FF4081]/30',
    };
  }
  if (diffDays <= 2) {
    return {
      label: t.dueBadges.tomorrow,
      className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    };
  }
  return {
    label: t.dueBadges.inDays(diffDays),
    className:
      'bg-[#0f766e]/12 dark:bg-[#64ffda]/12 text-[#0f766e] dark:text-[#64ffda] border-[#0f766e]/25 dark:border-[#64ffda]/25',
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
  } = useApp();
  const navigate = useNavigate();
  const t = APP_COPY[language].lms;
  const activeUid = firebaseUser?.uid || user?.id || 'user_nadia_01';
  const statelessSessionRef = React.useRef<string | null>(null);
  const stateRef = React.useRef<LmsState | null>(null);

  const lmsFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      const token = getStoredToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (activeUid) {
        headers.set('X-Frogy-User-Id', activeUid);
      }
      const fallbackSession =
        statelessSessionRef.current ||
        stateRef.current?.sessionToken ||
        readStatelessLmsState(activeUid)?.sessionToken;
      if (fallbackSession && !headers.has('X-Lms-Session')) {
        headers.set('X-Lms-Session', fallbackSession);
      }

      const res = await fetch(url, { ...options, headers });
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
    [activeUid, t]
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

  // Auth Step 2 inputs
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [rememberCredentials, setRememberCredentials] = useState(true);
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

  // Attendance & Auto-Input Attendance states
  const [attendanceData, setAttendanceData] = useState<{
    wsSupported: boolean;
    sessions: AttendanceSessionItem[];
    activities: AttendanceActivityItem[];
  } | null>(null);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [selectedSessionStatus, setSelectedSessionStatus] = useState<Record<number, number>>({});
  const [sessionPassword, setSessionPassword] = useState<Record<number, string>>({});
  const [submittingSessionId, setSubmittingSessionId] = useState<number | null>(null);
  const [personalAttendance, setPersonalAttendance] = useState<
    Record<string, PersonalCourseAttendance>
  >(() => readPersonalAttendance(activeUid));
  const [autoPrefs, setAutoPrefs] = useState<AutoAttendPrefs>(() => readAutoAttendPrefs(activeUid));
  const [autoQrInput, setAutoQrInput] = useState(() => readAutoAttendPrefs(activeUid).globalPassword);
  const [runningAutoAttend, setRunningAutoAttend] = useState(false);
  const [autoAttendResults, setAutoAttendResults] = useState<AutoCheckInSessionResult[]>([]);
  const [manualLogCourseId, setManualLogCourseId] = useState<string>('');
  const [manualLogStatus, setManualLogStatus] = useState<keyof PersonalCourseAttendance>('present');
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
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

  const syncCalendarCache = useCallback(
    (nextState: LmsState) => {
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
      });
    },
    [activeUid]
  );

  const applySyncedState = useCallback(
    (nextState: LmsState) => {
      if (nextState.connected && nextState.sessionToken) {
        statelessSessionRef.current = nextState.sessionToken;
        writeStatelessLmsState(activeUid, nextState);
      } else if (!nextState.connected) {
        statelessSessionRef.current = null;
      }
      if (nextState.connected) {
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
    const savedLocal = readStatelessLmsState(activeUid);
    if (savedLocal) {
      statelessSessionRef.current = savedLocal.sessionToken || null;
      setState((prev) => prev ?? savedLocal);
      setLoadingInitial(false);
    } else {
      setLoadingInitial(true);
    }

    try {
      const data = await lmsFetch<LmsState>('/api/lms/status');
      if (data.connected) {
        applySyncedState(data);
        return;
      }

      if (savedLocal?.sessionToken) {
        try {
          const restored = await lmsFetch<LmsState>('/api/lms/restore', {
            method: 'POST',
            body: JSON.stringify({
              sessionToken: savedLocal.sessionToken,
              completedAssignIds: (savedLocal.assignments || [])
                .filter((a) => a.isCompleted)
                .map((a) => a.moodleAssignId),
              hiddenCourseIds: (savedLocal.courses || [])
                .filter((c) => c.isHidden)
                .map((c) => c.moodleCourseId),
            }),
          });
          applySyncedState(restored);
          return;
        } catch (restoreErr: any) {
          // Keep cached data visible; only mark expired if Moodle rejected token & no refresh worked
          if (restoreErr?.expired && savedLocal.connection) {
            const expiredState: LmsState = {
              ...savedLocal,
              connection: { ...savedLocal.connection, status: 'expired' },
            };
            setState(expiredState);
            writeStatelessLmsState(activeUid, expiredState);
          } else {
            setState(savedLocal);
          }
          return;
        }
      }

      applySyncedState(data);
    } catch (err: any) {
      if (savedLocal) {
        statelessSessionRef.current = savedLocal.sessionToken || null;
        setState(savedLocal);
      } else {
        showToast(t.loadStatusErrToast, err?.message || t.tryAgainSub, 'error');
      }
    } finally {
      setLoadingInitial(false);
    }
  }, [activeUid, applySyncedState, lmsFetch, showToast, t]);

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
          rememberCredentials,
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
      const activeSession = state?.sessionToken || statelessSessionRef.current;
      const syncBody = activeSession
        ? JSON.stringify({
            sessionToken: activeSession,
            completedAssignIds: (state?.assignments || [])
              .filter((a) => a.isCompleted)
              .map((a) => a.moodleAssignId),
            hiddenCourseIds: (state?.courses || [])
              .filter((c) => c.isHidden)
              .map((c) => c.moodleCourseId),
          })
        : undefined;
      const nextState = await lmsFetch<LmsState>('/api/lms/sync', {
        method: 'POST',
        ...(syncBody ? { body: syncBody } : {}),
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
      } else if (err?.expired && (state?.stateless || state?.sessionToken) && state.connection) {
        const expiredState: LmsState = {
          ...state,
          connection: { ...state.connection, status: 'expired' },
        };
        setState(expiredState);
        writeStatelessLmsState(activeUid, expiredState);
      }
      showToast(t.syncFailToast, err?.message || t.tryAgainSub, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await lmsFetch('/api/lms/disconnect', { method: 'POST' });
      statelessSessionRef.current = null;
      writeStatelessLmsState(activeUid, null);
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
      if (next.stateless && next.sessionToken) {
        writeStatelessLmsState(activeUid, next);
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
        if (reverted.stateless && reverted.sessionToken) {
          writeStatelessLmsState(activeUid, reverted);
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
    setPersonalAttendance(readPersonalAttendance(activeUid));
    setAutoPrefs(readAutoAttendPrefs(activeUid));
  }, [activeUid]);

  const recordSessionInPersonalLog = useCallback(
    (moodleCourseId: number, role: AutoAttendRole, sessionId?: number) => {
      const targetCourse = state?.courses.find((c) => c.moodleCourseId === moodleCourseId);
      if (!targetCourse) return;
      if (sessionId && autoPrefs.recordedSessionIds.includes(sessionId)) return;

      setPersonalAttendance((prev) => {
        const current = prev[targetCourse.id] || { present: 0, late: 0, excused: 0, absent: 0 };
        const updated: PersonalCourseAttendance = {
          ...current,
          [role]: current[role] + 1,
        };
        const next = { ...prev, [targetCourse.id]: updated };
        writePersonalAttendance(activeUid, next);
        return next;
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
    [activeUid, autoPrefs.recordedSessionIds, state?.courses]
  );

  const handleRunAutoAttendance = useCallback(
    async (options?: {
      overrideQr?: string;
      silentIfNoOpen?: boolean;
      scheduledOnly?: boolean;
    }) => {
      const silentIfNoOpen = Boolean(options?.silentIfNoOpen);
      const scheduledOnly = Boolean(options?.scheduledOnly);
      const now = new Date();

      const selectedCourseObj =
        selectedCourseFilter !== 'all'
          ? state?.courses.find((c) => c.id === selectedCourseFilter)
          : undefined;

      // Build per-course password map from rules
      const coursePasswordMap: Record<number, string> = {};
      const enabledRulesByCourse = new Map<number, AutoAttendScheduleRule[]>();
      for (const rule of autoPrefs.rules) {
        if (rule.password.trim()) {
          coursePasswordMap[rule.moodleCourseId] = rule.password.trim();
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

      setRunningAutoAttend(true);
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
            recordSessionInPersonalLog(item.courseId, autoPrefs.preferredRole, item.sessionId);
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
      autoPrefs.preferredRole,
      autoPrefs.rules,
      autoPrefs.selectedCourseIds,
      autoQrInput,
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
      }>('/api/lms/attendance');
      setAttendanceData(res);
    } catch (err: any) {
      setAttendanceError(err?.message || t.requestFailedError(400));
    } finally {
      setLoadingAttendance(false);
    }
  }, [lmsFetch, t]);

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
      autoPrefs.autoEnabled &&
      !autoRunOnTabRef.current
    ) {
      autoRunOnTabRef.current = true;
      lastAutoBgRunRef.current = Date.now();
      void handleRunAutoAttendance({ silentIfNoOpen: true, scheduledOnly: true });
    }
  }, [activeTab, state?.connected, autoPrefs.autoEnabled, handleRunAutoAttendance]);

  // Background 60s scheduler for time-windowed auto-attendance
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockTick(Date.now());
      if (!state?.connected || !autoPrefs.autoEnabled) return;
      const nowMs = Date.now();
      if (nowMs - lastAutoBgRunRef.current < 180_000) return;
      lastAutoBgRunRef.current = nowMs;
      void handleRunAutoAttendance({ silentIfNoOpen: true, scheduledOnly: true });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [state?.connected, autoPrefs.autoEnabled, handleRunAutoAttendance]);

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

  const handleOpenSubmissionModal = async (assign: SyncedAssignment) => {
    setSubmissionModalAssign(assign);
    setSubmissionInfo(null);
    setSubmissionText('');
    setSubmissionFile(null);
    setSubmissionError(null);
    setLoadingSubmission(true);
    try {
      const res = await lmsFetch<{ submission: AssignmentSubmissionInfo }>(
        `/api/lms/assignments/${assign.moodleAssignId}/submission`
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
        if (next.stateless && next.sessionToken) writeStatelessLmsState(activeUid, next);
        syncCalendarCache(next);
        return next;
      });
    } catch (err: any) {
      setSubmissionError(err?.message || t.submitFailToast);
    } finally {
      setLoadingSubmission(false);
    }
  };

  const handleSubmitAssignmentToMoodle = async (finalize: boolean) => {
    if (!submissionModalAssign) return;
    setSubmissionError(null);

    if (submissionFile && submissionFile.size > 8 * 1024 * 1024) {
      setSubmissionError(
        language === 'en'
          ? 'File exceeds 8 MB limit for direct submission. Please use Open in LMS for larger files.'
          : 'Ukuran file melebihi batas 8 MB untuk pengiriman langsung. Gunakan Buka di LMS untuk file lebih besar.'
      );
      return;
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
      }>(`/api/lms/assignments/${submissionModalAssign.moodleAssignId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          onlineText: submissionText,
          fileBase64,
          fileName: submissionFile?.name,
          fileMime: submissionFile?.type,
          finalize,
        }),
      });

      setSubmissionInfo(res.submission);
      setSubmissionFile(null);
      const nextSubStatus = String(res.submission?.status || (finalize ? 'submitted' : 'draft'));
      const nextGradStatus = String(res.submission?.gradingStatus || 'notgraded');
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
                  isCompleted: a.isCompleted || finalize || nextSubStatus === 'submitted',
                }
              : a
          ),
        };
        if (next.stateless && next.sessionToken) writeStatelessLmsState(activeUid, next);
        syncCalendarCache(next);
        return next;
      });
      showToast(t.submitSuccessToast, submissionModalAssign.title, 'sage');
    } catch (err: any) {
      setSubmissionError(err?.message || t.submitFailToast);
      showToast(t.submitFailToast, err?.message || t.openInLms, 'error');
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

  const handleSubmitMoodleAttendance = async (session: AttendanceSessionItem) => {
    const statusId = selectedSessionStatus[session.sessionId] || session.statuses[0]?.id;
    if (!statusId) return;
    setSubmittingSessionId(session.sessionId);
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
      setAttendanceData((prev) =>
        prev
          ? {
              ...prev,
              sessions: prev.sessions.map((s) =>
                s.sessionId === session.sessionId
                  ? {
                      ...s,
                      canTakeAttendance: false,
                      statusLabel: chosenStatus?.description || t.attendanceRecordedBadge,
                      statusAcronym: chosenStatus?.acronym || 'H',
                    }
                  : s
              ),
            }
          : prev
      );
      const acr = (chosenStatus?.acronym || '').toUpperCase();
      const role: AutoAttendRole =
        acr === 'T' || acr === 'L' ? 'late' : acr === 'I' || acr === 'E' ? 'excused' : 'present';
      recordSessionInPersonalLog(session.courseId, role, session.sessionId);
      showToast(t.attendanceSuccessToast, session.courseShortname, 'sage');
    } catch (err: any) {
      showToast(t.submitFailToast, err?.message || t.attendanceFallbackHint, 'error');
    } finally {
      setSubmittingSessionId(null);
    }
  };

  const handleAdjustPersonalAttendance = (
    courseKey: string,
    field: keyof PersonalCourseAttendance | 'reset',
    delta = 1
  ) => {
    setPersonalAttendance((prev) => {
      const current = prev[courseKey] || { present: 0, late: 0, excused: 0, absent: 0 };
      const updated: PersonalCourseAttendance =
        field === 'reset'
          ? { present: 0, late: 0, excused: 0, absent: 0 }
          : { ...current, [field]: Math.max(0, current[field] + delta) };
      const next = { ...prev, [courseKey]: updated };
      writePersonalAttendance(activeUid, next);
      return next;
    });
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
    const defaultCourseId =
      selectedCourseObj?.moodleCourseId ??
      visibleCourses[0]?.moodleCourseId ??
      state?.courses[0]?.moodleCourseId;
    if (!defaultCourseId) return;
    const newRule: AutoAttendScheduleRule = {
      id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      moodleCourseId: defaultCourseId,
      enabled: true,
      dayOfWeek: -1,
      startTime: '08:00',
      endTime: '10:00',
      useTimeWindow: true,
      password: '',
      role: autoPrefs.preferredRole,
    };
    setAutoPrefs((prev) => {
      const selectedCourseIds = prev.selectedCourseIds.includes(defaultCourseId)
        ? prev.selectedCourseIds
        : [...prev.selectedCourseIds, defaultCourseId];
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

  const handleManualQuickAttendanceLog = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = manualLogCourseId || visibleCourses[0]?.id || state?.courses[0]?.id;
    if (!targetId) return;
    handleAdjustPersonalAttendance(targetId, manualLogStatus, 1);
    const course = (state?.courses || []).find((c) => c.id === targetId);
    showToast(t.manualEntrySavedToast, course?.shortname || '', 'sage');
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
      const res = await fetch(proxyUrl);
      if (!res.ok) {
        throw new Error(t.requestFailedError(res.status));
      }
      const blob = await res.blob();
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
      if (next.stateless && next.sessionToken) writeStatelessLmsState(activeUid, next);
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
    return filtered;
  }, [state?.announcements, searchQuery, selectedCourseFilter, sortOrder]);

  const filteredCourses = useMemo(() => {
    const list = visibleCourses;
    const q = searchQuery.trim().toLowerCase();
    return list.filter((c) => {
      if (selectedCourseFilter !== 'all' && c.id !== selectedCourseFilter) return false;
      if (!q) return true;
      return c.shortname.toLowerCase().includes(q) || c.fullname.toLowerCase().includes(q);
    });
  }, [visibleCourses, searchQuery, selectedCourseFilter]);

  const filteredAttendanceSessions = useMemo(() => {
    const list = attendanceData?.sessions || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((s) => {
      if (selectedCourseObj && s.courseId !== selectedCourseObj.moodleCourseId) return false;
      if (!q) return true;
      return (
        s.courseShortname.toLowerCase().includes(q) ||
        s.courseFullname.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      );
    });
  }, [attendanceData?.sessions, selectedCourseObj, searchQuery]);

  const filteredAttendanceActivities = useMemo(() => {
    const list = attendanceData?.activities || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((a) => {
      if (selectedCourseObj && a.courseId !== selectedCourseObj.moodleCourseId) return false;
      if (!q) return true;
      return (
        a.courseShortname.toLowerCase().includes(q) ||
        a.courseFullname.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q)
      );
    });
  }, [attendanceData?.activities, selectedCourseObj, searchQuery]);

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

  const overallAttendanceStats = useMemo(() => {
    let attended = 0;
    let total = 0;
    for (const c of filteredCourses) {
      const log = personalAttendance[c.id];
      if (!log) continue;
      attended += log.present + log.late + log.excused;
      total += log.present + log.late + log.excused + log.absent;
    }
    return {
      total,
      rate: total > 0 ? Math.round((attended / total) * 100) : 100,
    };
  }, [filteredCourses, personalAttendance]);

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
      uid: activeUid,
    });
    const activeSession = state?.sessionToken || statelessSessionRef.current;
    if (activeSession) {
      params.set('session', activeSession);
    }
    if (download) params.set('download', '1');
    return `/api/lms/file?${params.toString()}`;
  };

  if (loadingInitial) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-[#4a6285] dark:text-[#a8b2d1]">
        <Loader2 className="w-8 h-8 animate-spin text-[#FF4081] dark:text-[#64ffda]" />
        <p className="text-sm font-medium">{t.loading}</p>
      </div>
    );
  }

  const showOnboardingWizard = !state?.connected || reconnectingMode;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Hero Banner */}
      {!embedded ? (
        <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[#0284c7]/12 dark:bg-[#64ffda]/15 border border-[#0284c7]/25 dark:border-[#64ffda]/30 flex items-center justify-center shrink-0">
                <GraduationCap className="w-6 h-6 text-[#0284c7] dark:text-[#64ffda]" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.title}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#0f766e]/12 dark:bg-[#64ffda]/14 text-[#0f766e] dark:text-[#64ffda]">
                    <Globe className="w-3 h-3" />
                    {t.badge}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-1 max-w-2xl">
                  {t.subtitle}
                </p>
              </div>
            </div>

            {reconnectingMode && state?.connected && (
              <button
                type="button"
                onClick={() => setReconnectingMode(false)}
                className="self-start sm:self-center min-h-[40px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] transition-colors cursor-pointer"
              >
                {t.backToDashboard}
              </button>
            )}
          </div>
        </section>
      ) : (
        reconnectingMode &&
        state?.connected && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setReconnectingMode(false)}
              className="min-h-[38px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] transition-colors cursor-pointer"
            >
              {t.backToDashboard}
            </button>
          </div>
        )
      )}

      {/* STATE 1: ONBOARDING / RECONNECT WIZARD */}
      {showOnboardingWizard ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Step 1 & Step 2 Wizard */}
          <div className="lg:col-span-8 rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6 space-y-6">
            {/* Step 1: Select University or Custom URL */}
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-[#FF4081] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.step1Title}
                  </h2>
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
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
                      className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer min-h-[68px] flex items-center justify-between gap-2 ${
                        active
                          ? 'border-[#FF4081] dark:border-[#64ffda] bg-[#FF4081]/6 dark:bg-[#64ffda]/10 shadow-xs'
                          : 'border-[#dbe7f7] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/60 hover:border-[#93b4dc] dark:hover:border-[#3b5984]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                          {getPresetName(preset)}
                        </p>
                        <p className="text-[11px] font-mono text-[#4a6285] dark:text-[#a8b2d1] truncate mt-0.5">
                          {preset.url || t.customDomainHint}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] text-[#324a6d] dark:text-[#a8b2d1] shrink-0">
                        {getPresetBadge(preset)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleDiscover} className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                      {t.urlLabel}
                    </label>
                    <div className="relative">
                      <Link2 className="w-4 h-4 text-[#4a6285] dark:text-[#a8b2d1] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={baseUrlInput}
                        onChange={(e) => {
                          setBaseUrlInput(e.target.value);
                          setDiscovery(null);
                        }}
                        placeholder="https://spectrum.um.edu.my"
                        className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] placeholder-[#7a92b5] focus:outline-none focus:border-[#64ffda]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                      {t.campusNameLabel}
                    </label>
                    <input
                      type="text"
                      value={universityNameInput}
                      onChange={(e) => setUniversityNameInput(e.target.value)}
                      placeholder={t.campusNamePlaceholder}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] placeholder-[#7a92b5] focus:outline-none focus:border-[#64ffda]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={discovering}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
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
              <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{wizardError}</span>
              </div>
            )}

            {/* Step 2: Dynamic Auth Form based on discovery */}
            {discovery && (
              <div className="pt-5 border-t border-[#dbe7f7] dark:border-[#233554] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div>
                      <h2 className="font-display text-base sm:text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                        {discovery.authType === 'standard'
                          ? t.step2StandardTitle
                          : t.step2SsoTitle}
                      </h2>
                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                        {t.detectedSite} <strong className="text-[#0a192f] dark:text-[#e6f1ff]">{discovery.sitename}</strong> ({discovery.baseUrl})
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#0284c7]/12 dark:bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8]">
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
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] hover:border-[#64ffda] cursor-pointer"
                        >
                          {t.backToSsoToken}
                        </button>
                      </div>
                    )}
                    <form onSubmit={handleConnectStandard} className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                            {t.usernameLabel}
                          </label>
                          <input
                            type="text"
                            required
                            value={usernameInput}
                            onChange={(e) => setUsernameInput(e.target.value)}
                            placeholder={t.usernamePlaceholder}
                            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                            {t.passwordLabel}
                          </label>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              value={passwordInput}
                              onChange={(e) => setPasswordInput(e.target.value)}
                              placeholder="••••••••"
                              className="w-full min-h-[44px] pl-3.5 pr-10 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((p) => !p)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#4a6285] dark:text-[#a8b2d1] cursor-pointer"
                              aria-label={t.togglePasswordAria}
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172a45] dark:text-[#ccd6f6] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rememberCredentials}
                          onChange={(e) => setRememberCredentials(e.target.checked)}
                          className="w-4 h-4 accent-[#0f766e] dark:accent-[#64ffda] rounded cursor-pointer"
                        />
                        <span>{t.keepSessionLabel}</span>
                      </label>

                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda] shrink-0" />
                        {t.passwordPrivacyNote}
                      </p>

                      <button
                        type="submit"
                        disabled={connecting}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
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
                    <div className="rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/75 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#0284c7] dark:text-[#38bdf8]">
                          {t.ssoGuideTitle(discovery.sitename)}
                        </p>
                        {discovery.showLoginForm && (
                          <button
                            type="button"
                            onClick={() => setSsoAltMode('standard')}
                            className="px-3 py-1 rounded-lg bg-[#FF4081]/12 text-xs font-semibold text-[#D81B60] dark:text-[#FF8AB3] hover:bg-[#FF4081]/20 cursor-pointer"
                          >
                            {t.usePasswordBtn}
                          </button>
                        )}
                      </div>

                      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                        <span>
                          <strong>{t.ssoWarningPrefix}</strong> {t.ssoWarningBody}
                        </span>
                      </div>

                      <ol className="space-y-3 text-xs sm:text-sm text-[#172a45] dark:text-[#ccd6f6]">
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[#0284c7]/15 dark:bg-[#38bdf8]/20 text-[#0284c7] dark:text-[#38bdf8] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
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
                                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs sm:text-sm font-semibold transition-colors"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                  <span>{t.ssoBtn1}</span>
                                </a>
                              )}
                              <a
                                href={discovery.manageTokenUrl || `${discovery.baseUrl}/user/managetoken.php`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-[#0284c7] text-[#0284c7] dark:text-[#38bdf8] hover:bg-[#0284c7]/10 text-xs sm:text-sm font-semibold transition-colors"
                              >
                                <KeyRound className="w-4 h-4" />
                                <span>{t.ssoBtn2}</span>
                              </a>
                            </div>
                          </div>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[#0284c7]/15 dark:bg-[#38bdf8]/20 text-[#0284c7] dark:text-[#38bdf8] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            2
                          </span>
                          <span>{t.ssoStep2Text}</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[#0284c7]/15 dark:bg-[#38bdf8]/20 text-[#0284c7] dark:text-[#38bdf8] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            3
                          </span>
                          <span>{t.ssoStep3Text}</span>
                        </li>
                      </ol>
                    </div>

                    <form onSubmit={handleConnectToken} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                          {t.tokenInputLabel}
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-[#4a6285] dark:text-[#a8b2d1] absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type={showSsoToken ? 'text' : 'password'}
                            required
                            value={ssoTokenInput}
                            onChange={(e) => setSsoTokenInput(e.target.value)}
                            placeholder={t.tokenInputPlaceholder}
                            className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] font-mono text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSsoToken((s) => !s)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#4a6285] dark:text-[#a8b2d1] cursor-pointer"
                            aria-label={t.toggleTokenAria}
                          >
                            {showSsoToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {ssoTokenInput.trim() && (
                          <p className="mt-1.5 text-[11px] text-[#4a6285] dark:text-[#a8b2d1]">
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
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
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
            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 space-y-3.5">
              <div className="flex items-center gap-2 text-[#0f766e] dark:text-[#64ffda]">
                <ShieldCheck className="w-5 h-5" />
                <h3 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.securityTitle}
                </h3>
              </div>
              <ul className="space-y-2.5 text-xs sm:text-sm text-[#4a6285] dark:text-[#a8b2d1]">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                  <span>{t.secBullet1}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                  <span>{t.secBullet2}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                  <span>{t.secBullet3}</span>
                </li>
              </ul>
            </div>

            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-[#FF4081]">
                <Sparkles className="w-4 h-4" />
                <h3 className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.compatTitle}
                </h3>
              </div>
              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] leading-relaxed">
                {t.compatBody}
              </p>
            </div>
          </aside>
        </section>
      ) : (
        /* STATE 2: CONNECTED UNIFIED LMS DASHBOARD */
        <div className="space-y-5">
          {/* Expired Token Banner */}
          {state.connection?.status === 'expired' && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.expiredBannerTitle}
                  </p>
                  <p className="text-xs text-[#4a6285] dark:text-[#ccd6f6] mt-0.5">
                    {t.expiredBannerSub}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStartReconnect}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold shrink-0 cursor-pointer"
              >
                {t.reconnectBtn}
              </button>
            </div>
          )}

          {/* Connection Header & KPI Overview */}
          <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      state.connection?.status === 'expired'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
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
                  <span className="text-[#8892b0]">·</span>
                  <span className="font-mono text-[#324a6d] dark:text-[#a8b2d1]">
                    {state.connection?.authType === 'sso' ? t.authSsoLabel : t.authStandardLabel}
                  </span>
                  <span className="text-[#8892b0]">·</span>
                  <span className="font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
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

                <h2 className="font-display text-lg sm:text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                  {state.connection?.universityName}
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda]" />
                    <strong className="text-[#0a192f] dark:text-[#e6f1ff]">
                      {state.connection?.moodleFullName}
                    </strong>
                  </span>
                  <span className="text-[#8892b0]">·</span>
                  <a
                    href={state.connection?.baseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline text-[#0284c7] dark:text-[#38bdf8] truncate max-w-[260px]"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{state.connection?.baseUrl}</span>
                  </a>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  to="/calendar"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs sm:text-sm font-semibold text-[#0a192f] dark:text-[#64ffda] hover:border-[#64ffda] transition-colors whitespace-nowrap shrink-0"
                >
                  <CalendarClock className="w-4 h-4" />
                  <span>{APP_COPY[language].nav.calendarFull}</span>
                </Link>

                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncing}
                  className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs sm:text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? t.syncingBtn : t.syncNowBtn}</span>
                </button>

                {!confirmDisconnect ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs sm:text-sm font-semibold text-[#324a6d] dark:text-[#a8b2d1] hover:border-rose-500/50 hover:text-rose-600 dark:hover:text-rose-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Unlink className="w-4 h-4" />
                    <span>{t.disconnectBtn}</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/35 rounded-xl p-1">
                    <button
                      type="button"
                      disabled={disconnecting}
                      onClick={handleDisconnect}
                      className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      {disconnecting ? t.disconnectingBtn : t.confirmDisconnectBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(false)}
                      className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-[#324a6d] dark:text-[#ccd6f6] hover:bg-white/60 dark:hover:bg-[#0a192f] whitespace-nowrap cursor-pointer"
                    >
                      {t.cancelBtn}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive 4-Metric KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3 border-t border-[#dbe7f7] dark:border-[#233554]">
              <button
                type="button"
                onClick={() => setActiveTab('deadlines')}
                className="text-left rounded-2xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/70 hover:border-[#FF4081]/50 p-3 transition-colors cursor-pointer"
              >
                <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                  {t.kpiPendingTasks}
                </p>
                <p className="font-mono text-lg sm:text-xl font-bold tabular-nums text-[#FF4081] mt-0.5">
                  {pendingAssignmentsCount}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className="text-left rounded-2xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/70 hover:border-[#7C5CBF]/50 p-3 transition-colors cursor-pointer"
              >
                <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                  {t.kpiAutoAttend}
                </p>
                <p
                  className={`font-mono text-sm sm:text-base font-bold tabular-nums mt-1 truncate ${
                    autoPrefs.autoEnabled
                      ? 'text-[#7C5CBF] dark:text-[#c4b5fd]'
                      : 'text-[#4a6285] dark:text-[#8892b0]'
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
                className="text-left rounded-2xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/70 hover:border-[#0f766e]/50 dark:hover:border-[#64ffda]/50 p-3 transition-colors cursor-pointer"
              >
                <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                  {t.kpiCourses}
                </p>
                <p className="font-mono text-lg sm:text-xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-0.5">
                  {state.courses.length}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('announcements')}
                className="text-left rounded-2xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/70 hover:border-[#0284c7]/50 p-3 transition-colors cursor-pointer"
              >
                <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                  {t.kpiAnnouncements}
                </p>
                <p className="font-mono text-lg sm:text-xl font-bold tabular-nums text-[#0284c7] dark:text-[#38bdf8] mt-0.5">
                  {state.announcements.length}
                </p>
              </button>
            </div>

            {/* Today at a Glance: Nearest Deadline & Scheduled Auto-Attendance */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/55 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FF4081] flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.glanceNextDeadlineTitle}</span>
                  </p>
                  {nextDeadlineTask ? (
                    <>
                      <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                        {nextDeadlineTask.title}
                      </p>
                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] font-mono truncate">
                        {nextDeadlineTask.courseShortname} · {formatDueDate(nextDeadlineTask.dueDate, t)}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs font-medium text-[#0f766e] dark:text-[#64ffda]">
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
                  className="px-3 py-1.5 rounded-xl bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3] text-xs font-bold hover:bg-[#FF4081]/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {nextDeadlineTask ? t.submitTaskBtn : t.tabDeadlines}
                </button>
              </div>

              <div className="rounded-2xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/55 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C5CBF] dark:text-[#c4b5fd] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.glanceAutoAttendTitle}</span>
                  </p>
                  {autoAttendGlance.totalRuleCount === 0 && autoAttendGlance.enabledCourseCount === 0 ? (
                    <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] truncate">
                      {t.glanceNoRules}
                    </p>
                  ) : (
                    <>
                      <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                        {autoPrefs.autoEnabled && autoAttendGlance.activeRuleCount > 0
                          ? `${t.glanceActiveNow} (${autoAttendGlance.activeRuleCount})`
                          : t.glanceScheduledCount(
                              autoAttendGlance.totalRuleCount || autoAttendGlance.enabledCourseCount
                            )}
                      </p>
                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] truncate">
                        {t.backgroundSchedulerHint}
                      </p>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('attendance')}
                  className="px-3 py-1.5 rounded-xl bg-[#7C5CBF]/15 text-[#5F419B] dark:text-[#ddd6fe] text-xs font-bold hover:bg-[#7C5CBF]/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.tabAttendance}
                </button>
              </div>
            </div>
          </section>

          {/* Navigation Tabs & Search Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              <button
                type="button"
                onClick={() => setActiveTab('deadlines')}
                className={`inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === 'deadlines'
                    ? 'bg-[#FF4081] text-white shadow-xs'
                    : 'bg-white dark:bg-[#172a45] text-[#324a6d] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#FF4081]/50'
                }`}
              >
                <CalendarClock className="w-4 h-4" />
                <span>{t.tabDeadlines}</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-black/15">
                  {pendingAssignmentsCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className={`inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === 'attendance'
                    ? 'bg-[#7C5CBF] text-white shadow-xs'
                    : 'bg-white dark:bg-[#172a45] text-[#324a6d] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#7C5CBF]/50'
                }`}
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>{t.tabAttendance}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('grades')}
                className={`inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === 'grades'
                    ? 'bg-[#d97706] text-white shadow-xs'
                    : 'bg-white dark:bg-[#172a45] text-[#324a6d] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#d97706]/50'
                }`}
              >
                <Award className="w-4 h-4" />
                <span>{t.tabGrades}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('announcements')}
                className={`inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === 'announcements'
                    ? 'bg-[#0284c7] text-white shadow-xs'
                    : 'bg-white dark:bg-[#172a45] text-[#324a6d] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#38bdf8]/50'
                }`}
              >
                <Megaphone className="w-4 h-4" />
                <span>{t.tabAnnouncements}</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-black/15">
                  {state.announcements.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('courses')}
                className={`inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === 'courses'
                    ? 'bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] shadow-xs'
                    : 'bg-white dark:bg-[#172a45] text-[#324a6d] dark:text-[#a8b2d1] border border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda]/50'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>{t.tabCourses}</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-black/15">
                  {state.courses.length}
                </span>
              </button>
            </div>

            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-4 h-4 text-[#4a6285] dark:text-[#a8b2d1] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff] placeholder-[#7a92b5] focus:outline-none focus:border-[#64ffda]"
              />
            </div>
          </div>

          {/* Unified Course Filter, Sort & Quick Actions Toolbar */}
          <div className="rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-white/90 dark:bg-[#172a45]/90 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] px-2.5 min-h-[38px] max-w-full">
                <BookOpen className="w-3.5 h-3.5 text-[#0284c7] dark:text-[#38bdf8] shrink-0" />
                <select
                  aria-label={t.allCoursesFilter}
                  value={selectedCourseFilter}
                  onChange={(e) => setSelectedCourseFilter(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none max-w-[220px] sm:max-w-[260px] truncate py-1 cursor-pointer"
                >
                  <option value="all" className="bg-white dark:bg-[#0a192f]">
                    {t.allCoursesFilter} ({visibleCourses.length})
                  </option>
                  {visibleCourses.map((c) => (
                    <option key={c.id} value={c.id} className="bg-white dark:bg-[#0a192f]">
                      {c.shortname} — {c.fullname}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] px-2.5 min-h-[38px]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#7C5CBF] dark:text-[#c4b5fd] shrink-0" />
                <span className="text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1] hidden sm:inline">
                  {t.sortLabel}
                </span>
                <select
                  aria-label={t.sortLabel}
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(e.target.value as 'due_asc' | 'course_asc' | 'status_urgent')
                  }
                  className="bg-transparent text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none py-1 cursor-pointer"
                >
                  <option value="due_asc" className="bg-white dark:bg-[#0a192f]">
                    {t.sortByDue}
                  </option>
                  <option value="course_asc" className="bg-white dark:bg-[#0a192f]">
                    {t.sortByCourse}
                  </option>
                  <option value="status_urgent" className="bg-white dark:bg-[#0a192f]">
                    {t.sortByStatus}
                  </option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportIcsCalendar}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#38bdf8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5 text-[#0284c7] dark:text-[#38bdf8]" />
                <span>{t.exportIcsBtn}</span>
              </button>

              <button
                type="button"
                disabled={syncingReminders}
                onClick={handleSyncDeadlinesToReminders}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0f766e]/12 dark:bg-[#64ffda]/14 border border-[#0f766e]/25 dark:border-[#64ffda]/30 text-xs font-semibold text-[#0f766e] dark:text-[#64ffda] hover:opacity-90 disabled:opacity-60 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                {syncingReminders ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BellRing className="w-3.5 h-3.5" />
                )}
                <span>{t.syncRemindersBtn}</span>
              </button>
            </div>
          </div>

          {/* TAB 1: UPCOMING DEADLINES & SUBMISSION */}
          {activeTab === 'deadlines' && (
            <section className="space-y-3">
              {urgentDeadlinesCount > 0 && (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                        {t.urgentBannerTitle}
                      </p>
                      <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
                        {t.urgentBannerSub(urgentDeadlinesCount)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  {t.deadlinesSortHint}
                </p>
                <div className="inline-flex rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAssignmentFilter('pending')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      assignmentFilter === 'pending'
                        ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda]'
                        : 'text-[#4a6285] dark:text-[#a8b2d1]'
                    }`}
                  >
                    {t.filterPending}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignmentFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      assignmentFilter === 'all'
                        ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda]'
                        : 'text-[#4a6285] dark:text-[#a8b2d1]'
                    }`}
                  >
                    {t.filterAll}
                  </button>
                </div>
              </div>

              {filteredAssignments.length === 0 ? (
                <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[#0f766e] dark:text-[#64ffda] mx-auto" />
                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {assignmentFilter === 'pending' ? t.emptyPending : t.emptyAllTasks}
                  </p>
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                    {t.emptyTasksHint}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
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
                    return (
                      <article
                        key={assign.id}
                        className={`rounded-2xl border p-4 transition-colors ${
                          assign.isCompleted
                            ? 'border-[#dbe7f7] dark:border-[#233554]/70 bg-white/70 dark:bg-[#172a45]/60 opacity-85'
                            : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45]'
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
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
                              className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                assign.isCompleted
                                  ? 'bg-[#0f766e] dark:bg-[#64ffda] border-[#0f766e] dark:border-[#64ffda] text-white dark:text-[#0a192f]'
                                  : 'border-[#93b4dc] dark:border-[#3b5984] hover:border-[#64ffda]'
                              }`}
                            >
                              {assign.isCompleted && <Check className="w-4 h-4 stroke-[2.5]" />}
                            </button>

                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0284c7] dark:text-[#38bdf8]">
                                  {assign.courseShortname}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                {isDraft && (
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold border border-[#38bdf8]/40 bg-[#38bdf8]/12 text-[#0284c7] dark:text-[#38bdf8]">
                                    {t.dueBadges.draft}
                                  </span>
                                )}
                              </div>

                              <h3
                                className={`text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] ${
                                  assign.isCompleted ? 'line-through opacity-70' : ''
                                }`}
                              >
                                {assign.title}
                              </h3>

                              <p className="text-xs font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                                {t.dueLabel} {formatDueDate(assign.dueDate, t)}
                              </p>

                              {assign.description && (
                                <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] line-clamp-2 leading-relaxed">
                                  {assign.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenSubmissionModal(assign)}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <UploadCloud className="w-3.5 h-3.5" />
                              <span>{t.submitTaskBtn}</span>
                            </button>

                            <button
                              type="button"
                              disabled={creatingNoteAssignId === assign.id}
                              onClick={() => handleCreateStudyNoteFromTask(assign)}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0f766e]/12 dark:bg-[#64ffda]/14 text-[#0f766e] dark:text-[#64ffda] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <NotebookPen className="w-3.5 h-3.5" />
                              <span>{t.studyTaskBtn}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/arena?topic=${encodeURIComponent(`${assign.courseShortname}: ${assign.title}`)}`
                                )
                              }
                              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#7C5CBF]/12 dark:bg-[#7C5CBF]/25 text-[#5F419B] dark:text-[#ddd6fe] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>{t.practiceQuizBtn}</span>
                            </button>

                            <a
                              href={assign.courseUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors whitespace-nowrap shrink-0"
                            >
                              <span>{t.openInLms}</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: ATTENDANCE (MOODLE CHECK-IN + SMART AUTO-INPUT + PERSONAL LOG) */}
          {activeTab === 'attendance' && (
            <section className="space-y-5">
              <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.attendanceTitle}
                  </h3>
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                    {t.attendanceSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchAttendance}
                  disabled={loadingAttendance}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-[#7C5CBF] hover:opacity-95 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAttendance ? 'animate-spin' : ''}`} />
                  <span>{t.attendanceLoadBtn}</span>
                </button>
              </div>

              {/* Scheduled Smart Auto-Input Attendance Panel */}
              <div className="rounded-2xl border border-[#7C5CBF]/35 bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#7C5CBF]/15 dark:bg-[#7C5CBF]/30 flex items-center justify-center shrink-0">
                      <Zap className="w-4 h-4 text-[#5F419B] dark:text-[#ddd6fe]" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-display text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                        {t.autoAttendTitle}
                      </h4>
                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                        {t.autoAttendDesc}
                      </p>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={autoPrefs.autoEnabled}
                      onChange={(e) => {
                        const next = { ...autoPrefs, autoEnabled: e.target.checked };
                        setAutoPrefs(next);
                        writeAutoAttendPrefs(activeUid, next);
                      }}
                      className="w-4 h-4 accent-[#7C5CBF] rounded cursor-pointer"
                    />
                    <span>{t.autoAttendToggle}</span>
                  </label>
                </div>

                {/* Course Picker for Auto Check-In */}
                {visibleCourses.length > 0 && (
                  <div className="rounded-xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/60 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                        {t.autoAttendCoursesTitle}
                      </p>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleSelectAllAutoCourses(true)}
                          className="font-semibold text-[#0f766e] dark:text-[#64ffda] hover:underline cursor-pointer"
                        >
                          {t.selectAllCourses}
                        </button>
                        <span className="text-[#8892b0]">·</span>
                        <button
                          type="button"
                          onClick={() => handleSelectAllAutoCourses(false)}
                          className="font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:underline cursor-pointer"
                        >
                          {t.deselectAllCourses}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {visibleCourses.map((course) => {
                        const checked = autoPrefs.selectedCourseIds.includes(course.moodleCourseId);
                        return (
                          <button
                            key={course.id}
                            type="button"
                            onClick={() => handleToggleAutoCourse(course.moodleCourseId)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              checked
                                ? 'border-[#7C5CBF] bg-[#7C5CBF]/14 text-[#5F419B] dark:text-[#ddd6fe]'
                                : 'border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] text-[#4a6285] dark:text-[#a8b2d1] hover:border-[#7C5CBF]/40'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 shrink-0" />}
                            <span className="font-mono">{course.shortname}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Scheduled Time Windows & Per-Course Passwords */}
                <div className="rounded-xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/60 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-[#7C5CBF] dark:text-[#c4b5fd]" />
                      <p className="text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                        {t.autoAttendScheduleTitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddAutoRule}
                      disabled={visibleCourses.length === 0}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C5CBF] hover:opacity-95 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addRuleBtn.replace(/^\+\s*/, '')}</span>
                    </button>
                  </div>

                  {autoPrefs.rules.length > 0 && (
                    <div className="space-y-2">
                      {autoPrefs.rules.map((rule) => {
                        const isActiveNow = isRuleActiveAt(rule, new Date(clockTick));
                        return (
                          <div
                            key={rule.id}
                            className="rounded-xl border border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] p-3 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="checkbox"
                                checked={rule.enabled}
                                onChange={(e) =>
                                  handleUpdateAutoRule(rule.id, { enabled: e.target.checked })
                                }
                                className="w-4 h-4 accent-[#7C5CBF] rounded cursor-pointer shrink-0"
                              />

                              <select
                                value={rule.moodleCourseId}
                                onChange={(e) =>
                                  handleUpdateAutoRule(rule.id, {
                                    moodleCourseId: Number(e.target.value),
                                  })
                                }
                                className="flex-1 min-w-[160px] min-h-[36px] px-2.5 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]"
                              >
                                {visibleCourses.map((c) => (
                                  <option key={c.id} value={c.moodleCourseId}>
                                    {c.shortname} — {c.fullname}
                                  </option>
                                ))}
                              </select>

                              <select
                                value={rule.dayOfWeek}
                                onChange={(e) =>
                                  handleUpdateAutoRule(rule.id, {
                                    dayOfWeek: Number(e.target.value),
                                  })
                                }
                                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]"
                              >
                                <option value={-1}>{t.everyDayLabel}</option>
                                {t.dayNames.map((dayLabel, idx) => (
                                  <option key={dayLabel} value={idx}>
                                    {dayLabel}
                                  </option>
                                ))}
                              </select>

                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                                  isActiveNow
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#4a6285] dark:text-[#a8b2d1]'
                                }`}
                              >
                                {isActiveNow ? t.autoAttendActiveNow : t.autoAttendWaitingSchedule}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleDeleteAutoRule(rule.id)}
                                aria-label="Delete rule"
                                className="p-1.5 rounded-lg text-[#4a6285] hover:text-rose-600 dark:text-[#a8b2d1] dark:hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex flex-col md:flex-row md:items-center gap-2">
                              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4a6285] dark:text-[#a8b2d1] whitespace-nowrap cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={rule.useTimeWindow}
                                  onChange={(e) =>
                                    handleUpdateAutoRule(rule.id, {
                                      useTimeWindow: e.target.checked,
                                    })
                                  }
                                  className="w-3.5 h-3.5 accent-[#7C5CBF] rounded cursor-pointer"
                                />
                                <span>{t.useTimeWindowLabel}</span>
                              </label>

                              {rule.useTimeWindow && (
                                <div className="flex items-center gap-1.5 text-xs">
                                  <span className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1]">
                                    {t.startTimeLabel}
                                  </span>
                                  <input
                                    type="time"
                                    value={rule.startTime}
                                    onChange={(e) =>
                                      handleUpdateAutoRule(rule.id, { startTime: e.target.value })
                                    }
                                    className="min-h-[34px] px-2 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] font-mono text-xs text-[#0a192f] dark:text-[#e6f1ff]"
                                  />
                                  <span className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1]">
                                    {t.endTimeLabel}
                                  </span>
                                  <input
                                    type="time"
                                    value={rule.endTime}
                                    onChange={(e) =>
                                      handleUpdateAutoRule(rule.id, { endTime: e.target.value })
                                    }
                                    className="min-h-[34px] px-2 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] font-mono text-xs text-[#0a192f] dark:text-[#e6f1ff]"
                                  />
                                </div>
                              )}

                              <div className="relative flex-1 min-w-[180px]">
                                <KeyRound className="w-3.5 h-3.5 text-[#7C5CBF] dark:text-[#c4b5fd] absolute left-2.5 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={rule.password}
                                  onChange={(e) =>
                                    handleUpdateAutoRule(rule.id, { password: e.target.value })
                                  }
                                  placeholder={t.coursePasswordPlaceholder}
                                  className="w-full min-h-[34px] pl-8 pr-2.5 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] placeholder-[#7a92b5] focus:outline-none focus:border-[#7C5CBF]"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Preset Status, Global Fallback Password/QR, Run Now */}
                <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] px-3 min-h-[40px] shrink-0">
                    <span className="text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] whitespace-nowrap">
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
                      className="bg-transparent text-xs font-bold text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none cursor-pointer"
                    >
                      <option value="present" className="bg-white dark:bg-[#0a192f]">
                        {t.autoAttendRolePresent}
                      </option>
                      <option value="late" className="bg-white dark:bg-[#0a192f]">
                        {t.autoAttendRoleLate}
                      </option>
                      <option value="excused" className="bg-white dark:bg-[#0a192f]">
                        {t.autoAttendRoleExcused}
                      </option>
                    </select>
                  </div>

                  <div className="relative flex-1 min-w-0">
                    <QrCode className="w-4 h-4 text-[#7C5CBF] dark:text-[#c4b5fd] absolute left-3 top-1/2 -translate-y-1/2" />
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
                      className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff] placeholder-[#7a92b5] focus:outline-none focus:border-[#7C5CBF]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={runningAutoAttend}
                    onClick={() => handleRunAutoAttendance()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {runningAutoAttend ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{t.autoAttendRunning}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>{t.autoAttendRunBtn}</span>
                      </>
                    )}
                  </button>
                </div>

                {autoAttendResults.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#dbe7f7] dark:border-[#233554]">
                    {autoAttendResults.map((r) => (
                      <div
                        key={r.sessionId}
                        className="rounded-xl border border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#0a192f]/80 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#7C5CBF] dark:text-[#c4b5fd]">
                              {r.courseShortname}
                            </span>
                            {r.outcome === 'submitted' ? (
                              <span className="px-2 py-0.5 rounded-md font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                {t.attendanceRecordedBadge}
                                {r.statusLabel ? `: ${r.statusLabel}` : ''}
                              </span>
                            ) : r.outcome === 'needs_password' ? (
                              <span className="px-2 py-0.5 rounded-md font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                {t.autoAttendNeedsPassPrefix} {r.message}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300">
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
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#c5d6ec] dark:border-[#2e4a72] font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] whitespace-nowrap"
                            >
                              <span>{t.openAttendancePage}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                recordSessionInPersonalLog(
                                  r.courseId,
                                  autoPrefs.preferredRole,
                                  r.sessionId
                                );
                                showToast(
                                  t.markViaPortalAndLog,
                                  r.courseShortname,
                                  'sage'
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda] font-semibold whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>{t.markViaPortalAndLog}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {loadingAttendance && !attendanceData ? (
                <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 flex items-center justify-center gap-2 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.loadingAttendance}</span>
                </div>
              ) : attendanceError ? (
                <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
                  {attendanceError}
                </div>
              ) : (
                <>
                  {/* Moodle Attendance Sessions & Discovered Attendance Links */}
                  {attendanceData &&
                  (filteredAttendanceSessions.length > 0 ||
                    filteredAttendanceActivities.length > 0) ? (
                    <div className="space-y-3">
                      {!attendanceData.wsSupported && (
                        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                          {t.attendanceFallbackHint}
                        </div>
                      )}

                      {filteredAttendanceSessions.map((session) => {
                        const selectedId =
                          selectedSessionStatus[session.sessionId] ?? session.statuses[0]?.id ?? 0;
                        return (
                          <article
                            key={session.sessionId}
                            className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#7C5CBF]/15 text-[#5F419B] dark:text-[#ddd6fe]">
                                    {session.courseShortname}
                                  </span>
                                  {session.statusLabel ? (
                                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                      {t.attendanceRecordedBadge}: {session.statusLabel}
                                    </span>
                                  ) : session.canTakeAttendance ? (
                                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#FF4081]/15 text-[#D81B60] dark:text-[#FF8AB3]">
                                      {t.attendanceOpenBadge}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                                  {session.description || session.courseFullname}
                                </p>
                                <p className="text-xs font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                                  {formatDueDate(session.sessionDate, t)} · {session.durationMinutes}m
                                </p>
                              </div>

                              <a
                                href={session.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] whitespace-nowrap shrink-0 self-start"
                              >
                                <span>{t.openAttendancePage}</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>

                            {session.canTakeAttendance && session.statuses.length > 0 && (
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-[#e2ecfa] dark:border-[#233554]">
                                <select
                                  value={selectedId}
                                  onChange={(e) =>
                                    setSelectedSessionStatus((prev) => ({
                                      ...prev,
                                      [session.sessionId]: Number(e.target.value),
                                    }))
                                  }
                                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]"
                                >
                                  {session.statuses.map((st) => (
                                    <option key={st.id} value={st.id}>
                                      {st.description} ({st.acronym})
                                    </option>
                                  ))}
                                </select>

                                <div className="relative flex-1 min-w-0">
                                  <KeyRound className="w-3.5 h-3.5 text-[#4a6285] dark:text-[#a8b2d1] absolute left-3 top-1/2 -translate-y-1/2" />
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
                                    className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff]"
                                  />
                                </div>

                                <button
                                  type="button"
                                  disabled={submittingSessionId === session.sessionId}
                                  onClick={() => handleSubmitMoodleAttendance(session)}
                                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {submittingSessionId === session.sessionId ? (
                                    <span>{t.markingAttendanceBtn}</span>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>{t.markAttendanceBtn}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </article>
                        );
                      })}

                      {filteredAttendanceActivities.length > 0 &&
                        filteredAttendanceSessions.length === 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {filteredAttendanceActivities.map((act) => (
                              <div
                                key={`${act.courseId}-${act.instanceId}`}
                                className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <span className="text-[11px] font-mono font-semibold text-[#7C5CBF] dark:text-[#c4b5fd]">
                                    {act.courseShortname}
                                  </span>
                                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                                    {act.name}
                                  </p>
                                </div>
                                <a
                                  href={act.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#7C5CBF] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                  <span>{t.openAttendancePage}</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            ))}
                          </div>
                        )}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                      {t.noAttendanceFound}
                    </div>
                  )}
                </>
              )}

              {/* Always-available Personal Attendance Tracker + Quick Manual Input */}
              <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.personalAttendanceTitle}
                  </h4>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#0f766e]/12 dark:bg-[#64ffda]/14 text-xs font-bold font-mono tabular-nums text-[#0f766e] dark:text-[#64ffda]">
                    <span>{t.overallAttendanceRate}:</span>
                    <span>{overallAttendanceStats.rate}%</span>
                  </span>
                </div>

                {/* Quick Manual Attendance Entry Form */}
                {visibleCourses.length > 0 && (
                  <form
                    onSubmit={handleManualQuickAttendanceLog}
                    className="rounded-xl border border-[#e2ecfa] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/60 p-3 flex flex-col sm:flex-row sm:items-end gap-2.5"
                  >
                    <div className="flex-1 min-w-0">
                      <label className="block text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1">
                        {t.manualEntryTitle} · {t.manualEntryCourseLabel}
                      </label>
                      <select
                        value={manualLogCourseId || visibleCourses[0]?.id || ''}
                        onChange={(e) => setManualLogCourseId(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]"
                      >
                        {visibleCourses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.shortname} — {c.fullname}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:w-44 shrink-0">
                      <label className="block text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] mb-1">
                        {t.manualEntryStatusLabel}
                      </label>
                      <select
                        value={manualLogStatus}
                        onChange={(e) =>
                          setManualLogStatus(e.target.value as keyof PersonalCourseAttendance)
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]"
                      >
                        <option value="present">{t.presentShort}</option>
                        <option value="late">{t.lateShort}</option>
                        <option value="excused">{t.excusedShort}</option>
                        <option value="absent">{t.absentShort}</option>
                      </select>
                    </div>

                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold hover:opacity-95 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.manualEntrySaveBtn}</span>
                    </button>
                  </form>
                )}

                <div className="divide-y divide-[#e2ecfa] dark:divide-[#233554]">
                  {filteredCourses.map((course) => {
                    const log = personalAttendance[course.id] || {
                      present: 0,
                      late: 0,
                      excused: 0,
                      absent: 0,
                    };
                    const totalSessions = log.present + log.late + log.excused + log.absent;
                    const attendPct =
                      totalSessions > 0
                        ? Math.round(((log.present + log.late + log.excused) / totalSessions) * 100)
                        : 100;

                    return (
                      <div
                        key={course.id}
                        className="py-3 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-semibold text-[#0284c7] dark:text-[#38bdf8]">
                              {course.shortname}
                            </span>
                            <span className="font-mono text-xs font-bold tabular-nums text-[#0f766e] dark:text-[#64ffda]">
                              {attendPct}%
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                            {course.fullname}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAdjustPersonalAttendance(course.id, 'present', 1)}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#0f766e]/12 dark:bg-[#64ffda]/15 border border-[#0f766e]/25 dark:border-[#64ffda]/30 px-2.5 py-1 text-xs font-bold text-[#0f766e] dark:text-[#64ffda] hover:opacity-90 whitespace-nowrap cursor-pointer"
                          >
                            {t.quickLogPresentBtn}
                          </button>
                          {(
                            [
                              ['present', t.presentShort, 'text-[#0f766e] dark:text-[#64ffda]'],
                              ['late', t.lateShort, 'text-amber-600 dark:text-amber-300'],
                              ['excused', t.excusedShort, 'text-[#0284c7] dark:text-[#38bdf8]'],
                              ['absent', t.absentShort, 'text-rose-600 dark:text-rose-300'],
                            ] as const
                          ).map(([field, label, colorCls]) => (
                            <div
                              key={field}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dbe7f7] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] px-2.5 py-1 text-xs"
                            >
                              <span className={`font-semibold ${colorCls}`}>{label}</span>
                              <button
                                type="button"
                                onClick={() => handleAdjustPersonalAttendance(course.id, field, -1)}
                                className="w-5 h-5 rounded-md hover:bg-black/10 dark:hover:bg-white/10 font-mono font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <span className="font-mono font-bold tabular-nums min-w-[16px] text-center text-[#0a192f] dark:text-[#e6f1ff]">
                                {log[field]}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAdjustPersonalAttendance(course.id, field, 1)}
                                className="w-5 h-5 rounded-md hover:bg-black/10 dark:hover:bg-white/10 font-mono font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleAdjustPersonalAttendance(course.id, 'reset')}
                            className="text-[11px] font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:underline px-1.5 cursor-pointer"
                          >
                            {t.resetCounter}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: GRADES & QUIZZES */}
          {activeTab === 'grades' && (
            <section className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base sm:text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.gradesTitle} & {t.quizzesTitle}
                </h3>
                <button
                  type="button"
                  onClick={fetchAcademicOverview}
                  disabled={loadingAcademic}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAcademic ? 'animate-spin' : ''}`} />
                  <span>{t.loadAcademicBtn}</span>
                </button>
              </div>

              {loadingAcademic && !academicOverview ? (
                <div className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 flex items-center justify-center gap-2 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.loadingAcademic}</span>
                </div>
              ) : academicError ? (
                <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
                  {academicError}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Grades Table */}
                  <div className="lg:col-span-7 rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
                        <Award className="w-4 h-4 text-[#d97706] dark:text-[#fbbf24]" />
                        <span>{t.gradesTitle}</span>
                      </h4>
                      {gradeStats.count > 0 && gradeStats.avg !== null && (
                        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[#d97706]/12 dark:bg-[#fbbf24]/15 text-[11px] font-mono tabular-nums font-bold text-[#b45309] dark:text-[#fbbf24]">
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
                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] py-4">
                        {t.emptyGrades}
                      </p>
                    ) : (
                      <div className="divide-y divide-[#e2ecfa] dark:divide-[#233554]">
                        {filteredGrades.slice(0, 35).map((g, idx) => (
                          <div
                            key={`${g.courseId}-${g.id}-${idx}`}
                            className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <span className="text-[11px] font-mono font-semibold text-[#0284c7] dark:text-[#38bdf8]">
                                {g.courseShortname}
                              </span>
                              <p className="text-xs sm:text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                                {g.itemName}
                              </p>
                              {g.feedback && (
                                <p className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1] truncate">
                                  {g.feedback}
                                </p>
                              )}
                            </div>
                            <div className="text-right shrink-0 font-mono tabular-nums">
                              <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                                {g.gradeFormatted}
                              </p>
                              {g.percentageFormatted !== '-' && (
                                <p className="text-[11px] text-[#0f766e] dark:text-[#64ffda]">
                                  {g.percentageFormatted}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quizzes List */}
                  <div className="lg:col-span-5 rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-3">
                    <h4 className="font-display text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda]" />
                      <span>{t.quizzesTitle}</span>
                    </h4>

                    {!academicOverview || filteredQuizzes.length === 0 ? (
                      <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] py-4">
                        {t.emptyQuizzes}
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredQuizzes.map((q) => (
                          <div
                            key={q.id}
                            className="rounded-xl border border-[#dbe7f7] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f]/60 p-3.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-mono font-semibold text-[#0284c7] dark:text-[#38bdf8]">
                                {q.courseShortname}
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                                {q.timeLimitMinutes > 0
                                  ? t.quizTimeLimit(q.timeLimitMinutes)
                                  : t.quizNoLimit}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                              {q.name}
                            </p>
                            {q.timeClose && (
                              <p className="text-[11px] font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                                {t.dueLabel} {formatDueDate(q.timeClose, t)}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-3 pt-0.5">
                              <a
                                href={q.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF4081] hover:underline whitespace-nowrap"
                              >
                                <span>{t.openQuizBtn}</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/arena?topic=${encodeURIComponent(`${q.courseShortname}: ${q.name}`)}`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C5CBF] dark:text-[#c4b5fd] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>{t.practiceQuizBtn}</span>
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
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  {t.kpiAnnouncements}: {filteredAnnouncements.length}
                </span>
                <button
                  type="button"
                  onClick={() => setNewTopicOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{t.newDiscussionBtn}</span>
                </button>
              </div>

              {newTopicOpen && (
                <form
                  onSubmit={handleCreateForumTopic}
                  className="rounded-2xl border border-[#0284c7]/40 bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                      {t.newDiscussionTitle}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setNewTopicOpen(false)}
                      className="p-1 text-[#4a6285] dark:text-[#a8b2d1] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1">
                      {t.selectForumLabel}
                    </label>
                    <select
                      value={newTopicForumId}
                      onChange={(e) => setNewTopicForumId(Number(e.target.value))}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff]"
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
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff]"
                  />

                  <textarea
                    rows={3}
                    required
                    value={newTopicMessage}
                    onChange={(e) => setNewTopicMessage(e.target.value)}
                    placeholder={t.discussionMessageLabel}
                    className="w-full p-3 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff]"
                  />

                  <button
                    type="submit"
                    disabled={creatingTopic || !newTopicForumId}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{creatingTopic ? t.markingAttendanceBtn : t.postDiscussionBtn}</span>
                  </button>
                </form>
              )}

              {filteredAnnouncements.length === 0 ? (
                <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 text-center space-y-2">
                  <Megaphone className="w-8 h-8 text-[#0284c7] dark:text-[#38bdf8] mx-auto" />
                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.emptyAnnouncements}
                  </p>
                  <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                    {t.emptyAnnouncementsSub}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAnnouncements.map((item) => {
                    const cleanHtml = DOMPurify.sanitize(item.message || '', {
                      USE_PROFILES: { html: true },
                    });
                    const isThreadOpen = expandedDiscussionId === item.moodleDiscussionId;
                    const posts = forumPostsByDiscussion[item.moodleDiscussionId] || [];
                    const rootPostId = posts[0]?.id || 0;
                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#0284c7]/12 dark:bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8]">
                              {item.courseShortname}
                            </span>
                            <span className="text-xs font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                              {t.byAuthor}{' '}
                              <strong className="text-[#0a192f] dark:text-[#e6f1ff]">
                                {item.author}
                              </strong>
                            </span>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1]">
                            {new Date(item.postedAt).toLocaleString(t.locale, {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <h3 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                          {item.title}
                        </h3>

                        {cleanHtml && (
                          <div
                            className="text-xs sm:text-sm text-[#324a6d] dark:text-[#ccd6f6] leading-relaxed space-y-2 [&_a]:text-[#0284c7] dark:[&_a]:text-[#64ffda] [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-1.5"
                            dangerouslySetInnerHTML={{ __html: cleanHtml }}
                          />
                        )}

                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => handleToggleDiscussionPosts(item.moodleDiscussionId)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8] hover:underline cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>{isThreadOpen ? t.hideRepliesBtn : t.viewRepliesBtn}</span>
                          </button>
                        </div>

                        {isThreadOpen && (
                          <div className="mt-2 pt-3 border-t border-[#e2ecfa] dark:border-[#233554] space-y-3">
                            {loadingDiscussionId === item.moodleDiscussionId ? (
                              <div className="flex items-center gap-2 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>{t.loading}</span>
                              </div>
                            ) : (
                              <>
                                {posts.slice(1).map((post) => {
                                  const postHtml = DOMPurify.sanitize(post.message || '', {
                                    USE_PROFILES: { html: true },
                                  });
                                  return (
                                    <div
                                      key={post.id}
                                      className="rounded-xl bg-[#f4f8ff] dark:bg-[#0a192f] p-3 space-y-1"
                                    >
                                      <div className="flex items-center justify-between text-[11px] text-[#4a6285] dark:text-[#a8b2d1]">
                                        <strong className="text-[#0a192f] dark:text-[#e6f1ff]">
                                          {post.author}
                                        </strong>
                                        <span className="font-mono tabular-nums">
                                          {formatDueDate(post.createdAt, t)}
                                        </span>
                                      </div>
                                      <div
                                        className="text-xs text-[#324a6d] dark:text-[#ccd6f6]"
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
                                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs text-[#0a192f] dark:text-[#e6f1ff]"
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
                                      className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0284c7] text-white text-xs font-semibold cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:border-[#64ffda] whitespace-nowrap cursor-pointer"
                  >
                    {showHiddenCourses ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>{t.showHiddenCourses(hiddenCoursesCount)}</span>
                  </button>
                </div>
              )}

              {filteredCourses.length === 0 ? (
                <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 text-center space-y-2">
                  <FolderOpen className="w-8 h-8 text-[#0f766e] dark:text-[#64ffda] mx-auto" />
                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {t.emptyCourses}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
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
                        className={`rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-hidden ${
                          course.isHidden ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#0f766e]/12 dark:bg-[#64ffda]/14 text-[#0f766e] dark:text-[#64ffda]">
                                  {course.shortname}
                                </span>
                                {courseAssignCount > 0 && (
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3]">
                                    {t.activeTasksPill(courseAssignCount)}
                                  </span>
                                )}
                              </div>
                              <h3 className="font-display text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                                {course.fullname}
                              </h3>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 text-[#4a6285] dark:text-[#a8b2d1]">
                              <span className="hidden md:inline text-xs font-medium whitespace-nowrap">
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
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/arena?topic=${encodeURIComponent(`${course.shortname} - ${course.fullname}`)}`
                                )
                              }
                              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-xl bg-[#7C5CBF]/12 dark:bg-[#7C5CBF]/25 text-[#5F419B] dark:text-[#ddd6fe] text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>{t.practiceQuizBtn}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleCourseVisibility(course)}
                              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-xl border border-[#dbe7f7] dark:border-[#2e4a72] text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1] hover:border-[#64ffda] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {course.isHidden ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{t.unhideCourseBtn}</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>{t.hideCourseBtn}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-[#dbe7f7] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/55 p-4 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#4a6285] dark:text-[#a8b2d1]">
                                {t.courseModulesLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => fetchCourseMaterials(course.id, true)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#64ffda] hover:underline cursor-pointer"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                                <span>{t.reloadBtn}</span>
                              </button>
                            </div>

                            {isLoading && !sections ? (
                              <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>{t.loadingModules}</span>
                              </div>
                            ) : loadErr ? (
                              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                                {loadErr}
                              </div>
                            ) : !sections || sections.length === 0 ? (
                              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] py-3">
                                {t.noModules}
                              </p>
                            ) : (
                              <div className="space-y-3">
                                {sections.map((section) => (
                                  <div
                                    key={section.id}
                                    className="rounded-xl border border-[#dbe7f7] dark:border-[#233554] bg-white dark:bg-[#172a45] p-3.5 space-y-2.5"
                                  >
                                    <h4 className="text-xs sm:text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                                      {section.name}
                                    </h4>

                                    <div className="space-y-2">
                                      {section.modules.map((mod) => (
                                        <div
                                          key={mod.id}
                                          className="rounded-xl border border-[#e6eefb] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/60 p-3 space-y-2"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                              <FileText className="w-4 h-4 text-[#0284c7] dark:text-[#38bdf8] shrink-0" />
                                              <span className="text-xs sm:text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                                                {mod.name}
                                              </span>
                                            </div>
                                            {mod.url && (
                                              <a
                                                href={mod.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284c7] dark:text-[#38bdf8] hover:underline shrink-0"
                                              >
                                                <span>{t.openModule}</span>
                                                <ExternalLink className="w-3 h-3" />
                                              </a>
                                            )}
                                          </div>

                                          {mod.files.length > 0 && (
                                            <div className="space-y-1.5 pt-1">
                                              {mod.files.map((file, idx) => (
                                                <div
                                                  key={`${mod.id}-${idx}`}
                                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#172a45] border border-[#dbe7f7] dark:border-[#233554] px-3 py-2"
                                                >
                                                  <div className="min-w-0">
                                                    <p className="text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] truncate">
                                                      {file.filename}
                                                    </p>
                                                    <p className="text-[10px] font-mono text-[#4a6285] dark:text-[#a8b2d1]">
                                                      {formatBytes(file.filesize)} · {file.mimetype}
                                                    </p>
                                                  </div>

                                                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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
                                                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0284c7]/12 dark:bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8] text-[11px] font-semibold hover:opacity-85 disabled:opacity-60 cursor-pointer"
                                                    >
                                                      {savingFileKey === `${mod.id}-${idx}` ? (
                                                        <>
                                                          <Loader2 className="w-3 h-3 animate-spin" />
                                                          <span>{t.savingToDriveBtn}</span>
                                                        </>
                                                      ) : (
                                                        <>
                                                          <FolderPlus className="w-3 h-3" />
                                                          <span>{t.saveToDriveBtn}</span>
                                                        </>
                                                      )}
                                                    </button>
                                                    <a
                                                      href={buildSecureProxyUrl(file.fileurl, false)}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda] text-[11px] font-semibold hover:opacity-85"
                                                    >
                                                      <ExternalLink className="w-3 h-3" />
                                                      <span>{t.openFile}</span>
                                                    </a>
                                                    <a
                                                      href={buildSecureProxyUrl(file.fileurl, true)}
                                                      download={file.filename}
                                                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3] text-[11px] font-semibold hover:opacity-85"
                                                    >
                                                      <Download className="w-3 h-3" />
                                                      <span>{t.downloadFile}</span>
                                                    </a>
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
        </div>
      )}

      {/* ASSIGNMENT SUBMISSION MODAL */}
      {submissionModalAssign && (
        <div className="fixed inset-0 z-50 bg-[#0a192f]/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 sm:p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-mono font-semibold text-[#FF4081]">
                  {submissionModalAssign.courseShortname} · {t.submitModalTitle}
                </p>
                <h3 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-0.5">
                  {submissionModalAssign.title}
                </h3>
                <p className="text-xs font-mono tabular-nums text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                  {t.dueLabel} {formatDueDate(submissionModalAssign.dueDate, t)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmissionModalAssign(null)}
                className="p-2 rounded-xl text-[#4a6285] dark:text-[#a8b2d1] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingSubmission ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                <Loader2 className="w-4 h-4 animate-spin text-[#FF4081]" />
                <span>{t.loadingSubmission}</span>
              </div>
            ) : (
              <>
                {submissionInfo && (
                  <div className="rounded-2xl border border-[#dbe7f7] dark:border-[#233554] bg-[#f4f8ff] dark:bg-[#0a192f] p-3.5 space-y-2 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <p className="text-[#4a6285] dark:text-[#a8b2d1]">{t.submissionStatusLabel}</p>
                        <p className="font-mono font-bold text-[#0a192f] dark:text-[#e6f1ff] capitalize">
                          {submissionInfo.status}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#4a6285] dark:text-[#a8b2d1]">{t.gradingStatusLabel}</p>
                        <p className="font-mono font-bold text-[#0a192f] dark:text-[#e6f1ff] capitalize">
                          {submissionInfo.gradingStatus}
                        </p>
                      </div>
                      {submissionInfo.grade && (
                        <div>
                          <p className="text-[#4a6285] dark:text-[#a8b2d1]">{t.gradeLabel}</p>
                          <p className="font-mono font-bold text-[#0f766e] dark:text-[#64ffda]">
                            {submissionInfo.grade}
                          </p>
                        </div>
                      )}
                    </div>

                    {submissionInfo.submittedFiles.length > 0 && (
                      <div className="pt-2 border-t border-[#dbe7f7] dark:border-[#233554] space-y-1">
                        <p className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                          {t.submittedFilesLabel}:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {submissionInfo.submittedFiles.map((sf, i) => (
                            <a
                              key={i}
                              href={buildSecureProxyUrl(sf.fileurl, true)}
                              download={sf.filename}
                              className="inline-flex items-center gap-1 text-[#0284c7] dark:text-[#38bdf8] hover:underline font-medium"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{sf.filename}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {submissionInfo.feedbackHtml && (
                      <div className="pt-2 border-t border-[#dbe7f7] dark:border-[#233554]">
                        <p className="font-semibold text-[#0a192f] dark:text-[#e6f1ff] mb-1">
                          {t.lecturerFeedbackLabel}:
                        </p>
                        <div
                          className="text-xs text-[#324a6d] dark:text-[#ccd6f6]"
                          dangerouslySetInnerHTML={{
                            __html: DOMPurify.sanitize(submissionInfo.feedbackHtml, {
                              USE_PROFILES: { html: true },
                            }),
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {submissionError && (
                  <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-1.5">
                    <p>{submissionError}</p>
                    <a
                      href={submissionModalAssign.courseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      <span>{t.openInLms}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                      {t.onlineTextLabel}
                    </label>
                    <textarea
                      rows={4}
                      value={submissionText}
                      onChange={(e) => setSubmissionText(e.target.value)}
                      placeholder={t.onlineTextPlaceholder}
                      className="w-full p-3 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                      {t.attachFileLabel}
                    </label>
                    <label className="flex items-center justify-between gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border border-dashed border-[#93b4dc] dark:border-[#3b5984] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs cursor-pointer hover:border-[#64ffda]">
                      <span className="truncate text-[#0a192f] dark:text-[#e6f1ff] font-medium">
                        {submissionFile
                          ? `${submissionFile.name} (${formatBytes(submissionFile.size)})`
                          : t.chooseUploadFile}
                      </span>
                      <UploadCloud className="w-4 h-4 text-[#FF4081] shrink-0" />
                      <input
                        type="file"
                        className="sr-only"
                        onChange={(e) => setSubmissionFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e2ecfa] dark:border-[#233554]">
                  <a
                    href={submissionModalAssign.courseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284c7] dark:text-[#38bdf8] hover:underline"
                  >
                    <span>{t.openInLms}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submittingAssign}
                      onClick={() => handleSubmitAssignmentToMoodle(false)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] disabled:opacity-60 cursor-pointer"
                    >
                      {t.saveDraftBtn}
                    </button>

                    <button
                      type="button"
                      disabled={submittingAssign}
                      onClick={() => handleSubmitAssignmentToMoodle(true)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {submittingAssign ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{t.submittingBtn}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>{t.submitFinalBtn}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

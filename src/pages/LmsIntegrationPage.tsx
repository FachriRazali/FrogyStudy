import React, { useCallback, useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  GraduationCap,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Unlink,
  UserCheck,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getStoredToken } from '../lib/api';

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

function readStatelessLmsState(uid: string): LmsState | null {
  try {
    const raw = localStorage.getItem(`${STATELESS_STORAGE_PREFIX}${uid}`);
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
      return;
    }
    localStorage.setItem(key, JSON.stringify(nextState));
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

const UNIVERSITY_PRESETS = [
  {
    id: 'um-spectrum',
    name: 'Universiti Malaya — SPeCTRUM',
    short: 'UM SPeCTRUM',
    url: 'https://spectrum.um.edu.my',
    badge: 'SSO Kampus',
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
    name: 'Kampus Moodle Lainnya',
    short: 'URL Kustom',
    url: '',
    badge: 'Universal',
  },
];

type ActiveTab = 'deadlines' | 'announcements' | 'courses';

function getDueBadge(dueDate: string | null, isCompleted: boolean) {
  if (isCompleted) {
    return {
      label: 'Selesai',
      className:
        'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (!dueDate) {
    return {
      label: 'Tanpa Tenggat',
      className: 'bg-slate-500/12 text-[#4a6285] dark:text-[#8892b0] border-slate-500/25',
    };
  }
  const dueMs = new Date(dueDate).getTime();
  const nowMs = Date.now();
  const diffHours = (dueMs - nowMs) / (1000 * 60 * 60);
  const diffDays = Math.ceil((dueMs - nowMs) / (1000 * 60 * 60 * 24));

  if (diffHours < 0) {
    return {
      label: 'Terlambat',
      className: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
    };
  }
  if (diffHours <= 24) {
    return {
      label: diffHours <= 6 ? 'Segera (<6 jam)' : 'Hari Ini',
      className: 'bg-[#FF4081]/15 text-[#D81B60] dark:text-[#FF8AB3] border-[#FF4081]/30',
    };
  }
  if (diffDays <= 2) {
    return {
      label: 'Besok',
      className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    };
  }
  return {
    label: `${diffDays} hari lagi`,
    className:
      'bg-[#0f766e]/12 dark:bg-[#64ffda]/12 text-[#0f766e] dark:text-[#64ffda] border-[#0f766e]/25 dark:border-[#64ffda]/25',
  };
}

function formatDueDate(iso: string | null): string {
  if (!iso) return 'Tidak ada tenggat waktu';
  return new Date(iso).toLocaleString('id-ID', {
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

export function LmsIntegrationPage() {
  const { user, firebaseUser, showToast } = useApp();
  const activeUid = firebaseUser?.uid || user?.id || 'user_nadia_01';
  const statelessSessionRef = React.useRef<string | null>(null);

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
      if (statelessSessionRef.current && !headers.has('X-Lms-Session')) {
        headers.set('X-Lms-Session', statelessSessionRef.current);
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
            ? `Server LMS sedang mengalami gangguan (${res.status}). Coba beberapa saat lagi.`
            : `Server LMS belum merespons JSON yang valid (HTTP ${res.status}, ${contentType.split(';')[0]}).`
        );
      }

      if (!res.ok) {
        const err = new Error(data?.error || `Permintaan LMS gagal (${res.status})`) as Error & {
          expired?: boolean;
          state?: LmsState;
        };
        err.expired = Boolean(data?.expired);
        err.state = data?.state;
        throw err;
      }
      return data as T;
    },
    [activeUid]
  );

  const [state, setState] = useState<LmsState | null>(null);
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
  const [searchQuery, setSearchQuery] = useState('');

  // Course materials states
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [courseSections, setCourseSections] = useState<Record<string, CourseSection[]>>({});
  const [loadingCourseId, setLoadingCourseId] = useState<string | null>(null);
  const [courseLoadError, setCourseLoadError] = useState<Record<string, string>>({});

  const applySyncedState = useCallback(
    (nextState: LmsState) => {
      if (nextState.stateless && nextState.sessionToken) {
        statelessSessionRef.current = nextState.sessionToken;
        writeStatelessLmsState(activeUid, nextState);
      } else if (!nextState.stateless && nextState.connected) {
        statelessSessionRef.current = null;
      }
      setState(nextState);
      if (nextState.connected && nextState.courses.length > 0) {
        setExpandedCourseId((prev) => prev || nextState.courses[0].id);
      }
    },
    [activeUid]
  );

  const loadStatus = useCallback(async () => {
    setLoadingInitial(true);
    try {
      const data = await lmsFetch<LmsState>('/api/lms/status');
      if (!data.connected && data.stateless) {
        const saved = readStatelessLmsState(activeUid);
        if (saved) {
          statelessSessionRef.current = saved.sessionToken || null;
          setState(saved);
          if (saved.courses.length > 0) {
            setExpandedCourseId((prev) => prev || saved.courses[0].id);
          }
          return;
        }
      }
      applySyncedState(data);
    } catch (err: any) {
      const saved = readStatelessLmsState(activeUid);
      if (saved) {
        statelessSessionRef.current = saved.sessionToken || null;
        setState(saved);
      } else {
        showToast('Gagal memuat status LMS', err?.message || 'Coba muat ulang halaman.', 'error');
      }
    } finally {
      setLoadingInitial(false);
    }
  }, [activeUid, applySyncedState, lmsFetch, showToast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSelectPreset = (preset: (typeof UNIVERSITY_PRESETS)[number]) => {
    setSelectedPreset(preset.id);
    setDiscovery(null);
    setWizardError(null);
    if (preset.url) {
      setBaseUrlInput(preset.url);
      setUniversityNameInput(preset.name);
    } else {
      setBaseUrlInput('');
      setUniversityNameInput('');
    }
  };

  const handleDiscover = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setWizardError(null);
    if (!baseUrlInput.trim()) {
      setWizardError('Masukkan URL e-Learning / Moodle kampus terlebih dahulu.');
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
        'Situs Moodle terdeteksi!',
        `${res.sitename} (${res.authType === 'sso' ? 'SSO Kampus' : 'Login Standar'})`,
        'sage'
      );
    } catch (err: any) {
      setDiscovery(null);
      setWizardError(err?.message || 'Gagal menghubungi situs LMS kampus.');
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
        'LMS Kampus Terhubung!',
        `${nextState.courses.length} mata kuliah & ${nextState.assignments.length} tugas tersinkron.`,
        'pink'
      );
    } catch (err: any) {
      setWizardError(err?.message || 'Username atau kata sandi LMS tidak cocok.');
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
      setWizardError(
        'Kamu baru menempelkan awalan "https://token=" tanpa kode token di belakangnya. Salin seluruh URL lengkap dari address bar (misal: https://token=nmrinzq4...) atau tempel token 32 karakter dari Security Keys.'
      );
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
        'LMS Kampus Terhubung!',
        `${nextState.courses.length} mata kuliah & ${nextState.assignments.length} tugas tersinkron.`,
        'pink'
      );
    } catch (err: any) {
      setWizardError(err?.message || 'Token Web Service LMS tidak valid.');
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
        'Sinkronisasi Selesai',
        `${nextState.courses.length} mata kuliah · ${nextState.assignments.length} tugas · ${nextState.announcements.length} pengumuman`,
        'sage'
      );
    } catch (err: any) {
      if (err?.expired && err?.state) {
        setState(err.state);
      } else if (err?.expired && state?.stateless && state.connection) {
        const expiredState: LmsState = {
          ...state,
          connection: { ...state.connection, status: 'expired' },
        };
        setState(expiredState);
        writeStatelessLmsState(activeUid, expiredState);
      }
      showToast('Sinkronisasi Gagal', err?.message || 'Silakan coba lagi.', 'error');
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
      showToast('Koneksi LMS diputus', 'Data sinkronisasi lokal telah dibersihkan.', 'sage');
    } catch (err: any) {
      showToast('Gagal memutus koneksi', err?.message || 'Coba ulangi.', 'error');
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
        return reverted;
      });
      showToast('Gagal menyimpan status tugas', err?.message, 'error');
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
          [courseId]: err?.message || 'Gagal memuat materi dari LMS.',
        }));
      } finally {
        setLoadingCourseId((curr) => (curr === courseId ? null : curr));
      }
    },
    [courseSections, lmsFetch]
  );

  useEffect(() => {
    if (activeTab === 'courses' && expandedCourseId && state?.connected) {
      fetchCourseMaterials(expandedCourseId);
    }
  }, [activeTab, expandedCourseId, state?.connected, fetchCourseMaterials]);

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

  const filteredAssignments = useMemo(() => {
    const list = state?.assignments || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((a) => {
      if (assignmentFilter === 'pending' && a.isCompleted) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.courseShortname.toLowerCase().includes(q) ||
        a.courseFullname.toLowerCase().includes(q)
      );
    });
  }, [state?.assignments, assignmentFilter, searchQuery]);

  const filteredAnnouncements = useMemo(() => {
    const list = state?.announcements || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.courseShortname.toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q)
    );
  }, [state?.announcements, searchQuery]);

  const filteredCourses = useMemo(() => {
    const list = (state?.courses || []).filter((c) => !c.isHidden);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) => c.shortname.toLowerCase().includes(q) || c.fullname.toLowerCase().includes(q)
    );
  }, [state?.courses, searchQuery]);

  const pendingAssignmentsCount = useMemo(
    () => (state?.assignments || []).filter((a) => !a.isCompleted).length,
    [state?.assignments]
  );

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
        <p className="text-sm font-medium">Memuat status koneksi LMS kampus...</p>
      </div>
    );
  }

  const showOnboardingWizard = !state?.connected || reconnectingMode;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Hero Banner */}
      <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#0284c7]/12 dark:bg-[#64ffda]/15 border border-[#0284c7]/25 dark:border-[#64ffda]/30 flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6 text-[#0284c7] dark:text-[#64ffda]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  Integrasi LMS Kampus
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#0f766e]/12 dark:bg-[#64ffda]/14 text-[#0f766e] dark:text-[#64ffda]">
                  <Globe className="w-3 h-3" />
                  Moodle Universal
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#4a6285] dark:text-[#a8b2d1] mt-1 max-w-2xl">
                Sinkronkan mata kuliah, tenggat tugas, pengumuman dosen, dan materi PDF dari SPeCTRUM UM atau LMS Moodle kampus mana pun langsung ke tema FrogyStudy.
              </p>
            </div>
          </div>

          {reconnectingMode && state?.connected && (
            <button
              type="button"
              onClick={() => setReconnectingMode(false)}
              className="self-start sm:self-center min-h-[40px] px-4 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs font-semibold text-[#172a45] dark:text-[#e6f1ff] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] transition-colors cursor-pointer"
            >
              Kembali ke Dashboard LMS
            </button>
          )}
        </div>
      </section>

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
                    Pilih Kampus atau Masukkan URL Moodle
                  </h2>
                  <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">
                    Sistem akan mendeteksi otomatis apakah kampus memakai Login Biasa atau SSO.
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
                          {preset.name}
                        </p>
                        <p className="text-[11px] font-mono text-[#4a6285] dark:text-[#8892b0] truncate mt-0.5">
                          {preset.url || 'Masukkan domain e-learning sendiri'}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-white dark:bg-[#172a45] border border-[#c5d6ec] dark:border-[#233554] text-[#324a6d] dark:text-[#a8b2d1] shrink-0">
                        {preset.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleDiscover} className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                      URL LMS Kampus
                    </label>
                    <div className="relative">
                      <Link2 className="w-4 h-4 text-[#4a6285] dark:text-[#8892b0] absolute left-3.5 top-1/2 -translate-y-1/2" />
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
                      Nama Kampus (Opsional)
                    </label>
                    <input
                      type="text"
                      value={universityNameInput}
                      onChange={(e) => setUniversityNameInput(e.target.value)}
                      placeholder="Contoh: Universiti Malaya"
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
                        <span>Mendeteksi Moodle...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>Deteksi Metode Login LMS</span>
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
                          ? 'Masuk dengan Akun LMS Kampus'
                          : 'Hubungkan via SSO & Token Kampus'}
                      </h2>
                      <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">
                        Terdeteksi: <strong className="text-[#0a192f] dark:text-[#e6f1ff]">{discovery.sitename}</strong> ({discovery.baseUrl})
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#0284c7]/12 dark:bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8]">
                    {discovery.authType === 'standard'
                      ? 'Login Standar'
                      : `SSO Kampus (Tipe ${discovery.typeoflogin})`}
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
                          ← Kembali ke Metode Token SSO
                        </button>
                      </div>
                    )}
                    <form onSubmit={handleConnectStandard} className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                            Username / NIM
                          </label>
                          <input
                            type="text"
                            required
                            value={usernameInput}
                            onChange={(e) => setUsernameInput(e.target.value)}
                            placeholder="Username LMS kampus"
                            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                            Kata Sandi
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
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#4a6285] dark:text-[#8892b0] cursor-pointer"
                              aria-label="Tampilkan atau sembunyikan kata sandi"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-[#4a6285] dark:text-[#8892b0] flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda] shrink-0" />
                        Kata sandi hanya dipakai satu kali untuk menukar token resmi Moodle dan langsung dibuang dari memori.
                      </p>

                      <button
                        type="submit"
                        disabled={connecting}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
                      >
                        {connecting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Menghubungkan & Sinkronisasi...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Hubungkan & Sinkronkan LMS</span>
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
                          Panduan Token SSO ({discovery.sitename})
                        </p>
                        {discovery.showLoginForm && (
                          <button
                            type="button"
                            onClick={() => setSsoAltMode('standard')}
                            className="px-3 py-1 rounded-lg bg-[#FF4081]/12 text-xs font-semibold text-[#D81B60] dark:text-[#FF8AB3] hover:bg-[#FF4081]/20 cursor-pointer"
                          >
                            Pakai Username & Password →
                          </button>
                        )}
                      </div>

                      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                        <span>
                          <strong>Penting:</strong> Pada halaman <em>Security Keys</em> Moodle terdapat kunci <strong>RSS</strong> atau <strong>Calendar</strong> — kunci tersebut <u>tidak bisa</u> dipakai. Gunakan token <strong>Moodle mobile web service</strong> (jika kedaluwarsa, klik <em>Reset</em> di halaman Security Keys) atau salin URL <code>https://token=...</code>.
                        </span>
                      </div>

                      <ol className="space-y-3 text-xs sm:text-sm text-[#172a45] dark:text-[#ccd6f6]">
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[#0284c7]/15 dark:bg-[#38bdf8]/20 text-[#0284c7] dark:text-[#38bdf8] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            1
                          </span>
                          <div className="space-y-2 flex-1">
                            <span>
                              Klik tombol <strong>1. Ambil Token Mobile (SSO)</strong> dan login dengan SSO kampus{discovery.identityProviderName ? ` (${discovery.identityProviderName})` : ''}. Jika tab berakhir di halaman error bertuliskan alamat <code>https://token=...</code> di address bar, <strong>itu normal</strong> — artinya token berhasil dibuat!
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {discovery.launchUrl && (
                                <a
                                  href={discovery.launchUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs sm:text-sm font-semibold transition-colors"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                  <span>1. Ambil Token Mobile (SSO)</span>
                                </a>
                              )}
                              <a
                                href={discovery.manageTokenUrl || `${discovery.baseUrl}/user/managetoken.php`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-[#0284c7] text-[#0284c7] dark:text-[#38bdf8] hover:bg-[#0284c7]/10 text-xs sm:text-sm font-semibold transition-colors"
                              >
                                <KeyRound className="w-4 h-4" />
                                <span>2. Buka Halaman Security Keys</span>
                              </a>
                            </div>
                          </div>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[#0284c7]/15 dark:bg-[#38bdf8]/20 text-[#0284c7] dark:text-[#38bdf8] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            2
                          </span>
                          <span>
                            <strong>Salin dari Address Bar</strong> URL yang berawalan <code>https://token=...</code> dari Langkah 1, <strong>atau</strong> buka Langkah 2 (Security Keys) lalu salin Key pada baris <strong>Moodle mobile web service</strong>.
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[#0284c7]/15 dark:bg-[#38bdf8]/20 text-[#0284c7] dark:text-[#38bdf8] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            3
                          </span>
                          <span>
                            Tempel token atau URL <code>https://token=...</code> ke kolom di bawah ini lalu tekan <strong>Verifikasi & Hubungkan LMS</strong>.
                          </span>
                        </li>
                      </ol>
                    </div>

                    <form onSubmit={handleConnectToken} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                          Token <code>Moodle mobile web service</code> atau URL <code>https://token=...</code>
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-[#4a6285] dark:text-[#8892b0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type={showSsoToken ? 'text' : 'password'}
                            required
                            value={ssoTokenInput}
                            onChange={(e) => setSsoTokenInput(e.target.value)}
                            placeholder="Tempel token 32 karakter atau https://token=..."
                            className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] font-mono text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSsoToken((s) => !s)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#4a6285] dark:text-[#8892b0] cursor-pointer"
                            aria-label="Tampilkan atau sembunyikan token"
                          >
                            {showSsoToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {ssoTokenInput.trim() && (
                          <p className="mt-1.5 text-[11px] text-[#4a6285] dark:text-[#8892b0]">
                            {/^(https?:\/\/|moodlemobile:\/\/)?(ws)?token=\/?$/i.test(
                              ssoTokenInput.replace(/\s+/g, '')
                            )
                              ? '⚠ Baru terdeteksi awalan "https://token=" saja — pastikan kode token setelah "=" ikut tertempel.'
                              : /token=|^[A-Za-z0-9+/=_-]{48,}$/i.test(
                                    ssoTokenInput.replace(/\s+/g, '')
                                  )
                                ? '✓ Format URL / payload token SSO Moodle terdeteksi — siap diverifikasi.'
                                : /^[a-f0-9]{32}$/i.test(ssoTokenInput.replace(/\s+/g, ''))
                                  ? '✓ Format Security Key 32 karakter terdeteksi — siap diverifikasi.'
                                  : 'Pastikan token merupakan 32 karakter Moodle mobile web service atau URL https://token=...'}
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
                            <span>Memverifikasi Token & Sinkronisasi...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Verifikasi & Hubungkan LMS</span>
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
                  Keamanan & Privasi Token
                </h3>
              </div>
              <ul className="space-y-2.5 text-xs sm:text-sm text-[#4a6285] dark:text-[#a8b2d1]">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                  <span>Token dienkripsi dengan standar AES-256-GCM sebelum disimpan di database.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                  <span>Seluruh panggilan Moodle REST API & unduhan berkas diproksikan lewat backend agar bebas CORS dan token tidak bocor ke browser.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0f766e] dark:text-[#64ffda] shrink-0 mt-0.5" />
                  <span>Tampilan native FrogyStudy tanpa iframe Moodle yang berat di layar HP.</span>
                </li>
              </ul>
            </div>

            <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-[#FF4081]">
                <Sparkles className="w-4 h-4" />
                <h3 className="font-display text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  Kompatibel dengan Semua Moodle
                </h3>
              </div>
              <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] leading-relaxed">
                Mendukung SPeCTRUM (UM), UKMFolio, EMAS2 (UI), maupun ribuan LMS universitas lain yang mengaktifkan Moodle Mobile Web Services.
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
                    Sesi LMS kedaluwarsa, silakan hubungkan ulang.
                  </p>
                  <p className="text-xs text-[#4a6285] dark:text-[#ccd6f6] mt-0.5">
                    Token Moodle tidak lagi aktif. Data sinkronisasi terakhirmu tetap aman ditampilkan sampai kamu memperbarui koneksi.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStartReconnect}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold shrink-0 cursor-pointer"
              >
                Hubungkan Ulang
              </button>
            </div>
          )}

          {/* Connection Status Card */}
          <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      state.connection?.status === 'expired'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        state.connection?.status === 'expired' ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                    />
                    {state.connection?.status === 'expired' ? 'Sesi Kedaluwarsa' : 'Terhubung'}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[#e6f1ff] dark:bg-[#0a192f] text-[#324a6d] dark:text-[#a8b2d1] font-mono">
                    {state.connection?.authType === 'sso' ? 'SSO Token' : 'Standard Login'}
                  </span>
                </div>

                <h2 className="font-display text-lg sm:text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                  {state.connection?.universityName}
                </h2>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda]" />
                    <strong>{state.connection?.moodleFullName}</strong>
                  </span>
                  <a
                    href={state.connection?.baseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:underline text-[#0284c7] dark:text-[#38bdf8] truncate max-w-[260px]"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{state.connection?.baseUrl}</span>
                  </a>
                  <span className="font-mono tabular-nums">
                    Sync terakhir:{' '}
                    {state.connection?.lastSyncedAt
                      ? new Date(state.connection.lastSyncedAt).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '-'}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncing}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs sm:text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Menyinkronkan...' : 'Sync Sekarang'}</span>
                </button>

                {!confirmDisconnect ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] text-xs sm:text-sm font-semibold text-[#324a6d] dark:text-[#a8b2d1] hover:border-rose-500/50 hover:text-rose-600 dark:hover:text-rose-300 transition-colors cursor-pointer"
                  >
                    <Unlink className="w-4 h-4" />
                    <span>Putuskan Koneksi</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/35 rounded-xl p-1">
                    <button
                      type="button"
                      disabled={disconnecting}
                      onClick={handleDisconnect}
                      className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                    >
                      {disconnecting ? 'Memutus...' : 'Ya, Putuskan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(false)}
                      className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-[#324a6d] dark:text-[#ccd6f6] hover:bg-white/60 dark:hover:bg-[#0a192f] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Quick Summary KPI Row */}
            <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-[#dbe7f7] dark:border-[#233554]">
              <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f]/70 p-3">
                <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#8892b0]">
                  Mata Kuliah
                </p>
                <p className="font-mono text-lg sm:text-xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
                  {state.courses.length}
                </p>
              </div>
              <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f]/70 p-3">
                <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#8892b0]">
                  Tugas Aktif
                </p>
                <p className="font-mono text-lg sm:text-xl font-bold tabular-nums text-[#FF4081]">
                  {pendingAssignmentsCount}
                </p>
              </div>
              <div className="rounded-2xl bg-[#f4f8ff] dark:bg-[#0a192f]/70 p-3">
                <p className="text-[11px] font-medium text-[#4a6285] dark:text-[#8892b0]">
                  Pengumuman
                </p>
                <p className="font-mono text-lg sm:text-xl font-bold tabular-nums text-[#0284c7] dark:text-[#38bdf8]">
                  {state.announcements.length}
                </p>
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
                <span>Tenggat Tugas</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-black/15">
                  {pendingAssignmentsCount}
                </span>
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
                <span>Pengumuman</span>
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
                <span>Mata Kuliah & Materi</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-black/15">
                  {state.courses.length}
                </span>
              </button>
            </div>

            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-4 h-4 text-[#4a6285] dark:text-[#8892b0] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari mata kuliah / tugas..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] text-xs sm:text-sm text-[#0a192f] dark:text-[#e6f1ff] placeholder-[#7a92b5] focus:outline-none focus:border-[#64ffda]"
              />
            </div>
          </div>

          {/* TAB 1: UPCOMING DEADLINES */}
          {activeTab === 'deadlines' && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">
                  Diurutkan berdasarkan tenggat waktu terdekat. Centang tugas untuk melacak progres lokalmu.
                </p>
                <div className="inline-flex rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAssignmentFilter('pending')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      assignmentFilter === 'pending'
                        ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda]'
                        : 'text-[#4a6285] dark:text-[#8892b0]'
                    }`}
                  >
                    Belum Selesai
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignmentFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      assignmentFilter === 'all'
                        ? 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda]'
                        : 'text-[#4a6285] dark:text-[#8892b0]'
                    }`}
                  >
                    Semua
                  </button>
                </div>
              </div>

              {filteredAssignments.length === 0 ? (
                <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[#0f766e] dark:text-[#64ffda] mx-auto" />
                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {assignmentFilter === 'pending'
                      ? 'Semua tugas yang tersinkron sudah ditandai selesai!'
                      : 'Belum ada tugas ditemukan dari LMS.'}
                  </p>
                  <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">
                    Tekan "Sync Sekarang" untuk memperbarui daftar tugas terbaru dari kampus.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredAssignments.map((assign) => {
                    const badge = getDueBadge(assign.dueDate, assign.isCompleted);
                    return (
                      <article
                        key={assign.id}
                        className={`rounded-2xl border p-4 transition-colors ${
                          assign.isCompleted
                            ? 'border-[#dbe7f7] dark:border-[#233554]/70 bg-white/70 dark:bg-[#172a45]/60 opacity-80'
                            : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45]'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleToggleAssignment(assign)}
                              aria-label={
                                assign.isCompleted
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
                              </div>

                              <h3
                                className={`text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] ${
                                  assign.isCompleted ? 'line-through opacity-70' : ''
                                }`}
                              >
                                {assign.title}
                              </h3>

                              <p className="text-xs font-mono tabular-nums text-[#4a6285] dark:text-[#8892b0]">
                                Tenggat: {formatDueDate(assign.dueDate)}
                              </p>

                              {assign.description && (
                                <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] line-clamp-2 leading-relaxed">
                                  {assign.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <a
                            href={assign.courseUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#f4f8ff] dark:bg-[#0a192f] text-xs font-semibold text-[#0a192f] dark:text-[#e6f1ff] hover:border-[#64ffda] transition-colors shrink-0 self-start"
                          >
                            <span>Buka di LMS</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: ANNOUNCEMENTS */}
          {activeTab === 'announcements' && (
            <section className="space-y-3">
              {filteredAnnouncements.length === 0 ? (
                <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 text-center space-y-2">
                  <Megaphone className="w-8 h-8 text-[#0284c7] dark:text-[#38bdf8] mx-auto" />
                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    Belum ada pengumuman terbaru
                  </p>
                  <p className="text-xs text-[#4a6285] dark:text-[#8892b0]">
                    Pengumuman dari forum berita ("Announcements") tiap mata kuliah akan muncul di sini.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAnnouncements.map((item) => {
                    const cleanHtml = DOMPurify.sanitize(item.message || '', {
                      USE_PROFILES: { html: true },
                    });
                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#0284c7]/12 dark:bg-[#38bdf8]/15 text-[#0284c7] dark:text-[#38bdf8]">
                              {item.courseShortname}
                            </span>
                            <span className="text-xs font-medium text-[#4a6285] dark:text-[#8892b0]">
                              oleh <strong className="text-[#0a192f] dark:text-[#e6f1ff]">{item.author}</strong>
                            </span>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[#4a6285] dark:text-[#8892b0]">
                            {new Date(item.postedAt).toLocaleString('id-ID', {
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
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: COURSES & MATERIALS */}
          {activeTab === 'courses' && (
            <section className="space-y-3">
              {filteredCourses.length === 0 ? (
                <div className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-8 text-center space-y-2">
                  <FolderOpen className="w-8 h-8 text-[#0f766e] dark:text-[#64ffda] mx-auto" />
                  <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    Tidak ada mata kuliah aktif ditemukan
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
                        className="rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const nextId = isExpanded ? null : course.id;
                            setExpandedCourseId(nextId);
                            if (nextId) fetchCourseMaterials(nextId);
                          }}
                          className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[#f4f8ff] dark:hover:bg-[#0a192f]/40 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#0f766e]/12 dark:bg-[#64ffda]/14 text-[#0f766e] dark:text-[#64ffda]">
                                {course.shortname}
                              </span>
                              {courseAssignCount > 0 && (
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3]">
                                  {courseAssignCount} tugas aktif
                                </span>
                              )}
                            </div>
                            <h3 className="font-display text-sm sm:text-base font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                              {course.fullname}
                            </h3>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-[#4a6285] dark:text-[#8892b0]">
                            <span className="hidden sm:inline text-xs font-medium">
                              {isExpanded ? 'Tutup Materi' : 'Lihat Materi'}
                            </span>
                            {isExpanded ? (
                              <ChevronDown className="w-5 h-5" />
                            ) : (
                              <ChevronRight className="w-5 h-5" />
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="border-t border-[#dbe7f7] dark:border-[#233554] bg-[#f8fbff] dark:bg-[#0a192f]/55 p-4 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#4a6285] dark:text-[#8892b0]">
                                Modul & Berkas Perkuliahan
                              </span>
                              <button
                                type="button"
                                onClick={() => fetchCourseMaterials(course.id, true)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284c7] dark:text-[#64ffda] hover:underline cursor-pointer"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                                <span>Muat Ulang</span>
                              </button>
                            </div>

                            {isLoading && !sections ? (
                              <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#4a6285] dark:text-[#8892b0]">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Mengambil daftar materi dari LMS...</span>
                              </div>
                            ) : loadErr ? (
                              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                                {loadErr}
                              </div>
                            ) : !sections || sections.length === 0 ? (
                              <p className="text-xs text-[#4a6285] dark:text-[#8892b0] py-3">
                                Belum ada modul atau berkas yang tersedia pada mata kuliah ini.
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
                                                <span>Buka Modul</span>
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
                                                    <p className="text-[10px] font-mono text-[#4a6285] dark:text-[#8892b0]">
                                                      {formatBytes(file.filesize)} · {file.mimetype}
                                                    </p>
                                                  </div>

                                                  <div className="flex items-center gap-1.5 shrink-0">
                                                    <a
                                                      href={buildSecureProxyUrl(file.fileurl, false)}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0f766e]/12 dark:bg-[#64ffda]/15 text-[#0f766e] dark:text-[#64ffda] text-[11px] font-semibold hover:opacity-85"
                                                    >
                                                      <ExternalLink className="w-3 h-3" />
                                                      <span>Buka</span>
                                                    </a>
                                                    <a
                                                      href={buildSecureProxyUrl(file.fileurl, true)}
                                                      download={file.filename}
                                                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FF4081]/12 text-[#D81B60] dark:text-[#FF8AB3] text-[11px] font-semibold hover:opacity-85"
                                                    >
                                                      <Download className="w-3 h-3" />
                                                      <span>Unduh</span>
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
    </div>
  );
}

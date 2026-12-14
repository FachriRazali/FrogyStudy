import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import confetti from 'canvas-confetti';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { apiRequest, registerUnauthorizedHandler, setStoredToken } from '../lib/api';
import { readEncryptedStorage, writeEncryptedStorage } from '../lib/clientCrypto';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  buildShopItems,
  calcLevel,
  ensureUserSeededInFirestore,
  fsApplyReferralCode,
  fsAwardArenaReward,
  fsBuyShopItem,
  fsCheerTownBuddy,
  fsCloseStudyRoom,
  fsCreateFileRecord,
  fsCreateFolder,
  fsCreateReminder,
  fsCreateStudyRoom,
  fsDeleteAttendanceCourse,
  fsDeleteAttendanceRecord,
  fsDeleteFile,
  fsDeleteFolder,
  fsDeleteReminder,
  fsDeleteUserAccountData,
  fsEnsureReferralCode,
  fsEquipShopItem,
  fsExportUserData,
  fsJoinStudyRoomByCode,
  fsJoinStudyRoomById,
  fsLeaveStudyRoom,
  fsLeaveTownPresence,
  fsLogAttendanceRecord,
  fsLogStudyMinutes,
  fsMoveFileFolder,
  fsSaveFileNotes,
  fsSendRoomMessage,
  fsSyncPendingReferralCredits,
  fsToggleReminder,
  fsTriggerQuest,
  fsUpdateAttendanceRecord,
  fsUpdateCampusProfile,
  fsUpdateFileStatus,
  fsUpdateOnboardingCompleted,
  fsUpdateParticipantStatus,
  fsUpdateRoomTimer,
  fsUpsertAttendanceCourse,
  fsUpsertAttendanceSchedule,
  fsDeleteAttendanceSchedule,
  fsUpsertTownPresence,
  generateInviteCode,
  getTodayStr,
  hydrateFoldersWithCounts,
  makeFsId,
  mapAttendanceCourseDoc,
  mapAttendanceRecordDoc,
  mapAttendanceScheduleDoc,
  mapReferralClaimDoc,
  mapReminderDoc,
  mapStudyLogDoc,
  mapStudyRoomDoc,
  mapTownPresenceDoc,
  mapUserDoc,
  sortLeaderboardEntries,
  tsToIso,
} from '../lib/firestoreStore';
import {
  deleteFileBlobFromIdb,
  inferMimeFromFileType,
  saveFileBlobToFirestore,
  saveFileBlobToIdb,
} from '../lib/fileBlobStore';
import { extractTextFromBuffer } from '../lib/studyTextExtractor';
import { getDemoReminders, getDemoStudyLogs, getDemoStudyRooms, getStaticPreviewData } from '../lib/demoFallback';
import { SHOP_CATALOG } from '../lib/shopCatalog';
import { APP_COPY, AppLanguage, localizeShopItem } from '../lib/i18n';
import {
  AttendanceCourseItem,
  AttendanceRecordItem,
  AttendanceScheduleItem,
  AttendanceStatusKey,
  CalendarReminderItem,
  DailyQuestItem,
  FileStatus,
  FolderItem,
  FrogyMood,
  LeaderboardEntry,
  OnboardingCompletedMap,
  OnboardingFeatureKey,
  ReferralClaimItem,
  RewardEvent,
  ShopCategory,
  ShopItemData,
  StudyFile,
  StudyLogEntry,
  StudyRoom,
  TownPresenceEntry,
  TownZoneId,
  UserProfile,
} from '../types';

interface ToastMessage {
  id: number;
  title: string;
  subtitle?: string;
  tone?: 'pink' | 'sage' | 'error';
}

export interface CelebrationEvent {
  id: number;
  kind: 'levelUp' | 'hunterVictory' | 'bossDefeat' | 'streakFreeze';
  level?: number;
  bossName?: string;
  xpGained?: number;
  coinsGained?: number;
  newStreak?: number;
}

interface AppContextValue {
  user: UserProfile | null;
  quests: DailyQuestItem[];
  folders: FolderItem[];
  files: StudyFile[];
  shopItems: ShopItemData[];
  leaderboard: LeaderboardEntry[];
  townPresence: TownPresenceEntry[];
  studyLogs: StudyLogEntry[];
  reminders: CalendarReminderItem[];
  referralClaims: ReferralClaimItem[];
  studyRooms: StudyRoom[];
  loadingUser: boolean;
  authReady: boolean;
  isFirebaseMode: boolean;
  localBackendAvailable: boolean;
  firebaseUser: FirebaseUser | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  refreshAll: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  syncTick: number;
  triggerReward: (reward: RewardEvent, customTitle?: string) => void;
  celebrationEvent: CelebrationEvent | null;
  triggerCelebration: (ev: Omit<CelebrationEvent, 'id'>) => void;
  dismissCelebration: () => void;
  showToast: (title: string, subtitle?: string, tone?: 'pink' | 'sage' | 'error') => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  uploadModalOpen: boolean;
  setUploadModalOpen: (open: boolean) => void;
  missionDrawerOpen: boolean;
  setMissionDrawerOpen: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signOutFirebase: () => Promise<void>;
  logoutToDemo: () => Promise<void>;
  // Unified CRUD & Gamification actions (Firestore when signed in, Express fallback otherwise)
  createFolder: (name: string, color: string) => Promise<void>;
  deleteFolder: (folder: FolderItem) => Promise<void>;
  uploadStudyFile: (file: File, title?: string, folderId?: string | null) => Promise<StudyFile | null>;
  createQuickNote: (title: string, content: string, folderId?: string | null) => Promise<StudyFile | null>;
  moveFileFolder: (fileId: string, folderId: string | null) => Promise<void>;
  toggleFileComplete: (file: StudyFile) => Promise<StudyFile | null>;
  saveFileNotes: (file: StudyFile, notes: string) => Promise<{ status: FileStatus }>;
  deleteStudyFile: (file: StudyFile) => Promise<void>;
  triggerMission: (questKey: 'daily_checkin' | 'focus_sprint') => Promise<void>;
  buyShopItem: (item: ShopItemData) => Promise<void>;
  equipShopItem: (item: ShopItemData | null, unequipCategory?: ShopCategory | null) => Promise<void>;
  updateTownPresence: (input: {
    zoneId: TownZoneId;
    seatIndex: number;
    statusText: string;
    activeFileId?: string | null;
    activeFileTitle?: string | null;
    focusMinutes: number;
    focusEndsAt?: string | null;
    isFocusing: boolean;
    mood: FrogyMood;
  }) => Promise<void>;
  leaveTownPresence: () => Promise<void>;
  cheerTownBuddy: (targetUid: string) => Promise<void>;
  awardArenaReward: (
    xpGained: number,
    coinsGained: number,
    customTitle: string,
    arenaMeta?: {
      mode: 'flashcards' | 'quiz' | 'hunter' | 'boss';
      totalItems: number;
      correctCount: number;
      hunterDefeated?: boolean;
      bossDefeated?: boolean;
    }
  ) => Promise<void>;
  exportAccountData: () => Promise<void>;
  deleteAccountData: () => Promise<void>;
  // Phase 4 actions
  updateCampusProfile: (campus: string | null, classGroup: string | null) => Promise<void>;
  logFocusMinutes: (minutes: number, subjectName?: string) => Promise<void>;
  ensureReferralCode: () => Promise<string>;
  applyReferralCode: (code: string) => Promise<void>;
  addReminder: (input: { title: string; courseShortname: string; dueDate: string; notes?: string }) => Promise<void>;
  toggleReminder: (reminderId: string, nextCompleted: boolean) => Promise<void>;
  deleteReminder: (reminderId: string) => Promise<void>;
  createStudyRoom: (input: { name: string; subject: string; focusMinutes: number }) => Promise<StudyRoom>;
  joinStudyRoomByCode: (inviteCode: string) => Promise<StudyRoom | null>;
  joinStudyRoomById: (roomId: string, statusText?: string) => Promise<void>;
  leaveStudyRoom: (roomId: string) => Promise<void>;
  closeStudyRoom: (roomId: string) => Promise<void>;
  updateRoomTimer: (roomId: string, input: { focusMinutes: number; isRunning: boolean; timerEndsAt: string | null }) => Promise<void>;
  updateRoomParticipantStatus: (roomId: string, statusText: string, isFocusing: boolean) => Promise<void>;
  sendRoomMessage: (roomId: string, text: string, kind?: 'chat' | 'cheer' | 'timer') => Promise<void>;
  // Per-feature onboarding & Attendance tracker CRUD
  onboardingCompleted: OnboardingCompletedMap;
  markOnboardingCompleted: (featureKey: OnboardingFeatureKey) => Promise<void>;
  resetFeatureOnboarding: (featureKey: OnboardingFeatureKey) => Promise<void>;
  attendanceCourses: AttendanceCourseItem[];
  attendanceRecords: AttendanceRecordItem[];
  attendanceSchedules: AttendanceScheduleItem[];
  upsertAttendanceTrackerCourse: (input: {
    id?: string;
    moodleCourseId?: number | null;
    courseCode: string;
    courseName: string;
    sessionType: 'lecture' | 'tutorial';
    occ?: string | null;
    totalRequiredClasses: number;
    minThresholdPercent: number;
    syncSource?: 'spectrum' | 'manual';
    apiRestricted?: boolean;
    restrictionReason?: string | null;
    presentCount?: number;
    lateCount?: number;
    excusedCount?: number;
    absentCount?: number;
    lastSyncedAt?: string | null;
  }) => Promise<AttendanceCourseItem>;
  deleteAttendanceTrackerCourse: (courseId: string) => Promise<void>;
  logAttendanceTrackerRecord: (input: {
    id?: string;
    attendanceCourseId: string;
    course?: AttendanceCourseItem;
    sessionDate: string;
    startTime?: string | null;
    endTime?: string | null;
    timezone?: string | null;
    scheduleId?: string | null;
    status: AttendanceStatusKey;
    note?: string;
    occ?: string | null;
    source?: 'spectrum' | 'manual';
    moodleSessionId?: number | null;
  }) => Promise<AttendanceRecordItem>;
  updateAttendanceTrackerRecord: (
    recordId: string,
    patch: {
      status?: AttendanceStatusKey;
      sessionDate?: string;
      note?: string;
      occ?: string | null;
    }
  ) => Promise<void>;
  deleteAttendanceTrackerRecord: (recordId: string) => Promise<void>;
  applySyncedTrackerSnapshot: (
    courses: AttendanceCourseItem[],
    records: AttendanceRecordItem[]
  ) => Promise<void>;
  upsertAttendanceScheduleItem: (input: {
    id?: string;
    attendanceCourseId?: string | null;
    moodleCourseId?: number | null;
    courseCode: string;
    courseName: string;
    sessionType: 'lecture' | 'tutorial';
    occ?: string | null;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    allowEarlyMinutes?: number;
    lateAfterMinutes?: number;
    timezone?: string;
    manualOverrideAllowed?: boolean;
    isActive?: boolean;
  }) => Promise<AttendanceScheduleItem>;
  deleteAttendanceScheduleItem: (scheduleId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const PREVIEW_LOGS_KEY = 'frogystudy_preview_studylogs_v1';
const PREVIEW_REMINDERS_KEY = 'frogystudy_preview_reminders_v1';
const PREVIEW_PROFILE_KEY = 'frogystudy_preview_campus_v1';
const PREVIEW_ATT_COURSES_KEY = 'frogystudy_preview_att_courses_v1';
const PREVIEW_ATT_RECORDS_KEY = 'frogystudy_preview_att_records_v1';
const PREVIEW_ATT_SCHEDULES_KEY = 'frogystudy_preview_att_schedules_v1';
const ONBOARDING_STORAGE_PREFIX = 'frogystudy_feature_onboarding_v1_';

function readLocalOnboarding(uid: string): OnboardingCompletedMap {
  try {
    const raw = window.localStorage.getItem(`${ONBOARDING_STORAGE_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalOnboarding(uid: string, map: OnboardingCompletedMap) {
  try {
    window.localStorage.setItem(`${ONBOARDING_STORAGE_PREFIX}${uid}`, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [quests, setQuests] = useState<DailyQuestItem[]>([]);
  const [rawFolders, setRawFolders] = useState<Array<Record<string, any>>>([]);
  const [rawFiles, setRawFiles] = useState<StudyFile[]>([]);
  const [ownedIds, setOwnedIds] = useState<Set<string>>(new Set());
  const [rawShopItems, setRawShopItems] = useState<ShopItemData[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [townPresence, setTownPresence] = useState<TownPresenceEntry[]>([]);
  const [studyLogs, setStudyLogs] = useState<StudyLogEntry[]>([]);
  const [reminders, setReminders] = useState<CalendarReminderItem[]>([]);
  const [referralClaims, setReferralClaims] = useState<ReferralClaimItem[]>([]);
  const [studyRooms, setStudyRooms] = useState<StudyRoom[]>([]);
  const [attendanceCourses, setAttendanceCourses] = useState<AttendanceCourseItem[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecordItem[]>([]);
  const [attendanceSchedules, setAttendanceSchedules] = useState<AttendanceScheduleItem[]>([]);
  const [localOnboardingOverride, setLocalOnboardingOverride] = useState<OnboardingCompletedMap>({});

  const [loadingUser, setLoadingUser] = useState(true);
  const [localBackendAvailable, setLocalBackendAvailable] = useState(false);
  const [isExpressRealtime, setIsExpressRealtime] = useState(false);
  const [syncTick, setSyncTick] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [celebrationEvent, setCelebrationEvent] = useState<CelebrationEvent | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [missionDrawerOpen, setMissionDrawerOpen] = useState(false);

  const isFirebaseMode = Boolean(firebaseUser);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;
  const attendanceCoursesRef = useRef<AttendanceCourseItem[]>(attendanceCourses);
  attendanceCoursesRef.current = attendanceCourses;
  const attendanceRecordsRef = useRef<AttendanceRecordItem[]>(attendanceRecords);
  attendanceRecordsRef.current = attendanceRecords;
  const attendanceSchedulesRef = useRef<AttendanceScheduleItem[]>(attendanceSchedules);
  attendanceSchedulesRef.current = attendanceSchedules;
  const referralCreditSyncRef = useRef<number>(-1);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('animalstudy_theme_v1');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#13122B' : '#FAF8F5');
    }
    try {
      localStorage.setItem('animalstudy_theme_v1', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const [language, setLanguageState] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem('frogystudy_lang_v1');
      if (saved === 'en' || saved === 'id') return saved;
    } catch {
      // ignore
    }
    return 'id';
  });

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('frogystudy_lang_v1', lang);
    } catch {
      // ignore
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((prev) => {
      const next: AppLanguage = prev === 'id' ? 'en' : 'id';
      try {
        localStorage.setItem('frogystudy_lang_v1', next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const showToast = useCallback(
    (title: string, subtitle?: string, tone: 'pink' | 'sage' | 'error' = 'pink') => {
      const id = Date.now();
      setToast({ id, title, subtitle, tone });
      window.setTimeout(() => {
        setToast((curr) => (curr && curr.id === id ? null : curr));
      }, 4600);
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const triggerCelebration = useCallback((ev: Omit<CelebrationEvent, 'id'>) => {
    setCelebrationEvent({ ...ev, id: Date.now() });
  }, []);

  const dismissCelebration = useCallback(() => setCelebrationEvent(null), []);

  const triggerReward = useCallback(
    (reward: RewardEvent, customTitle?: string) => {
      const tt = APP_COPY[language].toasts;
      const isReduced =
        typeof document !== 'undefined' &&
        (document.documentElement.dataset.reducedMotion === 'true' ||
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      if (!isReduced) {
        try {
          confetti({
            particleCount: reward.leveledUp ? 110 : 65,
            spread: 72,
            origin: { y: 0.68 },
            colors: ['#FF4081', '#839174', '#E59524', '#2B8A9E', '#7C5CBF'],
          });
        } catch {
          // ignore
        }
      }

      if (reward.leveledUp) {
        triggerCelebration({
          kind: 'levelUp',
          level: reward.newLevel,
          xpGained: reward.xpGained,
          coinsGained: reward.coinsGained,
        });
      } else if (reward.streakFreezeUsed) {
        triggerCelebration({
          kind: 'streakFreeze',
          newStreak: reward.newStreak,
          xpGained: reward.xpGained,
          coinsGained: reward.coinsGained,
        });
      }

      const parts: string[] = [];
      if (reward.xpGained > 0) parts.push(`+${reward.xpGained} XP`);
      if (reward.coinsGained > 0) parts.push(`+${reward.coinsGained} ${tt.coinsUnit}`);
      if (reward.streakFreezeUsed) parts.push(tt.streakFreezeUsedSub(reward.newStreak));
      else if (reward.streakUpdated) parts.push(tt.streakToast(reward.newStreak));
      if (reward.leveledUp) parts.push(tt.levelUpSub(reward.newLevel));
      if (reward.completedQuests.length > 0) {
        parts.push(tt.questDoneSub(reward.completedQuests[0].title));
      }

      showToast(
        customTitle ||
          (reward.leveledUp
            ? tt.levelUpTitle(reward.newLevel)
            : reward.streakFreezeUsed
              ? tt.streakFreezeUsedTitle
              : tt.materialDoneTitle),
        parts.join(' · '),
        'pink'
      );
    },
    [language, showToast, triggerCelebration]
  );

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setLoadingUser(true);
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        try {
          await ensureUserSeededInFirestore(fbUser);
        } catch (err) {
          console.error(err);
        }
      }
      // Note: loadingUser is cleared once loadLocalBackend() or Firestore initial snapshots resolve
    });
    return () => unsub();
  }, []);

  // Capture ?ref=CODE on initial mount for Referral attribution
  useEffect(() => {
    try {
      const refCode = new URLSearchParams(window.location.search).get('ref');
      if (refCode && refCode.trim().length >= 4) {
        localStorage.setItem('frogystudy_pending_ref', refCode.trim().toUpperCase());
      }
    } catch {
      // ignore
    }
  }, []);

  const hydratePreviewPhase4 = useCallback(async (resolvedUser: UserProfile) => {
    let finalUser = resolvedUser;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const savedCampus = await readEncryptedStorage<{
          campus?: string | null;
          classGroup?: string | null;
          referredBy?: string | null;
          referralCode?: string | null;
        }>(window.localStorage, PREVIEW_PROFILE_KEY, 'preview_user_data', resolvedUser.id);
        if (savedCampus) {
          finalUser = {
            ...resolvedUser,
            campus: savedCampus.campus ?? resolvedUser.campus ?? null,
            classGroup: savedCampus.classGroup ?? resolvedUser.classGroup ?? null,
            referredBy: savedCampus.referredBy ?? resolvedUser.referredBy ?? null,
            referralCode: savedCampus.referralCode ?? resolvedUser.referralCode ?? 'FRG-NADIA1',
          };
        }
      } catch {
        // ignore
      }

      try {
        const savedLogs = await readEncryptedStorage<StudyLogEntry[]>(
          window.localStorage,
          PREVIEW_LOGS_KEY,
          'preview_user_data',
          finalUser.id
        );
        if (Array.isArray(savedLogs) && savedLogs.length > 0) {
          setStudyLogs(savedLogs);
        } else {
          const seed = getDemoStudyLogs(finalUser.id);
          setStudyLogs(seed);
          void writeEncryptedStorage(
            window.localStorage,
            PREVIEW_LOGS_KEY,
            seed,
            'preview_user_data',
            finalUser.id
          );
        }
      } catch {
        setStudyLogs(getDemoStudyLogs(finalUser.id));
      }

      try {
        const savedRems = await readEncryptedStorage<CalendarReminderItem[]>(
          window.localStorage,
          PREVIEW_REMINDERS_KEY,
          'preview_user_data',
          finalUser.id
        );
        if (Array.isArray(savedRems)) {
          setReminders(savedRems);
        } else {
          const seedRems = getDemoReminders(finalUser.id);
          setReminders(seedRems);
          void writeEncryptedStorage(
            window.localStorage,
            PREVIEW_REMINDERS_KEY,
            seedRems,
            'preview_user_data',
            finalUser.id
          );
        }
      } catch {
        setReminders(getDemoReminders(finalUser.id));
      }
      try {
        const savedAttCourses = await readEncryptedStorage<AttendanceCourseItem[]>(
          window.localStorage,
          PREVIEW_ATT_COURSES_KEY,
          'preview_user_data',
          finalUser.id
        );
        if (Array.isArray(savedAttCourses)) {
          setAttendanceCourses(savedAttCourses);
        }
      } catch {
        // ignore
      }

      try {
        const savedAttRecords = await readEncryptedStorage<AttendanceRecordItem[]>(
          window.localStorage,
          PREVIEW_ATT_RECORDS_KEY,
          'preview_user_data',
          finalUser.id
        );
        if (Array.isArray(savedAttRecords)) {
          setAttendanceRecords(savedAttRecords);
        }
      } catch {
        // ignore
      }

      try {
        const savedAttSchedules = await readEncryptedStorage<AttendanceScheduleItem[]>(
          window.localStorage,
          PREVIEW_ATT_SCHEDULES_KEY,
          'preview_user_data',
          finalUser.id
        );
        if (Array.isArray(savedAttSchedules)) {
          setAttendanceSchedules(savedAttSchedules);
        }
      } catch {
        // ignore
      }

      const localOb = readLocalOnboarding(finalUser.id);
      if (Object.keys(localOb).length > 0 || finalUser.onboardingCompleted) {
        const mergedOb = { ...(finalUser.onboardingCompleted || {}), ...localOb };
        finalUser = { ...finalUser, onboardingCompleted: mergedOb };
        setLocalOnboardingOverride(mergedOb);
      }
    }

    setStudyRooms((prev) => (prev.length > 0 ? prev : getDemoStudyRooms(finalUser)));
    return finalUser;
  }, []);

  // Isolated public demo fetcher (strictly read-only /api/demo, never touches real user DB)
  const loadLocalBackend = useCallback(async () => {
    if (firebaseUser) return;
    setLocalBackendAvailable(false);
    setIsExpressRealtime(false);
    try {
      const demoRes = await apiRequest<{
        isDemo?: boolean;
        user: UserProfile;
        quests: DailyQuestItem[];
        folders: FolderItem[];
        files: StudyFile[];
        shopItems: ShopItemData[];
        leaderboard: LeaderboardEntry[];
        lobbyPresence?: TownPresenceEntry[];
      }>('/api/demo');
      if (!demoRes?.user) throw new Error('DEMO_UNAVAILABLE');
      setLocalBackendAvailable(true);
      const hydratedUser = await hydratePreviewPhase4(demoRes.user);
      setUser(hydratedUser);
      setQuests(demoRes.quests || []);
      setRawFolders(demoRes.folders || []);
      setRawFiles(demoRes.files || []);
      setRawShopItems(demoRes.shopItems || []);
      setLeaderboard(demoRes.leaderboard || []);
      if (Array.isArray(demoRes.lobbyPresence)) {
        setTownPresence(demoRes.lobbyPresence);
      }
    } catch {
      // Static / offline deployment fallback: hydrate instant read-only preview state
      const preview = getStaticPreviewData();
      const hydratedUser = await hydratePreviewPhase4(preview.user);
      setUser((prev) => prev || hydratedUser);
      setQuests((prev) => (prev.length > 0 ? prev : preview.quests));
      setRawFolders((prev) => (prev.length > 0 ? prev : preview.folders));
      setRawFiles((prev) => (prev.length > 0 ? prev : preview.files));
      setRawShopItems((prev) => (prev.length > 0 ? prev : preview.shopItems));
      setLeaderboard((prev) => (prev.length > 0 ? prev : preview.leaderboard));
    } finally {
      setLoadingUser(false);
    }
  }, [firebaseUser, hydratePreviewPhase4]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setAuthModalOpen(true);
      showToast(
        language === 'en' ? 'Please sign in first' : 'Silakan masuk terlebih dahulu',
        language === 'en'
          ? 'Sign in with Google to use cloud features, AI, and Campus LMS.'
          : 'Masuk dengan Google untuk memakai fitur cloud, AI, dan LMS Kampus.',
        'error'
      );
    });
    return () => registerUnauthorizedHandler(null);
  }, [language, showToast]);

  // Attach real-time Firestore onSnapshot listeners when authenticated with Firebase
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      loadLocalBackend();
      return;
    }

    const uid = firebaseUser.uid;
    const today = getTodayStr();
    let userSnapReady = false;
    let filesSnapReady = false;
    const markReadyIfHydrated = () => {
      if (userSnapReady && filesSnapReady) {
        setLoadingUser(false);
      }
    };
    const safetyTimer = window.setTimeout(() => {
      setLoadingUser(false);
    }, 4000);

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setUser(mapUserDoc(uid, snap.data()));
        }
        userSnapReady = true;
        markReadyIfHydrated();
      },
      (err) => {
        userSnapReady = true;
        markReadyIfHydrated();
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    );

    const unsubFolders = onSnapshot(
      query(collection(db, `users/${uid}/folders`), where('userId', '==', uid)),
      (snap) => {
        setRawFolders(snap.docs.map((d) => d.data()));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/folders`)
    );

    const unsubFiles = onSnapshot(
      query(collection(db, `users/${uid}/files`), where('userId', '==', uid)),
      (snap) => {
        const list: StudyFile[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            title: data.title,
            fileUrl: data.fileUrl,
            fileType: data.fileType,
            fileSize: data.fileSize || 0,
            status: data.status || 'UNREAD',
            notes: data.notes || '',
            contentText: data.contentText || '',
            folderId: data.folderId ?? null,
            userId: data.userId,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setRawFiles(list);
        filesSnapReady = true;
        markReadyIfHydrated();
      },
      (err) => {
        filesSnapReady = true;
        markReadyIfHydrated();
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/files`);
      }
    );

    const questsQ = query(collection(db, `users/${uid}/dailyQuests`), where('userId', '==', uid));
    const unsubQuests = onSnapshot(
      questsQ,
      (snap) => {
        const list: DailyQuestItem[] = snap.docs
          .map((d) => d.data() as DailyQuestItem)
          .filter((q) => q.date === today);
        setQuests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/dailyQuests`)
    );

    const unsubInventory = onSnapshot(
      query(collection(db, `users/${uid}/inventory`), where('userId', '==', uid)),
      (snap) => {
        setOwnedIds(new Set(snap.docs.map((d) => d.data().shopItemId as string)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/inventory`)
    );

    const unsubLeaderboard = onSnapshot(
      query(collection(db, 'leaderboard'), where('xp', '>=', 0)),
      (snap) => {
        setLeaderboard(sortLeaderboardEntries(snap.docs.map((d) => d.data()), uid));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'leaderboard')
    );

    const unsubTownPresence = onSnapshot(
      query(collection(db, 'townPresence'), where('seatIndex', '>=', 0)),
      (snap) => {
        const list = snap.docs.map((d) => mapTownPresenceDoc(d.data(), uid));
        list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setTownPresence(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'townPresence')
    );

    const unsubStudyLogs = onSnapshot(
      query(collection(db, `users/${uid}/studyLogs`), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => mapStudyLogDoc(d.data()));
        list.sort((a, b) => a.date.localeCompare(b.date));
        setStudyLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/studyLogs`)
    );

    const unsubReminders = onSnapshot(
      query(collection(db, `users/${uid}/reminders`), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => mapReminderDoc(d.data()));
        list.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
        setReminders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/reminders`)
    );

    const unsubStudyRooms = onSnapshot(
      query(collection(db, 'studyRooms'), where('isActive', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => mapStudyRoomDoc(d.data()));
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setStudyRooms(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'studyRooms')
    );

    const unsubAttCourses = onSnapshot(
      query(collection(db, `users/${uid}/attendanceCourses`), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => mapAttendanceCourseDoc(d.data()));
        list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setAttendanceCourses(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/attendanceCourses`)
    );

    const unsubAttRecords = onSnapshot(
      query(collection(db, `users/${uid}/attendanceRecords`), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => mapAttendanceRecordDoc(d.data()));
        list.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
        attendanceRecordsRef.current = list;
        setAttendanceRecords(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/attendanceRecords`)
    );

    const unsubAttSchedules = onSnapshot(
      query(collection(db, `users/${uid}/attendanceSchedules`), where('userId', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => mapAttendanceScheduleDoc(d.data()));
        list.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
        attendanceSchedulesRef.current = list;
        setAttendanceSchedules(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/attendanceSchedules`)
    );

    return () => {
      window.clearTimeout(safetyTimer);
      unsubUser();
      unsubFolders();
      unsubFiles();
      unsubQuests();
      unsubInventory();
      unsubLeaderboard();
      unsubTownPresence();
      unsubStudyLogs();
      unsubReminders();
      unsubStudyRooms();
      unsubAttCourses();
      unsubAttRecords();
      unsubAttSchedules();
    };
  }, [authReady, firebaseUser, loadLocalBackend]);

  // Listen to Referral Claims for the user's generated referral code and auto-credit owner coins
  const activeReferralCode = firebaseUser && user?.referralCode ? user.referralCode : null;
  const completedFilesForRefSync = useMemo(
    () => rawFiles.filter((f) => f.status === 'COMPLETED').length,
    [rawFiles]
  );

  useEffect(() => {
    if (!firebaseUser || !activeReferralCode) {
      setReferralClaims([]);
      return;
    }
    const uid = firebaseUser.uid;
    const unsubClaims = onSnapshot(
      query(collection(db, `referrals/${activeReferralCode}/claims`), where('ownerUid', '==', uid)),
      (snap) => {
        const claims = snap.docs.map((d) => mapReferralClaimDoc(d.data()));
        setReferralClaims(claims);
        const latestUser = userRef.current;
        if (
          latestUser &&
          claims.length > (latestUser.referralCount ?? 0) &&
          referralCreditSyncRef.current !== claims.length
        ) {
          referralCreditSyncRef.current = claims.length;
          void fsSyncPendingReferralCredits(
            uid,
            latestUser,
            claims.length,
            completedFilesForRefSync
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `referrals/${activeReferralCode}/claims`)
    );
    return () => unsubClaims();
  }, [firebaseUser, activeReferralCode, completedFilesForRefSync]);

  // Real-time sync is provided by Firestore onSnapshot listeners when authenticated

  // Derived hydrated folders & files with folderName/color
  const files = useMemo<StudyFile[]>(() => {
    const folderMap = new Map(rawFolders.map((f) => [f.id, f]));
    return rawFiles.map((file) => {
      const folder = file.folderId ? folderMap.get(file.folderId) : null;
      return {
        ...file,
        folderName: folder?.name ?? file.folderName ?? null,
        folderColor: folder?.color ?? file.folderColor ?? null,
      };
    });
  }, [rawFiles, rawFolders]);

  const folders = useMemo<FolderItem[]>(() => {
    if (!isFirebaseMode) return rawFolders as FolderItem[];
    return hydrateFoldersWithCounts(rawFolders, files);
  }, [isFirebaseMode, rawFolders, files]);

  const shopItems = useMemo<ShopItemData[]>(() => {
    if (!isFirebaseMode) return rawShopItems;
    if (!user) return [];
    return buildShopItems(user, ownedIds);
  }, [isFirebaseMode, rawShopItems, user, ownedIds]);

  const completedFilesCount = useMemo(
    () => files.filter((f) => f.status === 'COMPLETED').length,
    [files]
  );

  const refreshAll = useCallback(async () => {
    if (!firebaseUser) {
      await loadLocalBackend();
    }
    setSyncTick((t) => t + 1);
  }, [firebaseUser, loadLocalBackend]);

  const signInWithGoogle = useCallback(async () => {
    const tt = APP_COPY[language].toasts;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserSeededInFirestore(cred.user);
      setAuthModalOpen(false);
      showToast(
        tt.connectedFirebase(cred.user.displayName || (language === 'en' ? 'Scholar' : 'Pelajar')),
        tt.connectedFirebaseSub,
        'sage'
      );
    } catch (err: any) {
      if (err?.code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        showToast(tt.domainUnauthorized(host), tt.domainUnauthorizedSub, 'error');
        return;
      }
      showToast(tt.signInFail, err.message || undefined, 'error');
    }
  }, [language, showToast]);

  const signOutFirebase = useCallback(async () => {
    const tt = APP_COPY[language].toasts;
    await signOut(auth);
    setAuthModalOpen(false);
    showToast(tt.signedOut, tt.signedOutSub, 'sage');
  }, [language, showToast]);

  const logoutToDemo = useCallback(async () => {
    const tt = APP_COPY[language].toasts;
    if (firebaseUser) {
      await signOut(auth);
    }
    setStoredToken(null);
    await loadLocalBackend();
    showToast(tt.backToDemo, undefined, 'sage');
  }, [firebaseUser, language, loadLocalBackend, showToast]);

  // --- UNIFIED MUTATIONS ---
  const createFolder = useCallback(
    async (name: string, color: string) => {
      const tt = APP_COPY[language].toasts;
      if (firebaseUser && user) {
        const reward = await fsCreateFolder(
          firebaseUser.uid,
          name,
          color,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, tt.folderAndQuest);
        else showToast(tt.folderAdded, name, 'sage');
        return;
      }

      if (!localBackendAvailable && user) {
        const fid = makeFsId('folder');
        setRawFolders((prev) => [
          ...prev,
          {
            id: fid,
            name,
            color,
            userId: user.id,
            createdAt: new Date().toISOString(),
            fileCount: 0,
            completedCount: 0,
          },
        ]);
        showToast(tt.folderPreview, tt.folderPreviewSub, 'sage');
        return;
      }

      const res = await apiRequest<{
        folder: FolderItem;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/folders', {
        method: 'POST',
        body: JSON.stringify({ name, color }),
      });
      if (res.user) setUser(res.user);
      if (res.reward) triggerReward(res.reward, tt.folderAndQuest);
      else showToast(tt.folderAdded, res.folder.name, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward, showToast, loadLocalBackend]
  );

  const deleteFolder = useCallback(
    async (folder: FolderItem) => {
      const tt = APP_COPY[language].toasts;
      if (firebaseUser) {
        await fsDeleteFolder(firebaseUser.uid, folder.id);
        showToast(tt.folderDeleted(folder.name), undefined, 'sage');
        return;
      }
      if (!localBackendAvailable) {
        setRawFolders((prev) => prev.filter((f) => f.id !== folder.id));
        setRawFiles((prev) => prev.map((f) => (f.folderId === folder.id ? { ...f, folderId: null } : f)));
        showToast(tt.folderDeleted(folder.name), undefined, 'sage');
        return;
      }
      await apiRequest(`/api/folders/${folder.id}`, { method: 'DELETE' });
      showToast(tt.folderDeleted(folder.name), undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, language, showToast, loadLocalBackend]
  );

  const uploadStudyFile = useCallback(
    async (file: File, title?: string, folderId?: string | null): Promise<StudyFile | null> => {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      const inferredType =
        ext === 'pdf'
          ? 'PDF'
          : ext === 'doc' || ext === 'docx'
            ? 'DOCX'
            : ext === 'ppt' || ext === 'pptx'
              ? 'PPTX'
              : ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)
                ? 'IMAGE'
                : ext === 'md'
                  ? 'MD'
                  : ext === 'txt'
                    ? 'TXT'
                    : (ext || 'FILE').toUpperCase();

      const fileBuffer = await file.arrayBuffer();
      const mimeType = file.type || inferMimeFromFileType(inferredType);

      const buildClientFallbackMeta = async () => {
        const finalTitle = title?.trim() || file.name.replace(/\.[^/.]+$/, '');
        let contentText = '';
        if (['md', 'txt', 'csv', 'json'].includes(ext)) {
          contentText = new TextDecoder('utf-8').decode(fileBuffer).slice(0, 48000);
        } else {
          try {
            const extracted = await extractTextFromBuffer(fileBuffer, inferredType);
            contentText = extracted.text.slice(0, 48000);
          } catch {
            contentText = '';
          }
        }
        return {
          fileUrl: '#firestore-study-item',
          fileType: inferredType,
          fileSize: file.size,
          contentText,
          originalName: finalTitle,
        };
      };

      if (firebaseUser && user) {
        let binRes: {
          fileUrl: string;
          fileType: string;
          fileSize: number;
          contentText: string;
          originalName: string;
        };

        if (localBackendAvailable) {
          try {
            const fd = new FormData();
            fd.append('file', file);
            binRes = await apiRequest('/api/files/upload-binary', {
              method: 'POST',
              body: fd,
            });
            if (!binRes.contentText?.trim()) {
              const extracted = await extractTextFromBuffer(fileBuffer, inferredType);
              binRes.contentText = extracted.text.slice(0, 48000);
            }
          } catch {
            binRes = await buildClientFallbackMeta();
          }
        } else {
          binRes = await buildClientFallbackMeta();
        }

        const finalTitle = title?.trim() || binRes.originalName || file.name;
        const { fileId, reward } = await fsCreateFileRecord(
          firebaseUser.uid,
          {
            title: finalTitle,
            fileUrl: binRes.fileUrl,
            fileType: binRes.fileType,
            fileSize: binRes.fileSize,
            contentText: binRes.contentText,
            folderId: folderId || null,
          },
          user,
          quests,
          completedFilesCount
        );

        await saveFileBlobToIdb(fileId, fileBuffer, mimeType, file.name);
        if (!['md', 'txt'].includes(ext)) {
          try {
            await saveFileBlobToFirestore(firebaseUser.uid, fileId, fileBuffer, mimeType, file.name);
          } catch (err) {
            console.warn('File too large or failed Firestore blob sync, cached locally in IndexedDB:', err);
          }
        }

        const tt = APP_COPY[language].toasts;
        if (reward) triggerReward(reward, tt.uploadAndQuest);
        else showToast(tt.uploadReady, finalTitle, 'sage');
        return {
          id: fileId,
          title: finalTitle,
          fileUrl: binRes.fileUrl,
          fileType: binRes.fileType,
          fileSize: binRes.fileSize,
          status: 'UNREAD',
          notes: '',
          contentText: binRes.contentText,
          folderId: folderId || null,
          userId: firebaseUser.uid,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      if (!localBackendAvailable && user) {
        const tt = APP_COPY[language].toasts;
        const meta = await buildClientFallbackMeta();
        const now = new Date().toISOString();
        const previewId = makeFsId('file');
        await saveFileBlobToIdb(previewId, fileBuffer, mimeType, file.name);
        const previewFile: StudyFile = {
          id: previewId,
          title: meta.originalName,
          fileUrl: meta.fileUrl,
          fileType: meta.fileType,
          fileSize: meta.fileSize,
          status: 'UNREAD',
          notes: '',
          contentText: meta.contentText,
          folderId: folderId || null,
          userId: user.id,
          createdAt: now,
          updatedAt: now,
        };
        setRawFiles((prev) => [previewFile, ...prev]);
        showToast(tt.uploadPreview, tt.uploadPreviewSub, 'sage');
        return previewFile;
      }

      const tt = APP_COPY[language].toasts;
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title?.trim() || file.name.replace(/\.[^/.]+$/, ''));
      if (folderId) fd.append('folderId', folderId);
      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/files/upload', { method: 'POST', body: fd });
      await saveFileBlobToIdb(res.file.id, fileBuffer, mimeType, file.name);
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, tt.uploadAndQuest);
      else showToast(tt.uploadSuccess, res.file.title, 'sage');
      await loadLocalBackend();
      return res.file;
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward, showToast, loadLocalBackend]
  );

  const createQuickNote = useCallback(
    async (title: string, content: string, folderId?: string | null): Promise<StudyFile | null> => {
      const tt = APP_COPY[language].toasts;
      const bodyText =
        content.trim() ||
        (language === 'en' ? `# ${title.trim()}\n\n## Key Takeaways\n- ` : `# ${title.trim()}\n\n## Poin Penting\n- `);
      if (firebaseUser && user) {
        const { fileId, reward } = await fsCreateFileRecord(
          firebaseUser.uid,
          {
            title,
            fileUrl: '#note-markdown',
            fileType: 'MD',
            fileSize: new Blob([bodyText]).size,
            status: 'IN_PROGRESS',
            notes: bodyText,
            contentText: bodyText,
            folderId: folderId || null,
          },
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, tt.noteAndQuest);
        else showToast(tt.noteSavedCloud, undefined, 'sage');
        return {
          id: fileId,
          title,
          fileUrl: '#note-markdown',
          fileType: 'MD',
          fileSize: new Blob([bodyText]).size,
          status: 'IN_PROGRESS',
          notes: bodyText,
          contentText: bodyText,
          folderId: folderId || null,
          userId: firebaseUser.uid,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      if (!localBackendAvailable && user) {
        const now = new Date().toISOString();
        const previewNote: StudyFile = {
          id: makeFsId('note'),
          title,
          fileUrl: '#firestore-study-item',
          fileType: 'MD',
          fileSize: new Blob([bodyText]).size,
          status: 'IN_PROGRESS',
          notes: bodyText,
          contentText: bodyText,
          folderId: folderId || null,
          userId: user.id,
          createdAt: now,
          updatedAt: now,
        };
        setRawFiles((prev) => [previewNote, ...prev]);
        showToast(tt.notePreview, tt.uploadPreviewSub, 'sage');
        return previewNote;
      }

      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/files/note', {
        method: 'POST',
        body: JSON.stringify({ title, content: bodyText, folderId: folderId || null }),
      });
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, tt.noteAndQuest);
      else showToast(tt.noteSaved, undefined, 'sage');
      await loadLocalBackend();
      return res.file;
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward, showToast, loadLocalBackend]
  );

  const moveFileFolder = useCallback(
    async (fileId: string, folderId: string | null) => {
      const tt = APP_COPY[language].toasts;
      if (firebaseUser) {
        await fsMoveFileFolder(firebaseUser.uid, fileId, folderId);
        showToast(tt.fileMoved, undefined, 'sage');
        return;
      }
      if (!localBackendAvailable) {
        setRawFiles((prev) => prev.map((f) => (f.id === fileId ? { ...f, folderId } : f)));
        showToast(tt.fileMovedPreview, undefined, 'sage');
        return;
      }
      await apiRequest(`/api/files/${fileId}/folder`, {
        method: 'PATCH',
        body: JSON.stringify({ folderId }),
      });
      showToast(tt.fileMoved, undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, language, showToast, loadLocalBackend]
  );

  const toggleFileComplete = useCallback(
    async (file: StudyFile): Promise<StudyFile | null> => {
      const tt = APP_COPY[language].toasts;
      const nextStatus: FileStatus = file.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
      if (firebaseUser && user) {
        const reward = await fsUpdateFileStatus(
          firebaseUser.uid,
          file,
          nextStatus,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, tt.fileDoneTitle(file.title));
        else showToast(tt.fileStatusUpdated, tt.fileStatusProcessing(file.title), 'sage');
        return { ...file, status: nextStatus };
      }

      if (!localBackendAvailable && user) {
        setRawFiles((prev) =>
          prev.map((f) => (f.id === file.id ? { ...f, status: nextStatus } : f))
        );
        if (nextStatus === 'COMPLETED' && file.status !== 'COMPLETED') {
          const newXp = user.xp + 50;
          const newCoins = user.coins + 20;
          setUser({ ...user, xp: newXp, coins: newCoins, ...calcLevel(newXp) });
          triggerReward(
            {
              xpGained: 50,
              coinsGained: 20,
              streakUpdated: false,
              newStreak: user.streakCount,
              leveledUp: calcLevel(newXp).level > user.level,
              newLevel: calcLevel(newXp).level,
              completedQuests: [],
            },
            tt.fileDonePreview(file.title)
          );
        } else {
          showToast(tt.fileStatusUpdated, tt.fileStatusProcessing(file.title), 'sage');
        }
        return { ...file, status: nextStatus };
      }

      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>(`/api/files/${file.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, tt.fileDoneTitle(file.title));
      else showToast(tt.fileStatusUpdated, tt.fileStatusProcessing(file.title), 'sage');
      await loadLocalBackend();
      return res.file;
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward, showToast, loadLocalBackend]
  );

  const saveFileNotes = useCallback(
    async (file: StudyFile, notes: string): Promise<{ status: FileStatus }> => {
      const tt = APP_COPY[language].toasts;
      if (firebaseUser && user) {
        const { status, reward } = await fsSaveFileNotes(
          firebaseUser.uid,
          file,
          notes,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, tt.notesSavedQuest);
        return { status };
      }

      if (!localBackendAvailable) {
        const nextStatus: FileStatus =
          file.status === 'UNREAD' && notes.trim().length > 0 ? 'IN_PROGRESS' : file.status;
        setRawFiles((prev) =>
          prev.map((f) =>
            f.id === file.id
              ? {
                  ...f,
                  notes,
                  contentText: f.fileType === 'MD' ? notes : f.contentText,
                  status: nextStatus,
                }
              : f
          )
        );
        return { status: nextStatus };
      }

      const res = await apiRequest<{
        status: FileStatus;
        user: UserProfile;
        reward: RewardEvent | null;
      }>(`/api/files/${file.id}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ notes }),
      });
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, tt.notesSavedQuest);
      return { status: res.status };
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward]
  );

  const deleteStudyFile = useCallback(
    async (file: StudyFile) => {
      const tt = APP_COPY[language].toasts;
      await deleteFileBlobFromIdb(file.id);
      if (firebaseUser) {
        await fsDeleteFile(firebaseUser.uid, file.id);
        showToast(tt.fileDeletedDrive(file.title), undefined, 'sage');
        return;
      }
      if (!localBackendAvailable) {
        setRawFiles((prev) => prev.filter((f) => f.id !== file.id));
        showToast(tt.fileDeletedPreview(file.title), undefined, 'sage');
        return;
      }
      await apiRequest(`/api/files/${file.id}`, { method: 'DELETE' });
      showToast(tt.fileDeletedDrive(file.title), undefined, 'sage');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, language, showToast, loadLocalBackend]
  );

  const triggerMission = useCallback(
    async (questKey: 'daily_checkin' | 'focus_sprint') => {
      const tt = APP_COPY[language].toasts;
      if (firebaseUser && user) {
        const reward = await fsTriggerQuest(
          firebaseUser.uid,
          questKey,
          user,
          quests,
          completedFilesCount
        );
        triggerReward(
          reward,
          questKey === 'daily_checkin' ? tt.questCheckin : tt.questFocus
        );
        return;
      }

      if (!localBackendAvailable && user) {
        const target = quests.find((q) => q.questKey === questKey);
        if (!target || target.isCompleted) {
          throw new Error(tt.questAlreadyDone);
        }
        const newXp = user.xp + target.xpReward;
        const newCoins = user.coins + target.coinReward;
        setUser({ ...user, xp: newXp, coins: newCoins, ...calcLevel(newXp) });
        setQuests((prev) =>
          prev.map((q) =>
            q.questKey === questKey ? { ...q, currentCount: q.targetCount, isCompleted: true } : q
          )
        );
        triggerReward(
          {
            xpGained: target.xpReward,
            coinsGained: target.coinReward,
            streakUpdated: false,
            newStreak: user.streakCount,
            leveledUp: calcLevel(newXp).level > user.level,
            newLevel: calcLevel(newXp).level,
            completedQuests: [{ title: target.title, xpReward: target.xpReward, coinReward: target.coinReward }],
          },
          questKey === 'daily_checkin' ? tt.questCheckin : tt.questFocus
        );
        return;
      }

      const res = await apiRequest<{ user: UserProfile; reward: RewardEvent }>('/api/quests/trigger', {
        method: 'POST',
        body: JSON.stringify({ questKey }),
      });
      setUser(res.user);
      triggerReward(
        res.reward,
        questKey === 'daily_checkin' ? tt.questCheckin : tt.questFocus
      );
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward, loadLocalBackend]
  );

  const buyShopItem = useCallback(
    async (item: ShopItemData) => {
      const tt = APP_COPY[language].toasts;
      const localizedName = localizeShopItem(item.slug, item.name, item.description, language).name;
      if (firebaseUser && user) {
        const catalogItem = SHOP_CATALOG.find((c) => c.id === item.id);
        if (!catalogItem) throw new Error(tt.itemNotFound);
        const reward = await fsBuyShopItem(
          firebaseUser.uid,
          catalogItem,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, tt.boughtTitle(localizedName));
        else {
          showToast(
            tt.boughtTitle(localizedName),
            item.category === 'Utility' ? tt.boughtFreezeSub : tt.boughtSubFrogy,
            'pink'
          );
        }
        return;
      }

      if (!localBackendAvailable && user) {
        if (user.coins < item.price) {
          throw new Error(tt.notEnoughCoins(item.price - user.coins));
        }
        if (item.category === 'Utility') {
          const currentFreezes = user.streakFreezes ?? 0;
          if (currentFreezes >= 5) {
            throw new Error(APP_COPY[language].shop.freezeMaxReached);
          }
          setUser({
            ...user,
            coins: user.coins - item.price,
            streakFreezes: currentFreezes + 1,
          });
          showToast(tt.boughtPreviewTitle(localizedName), tt.boughtFreezeSub, 'pink');
          return;
        }
        const slotField =
          item.category === 'Hat'
            ? 'equippedHat'
            : item.category === 'Glasses'
              ? 'equippedGlasses'
              : item.category === 'Mascot'
                ? 'equippedMascot'
                : 'equippedBackground';
        setUser({ ...user, coins: user.coins - item.price, [slotField]: item.slug });
        setRawShopItems((prev) =>
          prev.map((s) =>
            s.id === item.id
              ? { ...s, owned: true, equipped: true }
              : s.category === item.category
                ? { ...s, equipped: false }
                : s
          )
        );
        showToast(tt.boughtPreviewTitle(localizedName), tt.uploadPreviewSub, 'pink');
        return;
      }

      const res = await apiRequest<{ user: UserProfile; reward?: RewardEvent | null }>(
        '/api/shop/buy',
        {
          method: 'POST',
          body: JSON.stringify({ itemId: item.id }),
        }
      );
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, tt.boughtTitle(localizedName));
      else {
        showToast(
          tt.boughtTitle(localizedName),
          item.category === 'Utility' ? tt.boughtFreezeSub : tt.boughtSubMascot,
          'pink'
        );
      }
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward, showToast, loadLocalBackend]
  );

  const equipShopItem = useCallback(
    async (item: ShopItemData | null, unequipCategory: ShopCategory | null = null) => {
      const tt = APP_COPY[language].toasts;
      const localizedName = item
        ? localizeShopItem(item.slug, item.name, item.description, language).name
        : '';
      if (firebaseUser && user) {
        const reward = await fsEquipShopItem(
          firebaseUser.uid,
          item,
          unequipCategory,
          user,
          quests,
          completedFilesCount
        );
        if (reward) triggerReward(reward, tt.equippedTitle(localizedName));
        else if (item) {
          showToast(
            item.equipped ? tt.unequippedTitle(localizedName) : tt.equippedTitle(localizedName),
            undefined,
            'sage'
          );
        }
        return;
      }

      if (!localBackendAvailable && user) {
        const category = unequipCategory || item?.category;
        if (!category) return;
        const slotField =
          category === 'Hat'
            ? 'equippedHat'
            : category === 'Glasses'
              ? 'equippedGlasses'
              : category === 'Mascot'
                ? 'equippedMascot'
                : 'equippedBackground';
        const nextSlug = unequipCategory
          ? category === 'Mascot'
            ? 'frogy'
            : null
          : item?.slug || null;
        setUser({ ...user, [slotField]: nextSlug });
        setRawShopItems((prev) =>
          prev.map((s) =>
            s.category === category
              ? { ...s, equipped: (!unequipCategory && s.id === item?.id) || (Boolean(unequipCategory) && category === 'Mascot' && s.slug === 'frogy') }
              : s
          )
        );
        return;
      }

      const res = await apiRequest<{ user: UserProfile; reward?: RewardEvent | null }>(
        '/api/shop/equip',
        {
          method: 'POST',
          body: JSON.stringify(
            unequipCategory ? { unequipCategory } : { itemId: item?.id }
          ),
        }
      );
      setUser(res.user);
      if (res.reward) triggerReward(res.reward, tt.equippedTitle(localizedName));
      else if (item) {
        showToast(
          item.equipped ? tt.unequippedTitle(localizedName) : tt.equippedTitle(localizedName),
          undefined,
          'sage'
        );
      }
      await loadLocalBackend();
    },
    [firebaseUser, user, quests, completedFilesCount, localBackendAvailable, language, triggerReward, showToast, loadLocalBackend]
  );

  const updateTownPresence = useCallback(
    async (input: {
      zoneId: TownZoneId;
      seatIndex: number;
      statusText: string;
      activeFileId?: string | null;
      activeFileTitle?: string | null;
      focusMinutes: number;
      focusEndsAt?: string | null;
      isFocusing: boolean;
      mood: FrogyMood;
    }) => {
      if (firebaseUser && user) {
        await fsUpsertTownPresence(firebaseUser.uid, user, input);
        return;
      }

      if (!localBackendAvailable && user) {
        setTownPresence((prev) => {
          const existing = prev.find((p) => p.id === user.id);
          const nextEntry: TownPresenceEntry = {
            id: user.id,
            name: user.name,
            zoneId: input.zoneId,
            seatIndex: input.seatIndex,
            statusText: input.statusText,
            activeFileId: input.activeFileId ?? null,
            activeFileTitle: input.activeFileTitle ?? null,
            focusMinutes: input.focusMinutes,
            focusEndsAt: input.focusEndsAt ?? null,
            isFocusing: input.isFocusing,
            mood: input.mood,
            equippedHat: user.equippedHat,
            equippedGlasses: user.equippedGlasses,
            equippedBackground: user.equippedBackground,
            equippedMascot: user.equippedMascot ?? 'frogy',
            cheerCount: existing?.cheerCount ?? 0,
            updatedAt: new Date().toISOString(),
            isCurrentUser: true,
          };
          return [nextEntry, ...prev.filter((p) => p.id !== user.id)];
        });
        return;
      }

      const res = await apiRequest<{ entry: TownPresenceEntry }>('/api/lobby/presence', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setTownPresence((prev) => [res.entry, ...prev.filter((p) => p.id !== res.entry.id)]);
    },
    [firebaseUser, user, localBackendAvailable]
  );

  const leaveTownPresence = useCallback(async () => {
    if (firebaseUser) {
      await fsLeaveTownPresence(firebaseUser.uid);
      return;
    }
    if (!localBackendAvailable && user) {
      setTownPresence((prev) => prev.filter((p) => p.id !== user.id));
      return;
    }
    await apiRequest('/api/lobby/presence', { method: 'DELETE' });
    if (user) {
      setTownPresence((prev) => prev.filter((p) => p.id !== user.id));
    }
  }, [firebaseUser, localBackendAvailable, user]);

  const cheerTownBuddy = useCallback(
    async (targetUid: string) => {
      const tt = APP_COPY[language].toasts;
      if (firebaseUser) {
        if (targetUid === firebaseUser.uid) return;
        await fsCheerTownBuddy(targetUid);
        showToast(tt.cheerSent, tt.cheerSentSub, 'pink');
        return;
      }
      if (!localBackendAvailable) {
        setTownPresence((prev) =>
          prev.map((p) => (p.id === targetUid ? { ...p, cheerCount: p.cheerCount + 1 } : p))
        );
        return;
      }
      await apiRequest(`/api/lobby/presence/${targetUid}/cheer`, { method: 'POST' });
      showToast(tt.cheerSent, undefined, 'pink');
      await loadLocalBackend();
    },
    [firebaseUser, localBackendAvailable, language, showToast, loadLocalBackend]
  );

  const awardArenaReward = useCallback(
    async (
      xpGained: number,
      coinsGained: number,
      customTitle: string,
      arenaMeta?: {
        mode: 'flashcards' | 'quiz' | 'hunter' | 'boss';
        totalItems: number;
        correctCount: number;
        hunterDefeated?: boolean;
        bossDefeated?: boolean;
      }
    ) => {
      const safeXp = Math.max(0, Math.min(250, Math.round(xpGained)));
      const safeCoins = Math.max(0, Math.min(150, Math.round(coinsGained)));
      if (safeXp === 0 && safeCoins === 0) return;

      if (firebaseUser && user) {
        const reward = await fsAwardArenaReward(
          firebaseUser.uid,
          safeXp,
          safeCoins,
          user,
          completedFilesCount
        );
        triggerReward(reward, customTitle);
        return;
      }

      if (!localBackendAvailable && user) {
        const newXp = user.xp + safeXp;
        const newCoins = user.coins + safeCoins;
        const afterLvl = calcLevel(newXp).level;
        setUser({ ...user, xp: newXp, coins: newCoins, ...calcLevel(newXp) });
        triggerReward(
          {
            xpGained: safeXp,
            coinsGained: safeCoins,
            streakUpdated: false,
            newStreak: user.streakCount,
            leveledUp: afterLvl > user.level,
            newLevel: afterLvl,
            completedQuests: [],
          },
          customTitle
        );
        return;
      }

      const payload = arenaMeta || {
        mode: 'quiz' as const,
        totalItems: 5,
        correctCount: 5,
      };
      const res = await apiRequest<{ user: UserProfile; reward: RewardEvent }>('/api/arena/reward', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(res.user);
      triggerReward(res.reward, customTitle);
      await loadLocalBackend();
    },
    [firebaseUser, user, completedFilesCount, localBackendAvailable, triggerReward, loadLocalBackend]
  );

  const exportAccountData = useCallback(async () => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      showToast(
        language === 'en' ? 'Sign in required' : 'Perlu masuk akun',
        language === 'en' ? 'Sign in to export your cloud account data.' : 'Masuk dengan Google untuk mengekspor data akunmu.',
        'error'
      );
      return;
    }
    const firestoreDump = await fsExportUserData(firebaseUser.uid);
    let serverDump: Record<string, unknown> | null = null;
    try {
      serverDump = await apiRequest<Record<string, unknown>>('/api/account/export');
    } catch {
      serverDump = null;
    }
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      app: 'LIT',
      firestore: firestoreDump,
      ...(serverDump ? { server: serverDump } : {}),
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lit-data-${getTodayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(
      language === 'en' ? 'Data exported!' : 'Data berhasil diekspor!',
      language === 'en' ? 'Your JSON archive has been downloaded.' : 'Arsip JSON datamu telah diunduh.',
      'sage'
    );
  }, [firebaseUser, language, showToast]);

  const deleteAccountData = useCallback(async () => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    const targetUid = firebaseUser.uid;
    try {
      await apiRequest('/api/lms/connection', { method: 'DELETE' });
    } catch {
      // Ignore if no LMS connection exists
    }
    try {
      await apiRequest('/api/account', { method: 'DELETE' });
    } catch {
      // Ignore if serverless/no server DB row
    }
    await fsDeleteUserAccountData(targetUid);
    try {
      await firebaseUser.delete();
    } catch {
      await signOut(auth);
    }
    setStoredToken(null);
    try {
      Object.keys(window.localStorage).forEach((k) => {
        if (k.startsWith('frogystudy_') || k.startsWith('animalstudy_lms_')) {
          window.localStorage.removeItem(k);
        }
      });
    } catch {
      // Ignore storage errors
    }
    await loadLocalBackend();
    showToast(
      language === 'en' ? 'Account deleted' : 'Akun berhasil dihapus',
      language === 'en' ? 'All your personal data has been removed.' : 'Seluruh data pribadimu telah dihapus permanen.',
      'sage'
    );
  }, [firebaseUser, language, loadLocalBackend, showToast]);

  // --- PHASE 4 ACTIONS ---

  const updateCampusProfile = useCallback(
    async (campus: string | null, classGroup: string | null) => {
      const cleanCampus = campus && campus.trim() ? campus.trim().slice(0, 80) : null;
      const cleanClass = classGroup && classGroup.trim() ? classGroup.trim().slice(0, 60) : null;
      if (firebaseUser && user) {
        await fsUpdateCampusProfile(firebaseUser.uid, user, cleanCampus, cleanClass, completedFilesCount);
        return;
      }
      if (user) {
        const nextUser: UserProfile = { ...user, campus: cleanCampus, classGroup: cleanClass };
        setUser(nextUser);
        setLeaderboard((prev) =>
          prev.map((e) =>
            e.isCurrentUser || e.id === user.id
              ? { ...e, campus: cleanCampus, classGroup: cleanClass }
              : e
          )
        );
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            const prevSaved =
              (await readEncryptedStorage<Record<string, unknown>>(
                window.localStorage,
                PREVIEW_PROFILE_KEY,
                'preview_user_data',
                user.id
              )) || {};
            await writeEncryptedStorage(
              window.localStorage,
              PREVIEW_PROFILE_KEY,
              { ...prevSaved, campus: cleanCampus, classGroup: cleanClass },
              'preview_user_data',
              user.id
            );
          } catch {
            // ignore
          }
        }
      }
    },
    [firebaseUser, user, completedFilesCount]
  );

  const logFocusMinutes = useCallback(
    async (minutes: number, subjectName = 'Umum') => {
      const safeMins = Math.max(1, Math.min(240, Math.round(minutes)));
      const safeSub = (subjectName || 'Umum').trim().slice(0, 60) || 'Umum';
      if (firebaseUser && user) {
        await fsLogStudyMinutes(
          firebaseUser.uid,
          user,
          safeMins,
          safeSub,
          completedFilesCount,
          studyLogs
        );
        return;
      }
      if (user) {
        const today = getTodayStr();
        setStudyLogs((prev) => {
          const existing = prev.find((l) => l.date === today);
          let nextList: StudyLogEntry[];
          if (existing) {
            nextList = prev.map((l) =>
              l.date === today
                ? {
                    ...l,
                    minutes: l.minutes + safeMins,
                    sessions: l.sessions + 1,
                    subjectBreakdown: {
                      ...l.subjectBreakdown,
                      [safeSub]: (l.subjectBreakdown[safeSub] || 0) + safeMins,
                    },
                    updatedAt: new Date().toISOString(),
                  }
                : l
            );
          } else {
            nextList = [
              ...prev,
              {
                id: today,
                userId: user.id,
                date: today,
                minutes: safeMins,
                sessions: 1,
                subjectBreakdown: { [safeSub]: safeMins },
                updatedAt: new Date().toISOString(),
              },
            ];
          }
          if (typeof window !== 'undefined' && window.localStorage) {
            void writeEncryptedStorage(
              window.localStorage,
              PREVIEW_LOGS_KEY,
              nextList,
              'preview_user_data',
              user.id
            );
          }
          return nextList;
        });
        setUser((prev) =>
          prev
            ? {
                ...prev,
                totalFocusMinutes: (prev.totalFocusMinutes ?? 0) + safeMins,
                longestStreak: Math.max(prev.longestStreak ?? prev.streakCount, prev.streakCount),
              }
            : prev
        );
      }
    },
    [firebaseUser, user, completedFilesCount, studyLogs]
  );

  const ensureReferralCode = useCallback(async (): Promise<string> => {
    if (!user) return 'FRG-FROG01';
    if (user.referralCode) return user.referralCode;
    if (firebaseUser) {
      return fsEnsureReferralCode(firebaseUser.uid, user);
    }
    const localCode = `FRG-${user.id.slice(-5).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}1`;
    setUser((prev) => (prev ? { ...prev, referralCode: localCode } : prev));
    return localCode;
  }, [firebaseUser, user]);

  const applyReferralCode = useCallback(
    async (rawCode: string) => {
      if (!user) return;
      if (firebaseUser) {
        await fsApplyReferralCode(firebaseUser.uid, user, rawCode, completedFilesCount);
        try {
          localStorage.removeItem('frogystudy_pending_ref');
        } catch {
          // ignore
        }
        return;
      }
      const code = rawCode.trim().toUpperCase();
      if (!code || code.length < 4) {
        throw new Error(language === 'en' ? 'Invalid referral code format.' : 'Format kode referral tidak valid.');
      }
      if (code === (user.referralCode || '').toUpperCase()) {
        throw new Error(
          language === 'en'
            ? 'You cannot use your own referral code.'
            : 'Tidak dapat memakai kode referral milikmu sendiri.'
        );
      }
      if (user.referredBy) {
        throw new Error(
          language === 'en'
            ? 'Referral code already claimed on this account.'
            : 'Akunmu sudah pernah mengklaim kode referral.'
        );
      }
      setUser({
        ...user,
        coins: user.coins + 150,
        streakFreezes: Math.min(5, (user.streakFreezes ?? 0) + 1),
        referredBy: code,
      });
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          const prevSaved =
            (await readEncryptedStorage<Record<string, unknown>>(
              window.localStorage,
              PREVIEW_PROFILE_KEY,
              'preview_user_data',
              user.id
            )) || {};
          await writeEncryptedStorage(
            window.localStorage,
            PREVIEW_PROFILE_KEY,
            { ...prevSaved, referredBy: code },
            'preview_user_data',
            user.id
          );
          window.localStorage.removeItem('frogystudy_pending_ref');
        } catch {
          // ignore
        }
      }
    },
    [firebaseUser, user, completedFilesCount, language]
  );

  const addReminder = useCallback(
    async (input: { title: string; courseShortname: string; dueDate: string; notes?: string }) => {
      if (firebaseUser) {
        await fsCreateReminder(firebaseUser.uid, input);
        return;
      }
      const nowIso = new Date().toISOString();
      const item: CalendarReminderItem = {
        id: makeFsId('rem'),
        userId: user?.id || 'demo_preview',
        title: input.title.trim().slice(0, 140),
        courseShortname: input.courseShortname.trim().slice(0, 40),
        dueDate: input.dueDate,
        isCompleted: false,
        notes: input.notes || '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setReminders((prev) => {
        const next = [...prev, item].sort(
          (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
        );
        if (typeof window !== 'undefined' && window.localStorage) {
          void writeEncryptedStorage(
            window.localStorage,
            PREVIEW_REMINDERS_KEY,
            next,
            'preview_user_data',
            user?.id || 'demo_preview'
          );
        }
        return next;
      });
    },
    [firebaseUser, user]
  );

  const toggleReminder = useCallback(
    async (reminderId: string, nextCompleted: boolean) => {
      if (firebaseUser) {
        await fsToggleReminder(firebaseUser.uid, reminderId, nextCompleted);
        return;
      }
      setReminders((prev) => {
        const next = prev.map((r) =>
          r.id === reminderId
            ? { ...r, isCompleted: nextCompleted, updatedAt: new Date().toISOString() }
            : r
        );
        if (typeof window !== 'undefined' && window.localStorage) {
          void writeEncryptedStorage(
            window.localStorage,
            PREVIEW_REMINDERS_KEY,
            next,
            'preview_user_data',
            user?.id || 'demo_preview'
          );
        }
        return next;
      });
    },
    [firebaseUser]
  );

  const deleteReminder = useCallback(
    async (reminderId: string) => {
      if (firebaseUser) {
        await fsDeleteReminder(firebaseUser.uid, reminderId);
        return;
      }
      setReminders((prev) => {
        const next = prev.filter((r) => r.id !== reminderId);
        if (typeof window !== 'undefined' && window.localStorage) {
          void writeEncryptedStorage(
            window.localStorage,
            PREVIEW_REMINDERS_KEY,
            next,
            'preview_user_data',
            user?.id || 'demo_preview'
          );
        }
        return next;
      });
    },
    [firebaseUser]
  );

  const createStudyRoom = useCallback(
    async (input: { name: string; subject: string; focusMinutes: number }): Promise<StudyRoom> => {
      if (firebaseUser && user) {
        return fsCreateStudyRoom(firebaseUser.uid, user, input);
      }
      const nowIso = new Date().toISOString();
      const previewRoom: StudyRoom = {
        id: makeFsId('room'),
        inviteCode: generateInviteCode(),
        name: input.name.trim(),
        subject: input.subject.trim(),
        hostUid: user?.id || 'demo_preview',
        hostName: user?.name || 'Nadia Putri',
        focusMinutes: input.focusMinutes,
        isRunning: false,
        timerEndsAt: null,
        isActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setStudyRooms((prev) => [previewRoom, ...prev]);
      return previewRoom;
    },
    [firebaseUser, user]
  );

  const joinStudyRoomByCode = useCallback(
    async (inviteCode: string): Promise<StudyRoom | null> => {
      if (firebaseUser && user) {
        return fsJoinStudyRoomByCode(firebaseUser.uid, user, inviteCode);
      }
      const norm = inviteCode.trim().toUpperCase();
      return studyRooms.find((r) => r.inviteCode.toUpperCase() === norm && r.isActive) || null;
    },
    [firebaseUser, user, studyRooms]
  );

  const joinStudyRoomById = useCallback(
    async (roomId: string, statusText = '') => {
      if (firebaseUser && user) {
        await fsJoinStudyRoomById(firebaseUser.uid, user, roomId, statusText);
      }
    },
    [firebaseUser, user]
  );

  const leaveStudyRoom = useCallback(
    async (roomId: string) => {
      if (firebaseUser) {
        await fsLeaveStudyRoom(firebaseUser.uid, roomId);
      }
    },
    [firebaseUser]
  );

  const closeStudyRoom = useCallback(
    async (roomId: string) => {
      if (firebaseUser) {
        await fsCloseStudyRoom(roomId);
        return;
      }
      setStudyRooms((prev) => prev.filter((r) => r.id !== roomId));
    },
    [firebaseUser]
  );

  const updateRoomTimer = useCallback(
    async (
      roomId: string,
      input: { focusMinutes: number; isRunning: boolean; timerEndsAt: string | null }
    ) => {
      if (firebaseUser) {
        await fsUpdateRoomTimer(roomId, input);
        return;
      }
      setStudyRooms((prev) =>
        prev.map((r) =>
          r.id === roomId
            ? {
                ...r,
                focusMinutes: input.focusMinutes,
                isRunning: input.isRunning,
                timerEndsAt: input.timerEndsAt,
                updatedAt: new Date().toISOString(),
              }
            : r
        )
      );
    },
    [firebaseUser]
  );

  const updateRoomParticipantStatus = useCallback(
    async (roomId: string, statusText: string, isFocusing: boolean) => {
      if (firebaseUser && user) {
        await fsUpdateParticipantStatus(firebaseUser.uid, user, roomId, statusText, isFocusing);
      }
    },
    [firebaseUser, user]
  );

  const sendRoomMessage = useCallback(
    async (roomId: string, text: string, kind: 'chat' | 'cheer' | 'timer' = 'chat') => {
      if (firebaseUser && user) {
        await fsSendRoomMessage(firebaseUser.uid, user.name, roomId, text, kind);
      }
    },
    [firebaseUser, user]
  );

  // --- PER-FEATURE ONBOARDING STATE (localStorage + DB/Firestore sync) ---
  const onboardingCompleted = useMemo<OnboardingCompletedMap>(() => {
    const uid = user?.id || 'demo_preview';
    const localMap = readLocalOnboarding(uid);
    return {
      ...(user?.onboardingCompleted || {}),
      ...localOnboardingOverride,
      ...localMap,
    };
  }, [user, localOnboardingOverride]);

  const markOnboardingCompleted = useCallback(
    async (featureKey: OnboardingFeatureKey) => {
      const uid = user?.id || 'demo_preview';
      const nextMap: OnboardingCompletedMap = {
        ...onboardingCompleted,
        [featureKey]: true,
      };
      writeLocalOnboarding(uid, nextMap);
      setLocalOnboardingOverride(nextMap);
      setUser((prev) => (prev ? { ...prev, onboardingCompleted: nextMap } : prev));

      if (firebaseUser) {
        try {
          await fsUpdateOnboardingCompleted(
            firebaseUser.uid,
            user?.onboardingCompleted || {},
            featureKey,
            true
          );
        } catch {
          // Local cache already saved
        }
      }
      if (firebaseUser || localBackendAvailable) {
        try {
          await apiRequest('/api/user/onboarding', {
            method: 'PATCH',
            body: JSON.stringify({ featureKey, completed: true }),
          });
        } catch {
          // Non-fatal fallback
        }
      }
    },
    [user, onboardingCompleted, firebaseUser, localBackendAvailable]
  );

  const resetFeatureOnboarding = useCallback(
    async (featureKey: OnboardingFeatureKey) => {
      const uid = user?.id || 'demo_preview';
      const nextMap: OnboardingCompletedMap = { ...onboardingCompleted };
      delete nextMap[featureKey];
      writeLocalOnboarding(uid, nextMap);
      setLocalOnboardingOverride(nextMap);
      setUser((prev) => (prev ? { ...prev, onboardingCompleted: nextMap } : prev));

      if (firebaseUser) {
        try {
          await fsUpdateOnboardingCompleted(
            firebaseUser.uid,
            user?.onboardingCompleted || {},
            featureKey,
            false
          );
        } catch {
          // ignore
        }
      }
      if (firebaseUser || localBackendAvailable) {
        try {
          await apiRequest('/api/user/onboarding', {
            method: 'PATCH',
            body: JSON.stringify({ featureKey, completed: false }),
          });
        } catch {
          // ignore
        }
      }
    },
    [user, onboardingCompleted, firebaseUser, localBackendAvailable]
  );

  // --- ATTENDANCE TRACKER CRUD (SQLite/Serverless + Firestore + Encrypted Preview Fallback) ---
  const persistPreviewAtt = useCallback(
    async (
      courses: AttendanceCourseItem[],
      records: AttendanceRecordItem[],
      schedules: AttendanceScheduleItem[] = attendanceSchedulesRef.current
    ) => {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const uid = userRef.current?.id || 'demo_preview';
      try {
        await writeEncryptedStorage(
          window.localStorage,
          PREVIEW_ATT_COURSES_KEY,
          courses,
          'preview_user_data',
          uid
        );
        await writeEncryptedStorage(
          window.localStorage,
          PREVIEW_ATT_RECORDS_KEY,
          records,
          'preview_user_data',
          uid
        );
        await writeEncryptedStorage(
          window.localStorage,
          PREVIEW_ATT_SCHEDULES_KEY,
          schedules,
          'preview_user_data',
          uid
        );
      } catch {
        // ignore storage errors
      }
    },
    []
  );

  const upsertAttendanceTrackerCourse = useCallback(
    async (input: {
      id?: string;
      moodleCourseId?: number | null;
      courseCode: string;
      courseName: string;
      sessionType: 'lecture' | 'tutorial';
      occ?: string | null;
      totalRequiredClasses: number;
      minThresholdPercent: number;
      syncSource?: 'spectrum' | 'manual';
      apiRestricted?: boolean;
      restrictionReason?: string | null;
      presentCount?: number;
      lateCount?: number;
      excusedCount?: number;
      absentCount?: number;
      lastSyncedAt?: string | null;
    }): Promise<AttendanceCourseItem> => {
      const uid = firebaseUser?.uid || userRef.current?.id || 'demo_preview';
      const nowIso = new Date().toISOString();
      const currentCourses = attendanceCoursesRef.current;

      const existing = input.id
        ? currentCourses.find((c) => c.id === input.id)
        : input.moodleCourseId != null
          ? currentCourses.find(
              (c) =>
                c.moodleCourseId === input.moodleCourseId &&
                c.sessionType === input.sessionType
            )
          : currentCourses.find(
              (c) =>
                c.courseCode.toLowerCase() === input.courseCode.trim().toLowerCase() &&
                c.sessionType === input.sessionType
            );

      let savedCourse: AttendanceCourseItem | null = null;
      if (firebaseUser || localBackendAvailable) {
        try {
          const endpoint = existing?.id || input.id
            ? `/api/lms/attendance/courses/${encodeURIComponent(existing?.id || input.id!)}`
            : '/api/lms/attendance/courses';
          const res = await apiRequest<{ course: AttendanceCourseItem }>(endpoint, {
            method: existing?.id || input.id ? 'PATCH' : 'POST',
            body: JSON.stringify(input),
          });
          savedCourse = res.course;
        } catch {
          // Continue with Firestore / local persistence
        }
      }

      const courseId = savedCourse?.id || input.id || existing?.id || makeFsId('attc');
      const finalCourse: AttendanceCourseItem = {
        id: courseId,
        userId: uid,
        moodleCourseId:
          input.moodleCourseId ?? savedCourse?.moodleCourseId ?? existing?.moodleCourseId ?? null,
        courseCode: (savedCourse?.courseCode || input.courseCode).trim().slice(0, 40),
        courseName: (savedCourse?.courseName || input.courseName).trim().slice(0, 180),
        sessionType: input.sessionType,
        occ:
          input.occ !== undefined
            ? input.occ
            : savedCourse?.occ ?? existing?.occ ?? null,
        totalRequiredClasses: Math.max(
          1,
          Math.min(60, Math.round(input.totalRequiredClasses || existing?.totalRequiredClasses || 14))
        ),
        minThresholdPercent: Math.max(
          50,
          Math.min(100, Math.round(input.minThresholdPercent || existing?.minThresholdPercent || 80))
        ),
        syncSource: input.syncSource ?? savedCourse?.syncSource ?? existing?.syncSource ?? 'manual',
        apiRestricted: input.apiRestricted ?? savedCourse?.apiRestricted ?? existing?.apiRestricted ?? false,
        restrictionReason:
          input.restrictionReason !== undefined
            ? input.restrictionReason
            : savedCourse?.restrictionReason ?? existing?.restrictionReason ?? null,
        presentCount: input.presentCount ?? savedCourse?.presentCount ?? existing?.presentCount ?? 0,
        lateCount: input.lateCount ?? savedCourse?.lateCount ?? existing?.lateCount ?? 0,
        excusedCount: input.excusedCount ?? savedCourse?.excusedCount ?? existing?.excusedCount ?? 0,
        absentCount: input.absentCount ?? savedCourse?.absentCount ?? existing?.absentCount ?? 0,
        lastSyncedAt: input.lastSyncedAt ?? savedCourse?.lastSyncedAt ?? existing?.lastSyncedAt ?? null,
        createdAt: existing?.createdAt || savedCourse?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      // Update ref & React state synchronously so immediate sequential calls never see stale closures
      const nextCourses = [finalCourse, ...currentCourses.filter((c) => c.id !== finalCourse.id)];
      attendanceCoursesRef.current = nextCourses;
      setAttendanceCourses(nextCourses);

      if (firebaseUser) {
        await fsUpsertAttendanceCourse(firebaseUser.uid, finalCourse);
      } else {
        await persistPreviewAtt(nextCourses, attendanceRecordsRef.current);
      }
      return finalCourse;
    },
    [firebaseUser, localBackendAvailable, persistPreviewAtt]
  );

  const deleteAttendanceTrackerCourse = useCallback(
    async (courseId: string) => {
      if (firebaseUser || localBackendAvailable) {
        try {
          await apiRequest(`/api/lms/attendance/courses/${encodeURIComponent(courseId)}`, {
            method: 'DELETE',
          });
        } catch {
          // ignore
        }
      }
      const courseRecs = attendanceRecordsRef.current.filter(
        (r) => r.attendanceCourseId === courseId
      );
      const nextCourses = attendanceCoursesRef.current.filter((c) => c.id !== courseId);
      const nextRecords = attendanceRecordsRef.current.filter(
        (r) => r.attendanceCourseId !== courseId
      );
      attendanceCoursesRef.current = nextCourses;
      attendanceRecordsRef.current = nextRecords;
      setAttendanceCourses(nextCourses);
      setAttendanceRecords(nextRecords);

      if (firebaseUser) {
        await fsDeleteAttendanceCourse(firebaseUser.uid, courseId, courseRecs);
        return;
      }
      await persistPreviewAtt(nextCourses, nextRecords);
    },
    [firebaseUser, localBackendAvailable, persistPreviewAtt]
  );

  const logAttendanceTrackerRecord = useCallback(
    async (input: {
      id?: string;
      attendanceCourseId: string;
      course?: AttendanceCourseItem;
      sessionDate: string;
      startTime?: string | null;
      endTime?: string | null;
      timezone?: string | null;
      scheduleId?: string | null;
      status: AttendanceStatusKey;
      note?: string;
      occ?: string | null;
      source?: 'spectrum' | 'manual';
      moodleSessionId?: number | null;
    }): Promise<AttendanceRecordItem> => {
      const course =
        input.course ||
        attendanceCoursesRef.current.find((c) => c.id === input.attendanceCourseId);
      if (!course) throw new Error('Course not found in attendance tracker.');
      const uid = firebaseUser?.uid || userRef.current?.id || 'demo_preview';
      const nowIso = new Date().toISOString();

      let serverResult: { record: AttendanceRecordItem; course: AttendanceCourseItem } | null = null;
      if (firebaseUser || localBackendAvailable) {
        try {
          serverResult = await apiRequest<{
            record: AttendanceRecordItem;
            course: AttendanceCourseItem;
          }>('/api/lms/attendance/records', {
            method: 'POST',
            body: JSON.stringify({
              ...input,
              courseCode: course.courseCode,
              sessionType: course.sessionType,
            }),
          });
        } catch {
          // Fallback cleanly
        }
      }

      const existingCourseRecs = attendanceRecordsRef.current.filter(
        (r) => r.attendanceCourseId === course.id
      );
      const recordItem: AttendanceRecordItem = serverResult?.record || {
        id: input.id && /^[a-zA-Z0-9_-]{3,128}$/.test(input.id) ? input.id : makeFsId('attr'),
        userId: uid,
        attendanceCourseId: course.id,
        courseCode: course.courseCode,
        sessionType: course.sessionType,
        occ: input.occ !== undefined ? input.occ : course.occ ?? null,
        sessionDate: input.sessionDate.slice(0, 32),
        startTime: input.startTime ? input.startTime.slice(0, 10) : null,
        endTime: input.endTime ? input.endTime.slice(0, 10) : null,
        timezone: input.timezone ? input.timezone.slice(0, 64) : null,
        scheduleId: input.scheduleId ? input.scheduleId.slice(0, 128) : null,
        status: input.status,
        note: (input.note ?? '').slice(0, 240),
        source: input.source === 'spectrum' ? 'spectrum' : 'manual',
        moodleSessionId: input.moodleSessionId ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextRecords = [
        recordItem,
        ...attendanceRecordsRef.current.filter((r) => r.id !== recordItem.id),
      ];
      const courseRecsAfter = nextRecords.filter((r) => r.attendanceCourseId === course.id);
      const updatedCourse: AttendanceCourseItem = {
        ...course,
        presentCount: courseRecsAfter.filter((r) => r.status === 'present').length,
        lateCount: courseRecsAfter.filter((r) => r.status === 'late').length,
        excusedCount: courseRecsAfter.filter((r) => r.status === 'excused').length,
        absentCount: courseRecsAfter.filter((r) => r.status === 'absent').length,
        updatedAt: nowIso,
      };
      const nextCourses = [
        updatedCourse,
        ...attendanceCoursesRef.current.filter((c) => c.id !== course.id),
      ];
      attendanceRecordsRef.current = nextRecords;
      attendanceCoursesRef.current = nextCourses;
      setAttendanceRecords(nextRecords);
      setAttendanceCourses(nextCourses);

      if (firebaseUser) {
        await fsLogAttendanceRecord(
          firebaseUser.uid,
          course,
          recordItem,
          existingCourseRecs
        );
        return recordItem;
      }

      await persistPreviewAtt(nextCourses, nextRecords);
      return recordItem;
    },
    [firebaseUser, localBackendAvailable, persistPreviewAtt]
  );

  const updateAttendanceTrackerRecord = useCallback(
    async (
      recordId: string,
      patch: {
        status?: AttendanceStatusKey;
        sessionDate?: string;
        note?: string;
        occ?: string | null;
      }
    ) => {
      const targetRec = attendanceRecordsRef.current.find((r) => r.id === recordId);
      if (!targetRec) return;
      const course = attendanceCoursesRef.current.find(
        (c) => c.id === targetRec.attendanceCourseId
      );
      if (!course) return;

      if (firebaseUser || localBackendAvailable) {
        try {
          await apiRequest(`/api/lms/attendance/records/${encodeURIComponent(recordId)}`, {
            method: 'PATCH',
            body: JSON.stringify(patch),
          });
        } catch {
          // continue
        }
      }

      const existingCourseRecs = attendanceRecordsRef.current.filter(
        (r) => r.attendanceCourseId === course.id
      );
      const nowIso = new Date().toISOString();
      const nextRecords = attendanceRecordsRef.current.map((r) =>
        r.id === recordId
          ? {
              ...r,
              status: patch.status ?? r.status,
              sessionDate: patch.sessionDate ?? r.sessionDate,
              note: patch.note !== undefined ? patch.note : r.note,
              occ: patch.occ !== undefined ? patch.occ : r.occ,
              updatedAt: nowIso,
            }
          : r
      );
      const courseRecsAfter = nextRecords.filter((r) => r.attendanceCourseId === course.id);
      const nextCourses = attendanceCoursesRef.current.map((c) =>
        c.id === course.id
          ? {
              ...c,
              presentCount: courseRecsAfter.filter((r) => r.status === 'present').length,
              lateCount: courseRecsAfter.filter((r) => r.status === 'late').length,
              excusedCount: courseRecsAfter.filter((r) => r.status === 'excused').length,
              absentCount: courseRecsAfter.filter((r) => r.status === 'absent').length,
              updatedAt: nowIso,
            }
          : c
      );
      attendanceRecordsRef.current = nextRecords;
      attendanceCoursesRef.current = nextCourses;
      setAttendanceRecords(nextRecords);
      setAttendanceCourses(nextCourses);

      if (firebaseUser) {
        await fsUpdateAttendanceRecord(
          firebaseUser.uid,
          course,
          recordId,
          patch,
          existingCourseRecs
        );
        return;
      }

      await persistPreviewAtt(nextCourses, nextRecords);
    },
    [firebaseUser, localBackendAvailable, persistPreviewAtt]
  );

  const deleteAttendanceTrackerRecord = useCallback(
    async (recordId: string) => {
      const targetRec = attendanceRecordsRef.current.find((r) => r.id === recordId);
      if (!targetRec) return;
      const course = attendanceCoursesRef.current.find(
        (c) => c.id === targetRec.attendanceCourseId
      );
      if (!course) return;

      if (firebaseUser || localBackendAvailable) {
        try {
          await apiRequest(`/api/lms/attendance/records/${encodeURIComponent(recordId)}`, {
            method: 'DELETE',
          });
        } catch {
          // ignore
        }
      }

      const existingCourseRecs = attendanceRecordsRef.current.filter(
        (r) => r.attendanceCourseId === course.id
      );
      const nextRecords = attendanceRecordsRef.current.filter((r) => r.id !== recordId);
      const courseRecsAfter = nextRecords.filter((r) => r.attendanceCourseId === course.id);
      const nextCourses = attendanceCoursesRef.current.map((c) =>
        c.id === course.id
          ? {
              ...c,
              presentCount: courseRecsAfter.filter((r) => r.status === 'present').length,
              lateCount: courseRecsAfter.filter((r) => r.status === 'late').length,
              excusedCount: courseRecsAfter.filter((r) => r.status === 'excused').length,
              absentCount: courseRecsAfter.filter((r) => r.status === 'absent').length,
              updatedAt: new Date().toISOString(),
            }
          : c
      );
      attendanceRecordsRef.current = nextRecords;
      attendanceCoursesRef.current = nextCourses;
      setAttendanceRecords(nextRecords);
      setAttendanceCourses(nextCourses);

      if (firebaseUser) {
        await fsDeleteAttendanceRecord(
          firebaseUser.uid,
          course,
          recordId,
          existingCourseRecs
        );
        return;
      }

      await persistPreviewAtt(nextCourses, nextRecords);
    },
    [firebaseUser, localBackendAvailable, persistPreviewAtt]
  );

  const applySyncedTrackerSnapshot = useCallback(
    async (courses: AttendanceCourseItem[], records: AttendanceRecordItem[]) => {
      // Merge server snapshot with existing local/Firestore courses so manual-only courses are preserved
      const incomingCourseIds = new Set(courses.map((c) => c.id));
      const mergedCourses = [
        ...courses,
        ...attendanceCoursesRef.current.filter((c) => !incomingCourseIds.has(c.id)),
      ];
      const incomingRecordIds = new Set(records.map((r) => r.id));
      const mergedRecords = [
        ...records,
        ...attendanceRecordsRef.current.filter((r) => !incomingRecordIds.has(r.id)),
      ];

      const existingCourseMap = new Map(attendanceCoursesRef.current.map((c) => [c.id, c]));
      const existingRecMap = new Map(attendanceRecordsRef.current.map((r) => [r.id, r]));

      attendanceCoursesRef.current = mergedCourses;
      attendanceRecordsRef.current = mergedRecords;
      setAttendanceCourses(mergedCourses);
      setAttendanceRecords(mergedRecords);

      if (firebaseUser) {
        for (const c of courses) {
          const prev = existingCourseMap.get(c.id);
          const changed =
            !prev ||
            prev.presentCount !== c.presentCount ||
            prev.lateCount !== c.lateCount ||
            prev.excusedCount !== c.excusedCount ||
            prev.absentCount !== c.absentCount ||
            prev.occ !== c.occ ||
            prev.apiRestricted !== c.apiRestricted ||
            prev.totalRequiredClasses !== c.totalRequiredClasses ||
            prev.lastSyncedAt !== c.lastSyncedAt;
          if (changed) {
            await fsUpsertAttendanceCourse(firebaseUser.uid, c);
          }
        }
        const recsByCourse = new Map<string, AttendanceRecordItem[]>();
        for (const r of mergedRecords) {
          const list = recsByCourse.get(r.attendanceCourseId) || [];
          list.push(r);
          recsByCourse.set(r.attendanceCourseId, list);
        }
        for (const c of courses) {
          const courseRecs = recsByCourse.get(c.id) || [];
          for (const r of records.filter((rec) => rec.attendanceCourseId === c.id)) {
            const prevR = existingRecMap.get(r.id);
            const recChanged =
              !prevR ||
              prevR.status !== r.status ||
              prevR.sessionDate !== r.sessionDate ||
              prevR.note !== r.note ||
              prevR.occ !== r.occ;
            if (recChanged) {
              await fsLogAttendanceRecord(firebaseUser.uid, c, r, courseRecs);
            }
          }
        }
        return;
      }

      await persistPreviewAtt(mergedCourses, mergedRecords);
    },
    [firebaseUser, persistPreviewAtt]
  );

  const upsertAttendanceScheduleItem = useCallback(
    async (input: {
      id?: string;
      attendanceCourseId?: string | null;
      moodleCourseId?: number | null;
      courseCode: string;
      courseName: string;
      sessionType: 'lecture' | 'tutorial';
      occ?: string | null;
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      allowEarlyMinutes?: number;
      lateAfterMinutes?: number;
      timezone?: string;
      manualOverrideAllowed?: boolean;
      isActive?: boolean;
    }): Promise<AttendanceScheduleItem> => {
      const uid = firebaseUser?.uid || userRef.current?.id || 'demo_preview';
      const nowIso = new Date().toISOString();

      let savedSchedule: AttendanceScheduleItem | null = null;
      if (firebaseUser || localBackendAvailable) {
        try {
          const res = await apiRequest<{ schedule: AttendanceScheduleItem }>(
            '/api/lms/attendance/schedules',
            {
              method: 'POST',
              body: JSON.stringify(input),
            }
          );
          savedSchedule = res.schedule;
        } catch {
          // Continue with Firestore / local persistence
        }
      }

      const scheduleId = savedSchedule?.id || input.id || makeFsId('attsch');
      const finalSchedule: AttendanceScheduleItem = savedSchedule || {
        id: scheduleId,
        userId: uid,
        attendanceCourseId: input.attendanceCourseId ?? null,
        moodleCourseId: input.moodleCourseId ?? null,
        courseCode: input.courseCode.trim().slice(0, 40),
        courseName: input.courseName.trim().slice(0, 180),
        sessionType: input.sessionType === 'tutorial' ? 'tutorial' : 'lecture',
        occ: input.occ ? input.occ.trim().slice(0, 40) : null,
        dayOfWeek: Math.max(0, Math.min(6, Math.round(input.dayOfWeek ?? 1))),
        startTime: input.startTime.trim().slice(0, 10),
        endTime: input.endTime.trim().slice(0, 10),
        allowEarlyMinutes: Math.max(0, Math.min(120, Math.round(input.allowEarlyMinutes ?? 0))),
        lateAfterMinutes: Math.max(0, Math.min(180, Math.round(input.lateAfterMinutes ?? 15))),
        timezone: (input.timezone || 'Asia/Kuala_Lumpur').trim().slice(0, 64),
        manualOverrideAllowed: input.manualOverrideAllowed !== false,
        isActive: input.isActive !== false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextSchedules = [
        finalSchedule,
        ...attendanceSchedulesRef.current.filter((s) => s.id !== finalSchedule.id),
      ].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
      attendanceSchedulesRef.current = nextSchedules;
      setAttendanceSchedules(nextSchedules);

      if (firebaseUser) {
        await fsUpsertAttendanceSchedule(firebaseUser.uid, finalSchedule);
      } else {
        await persistPreviewAtt(
          attendanceCoursesRef.current,
          attendanceRecordsRef.current,
          nextSchedules
        );
      }
      return finalSchedule;
    },
    [firebaseUser, localBackendAvailable, persistPreviewAtt]
  );

  const deleteAttendanceScheduleItem = useCallback(
    async (scheduleId: string) => {
      if (firebaseUser || localBackendAvailable) {
        try {
          await apiRequest(`/api/lms/attendance/schedules/${encodeURIComponent(scheduleId)}`, {
            method: 'DELETE',
          });
        } catch {
          // ignore
        }
      }

      const nextSchedules = attendanceSchedulesRef.current.filter((s) => s.id !== scheduleId);
      attendanceSchedulesRef.current = nextSchedules;
      setAttendanceSchedules(nextSchedules);

      if (firebaseUser) {
        await fsDeleteAttendanceSchedule(firebaseUser.uid, scheduleId);
        return;
      }
      await persistPreviewAtt(
        attendanceCoursesRef.current,
        attendanceRecordsRef.current,
        nextSchedules
      );
    },
    [firebaseUser, localBackendAvailable, persistPreviewAtt]
  );

  return (
    <AppContext.Provider
      value={{
        user,
        quests,
        folders,
        files,
        shopItems,
        leaderboard,
        townPresence,
        studyLogs,
        reminders,
        referralClaims,
        studyRooms,
        loadingUser,
        authReady,
        isFirebaseMode,
        localBackendAvailable,
        firebaseUser,
        theme,
        toggleTheme,
        language,
        setLanguage,
        toggleLanguage,
        refreshAll,
        setUser,
        syncTick,
        triggerReward,
        celebrationEvent,
        triggerCelebration,
        dismissCelebration,
        showToast,
        toast,
        dismissToast,
        authModalOpen,
        setAuthModalOpen,
        uploadModalOpen,
        setUploadModalOpen,
        missionDrawerOpen,
        setMissionDrawerOpen,
        signInWithGoogle,
        signOutFirebase,
        logoutToDemo,
        createFolder,
        deleteFolder,
        uploadStudyFile,
        createQuickNote,
        moveFileFolder,
        toggleFileComplete,
        saveFileNotes,
        deleteStudyFile,
        triggerMission,
        buyShopItem,
        equipShopItem,
        updateTownPresence,
        leaveTownPresence,
        cheerTownBuddy,
        awardArenaReward,
        exportAccountData,
        deleteAccountData,
        updateCampusProfile,
        logFocusMinutes,
        ensureReferralCode,
        applyReferralCode,
        addReminder,
        toggleReminder,
        deleteReminder,
        createStudyRoom,
        joinStudyRoomByCode,
        joinStudyRoomById,
        leaveStudyRoom,
        closeStudyRoom,
        updateRoomTimer,
        updateRoomParticipantStatus,
        sendRoomMessage,
        onboardingCompleted,
        markOnboardingCompleted,
        resetFeatureOnboarding,
        attendanceCourses,
        attendanceRecords,
        attendanceSchedules,
        upsertAttendanceTrackerCourse,
        deleteAttendanceTrackerCourse,
        logAttendanceTrackerRecord,
        updateAttendanceTrackerRecord,
        deleteAttendanceTrackerRecord,
        applySyncedTrackerSnapshot,
        upsertAttendanceScheduleItem,
        deleteAttendanceScheduleItem,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

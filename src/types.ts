export type FileStatus = 'UNREAD' | 'IN_PROGRESS' | 'COMPLETED';
export type ShopCategory = 'Hat' | 'Glasses' | 'Background' | 'Mascot' | 'Utility';
export type FrogyMood = 'happy' | 'studying' | 'celebrating' | 'reminder';

export type OnboardingFeatureKey =
  | 'dashboard'
  | 'spectrum'
  | 'attendance'
  | 'hunter'
  | 'focus'
  | 'wrapped';

export type OnboardingCompletedMap = Partial<Record<OnboardingFeatureKey, boolean>>;

export type AttendanceStatusKey = 'present' | 'late' | 'excused' | 'absent';
export type AttendanceSessionType = 'lecture' | 'tutorial';

export interface AttendanceCourseItem {
  id: string;
  userId: string;
  moodleCourseId: number | null;
  courseCode: string;
  courseName: string;
  sessionType: AttendanceSessionType;
  occ: string | null;
  totalRequiredClasses: number;
  minThresholdPercent: number;
  syncSource: 'spectrum' | 'manual';
  apiRestricted: boolean;
  restrictionReason?: string | null;
  presentCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  lastSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecordItem {
  id: string;
  userId: string;
  attendanceCourseId: string;
  courseCode: string;
  sessionType: AttendanceSessionType;
  occ: string | null;
  sessionDate: string;
  startTime?: string | null;
  endTime?: string | null;
  timezone?: string | null;
  scheduleId?: string | null;
  status: AttendanceStatusKey;
  note: string;
  source: 'spectrum' | 'manual';
  moodleSessionId?: number | null;
  createdAt: string;
  updatedAt: string;
}

export type AttendanceWindowState = 'upcoming' | 'active' | 'closed';

export interface AttendanceScheduleItem {
  id: string;
  userId: string;
  attendanceCourseId: string | null;
  moodleCourseId: number | null;
  courseCode: string;
  courseName: string;
  sessionType: AttendanceSessionType;
  occ: string | null;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  allowEarlyMinutes: number;
  lateAfterMinutes: number;
  timezone: string;
  manualOverrideAllowed: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluatedSessionWindow {
  state: AttendanceWindowState;
  effectiveStartMs: number;
  startMs: number;
  endMs: number;
  remainingToOpenMs: number;
  remainingToCloseMs: number;
  isLateWindow: boolean;
  opensAtLabel: string;
  closesAtLabel: string;
  timezone: string;
}

export interface LmsRubricCriterion {
  id: number;
  description: string;
  levelDescription?: string;
  score: number | null;
  maxScore: number | null;
  remark?: string;
}

export interface LmsCourseGroupMember {
  id: number;
  fullname: string;
  email?: string;
  profileimageurl?: string;
  roles?: string[];
}

export interface LmsCourseGroupDetail {
  courseId: number;
  courseShortname: string;
  courseFullname: string;
  groupId: number;
  name: string;
  description?: string;
  members: LmsCourseGroupMember[];
  membersRestricted?: boolean;
}

export interface LmsCalendarEventItem {
  id: number;
  title: string;
  description: string;
  eventType: string;
  moduleName: string | null;
  courseId: number | null;
  courseShortname: string;
  startAt: string;
  endAt: string | null;
  url: string | null;
  source: 'moodle_calendar' | 'assignment' | 'quiz' | 'schedule';
}

export interface LmsNotificationItem {
  id: number;
  subject: string;
  shortMessage: string;
  fullMessage: string;
  component: string;
  eventType: string;
  isRead: boolean;
  contextUrl: string | null;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  xp: number;
  coins: number;
  streakCount: number;
  streakFreezes?: number;
  longestStreak?: number;
  totalFocusMinutes?: number;
  campus?: string | null;
  classGroup?: string | null;
  referralCode?: string | null;
  referredBy?: string | null;
  referralCount?: number;
  lastActiveDate: string;
  equippedItem: string | null;
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedBackground: string | null;
  equippedMascot: string | null;
  onboardingCompleted?: OnboardingCompletedMap;
  level: number;
  xpInCurrentLevel: number;
  xpForNextLevel: number;
}

export interface FolderItem {
  id: string;
  name: string;
  color: string;
  userId: string;
  createdAt: string;
  fileCount: number;
  completedCount: number;
}

export interface StudyFile {
  id: string;
  title: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  status: FileStatus;
  notes: string;
  contentText: string;
  folderId: string | null;
  folderName?: string | null;
  folderColor?: string | null;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailyQuestItem {
  id: string;
  title: string;
  questKey: string;
  targetCount: number;
  currentCount: number;
  xpReward: number;
  coinReward: number;
  isCompleted: boolean;
  date: string;
  userId: string;
}

export interface ShopItemData {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: ShopCategory;
  price: number;
  imageUrl: string;
  owned: boolean;
  equipped: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  xp: number;
  level: number;
  streakCount: number;
  completedFiles: number;
  campus?: string | null;
  classGroup?: string | null;
  weeklyFocusMinutes?: number;
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedBackground: string | null;
  equippedMascot: string | null;
  isCurrentUser: boolean;
}

export interface StudyLogEntry {
  id: string;
  userId: string;
  date: string;
  minutes: number;
  sessions: number;
  subjectBreakdown: Record<string, number>;
  updatedAt: string;
}

export interface CalendarReminderItem {
  id: string;
  userId: string;
  title: string;
  courseShortname: string;
  dueDate: string;
  isCompleted: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralClaimItem {
  id: string;
  code: string;
  ownerUid: string;
  claimantUid: string;
  claimantName: string;
  rewardCoins: number;
  claimedAt: string;
}

export interface StudyRoom {
  id: string;
  inviteCode: string;
  name: string;
  subject: string;
  hostUid: string;
  hostName: string;
  focusMinutes: number;
  isRunning: boolean;
  timerEndsAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudyRoomParticipant {
  id: string;
  roomId: string;
  userId: string;
  name: string;
  statusText: string;
  isFocusing: boolean;
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedMascot: string | null;
  joinedAt: string;
  updatedAt: string;
  isCurrentUser?: boolean;
}

export interface StudyRoomMessage {
  id: string;
  roomId: string;
  userId: string;
  userName: string;
  text: string;
  kind: 'chat' | 'cheer' | 'timer';
  createdAt: string;
}

export interface DashboardPayload {
  user: UserProfile;
  frogyMood: FrogyMood;
  frogyMessage: string;
  dailyGoal: {
    completedToday: number;
    targetToday: number;
    percent: number;
  };
  stats: {
    totalFiles: number;
    completedFiles: number;
    inProgressFiles: number;
    totalFolders: number;
  };
  dailyQuests: DailyQuestItem[];
  recentFiles: StudyFile[];
  folders: FolderItem[];
}

export interface RewardEvent {
  xpGained: number;
  coinsGained: number;
  streakUpdated: boolean;
  newStreak: number;
  streakFreezeUsed?: boolean;
  leveledUp: boolean;
  newLevel: number;
  completedQuests: { title: string; xpReward: number; coinReward: number }[];
}

export type PaperStyle = 'blank' | 'lined' | 'grid' | 'dot';
export type InkTool = 'cursor' | 'pen' | 'highlighter' | 'eraser';

export interface InkPoint {
  x: number;
  y: number;
  p?: number;
}

export interface InkStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  width: number;
  opacity: number;
  points: InkPoint[];
}

export interface WorkspacePage {
  id: string;
  fileId: string;
  userId: string;
  target: 'note' | 'material';
  orderIndex: number;
  afterPdfPage: number;
  pdfPageNumber: number;
  paperStyle: PaperStyle;
  strokes: InkStroke[];
  updatedAt?: string;
}

export interface EditablePptxSlide {
  slideNumber: number;
  title: string;
  paragraphs: string[];
  notes: string;
  images: string[];
}

export interface PdfTextBox {
  id: string;
  pageNumber: number;
  afterPdfPage: number;
  x: number;
  y: number;
  width: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface MaterialEditDoc {
  id: string;
  fileId: string;
  userId: string;
  kind: 'docx' | 'pptx' | 'pdf' | 'text';
  docxHtml: string;
  pptxSlides: EditablePptxSlide[];
  pdfTextBoxes: PdfTextBox[];
  plainText: string;
  updatedAt?: string;
}

export type TownZoneId = 'library' | 'cafe' | 'sakura' | 'pavilion' | 'observatory';
export type TownWeather = 'morning' | 'sunset' | 'night' | 'rain';

export interface TownPresenceEntry {
  id: string;
  name: string;
  zoneId: TownZoneId;
  seatIndex: number;
  statusText: string;
  activeFileId: string | null;
  activeFileTitle: string | null;
  focusMinutes: number;
  focusEndsAt: string | null;
  isFocusing: boolean;
  mood: FrogyMood;
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedBackground: string | null;
  equippedMascot: string | null;
  cheerCount: number;
  updatedAt: string;
  isCurrentUser?: boolean;
}


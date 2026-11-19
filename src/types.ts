export type FileStatus = 'UNREAD' | 'IN_PROGRESS' | 'COMPLETED';
export type ShopCategory = 'Hat' | 'Glasses' | 'Background' | 'Mascot';
export type FrogyMood = 'happy' | 'studying' | 'celebrating' | 'reminder';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  xp: number;
  coins: number;
  streakCount: number;
  lastActiveDate: string;
  equippedItem: string | null;
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedBackground: string | null;
  equippedMascot: string | null;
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
  equippedHat: string | null;
  equippedGlasses: string | null;
  equippedBackground: string | null;
  equippedMascot: string | null;
  isCurrentUser: boolean;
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


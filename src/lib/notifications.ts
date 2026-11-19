import { LmsCachedDeadline } from './lmsSyncHelper';

const PREF_KEY = 'frogystudy_push_prefs_v1';
const SENT_KEY = 'frogystudy_sent_notifs_v1';

export interface NotificationPrefs {
  enabled: boolean;
  remind24h: boolean;
  remind6h: boolean;
  dailyStudyReminder: boolean;
}

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: false,
  remind24h: true,
  remind6h: true,
  dailyStudyReminder: true,
};

export function getNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveNotificationPrefs(next: NotificationPrefs): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestStudyNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') {
    const prefs = getNotificationPrefs();
    saveNotificationPrefs({ ...prefs, enabled: true });
    return 'granted';
  }
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    const prefs = getNotificationPrefs();
    saveNotificationPrefs({ ...prefs, enabled: true });
  }
  return result;
}

export async function showPwaNotification(
  title: string,
  body: string,
  tag?: string
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: tag || `frogystudy-${Date.now()}`,
        });
        return true;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: tag || `frogystudy-${Date.now()}`,
    });
    return true;
  } catch {
    return false;
  }
}

function getSentTagMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(SENT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function markSentTag(tag: string) {
  try {
    const map = getSentTagMap();
    map[tag] = Date.now();
    // Keep only recent 100 entries
    const entries = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 100);
    localStorage.setItem(SENT_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore
  }
}

export async function checkAndNotifyUpcomingDeadlines(
  deadlines: LmsCachedDeadline[],
  lang: 'id' | 'en'
): Promise<number> {
  const prefs = getNotificationPrefs();
  if (!prefs.enabled || getNotificationPermission() !== 'granted') return 0;

  const sent = getSentTagMap();
  const now = Date.now();
  let triggered = 0;

  for (const item of deadlines) {
    if (item.isCompleted || !item.dueDate) continue;
    const dueMs = new Date(item.dueDate).getTime();
    if (!Number.isFinite(dueMs)) continue;
    const diffHours = (dueMs - now) / (1000 * 60 * 60);
    if (diffHours < 0) continue;

    if (prefs.remind6h && diffHours <= 6) {
      const tag = `due-6h-${item.id}`;
      if (!sent[tag]) {
        const hrs = Math.max(1, Math.round(diffHours));
        const ok = await showPwaNotification(
          lang === 'en' ? `Due in ${hrs}h: ${item.title}` : `Tenggat ${hrs} jam lagi: ${item.title}`,
          `${item.courseShortname} · FrogyStudy Deadline Reminder`,
          tag
        );
        if (ok) {
          markSentTag(tag);
          triggered += 1;
        }
      }
    } else if (prefs.remind24h && diffHours <= 24) {
      const tag = `due-24h-${item.id}`;
      if (!sent[tag]) {
        const hrs = Math.round(diffHours);
        const ok = await showPwaNotification(
          lang === 'en' ? `Due tomorrow (${hrs}h): ${item.title}` : `Besok tenggat (${hrs} jam): ${item.title}`,
          `${item.courseShortname} · FrogyStudy Deadline Reminder`,
          tag
        );
        if (ok) {
          markSentTag(tag);
          triggered += 1;
        }
      }
    }
  }

  return triggered;
}

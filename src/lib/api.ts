import { auth } from './firebase';

let unauthorizedHandler: (() => void) | null = null;
let lastUnauthorizedAt = 0;

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function notifyUnauthorized(): void {
  const now = Date.now();
  if (now - lastUnauthorizedAt < 2500) return;
  lastUnauthorizedAt = now;
  unauthorizedHandler?.();
}

export async function getFreshIdToken(forceRefresh = false): Promise<string | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export function getStoredToken(): string | null {
  return null;
}

export function setStoredToken(_token: string | null): void {
  try {
    localStorage.removeItem('frogystudy_jwt_token');
  } catch {
    // Ignore storage errors
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getFreshIdToken();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (res.status === 401) {
      notifyUnauthorized();
      throw new Error('Silakan masuk terlebih dahulu.');
    }
    throw new Error('BACKEND_UNAVAILABLE');
  }

  const data = await res.json().catch(() => {
    throw new Error('BACKEND_UNAVAILABLE');
  });

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/demo')) {
      notifyUnauthorized();
    }
    throw new Error((data as { error?: string }).error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

export async function apiFetchBlob(
  path: string,
  options: RequestInit = {}
): Promise<{ blob: Blob; contentType: string; filename: string | null }> {
  const token = await getFreshIdToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/demo')) {
      notifyUnauthorized();
    }
    if (contentType.includes('application/json')) {
      const errData = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errData?.error || `Permintaan gagal (${res.status})`);
    }
    throw new Error(`Permintaan gagal (${res.status})`);
  }

  if (contentType.toLowerCase().includes('text/html')) {
    throw new Error('Respons file tidak valid.');
  }

  const disposition = res.headers.get('content-disposition') || '';
  let filename: string | null = null;
  const starMatch = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  if (starMatch?.[1]) {
    try {
      filename = decodeURIComponent(starMatch[1]);
    } catch {
      filename = starMatch[1];
    }
  } else if (plainMatch?.[1]) {
    filename = plainMatch[1];
  }

  const blob = await res.blob();
  return { blob, contentType, filename };
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeDate(iso: string, lang: 'id' | 'en' = 'id'): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return lang === 'en' ? 'Just now' : 'Baru saja';
  if (diffMin < 60) return lang === 'en' ? `${diffMin} min ago` : `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'en' ? `${diffHr} hr ago` : `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return lang === 'en' ? `${diffDay} d ago` : `${diffDay} hari lalu`;
  return new Date(iso).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

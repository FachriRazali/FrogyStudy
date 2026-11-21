import { getApp, getApps, initializeApp, App } from 'firebase-admin/app';
import { getAuth, DecodedIdToken } from 'firebase-admin/auth';

const DEFAULT_FIREBASE_PROJECT_ID = 'gen-lang-client-0203251550';

export interface VerifiedUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

export class ApiAuthError extends Error {
  statusCode: number;
  constructor(message = 'Silakan masuk terlebih dahulu.', statusCode = 401) {
    super(message);
    this.name = 'ApiAuthError';
    this.statusCode = statusCode;
  }
}

let cachedApp: App | null = null;

function cleanEnvValue(raw?: string): string {
  return (raw || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

function getFirebaseAdminApp(): App {
  if (cachedApp) return cachedApp;
  const projectId =
    cleanEnvValue(process.env.FIREBASE_PROJECT_ID) || DEFAULT_FIREBASE_PROJECT_ID;
  cachedApp = getApps().length ? getApp() : initializeApp({ projectId });
  return cachedApp;
}

function readBearerToken(req: {
  headers?: Record<string, string | string[] | undefined>;
}): string | null {
  const rawAuth = req.headers?.authorization ?? req.headers?.Authorization;
  const header = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  if (!token || token.length < 20 || token.length > 8192) return null;
  return token;
}

/**
 * Verifies a Firebase ID token cryptographically using projectId only.
 * Works both locally and on Vercel / Google-hosted Starter Tier projects with zero IAM needed.
 * Throws 401 ApiAuthError whenever the token is missing, malformed, or invalid.
 */
export async function requireUser(req: {
  headers?: Record<string, string | string[] | undefined>;
}): Promise<VerifiedUser> {
  const token = readBearerToken(req);
  if (!token) {
    throw new ApiAuthError('Silakan masuk terlebih dahulu.', 401);
  }

  let decoded: DecodedIdToken;
  try {
    const auth = getAuth(getFirebaseAdminApp());
    decoded = await auth.verifyIdToken(token);
  } catch {
    throw new ApiAuthError('Sesi masuk tidak valid atau kedaluwarsa. Silakan masuk ulang.', 401);
  }

  const uid = typeof decoded.uid === 'string' ? decoded.uid.trim() : '';
  if (!uid) {
    throw new ApiAuthError('Silakan masuk terlebih dahulu.', 401);
  }

  return {
    uid,
    email: typeof decoded.email === 'string' ? decoded.email : '',
    name:
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim().slice(0, 100)
        : typeof decoded.email === 'string' && decoded.email.includes('@')
          ? decoded.email.split('@')[0].slice(0, 100)
          : 'Pelajar AnimalStudy',
    emailVerified: Boolean(decoded.email_verified),
  };
}

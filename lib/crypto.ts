import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const ALGORITHM = 'aes-256-gcm';
const V1_PREFIX = 'v1';
const V2_PREFIX = 'v2';
const LOCAL_KEY_FILE = path.resolve(process.cwd(), 'data', '.lms-master.key');
const LEGACY_DEFAULT_SEED = 'frogystudy-local-dev-secret-2026';

let cachedMasterKey: Buffer | null = null;
let warnedFallback = false;

function getMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const raw = process.env.LMS_ENCRYPTION_KEY?.trim();
  if (raw && raw !== 'replace-with-strong-32-byte-secret-key') {
    cachedMasterKey = /^[0-9a-fA-F]{64}$/.test(raw)
      ? Buffer.from(raw, 'hex')
      : crypto.createHash('sha256').update(raw, 'utf8').digest();
    return cachedMasterKey;
  }

  const jwtSecret = process.env.JWT_SECRET?.trim();
  if (jwtSecret && jwtSecret !== 'change-me-in-production' && jwtSecret !== LEGACY_DEFAULT_SEED) {
    if (!warnedFallback) {
      warnedFallback = true;
      console.warn(
        '[FrogyStudy Crypto] LMS_ENCRYPTION_KEY belum diatur. Menurunkan kunci AES-256-GCM via HKDF dari JWT_SECRET.'
      );
    }
    cachedMasterKey = crypto.createHash('sha256').update(`lms-master:${jwtSecret}`, 'utf8').digest();
    return cachedMasterKey;
  }

  // Generate or load a CSPRNG 256-bit key in data/.lms-master.key so no static fallback string is relied upon
  try {
    if (fs.existsSync(LOCAL_KEY_FILE)) {
      const hex = fs.readFileSync(LOCAL_KEY_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        cachedMasterKey = Buffer.from(hex, 'hex');
        return cachedMasterKey;
      }
    }
    fs.mkdirSync(path.dirname(LOCAL_KEY_FILE), { recursive: true });
    const freshKey = crypto.randomBytes(32);
    fs.writeFileSync(LOCAL_KEY_FILE, freshKey.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    cachedMasterKey = freshKey;
    return cachedMasterKey;
  } catch {
    if (!warnedFallback) {
      warnedFallback = true;
      console.warn(
        '[FrogyStudy Crypto] Menggunakan kunci sementara di memori (atur LMS_ENCRYPTION_KEY di production).'
      );
    }
    cachedMasterKey = crypto.randomBytes(32);
    return cachedMasterKey;
  }
}

function derivePurposeKey(purpose: string): Buffer {
  const master = getMasterKey();
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      master,
      Buffer.from('animalstudy-hkdf-salt-v2', 'utf8'),
      Buffer.from(`animalstudy:${purpose}`, 'utf8'),
      32
    )
  );
}

function getLegacyV1Key(): Buffer {
  const raw = process.env.LMS_ENCRYPTION_KEY?.trim();
  if (!raw || raw === 'replace-with-strong-32-byte-secret-key') {
    const fallbackSeed = process.env.JWT_SECRET || LEGACY_DEFAULT_SEED;
    return crypto.createHash('sha256').update(`lms-key:${fallbackSeed}`).digest();
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptToken(plaintext: string, purpose = 'lms-token'): string {
  if (!plaintext) {
    throw new Error('Token tidak boleh kosong untuk dienkripsi.');
  }
  const key = derivePurposeKey(purpose);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(`animalstudy:${purpose}:v2`, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${V2_PREFIX}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptToken(ciphertext: string, purpose = 'lms-token'): string {
  if (!ciphertext || typeof ciphertext !== 'string') {
    throw new Error('Token terenkripsi tidak valid.');
  }
  const parts = ciphertext.split(':');
  if (parts.length !== 4) {
    throw new Error('Format token terenkripsi tidak dikenali.');
  }

  const [version, ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');

  if (version === V2_PREFIX) {
    const key = derivePurposeKey(purpose);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(Buffer.from(`animalstudy:${purpose}:v2`, 'utf8'));
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  }

  if (version === V1_PREFIX) {
    const key = getLegacyV1Key();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  }

  throw new Error('Versi enkripsi token tidak didukung.');
}

export function isEncryptedPayload(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (value.startsWith(`${V2_PREFIX}:`) || value.startsWith(`${V1_PREFIX}:`)) &&
    value.split(':').length === 4
  );
}

export function encryptSensitiveData(plaintext: string, purpose = 'app-data'): string {
  if (!plaintext) return '';
  return encryptToken(plaintext, purpose);
}

export function decryptSensitiveData(stored: string | null | undefined, purpose = 'app-data'): string {
  if (!stored || typeof stored !== 'string') return '';
  if (!isEncryptedPayload(stored)) {
    return stored;
  }
  try {
    return decryptToken(stored, purpose);
  } catch {
    return '';
  }
}

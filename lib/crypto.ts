import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const ALGORITHM = 'aes-256-gcm';
const KEY_VERSION = 1;
const LOCAL_KEY_FILE = path.resolve(process.cwd(), 'data', '.lms-master.key');

export interface EncryptedEnvelope {
  keyVersion: number;
  iv: string;
  authTag: string;
  ciphertext: string;
}

let cachedMasterKey: Buffer | null = null;
let warnedDevKey = false;

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

function getMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const raw = process.env.LMS_ENCRYPTION_KEY?.trim().replace(/^["']+|["']+$/g, '').trim();
  if (raw && raw !== 'replace-with-strong-32-byte-secret-key' && raw.length >= 16) {
    cachedMasterKey = /^[0-9a-fA-F]{64}$/.test(raw)
      ? Buffer.from(raw, 'hex')
      : crypto.createHash('sha256').update(raw, 'utf8').digest();
    return cachedMasterKey;
  }

  if (isProductionEnv()) {
    throw new Error(
      'Konfigurasi enkripsi server (LMS_ENCRYPTION_KEY) belum diatur. Hubungi administrator aplikasi.'
    );
  }

  // Non-production dev fallback: generate/persist a random 256-bit key outside source control (data/.lms-master.key is gitignored)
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
    if (!warnedDevKey) {
      warnedDevKey = true;
      console.warn(
        '[AnimalStudy Crypto] Menggunakan kunci sementara di memori untuk dev lokal (atur LMS_ENCRYPTION_KEY di production).'
      );
    }
    cachedMasterKey = crypto.randomBytes(32);
    return cachedMasterKey;
  }
}

function derivePurposeKey(purpose: string, _keyVersion = KEY_VERSION): Buffer {
  const master = getMasterKey();
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      master,
      Buffer.from('animalstudy-hkdf-salt-v2', 'utf8'),
      Buffer.from(`animalstudy:${purpose}:kv${_keyVersion}`, 'utf8'),
      32
    )
  );
}

export function encryptEnvelopeObject(plaintext: string, purpose = 'lms-token'): EncryptedEnvelope {
  if (!plaintext) {
    throw new Error('Data tidak boleh kosong untuk dienkripsi.');
  }
  const key = derivePurposeKey(purpose, KEY_VERSION);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(`animalstudy:${purpose}:kv${KEY_VERSION}`, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    keyVersion: KEY_VERSION,
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptEnvelopeObject(envelope: EncryptedEnvelope, purpose = 'lms-token'): string {
  if (
    !envelope ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.authTag !== 'string' ||
    typeof envelope.ciphertext !== 'string'
  ) {
    throw new Error('Format payload terenkripsi tidak valid.');
  }
  const kv = typeof envelope.keyVersion === 'number' ? envelope.keyVersion : KEY_VERSION;
  const key = derivePurposeKey(purpose, kv);
  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const encrypted = Buffer.from(envelope.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAAD(Buffer.from(`animalstudy:${purpose}:kv${kv}`, 'utf8'));
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function encryptToken(plaintext: string, purpose = 'lms-token'): string {
  const env = encryptEnvelopeObject(plaintext, purpose);
  return JSON.stringify(env);
}

export function decryptToken(stored: string, purpose = 'lms-token'): string {
  if (!stored || typeof stored !== 'string') {
    throw new Error('Token terenkripsi tidak valid.');
  }

  const trimmed = stored.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as EncryptedEnvelope;
      return decryptEnvelopeObject(parsed, purpose);
    } catch {
      throw new Error('Gagal mendekripsi kredensial tersimpan.');
    }
  }

  // Backward-compatible read for v2 hex colon format generated in prior sessions (no legacy static seed!)
  if (trimmed.startsWith('v2:')) {
    const parts = trimmed.split(':');
    if (parts.length !== 4) {
      throw new Error('Format token terenkripsi tidak dikenali.');
    }
    const [, ivHex, tagHex, dataHex] = parts;
    const master = getMasterKey();
    const key = Buffer.from(
      crypto.hkdfSync(
        'sha256',
        master,
        Buffer.from('animalstudy-hkdf-salt-v2', 'utf8'),
        Buffer.from(`animalstudy:${purpose}`, 'utf8'),
        32
      )
    );
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
    decipher.setAAD(Buffer.from(`animalstudy:${purpose}:v2`, 'utf8'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  }

  throw new Error('Versi enkripsi tidak didukung.');
}

export function isEncryptedPayload(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.startsWith('{') && trimmed.includes('"ciphertext"') && trimmed.includes('"authTag"')) {
    return true;
  }
  return trimmed.startsWith('v2:') && trimmed.split(':').length === 4;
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

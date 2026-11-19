import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const PREFIX = 'v1';

let warnedFallback = false;

function getEncryptionKey(): Buffer {
  const raw = process.env.LMS_ENCRYPTION_KEY?.trim();
  if (!raw || raw === 'replace-with-strong-32-byte-secret-key') {
    if (!warnedFallback) {
      warnedFallback = true;
      console.warn(
        '[FrogyStudy LMS] LMS_ENCRYPTION_KEY belum diatur. Menggunakan kunci turunan JWT_SECRET untuk mode pengembangan.'
      );
    }
    const fallbackSeed = process.env.JWT_SECRET || 'frogystudy-local-dev-secret-2026';
    return crypto.createHash('sha256').update(`lms-key:${fallbackSeed}`).digest();
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptToken(plaintext: string): string {
  if (!plaintext) {
    throw new Error('Token tidak boleh kosong untuk dienkripsi.');
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptToken(ciphertext: string): string {
  if (!ciphertext || typeof ciphertext !== 'string') {
    throw new Error('Token terenkripsi tidak valid.');
  }
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Format token terenkripsi tidak dikenali.');
  }

  const [, ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

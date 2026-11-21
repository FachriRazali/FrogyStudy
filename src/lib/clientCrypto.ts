/**
 * Client-side symmetric encryption using Web Crypto API (AES-256-GCM).
 * Protects sensitive LMS tokens, attendance passwords, study notes, and cached records
 * stored in localStorage / IndexedDB / sessionStorage with authenticated encryption.
 */

const MASTER_KEY_STORAGE_KEY = 'animalstudy_sym_mk_v1';
const ENVELOPE_PREFIX = 'enc:v1:';

let inMemoryMasterKeyHex: string | null = null;
const derivedKeyCache = new Map<string, CryptoKey>();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function getOrCreateMasterKeyHex(): string {
  if (inMemoryMasterKeyHex && /^[0-9a-f]{64}$/i.test(inMemoryMasterKeyHex)) {
    return inMemoryMasterKeyHex;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(MASTER_KEY_STORAGE_KEY);
      if (existing && /^[0-9a-f]{64}$/i.test(existing.trim())) {
        inMemoryMasterKeyHex = existing.trim();
        return inMemoryMasterKeyHex;
      }
    }
  } catch {
    // ignore storage read errors
  }

  const raw = new Uint8Array(32);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(raw);
  } else {
    for (let i = 0; i < raw.length; i++) {
      raw[i] = Math.floor(Math.random() * 256);
    }
  }

  const generatedHex = bytesToHex(raw);
  inMemoryMasterKeyHex = generatedHex;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MASTER_KEY_STORAGE_KEY, generatedHex);
    }
  } catch {
    // ignore quota / private mode errors
  }

  return generatedHex;
}

function hasSubtleCrypto(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

async function getScopedAesKey(scope: string, uid = 'default'): Promise<CryptoKey> {
  const cacheId = `${scope}::${uid}`;
  const cached = derivedKeyCache.get(cacheId);
  if (cached) return cached;

  const masterBytes = hexToBytes(getOrCreateMasterKeyHex());
  const encoder = new TextEncoder();
  const domainBytes = encoder.encode(`animalstudy:aes256gcm:v1:${scope}:${uid}:`);
  const material = new Uint8Array(domainBytes.length + masterBytes.length);
  material.set(domainBytes, 0);
  material.set(masterBytes, domainBytes.length);

  const keyDigest = await window.crypto.subtle.digest('SHA-256', material);
  const cryptoKey = await window.crypto.subtle.importKey(
    'raw',
    keyDigest,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  derivedKeyCache.set(cacheId, cryptoKey);
  return cryptoKey;
}

export function isEncryptedEnvelope(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(ENVELOPE_PREFIX);
}

export async function encryptSymmetricString(
  plaintext: string,
  scope: string,
  uid = 'default'
): Promise<string> {
  if (!hasSubtleCrypto()) {
    throw new Error('Web Crypto API AES-GCM tidak tersedia pada konteks ini.');
  }

  const key = await getScopedAesKey(scope, uid);
  const iv = new Uint8Array(12);
  window.crypto.getRandomValues(iv);

  const encoder = new TextEncoder();
  const aad = encoder.encode(`animalstudy:${scope}:v1`);
  const data = encoder.encode(plaintext);

  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    key,
    data
  );

  return `${ENVELOPE_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(encryptedBuffer))}`;
}

export async function decryptSymmetricString(
  stored: string,
  scope: string,
  uid = 'default'
): Promise<{ text: string; wasLegacyPlaintext: boolean } | null> {
  if (!stored || typeof stored !== 'string') return null;

  if (!isEncryptedEnvelope(stored)) {
    return { text: stored, wasLegacyPlaintext: true };
  }

  if (!hasSubtleCrypto()) return null;

  const rest = stored.slice(ENVELOPE_PREFIX.length);
  const sepIdx = rest.indexOf(':');
  if (sepIdx <= 0) return null;

  const ivB64 = rest.slice(0, sepIdx);
  const ctB64 = rest.slice(sepIdx + 1);
  if (!ivB64 || !ctB64) return null;

  const tryDecryptWithUid = async (candidateUid: string): Promise<string | null> => {
    try {
      const key = await getScopedAesKey(scope, candidateUid);
      const iv = base64ToBytes(ivB64);
      const ct = base64ToBytes(ctB64);
      const aad = new TextEncoder().encode(`animalstudy:${scope}:v1`);
      const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer, additionalData: aad, tagLength: 128 },
        key,
        ct.buffer as ArrayBuffer
      );
      return new TextDecoder().decode(plainBuf);
    } catch {
      return null;
    }
  };

  const direct = await tryDecryptWithUid(uid);
  if (direct !== null) {
    return { text: direct, wasLegacyPlaintext: false };
  }

  if (uid !== 'default') {
    const shared = await tryDecryptWithUid('default');
    if (shared !== null) {
      return { text: shared, wasLegacyPlaintext: false };
    }
  }

  return null;
}

export async function encryptJsonForStorage<T>(
  value: T,
  scope: string,
  uid = 'default'
): Promise<string> {
  const json = JSON.stringify(value);
  return encryptSymmetricString(json, scope, uid);
}

export async function decryptJsonFromStorage<T>(
  raw: string | null,
  scope: string,
  uid = 'default'
): Promise<{ data: T | null; wasLegacyPlaintext: boolean }> {
  if (!raw) return { data: null, wasLegacyPlaintext: false };
  try {
    const res = await decryptSymmetricString(raw, scope, uid);
    if (!res) return { data: null, wasLegacyPlaintext: false };
    const parsed = JSON.parse(res.text) as T;
    return { data: parsed, wasLegacyPlaintext: res.wasLegacyPlaintext };
  } catch {
    return { data: null, wasLegacyPlaintext: false };
  }
}

export async function writeEncryptedStorage<T>(
  storage: Storage,
  key: string,
  value: T | null,
  scope: string,
  uid = 'default'
): Promise<void> {
  try {
    if (value === null || value === undefined) {
      storage.removeItem(key);
      return;
    }
    const encrypted = await encryptJsonForStorage(value, scope, uid);
    storage.setItem(key, encrypted);
  } catch {
    // ignore storage quota / restricted access
  }
}

export async function readEncryptedStorage<T>(
  storage: Storage,
  key: string,
  scope: string,
  uid = 'default'
): Promise<T | null> {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const { data, wasLegacyPlaintext } = await decryptJsonFromStorage<T>(raw, scope, uid);
    if (data !== null && wasLegacyPlaintext) {
      // Automatically migrate legacy plaintext entry to AES-256-GCM ciphertext
      await writeEncryptedStorage(storage, key, data, scope, uid);
    }
    return data;
  } catch {
    return null;
  }
}

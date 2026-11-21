import crypto from 'crypto';
import dns from 'dns/promises';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';

process.env.VITEST = 'true';
if (!process.env.LMS_ENCRYPTION_KEY) {
  process.env.LMS_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
}

import { createApp } from '../server';
import { encryptEnvelopeObject, decryptEnvelopeObject } from '../lib/crypto';
import { assertSafeMoodleUrl, normalizeMoodleBaseUrl } from '../lib/moodle';
import { validateUploadedFile, MAX_UPLOAD_BYTES } from '../api/_lib/uploadSecurity';
import { checkRateLimit } from '../api/_lib/rateLimit';
import {
  FileNotesUpdateSchema,
  FolderCreateSchema,
  ShopBuySchema,
  parseWithSchema,
} from '../api/_lib/validate';

describe('AnimalStudy Security Hardening Suite', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  describe('1. Authentication & Zero Default-User Fallback', () => {
    const protectedEndpoints = [
      '/api/auth/me',
      '/api/files',
      '/api/folders',
      '/api/quests',
      '/api/shop',
      '/api/leaderboard',
      '/api/lms/status',
    ];

    it.each(protectedEndpoints)(
      'rejects unauthenticated GET %s with 401 and no default user leak',
      async (endpoint) => {
        const res = await request(app).get(endpoint);
        expect(res.status).toBe(401);
        expect(res.body).toEqual({
          error: 'Silakan masuk terlebih dahulu.',
          requestId: expect.any(String),
        });
        expect(JSON.stringify(res.body)).not.toContain('user_nadia_01');
      }
    );

    it('rejects malformed or invalid Bearer tokens with 401', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(res.status).toBe(401);
      expect(typeof res.body.error).toBe('string');
      expect(JSON.stringify(res.body)).not.toContain('user_nadia_01');
    });

    it('isolates public /api/demo endpoints as strictly read-only', async () => {
      const getRes = await request(app).get('/api/demo/dashboard');
      expect(getRes.status).toBe(200);
      expect(getRes.body.isDemo).toBe(true);
      expect(getRes.body.user?.email).toBe('');
      expect(JSON.stringify(getRes.body)).not.toContain('user_nadia_01');

      const postRes = await request(app).post('/api/demo/files').send({ title: 'hacked' });
      expect(postRes.status).toBe(403);

      const delRes = await request(app).delete('/api/demo/files');
      expect(delRes.status).toBe(403);
    });
  });

  describe('2. LMS Encryption (AES-256-GCM Envelope + Key Rotation)', () => {
    it('encrypts with random 12-byte IV, authTag, ciphertext, and keyVersion and decrypts cleanly', () => {
      const secretToken = 'moodle_wstoken_sample_abc123';
      const env1 = encryptEnvelopeObject(secretToken, 'lms-token');
      const env2 = encryptEnvelopeObject(secretToken, 'lms-token');

      expect(env1.keyVersion).toBe(1);
      expect(Buffer.from(env1.iv, 'base64').length).toBe(12);
      expect(env1.iv).not.toBe(env2.iv);
      expect(env1.ciphertext).not.toBe(env2.ciphertext);
      expect(decryptEnvelopeObject(env1, 'lms-token')).toBe(secretToken);
    });

    it('rejects tampered authTag or ciphertext', () => {
      const env = encryptEnvelopeObject('sensitive_token_value', 'lms-token');
      const tamperedTag = {
        ...env,
        authTag: Buffer.alloc(16, 0xff).toString('base64'),
      };
      expect(() => decryptEnvelopeObject(tamperedTag, 'lms-token')).toThrow();
    });
  });

  describe('3. Moodle SSRF Prevention', () => {
    it('blocks http://, localhost, loopback, link-local metadata, and private RFC1918 ranges', async () => {
      expect(() => normalizeMoodleBaseUrl('http://lms.kampus.ac.id')).toThrow();

      await expect(assertSafeMoodleUrl('http://lms.kampus.ac.id')).rejects.toThrow();
      await expect(assertSafeMoodleUrl('https://localhost')).rejects.toThrow();
      await expect(assertSafeMoodleUrl('https://127.0.0.1')).rejects.toThrow();
      await expect(assertSafeMoodleUrl('https://169.254.169.254/latest/meta-data/')).rejects.toThrow();
      await expect(assertSafeMoodleUrl('https://[::1]')).rejects.toThrow();
      await expect(assertSafeMoodleUrl('https://192.168.1.10')).rejects.toThrow();
      await expect(assertSafeMoodleUrl('https://10.0.0.5')).rejects.toThrow();
    });

    it('blocks DNS rebinding to private IPs and allows public HTTPS university domains', async () => {
      const lookupSpy = vi
        .spyOn(dns, 'lookup')
        .mockResolvedValueOnce([{ address: '10.20.30.40', family: 4 }] as any)
        .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as any);

      await expect(assertSafeMoodleUrl('https://rebind.evil.example')).rejects.toThrow();
      const valid = await assertSafeMoodleUrl('https://spectrum.um.edu.my');
      expect(valid.hostname).toBe('spectrum.um.edu.my');

      lookupSpy.mockRestore();
    });
  });

  describe('4. Secure File Upload Validation (Magic Bytes & Bounds)', () => {
    it('rejects HTML, SVG, JS, executables, spoofed PDF payloads, and oversized >20MB buffers', async () => {
      await expect(
        validateUploadedFile(Buffer.from('<html><script>alert(1)</script></html>'), 'payload.html', 'text/html')
      ).rejects.toThrow();

      await expect(
        validateUploadedFile(Buffer.from('<svg onload="alert(1)"></svg>'), 'icon.svg', 'image/svg+xml')
      ).rejects.toThrow();

      // Fake .pdf that actually starts with PE/DOS executable header "MZ"
      const fakeExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
      await expect(validateUploadedFile(fakeExe, 'notes.pdf', 'application/pdf')).rejects.toThrow();

      // Oversized buffer > 20MB
      const oversized = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0x25);
      await expect(validateUploadedFile(oversized, 'huge.pdf', 'application/pdf')).rejects.toThrow();
    });

    it('accepts valid PDF/PNG/Markdown and assigns randomized UUID storageKey', async () => {
      const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
      const resPdf = await validateUploadedFile(pdfBytes, '../secret/Kuliah 1.pdf', 'application/pdf');
      expect(resPdf.fileType).toBe('PDF');
      expect(resPdf.mimeType).toBe('application/pdf');
      expect(resPdf.storageKey).toMatch(/^[0-9a-f-]{36}\.pdf$/i);

      const pngBytes = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64'
      );
      const resPng = await validateUploadedFile(pngBytes, 'diagram.png', 'image/png');
      expect(resPng.fileType).toBe('IMAGE');
      expect(resPng.storageKey).toMatch(/^[0-9a-f-]{36}\.png$/i);

      const mdBytes = Buffer.from('# Ringkasan Algoritma\n- Kompleksitas O(n log n)');
      const resMd = await validateUploadedFile(mdBytes, 'ringkasan.md', 'text/markdown');
      expect(resMd.fileType).toBe('MD');
      expect(resMd.storageKey).toMatch(/^[0-9a-f-]{36}\.md$/i);
    });
  });

  describe('5. Rate Limiting & Strict Zod Input Validation', () => {
    it('enforces lmsConnect rate limit (5/hour) with Retry-After > 0', async () => {
      const testUid = `test_uid_${Date.now()}`;
      for (let i = 0; i < 5; i++) {
        const pass = await checkRateLimit('lmsConnect', testUid);
        expect(pass.allowed).toBe(true);
      }
      const blocked = await checkRateLimit('lmsConnect', testUid);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    });

    it('rejects unknown fields via strict Zod schemas and enforces 200 KB notes cap', () => {
      expect(() =>
        parseWithSchema(FolderCreateSchema, { name: 'Kalkulus', userId: 'other_user' })
      ).toThrow();

      expect(() =>
        parseWithSchema(ShopBuySchema, { itemId: 'pita-pink', coins: 99999 })
      ).toThrow();

      const oversizedNotes = 'a'.repeat(205 * 1024);
      expect(() => parseWithSchema(FileNotesUpdateSchema, { notes: oversizedNotes })).toThrow();

      const okFolder = parseWithSchema(FolderCreateSchema, { name: 'Struktur Data', color: '#2F9E6B' });
      expect(okFolder.name).toBe('Struktur Data');
    });
  });
});

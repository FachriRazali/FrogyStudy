# Kebijakan Keamanan (Security Policy) — AnimalStudy

## Pelaporan Kerentanan (Reporting a Vulnerability)
Jika Anda menemukan celah keamanan pada aplikasi **AnimalStudy**, mohon laporkan secara bertanggung jawab melalui email ke **security@animalstudy.app** (sertakan langkah reproduksi dan dampaknya). Harap tidak mempublikasikan detail kerentanan secara terbuka sebelum tim kami memvalidasi dan menambal celah tersebut.

If you discover a security issue in **AnimalStudy**, please report it responsibly to **security@animalstudy.app** with reproduction steps and impact details before public disclosure.

---

## Ringkasan Kontrol Keamanan Terpasang
1. **Autentikasi & Otorisasi**:
   - Seluruh endpoint `/api/*` privat memverifikasi Firebase ID Token (`Authorization: Bearer <token>`) menggunakan `firebase-admin` (hanya `projectId`, kompatibel dengan Google-Hosted Starter Tier tanpa billing).
   - `userId` selalu diturunkan dari token terverifikasi, bukan dari `req.body`, query, atau URL parameter.
   - Endpoint demo publik (`/api/demo*`) terisolasi penuh dalam mode baca-saja (`isDemo: true`).
2. **Aturan Firestore & Storage**:
   - `firestore.rules` dan `storage.rules` menerapkan prinsip *deny-by-default* berbasis `request.auth.uid == userId`.
   - Field ekonomi (poin/koin, XP, level, streak, item milik) dikunci terhadap manipulasi langsung dari klien.
3. **Enkripsi Token LMS & SSRF**:
   - Token Moodle LMS dienkripsi dengan **AES-256-GCM** (`LMS_ENCRYPTION_KEY` + HKDF + IV acak 12 byte + AAD + `keyVersion`) dan tidak pernah dikirim ke browser.
   - Kredensial password kampus tidak pernah disimpan (hanya diproses sesaat di memori saat pertukaran token awal).
   - URL Moodle wajib HTTPS dan lolos pemeriksaan anti-SSRF (menolak `localhost`, IP langsung, dan rentang jaringan privat).
4. **Keamanan Unggahan File & XSS**:
   - Validasi tipe file menggunakan magic bytes (`file-type`), batas maksimal 20 MB, menolak HTML/SVG/JS/executable, disimpan dengan ID acak UUID di jalur privat.
   - Render Markdown & HTML disanitasi dengan `rehype-sanitize` dan `DOMPurify`.
5. **Header Keamanan & Rate Limiting**:
   - `vercel.json` menetapkan `Content-Security-Policy-Report-Only`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, dan `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
   - Pembatasan laju permintaan per pengguna/IP (Upstash Redis dengan fallback in-memory).

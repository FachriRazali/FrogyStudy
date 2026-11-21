import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Database, Download, Lock, ShieldCheck, Trash2, Unlink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Card } from '../components/ui';

export function PrivacyPage() {
  const { language, firebaseUser, exportAccountData } = useApp();
  const isEn = language === 'en';

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={firebaseUser ? '/settings' : '/'}
          className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isEn ? 'Back' : 'Kembali'}</span>
        </Link>
        <span className="text-[12px] font-medium text-[var(--muted)]">
          {isEn ? 'Updated Nov 2026' : 'Diperbarui Nov 2026'}
        </span>
      </div>

      <Card padding="lg" className="space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-[14px] bg-[var(--green-light)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-[var(--green)]" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-[22px] sm:text-[26px] font-semibold text-[var(--ink)]">
              {isEn ? 'AnimalStudy Privacy Policy & Data Control' : 'Kebijakan Privasi & Kontrol Data AnimalStudy'}
            </h1>
            <p className="text-[14px] text-[var(--muted)] leading-relaxed">
              {isEn
                ? 'We keep your study files, notes, and campus LMS credentials private, encrypted, and strictly under your control.'
                : 'Kami menjaga file belajar, catatan, dan kredensial LMS kampusmu tetap pribadi, terenkripsi, serta sepenuhnya berada di bawah kendalimu.'}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--blue)]" />
            <span>{isEn ? '1. Data We Collect' : '1. Data yang Kami Simpan'}</span>
          </h2>
          <ul className="text-[13.5px] text-[var(--muted)] space-y-2 leading-relaxed list-disc pl-5">
            <li>
              {isEn
                ? 'Account identity (name, Google UID, email) solely to isolate and sync your personal workspace.'
                : 'Identitas akun (nama, UID Google, email) khusus untuk memisahkan dan menyinkronkan ruang belajarmu.'}
            </li>
            <li>
              {isEn
                ? 'Study materials (PDF, DOCX, PPTX, Markdown notes, ink strokes) accessible only by your verified account.'
                : 'Materi belajar (PDF, DOCX, PPTX, catatan Markdown, coretan kanvas) yang hanya dapat diakses akun terverifikasimu.'}
            </li>
            <li>
              {isEn
                ? 'Gamification progress (XP, coins, focus minutes, quests, and mascot cosmetics).'
                : 'Progres belajar & gamifikasi (XP, koin, menit fokus, misi harian, dan aksesori maskot).'}
            </li>
          </ul>
        </Card>

        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--green)]" />
            <span>{isEn ? '2. LMS & Encryption Security' : '2. Enkripsi & Koneksi LMS'}</span>
          </h2>
          <ul className="text-[13.5px] text-[var(--muted)] space-y-2 leading-relaxed list-disc pl-5">
            <li>
              {isEn
                ? 'Campus Moodle tokens are encrypted with AES-256-GCM (random 12-byte IV & keyVersion) inside HttpOnly cookies/server memory — never returned to client JavaScript.'
                : 'Token LMS Moodle dienkripsi simetris AES-256-GCM (IV acak 12-byte & keyVersion) di server/cookie HttpOnly dan tidak pernah dikembalikan ke JavaScript browser.'}
            </li>
            <li>
              {isEn
                ? 'Campus passwords are NEVER stored in databases, cookies, or logs — used once in memory only to obtain a session token.'
                : 'Kata sandi kampus TIDAK PERNAH disimpan di database, cookie, maupun log — hanya dipakai sekali di memori untuk menukar token sesi.'}
            </li>
            <li>
              {isEn
                ? 'Guest/demo mode serves isolated read-only sample data and never reads or modifies real user records.'
                : 'Mode pratinjau/demo hanya memakai data contoh baca-saja yang terpisah total dari database pengguna asli.'}
            </li>
          </ul>
        </Card>
      </div>

      <Card padding="lg" className="space-y-3">
        <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
          {isEn ? '3. Third-Party Services' : '3. Layanan Pihak Ketiga yang Digunakan'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] text-[var(--muted)]">
          <div className="p-3.5 rounded-[14px] bg-[var(--soft)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">Firebase Auth & Firestore</p>
            <p>
              {isEn
                ? 'Google sign-in verification and owner-isolated cloud sync.'
                : 'Verifikasi masuk Google serta penyimpanan cloud terisolasi per akun.'}
            </p>
          </div>
          <div className="p-3.5 rounded-[14px] bg-[var(--soft)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">Gemini AI (Server-Side)</p>
            <p>
              {isEn
                ? 'Summarizes study excerpts and generates quizzes when requested; document text is treated strictly as untrusted data.'
                : 'Merangkum materi & membuat soal kuis saat diminta; teks dokumen diproses aman lewat server.'}
            </p>
          </div>
          <div className="p-3.5 rounded-[14px] bg-[var(--soft)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">Campus Moodle LMS</p>
            <p>
              {isEn
                ? 'Connected via HTTPS-only verified university domains with SSRF protection.'
                : 'Terhubung hanya melalui HTTPS ke portal universitas terverifikasi dengan proteksi SSRF.'}
            </p>
          </div>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <h2 className="font-display text-[17px] font-semibold text-[var(--ink)]">
          {isEn ? '4. Your Data Rights & Controls' : '4. Hak Kendali Data Pengguna'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] text-[var(--muted)]">
          <div className="flex items-start gap-2.5 p-3 rounded-[14px] border border-[var(--line)]">
            <Download className="w-4 h-4 text-[var(--green)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">
                {isEn ? 'Export Anytime' : 'Ekspor Data JSON'}
              </p>
              <p className="mt-0.5">
                {isEn
                  ? 'Download a JSON archive of your profile, folders, notes, and logs.'
                  : 'Unduh seluruh profil, folder, catatan, dan riwayat aktivitasmu kapan saja.'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 p-3 rounded-[14px] border border-[var(--line)]">
            <Unlink className="w-4 h-4 text-[var(--blue)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">
                {isEn ? 'Disconnect LMS' : 'Putuskan koneksi LMS'}
              </p>
              <p className="mt-0.5">
                {isEn
                  ? 'Permanently wipe stored Moodle tokens and cookies with one click.'
                  : 'Hapus permanen token Moodle dan cookie sesi LMS kapan pun.'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 p-3 rounded-[14px] border border-[var(--line)]">
            <Trash2 className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">
                {isEn ? 'Permanent Account Deletion' : 'Hapus Akun Permanen'}
              </p>
              <p className="mt-0.5">
                {isEn
                  ? 'Delete your profile, uploaded files, and cloud collections permanently from Settings.'
                  : 'Hapus akun, materi unggahan, dan seluruh koleksi datamu dari halaman Pengaturan.'}
              </p>
            </div>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void exportAccountData()}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-[12px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isEn ? 'Export My Data (JSON)' : 'Ekspor Data Saya (JSON)'}</span>
          </button>
          <Link
            to="/settings"
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[13px] font-semibold text-[var(--ink)] transition-colors"
          >
            {isEn ? 'Open Account Settings' : 'Buka Pengaturan Akun'}
          </Link>
        </div>
      </Card>
    </div>
  );
}

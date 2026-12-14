import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Database, Download, Lock, ShieldCheck, Trash2, Unlink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LitLogo } from '../components/LitLogo';
import { ThemeLangToggle } from '../components/ThemeLangToggle';
import { Button, Card } from '../components/ui';

export function PrivacyPage() {
  const { firebaseUser, language, exportAccountData } = useApp();
  const isEn = language === 'en';

  return (
    <div className="max-w-[760px] mx-auto space-y-6 pb-14">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={firebaseUser ? '/settings' : '/'}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[13.5px] font-semibold text-[var(--ink)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isEn ? 'Back' : 'Kembali'}</span>
        </Link>
        <div className="flex items-center gap-2.5">
          <ThemeLangToggle variant="compact" />
          <LitLogo size="sm" />
        </div>
      </div>

      <Card padding="lg" className="space-y-3">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-[12px] bg-[var(--brand-50)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-[var(--brand)]" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-[24px] sm:text-[28px] font-bold text-[var(--ink)]">
              {isEn
                ? 'LIT Privacy Policy & Terms of Service'
                : 'Kebijakan Privasi & Syarat Layanan LIT'}
            </h1>
            <p className="text-[14px] text-[var(--muted)] leading-relaxed">
              {isEn
                ? 'We never store your campus password. Your courses, notes, and LMS connection belong to you and can be deleted anytime.'
                : 'Kami tidak pernah menyimpan password kampusmu. Data kuliah, catatan, dan koneksi LMS sepenuhnya milikmu dan bisa dihapus kapan saja.'}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)] flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--brand)]" />
            <span>{isEn ? '1. Data We Store' : '1. Data yang Kami Simpan'}</span>
          </h2>
          <ul className="text-[13.5px] text-[var(--muted)] space-y-2 leading-relaxed list-disc pl-5">
            <li>
              {isEn
                ? 'Google account identity (name, UID, email) to isolate and sync your personal study space.'
                : 'Identitas akun Google (nama, UID, email) untuk memisahkan dan menyinkronkan ruang belajarmu.'}
            </li>
            <li>
              {isEn
                ? 'Study materials you upload (PDF, DOCX, PPTX, images, Markdown) along with your private notes.'
                : 'Materi kuliah yang kamu unggah (PDF, DOCX, PPTX, gambar, Markdown) serta catatan pribadimu.'}
            </li>
            <li>
              {isEn
                ? 'Tasks, deadlines, focus minute logs, mascot choice (Sala/Lumi), and reminder preferences.'
                : 'Daftar tugas, tenggat waktu, log menit fokus, pilihan maskot (Sala/Lumi), dan preferensi pengingat.'}
            </li>
          </ul>
        </Card>

        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--success)]" />
            <span>{isEn ? '2. LMS Connection Security' : '2. Keamanan Koneksi LMS'}</span>
          </h2>
          <ul className="text-[13.5px] text-[var(--muted)] space-y-2 leading-relaxed list-disc pl-5">
            <li>
              {isEn ? (
                <>
                  <strong className="text-[var(--ink)]">Campus passwords are never stored</strong> in
                  our database, cookies, or server logs.
                </>
              ) : (
                <>
                  <strong className="text-[var(--ink)]">Password kampus tidak pernah disimpan</strong>{' '}
                  di database, cookie, maupun log server.
                </>
              )}
            </li>
            <li>
              {isEn
                ? 'Moodle session tokens are encrypted with AES-256-GCM on the server / HttpOnly cookie and used strictly to read courses, assignments, and schedules.'
                : 'Token sesi Moodle dienkripsi dengan AES-256-GCM di server/cookie HttpOnly dan hanya dipakai untuk membaca mata kuliah, tugas, serta jadwal.'}
            </li>
            <li>
              {isEn
                ? 'Connections are restricted to HTTPS on verified university portals with SSRF protection.'
                : 'Koneksi dibatasi hanya melalui HTTPS ke portal universitas yang valid dengan perlindungan SSRF.'}
            </li>
          </ul>
        </Card>
      </div>

      <Card padding="lg" className="space-y-3">
        <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
          {isEn
            ? '3. AI Processing & Third-Party Services'
            : '3. Pemrosesan AI & Layanan Pihak Ketiga'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] text-[var(--muted)]">
          <div className="p-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">Firebase Auth & Firestore</p>
            <p>
              {isEn
                ? 'Google sign-in verification and isolated cloud storage per user account.'
                : 'Verifikasi login Google dan penyimpanan cloud yang terisolasi per akun.'}
            </p>
          </div>
          <div className="p-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">
              {isEn ? 'AI Assistant (Ask Sala / Lumi)' : 'Asisten AI (Tanya Sala / Lumi)'}
            </p>
            <p>
              {isEn
                ? 'Summarizes materials & generates practice quizzes on request; never used to train public models.'
                : 'Merangkum materi & membuat soal latihan saat kamu minta; tidak dipakai melatih model publik.'}
            </p>
          </div>
          <div className="p-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">
              {isEn ? 'Campus LMS Portal' : 'Portal LMS Kampus'}
            </p>
            <p>
              {isEn
                ? 'Read-only access with your consent to sync deadlines and lecture materials.'
                : 'Akses baca atas persetujuanmu untuk menyinkronkan tenggat dan materi kuliah.'}
            </p>
          </div>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
          {isEn
            ? '4. Your Data Rights & Short Terms of Service'
            : '4. Hak Kendali Datamu & Syarat Layanan Singkat'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] text-[var(--muted)]">
          <div className="flex items-start gap-2.5 p-3 rounded-[12px] border border-[var(--line)]">
            <Download className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">
                {isEn ? 'Export JSON' : 'Ekspor JSON'}
              </p>
              <p className="mt-0.5">
                {isEn
                  ? 'Download a copy of your profile, folders, notes, and study history.'
                  : 'Unduh salinan profil, folder, catatan, dan riwayat belajarmu.'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 p-3 rounded-[12px] border border-[var(--line)]">
            <Unlink className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">
                {isEn ? 'Disconnect LMS' : 'Putuskan LMS'}
              </p>
              <p className="mt-0.5">
                {isEn
                  ? 'Permanently delete your Moodle token anytime from Profile.'
                  : 'Hapus token Moodle permanen kapan saja dari halaman Profil.'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 p-3 rounded-[12px] border border-[var(--line)]">
            <Trash2 className="w-4 h-4 text-[var(--urgent)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">
                {isEn ? 'Delete Account' : 'Hapus Akun'}
              </p>
              <p className="mt-0.5">
                {isEn
                  ? 'Permanently erase your entire account and study data anytime.'
                  : 'Hapus permanen seluruh akun dan data belajarmu kapan pun.'}
              </p>
            </div>
          </div>
        </div>

        <p className="text-[13px] text-[var(--muted)] leading-relaxed pt-1">
          <strong className="text-[var(--ink)]">
            {isEn ? 'Terms of Service:' : 'Syarat Layanan:'}
          </strong>{' '}
          {isEn
            ? 'LIT is a personal study assistant. You are responsible for upholding your university’s academic integrity when using AI summaries and practice quizzes. Pro / Exam Pass plans renew manually with no hidden auto-debit.'
            : 'LIT adalah alat bantu belajar pribadi. Kamu bertanggung jawab menjaga etika akademik kampusmu saat menggunakan ringkasan dan latihan AI. Langganan Pro/Pass Ujian menggunakan perpanjangan manual tanpa autodebet tersembunyi.'}
        </p>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <Button
            variant="brand"
            size="sm"
            onClick={() => void exportAccountData()}
            leftIcon={<Download className="w-4 h-4" />}
          >
            {isEn ? 'Export My Data (JSON)' : 'Ekspor Data Saya (JSON)'}
          </Button>
          <Link
            to="/settings"
            className="inline-flex items-center min-h-[44px] px-4 rounded-full border border-[var(--line)] text-[13.5px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)]"
          >
            {isEn ? 'Open Profile' : 'Buka Profil'}
          </Link>
        </div>
      </Card>
    </div>
  );
}

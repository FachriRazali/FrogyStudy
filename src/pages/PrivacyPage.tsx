import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Database, Download, Lock, ShieldCheck, Trash2, Unlink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LitLogo } from '../components/LitLogo';
import { Button, Card } from '../components/ui';

export function PrivacyPage() {
  const { firebaseUser, exportAccountData } = useApp();

  return (
    <div className="max-w-[760px] mx-auto space-y-6 pb-14">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={firebaseUser ? '/settings' : '/'}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[13.5px] font-semibold text-[var(--ink)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali</span>
        </Link>
        <LitLogo size="sm" />
      </div>

      <Card padding="lg" className="space-y-3">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-[12px] bg-[var(--brand-50)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-[var(--brand)]" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-[24px] sm:text-[28px] font-bold text-[var(--ink)]">
              Kebijakan Privasi & Syarat Layanan LIT
            </h1>
            <p className="text-[14px] text-[var(--muted)] leading-relaxed">
              Kami tidak pernah menyimpan password kampusmu. Data kuliah, catatan, dan koneksi LMS sepenuhnya milikmu dan bisa dihapus kapan saja.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)] flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--brand)]" />
            <span>1. Data yang Kami Simpan</span>
          </h2>
          <ul className="text-[13.5px] text-[var(--muted)] space-y-2 leading-relaxed list-disc pl-5">
            <li>Identitas akun Google (nama, UID, email) untuk memisahkan dan menyinkronkan ruang belajarmu.</li>
            <li>Materi kuliah yang kamu unggah (PDF, DOCX, PPTX, gambar, Markdown) serta catatan pribadimu.</li>
            <li>Daftar tugas, tenggat waktu, log menit fokus, pilihan maskot (Sala/Lumi), dan preferensi pengingat.</li>
          </ul>
        </Card>

        <Card padding="lg" className="space-y-3">
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--success)]" />
            <span>2. Keamanan Koneksi LMS</span>
          </h2>
          <ul className="text-[13.5px] text-[var(--muted)] space-y-2 leading-relaxed list-disc pl-5">
            <li>
              <strong className="text-[var(--ink)]">Password kampus tidak pernah disimpan</strong> di database, cookie, maupun log server.
            </li>
            <li>
              Token sesi Moodle dienkripsi dengan AES-256-GCM di server/cookie HttpOnly dan hanya dipakai untuk membaca mata kuliah, tugas, serta jadwal.
            </li>
            <li>
              Koneksi dibatasi hanya melalui HTTPS ke portal universitas yang valid dengan perlindungan SSRF.
            </li>
          </ul>
        </Card>
      </div>

      <Card padding="lg" className="space-y-3">
        <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
          3. Pemrosesan AI & Layanan Pihak Ketiga
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] text-[var(--muted)]">
          <div className="p-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">Firebase Auth & Firestore</p>
            <p>Verifikasi login Google dan penyimpanan cloud yang terisolasi per akun.</p>
          </div>
          <div className="p-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">Asisten AI (Tanya Sala / Lumi)</p>
            <p>Merangkum materi & membuat soal latihan saat kamu minta; tidak dipakai melatih model publik.</p>
          </div>
          <div className="p-3.5 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] space-y-1">
            <p className="font-semibold text-[var(--ink)]">Portal LMS Kampus</p>
            <p>Akses baca atas persetujuanmu untuk menyinkronkan tenggat dan materi kuliah.</p>
          </div>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
          4. Hak Kendali Datamu & Syarat Layanan Singkat
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] text-[var(--muted)]">
          <div className="flex items-start gap-2.5 p-3 rounded-[12px] border border-[var(--line)]">
            <Download className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">Ekspor JSON</p>
              <p className="mt-0.5">Unduh salinan profil, folder, catatan, dan riwayat belajarmu.</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 p-3 rounded-[12px] border border-[var(--line)]">
            <Unlink className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">Putuskan LMS</p>
              <p className="mt-0.5">Hapus token Moodle permanen kapan saja dari halaman Profil.</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 p-3 rounded-[12px] border border-[var(--line)]">
            <Trash2 className="w-4 h-4 text-[var(--urgent)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--ink)]">Hapus Akun</p>
              <p className="mt-0.5">Hapus permanen seluruh akun dan data belajarmu kapan pun.</p>
            </div>
          </div>
        </div>

        <p className="text-[13px] text-[var(--muted)] leading-relaxed pt-1">
          <strong className="text-[var(--ink)]">Syarat Layanan:</strong> LIT adalah alat bantu belajar pribadi. Kamu bertanggung jawab menjaga etika akademik kampusmu saat menggunakan ringkasan dan latihan AI. Langganan Pro/Pass Ujian menggunakan perpanjangan manual tanpa autodebet tersembunyi.
        </p>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <Button
            variant="brand"
            size="sm"
            onClick={() => void exportAccountData()}
            leftIcon={<Download className="w-4 h-4" />}
          >
            Ekspor Data Saya (JSON)
          </Button>
          <Link
            to="/settings"
            className="inline-flex items-center min-h-[44px] px-4 rounded-full border border-[var(--line)] text-[13.5px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)]"
          >
            Buka Profil
          </Link>
        </div>
      </Card>
    </div>
  );
}

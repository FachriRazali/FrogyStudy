import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { LitLogo } from '../components/LitLogo';
import { LitMascot, LitMascotKind, LitMascotMood } from '../components/mascot/LitMascot';
import { MASCOT_PROFILES } from '../lib/mascotCopy';
import { saveCampusWaitlistEntry, SUPPORTED_CAMPUSES } from '../lib/litStore';
import { LIT_PLANS } from './SubscriptionPage';
import { Button, Card } from '../components/ui';

const MOOD_OPTIONS: Array<{ id: LitMascotMood; label: string }> = [
  { id: 'happy', label: 'Santai' },
  { id: 'focus', label: 'Fokus' },
  { id: 'proud', label: 'Bangga' },
  { id: 'remind', label: 'Ingatkan' },
  { id: 'sleep', label: 'Istirahat' },
];

/**
 * LIT Landing Page (/) — 8-section full redesign strictly per PRD LIT v0.2 §6.
 * No fake user counts, no fake testimonials, no "unlimited AI" claims.
 */
export function LandingPage() {
  const navigate = useNavigate();

  // Interactive mascot preview moods
  const [salaMood, setSalaMood] = useState<LitMascotMood>('happy');
  const [lumiMood, setLumiMood] = useState<LitMascotMood>('happy');

  // Campus waitlist interest form
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistCampus, setWaitlistCampus] = useState('');
  const [waitlistSent, setWaitlistSent] = useState(false);

  const handleWaitlistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitlistEmail.trim() || !waitlistCampus.trim()) return;
    saveCampusWaitlistEntry(waitlistEmail, waitlistCampus);
    setWaitlistSent(true);
    setWaitlistEmail('');
    setWaitlistCampus('');
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* Sticky Minimal Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="max-w-[1120px] mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <Link to="/" aria-label="LIT — Learn It">
            <LitLogo size="md" showTagline />
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-[14px] font-medium text-[var(--muted)]">
            <a href="#cara-kerja" className="hover:text-[var(--ink)] transition-colors">
              Cara kerja
            </a>
            <a href="#teman-belajar" className="hover:text-[var(--ink)] transition-colors">
              Sala & Lumi
            </a>
            <a href="#kampus" className="hover:text-[var(--ink)] transition-colors">
              Kampus
            </a>
            <a href="#harga" className="hover:text-[var(--ink)] transition-colors">
              Harga
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to="/dashboard"
              className="hidden sm:inline-flex items-center min-h-[40px] px-3.5 text-[14px] font-semibold text-[var(--brand)] hover:underline"
            >
              Buka aplikasi
            </Link>
            <Button variant="brand" size="sm" onClick={() => navigate('/onboarding')}>
              Masuk
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. HERO SECTION */}
        <section className="max-w-[1120px] mx-auto px-5 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--brand)]">
                <GraduationCap className="w-4 h-4" />
                <span>Sedang diuji bersama mahasiswa Universiti Malaya</span>
              </p>

              <h1 className="font-display text-[36px] sm:text-[48px] font-bold text-[var(--ink)] leading-[1.1] tracking-[-0.025em]">
                Semua kuliahmu, satu tempat.
              </h1>

              <p className="text-[16px] sm:text-[17px] text-[var(--muted)] leading-relaxed max-w-[520px]">
                Sekali buka LIT, kamu tahu apa yang harus dikerjakan hari ini dan bisa langsung mengerjakannya — tenggat LMS, catatan materi, fokus, dan latihan dalam satu ruang tenang.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  variant="primary"
                  size="xl"
                  onClick={() => navigate('/onboarding')}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  Mulai gratis
                </Button>
                <a
                  href="#cara-kerja"
                  className="inline-flex items-center justify-center min-h-[54px] px-6 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--brand-50)] text-[15px] font-semibold text-[var(--ink)] transition-colors"
                >
                  Lihat cara kerja
                </a>
              </div>
            </div>

            {/* Interactive Hari Ini Mockup with Sala & Lumi peeking */}
            <div className="lg:col-span-6 relative">
              {/* Mascots peeking softly */}
              <div className="hidden sm:flex items-end justify-between px-6 -mb-5 relative z-10 pointer-events-none">
                <LitMascot kind="sala" mood="happy" size={62} />
                <LitMascot kind="lumi" mood="proud" size={62} />
              </div>

              <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-soft)] p-5 sm:p-6 space-y-4 relative z-20">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
                  <div>
                    <p className="font-mono text-[11.5px] text-[var(--muted)]">
                      Senin, 14 Desember
                    </p>
                    <p className="font-display text-[17px] font-bold text-[var(--ink)]">
                      Pagi, Aisyah! Ada 3 tenggat minggu ini.
                    </p>
                  </div>
                  <span className="font-mono text-[12px] font-semibold px-2.5 py-1 rounded-full bg-[var(--brand-50)] text-[var(--brand)] shrink-0">
                    SPeCTRUM ✓
                  </span>
                </div>

                {/* Hero task preview */}
                <div className="rounded-[12px] border border-[var(--brand)]/20 bg-[var(--bg)] p-4 relative overflow-hidden">
                  <div className="absolute inset-y-0 left-0 w-1 bg-[var(--action)]" />
                  <div className="pl-2 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-[var(--brand)]">
                        Kerjakan sekarang · WIA2001
                      </span>
                      <span className="font-mono font-semibold text-[var(--action-deep)] tabular-nums">
                        Besok · 23:59
                      </span>
                    </div>
                    <p className="font-display text-[17px] font-bold text-[var(--ink)]">
                      Laporan Lab 04: Algoritma Dijkstra
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--action)] text-[var(--ink-on-action)] text-[12.5px] font-semibold">
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Kerjakan
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[12.5px] font-semibold text-[var(--ink)]">
                        Tandai selesai
                      </span>
                    </div>
                  </div>
                </div>

                {/* Next deadlines mini list */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-[10px] border border-[var(--line)] p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[var(--muted)]">WIX2002</p>
                      <p className="text-[13px] font-semibold text-[var(--ink)] truncate">
                        Kuis Basis Data Bab 5
                      </p>
                    </div>
                    <span className="font-mono text-[11.5px] font-semibold text-[var(--urgent)] shrink-0">
                      5j 20m
                    </span>
                  </div>
                  <div className="rounded-[10px] border border-[var(--line)] p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[var(--muted)]">WIA2005</p>
                      <p className="text-[13px] font-semibold text-[var(--ink)] truncate">
                        Slide Presentasi UI
                      </p>
                    </div>
                    <span className="font-mono text-[11.5px] font-semibold text-[var(--brand)] shrink-0">
                      H-5
                    </span>
                  </div>
                </div>

                {/* Focus Pill preview */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-[12px]">
                  <span className="text-[var(--muted)]">Target fokus hari ini</span>
                  <span className="font-mono font-semibold text-[var(--brand)] tabular-nums">
                    32 / 50 menit
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. TIGA LANGKAH */}
        <section id="cara-kerja" className="border-t border-[var(--line)] bg-[var(--surface)]/60 py-18">
          <div className="max-w-[1120px] mx-auto px-5 space-y-10">
            <div className="max-w-xl space-y-2">
              <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
                Cara kerja
              </p>
              <h2 className="font-display text-[28px] sm:text-[32px] font-bold text-[var(--ink)]">
                Tiga langkah, kurang dari tiga menit.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  num: '01',
                  title: 'Hubungkan LMS',
                  desc: 'Sambungkan portal kampus (SPeCTRUM) dengan token sesi terenkripsi, atau impor tautan kalender iCal.',
                },
                {
                  num: '02',
                  title: 'Lihat tenggat',
                  desc: 'Semua tugas diurutkan otomatis berdasarkan kedekatan waktu — warna Crimson, Coral, atau Indigo langsung terbaca.',
                },
                {
                  num: '03',
                  title: 'Kerjakan',
                  desc: 'Klik Kerjakan untuk mulai timer fokus, buka materi dan catatan berdampingan, lalu uji ingatan lewat kuis.',
                },
              ].map((step) => (
                <Card key={step.num} padding="lg" className="space-y-3">
                  <span className="font-mono text-[13px] font-bold text-[var(--action-deep)]">
                    {step.num}
                  </span>
                  <h3 className="font-display text-[20px] font-bold text-[var(--ink)]">
                    {step.title}
                  </h3>
                  <p className="text-[14px] text-[var(--muted)] leading-relaxed">{step.desc}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* 3. PILIH TEMAN BELAJARMU (Interactive Sala & Lumi) */}
        <section id="teman-belajar" className="max-w-[1120px] mx-auto px-5 py-20 space-y-10">
          <div className="max-w-xl space-y-2">
            <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
              Teman belajarmu
            </p>
            <h2 className="font-display text-[28px] sm:text-[32px] font-bold text-[var(--ink)]">
              Pilih Sala atau Lumi — coba ganti ekspresinya.
            </h2>
            <p className="text-[14.5px] text-[var(--muted)]">
              Mereka menemani tanpa mengganggu fokusmu. Bisa diganti kapan saja di Profil, atau pilih Tampilan Minimal.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {([
              { kind: 'sala' as LitMascotKind, mood: salaMood, setMood: setSalaMood },
              { kind: 'lumi' as LitMascotKind, mood: lumiMood, setMood: setLumiMood },
            ]).map(({ kind, mood, setMood }) => {
              const meta = MASCOT_PROFILES[kind];
              return (
                <div
                  key={kind}
                  className={`rounded-[16px] border p-6 space-y-5 ${
                    kind === 'sala'
                      ? 'bg-[var(--action-50)] border-[var(--action)]/30'
                      : 'bg-[var(--brand-50)] border-[var(--brand)]/25'
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <LitMascot kind={kind} mood={mood} size={84} />
                    <div className="space-y-1">
                      <h3 className="font-display text-[22px] font-bold text-[var(--ink)]">
                        {meta.defaultName}{' '}
                        <span className="font-sans text-[14px] font-medium text-[var(--muted)]">
                          {meta.species}
                        </span>
                      </h3>
                      <p className="text-[14px] text-[var(--ink)] font-medium">{meta.tagline}</p>
                      <p className="text-[13px] text-[var(--muted)] italic pt-0.5">
                        “{meta.sampleLines[mood]}”
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {MOOD_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMood(opt.id)}
                        className={`min-h-[36px] px-3 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                          mood === opt.id
                            ? 'bg-[var(--brand)] text-white dark:text-[#13122B]'
                            : 'bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)] border border-[var(--line)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. ALAT BELAJAR (Asymmetric Bento) */}
        <section className="border-t border-[var(--line)] bg-[var(--surface)]/60 py-20">
          <div className="max-w-[1120px] mx-auto px-5 space-y-10">
            <div className="max-w-xl space-y-2">
              <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
                Alat belajar
              </p>
              <h2 className="font-display text-[28px] sm:text-[32px] font-bold text-[var(--ink)]">
                Semua yang dibutuhkan mahasiswa, tanpa tab yang menumpuk.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <Card padding="lg" className="md:col-span-7 space-y-3">
                <div className="w-10 h-10 rounded-[10px] bg-[var(--brand-50)] text-[var(--brand)] flex items-center justify-center">
                  <BookOpen className="w-5 h-5" />
                </div>
                <h3 className="font-display text-[20px] font-bold text-[var(--ink)]">
                  Pembaca & catatan berdampingan
                </h3>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                  Buka PDF, DOCX, PPTX, atau gambar kuliah di kiri, sambil menulis catatan Markdown dan coretan tinta di kanan. Tersimpan otomatis, siap dibuka lagi di halaman terakhir.
                </p>
              </Card>

              <Card padding="lg" className="md:col-span-5 space-y-3">
                <div className="w-10 h-10 rounded-[10px] bg-[var(--action-50)] text-[var(--action-deep)] flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <h3 className="font-display text-[20px] font-bold text-[var(--ink)]">
                  Fokus + Focus Pill
                </h3>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                  Timer 15, 25, atau 45 menit dengan suara latar Lofi, Hujan, atau Kafe. Tetap terlihat sebagai pill kecil saat kamu berpindah ke materi atau tugas.
                </p>
              </Card>

              <Card padding="lg" className="md:col-span-5 space-y-3">
                <div className="w-10 h-10 rounded-[10px] bg-[var(--brand-50)] text-[var(--brand)] flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <h3 className="font-display text-[20px] font-bold text-[var(--ink)]">
                  Flashcard & Kuis dari materimu
                </h3>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                  Ubah catatan atau slide kuliah menjadi kartu hafalan dan kuis singkat. Jawaban yang salah langsung mengarahkanmu ke halaman materi yang perlu diulang.
                </p>
              </Card>

              <Card padding="lg" className="md:col-span-7 space-y-3">
                <div className="w-10 h-10 rounded-[10px] bg-[var(--action-50)] text-[var(--action-deep)] flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="font-display text-[20px] font-bold text-[var(--ink)]">
                  Tanya Sala atau Lumi di dalam Pembaca
                </h3>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                  Ringkas materi panjang 1 klik, tanyakan istilah sulit, dan simpan hasil ringkasan agar bisa dibaca ulang tanpa mengurangi kuota harianmu.
                </p>
              </Card>
            </div>
          </div>
        </section>

        {/* 5. KAMPUS YANG DIDUKUNG */}
        <section id="kampus" className="max-w-[1120px] mx-auto px-5 py-20 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
                Kampus yang didukung
              </p>
              <h2 className="font-display text-[28px] sm:text-[32px] font-bold text-[var(--ink)]">
                Dimulai dari SPeCTRUM Universiti Malaya, segera meluas ke kampus Indonesia.
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {SUPPORTED_CAMPUSES.map((campus) => (
                  <div
                    key={campus.id}
                    className={`rounded-[12px] border p-3.5 flex items-start justify-between gap-2 ${
                      campus.supported
                        ? 'bg-[var(--brand-50)] border-[var(--brand)]/30'
                        : 'bg-[var(--surface)] border-[var(--line)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[var(--ink)]">{campus.name}</p>
                      <p className="font-mono text-[12px] text-[var(--muted)]">{campus.lmsName}</p>
                    </div>
                    {campus.supported ? (
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--success)] shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Teruji
                      </span>
                    ) : (
                      <span className="text-[11.5px] font-medium text-[var(--muted)] shrink-0">
                        Segera hadir
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Request Campus Form */}
            <Card padding="lg" className="lg:col-span-5 space-y-4">
              <div className="space-y-1">
                <h3 className="font-display text-[19px] font-bold text-[var(--ink)]">
                  Kampusmu belum ada?
                </h3>
                <p className="text-[13.5px] text-[var(--muted)]">
                  Kamu tetap bisa pakai LIT sekarang dengan tugas manual & impor iCal. Daftarkan kampusmu supaya jadi prioritas integrasi berikutnya.
                </p>
              </div>

              {waitlistSent ? (
                <div className="rounded-[12px] bg-[var(--success-50)] border border-[var(--success)]/25 p-4 flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-[var(--success)] shrink-0 mt-0.5" />
                  <p className="text-[13.5px] text-[var(--ink)]">
                    Terima kasih! Permintaan dukungan kampusmu sudah kami catat.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleWaitlistSubmit} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={waitlistCampus}
                    onChange={(e) => setWaitlistCampus(e.target.value)}
                    placeholder="Nama kampus & LMS (mis. UI — EMAS)"
                    className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                  />
                  <input
                    type="email"
                    required
                    value={waitlistEmail}
                    onChange={(e) => setWaitlistEmail(e.target.value)}
                    placeholder="Email kampus / pribadimu"
                    className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                  />
                  <Button variant="brand" size="md" fullWidth type="submit">
                    Ajukan kampusku
                  </Button>
                </form>
              )}
            </Card>
          </div>
        </section>

        {/* 6. HARGA (Exact 5 PRD Plans) */}
        <section id="harga" className="border-t border-[var(--line)] bg-[var(--surface)]/60 py-20">
          <div className="max-w-[1120px] mx-auto px-5 space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
                Harga jujur untuk mahasiswa
              </p>
              <h2 className="font-display text-[28px] sm:text-[32px] font-bold text-[var(--ink)]">
                Sinkronisasi LMS dan Pengingat selalu Gratis.
              </h2>
              <p className="text-[14.5px] text-[var(--muted)]">
                Upgrade hanya kalau kamu butuh AI Smart berkuota lebih besar atau Mode UTS/UAS. Bayar lewat QRIS & e-wallet tanpa autodebet.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {LIT_PLANS.map((plan) => (
                <Card
                  key={plan.id}
                  padding="lg"
                  className={`flex flex-col justify-between gap-4 ${
                    plan.highlight ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/20' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-[18px] font-bold text-[var(--ink)]">
                        {plan.name}
                      </h3>
                      {plan.badge && (
                        <span className="text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--brand-50)] text-[var(--brand)]">
                          {plan.badge}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="font-mono text-[26px] font-bold tabular-nums text-[var(--ink)]">
                        {plan.price}
                      </span>
                      <span className="text-[13px] text-[var(--muted)]">{plan.period}</span>
                    </div>
                    <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                      {plan.description}
                    </p>
                    <ul className="space-y-1.5 pt-2 border-t border-[var(--line)]">
                      {plan.features.slice(0, 4).map((f) => (
                        <li key={f} className="flex items-start gap-2 text-[12.5px] text-[var(--ink)]">
                          <Check className="w-3.5 h-3.5 text-[var(--success)] shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Button
                    variant={plan.highlight ? 'brand' : 'secondary'}
                    size="sm"
                    fullWidth
                    onClick={() => navigate(plan.id === 'gratis' ? '/onboarding' : '/langganan')}
                  >
                    {plan.id === 'gratis' ? 'Mulai gratis' : 'Lihat detail'}
                  </Button>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* 7. PRIVASI */}
        <section className="max-w-[1120px] mx-auto px-5 py-20">
          <Card padding="lg" className="border-[var(--brand)]/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="w-12 h-12 rounded-[12px] bg-[var(--brand-50)] text-[var(--brand)] flex items-center justify-center shrink-0">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-[22px] sm:text-[24px] font-bold text-[var(--ink)]">
                  Kami tidak menyimpan password kampusmu.
                </h2>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                  Koneksi LMS hanya memakai token sesi terenkripsi atas persetujuanmu. Kamu bisa memutus sambungan LMS, mengekspor data JSON, atau menghapus seluruh akunmu kapan saja.
                </p>
              </div>
            </div>
            <Link
              to="/privasi"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--brand-50)] text-[14px] font-semibold text-[var(--brand)] shrink-0 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Baca Kebijakan Privasi</span>
            </Link>
          </Card>
        </section>
      </main>

      {/* 8. FOOTER */}
      <footer className="border-t border-[var(--line)] bg-[var(--surface)] py-10">
        <div className="max-w-[1120px] mx-auto px-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <LitLogo size="sm" showTagline />
            <p className="text-[13px] text-[var(--muted)]">
              Semua kuliahmu, satu tempat. · Hubungi kami: halo@lit.app
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[13.5px] font-medium text-[var(--muted)]">
            <Link to="/onboarding" className="hover:text-[var(--ink)]">
              Mulai gratis
            </Link>
            <Link to="/langganan" className="hover:text-[var(--ink)]">
              Langganan
            </Link>
            <Link to="/privasi" className="hover:text-[var(--ink)]">
              Kebijakan Privasi
            </Link>
            <Link to="/syarat" className="hover:text-[var(--ink)]">
              Syarat Layanan
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

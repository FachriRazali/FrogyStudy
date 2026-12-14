import React, { useState } from 'react';
import { Check, QrCode, ShieldCheck, Sparkles, Users, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { Button, Card } from '../components/ui';

export interface LitPlan {
  id: string;
  name: string;
  price: string;
  period: string;
  badge?: string;
  highlight?: boolean;
  description: string;
  features: string[];
}

export const LIT_PLANS: LitPlan[] = [
  {
    id: 'gratis',
    name: 'Gratis',
    price: 'Rp0',
    period: 'selamanya',
    description: 'Semua alat inti kuliah tanpa biaya — langsung pakai dari hari pertama.',
    features: [
      'Sinkronisasi LMS kampus (SPeCTRUM) & impor iCal',
      'Pengingat tenggat H-3 & H-1 (Web)',
      'Pembaca PDF/DOCX/PPTX & catatan otomatis tersimpan',
      'Timer Fokus + Focus Pill + suara latar Lofi/Hujan/Kafe',
      'Flashcard & Kuis dari materi',
      'Asisten AI mode Fast (kuota 5 ringkasan/hari)',
    ],
  },
  {
    id: 'pro-bulanan',
    name: 'Pro bulanan',
    price: 'Rp19.000',
    period: '/bulan',
    description: 'Untuk belajar rutin dengan kuota AI Smart lebih lega & Mode UTS/UAS.',
    features: [
      'Semua fitur Gratis',
      'Asisten AI mode Smart (kuota harian lebih besar)',
      'Mode UTS/UAS & rencana belajar mundur otomatis',
      'Ringkasan tersimpan untuk semua file materi',
      'Perpanjangan manual via QRIS / e-wallet (tanpa autodebet)',
    ],
  },
  {
    id: 'pro-semester',
    name: 'Pro semester',
    price: 'Rp89.000',
    period: '/6 bulan',
    badge: 'Hemat ±22%',
    highlight: true,
    description: 'Satu pembayaran tenang untuk satu semester penuh dari minggu 1 sampai UAS.',
    features: [
      'Semua fitur Pro bulanan selama 6 bulan penuh',
      'Mode UTS & UAS untuk semua mata kuliah semester ini',
      'Prioritas dukungan integrasi LMS kampus baru',
      'Perpanjangan manual — kami ingatkan sebelum masa aktif selesai',
    ],
  },
  {
    id: 'pass-ujian',
    name: 'Pass ujian',
    price: 'Rp9.000',
    period: '/7 hari',
    badge: 'Paling fleksibel',
    description: 'Beli hanya saat minggu UTS atau UAS tanpa perlu berlangganan bulanan.',
    features: [
      'Akses penuh Mode UTS/UAS selama 7 hari',
      'Kuota AI Smart lebih besar untuk ringkas & latihan ujian',
      'Sekali bayar via QRIS / GoPay / OVO / DANA',
    ],
  },
  {
    id: 'paket-4',
    name: 'Paket 4 orang',
    price: 'Rp60.000',
    period: '/bulan',
    badge: 'Rp15.000/orang',
    description: 'Patungan dengan 3 teman kelompok belajarmu — masing-masing punya akun sendiri.',
    features: [
      '4 akun LIT Pro terpisah (data & LMS masing-masing privat)',
      'Semua fitur Pro bulanan untuk tiap anggota',
      'Cukup Rp15.000/orang per bulan',
    ],
  },
];

export const LIT_PLANS_EN: LitPlan[] = [
  {
    id: 'gratis',
    name: 'Free',
    price: 'Rp0',
    period: 'forever',
    description: 'All core university study tools at no cost — ready from day one.',
    features: [
      'Campus LMS sync (SPeCTRUM) & iCal import',
      'D-3 & D-1 deadline reminders (Web)',
      'PDF/DOCX/PPTX reader & auto-saved notes',
      'Focus Timer + Focus Pill + Lofi/Rain/Cafe ambience',
      'Flashcards & Quizzes from your materials',
      'Fast AI assistant (5 summaries/day quota)',
    ],
  },
  {
    id: 'pro-bulanan',
    name: 'Pro monthly',
    price: 'Rp19,000',
    period: '/month',
    description: 'For steady study weeks with higher Smart AI quota & Midterm/Final Exam Mode.',
    features: [
      'Everything in Free',
      'Smart AI assistant (larger daily quota)',
      'Exam Mode & automatic countdown study plans',
      'Saved summaries for all study files',
      'Manual renewal via QRIS / e-wallet (no auto-debit)',
    ],
  },
  {
    id: 'pro-semester',
    name: 'Pro semester',
    price: 'Rp89,000',
    period: '/6 months',
    badge: 'Save ~22%',
    highlight: true,
    description: 'One calm payment covering a full semester from week 1 through finals.',
    features: [
      'All Pro monthly features for 6 full months',
      'Midterm & Final Exam Mode for every course this semester',
      'Priority support for new campus LMS integrations',
      'Manual renewal — we remind you before it expires',
    ],
  },
  {
    id: 'pass-ujian',
    name: 'Exam pass',
    price: 'Rp9,000',
    period: '/7 days',
    badge: 'Most flexible',
    description: 'Grab it only during midterm or finals week without a monthly commitment.',
    features: [
      'Full Exam Mode access for 7 days',
      'Higher Smart AI quota for summaries & exam practice',
      'One-time payment via QRIS / GoPay / OVO / DANA',
    ],
  },
  {
    id: 'paket-4',
    name: '4-person bundle',
    price: 'Rp60,000',
    period: '/month',
    badge: 'Rp15,000/person',
    description: 'Split with 3 study group friends — each member keeps their own private account.',
    features: [
      '4 separate LIT Pro accounts (private data & LMS per person)',
      'All Pro monthly features for every member',
      'Only Rp15,000/person per month',
    ],
  },
];

export function getLitPlans(lang: 'id' | 'en' = 'id'): LitPlan[] {
  return lang === 'en' ? LIT_PLANS_EN : LIT_PLANS;
}

export function SubscriptionPage() {
  const { language, showToast } = useApp();
  const isEn = language === 'en';
  const plans = getLitPlans(language);
  const [selectedPlan, setSelectedPlan] = useState<LitPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'qris' | 'ewallet'>('qris');

  const handleConfirmIntent = () => {
    if (!selectedPlan) return;
    showToast(
      isEn ? `${selectedPlan.name} request saved` : `Permintaan ${selectedPlan.name} dicatat`,
      isEn
        ? 'QRIS / e-wallet checkout will open once the campus pilot wraps up.'
        : 'Pembayaran QRIS / e-wallet segera dibuka setelah fase uji coba kampus selesai.',
      'sage'
    );
    setSelectedPlan(null);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[var(--ink)]">
          {isEn ? 'LIT Subscription' : 'Langganan LIT'}
        </h1>
        <p className="text-[14.5px] text-[var(--muted)] max-w-2xl">
          {isEn ? (
            <>
              Campus LMS sync and deadline reminders are{' '}
              <strong className="text-[var(--ink)]">always Free</strong>. Choose Pro or Exam Pass
              only when you want higher Smart AI quota and Exam Mode.
            </>
          ) : (
            <>
              Sinkronisasi LMS kampus dan Pengingat tenggat{' '}
              <strong className="text-[var(--ink)]">selalu Gratis</strong>. Pilih Pro atau Pass
              Ujian hanya kalau kamu butuh kuota AI Smart lebih besar dan Mode UTS/UAS.
            </>
          )}
        </p>
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {plans.map((plan) => (
          <Card
            key={plan.id}
            padding="lg"
            className={`flex flex-col justify-between gap-5 ${
              plan.highlight ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/20' : ''
            }`}
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
                  {plan.name}
                </h2>
                {plan.badge && (
                  <span
                    className={`text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${
                      plan.highlight
                        ? 'bg-[var(--brand-50)] text-[var(--brand)]'
                        : 'bg-[var(--action-50)] text-[var(--action-deep)]'
                    }`}
                  >
                    {plan.badge}
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-1">
                <span className="font-mono text-[28px] font-bold tabular-nums text-[var(--ink)]">
                  {plan.price}
                </span>
                <span className="text-[13px] text-[var(--muted)]">{plan.period}</span>
              </div>

              <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">
                {plan.description}
              </p>

              <ul className="space-y-2 pt-2 border-t border-[var(--line)]">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2 text-[13px] text-[var(--ink)]">
                    <Check className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            {plan.id === 'gratis' ? (
              <Button variant="secondary" size="md" fullWidth disabled>
                {isEn ? 'Current active plan' : 'Paket aktif saat ini'}
              </Button>
            ) : (
              <Button
                variant={plan.highlight ? 'primary' : 'brand'}
                size="md"
                fullWidth
                onClick={() => setSelectedPlan(plan)}
              >
                {isEn ? `Choose ${plan.name}` : `Pilih ${plan.name}`}
              </Button>
            )}
          </Card>
        ))}
      </div>

      {/* Payment transparency strip */}
      <Card padding="md" className="flex flex-wrap items-center justify-between gap-4 bg-[var(--bg)]">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[var(--brand)] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-[14px] font-semibold text-[var(--ink)]">
              {isEn
                ? 'Pay via QRIS & e-wallet — no credit card, no silent auto-debit'
                : 'Bayar lewat QRIS & e-wallet — tanpa kartu kredit, tanpa autodebet diam-diam'}
            </p>
            <p className="text-[13px] text-[var(--muted)]">
              {isEn
                ? 'Renewals are manual and we remind you 3 days before your plan expires.'
                : 'Perpanjangan bersifat manual dan kami ingatkan 3 hari sebelum masa aktif berakhir.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[12px] font-mono font-semibold text-[var(--muted)]">
          <span className="px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)]">
            QRIS
          </span>
          <span className="px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)]">
            GoPay
          </span>
          <span className="px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)]">
            OVO
          </span>
          <span className="px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)]">
            DANA
          </span>
        </div>
      </Card>

      {/* Checkout Preview Sheet */}
      <AnimatePresence>
        {selectedPlan && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedPlan(null)}
              className="fixed inset-0 bg-[#1B1A3A]/45"
            />
            <motion.div
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full sm:max-w-md rounded-t-[20px] sm:rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)] space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-[20px] font-bold text-[var(--ink)]">
                    {selectedPlan.name}
                  </h2>
                  <p className="font-mono text-[15px] font-semibold text-[var(--brand)] mt-0.5 tabular-nums">
                    {selectedPlan.price} {selectedPlan.period}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlan(null)}
                  aria-label={isEn ? 'Close' : 'Tutup'}
                  className="p-2 rounded-full text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('qris')}
                  className={`p-3 rounded-[12px] border text-left cursor-pointer transition-colors ${
                    paymentMethod === 'qris'
                      ? 'border-[var(--brand)] bg-[var(--brand-50)]'
                      : 'border-[var(--line)] bg-[var(--bg)]'
                  }`}
                >
                  <QrCode className="w-4 h-4 text-[var(--brand)] mb-1" />
                  <p className="text-[13.5px] font-semibold text-[var(--ink)]">QRIS</p>
                  <p className="text-[11.5px] text-[var(--muted)]">
                    {isEn ? 'All banks & e-wallets' : 'Semua bank & e-wallet'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('ewallet')}
                  className={`p-3 rounded-[12px] border text-left cursor-pointer transition-colors ${
                    paymentMethod === 'ewallet'
                      ? 'border-[var(--brand)] bg-[var(--brand-50)]'
                      : 'border-[var(--line)] bg-[var(--bg)]'
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-[var(--brand)] mb-1" />
                  <p className="text-[13.5px] font-semibold text-[var(--ink)]">E-Wallet</p>
                  <p className="text-[11.5px] text-[var(--muted)]">GoPay, OVO, DANA</p>
                </button>
              </div>

              {selectedPlan.id === 'paket-4' && (
                <div className="rounded-[10px] bg-[var(--bg)] border border-[var(--line)] p-3 flex items-center gap-2.5 text-[12.5px] text-[var(--muted)]">
                  <Users className="w-4 h-4 text-[var(--brand)] shrink-0" />
                  <span>
                    {isEn
                      ? 'Once active, you get 3 invite links for your study group friends.'
                      : 'Setelah aktif, kamu mendapat 3 tautan undangan untuk teman kelompokmu.'}
                  </span>
                </div>
              )}

              <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
                {isEn
                  ? 'LIT is currently in campus pilot testing so no payment is charged yet. Click below to join the priority activation list.'
                  : 'Saat ini LIT masih dalam tahap uji coba kampus sehingga pembayaran belum ditagihkan. Klik tombol di bawah untuk masuk daftar prioritas aktivasi.'}
              </p>

              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setSelectedPlan(null)}>
                  {isEn ? 'Cancel' : 'Batal'}
                </Button>
                <Button variant="primary" onClick={handleConfirmIntent}>
                  {isEn ? 'Confirm choice' : 'Konfirmasi pilihan'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

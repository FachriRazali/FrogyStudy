import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  GraduationCap,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { LitMascot, LitMascotKind } from '../components/mascot/LitMascot';
import { getMascotProfile } from '../lib/mascotCopy';
import { ExamPlanItem } from '../lib/litStore';
import {
  getNotificationPermission,
  requestStudyNotificationPermission,
  showPwaNotification,
} from '../lib/notifications';
import { Button, Card, SegmentedControl } from '../components/ui';

type ProfileTab = 'profil' | 'pengingat' | 'exam';

function buildExamCountdownPlan(
  exam: ExamPlanItem,
  lang: 'id' | 'en'
): Array<{ dayLabel: string; task: string }> {
  const isEn = lang === 'en';
  const todayMs = new Date().setHours(0, 0, 0, 0);
  const examMs = new Date(exam.examDate).getTime();
  const daysLeft = Math.max(0, Math.ceil((examMs - todayMs) / (24 * 60 * 60 * 1000)));
  if (daysLeft === 0) {
    return [
      {
        dayLabel: isEn ? 'Exam Day' : 'Hari H',
        task: isEn
          ? `Review summary & rest before ${exam.examType} ${exam.courseName}.`
          : `Review ringkasan & istirahat sebelum ${exam.examType} ${exam.courseName}.`,
      },
    ];
  }
  const steps: Array<{ dayLabel: string; task: string }> = [];
  const totalDays = Math.min(daysLeft, 5);
  for (let i = totalDays; i >= 1; i--) {
    const topic =
      exam.topics.length > 0
        ? exam.topics[(totalDays - i) % exam.topics.length]
        : i === 1
          ? isEn
            ? 'Practice questions & review weak spots'
            : 'Latihan soal & review bagian sulit'
          : isEn
            ? `Summarize & reread section ${totalDays - i + 1}`
            : `Ringkas & baca ulang materi bagian ${totalDays - i + 1}`;
    steps.push({
      dayLabel: isEn ? `D-${i}` : `H-${i}`,
      task: topic,
    });
  }
  return steps;
}

/**
 * Profil, Pengingat, Mode UTS/UAS & Privasi (/settings) — PRD LIT v0.2 §5.8
 */
export function SettingsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    user,
    isFirebaseMode,
    theme,
    toggleTheme,
    language,
    setLanguage,
    setAuthModalOpen,
    showToast,
    exportAccountData,
    deleteAccountData,
  } = useApp();
  const isEn = language === 'en';
  const { prefs, updatePrefs, exams, updateExams, lmsConnected, lmsSnapshot, refreshLitState } =
    useLitWorkspace();

  const initialTab = (searchParams.get('tab') as ProfileTab) || 'profil';
  const [activeTab, setActiveTab] = useState<ProfileTab>(
    initialTab === 'pengingat' || initialTab === 'exam' ? initialTab : 'profil'
  );
  const [nickname, setNickname] = useState(prefs.mascotNickname);
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [disconnectingLms, setDisconnectingLms] = useState(false);
  const [exportingData, setExportingData] = useState(false);

  // Mode UTS/UAS form
  const [examCourse, setExamCourse] = useState('');
  const [examType, setExamType] = useState<'UTS' | 'UAS'>('UTS');
  const [examDate, setExamDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    return d.toISOString().slice(0, 10);
  });
  const [examTopicsRaw, setExamTopicsRaw] = useState('');

  // Delete account modal (accepts HAPUS or DELETE)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteWord, setDeleteWord] = useState('');
  const [deleting, setDeleting] = useState(false);

  const confirmKeyword = isEn ? 'DELETE' : 'HAPUS';
  const isDeleteWordValid =
    deleteWord.trim().toUpperCase() === 'HAPUS' || deleteWord.trim().toUpperCase() === 'DELETE';

  const handleSelectMascot = (kind: LitMascotKind) => {
    updatePrefs({ mascotKind: kind });
    const name = getMascotProfile(kind, language).defaultName;
    showToast(
      isEn ? `Study buddy switched to ${name}` : `Teman belajar diganti ke ${name}`,
      isEn ? 'Your streak and coins stay safe.' : 'Streak dan koinmu tetap aman.',
      'sage'
    );
  };

  const handleSaveNickname = (e: React.FormEvent) => {
    e.preventDefault();
    updatePrefs({ mascotNickname: nickname.trim() });
    showToast(
      isEn ? 'Nickname saved' : 'Nama panggilan disimpan',
      nickname.trim() || (isEn ? 'Reset to default name.' : 'Kembali ke nama bawaan.'),
      'sage'
    );
  };

  const handleDisconnectLms = async () => {
    if (!isFirebaseMode) {
      setAuthModalOpen(true);
      return;
    }
    setDisconnectingLms(true);
    try {
      await apiRequest('/api/lms/connection', { method: 'DELETE' });
      refreshLitState();
      showToast(
        isEn ? 'LMS disconnected' : 'Koneksi LMS diputus',
        isEn
          ? 'Your LMS session token has been permanently deleted.'
          : 'Token sesi LMS telah dihapus permanen.',
        'sage'
      );
    } catch (err: any) {
      showToast(isEn ? 'Failed to disconnect LMS' : 'Gagal memutus LMS', err?.message, 'error');
    } finally {
      setDisconnectingLms(false);
    }
  };

  const handleToggleWebNotif = async () => {
    if (!prefs.reminderPrefs.webNotifEnabled) {
      const res = await requestStudyNotificationPermission();
      setNotifPerm(res);
      if (res === 'granted') {
        updatePrefs({
          reminderPrefs: { ...prefs.reminderPrefs, webNotifEnabled: true },
        });
        await showPwaNotification(
          isEn ? 'LIT reminders enabled' : 'Pengingat LIT aktif',
          isEn
            ? 'You will receive D-3 and D-1 reminders before deadlines.'
            : 'Kamu akan menerima notifikasi H-3 dan H-1 sebelum tenggat.',
          'lit-enable-notif'
        );
        showToast(
          isEn ? 'Web notifications enabled' : 'Notifikasi Web diaktifkan',
          undefined,
          'sage'
        );
      } else {
        showToast(
          isEn ? 'Browser blocked notifications' : 'Izin notifikasi ditolak browser',
          isEn
            ? 'Allow notifications in your browser settings.'
            : 'Aktifkan izin notifikasi di pengaturan browsermu.',
          'error'
        );
      }
    } else {
      updatePrefs({
        reminderPrefs: { ...prefs.reminderPrefs, webNotifEnabled: false },
      });
    }
  };

  const handleAddExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examCourse.trim() || !examDate) return;
    const topics = examTopicsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const nextItem: ExamPlanItem = {
      id: `exam_${Date.now()}`,
      courseName: examCourse.trim(),
      examType,
      examDate,
      topics,
      createdAt: new Date().toISOString(),
    };
    updateExams([...exams, nextItem]);
    setExamCourse('');
    setExamTopicsRaw('');
    showToast(
      isEn ? 'Exam schedule added' : 'Jadwal ujian ditambahkan',
      isEn
        ? 'Your daily countdown study plan now appears on Today.'
        : 'Rencana belajar harian muncul di Hari Ini.',
      'sage'
    );
  };

  const handleRemoveExam = (id: string) => {
    updateExams(exams.filter((e) => e.id !== id));
  };

  const handleExport = async () => {
    setExportingData(true);
    try {
      await exportAccountData();
    } finally {
      setExportingData(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDeleteWordValid) return;
    setDeleting(true);
    try {
      await deleteAccountData();
      setDeleteModalOpen(false);
      setDeleteWord('');
      navigate('/');
    } catch (err: any) {
      showToast(isEn ? 'Failed to delete account' : 'Gagal menghapus akun', err?.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const sortedExams = useMemo(
    () => [...exams].sort((a, b) => a.examDate.localeCompare(b.examDate)),
    [exams]
  );

  return (
    <div className="space-y-6">
      {/* Header + Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold text-[var(--ink)]">
            {isEn ? 'Profile' : 'Profil'}
          </h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-0.5">
            {isEn
              ? 'Manage your study buddy, LMS connection, reminders, Exam Mode, appearance, and privacy.'
              : 'Atur teman belajar, koneksi LMS, pengingat tenggat, Mode UTS/UAS, dan privasi datamu.'}
          </p>
        </div>

        <SegmentedControl<ProfileTab>
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel={isEn ? 'Profile sections' : 'Bagian Profil'}
          options={[
            { value: 'profil', label: isEn ? 'General' : 'Umum' },
            { value: 'pengingat', label: isEn ? 'Reminders' : 'Pengingat' },
            { value: 'exam', label: isEn ? 'Exam Mode' : 'Mode Ujian' },
          ]}
        />
      </div>

      {/* TAB 1: UMUM (Teman belajar, LMS, Tampilan, Privasi & Hapus Akun) */}
      {activeTab === 'profil' && (
        <div className="space-y-5">
          {/* Mascot Switcher + Nickname + Minimal Mode */}
          <Card padding="lg" className="space-y-5">
            <div className="space-y-1">
              <h2 className="font-display text-[18px] font-bold text-[var(--ink)]">
                {isEn ? 'Your study buddy' : 'Teman belajarmu'}
              </h2>
              <p className="text-[13.5px] text-[var(--muted)]">
                {isEn
                  ? 'Switch between Sala and Lumi anytime without losing your streak or coins.'
                  : 'Ganti kapan saja antara Sala dan Lumi tanpa kehilangan streak maupun koinmu.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['sala', 'lumi'] as LitMascotKind[]).map((kind) => {
                const meta = getMascotProfile(kind, language);
                const active = prefs.mascotKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => handleSelectMascot(kind)}
                    className={`text-left rounded-[12px] p-4 border-2 transition-all flex items-center gap-3.5 cursor-pointer ${
                      kind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
                    } ${
                      active
                        ? kind === 'sala'
                          ? 'border-[var(--action)]'
                          : 'border-[var(--brand)]'
                        : 'border-transparent hover:border-[var(--line)]'
                    }`}
                  >
                    <LitMascot kind={kind} mood={active ? 'proud' : 'happy'} size={54} />
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-[16px] font-bold text-[var(--ink)]">
                        {meta.defaultName} {meta.species}
                      </p>
                      <p className="text-[12.5px] text-[var(--muted)] mt-0.5">{meta.tagline}</p>
                    </div>
                    {active && <Check className="w-5 h-5 text-[var(--brand)] shrink-0" />}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSaveNickname} className="flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[12.5px] font-semibold text-[var(--ink)] mb-1">
                  {isEn ? 'Nickname (optional)' : 'Nama panggilan (opsional)'}
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={getMascotProfile(prefs.mascotKind, language).defaultName}
                  className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                />
              </div>
              <Button variant="secondary" type="submit">
                {isEn ? 'Save name' : 'Simpan nama'}
              </Button>
            </form>

            {/* Minimal Mode Toggle */}
            <div className="pt-4 border-t border-[var(--line)] flex items-center justify-between gap-4">
              <div>
                <p className="text-[14px] font-semibold text-[var(--ink)]">
                  {isEn ? 'Minimal view' : 'Tampilan minimal'}
                </p>
                <p className="text-[13px] text-[var(--muted)]">
                  {isEn
                    ? 'Shrink the mascot size for an extra-compact, distraction-free workspace.'
                    : 'Perkecil ukuran maskot agar tampilan lebih ringkas dan tenang.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.minimalMode}
                onClick={() => updatePrefs({ minimalMode: !prefs.minimalMode })}
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                  prefs.minimalMode ? 'bg-[var(--brand)]' : 'bg-[var(--line)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                    prefs.minimalMode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </Card>

          {/* LMS Connection Status */}
          <Card padding="lg" className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-[18px] font-bold text-[var(--ink)] flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-[var(--brand)]" />
                  <span>{isEn ? 'Campus & LMS' : 'Kampus & LMS'}</span>
                </h2>
                <p className="text-[13.5px] text-[var(--muted)]">
                  {lmsConnected
                    ? `${isEn ? 'Connected to' : 'Terhubung ke'} ${
                        lmsSnapshot?.universityName || 'SPeCTRUM'
                      }${
                        lmsSnapshot?.lastSyncedAt
                          ? ` · ${isEn ? 'Last synced' : 'Terakhir sinkron'} ${new Date(
                              lmsSnapshot.lastSyncedAt
                            ).toLocaleString(isEn ? 'en-US' : 'id-ID', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ''
                      }`
                    : isEn
                      ? 'Not connected to a campus LMS portal yet.'
                      : 'Belum terhubung ke portal LMS kampus.'}
                </p>
              </div>
              {lmsConnected && (
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--success)]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isEn ? 'Active' : 'Aktif'}</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="brand" size="sm" onClick={() => navigate('/integrations/lms')}>
                {lmsConnected
                  ? isEn
                    ? 'Manage & Sync LMS'
                    : 'Kelola & Sinkron LMS'
                  : isEn
                    ? 'Connect LMS'
                    : 'Hubungkan LMS'}
              </Button>
              {lmsConnected && (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={disconnectingLms}
                  onClick={() => void handleDisconnectLms()}
                  leftIcon={<Unlink className="w-4 h-4" />}
                >
                  {disconnectingLms
                    ? isEn
                      ? 'Disconnecting...'
                      : 'Memutus...'
                    : isEn
                      ? 'Disconnect'
                      : 'Putuskan sambungan'}
                </Button>
              )}
            </div>
          </Card>

          {/* Theme & Language */}
          <Card padding="lg" className="space-y-4">
            <h2 className="font-display text-[18px] font-bold text-[var(--ink)]">
              {isEn ? 'Appearance & Language' : 'Tampilan & Bahasa'}
            </h2>
            <div className="flex flex-wrap items-center justify-between gap-3 py-1">
              <div>
                <p className="text-[14px] font-semibold text-[var(--ink)]">
                  {isEn ? 'Color theme' : 'Tema warna'}
                </p>
                <p className="text-[13px] text-[var(--muted)]">
                  {isEn
                    ? 'Choose Warm Paper (Light) or Night mode (Dark).'
                    : 'Pilih kertas hangat (Terang) atau mode malam (Gelap).'}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={toggleTheme}
                leftIcon={
                  theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />
                }
              >
                {theme === 'light'
                  ? isEn
                    ? 'Switch to Dark'
                    : 'Beralih ke Gelap'
                  : isEn
                    ? 'Switch to Light'
                    : 'Beralih ke Terang'}
              </Button>
            </div>

            <div className="pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-semibold text-[var(--ink)]">
                  {isEn ? 'Interface language' : 'Bahasa antarmuka'}
                </p>
                <p className="text-[13px] text-[var(--muted)]">
                  {isEn
                    ? 'Switch smoothly between Bahasa Indonesia and English anytime.'
                    : 'Beralih cepat antara Bahasa Indonesia dan English kapan saja.'}
                </p>
              </div>
              <SegmentedControl<'id' | 'en'>
                size="sm"
                value={language}
                onChange={setLanguage}
                ariaLabel={isEn ? 'Choose language' : 'Pilih bahasa'}
                options={[
                  { value: 'id', label: 'Indonesia' },
                  { value: 'en', label: 'English' },
                ]}
              />
            </div>
          </Card>

          {/* Privacy, Export, & Delete Account */}
          <Card padding="lg" className="space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-[18px] font-bold text-[var(--ink)] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[var(--brand)]" />
                <span>{isEn ? 'Data & Privacy' : 'Data & Privasi'}</span>
              </h2>
              <p className="text-[13.5px] text-[var(--muted)]">
                {isEn ? 'Account: ' : 'Akun: '}
                <strong className="text-[var(--ink)]">
                  {user?.name || (isEn ? 'LIT Guest' : 'Tamu LIT')}
                </strong>
                {user?.email ? ` (${user.email})` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={exportingData}
                onClick={() => void handleExport()}
                leftIcon={<Download className="w-4 h-4" />}
              >
                {exportingData
                  ? isEn
                    ? 'Exporting...'
                    : 'Mengekspor...'
                  : isEn
                    ? 'Export data (JSON)'
                    : 'Ekspor data (JSON)'}
              </Button>
              <Link
                to="/privasi"
                className="inline-flex items-center min-h-[44px] px-4 rounded-full border border-[var(--line)] text-[13.5px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)]"
              >
                {isEn ? 'Privacy Policy' : 'Kebijakan Privasi'}
              </Link>
              <Link
                to="/syarat"
                className="inline-flex items-center min-h-[44px] px-4 rounded-full border border-[var(--line)] text-[13.5px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)]"
              >
                {isEn ? 'Terms of Service' : 'Syarat Layanan'}
              </Link>
            </div>

            <div className="pt-4 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-semibold text-[var(--urgent)]">
                  {isEn ? 'Delete account & all data' : 'Hapus akun & semua data'}
                </p>
                <p className="text-[13px] text-[var(--muted)]">
                  {isEn
                    ? 'Permanently removes your profile, materials, notes, and LMS tokens from LIT.'
                    : 'Menghapus permanen profil, materi, catatan, dan token LMS dari LIT.'}
                </p>
              </div>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDeleteModalOpen(true)}
                leftIcon={<Trash2 className="w-4 h-4" />}
              >
                {isEn ? 'Delete account & all data' : 'Hapus akun & semua data'}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: PENGINGAT (P1, ALWAYS GRATIS) */}
      {activeTab === 'pengingat' && (
        <Card padding="lg" className="space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-[var(--brand)]" />
              <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
                {isEn ? 'Deadline reminders' : 'Pengingat tenggat'}
              </h2>
              <span className="text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--success-50)] text-[var(--success)]">
                {isEn ? 'Always Free' : 'Selalu Gratis'}
              </span>
            </div>
            <p className="text-[13.5px] text-[var(--muted)]">
              {isEn
                ? 'Choose when you want to be nudged before LMS or manual tasks are due.'
                : 'Atur kapan kamu mau diingatkan sebelum tugas dari LMS maupun manual jatuh tempo.'}
            </p>
          </div>

          <div className="divide-y divide-[var(--line)]">
            <ToggleRow
              title={isEn ? 'D-3 reminder (3 days before due)' : 'Pengingat H-3 (3 hari sebelum tenggat)'}
              desc={
                isEn
                  ? 'Safe head-start for bigger lab reports and assignments.'
                  : 'Waktu aman untuk mulai mencicil tugas besar.'
              }
              checked={prefs.reminderPrefs.h3Enabled}
              onChange={() =>
                updatePrefs({
                  reminderPrefs: {
                    ...prefs.reminderPrefs,
                    h3Enabled: !prefs.reminderPrefs.h3Enabled,
                  },
                })
              }
            />
            <ToggleRow
              title={isEn ? 'D-1 reminder (1 day before due)' : 'Pengingat H-1 (1 hari sebelum tenggat)'}
              desc={
                isEn
                  ? 'Final nudge so you never miss a submission.'
                  : 'Pengingat terakhir supaya tidak lupa mengumpulkan.'
              }
              checked={prefs.reminderPrefs.h1Enabled}
              onChange={() =>
                updatePrefs({
                  reminderPrefs: {
                    ...prefs.reminderPrefs,
                    h1Enabled: !prefs.reminderPrefs.h1Enabled,
                  },
                })
              }
            />
            <ToggleRow
              title={isEn ? 'Web notifications (Browser)' : 'Notifikasi Web (Browser)'}
              desc={
                notifPerm === 'granted'
                  ? isEn
                    ? 'Browser permission granted — reminders show directly on your device.'
                    : 'Izin browser aktif — pengingat muncul langsung di perangkatmu.'
                  : isEn
                    ? 'Enable browser notifications so reminders appear even when the tab is closed.'
                    : 'Aktifkan notifikasi browser agar pengingat tampil meski tab tidak dibuka.'
              }
              checked={prefs.reminderPrefs.webNotifEnabled}
              onChange={() => void handleToggleWebNotif()}
            />
            <div className="py-4 flex items-center justify-between gap-4 opacity-75">
              <div>
                <p className="text-[14px] font-semibold text-[var(--ink)]">
                  {isEn ? 'Email reminders' : 'Pengingat via Email'}{' '}
                  <span className="ml-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--soft)] text-[var(--muted)]">
                    {isEn ? 'Soon' : 'Segera'}
                  </span>
                </p>
                <p className="text-[13px] text-[var(--muted)]">
                  {isEn
                    ? 'Daily deadline digest to your Google email is on the way.'
                    : 'Ringkasan tenggat harian ke email Google-mu sedang disiapkan.'}
                </p>
              </div>
              <span className="text-[12px] font-semibold text-[var(--muted)]">
                {isEn ? 'Soon' : 'Segera'}
              </span>
            </div>
          </div>
        </Card>
      )}

      {/* TAB 3: MODE UTS / UAS (P1, Pro / Pass Ujian) */}
      {activeTab === 'exam' && (
        <div className="space-y-5">
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-[var(--urgent)]" />
                  <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
                    {isEn ? 'Midterm / Final Exam Mode' : 'Mode UTS / UAS'}
                  </h2>
                  <span className="text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--action-50)] text-[var(--action-deep)]">
                    {isEn ? 'Pro / Exam Pass' : 'Pro / Pass Ujian'}
                  </span>
                </div>
                <p className="text-[13.5px] text-[var(--muted)]">
                  {isEn
                    ? 'Enter your exam dates — LIT builds a daily countdown study plan and highlights your upcoming exam on Today.'
                    : 'Masukkan tanggal ujian tiap mata kuliah — LIT otomatis membuat rencana belajar mundur harian dan menampilkan kartu ujian di Hari Ini.'}
                </p>
              </div>
              <Link
                to="/langganan"
                className="text-[13px] font-semibold text-[var(--brand)] hover:underline shrink-0"
              >
                {isEn ? 'See Exam Pass Rp9,000' : 'Lihat Pass Ujian Rp9.000'}
              </Link>
            </div>

            <form onSubmit={handleAddExam} className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2">
              <div className="sm:col-span-5">
                <label className="block text-[12px] font-semibold text-[var(--ink)] mb-1">
                  {isEn ? 'Course' : 'Mata kuliah'}
                </label>
                <input
                  type="text"
                  required
                  value={examCourse}
                  onChange={(e) => setExamCourse(e.target.value)}
                  placeholder={isEn ? 'e.g. Advanced Calculus' : 'Contoh: Kalkulus Lanjut'}
                  className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[12px] font-semibold text-[var(--ink)] mb-1">
                  {isEn ? 'Type' : 'Jenis'}
                </label>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as 'UTS' | 'UAS')}
                  className="w-full min-h-[44px] px-3 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                >
                  <option value="UTS">{isEn ? 'Midterm (UTS)' : 'UTS'}</option>
                  <option value="UAS">{isEn ? 'Final (UAS)' : 'UAS'}</option>
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[12px] font-semibold text-[var(--ink)] mb-1">
                  {isEn ? 'Exam date' : 'Tanggal ujian'}
                </label>
                <input
                  type="date"
                  required
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] font-mono text-[13.5px] text-[var(--ink)]"
                />
              </div>
              <div className="sm:col-span-9">
                <input
                  type="text"
                  value={examTopicsRaw}
                  onChange={(e) => setExamTopicsRaw(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Exam topics (comma-separated, optional): Integrals, Series, Diff Eq'
                      : 'Topik ujian (pisahkan koma, opsional): Integral, Deret, Persamaan Diferensial'
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[13.5px] text-[var(--ink)]"
                />
              </div>
              <div className="sm:col-span-3">
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  type="submit"
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  {isEn ? 'Add' : 'Tambah'}
                </Button>
              </div>
            </form>
          </Card>

          {sortedExams.length === 0 ? (
            <Card padding="md" className="text-center text-[13.5px] text-[var(--muted)]">
              {isEn
                ? 'No exams scheduled yet. Add a course above to generate your daily study plan.'
                : 'Belum ada jadwal ujian. Tambahkan mata kuliah di atas untuk menyusun rencana belajar harian.'}
            </Card>
          ) : (
            <div className="space-y-4">
              {sortedExams.map((ex) => {
                const plan = buildExamCountdownPlan(ex, language);
                return (
                  <Card key={ex.id} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="font-mono text-[11.5px] font-bold px-2 py-0.5 rounded-full bg-[var(--urgent-50)] text-[var(--urgent)]">
                          {ex.examType} · {ex.examDate}
                        </span>
                        <h3 className="font-display text-[17px] font-bold text-[var(--ink)] mt-1.5">
                          {ex.courseName}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveExam(ex.id)}
                        aria-label={isEn ? 'Remove exam schedule' : 'Hapus jadwal ujian'}
                        className="p-2 rounded-full text-[var(--muted)] hover:text-[var(--urgent)] hover:bg-[var(--urgent-50)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <ol className="space-y-2 border-l-2 border-[var(--brand)]/25 ml-2 pl-4">
                      {plan.map((step) => (
                        <li key={step.dayLabel} className="text-[13.5px]">
                          <span className="font-mono font-semibold text-[var(--brand)] mr-2 tabular-nums">
                            {step.dayLabel}
                          </span>
                          <span className="text-[var(--ink)]">{step.task}</span>
                        </li>
                      ))}
                    </ol>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Delete Account Modal */}
      <AnimatePresence>
        {deleteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeleteModalOpen(false)}
              className="fixed inset-0 bg-[#1B1A3A]/50"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full max-w-md rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)] space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-[19px] font-bold text-[var(--urgent)]">
                  {isEn ? 'Delete account & all data?' : 'Hapus akun & semua data?'}
                </h2>
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(false)}
                  aria-label={isEn ? 'Close' : 'Tutup'}
                  className="p-1.5 rounded-full text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">
                {isEn ? (
                  <>
                    This action cannot be undone. All materials, notes, manual tasks, and LMS tokens
                    will be permanently deleted. Type{' '}
                    <strong className="font-mono text-[var(--ink)]">{confirmKeyword}</strong> to
                    confirm.
                  </>
                ) : (
                  <>
                    Tindakan ini tidak bisa dibatalkan. Semua file materi, catatan, tugas manual,
                    dan token LMS akan dihapus permanen. Ketik{' '}
                    <strong className="font-mono text-[var(--ink)]">{confirmKeyword}</strong> untuk
                    mengonfirmasi.
                  </>
                )}
              </p>
              <form onSubmit={handleConfirmDelete} className="space-y-4">
                <input
                  type="text"
                  value={deleteWord}
                  onChange={(e) => setDeleteWord(e.target.value)}
                  placeholder={isEn ? `Type ${confirmKeyword}` : `Ketik ${confirmKeyword}`}
                  className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--urgent)]/40 bg-[var(--bg)] font-mono text-[14px] text-[var(--ink)]"
                />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setDeleteModalOpen(false)}>
                    {isEn ? 'Cancel' : 'Batal'}
                  </Button>
                  <Button
                    variant="danger"
                    type="submit"
                    disabled={!isDeleteWordValid || deleting}
                  >
                    {deleting
                      ? isEn
                        ? 'Deleting...'
                        : 'Menghapus...'
                      : isEn
                        ? 'Delete permanently'
                        : 'Hapus permanen'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ToggleRow({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="py-4 flex items-center justify-between gap-4">
      <div>
        <p className="text-[14px] font-semibold text-[var(--ink)]">{title}</p>
        <p className="text-[13px] text-[var(--muted)]">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
          checked ? 'bg-[var(--brand)]' : 'bg-[var(--line)]'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

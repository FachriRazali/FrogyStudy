import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { LitLogo } from '../components/LitLogo';
import { ThemeLangToggle } from '../components/ThemeLangToggle';
import { LitMascot, LitMascotKind } from '../components/mascot/LitMascot';
import { getMascotDisplayName, getMascotProfile } from '../lib/mascotCopy';
import { SUPPORTED_CAMPUSES, validateSafeLmsUrl } from '../lib/litStore';
import { Button, Card } from '../components/ui';

type OnboardingStep = 1 | 2 | 3 | 4 | 5;

export function OnboardingPage() {
  const navigate = useNavigate();
  const { user, language, isFirebaseMode, signInWithGoogle, updateCampusProfile, showToast } =
    useApp();
  const isEn = language === 'en';
  const { prefs, updatePrefs, weekDeadlines, lmsConnected } = useLitWorkspace();

  const [step, setStep] = useState<OnboardingStep>(isFirebaseMode ? 2 : 1);
  const [authBusy, setAuthBusy] = useState(false);

  // Step 2: Mascot choice
  const [selectedKind, setSelectedKind] = useState<LitMascotKind>(prefs.mascotKind);
  const [nickname, setNickname] = useState<string>(prefs.mascotNickname);

  // Step 3: Campus choice
  const [campusSearch, setCampusSearch] = useState('');
  const [selectedCampusId, setSelectedCampusId] = useState<string>(
    prefs.selectedCampusId || 'um-spectrum'
  );

  // Step 4: LMS consent & optional custom HTTPS URL check
  const [consentChecked, setConsentChecked] = useState<boolean>(prefs.lmsConsentAccepted);
  const [customUrl, setCustomUrl] = useState('');
  const [customUrlError, setCustomUrlError] = useState<string | null>(null);

  const selectedCampus = useMemo(
    () => SUPPORTED_CAMPUSES.find((c) => c.id === selectedCampusId) || SUPPORTED_CAMPUSES[0],
    [selectedCampusId]
  );

  const filteredCampuses = useMemo(() => {
    const q = campusSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_CAMPUSES;
    return SUPPORTED_CAMPUSES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.lmsName.toLowerCase().includes(q)
    );
  }, [campusSearch]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      setStep(2);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmMascot = () => {
    updatePrefs({
      mascotKind: selectedKind,
      mascotNickname: nickname.trim(),
    });
    setStep(3);
  };

  const handleConfirmCampus = () => {
    updatePrefs({ selectedCampusId });
    void updateCampusProfile(selectedCampus.name, null);
    setStep(4);
  };

  const handleConnectLms = () => {
    if (!consentChecked) {
      showToast(
        isEn ? 'Consent required' : 'Persetujuan diperlukan',
        isEn
          ? 'Please tick the LMS read-access consent box first.'
          : 'Centang kotak persetujuan akses baca LMS terlebih dahulu.',
        'error'
      );
      return;
    }
    if (customUrl.trim()) {
      const check = validateSafeLmsUrl(customUrl);
      if (!check.ok) {
        setCustomUrlError(check.error || (isEn ? 'Invalid URL.' : 'Tautan tidak valid.'));
        return;
      }
      setCustomUrlError(null);
    }
    updatePrefs({
      mascotKind: selectedKind,
      mascotNickname: nickname.trim(),
      selectedCampusId,
      lmsConsentAccepted: true,
      onboardingDone: true,
    });
    navigate('/integrations/lms');
  };

  const handleSkipToManual = () => {
    updatePrefs({
      mascotKind: selectedKind,
      mascotNickname: nickname.trim(),
      selectedCampusId,
      onboardingDone: true,
    });
    setStep(5);
  };

  const handleFinish = () => {
    updatePrefs({ onboardingDone: true });
    navigate('/dashboard');
  };

  const mascotDisplay = getMascotDisplayName(selectedKind, nickname);
  const selectedProfile = getMascotProfile(selectedKind, language);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Compact top bar with logo + 4-step progress dots + theme/lang switcher */}
      <header className="w-full max-w-[680px] mx-auto px-5 pt-6 pb-4 flex items-center justify-between gap-3">
        <Link to="/" aria-label={isEn ? 'LIT Home' : 'Beranda LIT'}>
          <LitLogo size="sm" showTagline />
        </Link>

        <div className="flex items-center gap-3">
          {step <= 4 && (
            <div
              className="flex items-center gap-2"
              aria-label={isEn ? `Step ${step} of 4` : `Langkah ${step} dari 4`}
            >
              {[1, 2, 3, 4].map((dot) => (
                <span
                  key={dot}
                  className={`h-2 rounded-full transition-all duration-200 ${
                    dot === step
                      ? 'w-7 bg-[var(--brand)]'
                      : dot < step
                        ? 'w-2 bg-[var(--brand)]/55'
                        : 'w-2 bg-[var(--line)]'
                  }`}
                />
              ))}
            </div>
          )}
          <ThemeLangToggle variant="compact" />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-6 pb-14">
        <div className="w-full max-w-[640px]">
          {/* STEP 1: Daftar */}
          {step === 1 && (
            <Card padding="lg" className="text-center space-y-6">
              <div className="flex justify-center">
                <LitLogo size="lg" showTagline />
              </div>

              <div className="space-y-2 max-w-md mx-auto">
                <h1 className="font-display text-[28px] sm:text-[32px] font-bold text-[var(--ink)] leading-tight">
                  {isEn ? 'All your classes, one place.' : 'Semua kuliahmu, satu tempat.'}
                </h1>
                <p className="text-[15px] text-[var(--muted)] leading-relaxed">
                  {isEn
                    ? 'Open LIT once, immediately see your nearest deadline, and get straight to work.'
                    : 'Sekali buka LIT, kamu langsung tahu tugas mana yang paling dekat dan bisa langsung mengerjakannya.'}
                </p>
              </div>

              <div className="max-w-sm mx-auto space-y-3 pt-2">
                {isFirebaseMode ? (
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    onClick={() => setStep(2)}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    {isEn
                      ? `Continue as ${user?.name?.split(' ')[0] || 'You'}`
                      : `Lanjut sebagai ${user?.name?.split(' ')[0] || 'Kamu'}`}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    disabled={authBusy}
                    onClick={handleGoogleSignIn}
                    leftIcon={
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                        />
                      </svg>
                    }
                  >
                    {authBusy
                      ? isEn
                        ? 'Connecting...'
                        : 'Menghubungkan...'
                      : isEn
                        ? 'Continue with Google'
                        : 'Lanjut dengan Google'}
                  </Button>
                )}

                {!isFirebaseMode && (
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="w-full min-h-[44px] text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    {isEn ? 'Try first without signing in' : 'Coba dulu tanpa masuk'}
                  </button>
                )}

                <p className="text-[12px] text-[var(--muted)] pt-1">
                  {isEn ? 'By signing up, you agree to the LIT ' : 'Dengan mendaftar, kamu menyetujui '}
                  <Link to="/privasi" className="font-semibold text-[var(--brand)] hover:underline">
                    {isEn ? 'Privacy Policy' : 'Kebijakan Privasi'}
                  </Link>
                  {isEn ? '.' : ' LIT.'}
                </p>
              </div>
            </Card>
          )}

          {/* STEP 2: Pilih teman belajarmu */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="space-y-1.5 text-center">
                <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[var(--ink)]">
                  {isEn ? 'Choose your study buddy' : 'Pilih teman belajarmu'}
                </h1>
                <p className="text-[14px] text-[var(--muted)]">
                  {isEn
                    ? 'You can switch anytime in Profile without losing any progress.'
                    : 'Bisa diganti kapan saja di Profil tanpa kehilangan progresmu.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(['sala', 'lumi'] as LitMascotKind[]).map((kind) => {
                  const meta = getMascotProfile(kind, language);
                  const active = selectedKind === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setSelectedKind(kind)}
                      aria-pressed={active}
                      className={`text-left rounded-[16px] p-5 border-2 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                        kind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
                      } ${
                        active
                          ? kind === 'sala'
                            ? 'border-[var(--action)] shadow-[var(--shadow-soft)]'
                            : 'border-[var(--brand)] shadow-[var(--shadow-soft)]'
                          : 'border-transparent hover:border-[var(--line)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <LitMascot kind={kind} mood={active ? 'proud' : 'happy'} size={76} />
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                            active
                              ? 'bg-[var(--brand)] border-[var(--brand)] text-white dark:text-[#13122B]'
                              : 'border-[var(--line)] bg-[var(--surface)]'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <p className="font-display text-[19px] font-bold text-[var(--ink)]">
                          {meta.defaultName}{' '}
                          <span className="font-sans text-[13px] font-medium text-[var(--muted)]">
                            {meta.species}
                          </span>
                        </p>
                        <p className="text-[13px] font-medium text-[var(--ink)]">
                          {meta.tagline}
                        </p>
                        <p className="text-[12.5px] text-[var(--muted)] italic pt-1">
                          “{meta.sampleLines.happy}”
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Optional nickname */}
              <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4">
                <label
                  htmlFor="mascot-nickname"
                  className="block text-[13px] font-semibold text-[var(--ink)] mb-1.5"
                >
                  {isEn ? 'Give a nickname (optional)' : 'Beri nama panggilan (opsional)'}
                </label>
                <input
                  id="mascot-nickname"
                  type="text"
                  maxLength={24}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={
                    isEn
                      ? `Leave empty to keep "${selectedProfile.defaultName}"`
                      : `Biarkan kosong untuk tetap "${selectedProfile.defaultName}"`
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)]/70"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="ghost"
                  onClick={() => setStep(1)}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                >
                  {isEn ? 'Back' : 'Kembali'}
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleConfirmMascot}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  {isEn ? `Choose ${mascotDisplay}` : `Pilih ${mascotDisplay}`}
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: Pilih kampus */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-1.5 text-center">
                <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[var(--ink)]">
                  {isEn ? 'Choose your university' : 'Pilih kampusmu'}
                </h1>
                <p className="text-[14px] text-[var(--muted)]">
                  {isEn
                    ? 'We configure the LMS connection automatically so your tasks and classes appear right away.'
                    : 'Kami otomatis menyesuaikan koneksi LMS agar tugas dan jadwalmu langsung masuk.'}
                </p>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={campusSearch}
                  onChange={(e) => setCampusSearch(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search university or LMS name...'
                      : 'Cari nama universitas atau LMS...'
                  }
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)]"
                />
              </div>

              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {filteredCampuses.map((campus) => {
                  const active = selectedCampusId === campus.id;
                  return (
                    <button
                      key={campus.id}
                      type="button"
                      disabled={!campus.supported}
                      onClick={() => campus.supported && setSelectedCampusId(campus.id)}
                      className={`w-full text-left rounded-[12px] p-4 border transition-colors flex items-start justify-between gap-3 ${
                        campus.supported
                          ? active
                            ? 'bg-[var(--brand-50)] border-[var(--brand)] cursor-pointer'
                            : 'bg-[var(--surface)] border-[var(--line)] hover:border-[var(--brand)]/40 cursor-pointer'
                          : 'bg-[var(--soft)]/60 border-[var(--line)] opacity-75 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[14px] font-semibold text-[var(--ink)]">
                          {campus.name}
                        </p>
                        <p className="text-[12.5px] font-mono text-[var(--brand)]">
                          {campus.lmsName}
                        </p>
                        <p className="text-[12px] text-[var(--muted)] pt-0.5">{campus.note}</p>
                      </div>
                      {campus.supported ? (
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                            active
                              ? 'bg-[var(--brand)] border-[var(--brand)] text-white dark:text-[#13122B]'
                              : 'border-[var(--line)] bg-[var(--surface)]'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-[var(--muted)] shrink-0">
                          {isEn ? 'Soon' : 'Segera'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Button
                  variant="ghost"
                  onClick={() => setStep(2)}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                >
                  {isEn ? 'Back' : 'Kembali'}
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={handleSkipToManual}>
                    {isEn ? 'My campus isn’t listed' : 'Kampusku belum ada'}
                  </Button>
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={handleConfirmCampus}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    {isEn ? 'Next' : 'Lanjut'}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Hubungkan LMS */}
          {step === 4 && (
            <Card padding="lg" className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-[12px] font-semibold text-[var(--brand)]">
                  {selectedCampus.name} · {selectedCampus.lmsName}
                </p>
                <h1 className="font-display text-[24px] sm:text-[28px] font-bold text-[var(--ink)]">
                  {isEn
                    ? `Connect ${selectedCampus.lmsName.split(' ')[0]}`
                    : `Hubungkan ${selectedCampus.lmsName.split(' ')[0]}`}
                </h1>
                <p className="text-[14px] text-[var(--muted)]">
                  {isEn
                    ? 'Your deadlines, timetable, and courses populate automatically without manual entry.'
                    : 'Tenggat, jadwal, dan daftar mata kuliahmu langsung terisi otomatis tanpa input satu-satu.'}
                </p>
              </div>

              {/* Trust card: what is taken vs never stored */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--bg)] p-4">
                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold text-[var(--success)] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isEn ? 'What we read' : 'Yang kami ambil'}</span>
                  </p>
                  <ul className="text-[13px] text-[var(--ink)] space-y-1 pl-5 list-disc">
                    <li>{isEn ? 'Active enrolled courses' : 'Daftar mata kuliah aktif'}</li>
                    <li>{isEn ? 'Assignments & deadlines' : 'Tugas & tenggat waktu'}</li>
                    <li>{isEn ? 'Schedule & lecture files' : 'Jadwal & materi kuliah'}</li>
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold text-[var(--urgent)] flex items-center gap-1.5">
                    <Lock className="w-4 h-4" />
                    <span>{isEn ? 'Never stored' : 'Tidak pernah disimpan'}</span>
                  </p>
                  <ul className="text-[13px] text-[var(--ink)] space-y-1 pl-5 list-disc">
                    <li>{isEn ? 'Your campus password' : 'Password akun kampusmu'}</li>
                    <li>{isEn ? 'Sensitive private grades' : 'Data nilai pribadi sensitif'}</li>
                    <li>{isEn ? 'Never modifies your LMS' : 'Tidak pernah mengubah isi LMS'}</li>
                  </ul>
                </div>
              </div>

              {/* Optional custom Moodle HTTPS check */}
              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-lms-url"
                  className="block text-[12.5px] font-semibold text-[var(--muted)]"
                >
                  {isEn
                    ? `Portal URL (optional — default: ${selectedCampus.baseUrl || 'https://spectrum.um.edu.my'})`
                    : `Alamat portal (opsional — bawaan: ${selectedCampus.baseUrl || 'https://spectrum.um.edu.my'})`}
                </label>
                <input
                  id="onboarding-lms-url"
                  type="url"
                  value={customUrl}
                  onChange={(e) => {
                    setCustomUrl(e.target.value);
                    if (customUrlError) setCustomUrlError(null);
                  }}
                  placeholder={selectedCampus.baseUrl || 'https://spectrum.um.edu.my'}
                  className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)]/60"
                />
                {customUrlError && (
                  <p className="text-[12.5px] font-medium text-[var(--urgent)]">{customUrlError}</p>
                )}
              </div>

              {/* Consent checkbox */}
              <label className="flex items-start gap-3 p-3.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[var(--brand)] shrink-0 cursor-pointer"
                />
                <span className="text-[13px] text-[var(--ink)] leading-relaxed">
                  {isEn
                    ? 'I consent to LIT reading my courses, deadlines, and materials using an encrypted session token. I can disconnect anytime in Profile.'
                    : 'Saya menyetujui LIT membaca daftar mata kuliah, tenggat, dan materi saya menggunakan token sesi terenkripsi. Saya bisa memutus sambungan kapan saja di Profil.'}
                </span>
              </label>

              {/* Actions: 1 coral primary + always-visible skip + iCal fallback */}
              <div className="space-y-3 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={handleConnectLms}
                  leftIcon={<ShieldCheck className="w-4 h-4" />}
                >
                  {isEn
                    ? `Connect ${selectedCampus.lmsName.split(' ')[0]}`
                    : `Hubungkan ${selectedCampus.lmsName.split(' ')[0]}`}
                </Button>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="min-h-[44px] px-3 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{isEn ? 'Change campus' : 'Ganti kampus'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSkipToManual}
                    className="min-h-[44px] px-3 text-[13px] font-semibold text-[var(--brand)] hover:underline cursor-pointer"
                  >
                    {isEn ? 'Skip, add manually' : 'Lewati, tambah manual'}
                  </button>
                </div>

                <div className="pt-3 border-t border-[var(--line)] text-center">
                  <button
                    type="button"
                    onClick={() => {
                      updatePrefs({ onboardingDone: true });
                      navigate('/tugas?import=ical');
                    }}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--muted)] hover:text-[var(--brand)] cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {isEn
                        ? 'Can’t connect? Import a calendar link (iCal) or add manual tasks'
                        : 'Tidak bisa terhubung? Impor tautan kalender (iCal) atau tambah tugas manual'}
                    </span>
                  </button>
                </div>
              </div>
            </Card>
          )}

          {/* STEP 5: Finish celebration */}
          {step === 5 && (
            <Card padding="lg" className="text-center space-y-6">
              <div className="flex justify-center">
                <div
                  className={`w-28 h-28 rounded-full flex items-center justify-center ${
                    selectedKind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
                  }`}
                >
                  <LitMascot kind={selectedKind} mood="proud" size={88} />
                </div>
              </div>

              <div className="space-y-2 max-w-md mx-auto">
                <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[var(--ink)]">
                  {weekDeadlines.length > 0
                    ? isEn
                      ? `${mascotDisplay} found ${weekDeadlines.length} deadlines this week!`
                      : `${mascotDisplay} menemukan ${weekDeadlines.length} tenggat minggu ini!`
                    : isEn
                      ? `Hi! ${mascotDisplay} is ready to study with you.`
                      : `Halo! ${mascotDisplay} siap menemani kuliahmu.`}
                </h1>
                <p className="text-[14.5px] text-[var(--muted)] leading-relaxed">
                  {lmsConnected
                    ? isEn
                      ? 'All your deadlines and courses are neatly lined up on your Today page.'
                      : 'Semua tenggat dan mata kuliahmu sudah rapi di halaman Hari Ini.'
                    : isEn
                      ? 'You can add your first task, upload materials, or connect your LMS anytime.'
                      : 'Kamu bisa langsung tambah tugas pertamamu, unggah materi, atau hubungkan LMS kapan saja.'}
                </p>
              </div>

              <div className="max-w-xs mx-auto pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={handleFinish}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  {isEn ? 'Go to Today' : 'Ke Hari Ini'}
                </Button>
              </div>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}

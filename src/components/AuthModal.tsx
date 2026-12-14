import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { X, LogOut, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import { LitMascot } from './mascot/LitMascot';
import { LitLogo } from './LitLogo';
import { Button } from './ui';

export function AuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    user,
    isFirebaseMode,
    firebaseUser,
    language,
    signInWithGoogle,
    signOutFirebase,
  } = useApp();
  const { prefs } = useLitWorkspace();
  const [busy, setBusy] = useState(false);
  const isEn = language === 'en';

  const handleGoogleLogin = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOutFirebase();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setAuthModalOpen(false)}
            className="fixed inset-0 bg-[#1B1A3A]/45 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            className="relative z-10 w-full max-w-md rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)]"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="space-y-1.5">
                <LitLogo size="sm" />
                <h2
                  id="auth-modal-title"
                  className="font-display text-[20px] font-bold text-[var(--ink)]"
                >
                  {isFirebaseMode
                    ? isEn
                      ? 'Google account connected'
                      : 'Akun Google terhubung'
                    : isEn
                      ? 'Sign in to LIT'
                      : 'Masuk ke LIT'}
                </h2>
                <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                  {isFirebaseMode
                    ? isEn
                      ? 'Your tasks, materials, and notes are safely synced to your Google account.'
                      : 'Tugas, materi, dan catatanmu tersimpan aman di akun Google-mu.'
                    : isEn
                      ? 'Sign in with Google to keep your LMS deadlines, materials, and notes synced.'
                      : 'Masuk dengan Google supaya tenggat LMS, materi, dan catatanmu aman tersinkron.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-2 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                aria-label={isEn ? 'Close' : 'Tutup'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-[12px] bg-[var(--bg)] border border-[var(--line)] mb-5">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                  prefs.mascotKind === 'sala' ? 'bg-[var(--action-50)]' : 'bg-[var(--brand-50)]'
                }`}
              >
                <LitMascot
                  kind={prefs.mascotKind}
                  mood={isFirebaseMode ? 'proud' : 'happy'}
                  size={40}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-[var(--ink)] truncate">
                  {isFirebaseMode
                    ? firebaseUser?.displayName || user?.name
                    : isEn
                      ? 'LIT Guest'
                      : 'Tamu LIT'}
                </p>
                <p className="text-[13px] text-[var(--muted)] truncate">
                  {isFirebaseMode
                    ? firebaseUser?.email
                    : isEn
                      ? 'Local preview mode — not synced yet'
                      : 'Mode pratinjau lokal — data belum tersinkron'}
                </p>
                {isFirebaseMode && (
                  <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--success)] mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Sync active' : 'Sinkronisasi aktif'}</span>
                  </p>
                )}
              </div>
            </div>

            {isFirebaseMode ? (
              <Button
                variant="danger"
                size="lg"
                fullWidth
                disabled={busy}
                onClick={handleSignOut}
                leftIcon={<LogOut className="w-4 h-4" />}
              >
                {busy
                  ? isEn
                    ? 'Processing...'
                    : 'Memproses...'
                  : isEn
                    ? 'Sign out'
                    : 'Keluar dari akun'}
              </Button>
            ) : (
              <div className="space-y-3">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={busy}
                  onClick={handleGoogleLogin}
                  leftIcon={
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                      />
                    </svg>
                  }
                >
                  {busy
                    ? isEn
                      ? 'Connecting...'
                      : 'Menghubungkan...'
                    : isEn
                      ? 'Continue with Google'
                      : 'Lanjut dengan Google'}
                </Button>
                <p className="text-center text-[12px] text-[var(--muted)]">
                  {isEn ? 'By continuing, you agree to our ' : 'Dengan melanjutkan, kamu menyetujui '}
                  <Link
                    to="/privasi"
                    onClick={() => setAuthModalOpen(false)}
                    className="font-semibold text-[var(--brand)] hover:underline"
                  >
                    {isEn ? 'Privacy Policy' : 'Kebijakan Privasi'}
                  </Link>
                  .
                </p>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

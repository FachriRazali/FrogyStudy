import React, { useState } from 'react';
import { X, LogOut, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';
import { FrogyMascot } from './FrogyMascot';
import { Button } from './ui';

export function AuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    user,
    isFirebaseMode,
    firebaseUser,
    signInWithGoogle,
    signOutFirebase,
    language,
  } = useApp();
  const [busy, setBusy] = useState(false);
  const t = APP_COPY[language].auth;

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
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            className="relative z-10 w-full max-w-md rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)]"
          >
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2
                  id="auth-modal-title"
                  className="font-display text-[20px] font-semibold text-[var(--ink)]"
                >
                  {isFirebaseMode ? t.connectedTitle : t.connectTitle}
                </h2>
                <p className="text-[14px] text-[var(--muted)] mt-1 leading-relaxed">
                  {isFirebaseMode ? t.connectedDesc : t.connectDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-2 rounded-xl text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                aria-label={t.closeAria}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-[16px] bg-[var(--soft)] border border-[var(--line)] mb-5">
              <FrogyMascot
                mood={isFirebaseMode ? 'celebrating' : 'happy'}
                equippedMascot={user?.equippedMascot}
                equippedHat={user?.equippedHat}
                equippedGlasses={user?.equippedGlasses}
                equippedBackground={user?.equippedBackground}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-[var(--ink)] truncate">
                  {isFirebaseMode ? firebaseUser?.displayName || user?.name : t.localPreviewTitle}
                </p>
                <p className="text-[13px] text-[var(--muted)] truncate">
                  {isFirebaseMode ? firebaseUser?.email : t.localPreviewSub}
                </p>
                {isFirebaseMode && (
                  <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--green-dark)] dark:text-[#7CE0B0] mt-1">
                    <CheckCircle2 className="w-4 h-4 text-[var(--green)]" />
                    <span>{t.realtimeActive}</span>
                  </p>
                )}
              </div>
            </div>

            {isFirebaseMode ? (
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                disabled={busy}
                onClick={handleSignOut}
                leftIcon={<LogOut className="w-4 h-4" />}
                className="hover:border-[#DC2626] hover:text-[#DC2626]"
              >
                {busy ? t.processing : t.signOutGoogle}
              </Button>
            ) : (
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
                {busy ? t.connecting : t.signInGoogle}
              </Button>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

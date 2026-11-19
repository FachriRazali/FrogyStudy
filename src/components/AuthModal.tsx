import React, { useState } from 'react';
import { X, LogOut, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { FrogyMascot } from './FrogyMascot';

export function AuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    user,
    isFirebaseMode,
    firebaseUser,
    signInWithGoogle,
    signOutFirebase,
  } = useApp();
  const [busy, setBusy] = useState(false);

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
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-md rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {isFirebaseMode ? 'Akun Firebase Terhubung' : 'Hubungkan Akun Google'}
                </h2>
                <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1">
                  {isFirebaseMode
                    ? 'Seluruh file, catatan, XP, koin, dan aksesoris maskot tersinkron otomatis ke Cloud Firestore.'
                    : 'Masuk dengan Google agar progres belajar, XP, misi harian, dan Study Drive tersimpan di Firebase.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4a6285] dark:text-[#8892b0] hover:bg-[#edf4fc] dark:hover:bg-[#1d3456] cursor-pointer"
                aria-label="Tutup dialog akun"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#edf4fc] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] mb-5">
              <FrogyMascot
                mood={isFirebaseMode ? 'celebrating' : 'happy'}
                equippedMascot={user?.equippedMascot}
                equippedHat={user?.equippedHat}
                equippedGlasses={user?.equippedGlasses}
                equippedBackground={user?.equippedBackground}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                  {isFirebaseMode ? firebaseUser?.displayName || user?.name : 'Mode Pratinjau Lokal'}
                </p>
                <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] truncate">
                  {isFirebaseMode
                    ? firebaseUser?.email
                    : 'Masuk dengan Google untuk menyimpan ke Cloud Firestore'}
                </p>
                {isFirebaseMode && (
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803d] dark:text-[#64ffda] mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Sinkronisasi Real-Time Aktif</span>
                  </p>
                )}
              </div>
            </div>

            {isFirebaseMode ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleSignOut}
                className="w-full py-2.5 px-4 rounded-xl border border-[#c5d6ec] dark:border-[#233554] hover:border-[#DC2626] text-sm font-semibold text-[#324a6d] dark:text-[#e6f1ff] hover:text-[#DC2626] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{busy ? 'Memproses...' : 'Keluar dari Akun Google'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleLogin}
                className="w-full py-3 px-4 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{busy ? 'Menghubungkan...' : 'Masuk dengan Google (Firebase)'}</span>
              </button>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

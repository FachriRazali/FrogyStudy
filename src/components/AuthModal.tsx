import React, { useState } from 'react';
import { X, LogIn, UserPlus, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { apiRequest, setStoredToken } from '../lib/api';
import { UserProfile } from '../types';

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, setUser, showToast, logoutToDemo, user } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { name, email, password };
      const res = await apiRequest<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setStoredToken(res.token);
      setUser(res.user);
      setAuthModalOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      showToast(
        mode === 'login' ? `Selamat datang kembali, ${res.user.name}` : `Akun berhasil dibuat!`,
        `Saldo awal: ${res.user.coins} Koin · Level ${res.user.level}`,
        'sage'
      );
      window.location.reload();
    } catch (err: any) {
      setError(err.message || 'Gagal memproses autentikasi.');
    } finally {
      setSubmitting(false);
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
            className="relative z-10 w-full max-w-md rounded-2xl border border-[#E6E2DA] dark:border-[#36312C] bg-white dark:bg-[#24201D] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                  {mode === 'login' ? 'Masuk ke FrogyStudy' : 'Buat Akun Baru'}
                </h2>
                <p className="text-sm text-[#6B655D] dark:text-[#A39B91] mt-1">
                  Simpan progres XP, koin, catatan belajar, dan koleksi Frogy milikmu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-1.5 rounded-lg text-[#7D766D] hover:bg-[#F1EFEA] dark:hover:bg-[#312C28]"
                aria-label="Tutup dialog akun"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Segmented Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3F1EC] dark:bg-[#1B1816] mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#2C2723] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                    : 'text-[#6B655D] dark:text-[#9E968C]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white dark:bg-[#2C2723] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                    : 'text-[#6B655D] dark:text-[#9E968C]'
                }`}
              >
                Daftar Baru
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-[#5C564F] dark:text-[#B4ACA3] mb-1.5">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Bima Pratama"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#839174]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#5C564F] dark:text-[#B4ACA3] mb-1.5">
                  Alamat Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nadia@frogystudy.id"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#839174]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C564F] dark:text-[#B4ACA3] mb-1.5">
                  Kata Sandi
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#839174]"
                />
              </div>

              {error && (
                <p className="text-xs text-[#DC2626] dark:text-[#F87171] font-medium">{error}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                <span>{submitting ? 'Memproses...' : mode === 'login' ? 'Masuk Sekarang' : 'Buat Akun (+100 Koin)'}</span>
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-[#ECE8E0] dark:border-[#332E29] flex items-center justify-between gap-2 text-xs text-[#6B655D] dark:text-[#9E968C]">
              <span>Akun demo: nadia@frogystudy.id / frogystudy</span>
              {user && user.email !== 'nadia@frogystudy.id' && (
                <button
                  type="button"
                  onClick={() => {
                    logoutToDemo();
                    setAuthModalOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-[#839174] hover:underline font-medium shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Demo</span>
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

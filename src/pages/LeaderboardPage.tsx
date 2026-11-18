import React, { useState, useEffect, useCallback } from 'react';
import { Flame, Trophy, BookCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { LeaderboardEntry } from '../types';
import { FrogyMascot } from '../components/FrogyMascot';

export function LeaderboardPage() {
  const { syncTick } = useApp();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await apiRequest<{ entries: LeaderboardEntry[] }>('/api/leaderboard');
      setEntries(res.entries);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard, syncTick]);

  const topThree = entries.slice(0, 3);
  const myEntry = entries.find((e) => e.isCurrentUser);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
            Papan Peringkat Pelajar
          </h1>
          <p className="text-sm text-[#6B655D] dark:text-[#A39B91] mt-1">
            Diurutkan berdasarkan total XP belajar dan konsistensi streak harian secara real-time.
          </p>
        </div>

        {myEntry && (
          <div className="text-sm font-mono tabular-nums text-[#5C564F] dark:text-[#C4BCB2]">
            Posisimu: <span className="font-bold text-[#FF4081]">#{myEntry.rank}</span> · {myEntry.xp} XP · Streak {myEntry.streakCount}h
          </div>
        )}
      </div>

      {/* Top 3 Podium */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 rounded-2xl bg-[#EAE6DE] dark:bg-[#26221F]" />
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {topThree.map((entry) => {
            const isFirst = entry.rank === 1;
            const podiumTint =
              entry.rank === 1
                ? 'border-[#E59524]/50 bg-gradient-to-b from-[#FEF8E8] to-white dark:from-[#2F2719] dark:to-[#24201D]'
                : entry.rank === 2
                  ? 'border-[#839174]/45 bg-gradient-to-b from-[#EEF4EE] to-white dark:from-[#212A22] dark:to-[#24201D]'
                  : 'border-[#FF4081]/35 bg-gradient-to-b from-[#FFF1F6] to-white dark:from-[#2F1F25] dark:to-[#24201D]';
            return (
              <article
                key={entry.id}
                className={`rounded-3xl border p-6 flex flex-col items-center text-center justify-between ${podiumTint}`}
              >
                <div className="w-full flex items-center justify-between text-xs font-mono tabular-nums">
                  <span
                    className={`font-bold ${
                      isFirst ? 'text-[#FF4081]' : 'text-[#5F6E51] dark:text-[#A5B694]'
                    }`}
                  >
                    Peringkat #{entry.rank}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#D94E28] dark:text-[#FF8562] font-semibold">
                    <Flame className="w-3.5 h-3.5" />
                    {entry.streakCount}h
                  </span>
                </div>

                <div className="my-3">
                  <FrogyMascot
                    mood={isFirst ? 'celebrating' : 'happy'}
                    equippedHat={entry.equippedHat}
                    equippedGlasses={entry.equippedGlasses}
                    equippedBackground={entry.equippedBackground}
                    size="md"
                  />
                </div>

                <div>
                  <h2 className="font-display text-base font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                    {entry.name} {entry.isCurrentUser ? '(Kamu)' : ''}
                  </h2>
                  <p className="text-xs text-[#6B655D] dark:text-[#9E968C] mt-0.5 font-mono tabular-nums">
                    Level {entry.level} · {entry.completedFiles} materi tuntas
                  </p>
                  <p className="font-mono text-xl font-bold tabular-nums text-[#FF4081] mt-2">
                    {entry.xp} XP
                  </p>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Full Rankings Table */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#EFECE5] dark:border-[#312C27] text-xs text-[#6B655D] dark:text-[#9E968C]">
              <th className="py-3.5 px-5 font-semibold w-20">Peringkat</th>
              <th className="py-3.5 px-5 font-semibold">Pelajar</th>
              <th className="py-3.5 px-5 font-semibold">Level</th>
              <th className="py-3.5 px-5 font-semibold text-right">Materi Tuntas</th>
              <th className="py-3.5 px-5 font-semibold text-right">Streak Harian</th>
              <th className="py-3.5 px-5 font-semibold text-right">Total XP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE5] dark:divide-[#312C27] text-sm">
            {entries.map((entry) => (
              <tr
                key={entry.id}
                className={`transition-colors ${
                  entry.isCurrentUser
                    ? 'bg-[#FF4081]/6 dark:bg-[#FF4081]/10'
                    : 'hover:bg-[#FAF9F7] dark:hover:bg-[#2B2622]'
                }`}
              >
                <td className="py-3.5 px-5 font-mono font-bold tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    {entry.rank === 1 && <Trophy className="w-4 h-4 text-[#D99B1E]" />}
                    <span className={entry.rank <= 3 ? 'text-[#1F1D1A] dark:text-[#F4F1EC]' : 'text-[#7B746B]'}>
                      #{entry.rank}
                    </span>
                  </span>
                </td>
                <td className="py-3.5 px-5">
                  <div className="flex items-center gap-3">
                    <FrogyMascot
                      mood="happy"
                      equippedHat={entry.equippedHat}
                      equippedGlasses={entry.equippedGlasses}
                      equippedBackground={entry.equippedBackground}
                      size="xs"
                    />
                    <div>
                      <p className="font-semibold text-[#1F1D1A] dark:text-[#F4F1EC]">
                        {entry.name}
                        {entry.isCurrentUser && (
                          <span className="ml-2 text-xs font-medium text-[#FF4081]">· Kamu</span>
                        )}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-5 font-mono text-xs tabular-nums text-[#5C564F] dark:text-[#B4ACA3]">
                  Lv. {entry.level}
                </td>
                <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-[#5C564F] dark:text-[#B4ACA3]">
                  <span className="inline-flex items-center gap-1 justify-end">
                    <BookCheck className="w-3.5 h-3.5 text-[#839174]" />
                    {entry.completedFiles}
                  </span>
                </td>
                <td className="py-3.5 px-5 text-right font-mono text-xs font-semibold tabular-nums text-[#D94E28] dark:text-[#FF8562]">
                  <span className="inline-flex items-center gap-1 justify-end">
                    <Flame className="w-3.5 h-3.5" />
                    {entry.streakCount} hari
                  </span>
                </td>
                <td className="py-3.5 px-5 text-right font-mono font-bold tabular-nums text-[#1F1D1A] dark:text-[#F4F1EC]">
                  {entry.xp} XP
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

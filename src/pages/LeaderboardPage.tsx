import React from 'react';
import { Flame, Trophy, BookCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FrogyMascot } from '../components/FrogyMascot';

export function LeaderboardPage() {
  const { leaderboard: entries, loadingUser: loading } = useApp();

  const topThree = entries.slice(0, 3);
  const myEntry = entries.find((e) => e.isCurrentUser);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
            Papan Peringkat Pelajar
          </h1>
          <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1">
            Diurutkan berdasarkan total XP belajar dan konsistensi streak harian secara real-time.
          </p>
        </div>

        {myEntry && (
          <div className="text-sm font-mono tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
            Posisimu: <span className="font-bold text-[#FF4081]">#{myEntry.rank}</span> · {myEntry.xp} XP · Streak {myEntry.streakCount}h
          </div>
        )}
      </div>

      {/* Top 3 Podium */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 rounded-2xl bg-[#d6e4f7] dark:bg-[#172a45]" />
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {topThree.map((entry) => {
            const isFirst = entry.rank === 1;
            const podiumTint =
              entry.rank === 1
                ? 'border-[#fbbf24]/60 bg-gradient-to-b from-[#fef8e8] to-white dark:from-[#1f3352] dark:to-[#172a45]'
                : entry.rank === 2
                  ? 'border-[#64ffda]/50 bg-gradient-to-b from-[#eafaf6] to-white dark:from-[#17334c] dark:to-[#172a45]'
                  : 'border-[#FF4081]/45 bg-gradient-to-b from-[#fff0f6] to-white dark:from-[#232b4a] dark:to-[#172a45]';
            return (
              <article
                key={entry.id}
                className={`rounded-3xl border p-6 flex flex-col items-center text-center justify-between ${podiumTint}`}
              >
                <div className="w-full flex items-center justify-between text-xs font-mono tabular-nums">
                  <span
                    className={`font-bold ${
                      isFirst ? 'text-[#d97706] dark:text-[#fbbf24]' : 'text-[#0f766e] dark:text-[#64ffda]'
                    }`}
                  >
                    Peringkat #{entry.rank}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#ea580c] dark:text-[#fb923c] font-semibold">
                    <Flame className="w-3.5 h-3.5" />
                    {entry.streakCount}h
                  </span>
                </div>

                <div className="my-3">
                  <FrogyMascot
                    mood={isFirst ? 'celebrating' : 'happy'}
                    equippedMascot={entry.equippedMascot}
                    equippedHat={entry.equippedHat}
                    equippedGlasses={entry.equippedGlasses}
                    equippedBackground={entry.equippedBackground}
                    size="md"
                  />
                </div>

                <div>
                  <h2 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                    {entry.name} {entry.isCurrentUser ? '(Kamu)' : ''}
                  </h2>
                  <p className="text-xs text-[#4a6285] dark:text-[#8892b0] mt-0.5 font-mono tabular-nums">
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

      {/* Mobile Ranking Cards (<md) — avoids cramped horizontal table scrolling */}
      <section className="md:hidden space-y-2.5">
        {entries.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
              entry.isCurrentUser
                ? 'border-[#FF4081]/60 bg-[#FF4081]/8 dark:bg-[#1a2f4e]'
                : 'border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-mono text-sm font-bold tabular-nums w-7 text-center shrink-0 text-[#0a192f] dark:text-[#e6f1ff]">
                #{entry.rank}
              </span>
              <FrogyMascot
                mood="happy"
                equippedMascot={entry.equippedMascot}
                equippedHat={entry.equippedHat}
                equippedGlasses={entry.equippedGlasses}
                equippedBackground={entry.equippedBackground}
                size="xs"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0a192f] dark:text-[#e6f1ff] truncate">
                  {entry.name}
                  {entry.isCurrentUser && (
                    <span className="ml-1.5 text-xs font-semibold text-[#FF4081]">· Kamu</span>
                  )}
                </p>
                <p className="text-[11px] font-mono text-[#4a6285] dark:text-[#a8b2d1] mt-0.5">
                  Lv.{entry.level} · {entry.completedFiles} materi ·{' '}
                  <span className="text-[#ea580c] dark:text-[#fb923c] font-semibold">
                    {entry.streakCount}h
                  </span>
                </p>
              </div>
            </div>

            <span className="font-mono text-sm font-bold tabular-nums text-[#FF4081] dark:text-[#64ffda] shrink-0">
              {entry.xp} XP
            </span>
          </div>
        ))}
      </section>

      {/* Full Rankings Table (md+) */}
      <section className="hidden md:block rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-x-auto">
        <table className="w-full min-w-[640px] text-left border-collapse">
          <thead>
            <tr className="border-b border-[#dbe7f7] dark:border-[#233554] text-xs text-[#4a6285] dark:text-[#8892b0]">
              <th className="py-3.5 px-5 font-semibold w-20">Peringkat</th>
              <th className="py-3.5 px-5 font-semibold">Pelajar</th>
              <th className="py-3.5 px-5 font-semibold">Level</th>
              <th className="py-3.5 px-5 font-semibold text-right">Materi Tuntas</th>
              <th className="py-3.5 px-5 font-semibold text-right">Streak Harian</th>
              <th className="py-3.5 px-5 font-semibold text-right">Total XP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#dbe7f7] dark:divide-[#233554] text-sm">
            {entries.map((entry) => (
              <tr
                key={entry.id}
                className={`transition-colors ${
                  entry.isCurrentUser
                    ? 'bg-[#FF4081]/8 dark:bg-[#0a192f]/70'
                    : 'hover:bg-[#f0f6ff] dark:hover:bg-[#1d3456]'
                }`}
              >
                <td className="py-3.5 px-5 font-mono font-bold tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    {entry.rank === 1 && <Trophy className="w-4 h-4 text-[#fbbf24]" />}
                    <span className={entry.rank <= 3 ? 'text-[#0a192f] dark:text-[#e6f1ff]' : 'text-[#4a6285] dark:text-[#8892b0]'}>
                      #{entry.rank}
                    </span>
                  </span>
                </td>
                <td className="py-3.5 px-5">
                  <div className="flex items-center gap-3">
                    <FrogyMascot
                      mood="happy"
                      equippedMascot={entry.equippedMascot}
                      equippedHat={entry.equippedHat}
                      equippedGlasses={entry.equippedGlasses}
                      equippedBackground={entry.equippedBackground}
                      size="xs"
                    />
                    <div>
                      <p className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                        {entry.name}
                        {entry.isCurrentUser && (
                          <span className="ml-2 text-xs font-medium text-[#FF4081]">· Kamu</span>
                        )}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-5 font-mono text-xs tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
                  Lv. {entry.level}
                </td>
                <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
                  <span className="inline-flex items-center gap-1 justify-end">
                    <BookCheck className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#64ffda]" />
                    {entry.completedFiles}
                  </span>
                </td>
                <td className="py-3.5 px-5 text-right font-mono text-xs font-semibold tabular-nums text-[#ea580c] dark:text-[#fb923c]">
                  <span className="inline-flex items-center gap-1 justify-end">
                    <Flame className="w-3.5 h-3.5" />
                    {entry.streakCount} hari
                  </span>
                </td>
                <td className="py-3.5 px-5 text-right font-mono font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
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

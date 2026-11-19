import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Trophy, BookCheck, GraduationCap, Users, Check, Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FrogyMascot } from '../components/FrogyMascot';
import { APP_COPY } from '../lib/i18n';

type LeaderboardFilter = 'all' | 'campus' | 'class';

export function LeaderboardPage() {
  const {
    user,
    leaderboard: entries,
    loadingUser: loading,
    language,
    updateCampusProfile,
    showToast,
  } = useApp();
  const t = APP_COPY[language].leaderboard;

  const [filterMode, setFilterMode] = useState<LeaderboardFilter>('all');
  const [campusInput, setCampusInput] = useState(user?.campus || '');
  const [classInput, setClassInput] = useState(user?.classGroup || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setCampusInput(user?.campus || '');
    setClassInput(user?.classGroup || '');
  }, [user?.campus, user?.classGroup]);

  const filteredEntries = useMemo(() => {
    const myCampus = (user?.campus || '').trim().toLowerCase();
    const myClass = (user?.classGroup || '').trim().toLowerCase();
    let base = entries;
    if (filterMode === 'campus') {
      base = myCampus
        ? entries.filter((e) => (e.campus || '').trim().toLowerCase() === myCampus)
        : [];
    } else if (filterMode === 'class') {
      base = myClass
        ? entries.filter(
            (e) =>
              (e.classGroup || '').trim().toLowerCase() === myClass &&
              (!myCampus || (e.campus || '').trim().toLowerCase() === myCampus)
          )
        : [];
    }
    return base.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  }, [entries, filterMode, user?.campus, user?.classGroup]);

  const topThree = filteredEntries.slice(0, 3);
  const myEntry = filteredEntries.find((e) => e.isCurrentUser);

  const handleSaveCampusProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateCampusProfile(campusInput.trim() || null, classInput.trim() || null);
      showToast(t.savedToast, [campusInput.trim(), classInput.trim()].filter(Boolean).join(' · '), 'sage');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
            {t.title}
          </h1>
          <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1">{t.subtitle}</p>
        </div>

        {myEntry && (
          <div className="text-sm font-mono tabular-nums text-[#324a6d] dark:text-[#a8b2d1]">
            <span className="font-semibold text-[#FF4081]">
              {t.yourRank(myEntry.rank, myEntry.xp, myEntry.streakCount)}
            </span>
          </div>
        )}
      </div>

      {/* Campus & Class Filter Bar + Profile Editor */}
      <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#e6f1ff] dark:bg-[#0a192f] border border-[#c5d6ec] dark:border-[#233554] self-start">
            {(
              [
                { id: 'all', label: t.filterAll, icon: Globe },
                { id: 'campus', label: t.filterCampus, icon: GraduationCap },
                { id: 'class', label: t.filterClass, icon: Users },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = filterMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilterMode(id)}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                      : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleSaveCampusProfile}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1 lg:max-w-2xl"
          >
            <input
              type="text"
              value={campusInput}
              onChange={(e) => setCampusInput(e.target.value)}
              placeholder={t.campusPlaceholder}
              aria-label={t.campusLabel}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
            />
            <input
              type="text"
              value={classInput}
              onChange={(e) => setClassInput(e.target.value)}
              placeholder={t.classPlaceholder}
              aria-label={t.classLabel}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-[#edf4fc] dark:bg-[#0a192f] text-xs font-medium text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
            />
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] text-xs font-bold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t.saveProfileBtn}</span>
            </button>
          </form>
        </div>
      </section>

      {/* Top 3 Podium */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 rounded-2xl bg-[#d6e4f7] dark:bg-[#172a45]" />
          ))}
        </div>
      ) : filteredEntries.length === 0 ? (
        <section className="rounded-3xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-10 text-center space-y-2">
          <GraduationCap className="w-8 h-8 text-[#0f766e] dark:text-[#64ffda] mx-auto" />
          <h2 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
            {t.emptyFilterTitle}
          </h2>
          <p className="text-sm text-[#4a6285] dark:text-[#a8b2d1] max-w-md mx-auto">
            {t.emptyFilterSub}
          </p>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {topThree.map((entry) => {
              const isFirst = entry.rank === 1;
              const podiumTint =
                entry.rank === 1
                  ? 'border-[#fbbf24]/60 bg-gradient-to-b from-[#fef8e8] to-white dark:from-[#1f3352] dark:to-[#172a45]'
                  : entry.rank === 2
                    ? 'border-[#64ffda]/50 bg-gradient-to-b from-[#eafaf6] to-white dark:from-[#17334c] dark:to-[#172a45]'
                    : 'border-[#FF4081]/45 bg-gradient-to-b from-[#fff0f6] to-white dark:from-[#232b4a] dark:to-[#172a45]';
              const campusMeta = [entry.campus, entry.classGroup].filter(Boolean).join(' · ');
              return (
                <article
                  key={entry.id}
                  className={`rounded-3xl border p-6 flex flex-col items-center text-center justify-between ${podiumTint}`}
                >
                  <div className="w-full flex items-center justify-between text-xs font-mono tabular-nums">
                    <span
                      className={`font-bold ${
                        isFirst
                          ? 'text-[#d97706] dark:text-[#fbbf24]'
                          : 'text-[#0f766e] dark:text-[#64ffda]'
                      }`}
                    >
                      {t.rankLabel(entry.rank)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#ea580c] dark:text-[#fb923c] font-semibold">
                      <Flame className="w-3.5 h-3.5" />
                      {entry.streakCount}
                      {t.dayShort}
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
                      {entry.name} {entry.isCurrentUser ? t.youSuffix : ''}
                    </h2>
                    {campusMeta && (
                      <p className="text-[11px] font-medium text-[#0284c7] dark:text-[#38bdf8] mt-0.5 truncate max-w-[230px]">
                        {campusMeta}
                      </p>
                    )}
                    <p className="text-xs text-[#4a6285] dark:text-[#a8b2d1] mt-0.5 font-mono tabular-nums">
                      Level {entry.level} · {t.completedMaterials(entry.completedFiles)}
                    </p>
                    <p className="font-mono text-xl font-bold tabular-nums text-[#FF4081] mt-2">
                      {entry.xp} XP
                    </p>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Mobile Ranking Cards (<md) */}
          <section className="md:hidden space-y-2.5">
            {filteredEntries.map((entry) => {
              const campusMeta = [entry.campus, entry.classGroup].filter(Boolean).join(' · ');
              return (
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
                          <span className="ml-1.5 text-xs font-semibold text-[#FF4081]">
                            {t.youBadge}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] font-mono text-[#4a6285] dark:text-[#a8b2d1] mt-0.5 truncate">
                        Lv.{entry.level} · {t.materialsShort(entry.completedFiles)} ·{' '}
                        <span className="text-[#ea580c] dark:text-[#fb923c] font-semibold">
                          {entry.streakCount}
                          {t.dayShort}
                        </span>
                        {campusMeta ? ` · ${campusMeta}` : ''}
                      </p>
                    </div>
                  </div>

                  <span className="font-mono text-sm font-bold tabular-nums text-[#FF4081] dark:text-[#64ffda] shrink-0">
                    {entry.xp} XP
                  </span>
                </div>
              );
            })}
          </section>

          {/* Full Rankings Table (md+) */}
          <section className="hidden md:block rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] overflow-x-auto">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#dbe7f7] dark:border-[#233554] text-xs text-[#4a6285] dark:text-[#a8b2d1]">
                  <th className="py-3.5 px-5 font-semibold w-20">{t.table.rank}</th>
                  <th className="py-3.5 px-5 font-semibold">{t.table.student}</th>
                  <th className="py-3.5 px-5 font-semibold">{t.table.level}</th>
                  <th className="py-3.5 px-5 font-semibold text-right">{t.table.completed}</th>
                  <th className="py-3.5 px-5 font-semibold text-right">{t.table.streak}</th>
                  <th className="py-3.5 px-5 font-semibold text-right">{t.table.totalXp}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dbe7f7] dark:divide-[#233554] text-sm">
                {filteredEntries.map((entry) => {
                  const campusMeta = [entry.campus, entry.classGroup].filter(Boolean).join(' · ');
                  return (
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
                          <span
                            className={
                              entry.rank <= 3
                                ? 'text-[#0a192f] dark:text-[#e6f1ff]'
                                : 'text-[#4a6285] dark:text-[#a8b2d1]'
                            }
                          >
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
                                <span className="ml-2 text-xs font-medium text-[#FF4081]">
                                  {t.youBadge}
                                </span>
                              )}
                            </p>
                            {campusMeta && (
                              <p className="text-[11px] text-[#4a6285] dark:text-[#a8b2d1]">
                                {campusMeta}
                              </p>
                            )}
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
                          {entry.streakCount} {t.daysUnit}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff]">
                        {entry.xp} XP
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}


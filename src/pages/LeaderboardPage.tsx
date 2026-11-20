import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Trophy, BookCheck, GraduationCap, Users, Check, Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FrogyMascot } from '../components/FrogyMascot';
import { APP_COPY } from '../lib/i18n';
import { Badge, Button, Card, EmptyState, PageHeader, SegmentedControl } from '../components/ui';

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
      showToast(
        t.savedToast,
        [campusInput.trim(), classInput.trim()].filter(Boolean).join(' · '),
        'sage'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          myEntry ? (
            <Badge variant="pink">
              <span className="tabular-nums">
                {t.yourRank(myEntry.rank, myEntry.xp, myEntry.streakCount)}
              </span>
            </Badge>
          ) : undefined
        }
      />

      {/* Filter & Campus Editor */}
      <Card padding="md" className="space-y-4">
        <div className="overflow-x-auto no-scrollbar">
          <SegmentedControl
            size="sm"
            value={filterMode}
            onChange={(val) => setFilterMode(val)}
            ariaLabel={t.title}
            options={[
              { value: 'all', label: t.filterAll, icon: <Globe className="w-3.5 h-3.5" /> },
              {
                value: 'campus',
                label: t.filterCampus,
                icon: <GraduationCap className="w-3.5 h-3.5" />,
              },
              { value: 'class', label: t.filterClass, icon: <Users className="w-3.5 h-3.5" /> },
            ]}
          />
        </div>

        <form
          onSubmit={handleSaveCampusProfile}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
        >
          <input
            type="text"
            value={campusInput}
            onChange={(e) => setCampusInput(e.target.value)}
            placeholder={t.campusPlaceholder}
            aria-label={t.campusLabel}
            className="sm:col-span-5 min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)]"
          />
          <input
            type="text"
            value={classInput}
            onChange={(e) => setClassInput(e.target.value)}
            placeholder={t.classPlaceholder}
            aria-label={t.classLabel}
            className="sm:col-span-4 min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)]"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={savingProfile}
            leftIcon={<Check className="w-4 h-4" />}
            className="sm:col-span-3"
          >
            {t.saveProfileBtn}
          </Button>
        </form>
      </Card>

      {/* Top 3 Podium */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 rounded-[20px] bg-[var(--soft)]" />
          ))}
        </div>
      ) : filteredEntries.length === 0 ? (
        <EmptyState title={t.emptyFilterTitle} description={t.emptyFilterSub} />
      ) : (
        <>
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {topThree.map((entry) => {
              const isFirst = entry.rank === 1;
              const campusMeta = [entry.campus, entry.classGroup].filter(Boolean).join(' · ');
              return (
                <Card
                  key={entry.id}
                  tone={isFirst ? 'yellow' : entry.rank === 2 ? 'green' : 'default'}
                  padding="md"
                  className="flex flex-col items-center text-center justify-between"
                >
                  <div className="w-full flex items-center justify-between text-[13px] font-semibold tabular-nums">
                    <span className={isFirst ? 'text-[var(--yellow)]' : 'text-[var(--green-dark)]'}>
                      {t.rankLabel(entry.rank)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#D97706]">
                      <Flame className="w-4 h-4" />
                      {entry.streakCount} {t.dayShort}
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

                  <div className="min-w-0 w-full">
                    <h2 className="font-display text-[17px] font-semibold text-[var(--ink)] truncate">
                      {entry.name} {entry.isCurrentUser ? t.youSuffix : ''}
                    </h2>
                    {campusMeta && (
                      <p className="text-[12px] font-medium text-[var(--blue)] mt-0.5 truncate">
                        {campusMeta}
                      </p>
                    )}
                    <p className="text-[13px] text-[var(--muted)] mt-0.5 tabular-nums">
                      Level {entry.level} · {t.completedMaterials(entry.completedFiles)}
                    </p>
                    <p className="text-[20px] font-bold tabular-nums text-[var(--pink)] mt-2">
                      {entry.xp} XP
                    </p>
                  </div>
                </Card>
              );
            })}
          </section>

          {/* Mobile Ranking List (<md) */}
          <Card padding="none" className="md:hidden divide-y divide-[var(--line)]">
            {filteredEntries.map((entry) => {
              const campusMeta = [entry.campus, entry.classGroup].filter(Boolean).join(' · ');
              return (
                <div
                  key={entry.id}
                  className={`px-4 py-3 flex items-center justify-between gap-3 ${
                    entry.isCurrentUser ? 'bg-[var(--green-light)]/50' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[14px] font-bold tabular-nums w-7 text-center shrink-0 text-[var(--ink)]">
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
                      <p className="text-[14px] font-semibold text-[var(--ink)] truncate">
                        {entry.name}
                        {entry.isCurrentUser && (
                          <span className="ml-1.5 text-[12px] font-semibold text-[var(--pink)]">
                            {t.youBadge}
                          </span>
                        )}
                      </p>
                      <p className="text-[12px] text-[var(--muted)] mt-0.5 truncate tabular-nums">
                        Lv.{entry.level} · {t.materialsShort(entry.completedFiles)} ·{' '}
                        <span className="text-[#D97706] font-semibold">
                          {entry.streakCount}
                          {t.dayShort}
                        </span>
                        {campusMeta ? ` · ${campusMeta}` : ''}
                      </p>
                    </div>
                  </div>

                  <span className="text-[14px] font-bold tabular-nums text-[var(--pink)] shrink-0">
                    {entry.xp} XP
                  </span>
                </div>
              );
            })}
          </Card>

          {/* Full Rankings Table (md+) */}
          <Card padding="none" className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] text-[13px] text-[var(--muted)] bg-[var(--soft)]/60">
                  <th className="py-3.5 px-5 font-semibold w-20">{t.table.rank}</th>
                  <th className="py-3.5 px-5 font-semibold">{t.table.student}</th>
                  <th className="py-3.5 px-5 font-semibold">{t.table.level}</th>
                  <th className="py-3.5 px-5 font-semibold text-right">{t.table.completed}</th>
                  <th className="py-3.5 px-5 font-semibold text-right">{t.table.streak}</th>
                  <th className="py-3.5 px-5 font-semibold text-right">{t.table.totalXp}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)] text-[14px]">
                {filteredEntries.map((entry) => {
                  const campusMeta = [entry.campus, entry.classGroup].filter(Boolean).join(' · ');
                  return (
                    <tr
                      key={entry.id}
                      className={`transition-colors ${
                        entry.isCurrentUser
                          ? 'bg-[var(--green-light)]/55'
                          : 'hover:bg-[var(--soft)]/50'
                      }`}
                    >
                      <td className="py-3.5 px-5 font-bold tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          {entry.rank === 1 && <Trophy className="w-4 h-4 text-[#D97706]" />}
                          <span className={entry.rank <= 3 ? 'text-[var(--ink)]' : 'text-[var(--muted)]'}>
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
                            <p className="font-semibold text-[var(--ink)]">
                              {entry.name}
                              {entry.isCurrentUser && (
                                <span className="ml-2 text-[12px] font-semibold text-[var(--pink)]">
                                  {t.youBadge}
                                </span>
                              )}
                            </p>
                            {campusMeta && (
                              <p className="text-[12px] text-[var(--muted)]">{campusMeta}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-[13px] tabular-nums text-[var(--muted)]">
                        Lv. {entry.level}
                      </td>
                      <td className="py-3.5 px-5 text-right text-[13px] tabular-nums text-[var(--muted)]">
                        <span className="inline-flex items-center gap-1 justify-end">
                          <BookCheck className="w-4 h-4 text-[var(--green)]" />
                          {entry.completedFiles}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right text-[13px] font-semibold tabular-nums text-[#D97706]">
                        <span className="inline-flex items-center gap-1 justify-end">
                          <Flame className="w-4 h-4" />
                          {entry.streakCount} {t.daysUnit}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right font-bold tabular-nums text-[var(--ink)]">
                        {entry.xp} XP
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Check,
  Clock,
  GraduationCap,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
  FileText,
  CalendarPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { useLitWorkspace } from '../hooks/useLitWorkspace';
import {
  formatDeadlineCountdown,
  getCourseColor,
  getDeadlineUrgency,
  getUrgencyColorClasses,
  loadIcalEvents,
  parseIcsContent,
  saveIcalEvents,
  UnifiedDeadline,
  validateSafeLmsUrl,
} from '../lib/litStore';
import { Button, Card, SegmentedControl } from '../components/ui';

type TaskSegment = 'week' | 'all' | 'done';

function getDayGroupLabel(dueIso: string): { key: string; label: string; sortKey: number } {
  const now = new Date();
  const due = new Date(dueIso);
  if (Number.isNaN(due.getTime())) {
    return { key: 'unknown', label: 'Tanpa tanggal', sortKey: 9999999999999 };
  }
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDue = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const dayDiff = Math.round((startDue - startToday) / (24 * 60 * 60 * 1000));

  if (dayDiff < 0) return { key: 'overdue', label: 'Terlambat', sortKey: startDue - 1000 };
  if (dayDiff === 0) return { key: 'today', label: 'Hari ini', sortKey: startDue };
  if (dayDiff === 1) return { key: 'tomorrow', label: 'Besok', sortKey: startDue };

  const label = due.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  return { key: due.toISOString().slice(0, 10), label, sortKey: startDue };
}

export function TasksPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { files, addReminder, showToast } = useApp();
  const { startFocus } = useFocusTimer();
  const {
    uid,
    deadlines,
    courses,
    toggleDeadlineDone,
    snoozeDeadline,
    removeDeadline,
    refreshLitState,
  } = useLitWorkspace();

  const initialCourse = searchParams.get('course') || 'all';
  const [segment, setSegment] = useState<TaskSegment>('week');
  const [selectedCourse, setSelectedCourse] = useState<string>(initialCourse);
  const [sheetOpen, setSheetOpen] = useState(searchParams.get('new') === '1');
  const [icalOpen, setIcalOpen] = useState(searchParams.get('import') === 'ical');

  // Add Task bottom sheet form
  const [title, setTitle] = useState('');
  const [courseName, setCourseName] = useState(courses[0]?.code || '');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}T23:59`;
  });
  const [notes, setNotes] = useState('');
  const [linkedFileId, setLinkedFileId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // iCal import modal state
  const [icalUrl, setIcalUrl] = useState('');
  const [icalRawText, setIcalRawText] = useState('');
  const [icalError, setIcalError] = useState<string | null>(null);
  const icalFileRef = useRef<HTMLInputElement | null>(null);

  // Touch swipe tracking per row
  const touchStartXRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const paramCourse = searchParams.get('course');
    if (paramCourse) setSelectedCourse(paramCourse);
    if (searchParams.get('new') === '1') setSheetOpen(true);
    if (searchParams.get('import') === 'ical') setIcalOpen(true);
  }, [searchParams]);

  const courseChips = useMemo(() => {
    const set = new Set<string>();
    courses.forEach((c) => set.add(c.code));
    deadlines.forEach((d) => {
      if (d.courseShortname) set.add(d.courseShortname);
    });
    return Array.from(set);
  }, [courses, deadlines]);

  const filtered = useMemo(() => {
    const weekEnd = Date.now() + 7 * 24 * 60 * 60 * 1000;
    return deadlines.filter((d) => {
      if (selectedCourse !== 'all' && d.courseShortname !== selectedCourse) return false;
      if (segment === 'done') return d.isCompleted;
      if (d.isCompleted) return false;
      if (segment === 'week') {
        return new Date(d.dueDate).getTime() <= weekEnd;
      }
      return true;
    });
  }, [deadlines, segment, selectedCourse]);

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; sortKey: number; items: UnifiedDeadline[] }>();
    filtered.forEach((item) => {
      const grp = getDayGroupLabel(item.dueDate);
      const existing = map.get(grp.key);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(grp.key, { label: grp.label, sortKey: grp.sortKey, items: [item] });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.sortKey - b.sortKey);
  }, [filtered]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const isoDue = new Date(dueDate).toISOString();
      const noteWithFile = linkedFileId
        ? `${notes.trim()}${notes.trim() ? '\n' : ''}[materi:${linkedFileId}]`
        : notes.trim();
      await addReminder({
        title: title.trim(),
        courseShortname: courseName.trim() || 'Umum',
        dueDate: isoDue,
        notes: noteWithFile || undefined,
      });
      setTitle('');
      setNotes('');
      setLinkedFileId('');
      setSheetOpen(false);
      if (searchParams.get('new')) {
        searchParams.delete('new');
        setSearchParams(searchParams, { replace: true });
      }
      showToast('Tugas ditambahkan', 'Sudah masuk ke daftar tenggatmu.', 'sage');
    } catch (err: any) {
      showToast('Gagal menyimpan tugas', err?.message || 'Coba lagi sebentar.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportIcsText = (rawText: string) => {
    const parsed = parseIcsContent(rawText);
    if (parsed.length === 0) {
      setIcalError('Tidak ditemukan jadwal (VEVENT) di file atau teks iCal tersebut.');
      return;
    }
    const existing = loadIcalEvents(uid);
    const existingIds = new Set(existing.map((e) => e.id));
    const merged = [...existing, ...parsed.filter((p) => !existingIds.has(p.id))];
    saveIcalEvents(uid, merged);
    refreshLitState();
    setIcalOpen(false);
    setIcalRawText('');
    setIcalUrl('');
    setIcalError(null);
    showToast(`${parsed.length} jadwal diimpor`, 'Tenggat dari kalender sudah tampil di Tugas.', 'sage');
  };

  const handleIcalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    handleImportIcsText(text);
    e.target.value = '';
  };

  const handleImportIcalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIcalError(null);
    if (icalRawText.trim()) {
      handleImportIcsText(icalRawText);
      return;
    }
    if (icalUrl.trim()) {
      const check = validateSafeLmsUrl(icalUrl);
      if (!check.ok) {
        setIcalError(check.error || 'Tautan tidak valid.');
        return;
      }
      try {
        const res = await fetch(icalUrl.trim());
        if (!res.ok) throw new Error('Portal memblokir unduhan langsung (CORS).');
        const text = await res.text();
        handleImportIcsText(text);
      } catch {
        setIcalError(
          'Browser memblokir ambil tautan lintas-domain. Unduh file .ics dari kalender LMS lalu unggah di atas.'
        );
      }
      return;
    }
    setIcalError('Unggah file .ics atau tempel isi kalender iCal terlebih dahulu.');
  };

  const handleFocusTask = (item: UnifiedDeadline) => {
    startFocus({
      id: item.id,
      title: item.title,
      courseName: item.courseShortname,
      fileId: item.linkedFileId || null,
    });
    navigate('/lobby');
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header + Segmented Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold text-[var(--ink)]">Tugas</h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-0.5">
            Semua tenggat dari LMS, kalender, dan catatan manualmu.
          </p>
        </div>

        <SegmentedControl<TaskSegment>
          size="sm"
          value={segment}
          onChange={setSegment}
          ariaLabel="Filter daftar tugas"
          options={[
            { value: 'week', label: 'Minggu ini' },
            { value: 'all', label: 'Semua' },
            { value: 'done', label: 'Selesai' },
          ]}
        />
      </div>

      {/* Course filter chips */}
      {courseChips.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedCourse('all')}
            className={`min-h-[38px] px-3.5 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              selectedCourse === 'all'
                ? 'bg-[var(--brand)] text-white dark:text-[#13122B]'
                : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            Semua mata kuliah
          </button>
          {courseChips.map((code) => {
            const active = selectedCourse === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedCourse(code)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--brand)] text-white dark:text-[#13122B]'
                    : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? 'currentColor' : getCourseColor(code) }}
                />
                <span>{code}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Grouped Task Rows */}
      {grouped.length === 0 ? (
        <Card padding="lg" className="text-center space-y-3">
          <p className="font-display text-[18px] font-bold text-[var(--ink)]">
            {segment === 'done'
              ? 'Belum ada tugas selesai'
              : segment === 'week'
                ? 'Minggu ini belum ada tugas tersisa'
                : 'Belum ada tugas tercatat'}
          </p>
          <p className="text-[14px] text-[var(--muted)] max-w-sm mx-auto">
            Tambahkan tugas manual, impor file kalender .ics, atau hubungkan LMS kampusmu.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setSheetOpen(true)}>
              + Tambah tugas
            </Button>
            <Button variant="ghost" size="sm" onClick={() => navigate('/integrations/lms')}>
              Hubungkan LMS
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {grouped.map((group) => (
            <section key={group.label} className="space-y-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)] px-1">
                {group.label}
              </h2>
              <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)] overflow-hidden">
                {group.items.map((item) => {
                  const urgency = getDeadlineUrgency(item.dueDate, item.isCompleted);
                  const colors = getUrgencyColorClasses(urgency);
                  const countdown = formatDeadlineCountdown(item.dueDate, item.isCompleted);

                  return (
                    <div
                      key={item.id}
                      onTouchStart={(e) => {
                        touchStartXRef.current[item.id] = e.touches[0]?.clientX ?? 0;
                      }}
                      onTouchEnd={(e) => {
                        const startX = touchStartXRef.current[item.id];
                        const endX = e.changedTouches[0]?.clientX ?? startX;
                        const delta = endX - startX;
                        if (delta > 65) {
                          void toggleDeadlineDone(item);
                          showToast(
                            item.isCompleted ? 'Tugas dibuka lagi' : 'Tugas selesai!',
                            item.title,
                            'sage'
                          );
                        } else if (delta < -65 && !item.isCompleted) {
                          snoozeDeadline(item);
                          showToast('Ditunda 1 hari', item.title, 'sage');
                        }
                      }}
                      className="flex items-center gap-3 px-3.5 py-3 hover:bg-[var(--bg)]/60 transition-colors"
                    >
                      {/* 44px touch hitbox checkbox */}
                      <button
                        type="button"
                        onClick={() => void toggleDeadlineDone(item)}
                        aria-label={item.isCompleted ? 'Batalkan selesai' : 'Tandai selesai'}
                        className="inline-flex items-center justify-center w-11 h-11 -ml-1.5 rounded-full hover:bg-[var(--soft)] shrink-0 cursor-pointer"
                      >
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                            item.isCompleted
                              ? 'bg-[var(--success)] border-[var(--success)] text-white'
                              : 'border-[var(--muted)]/50 bg-[var(--surface)]'
                          }`}
                        >
                          {item.isCompleted && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
                        </span>
                      </button>

                      {/* Main title + course + source */}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className={`text-[14.5px] font-semibold leading-snug ${
                            item.isCompleted
                              ? 'line-through text-[var(--muted)]'
                              : 'text-[var(--ink)]'
                          }`}
                        >
                          {item.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted)]">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: getCourseColor(item.courseShortname) }}
                            />
                            {item.courseShortname}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            {item.source === 'lms' ? (
                              <>
                                <GraduationCap className="w-3 h-3" />
                                <span>LMS</span>
                              </>
                            ) : item.source === 'ical' ? (
                              <>
                                <Calendar className="w-3 h-3" />
                                <span>Kalender</span>
                              </>
                            ) : (
                              <>
                                <FileText className="w-3 h-3" />
                                <span>Manual</span>
                              </>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Countdown + quick actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono text-[12px] font-semibold tabular-nums mr-1 ${colors.text}`}
                        >
                          {countdown}
                        </span>

                        {!item.isCompleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleFocusTask(item)}
                              title="Kerjakan dengan timer fokus"
                              aria-label="Kerjakan tugas ini"
                              className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--brand)] hover:bg-[var(--brand-50)] transition-colors cursor-pointer"
                            >
                              <Play className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                snoozeDeadline(item);
                                showToast('Ditunda 1 hari', item.title, 'sage');
                              }}
                              title="Tunda 1 hari"
                              aria-label="Tunda 1 hari"
                              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
                            >
                              <Clock className="w-4 h-4" />
                            </button>
                          </>
                        )}

                        {item.source !== 'lms' && (
                          <button
                            type="button"
                            onClick={() => void removeDeadline(item)}
                            title="Hapus tugas"
                            aria-label="Hapus tugas"
                            className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--muted)] hover:text-[var(--urgent)] hover:bg-[var(--urgent-50)] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Footer link: Impor tautan kalender (iCal) */}
      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--muted)]">
        <p className="text-[12px]">
          Tips sentuh: geser kanan untuk selesai, geser kiri untuk tunda 1 hari.
        </p>
        <button
          type="button"
          onClick={() => setIcalOpen(true)}
          className="inline-flex items-center gap-1.5 font-semibold text-[var(--brand)] hover:underline cursor-pointer"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>Impor tautan kalender (iCal)</span>
        </button>
      </div>

      {/* Single Coral FAB "+ Tugas" */}
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        className="fixed bottom-[82px] lg:bottom-8 right-5 lg:right-8 z-30 inline-flex items-center gap-2 min-h-[50px] px-5 rounded-full bg-[var(--action)] hover:bg-[var(--action-hover)] text-[var(--ink-on-action)] font-semibold text-[14.5px] shadow-[var(--shadow-soft)] transition-transform active:scale-95 cursor-pointer"
      >
        <Plus className="w-5 h-5" />
        <span>Tugas</span>
      </button>

      {/* Bottom Sheet (20px radius): Tambah Tugas */}
      <AnimatePresence>
        {sheetOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSheetOpen(false)}
              className="fixed inset-0 bg-[#1B1A3A]/45"
            />
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-task-title"
              className="relative z-10 w-full sm:max-w-lg rounded-t-[20px] sm:rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)] max-h-[90vh] overflow-y-auto"
            >
              <div className="w-10 h-1 rounded-full bg-[var(--line)] mx-auto mb-4 sm:hidden" />
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2
                  id="add-task-title"
                  className="font-display text-[20px] font-bold text-[var(--ink)]"
                >
                  Tambah tugas baru
                </h2>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  aria-label="Tutup"
                  className="p-2 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddTask} className="space-y-4">
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1">
                    Judul tugas
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Laporan Praktikum Modul 3"
                    className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1">
                      Mata kuliah
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      placeholder="Contoh: WIA2001 / Kalkulus"
                      className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1">
                      Tenggat
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] font-mono text-[var(--ink)]"
                    />
                  </div>
                </div>

                {files.length > 0 && (
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1">
                      Tautkan materi (opsional)
                    </label>
                    <select
                      value={linkedFileId}
                      onChange={(e) => setLinkedFileId(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)]"
                    >
                      <option value="">Tidak ada materi ditautkan</option>
                      {files.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[13px] font-semibold text-[var(--ink)] mb-1">
                    Catatan (opsional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={450}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Poin penting, format pengumpulan, atau pembagian kelompok..."
                    className="w-full p-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[14px] text-[var(--ink)] resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button variant="ghost" onClick={() => setSheetOpen(false)}>
                    Batal
                  </Button>
                  <Button variant="primary" size="lg" type="submit" disabled={submitting}>
                    {submitting ? 'Menyimpan...' : 'Simpan tugas'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Impor Kalender iCal (.ics) */}
      <AnimatePresence>
        {icalOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIcalOpen(false)}
              className="fixed inset-0 bg-[#1B1A3A]/45"
            />
            <motion.div
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="ical-modal-title"
              className="relative z-10 w-full sm:max-w-lg rounded-t-[20px] sm:rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)] space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <h2
                  id="ical-modal-title"
                  className="font-display text-[20px] font-bold text-[var(--ink)]"
                >
                  Impor kalender (iCal / .ics)
                </h2>
                <button
                  type="button"
                  onClick={() => setIcalOpen(false)}
                  aria-label="Tutup"
                  className="p-2 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">
                Cocok kalau LMS kampusmu belum didukung langsung. Ekspor kalender Moodle / Google Calendar ke format <span className="font-mono">.ics</span> lalu unggah di sini.
              </p>

              <div>
                <input
                  ref={icalFileRef}
                  type="file"
                  accept=".ics,text/calendar"
                  onChange={handleIcalFileChange}
                  className="hidden"
                />
                <Button
                  variant="brand"
                  size="md"
                  fullWidth
                  onClick={() => icalFileRef.current?.click()}
                  leftIcon={<Upload className="w-4 h-4" />}
                >
                  Pilih file .ics dari perangkat
                </Button>
              </div>

              <form onSubmit={handleImportIcalSubmit} className="space-y-3">
                <div>
                  <label className="block text-[12.5px] font-semibold text-[var(--ink)] mb-1">
                    Atau masukkan tautan HTTPS .ics
                  </label>
                  <input
                    type="url"
                    value={icalUrl}
                    onChange={(e) => setIcalUrl(e.target.value)}
                    placeholder="https://portal-kampus.ac.id/calendar/export.ics"
                    className="w-full min-h-[44px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[13.5px] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-[var(--ink)] mb-1">
                    Atau tempel isi teks VCALENDAR
                  </label>
                  <textarea
                    rows={3}
                    value={icalRawText}
                    onChange={(e) => setIcalRawText(e.target.value)}
                    placeholder="BEGIN:VCALENDAR ..."
                    className="w-full p-3 rounded-[10px] border border-[var(--line)] bg-[var(--bg)] text-[12.5px] font-mono text-[var(--ink)] resize-none"
                  />
                </div>

                {icalError && (
                  <p className="text-[12.5px] font-medium text-[var(--urgent)]">{icalError}</p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="ghost" onClick={() => setIcalOpen(false)}>
                    Batal
                  </Button>
                  <Button variant="primary" type="submit">
                    Impor sekarang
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

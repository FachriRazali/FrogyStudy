import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  FileWarning,
  GraduationCap,
  History,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { calculateAttendanceSummary, formatAttendanceWarning } from '../lib/attendanceMath';
import { doesOccMatch } from '../lib/attendanceSchedule';
import {
  AttendanceCourseItem,
  AttendanceRecordItem,
  AttendanceSessionType,
  AttendanceStatusKey,
} from '../types';
import { Button } from './ui';

interface ManualAttendanceTrackerProps {
  connectedToSpectrum: boolean;
  spectrumExpired?: boolean;
  onSyncNow?: () => Promise<void>;
  syncingNow?: boolean;
  onReconnectSpectrum?: () => void;
  filterSpace?: 'both' | 'lecture' | 'tutorial';
  searchQuery?: string;
  courseOccMap?: Record<string, string>;
  filterSessionsByOcc?: boolean;
  moodleCourses?: Array<{
    id: string;
    moodleCourseId: number;
    shortname: string;
    fullname?: string;
  }>;
  hideSyncButton?: boolean;
}

function getTodayDateInput(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

function statusMeta(status: AttendanceStatusKey, isEn: boolean) {
  switch (status) {
    case 'present':
      return {
        label: isEn ? 'Present' : 'Hadir',
        cls: 'bg-[#E3F4EA] text-[#175B3D] border-[#2F9E6B]/30 dark:bg-[#193A2B] dark:text-[#7CE0B0]',
      };
    case 'late':
      return {
        label: isEn ? 'Late' : 'Terlambat',
        cls: 'bg-[#FFF3D6] text-[#92580A] border-[#D97706]/30 dark:bg-[#3A2B14] dark:text-[#F6C873]',
      };
    case 'excused':
      return {
        label: isEn ? 'MC / Excused' : 'MC / Izin',
        cls: 'bg-[#E6EEFB] text-[#254F9F] border-[#3B6FD6]/30 dark:bg-[#1A2945] dark:text-[#9BC0FF]',
      };
    case 'absent':
      return {
        label: isEn ? 'Absent' : 'Tidak Hadir',
        cls: 'bg-[#FEE2E2] text-[#B91C1C] border-[#DC2626]/30 dark:bg-[#3A1E1E] dark:text-[#FCA5A5]',
      };
  }
}

export function ManualAttendanceTracker({
  connectedToSpectrum,
  spectrumExpired = false,
  onSyncNow,
  syncingNow = false,
  onReconnectSpectrum,
  filterSpace = 'both',
  searchQuery = '',
  courseOccMap = {},
  filterSessionsByOcc = true,
  moodleCourses = [],
  hideSyncButton = false,
}: ManualAttendanceTrackerProps) {
  const {
    attendanceCourses,
    attendanceRecords,
    language,
    showToast,
    upsertAttendanceTrackerCourse,
    deleteAttendanceTrackerCourse,
    logAttendanceTrackerRecord,
    updateAttendanceTrackerRecord,
    deleteAttendanceTrackerRecord,
  } = useApp();

  const isEn = language === 'en';

  // Add / Edit course modal state
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<AttendanceCourseItem | null>(null);
  const [courseCodeInput, setCourseCodeInput] = useState('');
  const [courseNameInput, setCourseNameInput] = useState('');
  const [sessionTypeInput, setSessionTypeInput] = useState<AttendanceSessionType>('lecture');
  const [occInput, setOccInput] = useState('');
  const [totalClassesInput, setTotalClassesInput] = useState(14);
  const [thresholdInput, setThresholdInput] = useState(80);
  const [savingCourse, setSavingCourse] = useState(false);

  // Per-course quick log & history state
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [loggingCourseKey, setLoggingCourseKey] = useState<string | null>(null);
  const [customLogCourseId, setCustomLogCourseId] = useState<string | null>(null);
  const [customLogDate, setCustomLogDate] = useState<string>(() => getTodayDateInput());
  const [customLogNote, setCustomLogNote] = useState('');
  const [editingRecord, setEditingRecord] = useState<AttendanceRecordItem | null>(null);
  const [editRecordStatus, setEditRecordStatus] = useState<AttendanceStatusKey>('present');
  const [editRecordDate, setEditRecordDate] = useState('');
  const [editRecordNote, setEditRecordNote] = useState('');
  const [savingRecordEdit, setSavingRecordEdit] = useState(false);

  const [importingMoodleCourses, setImportingMoodleCourses] = useState(false);

  const visibleCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attendanceCourses.filter((c) => {
      if (filterSpace !== 'both' && c.sessionType !== filterSpace) return false;
      if (filterSessionsByOcc && c.occ?.trim()) {
        const matched = moodleCourses.find(
          (mc) =>
            (c.moodleCourseId && mc.moodleCourseId === c.moodleCourseId) ||
            mc.shortname.toLowerCase() === c.courseCode.toLowerCase()
        );
        const targetOcc = matched ? courseOccMap[matched.id] : undefined;
        if (targetOcc?.trim() && !doesOccMatch(c.occ, targetOcc)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        c.courseCode.toLowerCase().includes(q) ||
        c.courseName.toLowerCase().includes(q) ||
        (c.occ || '').toLowerCase().includes(q)
      );
    });
  }, [attendanceCourses, filterSpace, searchQuery, filterSessionsByOcc, moodleCourses, courseOccMap]);

  const unaddedMoodleCourses = useMemo(() => {
    if (moodleCourses.length === 0) return [];
    const targetType: AttendanceSessionType = filterSpace === 'tutorial' ? 'tutorial' : 'lecture';
    return moodleCourses.filter((mc) => {
      return !attendanceCourses.some((ac) => {
        const sameCourse =
          (mc.moodleCourseId && ac.moodleCourseId === mc.moodleCourseId) ||
          ac.courseCode.trim().toLowerCase() === mc.shortname.trim().toLowerCase();
        if (!sameCourse) return false;
        if (filterSpace === 'both') return true;
        return ac.sessionType === targetType;
      });
    });
  }, [attendanceCourses, filterSpace, moodleCourses]);

  const recordsByCourse = useMemo(() => {
    const map = new Map<string, AttendanceRecordItem[]>();
    for (const rec of attendanceRecords) {
      const list = map.get(rec.attendanceCourseId) || [];
      list.push(rec);
      map.set(rec.attendanceCourseId, list);
    }
    return map;
  }, [attendanceRecords]);

  const openAddCourseModal = () => {
    setEditingCourse(null);
    setCourseCodeInput('');
    setCourseNameInput('');
    setSessionTypeInput(filterSpace === 'tutorial' ? 'tutorial' : 'lecture');
    setOccInput('');
    setTotalClassesInput(14);
    setThresholdInput(80);
    setCourseModalOpen(true);
  };

  const openEditCourseModal = (course: AttendanceCourseItem) => {
    setEditingCourse(course);
    setCourseCodeInput(course.courseCode);
    setCourseNameInput(course.courseName);
    setSessionTypeInput(course.sessionType);
    setOccInput(course.occ || '');
    setTotalClassesInput(course.totalRequiredClasses);
    setThresholdInput(course.minThresholdPercent);
    setCourseModalOpen(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCodeInput.trim() || !courseNameInput.trim()) return;
    setSavingCourse(true);
    try {
      await upsertAttendanceTrackerCourse({
        id: editingCourse?.id,
        courseCode: courseCodeInput.trim().toUpperCase(),
        courseName: courseNameInput.trim(),
        sessionType: sessionTypeInput,
        occ: occInput.trim() || null,
        totalRequiredClasses: Math.max(1, Math.min(200, Number(totalClassesInput) || 14)),
        minThresholdPercent: Math.max(1, Math.min(100, Number(thresholdInput) || 80)),
        syncSource: editingCourse?.syncSource || 'manual',
        apiRestricted: editingCourse?.apiRestricted ?? false,
        restrictionReason: editingCourse?.restrictionReason ?? null,
        moodleCourseId: editingCourse?.moodleCourseId ?? null,
      });
      setCourseModalOpen(false);
      showToast(
        editingCourse
          ? isEn
            ? 'Course updated!'
            : 'Mata kuliah diperbarui!'
          : isEn
            ? 'Course added to tracker!'
            : 'Mata kuliah ditambahkan!',
        courseCodeInput.trim().toUpperCase(),
        'sage'
      );
    } catch (err: any) {
      showToast(err?.message || (isEn ? 'Failed to save course' : 'Gagal menyimpan mata kuliah'), undefined, 'error');
    } finally {
      setSavingCourse(false);
    }
  };

  const handleDeleteCourse = async (course: AttendanceCourseItem) => {
    try {
      await deleteAttendanceTrackerCourse(course.id);
      showToast(
        isEn ? 'Course removed' : 'Mata kuliah dihapus',
        course.courseCode,
        'sage'
      );
    } catch (err: any) {
      showToast(err?.message || (isEn ? 'Failed to delete course' : 'Gagal menghapus mata kuliah'), undefined, 'error');
    }
  };

  const handleQuickImportCourse = async (
    mc: { id: string; moodleCourseId: number; shortname: string; fullname?: string },
    targetType?: AttendanceSessionType
  ) => {
    const sessionType: AttendanceSessionType =
      targetType || (filterSpace === 'tutorial' ? 'tutorial' : 'lecture');
    setImportingMoodleCourses(true);
    try {
      await upsertAttendanceTrackerCourse({
        moodleCourseId: mc.moodleCourseId,
        courseCode: mc.shortname.trim().toUpperCase(),
        courseName: (mc.fullname || mc.shortname).trim(),
        sessionType,
        occ: courseOccMap[mc.id]?.trim() || null,
        totalRequiredClasses: 14,
        minThresholdPercent: 80,
        syncSource: 'manual',
      });
      showToast(
        isEn ? 'Course imported to tracker!' : 'Matkul ditambahkan ke pelacak!',
        `${mc.shortname} · ${sessionType === 'tutorial' ? 'Tutorial' : 'Lecture'}`,
        'sage'
      );
    } catch (err: any) {
      showToast(
        err?.message || (isEn ? 'Failed to import course' : 'Gagal menambahkan matkul'),
        undefined,
        'error'
      );
    } finally {
      setImportingMoodleCourses(false);
    }
  };

  const handleImportAllMoodleCourses = async () => {
    if (unaddedMoodleCourses.length === 0) return;
    const sessionType: AttendanceSessionType = filterSpace === 'tutorial' ? 'tutorial' : 'lecture';
    setImportingMoodleCourses(true);
    try {
      for (const mc of unaddedMoodleCourses) {
        await upsertAttendanceTrackerCourse({
          moodleCourseId: mc.moodleCourseId,
          courseCode: mc.shortname.trim().toUpperCase(),
          courseName: (mc.fullname || mc.shortname).trim(),
          sessionType,
          occ: courseOccMap[mc.id]?.trim() || null,
          totalRequiredClasses: 14,
          minThresholdPercent: 80,
          syncSource: 'manual',
        });
      }
      showToast(
        isEn
          ? `${unaddedMoodleCourses.length} courses imported!`
          : `${unaddedMoodleCourses.length} matkul berhasil ditambahkan!`,
        sessionType === 'tutorial' ? 'Tutorial Tracker' : 'Lecture Tracker',
        'sage'
      );
    } catch (err: any) {
      showToast(
        err?.message || (isEn ? 'Failed to import courses' : 'Gagal menambahkan matkul'),
        undefined,
        'error'
      );
    } finally {
      setImportingMoodleCourses(false);
    }
  };

  const handleQuickLog = async (
    course: AttendanceCourseItem,
    status: AttendanceStatusKey,
    overrideDate?: string,
    overrideNote?: string
  ) => {
    const key = `${course.id}:${status}`;
    setLoggingCourseKey(key);
    try {
      await logAttendanceTrackerRecord({
        attendanceCourseId: course.id,
        course,
        occ: course.occ || null,
        status,
        sessionDate: overrideDate || new Date().toISOString(),
        note: overrideNote ?? (customLogCourseId === course.id ? customLogNote.trim() : ''),
        source: 'manual',
      });
      if (customLogCourseId === course.id) {
        setCustomLogNote('');
        setCustomLogCourseId(null);
      }
      const meta = statusMeta(status, isEn);
      showToast(
        isEn ? `Logged ${meta.label}` : `Tercatat: ${meta.label}`,
        `${course.courseCode}${course.occ ? ` · ${course.occ}` : ''}`,
        status === 'absent' ? 'pink' : 'sage'
      );
    } catch (err: any) {
      showToast(err?.message || (isEn ? 'Failed to log attendance' : 'Gagal mencatat presensi'), undefined, 'error');
    } finally {
      setLoggingCourseKey(null);
    }
  };

  const handleSaveRecordEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setSavingRecordEdit(true);
    try {
      await updateAttendanceTrackerRecord(editingRecord.id, {
        status: editRecordStatus,
        sessionDate: editRecordDate ? new Date(editRecordDate).toISOString() : editingRecord.sessionDate,
        note: editRecordNote.trim(),
      });
      setEditingRecord(null);
      showToast(
        isEn ? 'Attendance session updated' : 'Sesi presensi diperbarui',
        editingRecord.courseCode,
        'sage'
      );
    } catch (err: any) {
      showToast(err?.message || (isEn ? 'Failed to update session' : 'Gagal memperbarui sesi'), undefined, 'error');
    } finally {
      setSavingRecordEdit(false);
    }
  };

  const handleDeleteRecord = async (rec: AttendanceRecordItem) => {
    try {
      await deleteAttendanceTrackerRecord(rec.id);
      showToast(isEn ? 'Session deleted' : 'Catatan sesi dihapus', rec.courseCode, 'sage');
    } catch (err: any) {
      showToast(err?.message || (isEn ? 'Failed to delete session' : 'Gagal menghapus sesi'), undefined, 'error');
    }
  };

  return (
    <div className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-display text-[17px] font-semibold text-[var(--ink)]">
              {isEn ? 'Course Attendance & UM 80% Tracker' : 'Pelacak Kehadiran & Aturan Minimum 80%'}
            </h4>
            <span className="text-[12px] text-[var(--muted)] tabular-nums">
              · {visibleCourses.length} {isEn ? 'tracked' : 'matkul dipantau'}
            </span>
          </div>
          <p className="text-[13px] text-[var(--muted)]">
            {isEn
              ? 'Synced courses update automatically from SPeCTRUM. Add or edit any course manually anytime with 1-click session logging.'
              : 'Matkul SPeCTRUM otomatis tersinkron. Kamu juga bisa menambah/mengedit matkul & mencatat sesi 1-klik kapan saja.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!hideSyncButton && connectedToSpectrum && onSyncNow && (
            <Button
              variant="secondary"
              size="sm"
              disabled={syncingNow}
              onClick={() => void onSyncNow()}
              leftIcon={<RefreshCw className={`w-4 h-4 ${syncingNow ? 'animate-spin' : ''}`} />}
            >
              {syncingNow ? (isEn ? 'Syncing...' : 'Menyinkronkan...') : isEn ? 'Sync Now' : 'Sync Sekarang'}
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={openAddCourseModal}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            {isEn ? 'Add Course' : 'Tambah Matkul'}
          </Button>
        </div>
      </div>

      {/* Expired Token Notice inside Attendance */}
      {spectrumExpired && (
        <div className="rounded-[14px] border border-[#D97706]/40 bg-[#FFF3D6] dark:bg-[#3A2B14] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-[13px] text-[#92580A] dark:text-[#F6C873]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {isEn
                ? 'Your SPeCTRUM Moodle token expired. Manual logging still works, or reconnect to resume auto-sync.'
                : 'Token SPeCTRUM Moodle kedaluwarsa. Pencatatan manual tetap berfungsi, atau sambungkan ulang untuk auto-sync.'}
            </span>
          </div>
          {onReconnectSpectrum && (
            <button
              type="button"
              onClick={onReconnectSpectrum}
              className="min-h-[36px] px-3.5 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isEn ? 'Reconnect SPeCTRUM' : 'Sambungkan Ulang'}
            </button>
          )}
        </div>
      )}

      {/* Quick Import Enrolled SPeCTRUM Courses not yet in this tracker mode */}
      {unaddedMoodleCourses.length > 0 && (
        <div className="rounded-[14px] border border-[var(--green)]/30 bg-[var(--green-light)]/30 px-4 py-3 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-[12.5px] font-semibold text-[var(--ink)]">
              {isEn
                ? `${unaddedMoodleCourses.length} SPeCTRUM courses aren't in ${filterSpace === 'tutorial' ? 'Tutorial' : 'Lecture'} tracker yet`
                : `${unaddedMoodleCourses.length} matkul SPeCTRUM belum masuk pelacak ${filterSpace === 'tutorial' ? 'Tutorial' : 'Lecture'}`}
            </p>
            <button
              type="button"
              disabled={importingMoodleCourses}
              onClick={() => void handleImportAllMoodleCourses()}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] disabled:opacity-60 text-white text-[12px] font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer transition-colors"
            >
              {importingMoodleCourses ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BookPlus className="w-3.5 h-3.5" />
              )}
              <span>{isEn ? 'Import All Courses' : 'Impor Semua Matkul'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {unaddedMoodleCourses.map((mc) => (
              <button
                key={mc.id}
                type="button"
                disabled={importingMoodleCourses}
                onClick={() => void handleQuickImportCourse(mc)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--green)] text-[12px] font-semibold text-[var(--ink)] cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3 text-[var(--green)]" />
                <span>{mc.shortname}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Course Cards Grid */}
      {visibleCourses.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-[var(--line)] bg-[var(--soft)]/45 p-6 text-center space-y-3">
          <div className="w-11 h-11 rounded-[14px] bg-[var(--green-light)] text-[var(--green-dark)] flex items-center justify-center mx-auto">
            <BookPlus className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-[15px] font-semibold text-[var(--ink)]">
              {isEn ? 'No tracked courses yet' : 'Belum ada mata kuliah yang dipantau'}
            </p>
            <p className="text-[13px] text-[var(--muted)]">
              {connectedToSpectrum
                ? isEn
                  ? 'Import your SPeCTRUM courses above, click "Sync Now", or click "Add Course" to start tracking manually.'
                  : 'Impor matkul SPeCTRUM di atas, klik "Sync Sekarang", atau klik "Tambah Matkul" untuk mulai secara manual.'
                : isEn
                  ? 'Click "Add Course" to track class attendance against the 80% threshold, even without connecting SPeCTRUM.'
                  : 'Klik "Tambah Matkul" untuk memantau persentase kehadiran terhadap batas 80% tanpa harus terhubung ke SPeCTRUM.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {unaddedMoodleCourses.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleImportAllMoodleCourses()}
                disabled={importingMoodleCourses}
              >
                {isEn ? 'Import SPeCTRUM Courses' : 'Impor Matkul SPeCTRUM'}
              </Button>
            )}
            {connectedToSpectrum && onSyncNow && (
              <Button variant="secondary" size="sm" onClick={() => void onSyncNow()} disabled={syncingNow}>
                {isEn ? 'Sync Now' : 'Sync Sekarang'}
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={openAddCourseModal} leftIcon={<Plus className="w-4 h-4" />}>
              {isEn ? 'Add First Course' : 'Tambah Matkul Pertama'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleCourses.map((course) => {
            const summary = calculateAttendanceSummary({
              present: course.presentCount,
              late: course.lateCount,
              excused: course.excusedCount,
              absent: course.absentCount,
              totalRequiredClasses: course.totalRequiredClasses,
              minThresholdPercent: course.minThresholdPercent,
            });
            const warningText = formatAttendanceWarning(summary, language);
            const courseRecords = (recordsByCourse.get(course.id) || []).slice().sort(
              (a, b) => new Date(b.sessionDate).getTime() - new Date(a.sessionDate).getTime()
            );
            const historyExpanded = Boolean(expandedHistoryIds[course.id]);
            const isManualMode = course.syncSource === 'manual' || course.apiRestricted;
            const thresholdLeftPct = Math.max(5, Math.min(95, course.minThresholdPercent));
            const barColor =
              summary.statusLevel === 'danger'
                ? 'bg-[#DC2626]'
                : summary.statusLevel === 'warning'
                  ? 'bg-[#D97706]'
                  : 'bg-[var(--green)]';
            const warningPanelCls =
              summary.statusLevel === 'danger'
                ? 'border-[#DC2626]/30 bg-[#FEE2E2]/80 text-[#991B1B] dark:bg-[#3A1E1E] dark:text-[#FCA5A5]'
                : summary.statusLevel === 'warning'
                  ? 'border-[#D97706]/30 bg-[#FFF3D6]/85 text-[#92580A] dark:bg-[#3A2B14] dark:text-[#F6C873]'
                  : 'border-[var(--green)]/25 bg-[var(--green-light)]/55 text-[var(--green-dark)] dark:text-[#7CE0B0]';

            return (
              <article
                key={course.id}
                className="rounded-[16px] border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3.5 hover:border-[var(--green)]/40 transition-colors"
              >
                {/* Title & Mode Indicator */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
                      <span className="font-bold text-[var(--blue)]">{course.courseCode}</span>
                      <span className="text-[var(--muted)]">·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--muted)]">
                        {course.sessionType === 'tutorial' ? (
                          <UserCheck className="w-3.5 h-3.5 text-[var(--green)]" />
                        ) : (
                          <GraduationCap className="w-3.5 h-3.5 text-[var(--blue)]" />
                        )}
                        <span>{course.sessionType === 'tutorial' ? 'Tutorial' : 'Lecture'}</span>
                      </span>
                      {course.occ && (
                        <>
                          <span className="text-[var(--muted)]">·</span>
                          <span className="font-semibold text-[var(--ink)]">{course.occ}</span>
                        </>
                      )}
                    </div>
                    <h5 className="text-[15px] font-bold text-[var(--ink)] truncate">
                      {course.courseName}
                    </h5>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      title={course.restrictionReason || undefined}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] border text-[11px] font-semibold whitespace-nowrap ${
                        !isManualMode
                          ? 'border-[var(--green)]/30 bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[#7CE0B0]'
                          : 'border-[#D97706]/30 bg-[#FFF3D6] text-[#92580A] dark:bg-[#3A2B14] dark:text-[#F6C873]'
                      }`}
                    >
                      {!isManualMode ? (
                        <ShieldCheck className="w-3 h-3" />
                      ) : (
                        <FileWarning className="w-3 h-3" />
                      )}
                      <span>
                        {!isManualMode
                          ? isEn
                            ? 'Synced via SPeCTRUM'
                            : 'Sinkron SPeCTRUM'
                          : isEn
                            ? 'Manual Mode'
                            : 'Mode Manual'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditCourseModal(course)}
                      aria-label={isEn ? 'Edit course settings' : 'Edit pengaturan matkul'}
                      className="p-1.5 rounded-[8px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCourse(course)}
                      aria-label={isEn ? 'Delete tracked course' : 'Hapus matkul'}
                      className="p-1.5 rounded-[8px] text-[var(--muted)] hover:text-[#DC2626] hover:bg-rose-500/10 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {course.restrictionReason && (
                  <p className="text-[12px] text-[var(--muted)] leading-snug">
                    {course.restrictionReason}
                  </p>
                )}

                {/* Real-time Percentage Bar + Threshold Marker */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="font-semibold text-[var(--ink)] tabular-nums">
                      {summary.attendedCount}/{summary.loggedTotal}{' '}
                      <span className="font-normal text-[var(--muted)]">
                        {isEn ? `logged (target ${course.totalRequiredClasses})` : `sesi tercatat (target ${course.totalRequiredClasses})`}
                      </span>
                    </span>
                    <span className="text-[17px] font-bold tabular-nums text-[var(--ink)]">
                      {summary.loggedTotal > 0 ? `${summary.currentPercentage}%` : '—'}
                    </span>
                  </div>

                  <div className="relative h-2 rounded-full bg-[var(--soft)] border border-[var(--line)] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${barColor}`}
                      style={{
                        width: `${summary.loggedTotal > 0 ? Math.min(100, summary.currentPercentage) : 0}%`,
                      }}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 w-0.5 bg-[var(--ink)]/50"
                      style={{ left: `${thresholdLeftPct}%` }}
                      title={`${course.minThresholdPercent}%`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--muted)] tabular-nums">
                    <span>
                      {isEn ? 'Present' : 'Hadir'}: <strong className="text-[var(--ink)]">{course.presentCount}</strong> ·{' '}
                      {isEn ? 'Late' : 'Terlambat'}: <strong className="text-[var(--ink)]">{course.lateCount}</strong> ·{' '}
                      {isEn ? 'MC' : 'Izin'}: <strong className="text-[var(--ink)]">{course.excusedCount}</strong> ·{' '}
                      {isEn ? 'Absent' : 'Absen'}: <strong className="text-[#DC2626]">{course.absentCount}</strong>
                    </span>
                    <span>
                      {isEn ? `Min ${course.minThresholdPercent}%` : `Min ${course.minThresholdPercent}%`}
                    </span>
                  </div>
                </div>

                {/* Safe-Miss / Deficit Warning & Latest Fill Status */}
                <div className={`rounded-[10px] border px-3 py-2 text-[12.5px] font-medium flex flex-col gap-1 ${warningPanelCls}`}>
                  <div className="flex items-start gap-2">
                    {summary.statusLevel === 'safe' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{warningText}</span>
                  </div>
                  {courseRecords[0] && (
                    <span className="text-[11.5px] opacity-85 pl-6 tabular-nums">
                      {isEn ? 'Last logged:' : 'Terakhir diisi:'}{' '}
                      <strong>{statusMeta(courseRecords[0].status, isEn).label}</strong> ·{' '}
                      {new Date(courseRecords[0].sessionDate).toLocaleDateString(
                        isEn ? 'en-US' : 'id-ID',
                        { day: 'numeric', month: 'short' }
                      )}
                    </span>
                  )}
                </div>

                {/* 1-Click Session Logging Actions */}
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {(
                      [
                        ['present', isEn ? '+ Present' : '+ Hadir', 'hover:border-[var(--green)] hover:bg-[var(--green-light)] hover:text-[var(--green-dark)]'],
                        ['late', isEn ? '+ Late' : '+ Terlambat', 'hover:border-[#D97706] hover:bg-[#FFF3D6] hover:text-[#92580A]'],
                        ['excused', isEn ? '+ MC / Excused' : '+ MC / Izin', 'hover:border-[var(--blue)] hover:bg-[var(--blue-light)] hover:text-[var(--blue)]'],
                        ['absent', isEn ? '+ Absent' : '+ Tidak Hadir', 'hover:border-[#DC2626] hover:bg-[#FEE2E2] hover:text-[#B91C1C]'],
                      ] as const
                    ).map(([statusKey, label, hoverCls]) => {
                      const isBusy = loggingCourseKey === `${course.id}:${statusKey}`;
                      return (
                        <button
                          key={statusKey}
                          type="button"
                          disabled={Boolean(loggingCourseKey)}
                          onClick={() => void handleQuickLog(course, statusKey)}
                          className={`inline-flex items-center justify-center gap-1 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--soft)]/50 text-[12px] font-semibold text-[var(--ink)] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${hoverCls}`}
                        >
                          {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>{label}</span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        setCustomLogCourseId((prev) => (prev === course.id ? null : course.id));
                        setCustomLogDate(getTodayDateInput());
                      }}
                      className="col-span-2 sm:col-span-2 inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12px] font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:border-[var(--green)]/50 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Custom Date / Note' : 'Tanggal / Catatan'}</span>
                    </button>
                  </div>

                  {customLogCourseId === course.id && (
                    <div className="rounded-[12px] border border-[var(--line)] bg-[var(--soft)]/45 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="datetime-local"
                        value={customLogDate}
                        onChange={(e) => setCustomLogDate(e.target.value)}
                        className="min-h-[38px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] text-[var(--ink)]"
                      />
                      <input
                        type="text"
                        value={customLogNote}
                        onChange={(e) => setCustomLogNote(e.target.value)}
                        placeholder={isEn ? 'Note (e.g. Week 7 Lab)' : 'Catatan (mis. Minggu 7)'}
                        className="min-h-[38px] px-2.5 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] text-[var(--ink)]"
                      />
                      <div className="sm:col-span-2 flex flex-wrap items-center justify-end gap-1.5">
                        {(['present', 'late', 'excused', 'absent'] as AttendanceStatusKey[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={Boolean(loggingCourseKey)}
                            onClick={() =>
                              void handleQuickLog(
                                course,
                                st,
                                customLogDate ? new Date(customLogDate).toISOString() : undefined,
                                customLogNote.trim()
                              )
                            }
                            className="min-h-[34px] px-3 py-1 rounded-[8px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[12px] font-semibold cursor-pointer"
                          >
                            {isEn ? 'Save' : 'Simpan'} · {statusMeta(st, isEn).label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Expandable Session History */}
                <div className="pt-2 border-t border-[var(--line)]">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHistoryIds((prev) => ({ ...prev, [course.id]: !prev[course.id] }))
                    }
                    className="w-full flex items-center justify-between text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer py-0.5"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" />
                      <span>
                        {isEn
                          ? `Session History (${courseRecords.length})`
                          : `Riwayat Sesi (${courseRecords.length})`}
                      </span>
                    </span>
                    {historyExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {historyExpanded && (
                    <div className="mt-2 space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {courseRecords.length === 0 ? (
                        <p className="text-[12px] text-[var(--muted)] py-2">
                          {isEn
                            ? 'No individual sessions logged yet. Use the + buttons above.'
                            : 'Belum ada catatan sesi. Gunakan tombol + di atas.'}
                        </p>
                      ) : (
                        courseRecords.map((rec) => {
                          const meta = statusMeta(rec.status, isEn);
                          const isEditingThis = editingRecord?.id === rec.id;
                          return (
                            <div
                              key={rec.id}
                              className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-[12px]"
                            >
                              {isEditingThis ? (
                                <form onSubmit={handleSaveRecordEdit} className="space-y-2">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    <select
                                      value={editRecordStatus}
                                      onChange={(e) => setEditRecordStatus(e.target.value as AttendanceStatusKey)}
                                      className="min-h-[32px] px-2 rounded-lg border border-[var(--line)] bg-[var(--soft)] text-[12px] text-[var(--ink)]"
                                    >
                                      <option value="present">{isEn ? 'Present' : 'Hadir'}</option>
                                      <option value="late">{isEn ? 'Late' : 'Terlambat'}</option>
                                      <option value="excused">{isEn ? 'MC / Excused' : 'MC / Izin'}</option>
                                      <option value="absent">{isEn ? 'Absent' : 'Tidak Hadir'}</option>
                                    </select>
                                    <input
                                      type="datetime-local"
                                      value={editRecordDate}
                                      onChange={(e) => setEditRecordDate(e.target.value)}
                                      className="min-h-[32px] px-2 rounded-lg border border-[var(--line)] bg-[var(--soft)] text-[12px] text-[var(--ink)]"
                                    />
                                  </div>
                                  <input
                                    type="text"
                                    value={editRecordNote}
                                    onChange={(e) => setEditRecordNote(e.target.value)}
                                    placeholder={isEn ? 'Session note...' : 'Catatan sesi...'}
                                    className="w-full min-h-[32px] px-2 rounded-lg border border-[var(--line)] bg-[var(--soft)] text-[12px] text-[var(--ink)]"
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingRecord(null)}
                                      className="px-2.5 py-1 rounded-lg text-[11.5px] font-semibold text-[var(--muted)] cursor-pointer"
                                    >
                                      {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={savingRecordEdit}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--green)] text-white text-[11.5px] font-semibold cursor-pointer"
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>{isEn ? 'Save' : 'Simpan'}</span>
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className={`px-1.5 py-0.5 rounded-md border text-[11px] font-semibold ${meta.cls}`}>
                                        {meta.label}
                                      </span>
                                      <span className="tabular-nums text-[var(--muted)]">
                                        {new Date(rec.sessionDate).toLocaleDateString(isEn ? 'en-US' : 'id-ID', {
                                          day: 'numeric',
                                          month: 'short',
                                          year: 'numeric',
                                        })}
                                      </span>
                                      {rec.source === 'spectrum' && (
                                        <span className="text-[11px] text-[var(--green-dark)] font-medium">
                                          · SPeCTRUM
                                        </span>
                                      )}
                                    </div>
                                    {rec.note && (
                                      <p className="text-[var(--muted)] truncate mt-0.5">{rec.note}</p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingRecord(rec);
                                        setEditRecordStatus(rec.status);
                                        setEditRecordDate(
                                          new Date(
                                            new Date(rec.sessionDate).getTime() -
                                              new Date().getTimezoneOffset() * 60_000
                                          )
                                            .toISOString()
                                            .slice(0, 16)
                                        );
                                        setEditRecordNote(rec.note || '');
                                      }}
                                      aria-label={isEn ? 'Edit session' : 'Edit sesi'}
                                      className="p-1 rounded text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteRecord(rec)}
                                      aria-label={isEn ? 'Delete session' : 'Hapus sesi'}
                                      className="p-1 rounded text-[var(--muted)] hover:text-[#DC2626] cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Course Modal */}
      {courseModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingCourse ? (isEn ? 'Edit Course' : 'Edit Mata Kuliah') : isEn ? 'Add Course' : 'Tambah Mata Kuliah'}
        >
          <div
            onClick={() => setCourseModalOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleSaveCourse}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-md rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[19px] font-semibold text-[var(--ink)]">
                {editingCourse
                  ? isEn
                    ? 'Edit Tracked Course'
                    : 'Edit Mata Kuliah'
                  : isEn
                    ? 'Add Course to Tracker'
                    : 'Tambah Mata Kuliah'}
              </h3>
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12.5px] font-semibold text-[var(--muted)] mb-1">
                  {isEn ? 'Course Code' : 'Kode Matkul'}
                </label>
                <input
                  type="text"
                  required
                  value={courseCodeInput}
                  onChange={(e) => setCourseCodeInput(e.target.value)}
                  placeholder="WIX2002"
                  className="w-full min-h-[42px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[var(--muted)] mb-1">
                  {isEn ? 'Class Type' : 'Jenis Kelas'}
                </label>
                <select
                  value={sessionTypeInput}
                  onChange={(e) => setSessionTypeInput(e.target.value as AttendanceSessionType)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                >
                  <option value="lecture">Lecture</option>
                  <option value="tutorial">Tutorial</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Course Name' : 'Nama Mata Kuliah'}
              </label>
              <input
                type="text"
                required
                value={courseNameInput}
                onChange={(e) => setCourseNameInput(e.target.value)}
                placeholder={isEn ? 'Project Management' : 'Manajemen Proyek'}
                className="w-full min-h-[42px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12.5px] font-semibold text-[var(--muted)] mb-1">
                  {isEn ? 'Occ / Group' : 'Occ / Grup'}
                </label>
                <input
                  type="text"
                  value={occInput}
                  onChange={(e) => setOccInput(e.target.value)}
                  placeholder="Occ 2"
                  className="w-full min-h-[42px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-semibold text-[var(--muted)] mb-1">
                  {isEn ? 'Total Classes' : 'Total Pertemuan'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={totalClassesInput}
                  onChange={(e) => setTotalClassesInput(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-semibold text-[var(--muted)] mb-1">
                  {isEn ? 'Min Threshold %' : 'Target Min %'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 rounded-[12px] border border-[var(--line)] bg-[var(--soft)] text-[14px] tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setCourseModalOpen(false)}>
                {isEn ? 'Cancel' : 'Batal'}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={savingCourse}>
                {savingCourse
                  ? isEn
                    ? 'Saving...'
                    : 'Menyimpan...'
                  : editingCourse
                    ? isEn
                      ? 'Save Changes'
                      : 'Simpan Perubahan'
                    : isEn
                      ? 'Add Course'
                      : 'Tambah Matkul'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

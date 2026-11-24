import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  ShieldAlert,
  Timer,
  Trash2,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_ATTENDANCE_TIMEZONE,
  doesOccMatch,
  evaluateSessionWindow,
  formatCountdownMs,
  generateScheduledSessions,
  MaterializedScheduledSession,
} from '../lib/attendanceSchedule';
import {
  AttendanceCourseItem,
  AttendanceRecordItem,
  AttendanceScheduleItem,
  AttendanceSessionType,
  AttendanceStatusKey,
  RewardEvent,
} from '../types';

export interface ScheduleCourseOption {
  id: string;
  moodleCourseId?: number | null;
  shortname: string;
  fullname: string;
}

export interface SchedulePrefillRequest {
  key: number;
  courseCode: string;
  courseName: string;
  moodleCourseId?: number | null;
  sessionType: AttendanceSessionType;
  occ?: string | null;
}

interface ScheduleGatedAttendanceProps {
  courses: ScheduleCourseOption[];
  attendanceCourses: AttendanceCourseItem[];
  attendanceRecords: AttendanceRecordItem[];
  courseOccMap?: Record<string, string>;
  filterSessionsByOcc?: boolean;
  language: 'id' | 'en';
  lmsFetch: <T>(url: string, options?: RequestInit) => Promise<T>;
  selectedSpace: 'both' | 'lecture' | 'tutorial';
  clockTick: number;
  prefillRequest?: SchedulePrefillRequest | null;
  onSchedulesChange?: (schedules: AttendanceScheduleItem[]) => void;
  onCheckInComplete?: () => Promise<void> | void;
}

const DAY_LABELS: Record<'id' | 'en', string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  id: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
};

const DAY_SHORT: Record<'id' | 'en', string[]> = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  id: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
};

function getStatusPillClasses(status: AttendanceStatusKey): string {
  switch (status) {
    case 'present':
      return 'bg-[var(--green-light)] text-[var(--green-dark)] border-[var(--green)]/30';
    case 'late':
      return 'bg-[var(--yellow-light)] text-[var(--yellow)] border-[var(--yellow)]/30';
    case 'excused':
      return 'bg-[var(--blue-light)] text-[var(--blue)] border-[var(--blue)]/30';
    case 'absent':
      return 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30';
  }
}

function getStatusLabel(status: AttendanceStatusKey, isEn: boolean): string {
  switch (status) {
    case 'present':
      return isEn ? 'Present' : 'Hadir';
    case 'late':
      return isEn ? 'Late' : 'Terlambat';
    case 'excused':
      return isEn ? 'Excused / MC' : 'Izin / MC';
    case 'absent':
      return isEn ? 'Absent' : 'Absen';
  }
}

export function ScheduleGatedAttendance({
  courses,
  attendanceCourses,
  attendanceRecords,
  courseOccMap = {},
  filterSessionsByOcc = true,
  language,
  lmsFetch,
  selectedSpace,
  clockTick,
  prefillRequest,
  onSchedulesChange,
  onCheckInComplete,
}: ScheduleGatedAttendanceProps) {
  const {
    attendanceSchedules: ctxSchedules,
    upsertAttendanceScheduleItem,
    deleteAttendanceScheduleItem,
    upsertAttendanceTrackerCourse,
    logAttendanceTrackerRecord,
    showToast,
    triggerReward,
    applySyncedTrackerSnapshot,
  } = useApp();
  const isEn = language === 'en';
  const sectionRef = useRef<HTMLElement | null>(null);

  const [apiSchedules, setApiSchedules] = useState<AttendanceScheduleItem[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showTimetableList, setShowTimetableList] = useState(false);

  // Merge Firestore/AppContext schedules + server API schedules (preferring latest updatedAt)
  const schedules = useMemo(() => {
    const map = new Map<string, AttendanceScheduleItem>();
    for (const s of apiSchedules) {
      map.set(s.id, s);
    }
    for (const s of ctxSchedules) {
      const existing = map.get(s.id);
      if (!existing || (s.updatedAt || '') >= (existing.updatedAt || '')) {
        map.set(s.id, s);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      `${a.dayOfWeek}:${a.startTime}`.localeCompare(`${b.dayOfWeek}:${b.startTime}`)
    );
  }, [apiSchedules, ctxSchedules]);

  useEffect(() => {
    onSchedulesChange?.(schedules);
  }, [onSchedulesChange, schedules]);

  // Builder form state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [selectedPresetCode, setSelectedPresetCode] = useState<string>('');
  const [courseCodeInput, setCourseCodeInput] = useState('');
  const [courseNameInput, setCourseNameInput] = useState('');
  const [sessionTypeInput, setSessionTypeInput] = useState<AttendanceSessionType>('lecture');
  const [occInput, setOccInput] = useState('');
  const [dayOfWeekInput, setDayOfWeekInput] = useState<number>(() => new Date().getDay());
  const [startTimeInput, setStartTimeInput] = useState('10:00');
  const [endTimeInput, setEndTimeInput] = useState('12:00');
  const [allowEarlyInput, setAllowEarlyInput] = useState(10);
  const [lateAfterInput, setLateAfterInput] = useState(15);
  const [timezoneInput, setTimezoneInput] = useState(DEFAULT_ATTENDANCE_TIMEZONE);
  const [manualOverrideInput, setManualOverrideInput] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Live check-in & manual override draft states per materialized session
  const [statusDrafts, setStatusDrafts] = useState<Record<string, AttendanceStatusKey>>({});
  const [passwordDrafts, setPasswordDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [overrideOpenId, setOverrideOpenId] = useState<string | null>(null);

  const loadSchedules = useCallback(async () => {
    setLoadingSchedules(true);
    setLoadError(null);
    try {
      const res = await lmsFetch<{ schedules: AttendanceScheduleItem[] }>(
        '/api/lms/attendance/schedules'
      );
      const list = Array.isArray(res.schedules) ? res.schedules : [];
      setApiSchedules(list);
      // Mirror any server-only schedules into AppContext/Firestore so they survive Vercel /tmp resets
      for (const s of list) {
        if (!ctxSchedules.some((c) => c.id === s.id)) {
          void upsertAttendanceScheduleItem(s).catch(() => {});
        }
      }
    } catch {
      // Non-fatal: Firestore / localStorage ctxSchedules keeps working smoothly in preview/offline mode
    } finally {
      setLoadingSchedules(false);
    }
  }, [ctxSchedules, lmsFetch, upsertAttendanceScheduleItem]);

  useEffect(() => {
    void loadSchedules();
    // Load server schedules once on mount (or when lmsFetch identity updates)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lmsFetch]);

  useEffect(() => {
    if (!prefillRequest) return;
    setEditingScheduleId(null);
    setSelectedPresetCode('');
    setCourseCodeInput(prefillRequest.courseCode);
    setCourseNameInput(prefillRequest.courseName || prefillRequest.courseCode);
    setSessionTypeInput(prefillRequest.sessionType);
    setOccInput(prefillRequest.occ || '');
    setDayOfWeekInput(new Date().getDay());
    setBuilderOpen(true);
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [prefillRequest]);

  // Pre-select first course if builder opens empty
  const mergedCourseChoices = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      key: string;
      moodleCourseId: number | null;
      attendanceCourseId: string | null;
      courseCode: string;
      courseName: string;
      occ: string;
      sessionType?: AttendanceSessionType;
    }> = [];

    for (const c of attendanceCourses) {
      const key = `${c.courseCode.toLowerCase()}__${c.sessionType}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key: c.id,
        moodleCourseId: c.moodleCourseId,
        attendanceCourseId: c.id,
        courseCode: c.courseCode,
        courseName: c.courseName,
        occ: c.occ || '',
        sessionType: c.sessionType,
      });
    }
    for (const c of courses) {
      const key = `${c.shortname.toLowerCase()}__lms`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key: c.id,
        moodleCourseId: c.moodleCourseId ?? null,
        attendanceCourseId: null,
        courseCode: c.shortname,
        courseName: c.fullname,
        occ: courseOccMap[c.id] || '',
      });
    }
    return list;
  }, [attendanceCourses, courseOccMap, courses]);

  const handleSelectCoursePreset = (presetKey: string) => {
    setSelectedPresetCode(presetKey);
    const match = mergedCourseChoices.find((c) => c.key === presetKey);
    if (!match) return;
    setCourseCodeInput(match.courseCode);
    setCourseNameInput(match.courseName);
    if (match.sessionType) {
      setSessionTypeInput(match.sessionType);
    }
    if (match.occ) {
      setOccInput(match.occ);
    }
  };

  const resetBuilder = () => {
    setEditingScheduleId(null);
    setSelectedPresetCode('');
    setCourseCodeInput('');
    setCourseNameInput('');
    setSessionTypeInput(selectedSpace === 'tutorial' ? 'tutorial' : 'lecture');
    setOccInput('');
    setDayOfWeekInput(new Date().getDay());
    setStartTimeInput('10:00');
    setEndTimeInput('12:00');
    setAllowEarlyInput(10);
    setLateAfterInput(15);
    setTimezoneInput(DEFAULT_ATTENDANCE_TIMEZONE);
    setManualOverrideInput(false);
  };

  const handleEditSchedule = (sched: AttendanceScheduleItem) => {
    setEditingScheduleId(sched.id);
    setSelectedPresetCode('');
    setCourseCodeInput(sched.courseCode);
    setCourseNameInput(sched.courseName);
    setSessionTypeInput(sched.sessionType);
    setOccInput(sched.occ || '');
    setDayOfWeekInput(sched.dayOfWeek);
    setStartTimeInput(sched.startTime);
    setEndTimeInput(sched.endTime);
    setAllowEarlyInput(sched.allowEarlyMinutes);
    setLateAfterInput(sched.lateAfterMinutes);
    setTimezoneInput(sched.timezone || DEFAULT_ATTENDANCE_TIMEZONE);
    setManualOverrideInput(Boolean(sched.manualOverrideAllowed));
    setBuilderOpen(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = courseCodeInput.trim();
    const cleanName = courseNameInput.trim() || cleanCode;
    if (!cleanCode) return;

    const matchedCourse = mergedCourseChoices.find(
      (c) =>
        c.courseCode.toLowerCase() === cleanCode.toLowerCase() &&
        (!c.sessionType || c.sessionType === sessionTypeInput)
    );

    setSavingSchedule(true);
    try {
      const payload = {
        id: editingScheduleId || undefined,
        attendanceCourseId: matchedCourse?.attendanceCourseId ?? null,
        moodleCourseId: matchedCourse?.moodleCourseId ?? null,
        courseCode: cleanCode,
        courseName: cleanName,
        sessionType: sessionTypeInput,
        occ: occInput.trim() || null,
        dayOfWeek: dayOfWeekInput,
        startTime: startTimeInput,
        endTime: endTimeInput,
        allowEarlyMinutes: Number(allowEarlyInput) || 0,
        lateAfterMinutes: Number(lateAfterInput) || 0,
        timezone: timezoneInput.trim() || DEFAULT_ATTENDANCE_TIMEZONE,
        manualOverrideAllowed: manualOverrideInput,
        isActive: true,
      };

      let savedSchedule: AttendanceScheduleItem | null = null;
      try {
        const res = editingScheduleId
          ? await lmsFetch<{ schedule: AttendanceScheduleItem }>(
              `/api/lms/attendance/schedules/${editingScheduleId}`,
              { method: 'PATCH', body: JSON.stringify(payload) }
            )
          : await lmsFetch<{ schedule: AttendanceScheduleItem }>('/api/lms/attendance/schedules', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
        savedSchedule = res.schedule;
      } catch {
        // Fallback to durable Firestore / localStorage persistence when server session/storage isn't present
      }

      const durable = await upsertAttendanceScheduleItem(
        savedSchedule
          ? { ...savedSchedule }
          : {
              ...payload,
              id: editingScheduleId || undefined,
            }
      );

      if (savedSchedule) {
        setApiSchedules((prev) =>
          editingScheduleId
            ? prev.map((s) => (s.id === editingScheduleId ? savedSchedule! : s))
            : [savedSchedule!, ...prev.filter((s) => s.id !== savedSchedule!.id)]
        );
      }

      resetBuilder();
      setBuilderOpen(false);
      showToast(
        isEn ? 'Class schedule saved!' : 'Jadwal kelas disimpan!',
        `${durable.courseCode} · ${DAY_SHORT[language][durable.dayOfWeek]} ${durable.startTime}–${durable.endTime}`,
        'sage'
      );
    } catch (err: any) {
      showToast(
        isEn ? 'Failed to save schedule' : 'Gagal menyimpan jadwal',
        err?.message || '',
        'error'
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleToggleScheduleActive = async (sched: AttendanceScheduleItem) => {
    try {
      const nextPayload = {
        ...sched,
        isActive: !sched.isActive,
      };
      try {
        const res = await lmsFetch<{ schedule: AttendanceScheduleItem }>(
          `/api/lms/attendance/schedules/${sched.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              attendanceCourseId: sched.attendanceCourseId,
              moodleCourseId: sched.moodleCourseId,
              courseCode: sched.courseCode,
              courseName: sched.courseName,
              sessionType: sched.sessionType,
              occ: sched.occ,
              dayOfWeek: sched.dayOfWeek,
              startTime: sched.startTime,
              endTime: sched.endTime,
              allowEarlyMinutes: sched.allowEarlyMinutes,
              lateAfterMinutes: sched.lateAfterMinutes,
              timezone: sched.timezone,
              manualOverrideAllowed: sched.manualOverrideAllowed,
              isActive: !sched.isActive,
            }),
          }
        );
        setApiSchedules((prev) => prev.map((s) => (s.id === sched.id ? res.schedule : s)));
      } catch {
        // Continue to durable client/Firestore persistence
      }
      await upsertAttendanceScheduleItem(nextPayload);
    } catch (err: any) {
      showToast(isEn ? 'Update failed' : 'Gagal memperbarui', err?.message || '', 'error');
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    setDeletingId(id);
    try {
      try {
        await lmsFetch(`/api/lms/attendance/schedules/${id}`, { method: 'DELETE' });
      } catch {
        // Ignore 404 from stateless serverless restart and delete from durable store
      }
      setApiSchedules((prev) => prev.filter((s) => s.id !== id));
      await deleteAttendanceScheduleItem(id);
      showToast(isEn ? 'Schedule removed' : 'Jadwal dihapus', undefined, 'sage');
    } catch (err: any) {
      showToast(isEn ? 'Failed to delete schedule' : 'Gagal menghapus jadwal', err?.message || '', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredSchedules = useMemo(() => {
    return schedules.filter((s) => {
      if (selectedSpace !== 'both' && s.sessionType !== selectedSpace) return false;
      if (filterSessionsByOcc && s.occ?.trim()) {
        const matched = courses.find(
          (c) =>
            (s.moodleCourseId && c.moodleCourseId === s.moodleCourseId) ||
            c.shortname.toLowerCase() === s.courseCode.toLowerCase()
        );
        const targetOcc = matched ? courseOccMap[matched.id] : undefined;
        if (targetOcc?.trim() && !doesOccMatch(s.occ, targetOcc)) {
          return false;
        }
      }
      return true;
    });
  }, [schedules, selectedSpace, filterSessionsByOcc, courses, courseOccMap]);

  const materializedSessions = useMemo(
    () =>
      generateScheduledSessions(
        filteredSchedules,
        attendanceRecords,
        attendanceCourses,
        clockTick,
        2,
        6
      ),
    [filteredSchedules, attendanceRecords, attendanceCourses, clockTick]
  );

  const activeCount = useMemo(
    () => materializedSessions.filter((m) => m.window.state === 'active').length,
    [materializedSessions]
  );

  const handlePerformCheckIn = async (
    item: MaterializedScheduledSession,
    allowManualOverride = false
  ) => {
    const draftKey = item.id;
    const chosenStatus: AttendanceStatusKey =
      statusDrafts[draftKey] || (item.window.isLateWindow ? 'late' : 'present');

    // Enforce strict Schedule-Gated window validation before any submission
    const currentWin = evaluateSessionWindow(
      {
        sessionDate: item.sessionDate,
        startTime: item.startTime,
        endTime: item.endTime,
        allowEarlyMinutes: item.allowEarlyMinutes,
        lateAfterMinutes: item.lateAfterMinutes,
        timezone: item.timezone,
      },
      Date.now()
    );
    const manualAllowed = Boolean(allowManualOverride && item.manualOverrideAllowed);
    if (currentWin.state === 'upcoming') {
      showToast(
        isEn ? 'Check-in locked' : 'Check-in terkunci',
        isEn
          ? `Window opens at ${currentWin.opensAtLabel}`
          : `Jendela dibuka pukul ${currentWin.opensAtLabel}`,
        'error'
      );
      return;
    }
    if (currentWin.state === 'closed' && !manualAllowed) {
      showToast(
        isEn ? 'Check-in closed' : 'Check-in ditutup',
        isEn
          ? `Class window closed at ${currentWin.closesAtLabel}`
          : `Jam kelas telah berakhir pukul ${currentWin.closesAtLabel}`,
        'error'
      );
      return;
    }

    const effectiveStatus: AttendanceStatusKey =
      chosenStatus === 'present' && currentWin.isLateWindow && !manualAllowed
        ? 'late'
        : chosenStatus;

    setCheckingInId(draftKey);
    try {
      let apiRes: {
        record: AttendanceRecordItem;
        course: AttendanceCourseItem;
        reward?: RewardEvent | null;
        moodleSynced?: boolean;
      } | null = null;
      try {
        apiRes = await lmsFetch<{
          record: AttendanceRecordItem;
          course: AttendanceCourseItem;
          reward?: RewardEvent | null;
          moodleSynced?: boolean;
        }>('/api/lms/attendance/check-in', {
          method: 'POST',
          body: JSON.stringify({
            scheduleId: item.scheduleId,
            attendanceCourseId: item.attendanceCourseId || undefined,
            moodleCourseId: item.moodleCourseId,
            courseCode: item.courseCode,
            courseName: item.courseName,
            sessionType: item.sessionType,
            occ: item.occ,
            sessionDate: item.sessionDate,
            startTime: item.startTime,
            endTime: item.endTime,
            allowEarlyMinutes: item.allowEarlyMinutes,
            lateAfterMinutes: item.lateAfterMinutes,
            timezone: item.timezone,
            status: effectiveStatus,
            password: passwordDrafts[draftKey]?.trim() || undefined,
            note: noteDrafts[draftKey]?.trim() || undefined,
            allowManualOverride: manualAllowed,
          }),
        });
      } catch (apiErr: any) {
        const msg = String(apiErr?.message || '');
        const isHardReject = /password|kata sandi|kode|salah|belum dibuka|sudah ditutup/i.test(msg);
        if (isHardReject) {
          throw apiErr;
        }
        // Fallback smoothly to durable Firestore/localStorage check-in if serverless backend is stateless/offline
      }

      setOverrideOpenId(null);

      // Ensure durable tracker state in Firestore/AppContext always reflects this check-in immediately
      const existingCourse = attendanceCourses.find(
        (c) =>
          (item.attendanceCourseId && c.id === item.attendanceCourseId) ||
          (c.courseCode.toLowerCase() === item.courseCode.toLowerCase() &&
            c.sessionType === item.sessionType)
      );
      const ensuredCourse =
        existingCourse ||
        (await upsertAttendanceTrackerCourse({
          id: apiRes?.course?.id,
          moodleCourseId: item.moodleCourseId ?? null,
          courseCode: item.courseCode,
          courseName: item.courseName,
          sessionType: item.sessionType,
          occ: item.occ ?? null,
          totalRequiredClasses: 14,
          minThresholdPercent: 80,
          syncSource: apiRes?.moodleSynced ? 'spectrum' : 'manual',
        }));

      const recorded = await logAttendanceTrackerRecord({
        id: apiRes?.record?.id,
        attendanceCourseId: ensuredCourse.id,
        course: ensuredCourse,
        sessionDate: item.sessionDate,
        startTime: item.startTime,
        endTime: item.endTime,
        timezone: item.timezone,
        scheduleId: item.scheduleId,
        status: apiRes?.record?.status ?? effectiveStatus,
        note:
          noteDrafts[draftKey]?.trim() ||
          apiRes?.record?.note ||
          (manualAllowed
            ? isEn
              ? 'Manual override check-in'
              : 'Override manual setelah jam kelas'
            : isEn
              ? 'Scheduled class check-in'
              : 'Check-in terjadwal'),
        occ: item.occ ?? ensuredCourse.occ ?? null,
        source: apiRes?.moodleSynced ? 'spectrum' : 'manual',
      });

      // Also refresh server tracker snapshot if available
      try {
        const tracker = await lmsFetch<{
          courses: AttendanceCourseItem[];
          records: AttendanceRecordItem[];
        }>('/api/lms/attendance/tracker');
        if (tracker?.courses?.length || tracker?.records?.length) {
          await applySyncedTrackerSnapshot(tracker.courses, tracker.records);
        }
      } catch {
        // non-blocking
      }

      if (apiRes?.reward) {
        triggerReward(
          apiRes.reward,
          isEn
            ? `Checked in: ${item.courseCode}!`
            : `Presensi tercatat: ${item.courseCode}!`
        );
      } else {
        showToast(
          isEn ? 'Attendance recorded!' : 'Presensi berhasil dicatat!',
          `${item.courseCode} · ${getStatusLabel(recorded.status, isEn)}`,
          'sage'
        );
      }
      await onCheckInComplete?.();
    } catch (err: any) {
      showToast(
        isEn ? 'Check-in rejected' : 'Check-in ditolak',
        err?.message || (isEn ? 'Outside active class window.' : 'Di luar jam kelas aktif.'),
        'error'
      );
    } finally {
      setCheckingInId(null);
    }
  };

  return (
    <section
      ref={sectionRef}
      className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] overflow-hidden divide-y divide-[var(--line)]"
    >
      {/* Header */}
      <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-[var(--green-light)] text-[var(--green-dark)] flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-[16px] sm:text-[17px] font-semibold text-[var(--ink)]">
                {isEn
                  ? 'Schedule-Gated Class Check-In (SPeCTRUM Mode)'
                  : 'Presensi Terjadwal Sesuai Jam Kelas (Mode SPeCTRUM)'}
              </h4>
              {activeCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] text-[11.5px] font-bold bg-[var(--green-light)] text-[var(--green-dark)] whitespace-nowrap tabular-nums">
                  <Zap className="w-3 h-3" />
                  <span>
                    {activeCount} {isEn ? 'Open Now' : 'Buka Sekarang'}
                  </span>
                </span>
              )}
            </div>
            <p className="text-[12.5px] text-[var(--muted)] mt-0.5">
              {isEn
                ? 'The Check-In button unlocks strictly during your class window (MYT / Asia/Kuala_Lumpur) and locks automatically once closed.'
                : 'Tombol Check-In hanya muncul tepat selama jam kelas aktif (WIB/MYT Asia/Kuala_Lumpur) dan terkunci otomatis di luar jadwal.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (builderOpen && editingScheduleId) {
              resetBuilder();
            } else {
              setBuilderOpen((v) => !v);
            }
          }}
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[12px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>
            {builderOpen
              ? isEn
                ? 'Hide Schedule Form'
                : 'Tutup Form Jadwal'
              : isEn
                ? 'Add Weekly Schedule'
                : 'Tambah Jadwal Mingguan'}
          </span>
        </button>
      </div>

      {/* Weekly Schedule Builder Form */}
      {builderOpen && (
        <form onSubmit={handleSaveSchedule} className="p-4 sm:p-5 bg-[var(--soft)]/35 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h5 className="font-display text-[14.5px] font-semibold text-[var(--ink)]">
              {editingScheduleId
                ? isEn
                  ? 'Edit Recurring Weekly Schedule'
                  : 'Edit Jadwal Mingguan'
                : isEn
                  ? 'New Recurring Weekly Class Schedule'
                  : 'Buat Jadwal Kelas Mingguan Baru'}
            </h5>
            {mergedCourseChoices.length > 0 && (
              <select
                value={selectedPresetCode}
                onChange={(e) => handleSelectCoursePreset(e.target.value)}
                aria-label={isEn ? 'Quick fill from course' : 'Isi cepat dari mata kuliah'}
                className="min-h-[36px] px-3 py-1 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12px] font-semibold text-[var(--ink)] max-w-[240px]"
              >
                <option value="">
                  {isEn ? 'Quick fill from course...' : 'Pilih matkul tersinkron...'}
                </option>
                {mergedCourseChoices.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.courseCode} — {c.courseName}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Course Code' : 'Kode Matkul'}
              </label>
              <input
                type="text"
                required
                value={courseCodeInput}
                onChange={(e) => setCourseCodeInput(e.target.value)}
                placeholder="e.g. WIA2001"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Course Name' : 'Nama Mata Kuliah'}
              </label>
              <input
                type="text"
                value={courseNameInput}
                onChange={(e) => setCourseNameInput(e.target.value)}
                placeholder="e.g. Database Systems"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Class Type & Occ' : 'Tipe & Occ'}
              </label>
              <div className="flex gap-2">
                <select
                  value={sessionTypeInput}
                  onChange={(e) =>
                    setSessionTypeInput(e.target.value as AttendanceSessionType)
                  }
                  className="min-h-[40px] px-2.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] font-semibold text-[var(--ink)]"
                >
                  <option value="lecture">Lecture</option>
                  <option value="tutorial">Tutorial</option>
                </select>
                <input
                  type="text"
                  value={occInput}
                  onChange={(e) => setOccInput(e.target.value)}
                  placeholder="Occ (e.g. Occ 2)"
                  className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] text-[var(--ink)]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Day of Week' : 'Hari'}
              </label>
              <select
                value={dayOfWeekInput}
                onChange={(e) => setDayOfWeekInput(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
              >
                {DAY_LABELS[language].map((lbl, idx) => (
                  <option key={idx} value={idx}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Start Time' : 'Jam Mulai'}
              </label>
              <input
                type="time"
                required
                value={startTimeInput}
                onChange={(e) => setStartTimeInput(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] tabular-nums text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'End Time' : 'Jam Selesai'}
              </label>
              <input
                type="time"
                required
                value={endTimeInput}
                onChange={(e) => setEndTimeInput(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] tabular-nums text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Open Early (min)' : 'Buka Awal (mnt)'}
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={allowEarlyInput}
                onChange={(e) => setAllowEarlyInput(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] tabular-nums text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Late After (min)' : 'Telat Setelah (mnt)'}
              </label>
              <input
                type="number"
                min={0}
                max={240}
                value={lateAfterInput}
                onChange={(e) => setLateAfterInput(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] tabular-nums text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[var(--muted)] mb-1">
                {isEn ? 'Timezone' : 'Zona Waktu'}
              </label>
              <select
                value={timezoneInput}
                onChange={(e) => setTimezoneInput(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] text-[var(--ink)]"
              >
                <option value="Asia/Kuala_Lumpur">Asia/Kuala_Lumpur (MYT)</option>
                <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={manualOverrideInput}
                onChange={(e) => setManualOverrideInput(e.target.checked)}
                className="rounded border-[var(--line)] accent-[var(--green)]"
              />
              <span>
                {isEn
                  ? 'Allow manual override after session window closes'
                  : 'Izinkan override manual setelah jam kelas berakhir'}
              </span>
            </label>

            <div className="flex items-center gap-2">
              {editingScheduleId && (
                <button
                  type="button"
                  onClick={() => {
                    resetBuilder();
                    setBuilderOpen(false);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[12.5px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Batal'}
                </button>
              )}
              <button
                type="submit"
                disabled={savingSchedule}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[13px] font-semibold disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {savingSchedule && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {editingScheduleId
                    ? isEn
                      ? 'Update Schedule'
                      : 'Perbarui Jadwal'
                    : isEn
                      ? 'Save Schedule'
                      : 'Simpan Jadwal'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Materialized Session Windows (Strict Check-In Visibility Rule) */}
      <div className="p-4 sm:p-5 space-y-4">
        {loadingSchedules ? (
          <div className="py-5 flex items-center justify-center gap-2 text-[13px] text-[var(--muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--green)]" />
            <span>{isEn ? 'Loading class schedules...' : 'Memuat jadwal kelas...'}</span>
          </div>
        ) : loadError ? (
          <div className="rounded-[12px] border border-rose-500/35 bg-rose-500/10 p-3 text-[13px] text-rose-700 dark:text-rose-300">
            {loadError}
          </div>
        ) : filteredSchedules.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-[var(--line)] bg-[var(--soft)]/30 p-5 text-center space-y-1.5">
            <p className="text-[14px] font-semibold text-[var(--ink)]">
              {isEn
                ? 'No weekly class schedules configured yet'
                : 'Belum ada jadwal kelas mingguan'}
            </p>
            <p className="text-[12.5px] text-[var(--muted)] max-w-xl mx-auto">
              {isEn
                ? 'Add your Lecture or Tutorial timetable above to enable SPeCTRUM-style live check-in windows with automatic lockouts and countdown timers.'
                : 'Tambahkan jadwal Lecture atau Tutorial di atas untuk mengaktifkan jendela Check-In otomatis lengkap dengan hitung mundur dan penguncian jadwal.'}
            </p>
          </div>
        ) : (
          <>
            {/* Upcoming / Active / Closed Session Cards */}
            <div className="space-y-3">
              {materializedSessions.map((item) => {
                const { window: win, loggedRecord } = item;
                const draftKey = item.id;
                const selectedStatus: AttendanceStatusKey =
                  statusDrafts[draftKey] || (win.isLateWindow ? 'late' : 'present');
                const isOverrideExpanded = overrideOpenId === draftKey;

                return (
                  <article
                    key={item.id}
                    className={`rounded-[14px] border p-3.5 sm:p-4 space-y-3 transition-colors ${
                      win.state === 'active'
                        ? 'border-[var(--green)]/45 bg-[var(--green-light)]/20'
                        : 'border-[var(--line)] bg-[var(--soft)]/25'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                          <span className="font-bold text-[var(--blue)]">{item.courseCode}</span>
                          <span className="text-[var(--muted)]">·</span>
                          <span className="font-semibold text-[var(--muted)] capitalize">
                            {item.sessionType}
                          </span>
                          {item.occ && (
                            <>
                              <span className="text-[var(--muted)]">·</span>
                              <span className="font-semibold text-[var(--ink)]">{item.occ}</span>
                            </>
                          )}
                          <span className="text-[var(--muted)]">·</span>
                          <span className="tabular-nums text-[var(--muted)]">
                            {item.sessionDate} · {item.startTime}–{item.endTime} ({win.timezone})
                          </span>
                        </div>

                        <p className="text-[14.5px] font-bold text-[var(--ink)] truncate">
                          {item.courseName}
                        </p>

                        {/* State Banner / Countdown */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[12px]">
                          {win.state === 'upcoming' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] font-semibold text-[var(--muted)] whitespace-nowrap tabular-nums">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {isEn
                                  ? `Upcoming · Opens at ${win.opensAtLabel} (${formatCountdownMs(win.remainingToOpenMs)})`
                                  : `Akan Datang · Buka ${win.opensAtLabel} (${formatCountdownMs(win.remainingToOpenMs)})`}
                              </span>
                            </span>
                          )}

                          {win.state === 'active' && (
                            <>
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[8px] bg-[var(--green-light)] text-[var(--green-dark)] font-bold whitespace-nowrap tabular-nums">
                                <Timer className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {isEn
                                    ? `Window Open · Closes in ${formatCountdownMs(win.remainingToCloseMs)}`
                                    : `Jendela Buka · Tutup dalam ${formatCountdownMs(win.remainingToCloseMs)}`}
                                </span>
                              </span>
                              {win.isLateWindow && !loggedRecord && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-[var(--yellow-light)] text-[var(--yellow)] font-semibold whitespace-nowrap">
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                                  <span>{isEn ? 'Late Window Active' : 'Masuk Batas Terlambat'}</span>
                                </span>
                              )}
                            </>
                          )}

                          {win.state === 'closed' && !loggedRecord && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] font-semibold text-[var(--muted)] whitespace-nowrap">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {isEn
                                  ? `Closed · Ended at ${win.closesAtLabel}`
                                  : `Ditutup · Berakhir pukul ${win.closesAtLabel}`}
                              </span>
                            </span>
                          )}

                          {loggedRecord && (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[8px] border font-semibold whitespace-nowrap ${getStatusPillClasses(loggedRecord.status)}`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {getStatusLabel(loggedRecord.status, isEn)} ·{' '}
                                {loggedRecord.source === 'spectrum' ? 'SPeCTRUM' : 'Manual'}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Closed State Secondary Manual Override (ONLY when manualOverrideAllowed is true) */}
                      {win.state === 'closed' && item.manualOverrideAllowed && (
                        <button
                          type="button"
                          onClick={() =>
                            setOverrideOpenId((prev) => (prev === draftKey ? null : draftKey))
                          }
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--soft)] text-[12px] font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[var(--yellow)]" />
                          <span>
                            {isOverrideExpanded
                              ? isEn
                                ? 'Close Override'
                                : 'Tutup Override'
                              : isEn
                                ? 'Manual Override'
                                : 'Override Manual'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* ACTIVE WINDOW ONLY: Dynamically reveal Check-In controls */}
                    {win.state === 'active' && (
                      <div className="pt-3 border-t border-[var(--line)] flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <select
                          value={selectedStatus}
                          onChange={(e) =>
                            setStatusDrafts((prev) => ({
                              ...prev,
                              [draftKey]: e.target.value as AttendanceStatusKey,
                            }))
                          }
                          className="min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                        >
                          <option value="present">{getStatusLabel('present', isEn)}</option>
                          <option value="late">{getStatusLabel('late', isEn)}</option>
                          <option value="excused">{getStatusLabel('excused', isEn)}</option>
                          <option value="absent">{getStatusLabel('absent', isEn)}</option>
                        </select>

                        <div className="relative flex-1 min-w-0">
                          <KeyRound className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={passwordDrafts[draftKey] || ''}
                            onChange={(e) =>
                              setPasswordDrafts((prev) => ({
                                ...prev,
                                [draftKey]: e.target.value,
                              }))
                            }
                            placeholder={
                              isEn
                                ? 'Session password (if required by SPeCTRUM)...'
                                : 'Kata sandi sesi (jika diminta SPeCTRUM)...'
                            }
                            className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                          />
                        </div>

                        <input
                          type="text"
                          value={noteDrafts[draftKey] || ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                          }
                          placeholder={isEn ? 'Optional note...' : 'Catatan opsional...'}
                          className="sm:w-44 min-h-[40px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                        />

                        <button
                          type="button"
                          disabled={checkingInId === draftKey}
                          onClick={() => handlePerformCheckIn(item, false)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-[10px] bg-[var(--green)] hover:bg-[var(--green-dark)] disabled:opacity-60 text-white text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          {checkingInId === draftKey ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          <span>
                            {loggedRecord
                              ? isEn
                                ? 'Update Check In'
                                : 'Perbarui Check In'
                              : isEn
                                ? 'Check In / Submit Attendance'
                                : 'Check In / Kirim Presensi'}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* CLOSED + MANUAL OVERRIDE FORM */}
                    {win.state === 'closed' && item.manualOverrideAllowed && isOverrideExpanded && (
                      <div className="pt-3 border-t border-[var(--line)] flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <select
                          value={selectedStatus}
                          onChange={(e) =>
                            setStatusDrafts((prev) => ({
                              ...prev,
                              [draftKey]: e.target.value as AttendanceStatusKey,
                            }))
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--ink)]"
                        >
                          <option value="present">{getStatusLabel('present', isEn)}</option>
                          <option value="late">{getStatusLabel('late', isEn)}</option>
                          <option value="excused">{getStatusLabel('excused', isEn)}</option>
                          <option value="absent">{getStatusLabel('absent', isEn)}</option>
                        </select>
                        <input
                          type="text"
                          value={noteDrafts[draftKey] || ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                          }
                          placeholder={
                            isEn ? 'Reason / MC note...' : 'Alasan / catatan MC...'
                          }
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[13px] text-[var(--ink)]"
                        />
                        <button
                          type="button"
                          disabled={checkingInId === draftKey}
                          onClick={() => handlePerformCheckIn(item, true)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-[10px] bg-[var(--yellow)] hover:opacity-90 disabled:opacity-60 text-white text-[12.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {checkingInId === draftKey && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>
                            {isEn ? 'Save Manual Override' : 'Simpan Override Manual'}
                          </span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Saved Weekly Schedule Management List (Collapsible) */}
            <div className="pt-2 border-t border-[var(--line)] space-y-2.5">
              <button
                type="button"
                onClick={() => setShowTimetableList((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer py-1"
              >
                <span>
                  {isEn
                    ? `Weekly Timetables (${filteredSchedules.length})`
                    : `Jadwal Mingguan Tersimpan (${filteredSchedules.length})`}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${showTimetableList ? 'rotate-180' : ''}`}
                />
              </button>
              {showTimetableList && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredSchedules.map((sched) => (
                  <div
                    key={sched.id}
                    className={`rounded-[12px] border border-[var(--line)] bg-[var(--soft)]/30 px-3.5 py-2.5 flex items-center justify-between gap-2.5 ${
                      sched.isActive ? '' : 'opacity-60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-1.5 text-[12px]">
                        <span className="font-bold text-[var(--blue)]">{sched.courseCode}</span>
                        <span className="text-[var(--muted)]">·</span>
                        <span className="capitalize font-semibold text-[var(--ink)]">
                          {sched.sessionType}
                        </span>
                        {sched.occ && (
                          <>
                            <span className="text-[var(--muted)]">·</span>
                            <span className="text-[var(--green-dark)] font-semibold">
                              {sched.occ}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-[12.5px] tabular-nums text-[var(--muted)] mt-0.5 flex items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>
                          {DAY_SHORT[language][sched.dayOfWeek]} · {sched.startTime}–{sched.endTime}{' '}
                          ({sched.timezone})
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleScheduleActive(sched)}
                        className={`px-2 py-1 rounded-[8px] text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                          sched.isActive
                            ? 'border-[var(--green)]/30 bg-[var(--green-light)] text-[var(--green-dark)]'
                            : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {sched.isActive ? (isEn ? 'Active' : 'Aktif') : isEn ? 'Paused' : 'Jeda'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditSchedule(sched)}
                        aria-label={isEn ? 'Edit schedule' : 'Edit jadwal'}
                        className="p-1.5 rounded-[8px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === sched.id}
                        onClick={() => handleDeleteSchedule(sched.id)}
                        aria-label={isEn ? 'Delete schedule' : 'Hapus jadwal'}
                        className="p-1.5 rounded-[8px] text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

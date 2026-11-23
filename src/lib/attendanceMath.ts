import type { AttendanceStatusKey } from '../types';

export interface AttendanceSummaryInput {
  present: number;
  late: number;
  excused: number;
  absent: number;
  totalRequiredClasses?: number;
  minThresholdPercent?: number;
}

export interface AttendanceSummaryResult {
  present: number;
  late: number;
  excused: number;
  absent: number;
  attendedCount: number;
  loggedTotal: number;
  totalRequiredClasses: number;
  effectivePlannedTotal: number;
  minThresholdPercent: number;
  minRequiredAttended: number;
  maxAllowedAbsences: number;
  missableClassesLeft: number;
  currentPercentage: number;
  projectedMinimumPercentage: number;
  isBelowThreshold: boolean;
  isAtLimit: boolean;
  statusLevel: 'safe' | 'warning' | 'danger';
}

export function calculateAttendanceSummary(
  input: AttendanceSummaryInput
): AttendanceSummaryResult {
  const present = Math.max(0, Math.round(Number(input.present) || 0));
  const late = Math.max(0, Math.round(Number(input.late) || 0));
  const excused = Math.max(0, Math.round(Number(input.excused) || 0));
  const absent = Math.max(0, Math.round(Number(input.absent) || 0));

  const totalRequiredClasses = Math.max(
    1,
    Math.min(120, Math.round(Number(input.totalRequiredClasses) || 14))
  );
  const minThresholdPercent = Math.max(
    1,
    Math.min(100, Math.round(Number(input.minThresholdPercent) || 80))
  );

  const attendedCount = present + late + excused;
  const loggedTotal = attendedCount + absent;
  const effectivePlannedTotal = Math.max(totalRequiredClasses, loggedTotal);

  const currentPercentage =
    loggedTotal > 0 ? Math.round((attendedCount / loggedTotal) * 100) : 100;

  const minRequiredAttended = Math.ceil(
    (minThresholdPercent / 100) * effectivePlannedTotal
  );
  const maxAllowedAbsences = Math.max(0, effectivePlannedTotal - minRequiredAttended);
  const missableClassesLeft = Math.max(0, maxAllowedAbsences - absent);

  const projectedMinimumPercentage = Math.round(
    ((effectivePlannedTotal - absent) / effectivePlannedTotal) * 100
  );

  const isBelowThreshold =
    loggedTotal > 0
      ? currentPercentage < minThresholdPercent || absent > maxAllowedAbsences
      : false;
  const isAtLimit = !isBelowThreshold && missableClassesLeft === 0;

  let statusLevel: 'safe' | 'warning' | 'danger' = 'safe';
  if (isBelowThreshold) {
    statusLevel = 'danger';
  } else if (missableClassesLeft <= 1) {
    statusLevel = 'warning';
  }

  return {
    present,
    late,
    excused,
    absent,
    attendedCount,
    loggedTotal,
    totalRequiredClasses,
    effectivePlannedTotal,
    minThresholdPercent,
    minRequiredAttended,
    maxAllowedAbsences,
    missableClassesLeft,
    currentPercentage,
    projectedMinimumPercentage,
    isBelowThreshold,
    isAtLimit,
    statusLevel,
  };
}

export function formatAttendanceWarning(
  summary: AttendanceSummaryResult,
  lang: 'id' | 'en'
): string {
  const threshold = summary.minThresholdPercent;
  if (summary.isBelowThreshold) {
    return lang === 'en'
      ? `Warning: Attendance is ${summary.currentPercentage}% (below ${threshold}% minimum). Do not miss more classes.`
      : `Peringatan: Kehadiran ${summary.currentPercentage}% (di bawah batas minimum ${threshold}%). Jangan absen lagi!`;
  }
  if (summary.missableClassesLeft === 0) {
    return lang === 'en'
      ? `At limit: You cannot miss any more classes without falling below ${threshold}%.`
      : `Batas maksimal: Kamu tidak bisa absen lagi agar tetap di atas ${threshold}%.`;
  }
  return lang === 'en'
    ? `You can miss ${summary.missableClassesLeft} more ${
        summary.missableClassesLeft === 1 ? 'class' : 'classes'
      } before falling below ${threshold}%.`
    : `Kamu masih bisa absen maksimal ${summary.missableClassesLeft} kali lagi sebelum turun di bawah ${threshold}%.`;
}

export function classifyMoodleStatusAcronym(
  acronym?: string | null,
  label?: string | null
): AttendanceStatusKey {
  const raw = `${acronym || ''} ${label || ''}`.trim().toLowerCase();
  if (!raw) return 'present';
  if (/\b(absen|absent|alpha|tidak hadir)\b|^a$|^th$/.test(raw)) return 'absent';
  if (/\b(late|terlambat|lewat|tardy)\b|^l$|^t$/.test(raw)) return 'late';
  if (/\b(excused|izin|mc|medical|cuti|sakit)\b|^e$|^i$|^mc$/.test(raw)) return 'excused';
  return 'present';
}

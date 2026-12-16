import type { Break, Shift, TimeEntry } from '../entities.js';
import { minutesBetween } from './calendar.js';

/** Grace period before a clock-in counts as late. */
export const DEFAULT_LATE_GRACE_MINUTES = 5;

/** Sum of break minutes, clamped to [windowStart, windowEnd]. Running breaks end at `windowEnd`. */
export function breakMinutes(breaks: readonly Break[], windowStart: Date, windowEnd: Date): number {
  let total = 0;
  for (const b of breaks) {
    const start = b.startAt > windowStart ? b.startAt : windowStart;
    const endRaw = b.endAt ?? windowEnd;
    const end = endRaw < windowEnd ? endRaw : windowEnd;
    total += minutesBetween(start, end);
  }
  return total;
}

export interface LiveDurations {
  grossMinutes: number;
  breakMinutes: number;
  workedMinutes: number;
  onBreak: boolean;
  runningBreakId: string | null;
}

/** Durations of an entry as of `now` (or as closed, if it is closed). */
export function liveDurations(entry: Pick<TimeEntry, 'clockIn' | 'clockOut' | 'breaks'>, now: Date): LiveDurations {
  const end = entry.clockOut ?? now;
  const gross = minutesBetween(entry.clockIn, end);
  const breaks = breakMinutes(entry.breaks, entry.clockIn, end);
  const running = entry.clockOut ? undefined : entry.breaks.find((b) => b.endAt === null);
  return {
    grossMinutes: gross,
    breakMinutes: breaks,
    workedMinutes: Math.max(0, gross - breaks),
    onBreak: Boolean(running),
    runningBreakId: running?.id ?? null,
  };
}

export function plannedMinutes(shift: Pick<Shift, 'plannedStart' | 'plannedEnd'>): number {
  return minutesBetween(shift.plannedStart, shift.plannedEnd);
}

/** Minutes late (0 when on time or within grace). */
export function lateMinutes(
  clockIn: Date,
  shift: Pick<Shift, 'plannedStart'> | null,
  graceMinutes = DEFAULT_LATE_GRACE_MINUTES,
): number {
  if (!shift) return 0;
  const late = minutesBetween(shift.plannedStart, clockIn);
  return late > graceMinutes ? Math.round(late) : 0;
}

/**
 * Overtime for one entry: worked time beyond the planned shift. Entries
 * without a shift are measured against the employee's daily target
 * (weekly target / 5).
 */
export function overtimeMinutes(workedMinutes: number, plannedOrDailyTargetMinutes: number): number {
  return Math.max(0, Math.round(workedMinutes - plannedOrDailyTargetMinutes));
}

export const dailyTargetMinutes = (weeklyTargetHours: number): number => (weeklyTargetHours * 60) / 5;

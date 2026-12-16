import { dayKey, monthKey, weekKey } from '../time/calendar.js';
import {
  DEFAULT_LATE_GRACE_MINUTES,
  dailyTargetMinutes,
  lateMinutes,
  overtimeMinutes,
  plannedMinutes,
} from '../time/metrics.js';

export const GRANULARITIES = ['day', 'week', 'month'] as const;
export type Granularity = (typeof GRANULARITIES)[number];

/** Flat, denormalised entry row as fetched for reporting. */
export interface ReportEntry {
  userId: string;
  userName: string;
  weeklyTargetHours: number;
  clockIn: Date;
  workedMinutes: number;
  plannedStart: Date | null;
  plannedEnd: Date | null;
}

export interface ReportTotals {
  workedMinutes: number;
  overtimeMinutes: number;
  lateArrivals: number;
  lateMinutes: number;
  entries: number;
}

export interface ReportRow extends ReportTotals {
  period: string;
  userId: string;
  userName: string;
}

export interface EmployeeTotals extends ReportTotals {
  userId: string;
  userName: string;
}

export interface ReportSummary {
  granularity: Granularity;
  rows: ReportRow[];
  employees: EmployeeTotals[];
  totals: ReportTotals;
}

const emptyTotals = (): ReportTotals => ({
  workedMinutes: 0,
  overtimeMinutes: 0,
  lateArrivals: 0,
  lateMinutes: 0,
  entries: 0,
});

const periodKey = (g: Granularity, d: Date, tz: string) =>
  g === 'day' ? dayKey(d, tz) : g === 'week' ? weekKey(d, tz) : monthKey(d, tz);

function accumulate(target: ReportTotals, worked: number, overtime: number, late: number) {
  target.workedMinutes += worked;
  target.overtimeMinutes += overtime;
  target.entries += 1;
  if (late > 0) {
    target.lateArrivals += 1;
    target.lateMinutes += late;
  }
}

/** Single pass, O(n) aggregation keyed by period+employee. */
export function summarize(
  entries: readonly ReportEntry[],
  granularity: Granularity,
  timeZone: string,
  graceMinutes = DEFAULT_LATE_GRACE_MINUTES,
): ReportSummary {
  const rows = new Map<string, ReportRow>();
  const employees = new Map<string, EmployeeTotals>();
  const totals = emptyTotals();

  for (const e of entries) {
    const shift = e.plannedStart && e.plannedEnd ? { plannedStart: e.plannedStart, plannedEnd: e.plannedEnd } : null;
    const baseline = shift ? plannedMinutes(shift) : dailyTargetMinutes(e.weeklyTargetHours);
    const worked = Math.round(e.workedMinutes);
    const overtime = overtimeMinutes(worked, baseline);
    const late = lateMinutes(e.clockIn, shift, graceMinutes);

    const period = periodKey(granularity, e.clockIn, timeZone);
    const key = `${period}|${e.userId}`;
    let row = rows.get(key);
    if (!row) {
      row = { period, userId: e.userId, userName: e.userName, ...emptyTotals() };
      rows.set(key, row);
    }
    let emp = employees.get(e.userId);
    if (!emp) {
      emp = { userId: e.userId, userName: e.userName, ...emptyTotals() };
      employees.set(e.userId, emp);
    }
    accumulate(row, worked, overtime, late);
    accumulate(emp, worked, overtime, late);
    accumulate(totals, worked, overtime, late);
  }

  return {
    granularity,
    rows: [...rows.values()].sort((a, b) => a.period.localeCompare(b.period) || a.userName.localeCompare(b.userName)),
    employees: [...employees.values()].sort((a, b) => a.userName.localeCompare(b.userName)),
    totals,
  };
}

const csvCell = (v: string | number): string => {
  const s = String(v);
  // Neutralise spreadsheet formula injection and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const hours = (minutes: number) => (minutes / 60).toFixed(2);

export function summaryToCsv(summary: ReportSummary): string {
  const header = ['Period', 'Employee', 'Entries', 'Worked hours', 'Overtime hours', 'Late arrivals', 'Late minutes'];
  const lines = [header.join(',')];
  for (const r of summary.rows) {
    lines.push(
      [r.period, r.userName, r.entries, hours(r.workedMinutes), hours(r.overtimeMinutes), r.lateArrivals, r.lateMinutes]
        .map(csvCell)
        .join(','),
    );
  }
  const t = summary.totals;
  lines.push(
    ['Total', '', t.entries, hours(t.workedMinutes), hours(t.overtimeMinutes), t.lateArrivals, t.lateMinutes]
      .map(csvCell)
      .join(','),
  );
  return `${lines.join('\r\n')}\r\n`;
}

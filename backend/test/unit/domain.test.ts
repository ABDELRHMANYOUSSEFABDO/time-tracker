import { describe, expect, it } from 'vitest';
import type { BreakRule } from '../../src/domain/entities.js';
import { summarize, summaryToCsv, type ReportEntry } from '../../src/domain/reports/summary.js';
import { assessBreaks, requiredBreakMinutes } from '../../src/domain/time/break-policy.js';
import { addDays, dayKey, dayRange, startOfDay, weekKey } from '../../src/domain/time/calendar.js';
import { breakMinutes, lateMinutes, liveDurations, overtimeMinutes } from '../../src/domain/time/metrics.js';

const rules: BreakRule[] = [
  { id: 'b', minWorkMinutes: 540, requiredBreakMinutes: 45 },
  { id: 'a', minWorkMinutes: 360, requiredBreakMinutes: 30 },
];
const at = (iso: string) => new Date(iso);

describe('calendar (Africa/Cairo)', () => {
  const tz = 'Africa/Cairo';

  it('keys a late-evening UTC instant to the next local day', () => {
    expect(dayKey(at('2026-12-15T22:30:00Z'), tz)).toBe('2026-12-16');
  });

  it('computes local midnight as a UTC instant', () => {
    expect(startOfDay('2026-12-16', tz).toISOString()).toBe('2026-12-15T22:00:00.000Z');
  });

  it('handles summer time (UTC+3)', () => {
    expect(startOfDay('2026-07-01', tz).toISOString()).toBe('2026-06-30T21:00:00.000Z');
  });

  it('builds ISO weeks starting Monday', () => {
    expect(weekKey(at('2026-12-16T10:00:00Z'), tz)).toBe('2026-12-14');
    expect(weekKey(at('2026-12-20T10:00:00Z'), tz)).toBe('2026-12-14');
    expect(weekKey(at('2026-12-21T10:00:00Z'), tz)).toBe('2026-12-21');
  });

  it('day range is [midnight, next midnight)', () => {
    const r = dayRange(at('2026-12-16T09:00:00Z'), tz);
    expect(r.to.getTime() - r.from.getTime()).toBe(24 * 3_600_000);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('break policy', () => {
  it('requires nothing up to 6 h of work', () => {
    expect(requiredBreakMinutes(360, rules)).toBe(0);
  });

  it('applies the highest matching rule', () => {
    expect(requiredBreakMinutes(361, rules)).toBe(30);
    expect(requiredBreakMinutes(600, rules)).toBe(45);
  });

  it('flags a missing break with a readable message', () => {
    const a = assessBreaks(400, 10, rules);
    expect(a.state).toBe('required');
    expect(a.missingMinutes).toBe(20);
    expect(a.message).toContain('30 min break required after 6 h');
  });

  it('warns when a break becomes due soon', () => {
    const a = assessBreaks(340, 0, rules);
    expect(a.state).toBe('due_soon');
    expect(a.next).toEqual({ atWorkedMinutes: 360, requiredMinutes: 30, inMinutes: 20 });
  });

  it('is ok once the break is taken', () => {
    expect(assessBreaks(420, 30, rules).state).toBe('ok');
  });
});

describe('metrics', () => {
  const clockIn = at('2026-12-16T07:00:00Z');

  it('clamps breaks to the entry window and counts running breaks until now', () => {
    const breaks = [
      { id: '1', timeEntryId: 'e', startAt: at('2026-12-16T06:50:00Z'), endAt: at('2026-12-16T07:10:00Z') },
      { id: '2', timeEntryId: 'e', startAt: at('2026-12-16T09:00:00Z'), endAt: null },
    ];
    expect(breakMinutes(breaks, clockIn, at('2026-12-16T09:15:00Z'))).toBe(25);
  });

  it('live durations subtract breaks and expose the running break', () => {
    const d = liveDurations(
      {
        clockIn,
        clockOut: null,
        breaks: [{ id: 'r', timeEntryId: 'e', startAt: at('2026-12-16T10:00:00Z'), endAt: null }],
      },
      at('2026-12-16T10:30:00Z'),
    );
    expect(d).toMatchObject({ grossMinutes: 210, breakMinutes: 30, workedMinutes: 180, onBreak: true, runningBreakId: 'r' });
  });

  it('late only beyond the grace period', () => {
    const shift = { plannedStart: at('2026-12-16T07:00:00Z') };
    expect(lateMinutes(at('2026-12-16T07:04:00Z'), shift, 5)).toBe(0);
    expect(lateMinutes(at('2026-12-16T07:12:00Z'), shift, 5)).toBe(12);
    expect(lateMinutes(at('2026-12-16T07:12:00Z'), null, 5)).toBe(0);
  });

  it('overtime never goes negative', () => {
    expect(overtimeMinutes(400, 480)).toBe(0);
    expect(overtimeMinutes(530, 480)).toBe(50);
  });
});

describe('report summary', () => {
  const base = { userId: 'u1', userName: 'Mona', weeklyTargetHours: 40 };
  const entries: ReportEntry[] = [
    {
      ...base,
      clockIn: at('2026-12-14T07:10:00Z'),
      workedMinutes: 540,
      plannedStart: at('2026-12-14T07:00:00Z'),
      plannedEnd: at('2026-12-14T15:00:00Z'),
    },
    { ...base, clockIn: at('2026-12-15T07:00:00Z'), workedMinutes: 450, plannedStart: null, plannedEnd: null },
    {
      userId: 'u2',
      userName: 'Ahmed',
      weeklyTargetHours: 40,
      clockIn: at('2026-12-15T07:00:00Z'),
      workedMinutes: 480,
      plannedStart: at('2026-12-15T07:00:00Z'),
      plannedEnd: at('2026-12-15T15:00:00Z'),
    },
  ];

  it('aggregates per day and employee', () => {
    const s = summarize(entries, 'day', 'Africa/Cairo', 5);
    expect(s.rows).toHaveLength(3);
    expect(s.rows[0]).toMatchObject({ period: '2026-12-14', userName: 'Mona', overtimeMinutes: 60, lateArrivals: 1, lateMinutes: 10 });
    expect(s.totals).toMatchObject({ workedMinutes: 1470, overtimeMinutes: 60, lateArrivals: 1, entries: 3 });
  });

  it('aggregates per week', () => {
    const s = summarize(entries, 'week', 'Africa/Cairo', 5);
    expect(s.rows.map((r) => `${r.period}:${r.userName}`)).toEqual(['2026-12-14:Ahmed', '2026-12-14:Mona']);
    expect(s.employees.find((e) => e.userId === 'u1')?.workedMinutes).toBe(990);
  });

  it('exports CSV with totals and neutralises formula injection', () => {
    const csv = summaryToCsv(summarize([{ ...entries[1]!, userName: '=HYPERLINK("x")' }], 'day', 'Africa/Cairo'));
    expect(csv.split('\r\n')[0]).toBe('Period,Employee,Entries,Worked hours,Overtime hours,Late arrivals,Late minutes');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('Total,,1,7.50,0.00,0,0');
  });
});

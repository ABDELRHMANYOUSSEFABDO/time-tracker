import { randomUUID } from 'node:crypto';
import type { DateRange, Principal, Profile, Shift, TimeEntry } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';
import { summarize, summaryToCsv, type Granularity, type ReportSummary } from '../../domain/reports/summary.js';
import { addDays, dayKey, dayRange, startOfDay, weekRange } from '../../domain/time/calendar.js';
import { lateMinutes } from '../../domain/time/metrics.js';
import { assertAdmin } from '../guards.js';
import type { AppSettings, Clock, FileStorage, OpenEntrySnapshot, UnitOfWork } from '../ports.js';

const MAX_REPORT_DAYS = 366;
const EXPORT_BUCKET = 'exports';
const SIGNED_URL_TTL = 15 * 60;
const AVATAR_TTL = 60 * 60;

export interface ReportQuery extends DateRange {
  granularity: Granularity;
  userId?: string;
}

export interface Overview {
  date: string;
  clockedIn: (OpenEntrySnapshot & { avatarUrl: string | null })[];
  hoursThisWeekMinutes: number;
  overtimeThisWeekMinutes: number;
  lateArrivalsToday: number;
  pendingApprovals: number;
}

export type FloorStatus = 'working' | 'on_break' | 'done' | 'scheduled' | 'missing' | 'off';

export interface FloorRow {
  profile: Profile;
  avatarUrl: string | null;
  status: FloorStatus;
  lateMinutes: number;
  shifts: Shift[];
  entries: TimeEntry[];
}

export interface Floor {
  date: string;
  from: Date;
  to: Date;
  serverTime: Date;
  rows: FloorRow[];
}

export class ReportService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly storage: FileStorage,
    private readonly clock: Clock,
    private readonly settings: AppSettings,
  ) {}

  summary(principal: Principal, query: ReportQuery): Promise<ReportSummary> {
    assertAdmin(principal);
    this.assertRange(query);
    return this.uow.run(principal, async (r) =>
      summarize(
        await r.timeEntries.reportEntries(query, query.userId),
        query.granularity,
        this.settings.timeZone,
        this.settings.lateGraceMinutes,
      ),
    );
  }

  async exportCsv(principal: Principal, query: ReportQuery) {
    const summary = await this.summary(principal, query);
    const csv = summaryToCsv(summary);
    const tz = this.settings.timeZone;
    const filename = `time-report_${query.granularity}_${dayKey(query.from, tz)}_${dayKey(
      new Date(query.to.getTime() - 1),
      tz,
    )}.csv`;
    const path = `${principal.userId}/${Date.now()}-${randomUUID()}.csv`;
    let url: string | null = null;
    try {
      await this.storage.upload(EXPORT_BUCKET, path, Buffer.from(csv, 'utf8'), 'text/csv');
      url = await this.storage.signedUrl(EXPORT_BUCKET, path, SIGNED_URL_TTL);
    } catch {
      // Storage is an archive copy; the download itself must not fail because of it.
      url = null;
    }
    return { csv, filename, url };
  }

  overview(principal: Principal): Promise<Overview> {
    assertAdmin(principal);
    const now = this.clock.now();
    const tz = this.settings.timeZone;
    const week = weekRange(now, tz);
    const today = dayRange(now, tz);
    return this.uow.run(principal, async (r) => {
      const [open, weekEntries, pending] = await Promise.all([
        r.timeEntries.openEntries(),
        r.timeEntries.reportEntries(week),
        r.timeEntries.countPending(),
      ]);
      const summary = summarize(weekEntries, 'week', tz, this.settings.lateGraceMinutes);
      const lateToday = weekEntries.filter(
        (e) =>
          e.clockIn >= today.from &&
          e.clockIn < today.to &&
          lateMinutes(e.clockIn, e.plannedStart ? { plannedStart: e.plannedStart } : null, this.settings.lateGraceMinutes) > 0,
      ).length;
      const clockedIn = await Promise.all(
        open.map(async (o) => ({
          ...o,
          avatarUrl: o.avatarPath ? await this.storage.signedUrl('avatars', o.avatarPath, AVATAR_TTL) : null,
        })),
      );
      return {
        date: dayKey(now, tz),
        clockedIn,
        hoursThisWeekMinutes: summary.totals.workedMinutes,
        overtimeThisWeekMinutes: summary.totals.overtimeMinutes,
        lateArrivalsToday: lateToday,
        pendingApprovals: pending,
      };
    });
  }

  /**
   * "Live floor": every employee's planned shifts and actual entries for one
   * day, with a computed status. One transaction, four indexed queries.
   */
  floor(principal: Principal, date?: string): Promise<Floor> {
    assertAdmin(principal);
    const tz = this.settings.timeZone;
    const now = this.clock.now();
    const key = date ?? dayKey(now, tz);
    const range = { from: startOfDay(key, tz), to: startOfDay(addDays(key, 1), tz) };
    const grace = this.settings.lateGraceMinutes;

    return this.uow.run(principal, async (r) => {
      const [profiles, shifts, entries] = await Promise.all([
        r.profiles.list(),
        r.shifts.list(range),
        r.timeEntries.listInRange(range),
      ]);
      const rows: FloorRow[] = [];
      for (const profile of profiles) {
        const myShifts = shifts.filter((s) => s.userId === profile.id);
        const myEntries = entries.filter((e) => e.userId === profile.id);
        if (profile.role !== 'employee' && myShifts.length === 0 && myEntries.length === 0) continue;

        const open = myEntries.find((e) => !e.clockOut);
        const first = myShifts[0];
        const firstIn = myEntries[0]?.clockIn;
        let status: FloorStatus;
        if (open) status = open.breaks.some((b) => !b.endAt) ? 'on_break' : 'working';
        else if (myEntries.length > 0) status = 'done';
        else if (!first) status = 'off';
        else if (now.getTime() < first.plannedStart.getTime() + grace * 60_000) status = 'scheduled';
        else status = 'missing';

        rows.push({
          profile,
          avatarUrl: profile.avatarPath ? await this.storage.signedUrl('avatars', profile.avatarPath, AVATAR_TTL) : null,
          status,
          lateMinutes: firstIn ? lateMinutes(firstIn, first ?? null, grace) : 0,
          shifts: myShifts,
          entries: myEntries,
        });
      }
      return { date: key, ...range, serverTime: now, rows };
    });
  }

  employees(principal: Principal): Promise<Profile[]> {
    assertAdmin(principal);
    return this.uow.run(principal, (r) => r.profiles.list());
  }

  private assertRange(range: DateRange) {
    if (range.to <= range.from) throw Errors.validation('"to" must be after "from"');
    if (range.to.getTime() - range.from.getTime() > MAX_REPORT_DAYS * 86_400_000) {
      throw Errors.validation(`A report cannot span more than ${MAX_REPORT_DAYS} days`);
    }
  }
}

import type { Break, DateRange, Page, PageRequest, Principal, Shift, TimeEntry } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';
import { assessBreaks, sortRules, type BreakAssessment } from '../../domain/time/break-policy.js';
import { dayKey, dayRange } from '../../domain/time/calendar.js';
import {
  dailyTargetMinutes,
  lateMinutes,
  liveDurations,
  overtimeMinutes,
  plannedMinutes,
  type LiveDurations,
} from '../../domain/time/metrics.js';
import { assertAdmin } from '../guards.js';
import type { AppSettings, Clock, TimeEntryFilter, TimeEntryWithPeople, UnitOfWork } from '../ports.js';

export interface EntryInsights {
  overtimeMinutes: number;
  lateMinutes: number;
  plannedMinutes: number | null;
}

export type EnrichedEntry = TimeEntryWithPeople & EntryInsights;

export interface TodayOverview {
  date: string;
  serverTime: Date;
  shifts: Shift[];
  entries: TimeEntry[];
  openEntry: (TimeEntry & { live: LiveDurations }) | null;
  totals: { workedMinutes: number; breakMinutes: number; plannedMinutes: number; remainingMinutes: number };
  breakStatus: BreakAssessment | null;
  breakRules: { minWorkMinutes: number; requiredBreakMinutes: number }[];
}

const MAX_ENTRY_HOURS = 24;

export class TimeTrackingService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly settings: AppSettings,
  ) {}

  /** Everything the Clock screen needs, in one transaction / one round trip. */
  today(principal: Principal): Promise<TodayOverview> {
    const now = this.clock.now();
    const range = dayRange(now, this.settings.timeZone);
    return this.uow.run(principal, async (r) => {
      const [shifts, entries, open, rules] = await Promise.all([
        r.shifts.list({ ...range, userId: principal.userId }),
        r.timeEntries.listForUser(principal.userId, range),
        r.timeEntries.findOpenForUser(principal.userId),
        r.breakRules.list(),
      ]);

      // An entry opened before midnight is still "today's" work.
      const all = open && !entries.some((e) => e.id === open.id) ? [open, ...entries] : entries;
      let worked = 0;
      let breaks = 0;
      for (const e of all) {
        const d = liveDurations(e, now);
        worked += d.workedMinutes;
        breaks += d.breakMinutes;
      }
      const planned = shifts.reduce((sum, s) => sum + plannedMinutes(s), 0);
      const live = open ? liveDurations(open, now) : null;

      return {
        date: dayKey(now, this.settings.timeZone),
        serverTime: now,
        shifts,
        entries: all,
        openEntry: open && live ? { ...open, live } : null,
        totals: {
          workedMinutes: Math.floor(worked),
          breakMinutes: Math.floor(breaks),
          plannedMinutes: Math.round(planned),
          remainingMinutes: Math.max(0, Math.round(planned - worked)),
        },
        breakStatus: live ? assessBreaks(live.workedMinutes, live.breakMinutes, rules) : null,
        breakRules: sortRules(rules).map(({ minWorkMinutes, requiredBreakMinutes }) => ({
          minWorkMinutes,
          requiredBreakMinutes,
        })),
      };
    });
  }

  clockIn(principal: Principal): Promise<TimeEntry> {
    return this.uow.run(principal, async (r) => {
      if (await r.timeEntries.findOpenForUser(principal.userId)) {
        throw Errors.conflict('You are already clocked in', 'ALREADY_CLOCKED_IN');
      }
      const shift = await r.shifts.findForClockIn(
        principal.userId,
        this.clock.now(),
        this.settings.shiftMatchWindowMinutes,
      );
      // The partial unique index makes concurrent double clock-ins impossible;
      // the DB error is translated to the same ALREADY_CLOCKED_IN conflict.
      return r.timeEntries.clockIn(principal.userId, shift?.id ?? null);
    });
  }

  clockOut(principal: Principal): Promise<{ entry: TimeEntry; breakStatus: BreakAssessment }> {
    return this.uow.run(principal, async (r) => {
      const open = await r.timeEntries.findOpenForUser(principal.userId, { lock: true });
      if (!open) throw Errors.conflict('You are not clocked in', 'NOT_CLOCKED_IN');
      await r.breaks.endRunning(open.id);
      const [entry, rules] = await Promise.all([r.timeEntries.clockOut(open.id), r.breakRules.list()]);
      const breakStatus = assessBreaks(entry.workedMinutes ?? 0, entry.breakMinutes ?? 0, rules);
      return { entry, breakStatus };
    });
  }

  startBreak(principal: Principal, entryId: string): Promise<Break> {
    return this.uow.run(principal, async (r) => {
      const entry = await r.timeEntries.findById(entryId, { lock: true });
      if (!entry || entry.userId !== principal.userId) throw Errors.notFound('Time entry');
      if (entry.clockOut) throw Errors.conflict('This time entry is already closed', 'ENTRY_CLOSED');
      if (entry.breaks.some((b) => b.endAt === null)) {
        throw Errors.conflict('A break is already running', 'BREAK_ALREADY_RUNNING');
      }
      return r.breaks.start(entryId);
    });
  }

  endBreak(principal: Principal, breakId: string): Promise<Break> {
    return this.uow.run(principal, async (r) => {
      const current = await r.breaks.findById(breakId);
      if (!current || current.entryUserId !== principal.userId) throw Errors.notFound('Break');
      if (current.endAt) throw Errors.conflict('This break has already ended', 'BREAK_ALREADY_ENDED');
      return r.breaks.end(breakId);
    });
  }

  listMine(principal: Principal, page: PageRequest, range?: DateRange): Promise<Page<EnrichedEntry>> {
    return this.uow.run(principal, async (r) =>
      this.enrich(await r.timeEntries.pageForUser(principal.userId, page, range)),
    );
  }

  list(principal: Principal, filter: TimeEntryFilter, page: PageRequest): Promise<Page<EnrichedEntry>> {
    assertAdmin(principal);
    return this.uow.run(principal, async (r) => this.enrich(await r.timeEntries.page(filter, page)));
  }

  correct(
    principal: Principal,
    id: string,
    input: { clockIn?: Date; clockOut?: Date; note: string },
  ): Promise<TimeEntry> {
    assertAdmin(principal);
    const now = this.clock.now();
    return this.uow.run(principal, async (r) => {
      const entry = await r.timeEntries.findById(id, { lock: true });
      if (!entry) throw Errors.notFound('Time entry');
      const clockIn = input.clockIn ?? entry.clockIn;
      const clockOut = input.clockOut ?? entry.clockOut;
      if (!clockOut) throw Errors.validation('A clock-out time is required to correct an open entry');
      if (clockOut <= clockIn) throw Errors.validation('Clock-out must be after clock-in');
      if (clockOut.getTime() > now.getTime() + 60_000) throw Errors.validation('Clock-out cannot be in the future');
      if (clockOut.getTime() - clockIn.getTime() > MAX_ENTRY_HOURS * 3_600_000) {
        throw Errors.validation(`An entry cannot exceed ${MAX_ENTRY_HOURS} hours`);
      }
      if (!entry.clockOut) await r.breaks.endRunning(id);
      const updated = await r.timeEntries.correct(id, {
        clockIn,
        clockOut,
        note: input.note.trim(),
        correctedBy: principal.userId,
      });
      if (!updated) throw Errors.notFound('Time entry');
      return updated;
    });
  }

  approve(principal: Principal, id: string): Promise<TimeEntry> {
    assertAdmin(principal);
    return this.uow.run(principal, async (r) => {
      const entry = await r.timeEntries.findById(id, { lock: true });
      if (!entry) throw Errors.notFound('Time entry');
      if (!entry.clockOut) throw Errors.conflict('Open entries cannot be approved', 'ENTRY_OPEN');
      if (entry.status === 'approved') return entry; // idempotent
      const updated = await r.timeEntries.approve(id, principal.userId);
      if (!updated) throw Errors.notFound('Time entry');
      return updated;
    });
  }

  async approveMany(principal: Principal, ids: string[]): Promise<{ approved: string[]; skipped: string[] }> {
    assertAdmin(principal);
    const unique = [...new Set(ids)];
    const approved = await this.uow.run(principal, (r) => r.timeEntries.approveMany(unique, principal.userId));
    const done = new Set(approved);
    return { approved, skipped: unique.filter((id) => !done.has(id)) };
  }

  private enrich(page: Page<TimeEntryWithPeople>): Page<EnrichedEntry> {
    const now = this.clock.now();
    return {
      ...page,
      items: page.items.map((e) => {
        const worked = e.workedMinutes ?? liveDurations(e, now).workedMinutes;
        const planned = e.shift ? plannedMinutes(e.shift) : null;
        return {
          ...e,
          plannedMinutes: planned === null ? null : Math.round(planned),
          overtimeMinutes: e.clockOut
            ? overtimeMinutes(worked, planned ?? dailyTargetMinutes(e.weeklyTargetHours))
            : 0,
          lateMinutes: lateMinutes(e.clockIn, e.shift, this.settings.lateGraceMinutes),
        };
      }),
    };
  }
}

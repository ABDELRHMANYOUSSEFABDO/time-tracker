import type { z } from 'zod';
import type { EnrichedEntry, TodayOverview } from '../../application/use-cases/time-tracking.service.js';
import type { Floor, Overview } from '../../application/use-cases/report.service.js';
import type { Break, Profile, Shift, TimeEntry } from '../../domain/entities.js';
import { plannedMinutes } from '../../domain/time/metrics.js';
import type {
  breakDto,
  enrichedEntryDto,
  overviewDto,
  profileDto,
  shiftDto,
  timeEntryDto,
  todayDto,
} from '../schemas/dto.js';

/** Domain → wire format. Dates become ISO-8601 strings in UTC. */
const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null);

export const presentProfile = (p: Profile, avatarUrl: string | null): z.infer<typeof profileDto> => ({
  id: p.id,
  name: p.name,
  email: p.email,
  role: p.role,
  weeklyTargetHours: p.weeklyTargetHours,
  avatarUrl,
  createdAt: iso(p.createdAt),
});

export const presentShift = (s: Shift): z.infer<typeof shiftDto> => ({
  id: s.id,
  userId: s.userId,
  plannedStart: iso(s.plannedStart),
  plannedEnd: iso(s.plannedEnd),
  location: s.location,
  status: s.status,
  durationMinutes: Math.round(plannedMinutes(s)),
});

export const presentBreak = (b: Break): z.infer<typeof breakDto> => ({
  id: b.id,
  timeEntryId: b.timeEntryId,
  startAt: iso(b.startAt),
  endAt: isoOrNull(b.endAt),
});

export const presentEntry = (e: TimeEntry): z.infer<typeof timeEntryDto> => ({
  id: e.id,
  userId: e.userId,
  shiftId: e.shiftId,
  clockIn: iso(e.clockIn),
  clockOut: isoOrNull(e.clockOut),
  status: e.status,
  workedMinutes: e.workedMinutes,
  breakMinutes: e.breakMinutes,
  breakCompliant: e.breakCompliant,
  correctionNote: e.correctionNote,
  correctedBy: e.correctedBy,
  approvedBy: e.approvedBy,
  approvedAt: isoOrNull(e.approvedAt),
  breaks: e.breaks.map(presentBreak),
});

export const presentEnrichedEntry = (e: EnrichedEntry): z.infer<typeof enrichedEntryDto> => ({
  ...presentEntry(e),
  userName: e.userName,
  shift: e.shift
    ? { plannedStart: iso(e.shift.plannedStart), plannedEnd: iso(e.shift.plannedEnd), location: e.shift.location }
    : null,
  plannedMinutes: e.plannedMinutes,
  overtimeMinutes: e.overtimeMinutes,
  lateMinutes: e.lateMinutes,
});

export const presentToday = (t: TodayOverview): z.infer<typeof todayDto> => ({
  date: t.date,
  serverTime: iso(t.serverTime),
  shifts: t.shifts.map(presentShift),
  entries: t.entries.map(presentEntry),
  openEntry: t.openEntry
    ? {
        ...presentEntry(t.openEntry),
        live: {
          workedMinutes: Math.floor(t.openEntry.live.workedMinutes),
          breakMinutes: Math.floor(t.openEntry.live.breakMinutes),
          onBreak: t.openEntry.live.onBreak,
          runningBreakId: t.openEntry.live.runningBreakId,
        },
      }
    : null,
  totals: t.totals,
  breakStatus: t.breakStatus,
  breakRules: t.breakRules,
});

export const presentOverview = (o: Overview): z.infer<typeof overviewDto> => ({
  date: o.date,
  clockedIn: o.clockedIn.map((c) => ({
    entryId: c.entryId,
    userId: c.userId,
    userName: c.userName,
    avatarUrl: c.avatarUrl,
    clockIn: iso(c.clockIn),
    breakStartedAt: isoOrNull(c.breakStartedAt),
    shiftEnd: isoOrNull(c.shiftEnd),
  })),
  hoursThisWeekMinutes: Math.round(o.hoursThisWeekMinutes),
  overtimeThisWeekMinutes: o.overtimeThisWeekMinutes,
  lateArrivalsToday: o.lateArrivalsToday,
  pendingApprovals: o.pendingApprovals,
});

export const presentFloor = (f: Floor) => ({
  date: f.date,
  from: iso(f.from),
  to: iso(f.to),
  serverTime: iso(f.serverTime),
  rows: f.rows.map((r) => ({
    user: presentProfile(r.profile, r.avatarUrl),
    status: r.status,
    lateMinutes: r.lateMinutes,
    shifts: r.shifts.map(presentShift),
    entries: r.entries.map(presentEntry),
  })),
});

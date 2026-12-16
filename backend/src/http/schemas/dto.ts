import { z } from 'zod';
import { ENTRY_STATUSES, ROLES, SHIFT_STATUSES } from '../../domain/entities.js';

/** Response DTOs — the serializer strips anything not declared here. */

const nullableIso = z.string().nullable();

export const profileDto = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
  weeklyTargetHours: z.number(),
  avatarUrl: z.string().nullable(),
  createdAt: z.string(),
});

export const sessionDto = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.number(),
  user: profileDto,
});

export const shiftDto = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  plannedStart: z.string(),
  plannedEnd: z.string(),
  location: z.string(),
  status: z.enum(SHIFT_STATUSES),
  durationMinutes: z.number(),
});

export const breakDto = z.object({
  id: z.uuid(),
  timeEntryId: z.uuid(),
  startAt: z.string(),
  endAt: nullableIso,
});

export const timeEntryDto = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  shiftId: z.uuid().nullable(),
  clockIn: z.string(),
  clockOut: nullableIso,
  status: z.enum(ENTRY_STATUSES),
  workedMinutes: z.number().nullable(),
  breakMinutes: z.number().nullable(),
  breakCompliant: z.boolean().nullable(),
  correctionNote: z.string().nullable(),
  correctedBy: z.uuid().nullable(),
  approvedBy: z.uuid().nullable(),
  approvedAt: nullableIso,
  breaks: z.array(breakDto),
});

export const enrichedEntryDto = timeEntryDto.extend({
  userName: z.string(),
  shift: z.object({ plannedStart: z.string(), plannedEnd: z.string(), location: z.string() }).nullable(),
  plannedMinutes: z.number().nullable(),
  overtimeMinutes: z.number(),
  lateMinutes: z.number(),
});

export const breakStatusDto = z.object({
  state: z.enum(['ok', 'due_soon', 'required']),
  requiredMinutes: z.number(),
  takenMinutes: z.number(),
  missingMinutes: z.number(),
  next: z.object({ atWorkedMinutes: z.number(), requiredMinutes: z.number(), inMinutes: z.number() }).nullable(),
  message: z.string().nullable(),
});

export const breakRuleDto = z.object({ minWorkMinutes: z.number(), requiredBreakMinutes: z.number() });

export const todayDto = z.object({
  date: z.string(),
  serverTime: z.string(),
  shifts: z.array(shiftDto),
  entries: z.array(timeEntryDto),
  openEntry: timeEntryDto
    .extend({
      live: z.object({
        workedMinutes: z.number(),
        breakMinutes: z.number(),
        onBreak: z.boolean(),
        runningBreakId: z.uuid().nullable(),
      }),
    })
    .nullable(),
  totals: z.object({
    workedMinutes: z.number(),
    breakMinutes: z.number(),
    plannedMinutes: z.number(),
    remainingMinutes: z.number(),
  }),
  breakStatus: breakStatusDto.nullable(),
  breakRules: z.array(breakRuleDto),
});

const totals = {
  workedMinutes: z.number(),
  overtimeMinutes: z.number(),
  lateArrivals: z.number(),
  lateMinutes: z.number(),
  entries: z.number(),
};

export const reportSummaryDto = z.object({
  granularity: z.enum(['day', 'week', 'month']),
  from: z.string(),
  to: z.string(),
  rows: z.array(z.object({ period: z.string(), userId: z.uuid(), userName: z.string(), ...totals })),
  employees: z.array(z.object({ userId: z.uuid(), userName: z.string(), ...totals })),
  totals: z.object(totals),
});

export const overviewDto = z.object({
  date: z.string(),
  clockedIn: z.array(
    z.object({
      entryId: z.uuid(),
      userId: z.uuid(),
      userName: z.string(),
      avatarUrl: z.string().nullable(),
      clockIn: z.string(),
      breakStartedAt: nullableIso,
      shiftEnd: nullableIso,
    }),
  ),
  hoursThisWeekMinutes: z.number(),
  overtimeThisWeekMinutes: z.number(),
  lateArrivalsToday: z.number(),
  pendingApprovals: z.number(),
});

export const floorDto = z.object({
  date: z.string(),
  from: z.string(),
  to: z.string(),
  serverTime: z.string(),
  rows: z.array(
    z.object({
      user: profileDto,
      status: z.enum(['working', 'on_break', 'done', 'scheduled', 'missing', 'off']),
      lateMinutes: z.number(),
      shifts: z.array(shiftDto),
      entries: z.array(timeEntryDto),
    }),
  ),
});

import type { Break, Profile, Shift, TimeEntry } from '../../../domain/entities.js';

/* Rows arrive camelCased by the client's column transform. */

export interface BreakJson {
  id: string;
  timeEntryId: string;
  startAt: string;
  endAt: string | null;
}

export const toBreak = (b: BreakJson | Break): Break => ({
  id: b.id,
  timeEntryId: b.timeEntryId,
  startAt: new Date(b.startAt),
  endAt: b.endAt ? new Date(b.endAt) : null,
});

export type ProfileRow = Profile;
export const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: r.role,
  weeklyTargetHours: Number(r.weeklyTargetHours),
  avatarPath: r.avatarPath,
  createdAt: r.createdAt,
});

export type ShiftRow = Shift;
export const toShift = (r: ShiftRow): Shift => ({
  id: r.id,
  userId: r.userId,
  plannedStart: r.plannedStart,
  plannedEnd: r.plannedEnd,
  location: r.location,
  status: r.status,
});

export interface TimeEntryRow extends Omit<TimeEntry, 'breaks'> {
  breaks: BreakJson[] | null;
}

export const toTimeEntry = (r: TimeEntryRow): TimeEntry => ({
  id: r.id,
  userId: r.userId,
  shiftId: r.shiftId,
  clockIn: r.clockIn,
  clockOut: r.clockOut,
  status: r.status,
  workedMinutes: r.workedMinutes,
  breakMinutes: r.breakMinutes,
  breakCompliant: r.breakCompliant,
  correctedBy: r.correctedBy,
  correctionNote: r.correctionNote,
  approvedBy: r.approvedBy,
  approvedAt: r.approvedAt,
  breaks: (r.breaks ?? []).map(toBreak),
});

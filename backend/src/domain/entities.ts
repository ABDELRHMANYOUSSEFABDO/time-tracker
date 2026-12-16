export const ROLES = ['employee', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ENTRY_STATUSES = ['pending', 'approved', 'corrected'] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

export const SHIFT_STATUSES = ['scheduled', 'cancelled'] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** The authenticated caller of a use case. */
export interface Principal {
  readonly userId: string;
  readonly role: Role;
}

export const isAdminRole = (role: Role): boolean => role === 'admin' || role === 'manager';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
  weeklyTargetHours: number;
  avatarPath: string | null;
  createdAt: Date;
}

export interface Shift {
  id: string;
  userId: string;
  plannedStart: Date;
  plannedEnd: Date;
  location: string;
  status: ShiftStatus;
}

export interface Break {
  id: string;
  timeEntryId: string;
  startAt: Date;
  endAt: Date | null;
}

export interface TimeEntry {
  id: string;
  userId: string;
  shiftId: string | null;
  clockIn: Date;
  clockOut: Date | null;
  status: EntryStatus;
  /** Derived by the database once the entry is closed. */
  workedMinutes: number | null;
  breakMinutes: number | null;
  breakCompliant: boolean | null;
  correctedBy: string | null;
  correctionNote: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  breaks: Break[];
}

export interface BreakRule {
  id: string;
  minWorkMinutes: number;
  requiredBreakMinutes: number;
}

export interface DateRange {
  from: Date;
  /** exclusive */
  to: Date;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface PageRequest {
  page: number;
  pageSize: number;
}

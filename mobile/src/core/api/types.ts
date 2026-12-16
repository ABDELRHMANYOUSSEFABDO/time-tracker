/** Wire types — mirror the backend's response DTOs. */

export type Role = 'employee' | 'manager' | 'admin';
export type EntryStatus = 'pending' | 'approved' | 'corrected';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
  weeklyTargetHours: number;
  avatarUrl: string | null;
  createdAt: string;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** epoch seconds */
  expiresAt: number;
  user: Profile;
}

export interface Shift {
  id: string;
  userId: string;
  plannedStart: string;
  plannedEnd: string;
  location: string;
  status: 'scheduled' | 'cancelled';
  durationMinutes: number;
}

export interface Break {
  id: string;
  timeEntryId: string;
  startAt: string;
  endAt: string | null;
}

export interface TimeEntry {
  id: string;
  userId: string;
  shiftId: string | null;
  clockIn: string;
  clockOut: string | null;
  status: EntryStatus;
  workedMinutes: number | null;
  breakMinutes: number | null;
  breakCompliant: boolean | null;
  correctionNote: string | null;
  breaks: Break[];
}

export interface EnrichedEntry extends TimeEntry {
  userName: string;
  shift: { plannedStart: string; plannedEnd: string; location: string } | null;
  plannedMinutes: number | null;
  overtimeMinutes: number;
  lateMinutes: number;
}

export interface BreakRule {
  minWorkMinutes: number;
  requiredBreakMinutes: number;
}

export interface BreakStatus {
  state: 'ok' | 'due_soon' | 'required';
  requiredMinutes: number;
  takenMinutes: number;
  missingMinutes: number;
  next: { atWorkedMinutes: number; requiredMinutes: number; inMinutes: number } | null;
  message: string | null;
}

export interface Today {
  date: string;
  serverTime: string;
  shifts: Shift[];
  entries: TimeEntry[];
  openEntry: (TimeEntry & { live: { workedMinutes: number; breakMinutes: number; onBreak: boolean; runningBreakId: string | null } }) | null;
  totals: { workedMinutes: number; breakMinutes: number; plannedMinutes: number; remainingMinutes: number };
  breakStatus: BreakStatus | null;
  breakRules: BreakRule[];
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

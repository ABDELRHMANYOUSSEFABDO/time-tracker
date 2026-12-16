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
  startAt: string;
  endAt: string | null;
}

export interface Entry {
  id: string;
  userId: string;
  userName: string;
  shiftId: string | null;
  clockIn: string;
  clockOut: string | null;
  status: EntryStatus;
  workedMinutes: number | null;
  breakMinutes: number | null;
  breakCompliant: boolean | null;
  correctionNote: string | null;
  approvedAt: string | null;
  breaks: Break[];
  shift: { plannedStart: string; plannedEnd: string; location: string } | null;
  plannedMinutes: number | null;
  overtimeMinutes: number;
  lateMinutes: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface Overview {
  date: string;
  clockedIn: {
    entryId: string;
    userId: string;
    userName: string;
    avatarUrl: string | null;
    clockIn: string;
    breakStartedAt: string | null;
    shiftEnd: string | null;
  }[];
  hoursThisWeekMinutes: number;
  overtimeThisWeekMinutes: number;
  lateArrivalsToday: number;
  pendingApprovals: number;
}

export interface Totals {
  workedMinutes: number;
  overtimeMinutes: number;
  lateArrivals: number;
  lateMinutes: number;
  entries: number;
}

export type Granularity = 'day' | 'week' | 'month';

export interface ReportSummary {
  granularity: Granularity;
  from: string;
  to: string;
  rows: (Totals & { period: string; userId: string; userName: string })[];
  employees: (Totals & { userId: string; userName: string })[];
  totals: Totals;
}

export type FloorStatus = 'working' | 'on_break' | 'done' | 'scheduled' | 'missing' | 'off';

export interface FloorRow {
  user: Profile;
  status: FloorStatus;
  lateMinutes: number;
  shifts: Shift[];
  entries: { id: string; clockIn: string; clockOut: string | null; breaks: Break[] }[];
}

export interface Floor {
  date: string;
  from: string;
  to: string;
  serverTime: string;
  rows: FloorRow[];
}

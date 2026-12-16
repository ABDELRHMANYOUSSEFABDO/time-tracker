import type {
  Break,
  BreakRule,
  DateRange,
  EntryStatus,
  Page,
  PageRequest,
  Principal,
  Profile,
  Role,
  Shift,
  ShiftStatus,
  TimeEntry,
} from '../domain/entities.js';
import type { ReportEntry } from '../domain/reports/summary.js';

// ----------------------------------------------------------------- repositories

export interface ProfileRepository {
  findById(id: string): Promise<Profile | null>;
  list(filter?: { role?: Role }): Promise<Profile[]>;
  updateAvatar(id: string, avatarPath: string): Promise<Profile | null>;
}

export interface ShiftFilter extends DateRange {
  userId?: string;
  includeCancelled?: boolean;
}

export interface NewShift {
  userId: string;
  plannedStart: Date;
  plannedEnd: Date;
  location: string;
  createdBy: string;
}

export interface ShiftPatch {
  plannedStart?: Date;
  plannedEnd?: Date;
  location?: string;
  status?: ShiftStatus;
}

export interface ShiftRepository {
  findById(id: string): Promise<Shift | null>;
  list(filter: ShiftFilter): Promise<Shift[]>;
  /** Scheduled shift of the user whose planned window is closest to `at` within ±`windowMinutes`. */
  findForClockIn(userId: string, at: Date, windowMinutes: number): Promise<Shift | null>;
  hasOverlap(userId: string, start: Date, end: Date, excludeId?: string): Promise<boolean>;
  create(input: NewShift): Promise<Shift>;
  update(id: string, patch: ShiftPatch): Promise<Shift | null>;
}

export interface TimeEntryFilter {
  userId?: string;
  status?: EntryStatus;
  range?: DateRange;
}

export interface TimeEntryWithPeople extends TimeEntry {
  userName: string;
  weeklyTargetHours: number;
  shift: Pick<Shift, 'plannedStart' | 'plannedEnd' | 'location'> | null;
}

export interface Correction {
  clockIn: Date;
  clockOut: Date;
  note: string;
  correctedBy: string;
}

export interface OpenEntrySnapshot {
  entryId: string;
  userId: string;
  userName: string;
  avatarPath: string | null;
  clockIn: Date;
  breakStartedAt: Date | null;
  shiftEnd: Date | null;
}

export interface TimeEntryRepository {
  findById(id: string, opts?: { lock?: boolean }): Promise<TimeEntry | null>;
  findOpenForUser(userId: string, opts?: { lock?: boolean }): Promise<TimeEntry | null>;
  listForUser(userId: string, range: DateRange): Promise<TimeEntry[]>;
  pageForUser(userId: string, page: PageRequest, range?: DateRange): Promise<Page<TimeEntryWithPeople>>;
  page(filter: TimeEntryFilter, page: PageRequest): Promise<Page<TimeEntryWithPeople>>;
  clockIn(userId: string, shiftId: string | null): Promise<TimeEntry>;
  /** Sets clock_out to the database server time. */
  clockOut(id: string): Promise<TimeEntry>;
  correct(id: string, correction: Correction): Promise<TimeEntry | null>;
  approve(id: string, approvedBy: string): Promise<TimeEntry | null>;
  /** Approves closed, not-yet-approved entries; returns the ids actually approved. */
  approveMany(ids: string[], approvedBy: string): Promise<string[]>;
  /** Every user's entries (with breaks) whose clock-in falls in the range. */
  listInRange(range: DateRange): Promise<TimeEntry[]>;
  reportEntries(range: DateRange, userId?: string): Promise<ReportEntry[]>;
  openEntries(): Promise<OpenEntrySnapshot[]>;
  countPending(): Promise<number>;
}

export interface BreakRepository {
  findById(id: string): Promise<(Break & { entryUserId: string; entryClosed: boolean }) | null>;
  start(timeEntryId: string): Promise<Break>;
  /** Ends the break at database server time. */
  end(id: string): Promise<Break>;
  endRunning(timeEntryId: string): Promise<void>;
}

export interface BreakRuleRepository {
  list(): Promise<BreakRule[]>;
}

export interface Repositories {
  profiles: ProfileRepository;
  shifts: ShiftRepository;
  timeEntries: TimeEntryRepository;
  breaks: BreakRepository;
  breakRules: BreakRuleRepository;
}

/**
 * Runs work in one database transaction *as the given principal*, so Row
 * Level Security applies to every query inside it.
 */
export interface UnitOfWork {
  run<T>(principal: Principal, work: (repos: Repositories) => Promise<T>): Promise<T>;
}

// ----------------------------------------------------------------- external services

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds */
  expiresAt: number;
  userId: string;
}

export interface AuthProvider {
  register(input: { name: string; email: string; password: string }): Promise<{ session: AuthSession | null }>;
  login(input: { email: string; password: string }): Promise<AuthSession>;
  refresh(refreshToken: string): Promise<AuthSession>;
  sendPasswordReset(email: string): Promise<void>;
}

export interface FileStorage {
  upload(bucket: string, path: string, body: Buffer, contentType: string): Promise<void>;
  signedUrl(bucket: string, path: string, expiresInSeconds: number): Promise<string | null>;
}

export interface Clock {
  now(): Date;
}

export interface AppSettings {
  timeZone: string;
  lateGraceMinutes: number;
  /** How far from a shift's start a clock-in still links to it. */
  shiftMatchWindowMinutes: number;
}

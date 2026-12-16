import type {
  Correction,
  OpenEntrySnapshot,
  TimeEntryFilter,
  TimeEntryRepository,
  TimeEntryWithPeople,
} from '../../../application/ports.js';
import type { DateRange, Page, PageRequest, TimeEntry } from '../../../domain/entities.js';
import type { ReportEntry } from '../../../domain/reports/summary.js';
import type { Queryable } from '../client.js';
import { toTimeEntry, type TimeEntryRow } from './mappers.js';

interface TimeEntryPeopleRow extends TimeEntryRow {
  userName: string;
  weeklyTargetHours: number;
  shiftPlannedStart: Date | null;
  shiftPlannedEnd: Date | null;
  shiftLocation: string | null;
}

const toEntryWithPeople = (r: TimeEntryPeopleRow): TimeEntryWithPeople => ({
  ...toTimeEntry(r),
  userName: r.userName,
  weeklyTargetHours: Number(r.weeklyTargetHours),
  shift:
    r.shiftPlannedStart && r.shiftPlannedEnd
      ? { plannedStart: r.shiftPlannedStart, plannedEnd: r.shiftPlannedEnd, location: r.shiftLocation ?? '' }
      : null,
});

export class PgTimeEntryRepository implements TimeEntryRepository {
  constructor(private readonly q: Queryable) {}

  /** Entry columns + its breaks as one JSON array (single round trip, no N+1). */
  private entrySelect(alias = 'te') {
    const q = this.q;
    const t = q(alias);
    return q`
      ${t}.id, ${t}.user_id, ${t}.shift_id, ${t}.clock_in, ${t}.clock_out, ${t}.status,
      ${t}.worked_minutes, ${t}.break_minutes, ${t}.break_compliant,
      ${t}.corrected_by, ${t}.correction_note, ${t}.approved_by, ${t}.approved_at,
      coalesce((
        select json_agg(json_build_object(
                 'id', b.id, 'timeEntryId', b.time_entry_id, 'startAt', b.start_at, 'endAt', b.end_at
               ) order by b.start_at)
          from public.breaks b where b.time_entry_id = ${t}.id
      ), '[]'::json) as breaks
    `;
  }

  async findById(id: string, opts: { lock?: boolean } = {}): Promise<TimeEntry | null> {
    const q = this.q;
    const [row] = await q<TimeEntryRow[]>`
      select ${this.entrySelect()} from public.time_entries te
       where te.id = ${id}
       ${opts.lock ? q`for update of te` : q``}
    `;
    return row ? toTimeEntry(row) : null;
  }

  async findOpenForUser(userId: string, opts: { lock?: boolean } = {}): Promise<TimeEntry | null> {
    const q = this.q;
    const [row] = await q<TimeEntryRow[]>`
      select ${this.entrySelect()} from public.time_entries te
       where te.user_id = ${userId} and te.clock_out is null
       ${opts.lock ? q`for update of te` : q``}
    `;
    return row ? toTimeEntry(row) : null;
  }

  async listForUser(userId: string, range: DateRange): Promise<TimeEntry[]> {
    const rows = await this.q<TimeEntryRow[]>`
      select ${this.entrySelect()} from public.time_entries te
       where te.user_id = ${userId} and te.clock_in >= ${range.from} and te.clock_in < ${range.to}
       order by te.clock_in
    `;
    return rows.map(toTimeEntry);
  }

  pageForUser(userId: string, page: PageRequest, range?: DateRange): Promise<Page<TimeEntryWithPeople>> {
    return this.page({ userId, range }, page);
  }

  async page(f: TimeEntryFilter, page: PageRequest): Promise<Page<TimeEntryWithPeople>> {
    const q = this.q;
    // Fetch one extra row instead of COUNT(*): constant cost regardless of table size.
    const rows = await q<TimeEntryPeopleRow[]>`
      select ${this.entrySelect()},
             p.name as user_name, p.weekly_target_hours,
             s.planned_start as shift_planned_start, s.planned_end as shift_planned_end, s.location as shift_location
        from public.time_entries te
        join public.profiles p on p.id = te.user_id
        left join public.shifts s on s.id = te.shift_id
       where true
         ${f.userId ? q`and te.user_id = ${f.userId}` : q``}
         ${f.status ? q`and te.status = ${f.status}` : q``}
         ${f.range ? q`and te.clock_in >= ${f.range.from} and te.clock_in < ${f.range.to}` : q``}
       order by te.clock_in desc, te.id
       limit ${page.pageSize + 1} offset ${(page.page - 1) * page.pageSize}
    `;
    const hasMore = rows.length > page.pageSize;
    return {
      items: rows.slice(0, page.pageSize).map(toEntryWithPeople),
      page: page.page,
      pageSize: page.pageSize,
      hasMore,
    };
  }

  async clockIn(userId: string, shiftId: string | null): Promise<TimeEntry> {
    const [row] = await this.q<TimeEntryRow[]>`
      insert into public.time_entries (user_id, shift_id) values (${userId}, ${shiftId})
      returning *, '[]'::json as breaks
    `;
    return toTimeEntry(row!);
  }

  async clockOut(id: string): Promise<TimeEntry> {
    const [row] = await this.q<TimeEntryRow[]>`
      with updated as (
        update public.time_entries set clock_out = now() where id = ${id} returning *
      )
      select ${this.entrySelect('updated')} from updated
    `;
    return toTimeEntry(row!);
  }

  async correct(id: string, c: Correction): Promise<TimeEntry | null> {
    const [row] = await this.q<TimeEntryRow[]>`
      with updated as (
        update public.time_entries
           set clock_in = ${c.clockIn}, clock_out = ${c.clockOut}, status = 'corrected',
               correction_note = ${c.note}, corrected_by = ${c.correctedBy},
               approved_by = null, approved_at = null
         where id = ${id}
        returning *
      )
      select ${this.entrySelect('updated')} from updated
    `;
    return row ? toTimeEntry(row) : null;
  }

  async approve(id: string, approvedBy: string): Promise<TimeEntry | null> {
    const [row] = await this.q<TimeEntryRow[]>`
      with updated as (
        update public.time_entries
           set status = 'approved', approved_by = ${approvedBy}, approved_at = now()
         where id = ${id}
        returning *
      )
      select ${this.entrySelect('updated')} from updated
    `;
    return row ? toTimeEntry(row) : null;
  }

  async approveMany(ids: string[], approvedBy: string): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await this.q<{ id: string }[]>`
      update public.time_entries
         set status = 'approved', approved_by = ${approvedBy}, approved_at = now()
       where id in ${this.q(ids)} and clock_out is not null and status <> 'approved'
      returning id
    `;
    return rows.map((r) => r.id);
  }

  async listInRange(range: DateRange): Promise<TimeEntry[]> {
    const rows = await this.q<TimeEntryRow[]>`
      select ${this.entrySelect()} from public.time_entries te
       where te.clock_in >= ${range.from} and te.clock_in < ${range.to}
          or (te.clock_out is null and te.clock_in < ${range.to})
       order by te.clock_in
    `;
    return rows.map(toTimeEntry);
  }

  async reportEntries(range: DateRange, userId?: string): Promise<ReportEntry[]> {
    const q = this.q;
    return q<ReportEntry[]>`
      select te.user_id, p.name as user_name, p.weekly_target_hours::float8 as weekly_target_hours,
             te.clock_in, s.planned_start, s.planned_end,
             coalesce(
               te.worked_minutes,
               greatest(0,
                 extract(epoch from (now() - te.clock_in)) / 60
                 - coalesce((select sum(extract(epoch from (coalesce(b.end_at, now()) - b.start_at)) / 60)
                               from public.breaks b where b.time_entry_id = te.id), 0)
               )
             )::float8 as worked_minutes
        from public.time_entries te
        join public.profiles p on p.id = te.user_id
        left join public.shifts s on s.id = te.shift_id
       where te.clock_in >= ${range.from} and te.clock_in < ${range.to}
         ${userId ? q`and te.user_id = ${userId}` : q``}
       order by te.clock_in
    `;
  }

  async openEntries(): Promise<OpenEntrySnapshot[]> {
    return this.q<OpenEntrySnapshot[]>`
      select te.id as entry_id, te.user_id, p.name as user_name, p.avatar_path, te.clock_in,
             (select b.start_at from public.breaks b
               where b.time_entry_id = te.id and b.end_at is null) as break_started_at,
             s.planned_end as shift_end
        from public.time_entries te
        join public.profiles p on p.id = te.user_id
        left join public.shifts s on s.id = te.shift_id
       where te.clock_out is null
       order by te.clock_in
    `;
  }

  async countPending(): Promise<number> {
    const [row] = await this.q<{ count: number }[]>`
      select count(*)::int as count from public.time_entries where status = 'pending' and clock_out is not null
    `;
    return row?.count ?? 0;
  }
}

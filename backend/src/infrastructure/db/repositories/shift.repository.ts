import type { NewShift, ShiftFilter, ShiftPatch, ShiftRepository } from '../../../application/ports.js';
import type { Shift } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';
import { toShift, type ShiftRow } from './mappers.js';

export class PgShiftRepository implements ShiftRepository {
  constructor(private readonly q: Queryable) {}

  async findById(id: string): Promise<Shift | null> {
    const [row] = await this.q<ShiftRow[]>`
      select id, user_id, planned_start, planned_end, location, status from public.shifts where id = ${id}
    `;
    return row ? toShift(row) : null;
  }

  async list(f: ShiftFilter): Promise<Shift[]> {
    const q = this.q;
    const rows = await q<ShiftRow[]>`
      select id, user_id, planned_start, planned_end, location, status
        from public.shifts
       where planned_start >= ${f.from} and planned_start < ${f.to}
         ${f.userId ? q`and user_id = ${f.userId}` : q``}
         ${f.includeCancelled ? q`` : q`and status = 'scheduled'`}
       order by planned_start
    `;
    return rows.map(toShift);
  }

  async findForClockIn(userId: string, at: Date, windowMinutes: number): Promise<Shift | null> {
    const [row] = await this.q<ShiftRow[]>`
      select id, user_id, planned_start, planned_end, location, status
        from public.shifts
       where user_id = ${userId}
         and status = 'scheduled'
         and planned_start - make_interval(mins => ${windowMinutes}) <= ${at}
         and planned_end > ${at}
       order by abs(extract(epoch from (planned_start - ${at}::timestamptz)))
       limit 1
    `;
    return row ? toShift(row) : null;
  }

  async hasOverlap(userId: string, start: Date, end: Date, excludeId?: string): Promise<boolean> {
    const q = this.q;
    const [row] = await q<{ exists: boolean }[]>`
      select exists (
        select 1 from public.shifts
         where user_id = ${userId}
           and status = 'scheduled'
           and planned_start < ${end}
           and planned_end > ${start}
           ${excludeId ? q`and id <> ${excludeId}` : q``}
      ) as exists
    `;
    return Boolean(row?.exists);
  }

  async create(input: NewShift): Promise<Shift> {
    const [row] = await this.q<ShiftRow[]>`
      insert into public.shifts (user_id, planned_start, planned_end, location, created_by)
      values (${input.userId}, ${input.plannedStart}, ${input.plannedEnd}, ${input.location}, ${input.createdBy})
      returning id, user_id, planned_start, planned_end, location, status
    `;
    return toShift(row!);
  }

  async update(id: string, patch: ShiftPatch): Promise<Shift | null> {
    const set: Record<string, unknown> = {};
    if (patch.plannedStart) set.planned_start = patch.plannedStart;
    if (patch.plannedEnd) set.planned_end = patch.plannedEnd;
    if (patch.location !== undefined) set.location = patch.location;
    if (patch.status) set.status = patch.status;
    if (Object.keys(set).length === 0) return this.findById(id);
    const [row] = await this.q<ShiftRow[]>`
      update public.shifts set ${this.q(set)} where id = ${id}
      returning id, user_id, planned_start, planned_end, location, status
    `;
    return row ? toShift(row) : null;
  }
}

import type { BreakRepository } from '../../../application/ports.js';
import type { Break } from '../../../domain/entities.js';
import { Errors } from '../../../domain/errors.js';
import type { Queryable } from '../client.js';
import { toBreak } from './mappers.js';

export class PgBreakRepository implements BreakRepository {
  constructor(private readonly q: Queryable) {}

  async findById(id: string) {
    const [row] = await this.q<(Break & { entryUserId: string; entryClosed: boolean })[]>`
      select b.id, b.time_entry_id, b.start_at, b.end_at,
             te.user_id as entry_user_id, (te.clock_out is not null) as entry_closed
        from public.breaks b
        join public.time_entries te on te.id = b.time_entry_id
       where b.id = ${id}
       for update of b
    `;
    return row ? { ...toBreak(row), entryUserId: row.entryUserId, entryClosed: row.entryClosed } : null;
  }

  async start(timeEntryId: string): Promise<Break> {
    const [row] = await this.q<Break[]>`
      insert into public.breaks (time_entry_id) values (${timeEntryId})
      returning id, time_entry_id, start_at, end_at
    `;
    return toBreak(row!);
  }

  async end(id: string): Promise<Break> {
    const [row] = await this.q<Break[]>`
      update public.breaks set end_at = now() where id = ${id} and end_at is null
      returning id, time_entry_id, start_at, end_at
    `;
    if (!row) throw Errors.conflict('This break has already ended', 'BREAK_ALREADY_ENDED');
    return toBreak(row);
  }

  async endRunning(timeEntryId: string): Promise<void> {
    await this.q`
      update public.breaks set end_at = greatest(now(), start_at + interval '1 second')
       where time_entry_id = ${timeEntryId} and end_at is null
    `;
  }
}

import type { BreakRuleRepository } from '../../../application/ports.js';
import type { BreakRule } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';

export class PgBreakRuleRepository implements BreakRuleRepository {
  constructor(private readonly q: Queryable) {}

  list(): Promise<BreakRule[]> {
    return this.q<BreakRule[]>`
      select id, min_work_minutes, required_break_minutes from public.break_rules order by min_work_minutes
    `;
  }
}

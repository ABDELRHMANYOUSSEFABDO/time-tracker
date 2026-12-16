import type { Repositories, UnitOfWork } from '../../application/ports.js';
import type { Principal } from '../../domain/entities.js';
import type { Sql, Tx } from './client.js';
import { translateDbError } from './errors.js';
import { PgBreakRepository } from './repositories/break.repository.js';
import { PgBreakRuleRepository } from './repositories/break-rule.repository.js';
import { PgProfileRepository } from './repositories/profile.repository.js';
import { PgShiftRepository } from './repositories/shift.repository.js';
import { PgTimeEntryRepository } from './repositories/time-entry.repository.js';

const STATEMENT_TIMEOUT = '8s';

/**
 * Each unit of work is one transaction that impersonates the caller exactly
 * like PostgREST does: `role = authenticated` and `request.jwt.claims` set
 * locally. RLS policies therefore guard every query the API runs — a bug in a
 * handler cannot leak another user's rows.
 *
 * Setting the context costs a single statement; the rest of the transaction
 * runs directly on a pooled connection (no extra HTTP hop through PostgREST).
 */
export class PgUnitOfWork implements UnitOfWork {
  constructor(private readonly sql: Sql) {}

  async run<T>(principal: Principal, work: (repos: Repositories) => Promise<T>): Promise<T> {
    const claims = JSON.stringify({ sub: principal.userId, role: 'authenticated', user_role: principal.role });
    try {
      return (await this.sql.begin(async (tx) => {
        await tx`
          select set_config('role', 'authenticated', true),
                 set_config('request.jwt.claims', ${claims}, true),
                 set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true)
        `;
        return work(createRepositories(tx));
      })) as T;
    } catch (error) {
      throw translateDbError(error);
    }
  }
}

export function createRepositories(tx: Tx | Sql): Repositories {
  return {
    profiles: new PgProfileRepository(tx),
    shifts: new PgShiftRepository(tx),
    timeEntries: new PgTimeEntryRepository(tx),
    breaks: new PgBreakRepository(tx),
    breakRules: new PgBreakRuleRepository(tx),
  };
}

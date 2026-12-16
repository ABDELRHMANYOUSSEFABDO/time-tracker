import { DomainError, Errors } from '../../domain/errors.js';

interface PgErrorLike {
  name?: string;
  code?: string;
  constraint_name?: string;
  message?: string;
}

const isPgError = (e: unknown): e is PgErrorLike =>
  typeof e === 'object' && e !== null && (e as PgErrorLike).name === 'PostgresError';

/** Translate database errors into domain errors so callers never see SQL details. */
export function translateDbError(error: unknown): unknown {
  if (error instanceof DomainError || !isPgError(error)) return error;
  const constraint = error.constraint_name ?? '';
  switch (error.code) {
    case '23505':
      if (constraint === 'time_entries_one_open_per_user') {
        return Errors.conflict('You are already clocked in', 'ALREADY_CLOCKED_IN');
      }
      if (constraint === 'breaks_one_running_per_entry') {
        return Errors.conflict('A break is already running', 'BREAK_ALREADY_RUNNING');
      }
      return Errors.conflict('This record already exists');
    case '23503':
      return Errors.validation('A referenced record does not exist', 'INVALID_REFERENCE');
    case '23514':
      return Errors.validation(error.message ?? 'Constraint violated', 'CONSTRAINT_VIOLATION');
    case '22P02':
    case '22007':
    case '22008':
      return Errors.validation('Invalid input value');
    case '42501':
      return Errors.forbidden(error.message?.startsWith('permission denied') ? undefined : error.message);
    case '57014':
      return Errors.unavailable('The database query timed out');
    default:
      return error;
  }
}

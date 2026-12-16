import { isAdminRole, type Principal } from '../domain/entities.js';
import { Errors } from '../domain/errors.js';

/** Application-level authorization (the HTTP layer and RLS check this too). */
export function assertAdmin(principal: Principal): void {
  if (!isAdminRole(principal.role)) throw Errors.forbidden('Admin or manager role required');
}

import type { DateRange, Principal, Shift } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';
import { assertAdmin } from '../guards.js';
import type { ShiftPatch, UnitOfWork } from '../ports.js';

const MAX_RANGE_DAYS = 93;

function assertRange(range: DateRange) {
  if (range.to <= range.from) throw Errors.validation('"to" must be after "from"');
  if (range.to.getTime() - range.from.getTime() > MAX_RANGE_DAYS * 86_400_000) {
    throw Errors.validation(`Date range cannot exceed ${MAX_RANGE_DAYS} days`);
  }
}

function assertShiftWindow(start: Date, end: Date) {
  if (end <= start) throw Errors.validation('Shift end must be after its start');
  if (end.getTime() - start.getTime() > 24 * 3_600_000) throw Errors.validation('A shift cannot exceed 24 hours');
}

export class ShiftService {
  constructor(private readonly uow: UnitOfWork) {}

  listMine(principal: Principal, range: DateRange): Promise<Shift[]> {
    assertRange(range);
    return this.uow.run(principal, (r) => r.shifts.list({ ...range, userId: principal.userId }));
  }

  list(principal: Principal, filter: DateRange & { userId?: string; includeCancelled?: boolean }): Promise<Shift[]> {
    assertAdmin(principal);
    assertRange(filter);
    return this.uow.run(principal, (r) => r.shifts.list(filter));
  }

  create(
    principal: Principal,
    input: { userId: string; plannedStart: Date; plannedEnd: Date; location: string },
  ): Promise<Shift> {
    assertAdmin(principal);
    assertShiftWindow(input.plannedStart, input.plannedEnd);
    return this.uow.run(principal, async (r) => {
      const employee = await r.profiles.findById(input.userId);
      if (!employee) throw Errors.notFound('Employee');
      if (await r.shifts.hasOverlap(input.userId, input.plannedStart, input.plannedEnd)) {
        throw Errors.conflict('This employee already has a shift in that time window', 'SHIFT_OVERLAP');
      }
      return r.shifts.create({ ...input, createdBy: principal.userId });
    });
  }

  update(principal: Principal, id: string, patch: ShiftPatch): Promise<Shift> {
    assertAdmin(principal);
    return this.uow.run(principal, async (r) => {
      const current = await r.shifts.findById(id);
      if (!current) throw Errors.notFound('Shift');
      const start = patch.plannedStart ?? current.plannedStart;
      const end = patch.plannedEnd ?? current.plannedEnd;
      assertShiftWindow(start, end);
      const reactivating = patch.status === 'scheduled' || (patch.status === undefined && current.status === 'scheduled');
      if (reactivating && (await r.shifts.hasOverlap(current.userId, start, end, id))) {
        throw Errors.conflict('This employee already has a shift in that time window', 'SHIFT_OVERLAP');
      }
      const updated = await r.shifts.update(id, patch);
      if (!updated) throw Errors.notFound('Shift');
      return updated;
    });
  }
}

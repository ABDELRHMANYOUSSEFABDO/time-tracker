import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { SHIFT_STATUSES } from '../../domain/entities.js';
import { addDays, dayKey, startOfDay } from '../../domain/time/calendar.js';
import { principalOf } from '../plugins/auth.js';
import { presentShift } from '../presenters/index.js';
import { dateTimeInput, errorResponses, idParams } from '../schemas/common.js';
import { shiftDto } from '../schemas/dto.js';
import type { RouteDeps } from './types.js';

const rangeQuery = z.object({ from: dateTimeInput.optional(), to: dateTimeInput.optional() });

export const shiftRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { services, settings }) => {
  /** Default window: today → 14 days ahead (in business time zone). */
  const defaultRange = (from?: Date, to?: Date) => {
    const today = dayKey(new Date(), settings.timeZone);
    const f = from ?? startOfDay(today, settings.timeZone);
    return { from: f, to: to ?? startOfDay(addDays(dayKey(f, settings.timeZone), 14), settings.timeZone) };
  };

  app.get(
    '/shifts/my',
    {
      onRequest: [app.authenticate],
      schema: { querystring: rangeQuery, response: { 200: z.array(shiftDto), ...errorResponses } },
    },
    async (request) => {
      const shifts = await services.shifts.listMine(principalOf(request), defaultRange(request.query.from, request.query.to));
      return shifts.map(presentShift);
    },
  );

  app.get(
    '/shifts',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        querystring: rangeQuery.extend({
          userId: z.uuid().optional(),
          includeCancelled: z.stringbool().default(false),
        }),
        response: { 200: z.array(shiftDto), ...errorResponses },
      },
    },
    async (request) => {
      const { from, to, userId, includeCancelled } = request.query;
      const shifts = await services.shifts.list(principalOf(request), {
        ...defaultRange(from, to),
        userId,
        includeCancelled,
      });
      return shifts.map(presentShift);
    },
  );

  app.post(
    '/shifts',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        body: z.object({
          userId: z.uuid(),
          plannedStart: dateTimeInput,
          plannedEnd: dateTimeInput,
          location: z.string().trim().max(120).default(''),
        }),
        response: { 201: shiftDto, ...errorResponses },
      },
    },
    async (request, reply) => {
      const shift = await services.shifts.create(principalOf(request), request.body);
      return reply.status(201).send(presentShift(shift));
    },
  );

  app.patch(
    '/shifts/:id',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        params: idParams,
        body: z
          .object({
            plannedStart: dateTimeInput.optional(),
            plannedEnd: dateTimeInput.optional(),
            location: z.string().trim().max(120).optional(),
            status: z.enum(SHIFT_STATUSES).optional(),
          })
          .refine((b) => Object.values(b).some((v) => v !== undefined), 'Provide at least one field to update'),
        response: { 200: shiftDto, ...errorResponses },
      },
    },
    async (request) => presentShift(await services.shifts.update(principalOf(request), request.params.id, request.body)),
  );
};

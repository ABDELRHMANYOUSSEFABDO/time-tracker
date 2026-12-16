import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ENTRY_STATUSES } from '../../domain/entities.js';
import { principalOf } from '../plugins/auth.js';
import { presentBreak, presentEnrichedEntry, presentEntry, presentToday } from '../presenters/index.js';
import { dateTimeInput, errorResponses, idParams, optionalRangeQuery, pageOf, pageQuery } from '../schemas/common.js';
import { breakDto, breakStatusDto, enrichedEntryDto, timeEntryDto, todayDto } from '../schemas/dto.js';
import type { RouteDeps } from './types.js';

const range = (q: { from?: Date; to?: Date }) => (q.from && q.to ? { from: q.from, to: q.to } : undefined);

export const timeEntryRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { services }) => {
  app.get(
    '/time-entries/today',
    { onRequest: [app.authenticate], schema: { response: { 200: todayDto, ...errorResponses } } },
    async (request) => presentToday(await services.time.today(principalOf(request))),
  );

  app.post(
    '/time-entries/clock-in',
    { onRequest: [app.authenticate], schema: { response: { 201: timeEntryDto, ...errorResponses } } },
    async (request, reply) => reply.status(201).send(presentEntry(await services.time.clockIn(principalOf(request)))),
  );

  app.post(
    '/time-entries/clock-out',
    {
      onRequest: [app.authenticate],
      schema: {
        response: { 200: z.object({ entry: timeEntryDto, breakStatus: breakStatusDto }), ...errorResponses },
      },
    },
    async (request) => {
      const { entry, breakStatus } = await services.time.clockOut(principalOf(request));
      return { entry: presentEntry(entry), breakStatus };
    },
  );

  app.post(
    '/time-entries/:id/breaks',
    {
      onRequest: [app.authenticate],
      schema: { params: idParams, response: { 201: breakDto, ...errorResponses } },
    },
    async (request, reply) =>
      reply.status(201).send(presentBreak(await services.time.startBreak(principalOf(request), request.params.id))),
  );

  app.patch(
    '/breaks/:id/end',
    {
      onRequest: [app.authenticate],
      schema: { params: idParams, response: { 200: breakDto, ...errorResponses } },
    },
    async (request) => presentBreak(await services.time.endBreak(principalOf(request), request.params.id)),
  );

  app.get(
    '/time-entries/my',
    {
      onRequest: [app.authenticate],
      schema: {
        querystring: pageQuery.and(optionalRangeQuery),
        response: { 200: pageOf(enrichedEntryDto), ...errorResponses },
      },
    },
    async (request) => {
      const { page, pageSize } = request.query;
      const result = await services.time.listMine(principalOf(request), { page, pageSize }, range(request.query));
      return { ...result, items: result.items.map(presentEnrichedEntry) };
    },
  );

  app.get(
    '/time-entries',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        querystring: pageQuery
          .extend({ userId: z.uuid().optional(), status: z.enum(ENTRY_STATUSES).optional() })
          .and(optionalRangeQuery),
        response: { 200: pageOf(enrichedEntryDto), ...errorResponses },
      },
    },
    async (request) => {
      const { page, pageSize, userId, status } = request.query;
      const result = await services.time.list(
        principalOf(request),
        { userId, status, range: range(request.query) },
        { page, pageSize },
      );
      return { ...result, items: result.items.map(presentEnrichedEntry) };
    },
  );

  app.patch(
    '/time-entries/:id',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        params: idParams,
        body: z
          .object({
            clockIn: dateTimeInput.optional(),
            clockOut: dateTimeInput.optional(),
            note: z.string().trim().min(3, 'A correction note is required (min. 3 characters)').max(500),
          })
          .refine((b) => b.clockIn || b.clockOut, 'Provide clockIn and/or clockOut'),
        response: { 200: timeEntryDto, ...errorResponses },
      },
    },
    async (request) =>
      presentEntry(await services.time.correct(principalOf(request), request.params.id, request.body)),
  );

  app.patch(
    '/time-entries/approve',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        body: z.object({ ids: z.array(z.uuid()).min(1).max(100) }),
        response: { 200: z.object({ approved: z.array(z.uuid()), skipped: z.array(z.uuid()) }), ...errorResponses },
      },
    },
    async (request) => services.time.approveMany(principalOf(request), request.body.ids),
  );

  app.patch(
    '/time-entries/:id/approve',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: { params: idParams, response: { 200: timeEntryDto, ...errorResponses } },
    },
    async (request) => presentEntry(await services.time.approve(principalOf(request), request.params.id)),
  );
};

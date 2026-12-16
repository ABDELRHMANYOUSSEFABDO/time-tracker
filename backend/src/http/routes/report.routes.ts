import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { GRANULARITIES } from '../../domain/reports/summary.js';
import { principalOf } from '../plugins/auth.js';
import { presentFloor, presentOverview, presentProfile } from '../presenters/index.js';
import { dateTimeInput, errorResponses } from '../schemas/common.js';
import { floorDto, overviewDto, profileDto, reportSummaryDto } from '../schemas/dto.js';
import type { RouteDeps } from './types.js';

const reportQuery = z.object({
  from: dateTimeInput,
  to: dateTimeInput,
  granularity: z.enum(GRANULARITIES).default('week'),
  userId: z.uuid().optional(),
});

export const reportRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { services }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  app.get(
    '/reports/summary',
    { ...admin, schema: { querystring: reportQuery, response: { 200: reportSummaryDto, ...errorResponses } } },
    async (request) => {
      const summary = await services.reports.summary(principalOf(request), request.query);
      return { ...summary, from: request.query.from.toISOString(), to: request.query.to.toISOString() };
    },
  );

  app.get(
    '/reports/export',
    { ...admin, schema: { querystring: reportQuery } },
    async (request, reply) => {
      const { csv, filename, url } = await services.reports.exportCsv(principalOf(request), request.query);
      reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${filename}"`)
        .header('cache-control', 'no-store');
      if (url) reply.header('x-export-url', url);
      // BOM so Excel opens UTF-8 names (Arabic etc.) correctly.
      return reply.send(`﻿${csv}`);
    },
  );

  app.get(
    '/reports/overview',
    { ...admin, schema: { response: { 200: overviewDto, ...errorResponses } } },
    async (request) => presentOverview(await services.reports.overview(principalOf(request))),
  );

  app.get(
    '/reports/floor',
    {
      ...admin,
      schema: {
        querystring: z.object({ date: z.iso.date().optional() }),
        response: { 200: floorDto, ...errorResponses },
      },
    },
    async (request) => presentFloor(await services.reports.floor(principalOf(request), request.query.date)),
  );

  app.get(
    '/employees',
    { ...admin, schema: { response: { 200: z.array(profileDto), ...errorResponses } } },
    async (request) => (await services.reports.employees(principalOf(request))).map((p) => presentProfile(p, null)),
  );
};

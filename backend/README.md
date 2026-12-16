# Backend — Fastify API

TypeScript · Fastify 5 · Zod 4 · postgres.js · Supabase (Postgres, Auth, Storage)

## Setup

```bash
cp .env.example .env    # fill in the values below
npm install
npm run db:migrate      # applies supabase/migrations/*.sql (tracked, idempotent)
npm run db:seed         # 7 users, 2 weeks of shifts & entries (re-runnable)
npm run dev             # http://localhost:3000  (GET /health)
```

| Variable | Where to find it |
|---|---|
| `DATABASE_URL` | Supabase → Connect → Session pooler URI (port 5432). With the transaction pooler (6543), also set `DB_PREPARE=false`. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API. Server only: used for Storage and the seed script. |
| `SUPABASE_JWT_SECRET` | Only for projects on the legacy HS256 secret. Leave it empty to verify tokens with JWKS. |
| `DB_SSL` | `auto` (default) encrypts every non-local connection. Use `verify-full` together with `DB_SSL_CA_PATH` to also check the certificate. |
| `APP_TIMEZONE` | Business time zone for "today", weeks and reports (default `Africa/Cairo`) |

### Supabase setup

1. **Run the migrations**: `npm run db:migrate`, or paste the four files from `supabase/migrations` into the SQL editor in order.
2. **Access-token hook** (puts `user_role` in every JWT): Authentication → Hooks → *Customize Access Token* → Postgres function `public.custom_access_token_hook`. If you skip this, the API falls back to a cached profile lookup.
3. **Email confirmation**: for quick testing, turn off Authentication → Sign In / Providers → Email → *Confirm email*. If it stays on, `POST /auth/register` returns `requiresEmailConfirmation: true`, and the app shows a "check your inbox" screen.
4. **Password reset redirect** (optional): set `PASSWORD_RESET_REDIRECT_URL` and add it under Authentication → URL Configuration.

The migrations also create the private `avatars` and `exports` buckets and add `time_entries` to the Realtime publication.

## Architecture

```
src/
├── domain/            pure business rules, no framework imports
│   ├── entities.ts    types, roles, statuses
│   ├── errors.ts      DomainError (kind + stable code)
│   ├── time/          calendar (tz-aware), break policy, metrics (overtime, lateness)
│   └── reports/       O(n) summary aggregation + CSV (formula-injection safe)
├── application/
│   ├── ports.ts       repository & service interfaces, UnitOfWork
│   └── use-cases/     AuthService, ShiftService, TimeTrackingService, ReportService
├── infrastructure/
│   ├── db/            postgres.js pool, PgUnitOfWork (RLS context), repositories, error translation
│   ├── security/      JWT verification (HS256 or JWKS), cached role lookup
│   ├── supabase/      Auth provider, Storage
│   └── config/env.ts  Zod-validated environment
├── http/              Fastify app, plugins (auth, errors), routes, Zod schemas, presenters
├── container.ts       composition root
└── server.ts          entry point + graceful shutdown
```

**How a request flows:** route (Zod validates) → use case (authorisation and rules) → `UnitOfWork.run(principal, …)`, which opens a transaction with `role=authenticated` and the JWT claims → repositories → presenter (Zod-serialised DTO).

## API

All errors use the same shape: `{ statusCode, error, message, code? }`.

| Method | Route | Access |
|---|---|---|
| POST | `/auth/register` · `/auth/login` · `/auth/refresh` · `/auth/forgot-password` | public, rate-limited |
| GET | `/auth/me` | user |
| POST | `/auth/me/avatar` (multipart `file`, ≤ 2 MB) | user |
| GET | `/shifts/my?from&to` | user |
| GET · POST · PATCH | `/shifts` · `/shifts/:id` | admin |
| GET | `/time-entries/today` (everything the clock screen needs, in one call) | user |
| POST | `/time-entries/clock-in` · `/time-entries/clock-out` | user |
| POST · PATCH | `/time-entries/:id/breaks` · `/breaks/:id/end` | user |
| GET | `/time-entries/my?page&pageSize&from&to` | user |
| GET | `/time-entries?userId&status&from&to&page&pageSize` | admin |
| PATCH | `/time-entries/:id` (correction, `note` required) · `/time-entries/:id/approve` | admin |
| PATCH | `/time-entries/approve` — bulk `{ ids: uuid[] }` (≤ 100), returns `{ approved, skipped }` | admin |
| GET | `/reports/summary?from&to&granularity&userId` · `/reports/export` (CSV) · `/reports/overview` | admin |
| GET | `/reports/floor?date=YYYY-MM-DD`: each employee's shifts, entries and breaks for one day, plus a computed status (working, on break, missing, scheduled, done or off), in one call | admin |
| GET | `/employees` · `/health` | admin · public |

## Business rules

- **Break rules** (`break_rules` table, seeded with: more than 6 h → 30 min, more than 9 h → 45 min) are evaluated on **net** worked time. The DB trigger and `domain/time/break-policy.ts` implement the same rule.
- **Overtime** is worked time beyond the linked shift's length. Without a shift, it's measured against `weekly_target_hours / 5`.
- **Late arrival** means clocking in more than `LATE_GRACE_MINUTES` (default 5) after the planned start.
- **Clock-in links a shift** when the clock-in falls between `SHIFT_MATCH_WINDOW_MINUTES` before the shift starts and the shift's end. The closest shift wins.
- **Corrections** recompute the metrics, require a note, and reset any earlier approval.

## Tests

```bash
npm run test:unit
TEST_DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm test
```

The integration tests create a temporary database, apply `test/sql/supabase-stub.sql` (the `auth` schema and roles) plus the real migrations, and exercise the HTTP API and RLS directly.

# Time Tracker — Full-Stack Challenge

A mobile time clock, a REST API and an admin dashboard, built as one connected system.

| Part | Stack | Folder |
|---|---|---|
| Mobile app (employees) | Expo SDK 58 · React Native 0.88 · Expo Router · TanStack Query · TypeScript | [`/mobile`](mobile/README.md) |
| REST API | Node.js · Fastify 5 · Zod 4 · postgres.js · TypeScript | [`/backend`](backend/README.md) |
| Admin dashboard | React 19 · Vite 8 · Tailwind CSS 4 · TanStack Query · Supabase Realtime | [`/dashboard`](dashboard/README.md) |
| Database / Auth / Storage | Supabase (PostgreSQL + RLS, Supabase Auth, Storage) | [`/backend/supabase/migrations`](backend/supabase/migrations) |

## 🎥 Videos

- **Walkthrough (4:14):** [videos/walkthrough.mp4](videos/walkthrough.mp4) — clock in → break → clock out on mobile, correct & approve the entry in the dashboard, weekly report, code structure and one technical decision
- **Strength Showcase — Mobile Application (2:27):** [videos/strength-showcase-mobile.mp4](videos/strength-showcase-mobile.mp4) — daily clock, history, shifts & settings (dark mode, Arabic RTL), plus a look at the ring rendering and the per-second re-render decision

## 🔑 Test credentials (created by the seed script)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@timetracker.test` | `Admin123!` |
| Manager | `manager@timetracker.test` | `Manager123!` |
| Employee | `employee@timetracker.test` | `Employee123!` |

Four more employees (`karim@`, `nour@`, `yasmin@`, `ahmed@timetracker.test`, password `Employee123!`) come with two weeks of shifts and entries, including overtime, late arrivals and missed breaks. **Today** looks like a live workplace: Nour is working, Ahmed came in 27 minutes late, Karim is on a break and Yasmin has finished. Mona (the test employee) is left untouched so you can clock her in during the demo. Today's data only appears on a work day (Sun–Thu).

## Quick start

```bash
# 1. Backend: database, seed, API
cd backend && cp .env.example .env   # fill in your Supabase values
npm install
npm run db:migrate                     # or paste supabase/migrations/*.sql into the SQL editor
npm run db:seed
npm run dev                            # http://localhost:3000

# 2. Dashboard
cd ../dashboard && cp .env.example .env && npm install && npm run dev   # http://localhost:5173

# 3. Mobile
cd ../mobile && cp .env.example .env && npm install && npx expo start
```

Then do the two one-off Supabase steps in [backend/README.md](backend/README.md#supabase-setup): enable the access-token hook and turn off email confirmation for testing.

## 🎨 Design

The visual identity is a **punch clock**: warm paper surfaces, ink for actions, and one signal orange for anything live. Every time and number is set in Geist Mono, so values line up like a time clock and don't jitter while they tick. Headings use Bricolage Grotesque, and Arabic uses IBM Plex Sans Arabic.

- **Shift ring (mobile):** one full turn of the ring is today's planned shift. Worked time fills it in orange, breaks show as amber gaps, overtime runs as a second lap in ink, lateness is a red sliver at the start, and a dot marks "now". The employee sees the whole day at a glance.
- **Day timeline:** the planned shift and the actual time sit on one hour-gridded axis.
- **Slide to clock out**, with haptics. Clocking in is one tap, while clocking out takes a deliberate gesture, so it can't happen by accident in a pocket.
- **Arabic and RTL:** the whole mobile app mirrors. Dates, durations and even API error messages are localised, and digits stay Latin.
- **Live floor (dashboard):** a Gantt chart of today, one row per employee, with the planned shift and actual bars, breaks, overtime, lateness and a moving "now" line. It updates over Supabase Realtime.
- **Keyboard-first review:** `J`/`K` move between entries, `X` selects, `A` approves, `⇧A` approves everything selected in a single request, and `C` opens a correction.
- A matching app icon, adaptive Android icons, a light/dark splash screen and a favicon.

## Architecture

```
┌──────────────┐  HTTPS + JWT   ┌──────────────────────────────────────────┐
│ Mobile (Expo)│ ─────────────▶ │ Fastify API                               │
└──────────────┘                │  http → application → domain              │
┌──────────────┐  HTTPS + JWT   │            ↑                              │
│ Dashboard    │ ─────────────▶ │      infrastructure (Postgres, Supabase)  │
│ (React/Vite) │                └───────────────┬──────────────────────────┘
└──────┬───────┘                                │ one transaction per request,
       │ Realtime (RLS-filtered)                │ role=authenticated + JWT claims
       ▼                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Supabase: Postgres (RLS + integrity triggers) · Auth · Storage · Realtime │
└─────────────────────────────────────────────────────────────────────────┘
```

### Technical decisions

1. **RLS applies to the API as well, not only to Supabase clients.** Each API request runs in one Postgres transaction as `role = authenticated` with the caller's JWT claims, the same way PostgREST does it. A bug in a handler therefore can't leak another user's rows, because the database refuses. One statement sets this up, and every query after it goes straight to pooled Postgres with no extra HTTP hop.
2. **The server owns the clock, enforced by the database.** `clock_in` and `start_at` can't be inserted by clients, since column privileges block it. `worked_minutes`, `break_minutes` and `break_compliant` are computed by a trigger. Another trigger stops a non-admin from editing history, even with direct SQL. A partial unique index makes a double clock-in impossible, including under concurrency (there's a test for it).
3. **Clean architecture.** `domain` holds pure, unit-tested rules: break policy, overtime, lateness, time-zone-aware calendar, report aggregation. `application` holds use cases that depend only on ports. `infrastructure` implements those ports. `http` validates input with Zod and presents DTOs. Swapping Postgres or Supabase only touches infrastructure.
4. **Performance.** JWTs are verified locally (JWKS cached by `jose`, so no network call per request). The clock screen gets all its data in one call (`GET /time-entries/today`). Breaks are fetched with `json_agg`, so there are no N+1 queries. Pagination fetches `limit + 1` rows instead of running `COUNT(*)`. Every filter has an index, and responses are serialised through Zod schemas that strip unknown fields. On the mobile side, only the timer re-renders every second.

## 🔒 Security

| Layer | Measure |
|---|---|
| Transport | Backend ↔ Postgres always over TLS for remote hosts (`DB_SSL`, optional `verify-full` with Supabase's CA). Release builds of the mobile app and production builds of the dashboard **refuse non-HTTPS API URLs**. HSTS and other security headers come from `@fastify/helmet`. |
| Authentication | Supabase Auth. JWTs are verified locally with algorithm allow-lists (no `none`, no algorithm swap) plus issuer, audience, `exp` and `sub` checks. Tokens live in the iOS Keychain / Android Keystore (`expo-secure-store`). The session renews silently, and the app logs out when renewal is rejected. |
| Authorisation | Role checks run at **three** layers: the route (`requireAdmin`), the use case (`assertAdmin`) and the database (RLS). The API itself runs under RLS, so it can only see what the user is allowed to see. |
| Data integrity | Clients can't write `clock_in` or `start_at` (column privileges). Metrics are computed by a trigger. A guard trigger blocks edits to history by non-admins, even with direct SQL. A unique index rules out a double clock-in. |
| Input / output | Zod on every body, query and param. Responses are serialised through Zod, so undeclared fields are stripped (nothing leaks). Every error uses one format, and stack traces are never returned. |
| Abuse | Rate limits: global plus stricter limits on login, register, refresh and forgot-password. Forgot-password never reveals whether an account exists. Uploads are capped (2 MB, images only). |
| Storage & files | Private buckets, short-lived signed URLs. CSV exports are protected against formula injection. |
| Secrets & logs | Everything comes from `.env`, and the server refuses to start if the config is invalid. Authorization headers and cookies are redacted from logs. The service-role key is only used on the server. |

**Not included on purpose — production hardening:** certificate pinning in the mobile app, which needs a native build and a key-rotation plan; a WAF or API gateway in front of the API; and audit-log retention. All of these belong at the deployment layer rather than in this challenge's code.

### Tests

```bash
cd backend
npm run test:unit                                                       # 22 unit tests
TEST_DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm test   # + 35 integration tests
```

The integration suite creates a throw-away database, applies the real migrations on top of a small Supabase stub, drives the real HTTP app and checks RLS by going around the API.

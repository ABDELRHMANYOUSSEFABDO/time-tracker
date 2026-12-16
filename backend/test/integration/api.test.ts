import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_URL, createHarness, type Harness } from './harness.js';

type User = Awaited<ReturnType<Harness['createUser']>>;

describe.skipIf(!ADMIN_URL)('API integration (real Postgres + RLS)', () => {
  let h: Harness;
  let admin: User;
  let mona: User;
  let karim: User;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.createUser('Sara Admin', 'admin');
    mona = await h.createUser('Mona Employee');
    karim = await h.createUser('Karim Employee');
  });
  afterAll(async () => h?.close());

  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, headers?: Record<string, string>, payload?: unknown) =>
    h.app.inject({ method, url, headers, payload: payload as object });

  describe('auth & error format', () => {
    it('rejects missing tokens with the standard error shape', async () => {
      const res = await call('GET', '/auth/me');
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Missing bearer token',
        code: 'MISSING_TOKEN',
      });
    });

    it('rejects forged tokens', async () => {
      const res = await call('GET', '/auth/me', { authorization: 'Bearer abc.def.ghi' });
      expect(res.statusCode).toBe(401);
      expect(res.json().code).toBe('INVALID_TOKEN');
    });

    it('rejects unsigned ("alg: none") and expired tokens', async () => {
      const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: admin.id, user_role: 'admin', aud: 'authenticated' })}.`;
      expect((await call('GET', '/auth/me', { authorization: `Bearer ${unsigned}` })).statusCode).toBe(401);

      const expired = await h.sign(admin.id, 'admin', -60);
      const res = await call('GET', '/auth/me', { authorization: `Bearer ${expired}` });
      expect(res.statusCode).toBe(401);
      expect(res.json().code).toBe('TOKEN_EXPIRED');
    });

    it('registers, logs in and returns the profile with role', async () => {
      const reg = await call('POST', '/auth/register', {}, { name: 'Nour', email: 'NOUR@example.com', password: 'secret123' });
      expect(reg.statusCode).toBe(201);
      expect(reg.json().session.user).toMatchObject({ name: 'Nour', email: 'nour@example.com', role: 'employee' });

      const bad = await call('POST', '/auth/login', {}, { email: 'nour@example.com', password: 'wrong' });
      expect(bad.statusCode).toBe(401);

      const login = await call('POST', '/auth/login', {}, { email: 'nour@example.com', password: 'secret123' });
      expect(login.statusCode).toBe(200);
      const me = await call('GET', '/auth/me', { authorization: `Bearer ${login.json().accessToken}` });
      expect(me.json()).toMatchObject({ name: 'Nour', role: 'employee', weeklyTargetHours: 40 });
    });

    it('validates input with a readable message', async () => {
      const res = await call('POST', '/auth/register', {}, { name: '', email: 'nope', password: '1' });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('Bad Request');
      expect(res.json().message).toMatch(/^Invalid body — /);
    });

    it('forgot-password never reveals whether an account exists', async () => {
      const res = await call('POST', '/auth/forgot-password', {}, { email: 'ghost@example.com' });
      expect(res.statusCode).toBe(202);
    });

    it('unknown routes use the same error format', async () => {
      const res = await call('GET', '/nope');
      expect(res.json()).toMatchObject({ statusCode: 404, error: 'Not Found' });
    });
  });

  describe('time clock flow', () => {
    let entryId: string;
    let breakId: string;

    it('clocks in with a server timestamp and links today’s shift', async () => {
      const start = new Date(Date.now() - 10 * 60_000);
      const shift = await call('POST', '/shifts', admin.auth, {
        userId: mona.id,
        plannedStart: start.toISOString(),
        plannedEnd: new Date(start.getTime() + 8 * 3_600_000).toISOString(),
        location: 'Cairo HQ',
      });
      expect(shift.statusCode).toBe(201);

      const res = await call('POST', '/time-entries/clock-in', mona.auth);
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.shiftId).toBe(shift.json().id);
      expect(Math.abs(new Date(body.clockIn).getTime() - Date.now())).toBeLessThan(5_000);
      entryId = body.id;
    });

    it('refuses a second clock-in', async () => {
      const res = await call('POST', '/time-entries/clock-in', mona.auth);
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('ALREADY_CLOCKED_IN');
    });

    it('handles concurrent clock-ins atomically (DB unique index)', async () => {
      const results = await Promise.all([1, 2, 3].map(() => call('POST', '/time-entries/clock-in', karim.auth)));
      expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
      expect(results.filter((r) => r.statusCode === 409)).toHaveLength(2);
      await call('POST', '/time-entries/clock-out', karim.auth);
    });

    it('starts one break at a time', async () => {
      const res = await call('POST', `/time-entries/${entryId}/breaks`, mona.auth);
      expect(res.statusCode).toBe(201);
      breakId = res.json().id;
      const again = await call('POST', `/time-entries/${entryId}/breaks`, mona.auth);
      expect(again.json().code).toBe('BREAK_ALREADY_RUNNING');
    });

    it('hides other people’s entries (404, not 403)', async () => {
      const res = await call('POST', `/time-entries/${entryId}/breaks`, karim.auth);
      expect(res.statusCode).toBe(404);
      const end = await call('PATCH', `/breaks/${breakId}/end`, karim.auth);
      expect(end.statusCode).toBe(404);
    });

    it('returns everything for the clock screen in one call', async () => {
      const res = await call('GET', '/time-entries/today', mona.auth);
      expect(res.statusCode).toBe(200);
      const t = res.json();
      expect(t.openEntry.id).toBe(entryId);
      expect(t.openEntry.live.onBreak).toBe(true);
      expect(t.openEntry.live.runningBreakId).toBe(breakId);
      expect(t.shifts).toHaveLength(1);
      expect(t.breakRules).toEqual([
        { minWorkMinutes: 360, requiredBreakMinutes: 30 },
        { minWorkMinutes: 540, requiredBreakMinutes: 45 },
      ]);
    });

    it('ends the break', async () => {
      const res = await call('PATCH', `/breaks/${breakId}/end`, mona.auth);
      expect(res.statusCode).toBe(200);
      expect(res.json().endAt).not.toBeNull();
      const again = await call('PATCH', `/breaks/${breakId}/end`, mona.auth);
      expect(again.json().code).toBe('BREAK_ALREADY_ENDED');
    });

    it('clocks out; the database derives the metrics', async () => {
      const res = await call('POST', '/time-entries/clock-out', mona.auth);
      expect(res.statusCode).toBe(200);
      const { entry, breakStatus } = res.json();
      expect(entry.clockOut).not.toBeNull();
      expect(entry.workedMinutes).toBe(0);
      expect(entry.breakCompliant).toBe(true);
      expect(breakStatus.state).toBe('ok');

      const again = await call('POST', '/time-entries/clock-out', mona.auth);
      expect(again.json().code).toBe('NOT_CLOCKED_IN');
    });

    it('lists my history with pagination', async () => {
      const res = await call('GET', '/time-entries/my?page=1&pageSize=1', mona.auth);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ page: 1, pageSize: 1, hasMore: false });
      expect(res.json().items[0]).toMatchObject({ id: entryId, userName: 'Mona Employee', status: 'pending' });
    });

    describe('admin review', () => {
      it('employees cannot use admin routes', async () => {
        expect((await call('GET', '/time-entries', mona.auth)).statusCode).toBe(403);
        expect((await call('PATCH', `/time-entries/${entryId}/approve`, mona.auth)).statusCode).toBe(403);
        expect((await call('GET', '/reports/overview', mona.auth)).statusCode).toBe(403);
      });

      it('a correction requires a note', async () => {
        const res = await call('PATCH', `/time-entries/${entryId}`, admin.auth, {
          clockIn: new Date(Date.now() - 9 * 3_600_000).toISOString(),
        });
        expect(res.statusCode).toBe(400);
        expect(res.json().message).toContain('note');
      });

      it('corrects times; metrics and break compliance are recomputed', async () => {
        const clockOut = new Date(Date.now() - 60_000);
        const clockIn = new Date(clockOut.getTime() - 7 * 3_600_000);
        const res = await call('PATCH', `/time-entries/${entryId}`, admin.auth, {
          clockIn: clockIn.toISOString(),
          clockOut: clockOut.toISOString(),
          note: 'Forgot to clock in at the gate',
        });
        expect(res.statusCode).toBe(200);
        const e = res.json();
        expect(e.status).toBe('corrected');
        expect(e.correctionNote).toBe('Forgot to clock in at the gate');
        expect(e.workedMinutes).toBeGreaterThanOrEqual(418);
        expect(e.breakCompliant).toBe(false); // 7 h with a ~0 min break
      });

      it('rejects corrections in the future', async () => {
        const res = await call('PATCH', `/time-entries/${entryId}`, admin.auth, {
          clockOut: new Date(Date.now() + 3_600_000).toISOString(),
          note: 'typo',
        });
        expect(res.statusCode).toBe(400);
      });

      it('approves (idempotently)', async () => {
        const res = await call('PATCH', `/time-entries/${entryId}/approve`, admin.auth);
        expect(res.json()).toMatchObject({ status: 'approved', approvedBy: admin.id });
        const again = await call('PATCH', `/time-entries/${entryId}/approve`, admin.auth);
        expect(again.statusCode).toBe(200);
      });

      it('filters entries by employee and status', async () => {
        const res = await call('GET', `/time-entries?userId=${mona.id}&status=approved`, admin.auth);
        expect(res.json().items.map((i: { id: string }) => i.id)).toEqual([entryId]);
        expect(res.json().items[0].overtimeMinutes).toBe(0);
      });
    });
  });

  describe('shifts', () => {
    const tomorrow = new Date(Date.now() + 24 * 3_600_000);
    const plus = (h: number) => new Date(tomorrow.getTime() + h * 3_600_000).toISOString();

    it('prevents overlapping shifts', async () => {
      const ok = await call('POST', '/shifts', admin.auth, { userId: karim.id, plannedStart: plus(0), plannedEnd: plus(8) });
      expect(ok.statusCode).toBe(201);
      const clash = await call('POST', '/shifts', admin.auth, { userId: karim.id, plannedStart: plus(4), plannedEnd: plus(10) });
      expect(clash.statusCode).toBe(409);
      expect(clash.json().code).toBe('SHIFT_OVERLAP');
    });

    it('cancels and lists shifts', async () => {
      const list = await call('GET', `/shifts?userId=${karim.id}&from=${plus(-1)}&to=${plus(24)}`, admin.auth);
      const id = list.json()[0].id;
      const cancel = await call('PATCH', `/shifts/${id}`, admin.auth, { status: 'cancelled' });
      expect(cancel.json().status).toBe('cancelled');
      const mine = await call('GET', `/shifts/my?from=${plus(-1)}&to=${plus(24)}`, karim.auth);
      expect(mine.json()).toEqual([]);
    });

    it('rejects invalid windows and non-admins', async () => {
      const bad = await call('POST', '/shifts', admin.auth, { userId: karim.id, plannedStart: plus(5), plannedEnd: plus(1) });
      expect(bad.statusCode).toBe(400);
      const forbidden = await call('POST', '/shifts', mona.auth, { userId: mona.id, plannedStart: plus(30), plannedEnd: plus(31) });
      expect(forbidden.statusCode).toBe(403);
    });
  });

  describe('reports', () => {
    const from = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const to = new Date(Date.now() + 86_400_000).toISOString();

    it('summarises hours, overtime and late arrivals', async () => {
      const res = await call('GET', `/reports/summary?from=${from}&to=${to}&granularity=week`, admin.auth);
      expect(res.statusCode).toBe(200);
      expect(res.json().totals.entries).toBeGreaterThanOrEqual(2);
      expect(res.json().employees.map((e: { userName: string }) => e.userName)).toContain('Mona Employee');
    });

    it('exports CSV and archives it in storage', async () => {
      const res = await call('GET', `/reports/export?from=${from}&to=${to}&granularity=day`, admin.auth);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toMatch(/attachment; filename="time-report_day_/);
      expect(res.headers['x-export-url']).toMatch(/^https:\/\/storage\.test\/exports\//);
      expect(res.body).toContain('Period,Employee');
      expect([...h.uploads.keys()].some((k) => k.startsWith('exports/'))).toBe(true);
    });

    it('serves the live floor: shifts, entries and status per employee in one call', async () => {
      await call('POST', '/time-entries/clock-in', karim.auth);
      const res = await call('GET', '/reports/floor', admin.auth);
      expect(res.statusCode).toBe(200);
      const rows = res.json().rows as { user: { name: string }; status: string; shifts: unknown[]; entries: unknown[] }[];
      const karimRow = rows.find((r) => r.user.name === 'Karim Employee');
      expect(karimRow?.status).toBe('working');
      expect(rows.find((r) => r.user.name === 'Mona Employee')?.status).toBe('done');
      expect(rows.some((r) => r.user.name === 'Sara Admin')).toBe(false);
      expect((await call('GET', '/reports/floor?date=2026-13-45', admin.auth)).statusCode).toBe(400);
      expect((await call('GET', '/reports/floor', mona.auth)).statusCode).toBe(403);
    });

    it('serves dashboard KPIs', async () => {
      const res = await call('GET', '/reports/overview', admin.auth);
      expect(res.statusCode).toBe(200);
      expect(res.json().clockedIn.map((c: { userName: string }) => c.userName)).toEqual(['Karim Employee']);
      expect(res.json().pendingApprovals).toBeGreaterThanOrEqual(1);
    });

    it('bulk-approves only closed, unapproved entries', async () => {
      const list = await call('GET', `/time-entries?userId=${karim.id}`, admin.auth);
      const ids = (list.json().items as { id: string; clockOut: string | null }[]).map((i) => i.id);
      const res = await call('PATCH', '/time-entries/approve', admin.auth, { ids });
      expect(res.statusCode).toBe(200);
      const { approved, skipped } = res.json();
      expect(approved.length + skipped.length).toBe(ids.length);
      expect(skipped.length).toBeGreaterThanOrEqual(1); // the running entry
      expect((await call('PATCH', '/time-entries/approve', mona.auth, { ids })).statusCode).toBe(403);
      expect((await call('PATCH', '/time-entries/approve', admin.auth, { ids: [] })).statusCode).toBe(400);
    });
  });

  describe('database-level security (bypassing the API)', () => {
    const asUser = <T>(userId: string, role: string, fn: (tx: Harness['owner']) => Promise<T>) =>
      h.owner.begin(async (tx) => {
        await tx`select set_config('role','authenticated',true),
                        set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, user_role: role })}, true)`;
        return fn(tx as unknown as Harness['owner']);
      });

    it('RLS hides other users’ rows', async () => {
      const all = await h.owner`select distinct user_id from public.time_entries`;
      expect(all.length).toBeGreaterThan(1);
      const rows = await asUser(mona.id, 'employee', (tx) => tx`select user_id from public.time_entries`);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.user_id === mona.id)).toBe(true);
    });

    it('an employee cannot rewrite their clock-in, even directly in SQL', async () => {
      await expect(
        asUser(karim.id, 'employee', (tx) =>
          tx`update public.time_entries set clock_in = clock_in - interval '2 hours' where user_id = ${karim.id}`,
        ),
      ).rejects.toThrow(/Only an admin/);
    });

    it('an employee cannot insert a back-dated clock-in (column not granted)', async () => {
      await expect(
        asUser(mona.id, 'employee', (tx) =>
          tx`insert into public.time_entries (user_id, clock_in) values (${mona.id}, now() - interval '3 hours')`,
        ),
      ).rejects.toThrow(/permission denied/);
    });

    it('the access-token hook (run by Supabase Auth as supabase_auth_admin) sees the real role', async () => {
      const claimsFor = async (userId: string) => {
        const [row] = await h.owner.begin(async (tx) => {
          await tx`set local role supabase_auth_admin`;
          return tx`select public.custom_access_token_hook(${tx.json({ user_id: userId, claims: { sub: userId } })}) as event`;
        });
        return (row!.event as { claims: { user_role: string } }).claims.user_role;
      };
      expect(await claimsFor(admin.id)).toBe('admin');
      expect(await claimsFor(mona.id)).toBe('employee');
    });

    it('an employee cannot promote themselves', async () => {
      await expect(
        asUser(mona.id, 'employee', (tx) => tx`update public.profiles set role = 'admin' where id = ${mona.id}`),
      ).rejects.toThrow(/permission denied/);
    });
  });
});

/**
 * Seed data: 1 admin, 1 manager, 5 employees, 2 weeks of shifts & time
 * entries (incl. overtime, late arrivals, a missed break, corrections),
 * upcoming shifts, and one employee currently clocked in.
 *
 * Idempotent: re-running resets the seed users' shifts and entries.
 * Users are created through the Supabase Auth admin API
 * (SUPABASE_SERVICE_ROLE_KEY), or directly in auth.users with
 * SEED_LOCAL_AUTH=true (plain Postgres for local tests only).
 */
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { resolveSsl, type DbSslMode } from '../src/infrastructure/db/client.js';
import { addDays, dayKey, startOfDay } from '../src/domain/time/calendar.js';

const env = process.env;
const TZ = env.APP_TIMEZONE ?? 'Africa/Cairo';
const DB_URL = env.DATABASE_URL;
if (!DB_URL) throw new Error('DATABASE_URL is not set');

const sql = postgres(DB_URL, { max: 1, prepare: false,
  ssl: resolveSsl(DB_URL, (env.DB_SSL as DbSslMode | undefined) ?? 'auto', env.DB_SSL_CA_PATH), onnotice: () => undefined });

interface SeedUser {
  email: string;
  name: string;
  password: string;
  role: 'employee' | 'manager' | 'admin';
  weeklyTargetHours: number;
}

export const SEED_USERS: SeedUser[] = [
  { email: 'admin@timetracker.test', name: 'Sara Hassan', password: 'Admin123!', role: 'admin', weeklyTargetHours: 40 },
  { email: 'manager@timetracker.test', name: 'Omar Farouk', password: 'Manager123!', role: 'manager', weeklyTargetHours: 40 },
  { email: 'employee@timetracker.test', name: 'Mona Adel', password: 'Employee123!', role: 'employee', weeklyTargetHours: 40 },
  { email: 'karim@timetracker.test', name: 'Karim Mostafa', password: 'Employee123!', role: 'employee', weeklyTargetHours: 40 },
  { email: 'nour@timetracker.test', name: 'Nour El-Din Samir', password: 'Employee123!', role: 'employee', weeklyTargetHours: 40 },
  { email: 'yasmin@timetracker.test', name: 'Yasmin Khaled', password: 'Employee123!', role: 'employee', weeklyTargetHours: 30 },
  { email: 'ahmed@timetracker.test', name: 'Ahmed Tarek', password: 'Employee123!', role: 'employee', weeklyTargetHours: 40 },
];

const LOCATIONS = ['Cairo HQ · Floor 3', 'Smart Village · B12', 'New Cairo Branch', 'Warehouse · 6th of October'];

/** Deterministic PRNG so every run produces the same story. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261216);
const between = (min: number, max: number) => Math.round(min + rand() * (max - min));
const chance = (p: number) => rand() < p;

const at = (key: string, minutesFromMidnight: number) =>
  new Date(startOfDay(key, TZ).getTime() + minutesFromMidnight * 60_000);
const MIN = 60_000;

async function ensureUser(u: SeedUser): Promise<string> {
  const [existing] = await sql<{ id: string }[]>`select id from auth.users where email = ${u.email}`;
  if (existing) return existing.id;

  if (env.SEED_LOCAL_AUTH === 'true') {
    const [row] = await sql<{ id: string }[]>`
      insert into auth.users (email, raw_user_meta_data) values (${u.email}, ${sql.json({ name: u.name })}) returning id`;
    return row!.id;
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to create auth users');
  }
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.createUser({
    email: u.email,
    password: u.password,
    email_confirm: true,
    user_metadata: { name: u.name },
  });
  if (error || !data.user) throw new Error(`Could not create ${u.email}: ${error?.message}`);
  return data.user.id;
}

/** Sun–Thu is the Egyptian work week. */
const isWorkDay = (key: string) => {
  const dow = new Date(`${key}T12:00:00Z`).getUTCDay();
  return dow !== 5 && dow !== 6;
};

async function main() {
  const ids = new Map<string, string>();
  for (const u of SEED_USERS) {
    const id = await ensureUser(u);
    ids.set(u.email, id);
    await sql`
      update public.profiles set name = ${u.name}, role = ${u.role}, weekly_target_hours = ${u.weeklyTargetHours}
       where id = ${id}`;
  }
  const adminId = ids.get('admin@timetracker.test')!;
  const employees = SEED_USERS.filter((u) => u.role === 'employee');
  const employeeIds = employees.map((e) => ids.get(e.email)!);

  const now = new Date();
  const today = dayKey(now, TZ);

  let shifts = 0;
  let entries = 0;

  await sql.begin(async (tx) => {
    await tx`delete from public.time_entries where user_id in ${tx(employeeIds)}`;
    await tx`delete from public.shifts where user_id in ${tx(employeeIds)}`;

    for (const [index, emp] of employees.entries()) {
      const userId = ids.get(emp.email)!;
      const startMinute = index % 2 === 0 ? 9 * 60 : 8 * 60; // 09:00 or 08:00
      const shiftLength = emp.weeklyTargetHours === 30 ? 6 * 60 : 8 * 60;
      const location = LOCATIONS[index % LOCATIONS.length]!;

      // 14 days back → 7 days ahead
      for (let offset = -14; offset <= 7; offset++) {
        const key = addDays(today, offset);
        if (!isWorkDay(key)) continue;

        let plannedStart = at(key, startMinute);
        let plannedEnd = new Date(plannedStart.getTime() + shiftLength * MIN);

        // Demo account: make sure today's shift is still open whenever the seed runs.
        const isDemoToday = offset === 0 && emp.email === 'employee@timetracker.test';
        if (isDemoToday && plannedEnd.getTime() - now.getTime() < 2 * 60 * MIN) {
          plannedStart = new Date(Math.floor(now.getTime() / (30 * MIN)) * 30 * MIN);
          plannedEnd = new Date(plannedStart.getTime() + shiftLength * MIN);
        }

        const [shift] = await tx<{ id: string }[]>`
          insert into public.shifts (user_id, planned_start, planned_end, location, created_by)
          values (${userId}, ${plannedStart}, ${plannedEnd}, ${location}, ${adminId}) returning id`;
        shifts++;

        if (offset > 0) continue; // future shifts have no entries
        // Today: Mona (demo account) is left untouched so you can clock in live.
        if (offset === 0 && emp.email === 'employee@timetracker.test') continue;
        if (offset < 0 && chance(0.06)) continue; // occasional absence

        if (offset === 0) {
          const minutesAgo = (m: number) => new Date(now.getTime() - m * MIN);
          const startedAt = (lateBy: number) => {
            const planned = plannedStart.getTime() + lateBy * MIN;
            // If the shift hasn't started yet (early-morning seed), pretend they came in a while ago.
            return planned < now.getTime() - 20 * MIN ? new Date(planned) : minutesAgo(150 + lateBy);
          };
          const open = async (at: Date) => {
            const [e] = await tx<{ id: string }[]>`
              insert into public.time_entries (user_id, shift_id, clock_in) values (${userId}, ${shift!.id}, ${at}) returning id`;
            entries++;
            return e!.id;
          };
          if (emp.email === 'karim@timetracker.test') {
            // Working, currently on a break.
            const id = await open(startedAt(-4));
            await tx`insert into public.breaks (time_entry_id, start_at) values (${id}, ${minutesAgo(12)})`;
          } else if (emp.email === 'nour@timetracker.test') {
            // On time, working, already had a short coffee break.
            const ci = startedAt(-2);
            const id = await open(ci);
            const bs = new Date(Math.min(ci.getTime() + 90 * MIN, now.getTime() - 40 * MIN));
            if (bs > ci) await tx`insert into public.breaks (time_entry_id, start_at, end_at) values (${id}, ${bs}, ${new Date(bs.getTime() + 15 * MIN)})`;
          } else if (emp.email === 'ahmed@timetracker.test') {
            // Came in 27 minutes late, working.
            await open(startedAt(27));
          } else if (emp.email === 'yasmin@timetracker.test') {
            // Short shift: in on time, took lunch, already clocked out (or still working if it's early).
            const ci = startedAt(1);
            const id = await open(ci);
            const co = new Date(Math.min(plannedEnd.getTime(), now.getTime() - 10 * MIN));
            const bs = new Date(ci.getTime() + (co.getTime() - ci.getTime()) / 2);
            if (co.getTime() - ci.getTime() > 90 * MIN) {
              await tx`insert into public.breaks (time_entry_id, start_at, end_at) values (${id}, ${bs}, ${new Date(bs.getTime() + 30 * MIN)})`;
              await tx`update public.time_entries set clock_out = ${co} where id = ${id}`;
            }
          }
          continue;
        }

        // ---- actual times
        const late = chance(0.18) ? between(10, 45) : between(-10, 3);
        const overtime = chance(0.25) ? between(45, 150) : between(-5, 12);
        const clockIn = new Date(plannedStart.getTime() + late * MIN);
        const clockOut = new Date(plannedEnd.getTime() + overtime * MIN);

        const [entry] = await tx<{ id: string }[]>`
          insert into public.time_entries (user_id, shift_id, clock_in) values (${userId}, ${shift!.id}, ${clockIn}) returning id`;

        // Lunch break around the middle of the shift; ~10 % too short (break rule violation).
        const breakLen = chance(0.1) ? between(10, 20) : between(30, 45);
        const breakStart = new Date(clockIn.getTime() + Math.floor(shiftLength / 2) * MIN + between(-20, 20) * MIN);
        await tx`
          insert into public.breaks (time_entry_id, start_at, end_at)
          values (${entry!.id}, ${breakStart}, ${new Date(breakStart.getTime() + breakLen * MIN)})`;

        // Status: older entries are reviewed, recent ones pending.
        const status = offset <= -4 ? (chance(0.12) ? 'corrected' : 'approved') : 'pending';
        const note = status === 'corrected' ? 'Forgot to clock out — corrected from gate log' : null;
        await tx`
          update public.time_entries
             set clock_out = ${clockOut},
                 status = ${status},
                 correction_note = ${note},
                 corrected_by = ${status === 'corrected' ? adminId : null},
                 approved_by = ${status === 'approved' ? adminId : null},
                 approved_at = ${status === 'approved' ? new Date(clockOut.getTime() + 18 * 60 * MIN) : null}
           where id = ${entry!.id}`;
        entries++;
      }
    }
  });

  const [stats] = await sql<{ late: number; overtime: number; violations: number }[]>`
    select count(*) filter (where te.clock_in > s.planned_start + interval '5 minutes')::int as late,
           count(*) filter (where te.worked_minutes > extract(epoch from (s.planned_end - s.planned_start)) / 60)::int as overtime,
           count(*) filter (where te.break_compliant = false)::int as violations
      from public.time_entries te join public.shifts s on s.id = te.shift_id
     where te.user_id in ${sql(employeeIds)}`;

  console.log(`Seeded ${SEED_USERS.length} users, ${shifts} shifts, ${entries} time entries`);
  console.log(`  late arrivals: ${stats?.late}, overtime entries: ${stats?.overtime}, break violations: ${stats?.violations}`);
  console.log('\nTest credentials:');
  for (const u of SEED_USERS.slice(0, 3)) console.log(`  ${u.role.padEnd(9)} ${u.email} / ${u.password}`);
}

try {
  await main();
} finally {
  await sql.end();
}

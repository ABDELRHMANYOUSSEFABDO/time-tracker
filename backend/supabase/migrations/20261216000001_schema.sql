-- =============================================================================
-- Time Tracker — core schema
-- Every timestamp is timestamptz (UTC on disk). Business-day boundaries are
-- resolved in the API using APP_TIMEZONE.
-- =============================================================================

create extension if not exists pgcrypto;

create type public.app_role     as enum ('employee', 'manager', 'admin');
create type public.entry_status as enum ('pending', 'approved', 'corrected');
create type public.shift_status as enum ('scheduled', 'cancelled');

-- -----------------------------------------------------------------------------
-- profiles — 1:1 extension of auth.users
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  name                text not null check (char_length(name) between 1 and 120),
  email               text not null,
  role                public.app_role not null default 'employee',
  weekly_target_hours numeric(5, 2) not null default 40 check (weekly_target_hours between 0 and 168),
  avatar_path         text,
  created_at          timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);

-- -----------------------------------------------------------------------------
-- shifts — planned work
-- -----------------------------------------------------------------------------
create table public.shifts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  planned_start timestamptz not null,
  planned_end   timestamptz not null,
  location      text not null default '' check (char_length(location) <= 120),
  status        public.shift_status not null default 'scheduled',
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint shifts_time_order check (planned_end > planned_start),
  constraint shifts_max_length check (planned_end - planned_start <= interval '24 hours')
);
create index shifts_user_start_idx on public.shifts (user_id, planned_start);
create index shifts_start_idx      on public.shifts (planned_start);

-- -----------------------------------------------------------------------------
-- time_entries — actual work (clock in / out)
-- worked_minutes, break_minutes and break_compliant are derived by a trigger
-- and can never be written by a client.
-- -----------------------------------------------------------------------------
create table public.time_entries (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  shift_id        uuid references public.shifts (id) on delete set null,
  clock_in        timestamptz not null default now(),
  clock_out       timestamptz,
  status          public.entry_status not null default 'pending',
  worked_minutes  integer,
  break_minutes   integer,
  break_compliant boolean,
  corrected_by    uuid references public.profiles (id) on delete set null,
  correction_note text check (correction_note is null or char_length(correction_note) between 3 and 500),
  approved_by     uuid references public.profiles (id) on delete set null,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint time_entries_time_order check (clock_out is null or clock_out > clock_in),
  constraint time_entries_correction_has_note check (status <> 'corrected' or correction_note is not null)
);
-- A user can only ever have one open entry — enforced by the database, not by app code.
create unique index time_entries_one_open_per_user on public.time_entries (user_id) where clock_out is null;
create index time_entries_user_clock_in_idx on public.time_entries (user_id, clock_in desc);
create index time_entries_clock_in_idx      on public.time_entries (clock_in desc);
create index time_entries_status_idx        on public.time_entries (status) where status = 'pending';
create index time_entries_shift_idx         on public.time_entries (shift_id);

-- -----------------------------------------------------------------------------
-- breaks
-- -----------------------------------------------------------------------------
create table public.breaks (
  id            uuid primary key default gen_random_uuid(),
  time_entry_id uuid not null references public.time_entries (id) on delete cascade,
  start_at      timestamptz not null default now(),
  end_at        timestamptz,
  constraint breaks_time_order check (end_at is null or end_at > start_at)
);
create unique index breaks_one_running_per_entry on public.breaks (time_entry_id) where end_at is null;
create index breaks_entry_idx on public.breaks (time_entry_id, start_at);

-- -----------------------------------------------------------------------------
-- break_rules — e.g. 360 worked minutes require a 30 minute break
-- -----------------------------------------------------------------------------
create table public.break_rules (
  id                     uuid primary key default gen_random_uuid(),
  min_work_minutes       integer not null unique check (min_work_minutes > 0),
  required_break_minutes integer not null check (required_break_minutes > 0)
);

insert into public.break_rules (min_work_minutes, required_break_minutes) values
  (360, 30),  -- more than 6 h  → 30 min
  (540, 45);  -- more than 9 h  → 45 min

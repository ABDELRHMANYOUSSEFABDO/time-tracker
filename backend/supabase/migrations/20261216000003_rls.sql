-- =============================================================================
-- Row Level Security + column privileges.
-- The API connects to Postgres as role `authenticated` with the caller's JWT
-- claims, so these policies apply to every API request as well.
-- =============================================================================

alter table public.profiles     enable row level security;
alter table public.shifts       enable row level security;
alter table public.time_entries enable row level security;
alter table public.breaks       enable row level security;
alter table public.break_rules  enable row level security;

-- Start from zero, then grant the minimum.
revoke all on public.profiles, public.shifts, public.time_entries, public.breaks, public.break_rules from anon, authenticated;

grant select on public.profiles, public.shifts, public.time_entries, public.breaks, public.break_rules to authenticated;

-- profiles: users can change their name/avatar; role & targets are admin-managed via service role.
grant update (name, avatar_path) on public.profiles to authenticated;

-- shifts: admins plan shifts.
grant insert (user_id, planned_start, planned_end, location, created_by) on public.shifts to authenticated;
grant update (planned_start, planned_end, location, status) on public.shifts to authenticated;

-- time_entries: clock_in is NOT insertable → always the server default now().
grant insert (user_id, shift_id) on public.time_entries to authenticated;
grant update (clock_in, clock_out, status, corrected_by, correction_note, approved_by, approved_at)
  on public.time_entries to authenticated;

-- breaks: start_at is NOT insertable → always now().
grant insert (time_entry_id) on public.breaks to authenticated;
grant update (end_at) on public.breaks to authenticated;

-- break_rules: admin-managed.
grant insert, update, delete on public.break_rules to authenticated;

-- ---------------------------------------------------------------- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- Supabase Auth runs the access-token hook as supabase_auth_admin; without this
-- policy RLS would hide the role and every admin would get "employee" in the JWT.
create policy profiles_auth_admin_read on public.profiles for select to supabase_auth_admin
  using (true);

create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()))
  with check (id = (select auth.uid()) or (select public.is_admin()));

-- ---------------------------------------------------------------- shifts
create policy shifts_select on public.shifts for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy shifts_admin_insert on public.shifts for insert to authenticated
  with check ((select public.is_admin()));

create policy shifts_admin_update on public.shifts for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------- time_entries
create policy time_entries_select on public.time_entries for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy time_entries_insert_own on public.time_entries for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Employees: only their own *open* entry (the guard trigger limits which columns/values).
create policy time_entries_update_own on public.time_entries for update to authenticated
  using (user_id = (select auth.uid()) and clock_out is null)
  with check (user_id = (select auth.uid()));

create policy time_entries_update_admin on public.time_entries for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------- breaks
create policy breaks_select on public.breaks for select to authenticated
  using (exists (
    select 1 from public.time_entries te
     where te.id = time_entry_id
       and (te.user_id = (select auth.uid()) or (select public.is_admin()))
  ));

create policy breaks_insert_own on public.breaks for insert to authenticated
  with check (exists (
    select 1 from public.time_entries te
     where te.id = time_entry_id and te.user_id = (select auth.uid()) and te.clock_out is null
  ));

create policy breaks_update_own on public.breaks for update to authenticated
  using (exists (
    select 1 from public.time_entries te
     where te.id = time_entry_id
       and (te.user_id = (select auth.uid()) or (select public.is_admin()))
  ));

-- ---------------------------------------------------------------- break_rules
create policy break_rules_select on public.break_rules for select to authenticated using (true);
create policy break_rules_admin_write on public.break_rules for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------- realtime
-- Dashboard "who is clocked in" board listens to time_entries changes.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.time_entries;
  end if;
end $$;

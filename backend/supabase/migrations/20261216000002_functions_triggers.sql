-- =============================================================================
-- Functions & triggers — integrity rules that hold even if a client talks to
-- PostgREST directly with a stolen anon key.
-- =============================================================================

-- Role of the current request. Prefers the `user_role` JWT claim (set by the
-- access-token hook below) and falls back to the profile row.
create or replace function public.current_role_name()
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select coalesce(
    nullif(auth.jwt() ->> 'user_role', '')::public.app_role,
    (select role from public.profiles where id = auth.uid())
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.current_role_name() in ('admin', 'manager'), false);
$$;

-- -----------------------------------------------------------------------------
-- New auth user → profile row
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    new.email
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Custom access token hook: adds `user_role` to every JWT.
-- Enable in Supabase Dashboard → Authentication → Hooks → Customize Access Token.
-- -----------------------------------------------------------------------------
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql stable
as $$
declare
  claims jsonb := event -> 'claims';
  user_role public.app_role;
begin
  select role into user_role from public.profiles where id = (event ->> 'user_id')::uuid;
  claims := jsonb_set(claims, '{user_role}', to_jsonb(coalesce(user_role, 'employee')::text));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant select on table public.profiles to supabase_auth_admin;

-- -----------------------------------------------------------------------------
-- updated_at
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger shifts_touch       before update on public.shifts       for each row execute function public.touch_updated_at();
create trigger time_entries_touch before update on public.time_entries for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Guards: employees may only clock out / end breaks *now*, never edit history.
-- Applies only to API traffic (role `authenticated`); migrations and seeds run
-- as the owner and are not affected.
-- -----------------------------------------------------------------------------
create or replace function public.guard_time_entry_update()
returns trigger language plpgsql as $$
begin
  if current_user = 'authenticated' and not public.is_admin() then
    if new.user_id         is distinct from old.user_id
    or new.clock_in        is distinct from old.clock_in
    or new.shift_id        is distinct from old.shift_id
    or new.status          is distinct from old.status
    or new.corrected_by    is distinct from old.corrected_by
    or new.correction_note is distinct from old.correction_note
    or new.approved_by     is distinct from old.approved_by
    or new.approved_at     is distinct from old.approved_at then
      raise exception 'Only an admin can modify this time entry' using errcode = '42501';
    end if;
    if old.clock_out is not null then
      raise exception 'This time entry is already closed' using errcode = '42501';
    end if;
    if new.clock_out is not null and abs(extract(epoch from (new.clock_out - now()))) > 60 then
      raise exception 'Clock-out time must be the current server time' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger time_entries_guard
  before update on public.time_entries
  for each row execute function public.guard_time_entry_update();

create or replace function public.guard_break_update()
returns trigger language plpgsql as $$
begin
  if current_user = 'authenticated' and not public.is_admin() then
    if new.start_at is distinct from old.start_at
    or new.time_entry_id is distinct from old.time_entry_id
    or old.end_at is not null then
      raise exception 'Breaks cannot be edited' using errcode = '42501';
    end if;
    if new.end_at is not null and abs(extract(epoch from (new.end_at - now()))) > 60 then
      raise exception 'Break end time must be the current server time' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger breaks_guard
  before update on public.breaks
  for each row execute function public.guard_break_update();

-- A break can only be started on an open entry.
create or replace function public.guard_break_insert()
returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.time_entries where id = new.time_entry_id and clock_out is null) then
    raise exception 'Breaks can only be started while clocked in' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger breaks_guard_insert
  before insert on public.breaks
  for each row execute function public.guard_break_insert();

-- -----------------------------------------------------------------------------
-- Derived metrics: computed by the database, so they can never be forged.
-- Breaks are clamped to the entry window (relevant after admin corrections).
-- -----------------------------------------------------------------------------
create or replace function public.compute_time_entry_metrics()
returns trigger language plpgsql as $$
declare
  v_break_minutes  integer;
  v_gross_minutes  integer;
  v_required_break integer;
begin
  if new.clock_out is null then
    new.worked_minutes  := null;
    new.break_minutes   := null;
    new.break_compliant := null;
    return new;
  end if;

  select coalesce(sum(
           greatest(0, extract(epoch from (least(coalesce(b.end_at, new.clock_out), new.clock_out)
                                         - greatest(b.start_at, new.clock_in))))
         ), 0)::integer / 60
    into v_break_minutes
    from public.breaks b
   where b.time_entry_id = new.id;

  v_gross_minutes      := (extract(epoch from (new.clock_out - new.clock_in)) / 60)::integer;
  new.break_minutes    := v_break_minutes;
  new.worked_minutes   := greatest(0, v_gross_minutes - v_break_minutes);

  select required_break_minutes into v_required_break
    from public.break_rules
   where min_work_minutes < new.worked_minutes
   order by min_work_minutes desc
   limit 1;

  new.break_compliant := coalesce(v_break_minutes >= v_required_break, true);
  return new;
end;
$$;

create trigger time_entries_metrics
  before insert or update of clock_in, clock_out on public.time_entries
  for each row execute function public.compute_time_entry_metrics();

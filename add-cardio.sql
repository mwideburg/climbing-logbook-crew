-- Adds cardio (hikes, runs and rides from Apple Health) to a logbook made with setup.sql.
-- Run in Supabase's SQL Editor. Safe to run more than once. CARDIO.md explains it.
-- It only adds: no existing session, climb or set is changed or deleted.

begin;

do $$
declare
  users int;
begin
  select count(*) into users from auth.users;
  if users <> 1 then
    raise exception 'Expected exactly 1 login, found %. Nothing was changed.', users;
  end if;
end $$;

create table if not exists public.cardio_workouts (
  workout_id      text primary key check (length(workout_id) between 1 and 100),   -- Apple Health's ID
  activity        text not null check (activity in ('hike', 'run', 'mtb', 'ride', 'walk', 'other')),
  activity_fixed  boolean not null default false,   -- changed in the app, so sending it again keeps it
  counted         boolean not null default true,    -- false leaves it out of the totals
  date            date not null,                    -- the day it started, where it was recorded
  started_at      timestamptz not null,
  ended_at        timestamptz not null,
  seconds         int not null check (seconds between 1 and 172800),
  meters          double precision check (meters between 0 and 1000000),
  climb_meters    double precision check (climb_meters between 0 and 20000),
  avg_hr          smallint check (avg_hr between 25 and 250),
  max_hr          smallint check (max_hr between 25 and 250),
  indoor          boolean not null default false,
  source          text check (length(source) <= 200),
  heart           jsonb check (jsonb_typeof(heart) = 'array'),   -- [[seconds from the start, beats per minute], ...]
  route           jsonb check (jsonb_typeof(route) = 'array'),   -- [[latitude, longitude, altitude in meters, seconds from the start], ...]
  created_at      timestamptz not null default now(),
  updated_at      timestamptz,
  check (ended_at > started_at)
);
-- For a logbook that ran this script before walks and Other were kept.
alter table public.cardio_workouts drop constraint if exists cardio_workouts_activity_check;
alter table public.cardio_workouts add constraint cardio_workouts_activity_check
  check (activity in ('hike', 'run', 'mtb', 'ride', 'walk', 'other'));

create index if not exists cardio_workouts_date on public.cardio_workouts (date);

-- One row. The phone's key itself is never stored, only a fingerprint (SHA-256) of it.
create table if not exists public.cardio_settings (
  id           smallint primary key default 1 check (id = 1),
  weekly_days  smallint not null default 2 check (weekly_days between 1 and 7),
  birth_year   smallint check (birth_year between 1900 and 2100),
  max_hr       smallint check (max_hr between 100 and 250),   -- null = estimated from the birth year
  key_hash     text check (key_hash ~ '^[0-9a-f]{64}$'),
  key_made_at  timestamptz
);
insert into public.cardio_settings (id) values (1) on conflict do nothing;

drop trigger if exists set_updated_at on public.cardio_workouts;
create trigger set_updated_at before update on public.cardio_workouts
  for each row execute function extensions.moddatetime('updated_at');


-- ---- Security: the same as the other tables. Only your login, and connectors can only read. ----

do $$
declare
  owner_id uuid;
  t text;
begin
  select id into owner_id from auth.users;
  foreach t in array array['cardio_workouts', 'cardio_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner only" on public.%I', t);
    execute format('create policy "owner only" on public.%I for all to authenticated using (auth.uid() = %L::uuid) with check (auth.uid() = %L::uuid)', t, owner_id, owner_id);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "connectors can''t insert" on public.%I', t);
    execute format('drop policy if exists "connectors can''t update" on public.%I', t);
    execute format('drop policy if exists "connectors can''t delete" on public.%I', t);
    execute format('create policy "connectors can''t insert" on public.%I as restrictive for insert to authenticated with check ((select auth.jwt() ->> ''client_id'') is null)', t);
    execute format('create policy "connectors can''t update" on public.%I as restrictive for update to authenticated using ((select auth.jwt() ->> ''client_id'') is null)', t);
    execute format('create policy "connectors can''t delete" on public.%I as restrictive for delete to authenticated using ((select auth.jwt() ->> ''client_id'') is null)', t);
  end loop;
end $$;


-- ---- Saving what the phone sends ----
-- Called only by the cardio function, with the key the phone sent. It can add workouts and refresh
-- ones sent before. It can't delete, and it never touches climbing or training.

create or replace function public.cardio_save(p_key text, p_workouts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n_before int;
  n_after int;
  n_sent int := jsonb_array_length(p_workouts);
begin
  if not exists (select 1 from public.cardio_settings
                 where id = 1 and key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')) then
    raise exception 'Wrong key' using errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtext('cardio_save'));
  select count(*) into n_before from public.cardio_workouts;

  insert into public.cardio_workouts as old
    (workout_id, activity, date, started_at, ended_at, seconds, meters, climb_meters, avg_hr, max_hr, indoor, source, heart, route)
  select distinct on (w.workout_id)
    w.workout_id, w.activity, w.date, w.started_at, w.ended_at, w.seconds, w.meters, w.climb_meters, w.avg_hr, w.max_hr,
    coalesce(w.indoor, false), w.source, w.heart, w.route
  from jsonb_to_recordset(p_workouts) as w(workout_id text, activity text, date date, started_at timestamptz, ended_at timestamptz,
    seconds int, meters double precision, climb_meters double precision, avg_hr smallint, max_hr smallint, indoor boolean,
    source text, heart jsonb, route jsonb)
  order by w.workout_id, jsonb_array_length(coalesce(w.heart, '[]')) desc
  on conflict (workout_id) do update set
    activity = case when old.activity_fixed then old.activity else excluded.activity end,
    date = excluded.date, started_at = excluded.started_at, ended_at = excluded.ended_at, seconds = excluded.seconds,
    -- Something missing this time doesn't erase what came before.
    meters = coalesce(excluded.meters, old.meters), climb_meters = coalesce(excluded.climb_meters, old.climb_meters),
    avg_hr = coalesce(excluded.avg_hr, old.avg_hr), max_hr = coalesce(excluded.max_hr, old.max_hr),
    indoor = excluded.indoor, source = coalesce(excluded.source, old.source),
    heart = coalesce(excluded.heart, old.heart), route = coalesce(excluded.route, old.route);

  select count(*) into n_after from public.cardio_workouts;
  return jsonb_build_object('added', n_after - n_before, 'already_here', n_sent - (n_after - n_before));
end $$;

revoke all on function public.cardio_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.cardio_save(text, jsonb) to service_role;

commit;

select 'Cardio is ready' as result;

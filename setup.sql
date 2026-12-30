-- Sets up the database for My Logbook. Run it once, in Supabase's SQL Editor,
-- AFTER creating your one login (SETUP.md, steps 3 and 4).
--
-- It never deletes anything. If something is wrong it stops with a message and
-- changes nothing, so it's safe to fix the problem and run it again.

begin;

do $$
declare
  users int;
begin
  if to_regclass('public.sessions') is not null
     or to_regclass('public.climbs') is not null
     or to_regclass('public.training') is not null
     or to_regclass('public.locations') is not null
     or to_regclass('public.exercises') is not null then
    raise exception 'Already set up: the logbook''s tables exist. Nothing was changed.';
  end if;

  select count(*) into users from auth.users;
  if users <> 1 then
    raise exception 'Expected exactly 1 login, found %. Go to Authentication > Users, make sure there is exactly one user (yours), then run this again.', users;
  end if;
end $$;

-- Keeps updated_at current.
create extension if not exists moddatetime with schema extensions;


-- ---- Tables ----

create table public.locations (
  id      serial primary key,
  name    text not null unique,
  active  boolean not null default true        -- false hides it from the app
);

create table public.exercises (
  id      serial primary key,
  name    text not null unique,
  active  boolean not null default true        -- false hides it from the app
);

create table public.sessions (
  session_id    text primary key,
  session_type  text not null default 'climbing'
                check (session_type in ('climbing', 'training')),
  date          date not null,
  location      text references public.locations(name) on update cascade,
  rating        smallint check (rating between 1 and 10),
  notes         text,
  hangboard_started_at  timestamptz,           -- the first Start Hang; training only
  hangboard_seconds     int check (hangboard_seconds >= 0),  -- from there to Save Session
  created_at    timestamptz not null default now(),
  updated_at    timestamptz,
  constraint location_matches_type check (
    (session_type = 'climbing' and location is not null) or
    (session_type = 'training' and location is null))
);

create table public.climbs (
  climb_id               text primary key,
  session_id             text not null references public.sessions(session_id) on delete cascade,
  boulder_name           text not null,
  grade                  text check (grade ~ '^V([0-9]|1[0-5])$'),
  send_status            text check (send_status in ('Flash', 'Send', 'Attempt', 'Gave Up')),
  is_project             boolean default false,
  attempts               smallint,
  performance_highlight  boolean default false,
  notes                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz
);

-- One row per set.
create table public.training (
  training_id            text primary key,
  session_id             text not null references public.sessions(session_id) on delete cascade,
  date                   date not null,            -- always the session's date
  exercise               text references public.exercises(name) on update cascade,
  sets                   smallint,                 -- the app always writes 1
  reps                   smallint,
  weight                 numeric,                  -- pounds; 0 = bodyweight
  edge_mm                smallint check (edge_mm between 1 and 30),      -- hangboard only
  hang_seconds           smallint check (hang_seconds between 0 and 30), -- hangboard only
  completed              boolean,                  -- hangboard only: held the full time
  held_seconds           smallint check (held_seconds between 0 and 30), -- hangboard only
  rest_seconds           int check (rest_seconds >= 0),  -- hangboard only: rest before this rep
  performance_highlight  boolean default false,
  notes                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz
);

create index sessions_location_idx   on public.sessions(location);
create index climbs_session_id_idx   on public.climbs(session_id);
create index training_session_id_idx on public.training(session_id);
create index training_exercise_idx   on public.training(exercise);

create trigger set_updated_at before update on public.sessions
  for each row execute function extensions.moddatetime('updated_at');
create trigger set_updated_at before update on public.climbs
  for each row execute function extensions.moddatetime('updated_at');
create trigger set_updated_at before update on public.training
  for each row execute function extensions.moddatetime('updated_at');


-- ---- Security: only your login can read or change anything ----

do $$
declare
  owner_id uuid;
  t text;
begin
  select id into owner_id from auth.users;

  foreach t in array array['locations', 'exercises', 'sessions', 'climbs', 'training'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "owner only" on public.%I for all to authenticated using (auth.uid() = %L::uuid) with check (auth.uid() = %L::uuid)',
      t, owner_id, owner_id);
    -- Signed-out visitors get nothing. Signed in, the policy above still applies.
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;


-- ---- Starting lists. CUSTOMIZE.md shows how to change them. ----

insert into public.locations (name) values
  ('Gym 1'),
  ('Gym 2');

insert into public.exercises (name) values
  ('Deadlift'),
  ('Bench Press'),
  ('Squat'),
  ('Pull Up');

commit;

select 'Setup complete' as result;

-- For a logbook that is already set up. Safe to run more than once. Run in Supabase's SQL Editor,
-- BEFORE publishing the app version that reads these columns.
-- Adds seven empty columns and the Hangboard exercise. No existing rows change.

begin;

alter table public.training
  add column if not exists edge_mm      smallint check (edge_mm between 1 and 30),
  add column if not exists hang_seconds smallint check (hang_seconds between 0 and 30),
  add column if not exists completed    boolean,
  add column if not exists held_seconds smallint check (held_seconds between 0 and 30),
  add column if not exists rest_seconds int check (rest_seconds >= 0);

alter table public.sessions
  add column if not exists hangboard_started_at timestamptz,
  add column if not exists hangboard_seconds    int check (hangboard_seconds >= 0);

insert into public.exercises (name) values ('Hangboard')
  on conflict (name) do update set active = true;

commit;

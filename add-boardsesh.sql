-- For a logbook that already has voice logging's columns (add-voice-logging.sql).
-- Lets the app bring in board climbs from Boardsesh, and adds the Decoy and So iLL boards.
-- Run in Supabase's SQL Editor. Safe to run more than once. BOARDSESH.md explains it.
-- No existing session, climb or set is changed or deleted.

begin;

alter table public.climbs
  add column if not exists external_id         text,          -- Boardsesh's ID, so a climb is never added twice
  add column if not exists external_updated_at timestamptz;   -- the version of it that's in the logbook

create unique index if not exists climbs_external_id on public.climbs (external_id);

-- The rules with a list in them get the longer list.
alter table public.climbs drop constraint if exists board_known;
alter table public.climbs add constraint board_known
  check (board in ('Kilter', 'Tension', 'Decoy', 'So iLL', 'MoonBoard')) not valid;
alter table public.climbs drop constraint if exists climb_logged_by;
alter table public.climbs add constraint climb_logged_by check (logged_by in ('voice', 'boardsesh')) not valid;
alter table public.sessions drop constraint if exists session_logged_by;
alter table public.sessions add constraint session_logged_by check (logged_by in ('voice', 'boardsesh')) not valid;

-- Voice logging checks the board's name as well.
do $$
begin
  execute replace(replace(pg_get_functiondef('public.voice_climb_row(jsonb, text, text)'::regprocedure),
    '(''Kilter'', ''Tension'', ''MoonBoard'')', '(''Kilter'', ''Tension'', ''Decoy'', ''So iLL'', ''MoonBoard'')'),
    'Kilter, Tension or MoonBoard', 'Kilter, Tension, Decoy, So iLL or MoonBoard');
end $$;

commit;

select 'Board sync is ready' as result;

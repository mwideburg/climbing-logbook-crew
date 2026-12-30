-- For a logbook that is already set up (setup.sql). Lets you log climbs by talking to your AI.
-- Run in Supabase's SQL Editor, BEFORE publishing the app version that reads these columns.
-- Safe to run more than once. It adds columns, one table, rules and functions.
-- No existing session, climb or set is changed or deleted. VOICE.md explains it.

begin;

do $$
begin
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Expected exactly 1 login. Nothing was changed.';
  end if;
end $$;


-- ---- New columns. All may be empty, so climbs logged before stay as they are. ----

alter table public.sessions add column if not exists logged_by text;   -- 'voice', or empty for the app

alter table public.climbs
  add column if not exists tag_color        text,       -- a gym's color tag; tag_colors has its grades
  add column if not exists grade_estimated  boolean not null default false,  -- the grade comes from the tag
  add column if not exists grade_low        text,       -- the likely range of an estimated grade
  add column if not exists grade_high       text,
  add column if not exists board            text,
  add column if not exists board_angle      smallint,   -- degrees
  add column if not exists effort           text,
  add column if not exists is_repeat        boolean not null default false,  -- already sent before
  add column if not exists sessions_taken   smallint,   -- how many sessions it took, when you say so
  add column if not exists hold_types       text[],
  add column if not exists said             text,       -- your words, for climbs logged by voice
  add column if not exists logged_by        text;       -- 'voice', or empty for the app


-- ---- What a gym's color tags mean. Each gym has its own rows. ----

create table if not exists public.tag_colors (
  location   text not null references public.locations(name) on update cascade,
  color      text not null check (color = lower(color)),
  low        text not null check (low ~ '^V([0-9]|1[0-5])$'),
  high       text not null check (high ~ '^V([0-9]|1[0-5])$'),
  counts_as  text not null check (counts_as ~ '^V([0-9]|1[0-5])$'),
  primary key (location, color),
  constraint tag_range check (
    substring(low from 2)::int <= substring(counts_as from 2)::int and
    substring(counts_as from 2)::int <= substring(high from 2)::int)
);


-- ---- Rules every climb must follow, however it's logged ----
-- "not valid" leaves climbs from before alone; new and changed ones are checked.

do $$
declare
  rule record;
begin
  for rule in select * from (values
    ('climbs', 'effort_known',      $c$effort in ('Easy', 'Moderate', 'Hard', 'Limit')$c$),
    ('climbs', 'board_known',       $c$board in ('Kilter', 'Tension', 'MoonBoard')$c$),
    ('climbs', 'angle_in_range',    $c$board_angle between 0 and 70$c$),
    ('climbs', 'board_with_angle',  $c$(board is null) = (board_angle is null)$c$),
    ('climbs', 'board_or_tag',      $c$board is null or tag_color is null$c$),
    ('climbs', 'flash_is_one_try',  $c$send_status is distinct from 'Flash' or attempts is null or attempts = 1$c$),
    ('climbs', 'repeat_no_flash',   $c$not (is_repeat and send_status is not distinct from 'Flash')$c$),
    ('climbs', 'sessions_positive', $c$sessions_taken between 1 and 999$c$),
    ('climbs', 'holds_known',       $c$hold_types <@ array['crimp', 'sloper', 'pinch', 'jug', 'pocket', 'edge', 'sidepull', 'undercling', 'gaston', 'volume']$c$),
    ('climbs', 'estimate_has_tag',  $c$not grade_estimated or (tag_color is not null and grade is not null)$c$),
    ('climbs', 'climb_logged_by',   $c$logged_by in ('voice')$c$),
    ('sessions', 'session_logged_by', $c$logged_by in ('voice')$c$)
  ) as r(tbl, name, rule) loop
    if not exists (select 1 from pg_constraint
                   where conname = rule.name and conrelid = ('public.' || rule.tbl)::regclass) then
      execute format('alter table public.%I add constraint %I check (%s) not valid', rule.tbl, rule.name, rule.rule);
    end if;
  end loop;
end $$;

-- A tag without a grade of its own gets the grade the tag counts as. The likely range starts as the
-- gym's, and loses its hard end for a flash or its easy end for a climb that took 5 sessions or more.
create or replace function public.set_tag_grade() returns trigger
language plpgsql set search_path = '' as $$
declare
  tag public.tag_colors;
begin
  if tg_op = 'UPDATE'
     and (new.tag_color, new.grade_estimated, new.grade, new.send_status, new.sessions_taken)
         is not distinct from (old.tag_color, old.grade_estimated, old.grade, old.send_status, old.sessions_taken) then
    return new;
  end if;
  if new.tag_color is not null then
    select t.* into tag from public.tag_colors t join public.sessions s on s.location = t.location
      where s.session_id = new.session_id and t.color = new.tag_color;
    if not found then
      raise exception 'This gym has no % tag', new.tag_color using errcode = 'check_violation';
    end if;
  end if;
  if new.grade_estimated and new.tag_color is not null then
    new.grade := tag.counts_as;
    new.grade_low := tag.low;
    new.grade_high := tag.high;
    if new.send_status = 'Flash' then
      new.grade_high := tag.counts_as;
    elsif new.sessions_taken >= 5 then
      new.grade_low := tag.counts_as;
    end if;
  else
    new.grade_low := null;
    new.grade_high := null;
  end if;
  return new;
end $$;

drop trigger if exists set_tag_grade on public.climbs;
create trigger set_tag_grade before insert or update on public.climbs
  for each row execute function public.set_tag_grade();


-- ---- Security ----
-- Supabase puts a client_id in the sign-in of anything connected through its OAuth server, such as
-- your AI's connector. Those can read, but can't insert, update or delete in any table.
-- The only way they can write is through voice_log_climb and voice_fix_climb below.

do $$
declare
  owner_id uuid;
  t text;
begin
  select id into owner_id from auth.users;

  execute format('create or replace function public.is_logbook_owner() returns boolean
    language sql stable set search_path = '''' as %L',
    format('select coalesce(auth.uid() = %L::uuid, false)', owner_id));

  alter table public.tag_colors enable row level security;
  drop policy if exists "owner only" on public.tag_colors;
  execute format('create policy "owner only" on public.tag_colors for all to authenticated
    using (auth.uid() = %L::uuid) with check (auth.uid() = %L::uuid)', owner_id, owner_id);
  revoke all on public.tag_colors from anon, authenticated;
  grant select, insert, update, delete on public.tag_colors to authenticated;

  foreach t in array array['locations', 'exercises', 'sessions', 'climbs', 'training', 'tag_colors'] loop
    execute format('drop policy if exists "connectors can''t insert" on public.%I', t);
    execute format('drop policy if exists "connectors can''t update" on public.%I', t);
    execute format('drop policy if exists "connectors can''t delete" on public.%I', t);
    execute format('create policy "connectors can''t insert" on public.%I as restrictive for insert to authenticated with check ((select auth.jwt() ->> ''client_id'') is null)', t);
    execute format('create policy "connectors can''t update" on public.%I as restrictive for update to authenticated using ((select auth.jwt() ->> ''client_id'') is null)', t);
    execute format('create policy "connectors can''t delete" on public.%I as restrictive for delete to authenticated using ((select auth.jwt() ->> ''client_id'') is null)', t);
  end loop;
end $$;


-- ---- Reading, for the connector ----

/* The names and choices a climb can use, and the latest sessions. */
create or replace function public.voice_logbook() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'locations', (select coalesce(jsonb_agg(name order by name), '[]') from public.locations where active),
    'tag_colors', (select coalesce(jsonb_agg(jsonb_build_object('location', location, 'color', color,
        'range', low || '-' || high, 'counts_as', counts_as)
        order by location, substring(counts_as from 2)::int), '[]') from public.tag_colors),
    'recent_sessions', (select coalesce(jsonb_agg(r), '[]') from (
        select s.date, s.location, s.rating, (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'climb_id', c.climb_id, 'name', c.boulder_name, 'grade', c.grade, 'tag', c.tag_color,
            'result', c.send_status, 'attempts', c.attempts, 'board', c.board, 'angle', c.board_angle,
            'logged_by', c.logged_by)) order by c.created_at), '[]')
          from public.climbs c where c.session_id = s.session_id) as climbs
        from public.sessions s where s.session_type = 'climbing'
        order by s.date desc, s.created_at desc limit 5) r))
$$;

/* Every climb name logged before, for matching a name that was misheard. */
create or replace function public.voice_climb_names() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(n), '[]') from (
    select c.boulder_name as name, c.grade, c.board, c.board_angle as angle, s.location,
      bool_or(c.send_status in ('Flash', 'Send')) as sent, max(s.date) as last_date
    from public.climbs c join public.sessions s using (session_id)
    where c.boulder_name not like 'Unnamed%'
    group by 1, 2, 3, 4, 5 order by max(s.date) desc limit 3000) n
$$;


-- ---- Writing, for the connector ----

/*
 * Checks one climb as spoken, and turns it into a row. Anything missing, unknown or contradictory is
 * an error that says what to ask. Nothing is guessed.
 */
create or replace function public.voice_climb_row(p jsonb, p_location text, p_climb_id text)
returns public.climbs
language plpgsql set search_path = '' as $$
declare
  c public.climbs;
  bad text;
  known constant text[] := array['name', 'grade', 'tag_color', 'result', 'attempts', 'board', 'angle', 'effort',
    'project', 'repeat', 'sessions_taken', 'hold_types', 'notes', 'said'];
begin
  select string_agg(k, ', ') into bad from jsonb_object_keys(p) k where k <> all (known);
  if bad is not null then raise exception 'Unknown field: %', bad; end if;

  -- What it was
  c.boulder_name := nullif(btrim(p ->> 'name'), '');
  c.grade := p ->> 'grade';
  c.tag_color := lower(p ->> 'tag_color');
  c.board := p ->> 'board';
  c.board_angle := (p ->> 'angle')::smallint;
  if length(c.boulder_name) > 200 then raise exception 'The name is too long'; end if;
  if c.grade is not null and c.grade !~ '^V([0-9]|1[0-5])$' then raise exception 'Grade must be V0 to V15'; end if;
  if c.board is not null then
    if c.board not in ('Kilter', 'Tension', 'MoonBoard') then raise exception 'Board must be Kilter, Tension or MoonBoard'; end if;
    if c.board_angle is null then raise exception 'Ask for the board''s angle'; end if;
    if c.board_angle not between 0 and 70 then raise exception 'Angle must be 0 to 70 degrees'; end if;
    if c.boulder_name is null then raise exception 'Ask for the name of the board climb'; end if;
    if c.grade is null then raise exception 'Ask for the grade of the board climb'; end if;
    if c.tag_color is not null then raise exception 'A board climb has no color tag. Ask which it was'; end if;
  elsif c.board_angle is not null then
    raise exception 'There''s an angle but no board. Ask which board';
  end if;
  if c.tag_color is not null and not exists (
      select 1 from public.tag_colors t where t.location = p_location and t.color = c.tag_color) then
    raise exception '% has no % tag. It has: %', p_location, c.tag_color, coalesce(
      (select string_agg(t.color, ', ') from public.tag_colors t where t.location = p_location), 'no color tags');
  end if;
  if c.grade is null and c.tag_color is null then raise exception 'Ask for the grade or the color tag'; end if;
  c.grade_estimated := c.grade is null;

  -- How it went
  c.send_status := p ->> 'result';
  c.attempts := (p ->> 'attempts')::smallint;
  c.is_repeat := coalesce((p ->> 'repeat')::boolean, false);
  if c.send_status is null then raise exception 'Ask whether it was sent'; end if;
  if c.send_status not in ('Flash', 'Send', 'Attempt', 'Gave Up') then
    raise exception 'Result must be Flash, Send, Attempt or Gave Up';
  end if;
  if c.send_status = 'Flash' then
    c.attempts := coalesce(c.attempts, 1);
    if c.attempts <> 1 then raise exception 'A flash is 1 attempt. Ask whether it was a flash or a send'; end if;
  end if;
  if c.attempts is null then raise exception 'Ask how many attempts it took'; end if;
  if c.attempts not between 1 and 999 then raise exception 'Attempts must be 1 to 999'; end if;

  -- A named climb that was sent before is a repeat, and a repeat can't be a flash.
  if c.send_status in ('Flash', 'Send') and c.boulder_name is not null and exists (
      select 1 from public.climbs o join public.sessions s using (session_id)
      where lower(btrim(o.boulder_name)) = lower(c.boulder_name)
        and o.send_status in ('Flash', 'Send') and o.climb_id is distinct from p_climb_id
        and o.board is not distinct from c.board and o.board_angle is not distinct from c.board_angle
        and (c.board is not null or (s.location = p_location
          and coalesce(o.tag_color, o.grade) = coalesce(c.tag_color, c.grade)))) then
    c.is_repeat := coalesce((p ->> 'repeat')::boolean, true);
  end if;
  if c.is_repeat and c.send_status = 'Flash' then c.send_status := 'Send'; end if;

  -- The rest is optional
  c.effort := p ->> 'effort';
  if c.effort is not null and c.effort not in ('Easy', 'Moderate', 'Hard', 'Limit') then
    raise exception 'Effort must be Easy, Moderate, Hard or Limit';
  end if;
  c.is_project := coalesce((p ->> 'project')::boolean, false);
  c.sessions_taken := (p ->> 'sessions_taken')::smallint;
  if c.sessions_taken not between 1 and 999 then raise exception 'Sessions taken must be 1 to 999'; end if;
  if jsonb_typeof(p -> 'hold_types') = 'array' and jsonb_array_length(p -> 'hold_types') > 0 then
    select array_agg(distinct x) into c.hold_types from jsonb_array_elements_text(p -> 'hold_types') x;
  end if;
  c.notes := nullif(btrim(p ->> 'notes'), '');
  c.said := nullif(btrim(p ->> 'said'), '');
  if c.said is null then raise exception 'The spoken words are missing'; end if;
  if length(c.said) > 2000 or length(c.notes) > 2000 then raise exception 'The text is too long'; end if;

  -- Named like the app does it, once a tag's grade is known
  if c.boulder_name is null then
    c.boulder_name := 'Unnamed ' || coalesce(c.grade, (select t.counts_as from public.tag_colors t
      where t.location = p_location and t.color = c.tag_color));
  end if;
  c.logged_by := 'voice';
  return c;
end $$;

/*
 * Logs one climb. Finds that day's session at that gym, or starts one.
 * The same words for the same session within 10 minutes are a repeated request, not a second climb,
 * unless p_again says otherwise.
 */
create or replace function public.voice_log_climb(p_date date, p_location text, p_climb jsonb, p_again boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.climbs;
  loc text;
  sid text;
  is_new boolean := false;
  ms bigint;
begin
  if not public.is_logbook_owner() then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('voice_log'));   -- one at a time, so IDs and checks can't race

  select name into loc from public.locations where active and lower(name) = lower(btrim(p_location));
  if loc is null then
    raise exception 'Unknown gym. Ask which of these: %',
      (select string_agg(name, ', ' order by name) from public.locations where active);
  end if;
  if p_date is null or p_date > current_date + 1 or p_date < current_date - 366 then
    raise exception 'The date must be within the last year';
  end if;

  c := public.voice_climb_row(p_climb, loc, null);

  select session_id into sid from public.sessions
    where session_type = 'climbing' and date = p_date and location = loc
    order by created_at desc limit 1;

  if sid is not null and not coalesce(p_again, false) then
    select climb_id into c.climb_id from public.climbs
      where session_id = sid and logged_by = 'voice' and said = c.said
        and created_at > now() - interval '10 minutes' limit 1;
    if c.climb_id is not null then
      return public.voice_saved(c.climb_id) || jsonb_build_object('already_logged', true);
    end if;
  end if;

  -- IDs like the app's: a letter and the time in milliseconds
  ms := floor(extract(epoch from clock_timestamp()) * 1000);
  if sid is null then
    while exists (select 1 from public.sessions where session_id = 'S' || ms) loop ms := ms + 1; end loop;
    sid := 'S' || ms;
    insert into public.sessions (session_id, session_type, date, location, logged_by)
      values (sid, 'climbing', p_date, loc, 'voice');
    is_new := true;
  end if;
  while exists (select 1 from public.climbs where climb_id = 'C' || ms) loop ms := ms + 1; end loop;
  c.climb_id := 'C' || ms;
  c.session_id := sid;
  c.created_at := clock_timestamp();
  insert into public.climbs select c.*;
  return public.voice_saved(c.climb_id) || jsonb_build_object('new_session', is_new);
end $$;

/* Changes a climb logged by voice in the last 24 hours. p_changes has only the fields to change; null empties one. */
create or replace function public.voice_fix_climb(p_climb_id text, p_changes jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  old public.climbs;
  c public.climbs;
  loc text;
  was jsonb;
begin
  if not public.is_logbook_owner() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into old from public.climbs where climb_id = p_climb_id for update;
  if not found then raise exception 'That climb isn''t in the logbook'; end if;
  if old.logged_by is distinct from 'voice' then
    raise exception 'That climb was logged in the app, so it can only be changed there';
  end if;
  if old.created_at < now() - interval '24 hours' then
    raise exception 'That climb is more than 24 hours old, so it can only be changed in the app';
  end if;
  select location into loc from public.sessions where session_id = old.session_id;

  was := jsonb_strip_nulls(jsonb_build_object(
    'name', case when old.boulder_name <> 'Unnamed ' || old.grade then old.boulder_name end,
    'grade', case when not old.grade_estimated then old.grade end,
    'tag_color', old.tag_color, 'result', old.send_status, 'attempts', old.attempts, 'board', old.board,
    'angle', old.board_angle, 'effort', old.effort, 'project', old.is_project,
    'repeat', case when old.is_repeat then true end, 'sessions_taken', old.sessions_taken,
    'hold_types', to_jsonb(old.hold_types), 'notes', old.notes, 'said', old.said));
  -- The first words stay, with the correction after them.
  if p_changes ? 'said' then
    p_changes := p_changes || jsonb_build_object('said', left(old.said || ' / ' || (p_changes ->> 'said'), 2000));
  end if;
  c := public.voice_climb_row(jsonb_strip_nulls(was || p_changes), loc, p_climb_id);

  update public.climbs set
    boulder_name = c.boulder_name, grade = c.grade, tag_color = c.tag_color, grade_estimated = c.grade_estimated,
    send_status = c.send_status, attempts = c.attempts, board = c.board, board_angle = c.board_angle,
    effort = c.effort, is_project = c.is_project, is_repeat = c.is_repeat, sessions_taken = c.sessions_taken,
    hold_types = c.hold_types, notes = c.notes, said = c.said
  where climb_id = p_climb_id;
  return public.voice_saved(p_climb_id);
end $$;

/* A climb as it's stored, for reading back. */
create or replace function public.voice_saved(p_climb_id text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'climb_id', c.climb_id, 'date', s.date, 'location', s.location, 'name', c.boulder_name,
    'grade', c.grade, 'tag_color', c.tag_color, 'likely_range', c.grade_low || '-' || c.grade_high,
    'grade_estimated', c.grade_estimated, 'result', c.send_status, 'attempts', c.attempts,
    'board', c.board, 'angle', c.board_angle, 'effort', c.effort, 'project', c.is_project,
    'repeat', c.is_repeat, 'sessions_taken', c.sessions_taken, 'hold_types', c.hold_types, 'notes', c.notes))
  from public.climbs c join public.sessions s using (session_id) where c.climb_id = p_climb_id
$$;

revoke all on function public.is_logbook_owner(), public.voice_logbook(), public.voice_climb_names(),
  public.voice_climb_row(jsonb, text, text), public.voice_saved(text), public.set_tag_grade(),
  public.voice_log_climb(date, text, jsonb, boolean), public.voice_fix_climb(text, jsonb)
  from public, anon, authenticated;
grant execute on function public.voice_logbook(), public.voice_climb_names(),
  public.voice_log_climb(date, text, jsonb, boolean), public.voice_fix_climb(text, jsonb)
  to authenticated;

commit;

select 'Voice logging is ready' as result;

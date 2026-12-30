// A private Postgres (PGlite) with setup.sql and add-voice-logging.sql, for the two tests here.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const R = new URL('../../', import.meta.url).pathname;
export const UID='11111111-1111-1111-1111-111111111111';
export async function makeDb({migrate=true}={}) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema extensions;
   create table auth.users(id uuid primary key); insert into auth.users values('${UID}');
   create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
   create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
   grant usage on schema auth,extensions,public to anon,authenticated; grant execute on all functions in schema auth to anon,authenticated;
   alter default privileges in schema public grant execute on functions to anon,authenticated;
   create function extensions.moddatetime() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end $$;`);
  await db.exec(fs.readFileSync(R+'setup.sql','utf8').replace(/create extension[^;]+;/,''));
  await db.exec(`insert into sessions(session_id,date,location) values('S1',current_date-30,'Gym 1');
    insert into climbs(climb_id,session_id,boulder_name,grade,send_status,attempts) values('C1','S1','Old Flash','V3','Flash',4),('C2','S1','App Climb','V4','Send',2);`);
  if (migrate) { const m=fs.readFileSync(R+'add-voice-logging.sql','utf8'); await db.exec(m); await db.exec(m);
    await db.exec(`insert into tag_colors values('Gym 1','orange','V4','V6','V5'),('Gym 1','red','V5','V7','V6')`); }
  return db;
}
export async function as(db, claims, sql, params=[]) {
  return db.transaction(async tx => { await tx.exec(`set local role ${claims?'authenticated':'anon'}`);
    await tx.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify(claims||{})]); return (await tx.query(sql,params)).rows; });
}

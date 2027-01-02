// add-cardio.sql and the cardio function together, in a private database in memory.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { makeDb, as, UID } from '../voice/db.mjs';
const { handle, convert, parseTime, activityOf, whySkipped } = await import('../../supabase/functions/cardio/index.ts');

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; if (!ok) console.log('FAIL', name, JSON.stringify(detail)); };
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const KEY = 'log_' + 'a'.repeat(43), OWNER = { sub: UID, role: 'authenticated' }, AI = { ...OWNER, client_id: 'c1' };
const sql = fs.readFileSync(new URL('../../add-cardio.sql', import.meta.url), 'utf8');
const refused = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };

// What a phone sends.
const pad = (n) => String(n).padStart(2, '0');
const at = (s, day = '2026-12-28') => `${day} ${pad(8 + Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)} -0500`;
const phone = (more = {}) => ({
    id: 'A-1', name: 'Hiking', start: at(0), end: at(3600), duration: 3500, location: 'Outdoor', isIndoor: false, source: { name: 'Watch' },
    distance: { qty: 3, units: 'mi' }, elevationUp: { qty: 500, units: 'ft' }, avgHeartRate: { qty: 131.4, units: 'count/min' }, maxHeartRate: { qty: 165, units: 'count/min' },
    heartRateData: Array.from({ length: 720 }, (_, i) => ({ date: at(i * 5), Min: 120, Avg: 130 + i % 20, Max: 150 + i % 10, units: 'count/min' })),
    route: Array.from({ length: 3600 }, (_, i) => ({ latitude: 40 + i * 1e-5, longitude: -75, altitude: 100 + i / 10, horizontalAccuracy: 5, timestamp: at(i) })),
    ...more });

// ---- Converting ----
eq('time', parseTime('2025-03-10 09:00:00 -0500'), { ms: Date.UTC(2025, 2, 10, 14), date: '2025-03-10' });
eq('time with PM', parseTime('2025-03-10 11:30:00\u202fPM -0500').ms, Date.UTC(2025, 2, 11, 4, 30));
eq('midnight with AM', parseTime('2025-03-10 12:05:00 AM +0000').ms, Date.UTC(2025, 2, 10, 0, 5));
eq('not a time', [parseTime('yesterday'), parseTime(null), parseTime('2025-13-40 09:00:00 +0000')], [null, null, null]);
eq('kinds', ['Hiking', 'Outdoor Run', 'Running', 'Cycling', 'Outdoor Cycling', 'Traditional Strength Training', 'Climbing', 'Wheelchair Run Pace', 'Hand Cycling', 'Trunk', null].map(n => activityOf(n, false)),
    ['hike', 'run', 'run', 'mtb', 'mtb', null, null, null, null, null, null]);
eq('walks and Other are kept too', ['Outdoor Walk', 'Walking', 'Other', 'Wheelchair Walk Pace', 'Another Thing'].map(n => activityOf(n, false)), ['walk', 'walk', 'other', null, null]);
eq('an indoor ride isn’t mountain biking', [activityOf('Cycling', true), activityOf('Indoor Cycling', false)], ['ride', 'ride']);
const w = convert(phone());
eq('numbers', [w.meters, w.climb_meters, w.seconds, w.avg_hr, w.max_hr, w.date], [4828, 152, 3500, 131, 165, '2026-12-28']);
check('a long route is thinned, keeping both ends', w.route.length === 2000 && w.route[0][3] === 0 && w.route.at(-1)[3] === 3599, w.route.length);
check('heart readings are kept', w.heart.length === 720 && w.heart[1].join() === '5,131');
const bare = convert(phone({ distance: undefined, elevationUp: undefined, avgHeartRate: undefined, maxHeartRate: undefined, duration: null }));
check('worked out when missing', Math.abs(bare.meters - 4002) < 5 && Math.abs(bare.climb_meters - 360) <= 3 && bare.avg_hr === 140 && bare.max_hr === 159 && bare.seconds === 3600, bare && [bare.meters, bare.climb_meters, bare.avg_hr, bare.max_hr, bare.seconds]);
const wild = convert(phone({ heartRateData: [{ date: at(5), Avg: 0 }, { date: 'x', Avg: 120 }, { date: at(9999), Avg: 120 }, null], route: [{ latitude: 999, longitude: 0, timestamp: at(1) }, { latitude: 40, longitude: -75, horizontalAccuracy: 400, timestamp: at(2) }, null] }));
eq('nonsense readings are dropped', [wild.heart, wild.route], [null, null]);
eq('unusable workouts are skipped', [convert(phone({ id: '' })), convert(phone({ end: at(0) })), convert(phone({ start: null })), convert(null), convert(7)], [null, null, null, null, null]);

eq('and says why', [phone({ name: 'Rowing' }), phone({ id: '' }), phone({ start: '12/28/26, 8:00 AM' }), phone({ end: at(0) }), null].map(whySkipped),
    ['Rowing: not a kind this keeps', 'Hiking: no ID. Choose export version 2', 'Hiking: a time like 00/00/00, 0:00 AM can\'t be read', 'Hiking: it ends before it starts', 'No name: not a kind this keeps']);

// ---- The database ----
const db = await makeDb();
const before = JSON.stringify((await db.query('select * from climbs order by 1')).rows);
await db.exec(sql);
await db.exec(`update cardio_settings set weekly_days = 4`);
await db.exec(`alter table cardio_workouts drop constraint cardio_workouts_activity_check, add constraint cardio_workouts_activity_check check (activity in ('hike', 'run', 'mtb', 'ride'))`);   // as the first version made it
await db.exec(sql);
eq('running the script again keeps the settings', (await db.query('select weekly_days from cardio_settings')).rows, [{ weekly_days: 4 }]);
check('climbs are untouched', JSON.stringify((await db.query('select * from climbs order by 1')).rows) === before);

// The function's own requests go to the database here, as the service role.
globalThis.Deno = { env: { get: (n) => ({ SUPABASE_URL: 'https://db', SUPABASE_SERVICE_ROLE_KEY: 'eyJ.test' })[n] } };
globalThis.fetch = async (url, { body, headers }) => {
    check('only ever calls cardio_save, with the project’s key', url === 'https://db/rest/v1/rpc/cardio_save' && headers.apikey === 'eyJ.test', url);
    const { p_key, p_workouts } = JSON.parse(body);
    try {
        const r = await db.transaction(async tx => { await tx.exec('set local role service_role'); return (await tx.query('select cardio_save($1, $2::jsonb) r', [p_key, JSON.stringify(p_workouts)])).rows[0].r; });
        return new Response(JSON.stringify(r));
    } catch (e) { return new Response(JSON.stringify({ code: e.code, message: e.message }), { status: 400 }); }
};
const send = async (body, key = KEY, method = 'POST') => {
    const r = await handle(new Request('https://x/cardio', { method, headers: key ? { authorization: `Bearer ${key}` } : {}, body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }));
    return [r.status, await r.json()];
};
const rows = async (what = '*') => (await db.query(`select ${what} from cardio_workouts order by workout_id`)).rows;

eq('before a key is made, nothing gets in', (await send({ data: { workouts: [phone()] } }))[0], 401);
eq('an empty key isn’t a key', (await send({ data: { workouts: [phone()] } }, ''))[0], 401);
await as(db, OWNER, `update cardio_settings set key_hash = $1, key_made_at = now()`, [createHash('sha256').update(KEY).digest('hex')]);
eq('a wrong key is refused', [(await send({ data: { workouts: [phone()] } }, KEY + 'b'))[0], (await rows()).length], [401, 0]);
eq('a visit with the browser shows it’s running', await send(null, null, 'GET'), [200, { cardio: 'ready' }]);
eq('not JSON', (await send('hello'))[0], 400);
eq('not workouts', (await send({ data: { metrics: [] } }))[0], 400);
eq('saved, and other kinds skipped', await send({ data: { workouts: [phone(), phone({ id: 'A-2', name: 'Yoga' })] } }), [200, { added: 1, already_here: 0, skipped: ['Yoga: not a kind this keeps'] }]);
eq('sent twice is saved once', await send({ data: { workouts: [phone(), phone()] } }), [200, { added: 0, already_here: 2, skipped: [] }]);
await as(db, OWNER, `update cardio_workouts set activity = 'run', activity_fixed = true, counted = false where workout_id = 'A-1'`);
await send({ data: { workouts: [phone({ route: [], heartRateData: [], distance: { qty: 4, units: 'mi' } })] } });
const kept = (await rows('activity, counted, meters, jsonb_array_length(heart) h, jsonb_array_length(route) r'))[0];
eq('sending again keeps your changes and what’s missing this time, and takes better numbers', kept, { activity: 'run', counted: false, meters: 6437, h: 720, r: 2000 });
eq('many at once', (await send({ data: { workouts: Array.from({ length: 35 }, (_, i) => phone({ id: `B-${i}`, route: [] })) } }))[1].added, 35);

await send({ data: { workouts: [phone({ id: 'O-1', name: 'Other' })] } });
await as(db, OWNER, `update cardio_workouts set activity = 'hike', activity_fixed = true where workout_id = 'O-1'`);
await send({ data: { workouts: [phone({ id: 'O-1', name: 'Other' })] } });
eq('an Other changed to a hike stays one', (await db.query(`select activity from cardio_workouts where workout_id = 'O-1'`)).rows, [{ activity: 'hike' }]);
await db.query(`delete from cardio_workouts where workout_id = 'O-1'`);

// ---- Who can do what ----
const visitor = (s) => refused(() => as(db, null, s));
check('a visitor can’t read', /permission denied/.test(await visitor('select 1 from cardio_workouts')) && /permission denied/.test(await visitor('select 1 from cardio_settings')));
check('a visitor can’t save, even with the key', /permission denied/.test(await visitor(`select cardio_save('${KEY}', '[]')`)));
check('nor can a signed-in app or connector', /permission denied/.test(await refused(() => as(db, OWNER, `select cardio_save('${KEY}', '[]')`))) && /permission denied/.test(await refused(() => as(db, AI, `select cardio_save('${KEY}', '[]')`))));
eq('another login sees nothing', (await as(db, { ...OWNER, sub: '22222222-2222-2222-2222-222222222222' }, 'select 1 from cardio_workouts')).length, 0);
eq('a connector can read', (await as(db, AI, 'select 1 from cardio_workouts')).length, 36);
await as(db, AI, `update cardio_workouts set meters = 1`).catch(() => {});
await as(db, AI, `delete from cardio_workouts`).catch(() => {});
await as(db, AI, `update cardio_settings set key_hash = null`).catch(() => {});
eq('but can’t change, delete or replace the key', [(await rows()).length, (await rows('1 as x')).length, (await db.query('select count(*)::int n from cardio_workouts where meters = 1')).rows[0].n, (await db.query('select key_hash is not null k from cardio_settings')).rows[0].k], [36, 36, 0, true]);
check('a second settings row is refused', !!await refused(() => db.query('insert into cardio_settings(id) values (2)')));
check('climbs are still untouched', JSON.stringify((await db.query('select * from climbs order by 1')).rows) === before);

console.log(`DONE ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

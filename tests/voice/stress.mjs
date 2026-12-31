// Random climbs, many of them nonsense, sent to voice logging in two separate databases. Both must give
// the same answer to each, and whatever gets saved must be a climb the logbook allows. The same on every run.
import fs from 'node:fs';
import { makeDb, as, UID } from './db.mjs';

const ROUNDS = 1200;
const AI = { sub: UID, role: 'authenticated', client_id: 'c1' };
let seed = 42;
const below = (n) => (seed = (seed * 48271) % 2147483647) % n;
const pick = (list) => list[below(list.length)];
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; if (!ok && failed < 10) console.log('FAIL', name, JSON.stringify(detail)); };

const VALUES = {
    result: ['Flash', 'Send', 'Attempt', 'Gave Up', 'sent', null, 7],
    grade: ['V0', 'V5', 'V15', 'V16', 'v5', '5.12a', '', null],
    tag_color: ['orange', 'Orange ', 'red', 'pink', '', null],
    attempts: [1, 2, 3, 999, 0, -1, 1000, 2.5, '3', 'three', null],
    board: ['Kilter', 'Tension', 'Decoy', 'So iLL', 'kilter', 'Spray', null],
    angle: [0, 20, 40, 70, 71, -5, 'steep', null],
    name: ['Test Line', 'test line', '妙🐱 002', "O'Neil'); drop table climbs;--", 'x'.repeat(300), '   ', null],
    effort: ['Easy', 'Hard', 'Limit', 'brutal', null],
    project: [true, false, 'yes', null],
    repeat: [true, false, null],
    sessions_taken: [1, 6, 0, 'many', null],
    hold_types: [['crimp'], ['crimp', 'jug'], ['banana'], [], 'crimp', null],
    notes: ['fine', '', null],
    logged_by: ['app'], climb_id: ['C1'], surprise: [1],   // not fields it may set
};
const USUAL = ['result', 'grade', 'attempts', 'name'];

function randomClimb(i) {
    const climb = { said: `climb ${i}` };
    const good = below(3) > 0;   // most are mostly sensible, so plenty get through
    for (const [key, values] of Object.entries(VALUES)) {
        if (good && ['logged_by', 'climb_id', 'surprise', 'board'].includes(key) && below(4)) continue;
        if (below(10) >= (USUAL.includes(key) ? 8 : good ? 1 : 3)) continue;
        climb[key] = good ? values[below(Math.min(2, values.length))] : pick(values);
    }
    if (climb.board && below(4)) climb.angle ??= 40;
    return climb;
}

const dbs = [await makeDb(), await makeDb()];
for (const db of dbs) {
    const sql = fs.readFileSync(new URL('../../add-boardsesh.sql', import.meta.url), 'utf8');
    await db.exec(sql);
}
const log = async (db, climb, gym, day) => {
    try {
        const { climb_id, ...saved } = (await as(db, AI, `select voice_log_climb(current_date - $1::int, $2, $3::jsonb, false) r`, [day, gym, JSON.stringify(climb)]))[0].r;
        return { id: climb_id, saved };
    } catch (e) { return { refused: e.message }; }
};
const totals = async (db) => (await db.query('select count(*)::int n from climbs')).rows[0].n;

const start = await totals(dbs[0]);
let saved = 0;
const reasons = new Set();
for (let i = 0; i < ROUNDS; i++) {
    const climb = randomClimb(i), gym = pick(['Gym 1', 'gym 2', 'Gym 1', 'Gym 1', 'Gym 2', 'Nowhere']), day = pick([0, 1, 2, 3, 4, 400]);
    const [a, b] = [await log(dbs[0], climb, gym, day), await log(dbs[1], climb, gym, day)];
    const same = (x) => JSON.stringify([x.refused, x.saved]);
    check('both databases agree', same(a) === same(b), { climb, a, b });
    if (a.refused) { reasons.add(a.refused.replace(/[“"'].*|\d+/g, '…').slice(0, 60)); continue; }
    saved++;
    const again = await log(dbs[0], climb, gym, day);
    check('a retry isn’t a second climb', again.saved?.already_logged && again.id === a.id, { climb, again });
}
check('nothing refused left anything behind', await totals(dbs[0]) === start + saved, [await totals(dbs[0]), start, saved]);
const odd = (await dbs[0].query(`select * from climbs where logged_by = 'voice' and (grade !~ '^V([0-9]|1[0-5])$' or attempts not between 1 and 999 or send_status not in ('Flash','Send','Attempt','Gave Up')
    or (send_status = 'Flash' and (attempts <> 1 or is_repeat)) or (board is not null and (board_angle not between 0 and 70 or boulder_name ~ '^Unnamed')) or (board is not null and tag_color is not null))`)).rows;
check('everything saved is a climb the logbook allows', odd.length === 0, odd[0]);
check('what was logged in the app is untouched', (await dbs[0].query(`select 1 from climbs where climb_id in ('C1', 'C2') and logged_by is null`)).rows.length === 2);
check('enough got through, and enough was refused', saved > 100 && ROUNDS - saved > 300, saved);
if (process.argv.includes('-v')) console.log([...reasons].sort().join('\n'));
console.log(`saved ${saved}, refused ${ROUNDS - saved} for ${reasons.size} different reasons`);
console.log(`DONE ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

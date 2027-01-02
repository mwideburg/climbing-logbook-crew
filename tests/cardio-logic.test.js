// The numbers behind the Cardio screens, by example and then on random weeks (the same ones every run).
import { overview, copies, speed, timeText, milesText, feetText, maxHeartRate, zoneOf, zoneSeconds, stretches, drawn, newestFirst, settingsProblem, syncLink } from '../js/logic/cardio.js';
import { addDays } from '../js/logic/stats.js';
import { parse, href } from '../js/router.js';
import { check, eq, finish } from './helpers.js';

const TODAY = '2026-12-30';   // a Wednesday
let n = 0;
const w = (date, more = {}) => {
    const start = Date.parse(`${date}T15:00:00Z`) + (more.at || 0) * 60000, seconds = more.seconds ?? 3600;
    return { workoutId: `W${++n}`, activity: 'run', counted: true, date, startedAt: new Date(start).toISOString(), endedAt: new Date(start + seconds * 1000).toISOString(),
        seconds, meters: 1609.344, climbMeters: 10, hasHeart: true, ...more };
};
const sum = (list) => list.reduce((a, b) => a + b, 0);

finish(() => {
    eq('times', [40, 2700, 3599, 5400, 36000].map(timeText), ['40 sec', '45 min', '1h 00m', '1h 30m', '10h 00m']);
    eq('distance and climb', [milesText(4828), milesText(null), feetText(152.4), feetText(1000)], ['3.0 mi', '–', '500 ft', '3,281 ft']);
    eq('pace on foot, speed on a bike', [speed({ activity: 'run', meters: 1609.344, seconds: 545 }).text, speed({ activity: 'mtb', meters: 16093.44, seconds: 3600 }).text, speed({ activity: 'hike', meters: 0, seconds: 60 }).text],
        ['9:05 /mi', '10.0 mph', '–']);
    eq('pace never shows 60 seconds', speed({ activity: 'run', meters: 1609.344, seconds: 599.7 }).text, '10:00 /mi');
    eq('max heart rate', [maxHeartRate({ maxHr: 188, birthYear: 1990 }, TODAY), maxHeartRate({ maxHr: null, birthYear: 1990 }, TODAY), maxHeartRate({}, TODAY), maxHeartRate(null, TODAY)],
        [{ bpm: 188, estimated: false }, { bpm: 183, estimated: true }, null, null]);
    eq('zones', [99, 100, 119, 120, 140, 160, 180, 230].map(b => zoneOf(b, 200)), [0, 1, 1, 2, 3, 4, 5, 5]);
    eq('time in zones, without counting a gap', zoneSeconds([[0, 90], [30, 130], [60, 130], [600, 190]], 620, 200), [30, 0, 90, 0, 0, 20]);
    eq('no line across a gap', stretches([[0, 1], [5, 1], [300, 1]]).map(p => p.length), [2, 1]);
    eq('the route keeps its shape, north up', drawn([[0, 0], [0.01, 0], [0.01, 0.02]], 200, 200), [[0, 150], [0, 50], [200, 50]]);
    check('a route that never moves still draws', drawn([[40, -75], [40, -75]], 200, 100).flat().every(Number.isFinite));

    const two = [w('2026-12-29', { hasHeart: false, seconds: 4000, workoutId: 'strava' }), w('2026-12-29', { workoutId: 'watch' }), w('2026-12-29', { at: 300, workoutId: 'later' })];
    eq('recorded by two apps: the one with heart rate counts', [...copies(two)], ['strava']);
    eq('one left out doesn’t replace the other', [...copies([{ ...two[1], counted: false }, two[0]])], []);

    let o = overview([w('2026-12-27'), w('2026-12-29'), w('2026-12-29', { at: 200 }), w('2026-12-22'), w('2026-12-24'), w('2026-12-15'), w('2026-12-14')], 2, TODAY);
    eq('this week runs Sunday to Saturday', [o.week.days[0].date, o.week.active, Math.round(o.week.meters), o.week.days.filter(d => d.future).length], ['2026-12-27', 2, 4828, 3]);
    eq('weeks in a row', o.streak, 3);
    eq('a week that isn’t over doesn’t break it', overview([w('2026-12-22'), w('2026-12-24')], 2, TODAY).streak, 1);
    eq('a missed week does', overview([w('2026-12-28'), w('2026-12-29'), w('2026-12-14'), w('2026-12-15')], 2, TODAY).streak, 1);
    eq('nothing yet', [overview([], 2, TODAY).streak, overview([], 2, TODAY).totals], [0, []]);
    eq('left out of the totals', overview([w('2026-12-28', { counted: false })], 1, TODAY).week.active, 0);
    eq('walks and Other don’t count, until they’re changed', [overview([w('2026-12-28', { activity: 'walk' }), w('2026-12-29', { activity: 'other' })], 1, TODAY).week.active,
        overview([w('2026-12-29', { activity: 'hike' })], 1, TODAY).week.active], [0, 1]);
    eq('a walk doesn’t push out a hike recorded at the same time', [...copies([w('2026-12-29', { activity: 'walk', seconds: 9000 }), w('2026-12-29', { activity: 'hike' })])], []);
    eq('routes', [parse('#/cardio'), parse('#/cardio/setup').name, parse(href('workout', { workoutId: 'A/1' })).params.workoutId], [{ name: 'cardio', params: {} }, 'cardioSetup', 'A/1']);
    eq('settings', [settingsProblem({ birthYear: 1990, maxHr: null }, TODAY), !!settingsProblem({ birthYear: 90, maxHr: null }, TODAY), !!settingsProblem({ birthYear: null, maxHr: NaN }, TODAY)], [null, true, true]);

    eq('the sync link', [syncLink(null), syncLink('https://a.b/c/#/cardio')],
        ['shortcuts://run-shortcut?name=Sync%20Cardio', 'shortcuts://x-callback-url/run-shortcut?name=Sync%20Cardio&x-success=https%3A%2F%2Fa.b%2Fc%2F%23%2Fcardio']);

    // Random logs.
    let seed = 99;
    const below = (k) => (seed = (seed * 48271) % 2147483647) % k;
    const broken = {};
    const always = (rule, ok, where) => { broken[rule] ??= null; if (!ok && !broken[rule]) broken[rule] = where; };
    for (let round = 0; round < 300; round++) {
        const today = ['2026-12-30', '2027-01-01', '2027-01-03', '2028-02-29', '2027-03-14', '2027-11-07'][round % 6], goal = 1 + below(5);
        const list = Array.from({ length: below(60) }, () => w(addDays(today, -below(90)), { at: below(500), seconds: 60 + below(9000), meters: below(20000), hasHeart: !!below(2), counted: !!below(8), activity: ['hike', 'run', 'mtb', 'ride', 'walk', 'other'][below(6)] }));
        const mixed = [...list].map(x => [below(1e6), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
        const a = overview(list, goal, today), b = overview(mixed, goal, today), at = `round ${round}`;
        always('random: the order they arrive in doesn’t matter', JSON.stringify([a, [...a.copies].sort()]) === JSON.stringify([b, [...b.copies].sort()]) && JSON.stringify(newestFirst(list)) === JSON.stringify(newestFirst(mixed)), at);
        const used = list.filter(x => x.counted && !['walk', 'other'].includes(x.activity) && !a.copies.has(x.workoutId));
        always('random: totals add up', sum(a.totals.map(t => t.count)) === used.length && sum(a.totals.map(t => t.meters)) === sum(used.map(x => x.meters)), at);
        always('random: weeks add up', a.weeks.every(k => k.meters === sum(used.filter(x => x.date >= k.start && x.date <= addDays(k.start, 6)).map(x => x.meters))), at);
        let streak = a.weeks[11].active >= goal ? 1 : 0;
        let i = 10;
        for (; i >= 0 && a.weeks[i].active >= goal; i--) streak++;
        always('random: the streak matches the weeks', i < 0 ? a.streak >= streak : a.streak === streak, at);
        always('random: what’s counted doesn’t overlap', copies(used).size === 0, at);
    }
    for (const [rule, where] of Object.entries(broken)) check(rule, !where, where);
});

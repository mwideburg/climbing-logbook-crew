// Random logs, the same ones on every run, against rules that must always hold. The expected numbers are
// counted here a second, simpler way. A failure names the round, which can be run again with ROUNDS = [n].
import { stats, boulders, nextGrade, calendar, periodStart, addDays, PERIODS } from '../js/logic/stats.js';
import { compare } from '../js/logic/board-sync.js';
import { check, eq, finish } from './helpers.js';

const ROUNDS = Array.from({ length: 300 }, (_, i) => i + 1);
// Ordinary days, and ones where dates go wrong: New Year, a leap day, clock changes, a week's first and last day.
const TODAYS = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2028-02-29', '2028-03-01', '2027-03-14', '2027-11-07', '2026-12-26', '2026-12-27'];
const STATUSES = ['Flash', 'Send', 'Attempt', 'Gave Up'];
const NAMES = ['Long One', 'long one ', 'Café', '妙🐱 002', 'A|B', 'Unnamed V5', '<b>x</b>', 'O’Neil', 'constructor', '__proto__'];

/** Random numbers that are the same for the same seed (mulberry32). */
function random(seed) {
    const next = () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const below = (n) => Math.floor(next() * n);
    const pick = (list) => list[below(list.length)];
    const shuffle = (list) => list.map(x => [next(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    return { below, pick, shuffle };
}

function randomLog(r, today) {
    const sessions = Array.from({ length: r.below(40) }, (_, i) => ({
        sessionId: `S${900 + i}`, date: addDays(today, -r.below(r.pick([20, 100, 800]))), location: r.pick(['Peak', 'Foundation']) }));
    const climbs = sessions.length ? Array.from({ length: r.below(150) }, (_, i) => {
        const s = r.pick(sessions), board = r.pick([null, null, 'Kilter', 'Tension']), sendStatus = r.pick(STATUSES);
        return {
            climbId: `C${950 + i}`, sessionId: s.sessionId, date: s.date, location: s.location, boulderName: r.pick([...NAMES, `Climb ${i}`, `Climb ${i}`]),
            grade: `V${r.below(16)}`, gradeEstimated: !board && r.below(3) === 0, tagColor: null, board, boardAngle: board ? r.pick([20, 40]) : null,
            sendStatus, attempts: sendStatus === 'Flash' ? 1 : 1 + r.below(9), isRepeat: sendStatus === 'Send' && r.below(6) === 0 };
    }) : [];
    return { sessions, climbs };
}

const problems = new Map();
/** Checked once for every round, and reported once with the first round that broke it. */
function always(rule, ok, where) {
    if (!problems.has(rule)) problems.set(rule, null);
    if (!ok && !problems.get(rule)) problems.set(rule, where);
}
const sum = (list) => list.reduce((a, b) => a + b, 0);
const json = JSON.stringify;

function statsRound(seed) {
    const r = random(seed), today = TODAYS[seed % TODAYS.length], log = randomLog(r, today);
    const before = json(log);
    const mixed = { sessions: r.shuffle(log.sessions), climbs: r.shuffle(log.climbs) };
    for (const { key } of PERIODS) {
        const at = `round ${seed}, ${key}, ${today}`, s = stats(log, key, today);
        const from = periodStart(key, today) || '0000';
        const here = log.climbs.filter(c => c.date >= from), sent = here.filter(c => ['Flash', 'Send'].includes(c.sendStatus));
        always('the same log gives the same answer', json(stats(log, key, today)) === json(s), at);
        always('whatever order the database sends it in', json(stats(mixed, key, today)) === json(s), at);
        always('sends', s.sends === sent.length, at);
        always('climbing days', s.days === new Set(log.sessions.filter(x => x.date >= from).map(x => x.date)).size, at);
        always('flashes', s.flashes === here.filter(c => c.sendStatus === 'Flash').length, at);
        always('hardest', (s.hardest?.grade || null) === (sent.length ? `V${Math.max(...sent.map(c => Number(c.grade.slice(1))))}` : null), at);
        always('the grades chart adds up to the sends', sum(s.grades.map(g => g.sends)) === s.sends, at);
        always('each grade is right', s.grades.every(g => g.sends === sent.filter(c => c.grade === g.grade).length && g.estimated === sent.filter(c => c.grade === g.grade && c.gradeEstimated).length), at);
        always('a rate is between 0 and 1, and tries at least 1', s.grades.every(g => (g.flashRate === null || (g.flashRate >= 0 && g.flashRate <= 1)) && (g.tries === null || g.tries >= 1) && g.flashed <= g.sentOnce && g.sentOnce <= g.tried), at);
        always('the weeks are in a row, and end with this one', s.weeks.every((w, i) => !i || w.start === addDays(s.weeks[i - 1].start, 7)) && s.weeks.at(-1).start <= today && addDays(s.weeks.at(-1).start, 6) >= today, at);
        always('each week is right', s.weeks.every(w => w.count === sent.filter(c => c.date >= w.start && c.date <= addDays(w.start, 6)).length), at);
        if (key === '3m' || key === '30d') always('a short period’s weeks add up to its sends', sum(s.weeks.map(w => w.count)) === s.sends, at);
        always('no week from before the period', key === 'all' || addDays(s.weeks[0].start, 6) >= from, at);
        always('each month is right', s.months.every(m => m.sends === sent.filter(c => c.date.slice(0, 7) === m.month).length), at);
        if (key !== 'all') always('the months of a year or less add up to its sends', sum(s.months.map(m => m.sends)) === s.sends, at);
        always('top sends are the hardest ones, each once', s.top.every(c => sent.includes(c)) && (!s.top.length || s.top[0].grade === s.hardest.grade) && new Set(s.top).size === s.top.length, at);
        always('no NaN or undefined', !/NaN|undefined/.test(json(s, (_, v) => (Number.isNaN(v) || v === undefined ? 'NaN' : v))), at);
    }
    const at = `round ${seed}, ${today}`;
    always('the next grade doesn’t depend on the order', json(nextGrade(mixed.climbs)) === json(nextGrade(log.climbs)), at);
    always('each climb is counted once', sum(boulders(log.climbs).map(b => b.tries)) <= sum(log.climbs.map(c => c.attempts)), at);
    const month = today.slice(0, 7), cal = calendar(log.sessions, month);
    always('the calendar doesn’t depend on the order', json(calendar(mixed.sessions, month)) === json(cal), at);
    always('the calendar has every climbing day', cal.climbed === new Set(log.sessions.filter(x => x.date.startsWith(month)).map(x => x.date)).size, at);
    always('the log itself isn’t changed', json(log) === before, at);
}

/** What syncing would leave in the log, as saving does it. */
function afterSync(result, logged) {
    const linked = new Map(result.links.map(l => [l.climbId, l]));
    return [...logged.map(c => ({ ...c, ...linked.get(c.climbId) })),
            ...result.groups.flatMap(g => g.climbs.map(c => ({ ...c, climbId: `C-${c.externalId}`, location: g.gym || 'Peak' })))];
}

function syncRound(seed) {
    const r = random(seed + 5000), at = `round ${seed}`;
    const ticks = Array.from({ length: r.below(40) }, (_, i) => {
        const time = `2026-12-${String(1 + r.below(12)).padStart(2, '0')}T${r.pick(['17:00:00', '17:00:00', '18:30:00'])}Z`;
        return { id: `t${i}`, climbedAt: time, updatedAt: time, status: r.pick(['flash', 'send', 'attempt']), attempts: 1 + r.below(5), angle: r.pick([20, 40]), mirrored: false, grade: null, comment: null,
            climb: { name: r.pick(['One', 'Two', 'Three', 'Four']), board: { type: r.pick(['kilter', 'decoy']), layout: 'x' }, grade: { v: r.below(8) } } };
    });
    const logged = Array.from({ length: r.below(12) }, (_, i) => ({ climbId: `C${i}`, boulderName: r.pick(['One', 'two ', 'Three']), board: r.pick(['Kilter', 'Decoy']), boardAngle: r.pick([20, 40]),
        sendStatus: r.pick(STATUSES), attempts: 1, isRepeat: false, externalId: null, externalUpdatedAt: null, date: `2026-12-${String(1 + r.below(12)).padStart(2, '0')}`, location: r.pick(['Peak', 'Foundation']) }));
    const gyms = ['Peak', 'Foundation'], first = compare(ticks, logged, gyms);
    always('sync: the same answer whatever order they come in', json(compare(r.shuffle(ticks), r.shuffle(logged), gyms)) === json(first), at);
    always('sync: every climb is either new or already here', first.known + sum(first.groups.map(g => g.climbs.length)) === ticks.length, at);
    always('sync: one by hand is matched once', new Set(first.links.map(l => l.climbId)).size === first.links.length, at);
    const again = compare(r.shuffle(ticks), afterSync(first, logged), gyms);
    always('sync: syncing again adds nothing', again.groups.length === 0 && again.links.length === 0 && again.changes.length === 0 && again.known === ticks.length, at);
    const day = (c) => c.date, exact = first.links.filter(l => day(logged.find(c => c.climbId === l.climbId)) !== ticks.find(t => t.id === l.externalId).climbedAt.slice(0, 10));
    always('sync: the same day is matched before the day next to it', exact.every(l => {
        const mine = logged.find(c => c.climbId === l.climbId), isSent = ['Flash', 'Send'].includes(mine.sendStatus);
        return !first.groups.flatMap(g => g.climbs).some(c => c.date === mine.date && c.board === mine.board && c.boardAngle === mine.boardAngle
            && c.boulderName.toLowerCase() === mine.boulderName.trim().toLowerCase() && (c.sendStatus !== 'Attempt') === isSent);
    }), at);
}

finish(() => {
    for (const seed of ROUNDS) { statsRound(seed); syncRound(seed); }
    for (const [rule, where] of problems) check(rule, !where, `first in ${where}`);

    // Ten years of climbing three times a week.
    const r = random(1), sessions = Array.from({ length: 1500 }, (_, i) => ({ sessionId: `S${1000 + i}`, date: addDays('2026-12-30', -Math.floor(i * 7 / 3)), location: 'Peak' }));
    const climbs = Array.from({ length: 30000 }, (_, i) => { const s = r.pick(sessions); return { climbId: `C${10000 + i}`, sessionId: s.sessionId, date: s.date, location: 'Peak', boulderName: `Climb ${r.below(9000)}`,
        grade: `V${r.below(12)}`, gradeEstimated: false, board: null, boardAngle: null, sendStatus: r.pick(STATUSES), attempts: 1 + r.below(5), isRepeat: false }; });
    const began = performance.now(), s = stats({ sessions, climbs }, 'all', '2026-12-30');
    nextGrade(climbs);
    const took = performance.now() - began;
    eq('30,000 climbs: adds up', sum(s.grades.map(g => g.sends)), s.sends);
    check('30,000 climbs: under a second', took < 1000, `${Math.round(took)} ms`);
    document.body.dataset.took = Math.round(took);
});

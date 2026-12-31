// Checks the plain functions in js/logic/ and the router. The app itself isn't started.
import { groupByMonth, monthName, appendPage } from '../js/logic/months.js';
import { parse, href } from '../js/router.js';
import { sessionDeletePrompt } from '../js/logic/format.js';
import { clockText, totalText } from '../js/logic/session-clock.js';
import { earned, mayBeHardest, achievement } from '../js/logic/achievements.js';
import { withRules, gradeText, climbDetails } from '../js/logic/climb-rules.js';
import { CLIMB_FIELDS, validate, toRow } from '../js/fields.js';
import { climbFromTick, compare, withGym, syncProblem } from '../js/logic/board-sync.js';
import { stats, boulders, nextGrade, mostSends, calendar, periodStart, addMonths, hardest } from '../js/logic/stats.js';
import { eq, finish } from './helpers.js';

finish(() => {
    const s = (id, date) => ({ sessionId: id, date });

    eq('monthName', monthName('2026-12-22'), 'December 2026');
    eq('monthName January', monthName('2025-01-01'), 'January 2025');
    eq('clockText', [0, 42, 750, 3725].map(clockText), ['0:00', '0:42', '12:30', '1:02:05']);
    eq('totalText', [40, 1920, 3600, 3900].map(totalText), ['<1 min', '32 min', '1 h', '1 h 5 min']);
    eq('empty list', groupByMonth([]), []);
    const g = groupByMonth([s('a', '2026-12-22'), s('b', '2026-12-01'), s('c', '2026-11-30'), s('d', '2025-11-15')]);
    eq('groups by month, keeps order', g.map(m => [m.key, m.name, m.sessions.map(x => x.sessionId)]),
        [['2026-12', 'December 2026', ['a', 'b']], ['2026-11', 'November 2026', ['c']], ['2025-11', 'November 2025', ['d']]]);
    eq('same month in different years stays apart', g.length, 3);
    const page1 = [s('a', '2026-12-22'), s('b', '2026-11-20')];
    const page2 = [s('c', '2026-11-10'), s('d', '2026-10-01')];
    const joined = groupByMonth(appendPage(page1, page2));
    eq('month split across pages keeps one heading', joined.map(m => m.key), ['2026-12', '2026-11', '2026-10']);
    eq('split month holds both pages\' rows', joined[1].sessions.map(x => x.sessionId), ['b', 'c']);
    eq('appendPage skips repeats', appendPage(page1, [s('b', '2026-11-20'), s('c', '2026-11-10')]).map(x => x.sessionId), ['a', 'b', 'c']);
    eq('appendPage does not change its input', page1.length, 2);
    eq('route #/sessions', parse('#/sessions'), { name: 'sessions', params: {} });
    eq('href sessions', href('sessions'), '#/sessions');

    const T = '2026-12-27';
    const cs = { sessionType: 'climbing', location: 'Gym 1', date: '2026-12-20' };
    const ts = { sessionType: 'training', location: null, date: '2025-11-03' };
    eq('climbing, 2 climbs', sessionDeletePrompt(cs, 2, T), { text: 'Gym 1 on Dec 20 and its 2 climbs will be deleted. This can’t be undone.', confirmLabel: 'Delete Session and Climbs' });
    eq('climbing, 1 climb', sessionDeletePrompt(cs, 1, T), { text: 'Gym 1 on Dec 20 and its 1 climb will be deleted. This can’t be undone.', confirmLabel: 'Delete Session and Climb' });
    eq('climbing, no climbs', sessionDeletePrompt(cs, 0, T), { text: 'Gym 1 on Dec 20 will be deleted. This can’t be undone.', confirmLabel: 'Delete Session' });
    eq('training, 6 sets, past year', sessionDeletePrompt(ts, 6, T), { text: 'Holodeck Training on Nov 3, 2025 and its 6 sets will be deleted. This can’t be undone.', confirmLabel: 'Delete Session and Sets' });
    eq('training, 1 set', sessionDeletePrompt(ts, 1, T).confirmLabel, 'Delete Session and Set');

    const c = (sendStatus, more = {}) => ({ boulderName: 'Test Arete', grade: 'V5', sendStatus, isProject: false, ...more });
    eq('achievement: an attempt earns nothing', earned(c('Attempt', { isProject: true }), null, true), []);
    eq('achievement: a plain send earns nothing', earned(c('Send'), null, false), []);
    eq('achievement: a flash', earned(c('Flash'), null, false), ['flash']);
    eq('achievement: all three, hardest first', earned(c('Flash', { isProject: true }), null, true), ['hardest', 'project', 'flash']);
    eq('achievement: a project that goes from attempt to send', earned(c('Send', { isProject: true }), c('Attempt', { isProject: true }), false), ['project']);
    eq('achievement: editing a climb already sent earns nothing', earned(c('Flash', { isProject: true }), c('Flash', { isProject: true }), true), []);
    eq('achievement: only a new send or grade is checked', [mayBeHardest(c('Send'), null), mayBeHardest(c('Send'), c('Send')), mayBeHardest(c('Attempt'), null)], [true, false, false]);
    eq('achievement: nothing earned, no pop-up', achievement([], c('Send')), null);
    eq('achievement: names the grade', /V5/.test(achievement(['hardest'], c('Send'), 0).lines[0]), true);
    eq('achievement: an unnamed climb is "this one"', /this one/.test(achievement(['project'], c('Send', { boulderName: 'Unnamed V5' }), 0).lines[0]), true);

    // What fits together in a climb
    const tags = [{ color: 'orange', low: 'V4', high: 'V6', countsAs: 'V5' }];
    const blank = { grade: '', sendStatus: '', attempts: 1, tagColor: '', gradeEstimated: false, board: '', boardAngle: null, isRepeat: false };
    const pick = (f, ...keys) => keys.map(k => f[k]);
    const orange = withRules(blank, { tagColor: 'orange' }, tags);
    eq('rules: a tag gives its grade, as an estimate', pick(orange, 'grade', 'gradeEstimated'), ['V5', true]);
    eq('rules: a chosen grade is exact, and the tag stays', pick(withRules(orange, { grade: 'V6' }, tags), 'grade', 'gradeEstimated', 'tagColor'), ['V6', false, 'orange']);
    eq('rules: a tag doesn’t replace a chosen grade', pick(withRules({ ...blank, grade: 'V4' }, { tagColor: 'orange' }, tags), 'grade', 'gradeEstimated'), ['V4', false]);
    eq('rules: without the tag, its grade goes too', pick(withRules(orange, { tagColor: '' }, tags), 'grade', 'gradeEstimated'), ['', false]);
    eq('rules: a board climb has no tag', pick(withRules(orange, { board: 'Kilter' }, tags), 'board', 'tagColor', 'grade'), ['Kilter', '', '']);
    eq('rules: no board, no angle', withRules({ ...blank, board: 'Kilter', boardAngle: 20 }, { board: '' }).boardAngle, null);
    eq('rules: a flash is 1 attempt and no repeat', pick(withRules({ ...blank, attempts: 4, isRepeat: true }, { sendStatus: 'Flash' }), 'attempts', 'isRepeat'), [1, false]);
    eq('rules: a second attempt makes a flash a send', withRules({ ...blank, sendStatus: 'Flash' }, { attempts: 2 }).sendStatus, 'Send');
    eq('rules: so does a repeat', withRules({ ...blank, sendStatus: 'Flash' }, { isRepeat: true }).sendStatus, 'Send');
    const row = { climbId: 'C', sessionId: 'S', grade: 'V3', boulderName: 'End of All Sorrows', sendStatus: 'Send', attempts: 3, board: 'Tension', boardAngle: 40, holdTypes: [] };
    eq('a board climb can be saved', validate(CLIMB_FIELDS, row), null);
    eq('but not without its angle', validate(CLIMB_FIELDS, { ...row, boardAngle: null }), 'Choose the board’s angle');
    eq('or its name', validate(CLIMB_FIELDS, { ...row, boulderName: 'Unnamed V3' }), 'Enter the name of the board climb');
    eq('no holds are saved as empty', toRow(CLIMB_FIELDS, row).hold_types, null);
    eq('grades in lists', [gradeText({ grade: 'V5', gradeEstimated: true }), gradeText({ grade: 'V5' }), gradeText({})], ['~V5', 'V5', '–']);
    eq('details in lists', climbDetails({ ...row, effort: 'Hard', isRepeat: true, holdTypes: ['crimp'] }), 'Tension 40° · Hard · Repeat · crimp');
    eq('nothing to add', climbDetails({ grade: 'V3', holdTypes: null }), '');
    eq('achievement: a repeat earns nothing', earned(c('Send', { isRepeat: true, isProject: true }), null, true), []);

    // Sync Boards. Times are given at noon UTC, so the day is the same in most time zones.
    const tick = (id, more = {}) => ({
        id, climbedAt: '2026-12-10T17:00:00Z', updatedAt: '2026-12-10T17:00:05Z', status: 'send', attempts: 3, angle: 40, mirrored: false,
        grade: null, comment: null, ...more,
        climb: { name: 'Test Traverse', board: { type: 'tension', layout: 'x' }, grade: { v: 4 }, ...more.climb },
    });
    const log = (more = {}) => ({ climbId: 'C1', boulderName: 'Test Traverse', board: 'Tension', boardAngle: 40, sendStatus: 'Send', attempts: 3,
        isRepeat: false, externalId: null, externalUpdatedAt: null, date: '2026-12-10', location: 'Gym 1', ...more });
    const news = (ticks, logged = []) => compare(ticks, logged, ['Gym 1', 'Gym 2']);
    const shown = (r) => r.groups.map(g => [g.date, g.board, g.gym, g.climbs.length]);

    eq('sync: a tick as a climb', pick(climbFromTick(tick('a')), 'boulderName', 'board', 'boardAngle', 'grade', 'sendStatus', 'attempts', 'date', 'notes'),
        ['Test Traverse', 'Tension', 40, 'V4', 'Send', 3, '2026-12-10', null]);
    eq('sync: all four boards and MoonBoard', ['kilter', 'tension', 'decoy', 'soill', 'moonboard', 'spray'].map(type => climbFromTick(tick('a', { climb: { board: { type } } }))?.board || null),
        ['Kilter', 'Tension', 'Decoy', 'So iLL', 'MoonBoard', null]);
    eq('sync: a flash is 1 attempt, an attempt at least 1', [climbFromTick(tick('a', { status: 'flash', attempts: 2 })).attempts, climbFromTick(tick('a', { status: 'attempt', attempts: 0 })).attempts], [1, 1]);
    eq('sync: an unknown status is an attempt', climbFromTick(tick('a', { status: 'zoned' })).sendStatus, 'Attempt');
    eq('sync: my own grade goes in the notes', pick(climbFromTick(tick('a', { grade: { v: 5 }, comment: 'crux at the top' })), 'grade', 'notes'), ['V4', 'crux at the top\nMy grade: V5']);
    eq('sync: without everyone’s grade, mine counts', pick(climbFromTick(tick('a', { grade: { v: 5 }, climb: { grade: null } })), 'grade', 'notes'), ['V5', null]);
    eq('sync: no grade at all is asked for', syncProblem(withGym(news([tick('a', { climb: { grade: null } })]).groups, '2026-12-10|Tension', 'Gym 1')), 'Choose a grade for Test Traverse');
    eq('sync: V0 is a grade', climbFromTick(tick('a', { climb: { grade: { v: 0 } } })).grade, 'V0');

    let r = news([tick('a'), tick('b', { climb: { name: 'Other', board: { type: 'kilter' } } }), tick('c', { climbedAt: '2026-12-12T17:00:00Z', climb: { name: 'Third' } })]);
    eq('sync: by day and board, newest first', shown(r), [['2026-12-12', 'Tension', '', 1], ['2026-12-10', 'Tension', '', 1], ['2026-12-10', 'Kilter', '', 1]]);
    eq('sync: a gym is needed', syncProblem(r.groups), 'Choose the destination for each day');
    eq('sync: a gym also fills the board’s other days', withGym(r.groups, '2026-12-12|Tension', 'Gym 2').map(g => g.gym), ['Gym 2', 'Gym 2', '']);
    eq('sync: a day left out needs nothing', syncProblem(r.groups.map(g => ({ ...g, on: false }))), null);
    r = news([tick('a')], [log({ externalId: 'a', externalUpdatedAt: '2026-12-10T17:00:05+00:00' })]);
    eq('sync: known by its ID', [r.known, r.groups.length, r.changes.length, r.links.length], [1, 0, 0, 0]);
    r = news([tick('a')], [log({ boulderName: ' test  traverse', attempts: 1 })]);
    eq('sync: one logged by hand is matched', [r.known, r.groups.length, r.links], [1, 0, [{ climbId: 'C1', externalId: 'a', externalUpdatedAt: '2026-12-10T17:00:05Z' }]]);
    eq('sync: also a day off', news([tick('a')], [log({ date: '2026-12-09' })]).known, 1);
    eq('sync: not a week off, at another angle or on another board', [{ date: '2026-12-03' }, { boardAngle: 45 }, { board: 'Kilter' }].map(m => news([tick('a')], [log(m)]).known), [0, 0, 0]);
    eq('sync: an attempt isn’t matched with a send', news([tick('a', { status: 'attempt' })], [log()]).known, 0);
    r = news([tick('a'), tick('b', { climbedAt: '2026-12-10T18:00:00Z' })], [log()]);
    eq('sync: one by hand matches one tick; the next is a repeat', [r.links.length, r.groups[0].climbs[0].externalId, r.groups[0].climbs[0].isRepeat], [1, 'b', true]);
    r = news([tick('late', { status: 'flash', climbedAt: '2026-12-11T17:00:00Z' }), tick('early')]);
    eq('sync: a flash of a climb sent before is a repeat', pick(r.groups[0].climbs[0], 'externalId', 'isRepeat', 'sendStatus'), ['late', true, 'Send']);
    eq('sync: a send after attempts isn’t a repeat', news([tick('a', { status: 'attempt' }), tick('b', { climbedAt: '2026-12-11T17:00:00Z' })]).groups[0].climbs[0].isRepeat, false);
    const old = log({ externalId: 'a', externalUpdatedAt: '2026-12-10T17:00:05Z' });
    r = news([tick('a', { attempts: 5, updatedAt: '2026-12-11T09:00:00Z' })], [old]);
    eq('sync: a change made there is offered', r.changes.map(c => [c.climbId, c.next.attempts]), [['C1', 5]]);
    eq('sync: a change made here isn’t undone', news([tick('a')], [{ ...old, attempts: 9 }]).changes, []);
    eq('sync: Gave Up isn’t a change', news([tick('a', { status: 'attempt', updatedAt: '2026-12-11T09:00:00Z' })], [{ ...old, sendStatus: 'Gave Up' }]).changes, []);
    r = news([tick('a', { climb: { name: null } }), tick('b', { climb: { board: { type: 'woods' } } })], [log()]);
    eq('sync: counts what has no place here', [r.leftOut, r.groups.length], [2, 0]);
    eq('sync: the usual gym', news([tick('z', { climb: { name: 'New One' } })], [log({ date: '2026-12-01', location: 'Gym 2' }), log({ date: '2026-12-05' }), log({ date: '2026-12-09', location: 'Closed Gym' })]).groups[0].gym, 'Gym 1');

    statsChecks();
});

function statsChecks() {
    let n = 0;
    const c = (date, grade, sendStatus = 'Send', more = {}) => ({ climbId: `C${++n}`, sessionId: `S${date}`, date, location: 'Gym 1', boulderName: `Climb ${n}`,
        grade, gradeEstimated: false, tagColor: null, board: null, boardAngle: null, sendStatus, attempts: 1, isRepeat: false, ...more });
    const at = (climbs, period = 'all', today = '2026-12-30') =>
        stats({ climbs, sessions: [...new Set(climbs.map(x => x.date))].map(date => ({ sessionId: `S${date}`, date, location: 'Gym 1' })) }, period, today);
    const same = { boulderName: 'Long One', board: 'Kilter', boardAngle: 40 };
    const long = [c('2026-11-20', 'V10', 'Attempt', { ...same, attempts: 3 }), c('2026-12-28', 'V10', 'Send', { ...same, attempts: 2 }), c('2026-12-29', 'V10', 'Send', { ...same, isRepeat: true })];
    eq('stats: periods', ['all', 'year', '3m', '30d'].map(p => periodStart(p, '2026-12-30')), [null, '2026-01-01', '2026-10-02', '2026-12-01']);
    eq('stats: months across a year', [addMonths('2026-12', 1), addMonths('2026-01', -1)], ['2027-01', '2025-12']);
    eq('stats: a climb over several days counts once, with every try up to the send', boulders(long).map(b => [b.sent, b.flashed, b.tries, b.date]), [[true, false, 5, '2026-12-28']]);
    eq('stats: another angle is another climb', boulders([long[0], { ...long[0], climbId: 'X', boardAngle: 20 }]).length, 2);
    eq('stats: unnamed climbs are never the same one', boulders([c('2026-12-01', 'V5', 'Send', { boulderName: 'Unnamed V5' }), c('2026-12-02', 'V5', 'Send', { boulderName: 'Unnamed V5' })]).length, 2);
    let r2 = at([...long, c('2026-12-29', 'V2', 'Flash'), c('2025-12-30', 'V9')]);
    eq('stats: totals', [r2.sends, r2.days, r2.flashes, r2.hardest], [4, 4, 1, { grade: 'V10', estimated: false }]);
    eq('stats: grades run from hardest to easiest, by number', r2.grades.map(g => g.grade), ['V10', 'V9', 'V8', 'V7', 'V6', 'V5', 'V4', 'V3', 'V2']);
    eq('stats: tries and flash rate', [r2.grades[0].tries, r2.grades[0].flashRate, r2.grades[8].flashRate, r2.grades[3].flashRate], [5, 0, 1, null]);
    eq('stats: at most twelve months', [r2.months.length, r2.months[0].month, r2.months[11].hardest.grade], [12, '2026-01', 'V10']);
    eq('stats: a top send shows once', r2.top.map(x => x.grade), ['V10', 'V9', 'V2']);
    r2 = at([...long, c('2025-12-30', 'V9')], '30d');
    eq('stats: a period leaves out the rest, but not earlier tries', [r2.sends, r2.hardest.grade, r2.grades[0].tries, r2.weeks.length], [2, 'V10', 5, 5]);
    eq('stats: weeks start on Sunday', [at(long).weeks.at(-1).start, at(long).weeks.at(-1).count], ['2026-12-27', 2]);
    const tag = c('2026-12-01', 'V7', 'Send', { gradeEstimated: true });
    eq('stats: a hardest grade only from a tag is marked', [hardest([tag]).estimated, hardest([tag, c('2026-12-01', 'V7')]).estimated, hardest([])], [true, false, null]);
    const threes = [1, 2, 3].map(() => c('2026-12-01', 'V3'));
    let goal = nextGrade([...threes, c('2026-12-01', 'V5'), c('2026-12-02', 'V4', 'Attempt', { attempts: 4 })]);
    eq('stats: the next grade follows three different sends', [goal.solid, goal.grade, goal.sent, goal.open.map(x => x.tries)], ['V3', 'V4', 0, [4]]);
    goal = nextGrade(threes.slice(1));
    eq('stats: or is the one closest to three', [goal.solid, goal.grade, goal.sent], [null, 'V3', 2]);
    eq('stats: no goal without a send, or past V15', [nextGrade([]), nextGrade([1, 2, 3].map(() => c('2026-12-01', 'V15')))], [null, null]);
    eq('stats: what most sends are', [mostSends(at(threes).grades), mostSends(at([threes[0], c('2026-12-01', 'V1')]).grades), mostSends([])], ['Most of your sends are V3', 'Most of your sends are V1 and V3', '']);
    const cal = calendar([{ sessionId: 'S999', date: '2026-02-03' }, { sessionId: 'S1000', date: '2026-02-03' }], '2026-02');
    eq('stats: calendar', [cal.blanks, cal.days.length, cal.climbed, cal.days[2].sessionId], [0, 28, 1, 'S1000']);
    eq('route #/stats', parse('#/stats'), { name: 'stats', params: {} });
}

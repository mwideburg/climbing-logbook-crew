// Checks the plain functions in js/logic/ and the router. The app itself isn't started.
import { groupByMonth, monthName, appendPage } from '../js/logic/months.js';
import { parse, href } from '../js/router.js';
import { sessionDeletePrompt } from '../js/logic/format.js';
import { clockText, totalText } from '../js/logic/session-clock.js';
import { earned, mayBeHardest, achievement } from '../js/logic/achievements.js';
import { withRules, gradeText, climbDetails } from '../js/logic/climb-rules.js';
import { CLIMB_FIELDS, validate, toRow } from '../js/fields.js';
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
});

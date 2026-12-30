// Checks the plain functions in js/logic/ and the router. The app itself isn't started.
import { groupByMonth, monthName, appendPage } from '../js/logic/months.js';
import { parse, href } from '../js/router.js';
import { sessionDeletePrompt } from '../js/logic/format.js';
import { clockText, totalText } from '../js/logic/session-clock.js';
import { earned, mayBeHardest, achievement } from '../js/logic/achievements.js';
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
});

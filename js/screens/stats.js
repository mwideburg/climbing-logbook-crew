// Stats: sends, grades and progress, worked out from every climb in the log.
//
// data: {
//   today,        'YYYY-MM-DD'
//   stats: {
//     log,        every climbing session and climb (logic/stats.js), or null while loading
//     period,     a key of PERIODS
//     month,      the calendar's month, 'YYYY-MM'
//     error,      string or null (the first load failed)
//   }
// }
// actions: { back(), setPeriod(key), setMonth(month), openSession(id), viewAll(), retry() }

import { h, icon } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { loadError } from '../components/load-error.js';
import { columnChart, rowChart } from '../components/charts.js';
import { climbRow } from '../components/climb-row.js';
import { gradeText } from '../logic/climb-rules.js';
import { formatShortDate, formatLongDate } from '../logic/format.js';
import { monthName } from '../logic/months.js';
import { PERIODS, SOLID, stats, nextGrade, mostSends, calendar, addMonths, gradeNumber } from '../logic/stats.js';

const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const hardestText = (best) => (best ? gradeText({ grade: best.grade, gradeEstimated: best.estimated }) : '–');

export function render(container, data, actions) {
    container.replaceChildren(
        topbar({ title: 'Mission Stats', onBack: actions.back }),
        h('div', { class: 'screen__body stats' }, content(data, actions)),
    );
}

function content({ stats: page, today }, actions) {
    if (!page.log) {
        return page.error ? loadError('Couldn’t load your stats.', actions.retry) : h('p', { class: 'empty' }, 'Scanning…');
    }
    if (!page.log.climbs.length) return h('p', { class: 'empty' }, 'Log a climb and your stats show up here.');
    const s = stats(page.log, page.period, today);
    return [
        periods(page.period, actions),
        overview(s),
        s.top.length > 0 && topSends(s, today, actions),
        next(nextGrade(page.log.climbs), actions),
        s.sends > 0 && gradeChart(s),
        s.sends > 0 && hardestByMonth(s),
        s.grades.some(g => g.tried) && flashRate(s),
        s.grades.some(g => g.tries) && averageTries(s),
        climbingDays(page, today, actions),
        s.sends > 0 && monthByMonth(s),
        recentClimbs(s, today, actions),
    ];
}

const section = (title, ...children) => h('section', { class: 'stats__section' }, h('h2', { class: 'section-title' }, title), ...children);
const panel = (title, text, ...children) => h('div', { class: 'stats__panel' },
    title && h('p', { class: 'stats__headline' }, title), text && h('p', { class: 'stats__text' }, text), ...children);

function periods(chosen, actions) {
    return h('div', { class: 'segmented segmented--4', role: 'group', 'aria-label': 'Time period' },
        PERIODS.map(({ key, label }) => h('button', {
            type: 'button', class: ['segmented__btn', 'sessions__filter', key === chosen && 'segmented__btn--on'],
            'aria-pressed': key === chosen ? 'true' : 'false', onClick: () => { if (key !== chosen) actions.setPeriod(key); },
        }, label)));
}

function overview(s) {
    const tile = (value, label) => h('div', { class: 'stats__tile' },
        h('span', { class: 'stats__number mono' }, value), h('span', { class: 'stats__label' }, label));
    return h('section', { class: 'stats__section' },
        h('p', { class: 'stats__hero' }, count(s.sends, 'send'), h('span', { class: 'stats__over' }, ' over '), count(s.days, 'day')),
        columnChart(s.weeks.map(w => ({ label: w.label, value: w.count, text: w.count ? String(w.count) : '' })),
            { label: `Sends per week: ${s.weeks.map(w => `week of ${formatShortDate(w.start, w.start)}, ${w.count}`).join('; ')}` }),
        h('p', { class: 'stats__text' }, s.weeks.length === 1 ? 'Sends this week.' : `Sends per week. You climbed in ${s.weeksClimbed} of the last ${s.weeks.length} weeks.`),
        h('div', { class: 'stats__tiles' },
            tile(s.sessions, s.sessions === 1 ? 'Session' : 'Sessions'), tile(s.flashes, s.flashes === 1 ? 'Flash' : 'Flashes'), tile(hardestText(s.hardest), 'Hardest')),
        s.estimated && h('p', { class: 'stats__text' }, '~ marks a grade that comes from a tag color.'));
}

function topSends(s, today, actions) {
    return section('Top Sends', h('div', { class: 'stats__top' }, s.top.map(c =>
        h('button', { type: 'button', class: 'top-send', onClick: () => actions.openSession(c.sessionId) },
            h('span', { class: 'top-send__grade mono' }, gradeText(c)),
            h('span', { class: 'top-send__name' }, c.boulderName),
            h('span', { class: 'top-send__where' }, c.board ? `${c.board} ${c.boardAngle}°` : c.location, c.tagColor && ` · ${c.tagColor}`),
            h('span', { class: 'top-send__where' }, `${c.sendStatus === 'Flash' ? 'Flash' : count(c.attempts, 'try', 'tries')} · ${formatShortDate(c.date, today)}`)))));
}

function next(goal, actions) {
    if (!goal) return null;
    const left = SOLID - goal.sent;
    return section('Next Grade',
        panel(`${goal.grade} is next`,
            `${goal.solid ? `You’ve sent at least ${SOLID} different ${goal.solid}s, so that one’s yours. ` : ''}`
            + `${left === 1 ? 'One more' : left} different ${goal.grade} ${left === 1 ? 'send makes' : 'sends make'} ${goal.grade} yours too.`,
            h('div', { class: 'stats__steps', role: 'img', 'aria-label': `${goal.sent} of ${SOLID} sent` },
                Array.from({ length: SOLID }, (_, i) => h('span', { class: ['stats__step', i < goal.sent && 'stats__step--on'] }))),
            h('p', { class: 'stats__text' }, `${goal.sent} of ${SOLID} sent. Uses your whole log.`)),
        goal.open.length > 0 && h('p', { class: 'stats__text' }, `${goal.grade}s you’ve tried and not sent yet:`),
        goal.open.length > 0 && h('div', { class: 'card' },
            goal.open.slice(0, 3).map(c => climbRow({ ...c, attempts: c.tries }, () => actions.openSession(c.sessionId)))));
}

function gradeChart(s) {
    const guessed = s.grades.some(g => g.estimated);
    const rows = s.grades.map(g => ({ label: g.grade, parts: [g.sends - g.estimated, g.estimated], text: String(g.sends) }));
    return section('Grades', panel(mostSends(s.grades), null,
        rowChart(rows, { label: `Sends by grade: ${s.grades.map(g => `${g.grade}, ${g.sends}`).join('; ')}` }),
        guessed && h('p', { class: 'stats__legend' },
            h('span', { class: 'stats__key' }), 'Graded', h('span', { class: 'stats__key stats__key--second' }), 'From a tag color')));
}

function hardestByMonth(s) {
    const best = s.months.map(m => ({ label: m.label, value: m.hardest ? gradeNumber(m.hardest.grade) + 1 : 0, text: m.hardest ? hardestText(m.hardest) : '' }));
    return section('Hardest by Month', panel(null, null,
        columnChart(best, { label: `Hardest send each month: ${s.months.map(m => `${monthName(`${m.month}-01`)}, ${m.hardest ? hardestText(m.hardest) : 'none'}`).join('; ')}` })));
}

function flashRate(s) {
    const tried = s.grades.reduce((n, g) => n + g.tried, 0), flashed = s.grades.reduce((n, g) => n + g.flashed, 0);
    return section('Flash Rate', panel(`You flash ${Math.round(100 * flashed / tried)}% of what you try`, `${flashed} of ${count(tried, 'climb')}`,
        rowChart(s.grades.map(g => ({ label: g.grade, parts: [g.flashRate || 0], text: g.tried ? `${g.flashed} of ${g.tried}` : '–' })),
            { max: 1, track: true, label: `Flash rate by grade: ${s.grades.map(g => `${g.grade}, ${g.flashed} of ${g.tried}`).join('; ')}` })));
}

function averageTries(s) {
    const text = (g) => (g.tries === null ? '–' : String(Math.round(g.tries * 10) / 10));
    return section('Tries to Send', panel(null, 'The average for climbs you sent, counting every day you tried them.',
        rowChart(s.grades.map(g => ({ label: g.grade, parts: [g.tries || 0], text: text(g) })),
            { label: `Average tries to send, by grade: ${s.grades.map(g => `${g.grade}, ${text(g)}`).join('; ')}` })));
}

function climbingDays({ log, month }, today, actions) {
    const { blanks, days, climbed } = calendar(log.sessions, month);
    const first = log.sessions.reduce((a, s) => (s.date < a ? s.date : a), today).slice(0, 7);
    const turn = (by, label, path, disabled) => h('button', {
        type: 'button', class: 'calendar__turn', 'aria-label': label, disabled, onClick: () => actions.setMonth(addMonths(month, by)),
    }, icon(path));
    return section('Climbing Days', h('div', { class: 'stats__panel' },
        h('div', { class: 'calendar__head' },
            turn(-1, 'Month before', 'M15 18l-6-6 6-6', month <= first),
            h('p', { class: 'stats__headline' }, monthName(`${month}-01`)),
            turn(1, 'Month after', 'M9 18l6-6-6-6', month >= today.slice(0, 7))),
        h('p', { class: 'stats__text calendar__count' }, climbed ? `${count(climbed, 'day')} on the wall` : 'No climbing this month'),
        h('div', { class: 'calendar' },
            ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => h('span', { class: 'calendar__weekday', 'aria-hidden': 'true' }, d)),
            Array.from({ length: blanks }, () => h('span')),
            days.map(d => {
                const look = ['calendar__day', 'mono', d.date === today && 'calendar__day--today', d.sessionId && 'calendar__day--on'];
                return d.sessionId
                    ? h('button', { type: 'button', class: look, 'aria-label': `Open ${formatLongDate(d.date, today)}`, onClick: () => actions.openSession(d.sessionId) }, d.day)
                    : h('span', { class: look }, d.day);
            }))));
}

function monthByMonth(s) {
    const busiest = s.months.reduce((a, b) => (b.sends >= a.sends ? b : a));
    return section('Month by Month', panel(`Busiest: ${monthName(`${busiest.month}-01`)}, ${count(busiest.sends, 'send')}`, null,
        columnChart(s.months.map(m => ({ label: m.label, value: m.sends, text: m.sends ? String(m.sends) : '' })),
            { label: `Sends per month: ${s.months.map(m => `${monthName(`${m.month}-01`)}, ${m.sends}`).join('; ')}` })));
}

function recentClimbs(s, today, actions) {
    return section('Recent Climbs',
        s.recent.length
            ? h('div', { class: 'card' }, s.recent.map(c => climbRow(c, () => actions.openSession(c.sessionId))))
            : h('p', { class: 'empty' }, 'Nothing logged in this period.'),
        h('button', { type: 'button', class: 'link-btn home__view-all', onClick: actions.viewAll }, 'View Full Log'));
}

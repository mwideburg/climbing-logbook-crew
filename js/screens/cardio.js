// Cardio: how steady you've been, weekly totals, and every hike, run and ride.
//
// data: {
//   today,
//   syncLink (runs the shortcut on an iPhone; null on anything else),
//   cardio: { workouts (newest first, null while loading), settings, measure ('miles' | 'time'),
//             shown (how many of the list), missing (add-cardio.sql hasn't been run), error }
// }
// actions: { back(), syncing() (the shortcut was started), setup(), open(workoutId), setMeasure(key), showMore(), retry() }

import { h } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { loadError } from '../components/load-error.js';
import { columnChart } from '../components/charts.js';
import { formatShortDate } from '../logic/format.js';
import { ACTIVITIES, counts, overview, miles, milesText, feetText, timeText } from '../logic/cardio.js';

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function render(container, data, actions) {
    container.replaceChildren(
        topbar({ title: 'Cardio', onBack: actions.back }),
        h('div', { class: 'screen__body stats' }, content(data, actions)),
    );
}

function content({ cardio, today, syncLink }, actions) {
    if (cardio.missing) {
        return h('p', { class: 'empty' }, 'Cardio isn’t set up yet. CARDIO.md in your repository has the steps, starting with add-cardio.sql.');
    }
    if (!cardio.workouts) {
        return cardio.error ? loadError('Couldn’t load your cardio.', actions.retry) : h('p', { class: 'empty' }, 'Scanning…');
    }
    const setup = h('button', { type: 'button', class: 'btn btn--secondary', onClick: actions.setup }, 'Cardio Setup');
    // A link, not a button: only a real tap on a link opens another app reliably.
    const sync = cardio.settings.keyMadeAt && (syncLink
        ? h('a', { class: 'btn btn--primary btn--link', href: syncLink, onClick: actions.syncing }, 'Sync Cardio')
        : h('p', { class: 'stats__text' }, 'To bring in new workouts, open this page on your iPhone and tap Sync Cardio.'));
    if (!cardio.workouts.length) {
        return [h('p', { class: 'empty' }, cardio.settings.keyMadeAt ? 'No workouts yet. Sync to bring in your hikes, runs and rides.'
            : 'No workouts yet. Connect your phone in Cardio Setup, then record a hike, run or ride on your watch.'), sync, setup];
    }
    const o = overview(cardio.workouts, cardio.settings.weeklyDays, today);
    return [sync, thisWeek(o), perWeek(o, cardio.measure, actions), totals(o), list(cardio, o, today, actions), setup];
}

const section = (title, ...children) => h('section', { class: 'stats__section' }, h('h2', { class: 'section-title' }, title), ...children);

function thisWeek({ week, streak }) {
    const left = week.goal - week.active;
    return h('section', { class: 'stats__section' },
        h('p', { class: 'stats__hero' }, String(week.active), h('span', { class: 'stats__over' }, ' of '), plural(week.goal, 'day')),
        h('p', { class: 'stats__text' }, left > 0 ? `${plural(left, 'more day')} to reach this week’s goal.`
            : 'You’ve reached this week’s goal.'),
        h('div', { class: 'week', role: 'img', 'aria-label': `Active on ${week.days.filter(d => d.active).map(d => WEEKDAYS[week.days.indexOf(d)]).join(', ') || 'no day yet'}` },
            week.days.map((d, i) => h('span', { class: ['week__day', d.active && 'week__day--on', d.future && 'week__day--future'] }, WEEKDAYS[i][0]))),
        h('div', { class: 'stats__tiles' },
            tile(miles(week.meters).toFixed(1), 'Miles'), tile((week.seconds / 3600).toFixed(1), 'Hours'), tile(String(streak), 'Week streak')));
}

const tile = (value, label) => h('div', { class: 'stats__tile' }, h('span', { class: 'stats__number mono' }, value), h('span', { class: 'stats__label' }, label));

function perWeek({ weeks }, measure, actions) {
    const inMiles = measure === 'miles';
    const value = (w) => (inMiles ? miles(w.meters) : w.seconds / 3600);
    const text = (w) => { const n = value(w); return n ? (n < 10 ? n.toFixed(1) : String(Math.round(n))) : ''; };
    let shown = '';
    return section('By Week',
        h('div', { class: 'segmented segmented--2', role: 'group', 'aria-label': 'Measure' }, [['miles', 'Miles'], ['time', 'Hours']].map(([key, label]) => h('button', {
            type: 'button', class: ['segmented__btn', key === measure && 'segmented__btn--on'], 'aria-pressed': key === measure ? 'true' : 'false',
            onClick: () => { if (key !== measure) actions.setMeasure(key); },
        }, label))),
        h('div', { class: 'stats__panel' }, columnChart(weeks.map(w => {
            const month = formatShortDate(w.start, w.start).slice(0, 3), label = month === shown ? '' : month;
            shown = month;
            return { label, value: value(w), text: text(w) };
        }), { label: `${inMiles ? 'Miles' : 'Hours'} per week: ${weeks.map(w => `week of ${formatShortDate(w.start, w.start)}, ${text(w) || 0}`).join('; ')}` })));
}

function totals(o) {
    return section('By Activity', h('div', { class: 'card' }, o.totals.map(t => h('div', { class: 'workout-row workout-row--still' },
        h('span', { class: ['workout-row__marker', `workout-row__marker--${t.activity}`] }),
        h('span', { class: 'workout-row__text' },
            h('span', { class: 'workout-row__name' }, ACTIVITIES[t.activity].plural),
            h('span', { class: 'workout-row__detail' }, `${timeText(t.seconds)} · ${feetText(t.climbMeters)} up`)),
        h('span', { class: 'workout-row__side mono' }, `${t.count}×`, h('span', { class: 'workout-row__detail' }, milesText(t.meters)))))));
}

function list({ workouts, shown }, o, today, actions) {
    return section('Every Workout', h('div', { class: 'card' }, workouts.slice(0, shown).map(w => {
        const out = !counts(w) ? 'Not counted' : o.copies.has(w.workoutId) ? 'Recorded twice, counted once' : null;
        return h('button', { type: 'button', class: ['workout-row', out && 'workout-row--out'], onClick: () => actions.open(w.workoutId) },
            h('span', { class: ['workout-row__marker', `workout-row__marker--${w.activity}`] }),
            h('span', { class: 'workout-row__text' },
                h('span', { class: 'workout-row__name' }, ACTIVITIES[w.activity].name),
                h('span', { class: 'workout-row__detail' }, out || [timeText(w.seconds), w.avgHr && `${w.avgHr} bpm`].filter(Boolean).join(' · '))),
            h('span', { class: 'workout-row__side mono' }, milesText(w.meters), h('span', { class: 'workout-row__detail' }, formatShortDate(w.date, today))));
    })),
    workouts.length > shown && h('button', { type: 'button', class: 'link-btn home__view-all', onClick: actions.showMore }, 'Show More'));
}

// One hike, run or ride: heart rate and zones first, then the numbers and the route.
//
// data: { today, workout: { workoutId, item (with heart and route, null while loading), busy, error, notFound }, settings }
// actions: { back(), setup(), setActivity(key), setCounted(on), retry() }

import { h } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { loadError } from '../components/load-error.js';
import { rowChart } from '../components/charts.js';
import { heartChart, routeChart } from '../components/cardio-charts.js';
import { formatLongDate } from '../logic/format.js';
import { ACTIVITIES, ZONES, maxHeartRate, zoneSeconds, milesText, feetText, timeText, speed } from '../logic/cardio.js';

export function render(container, data, actions) {
    const { item } = data.workout;
    container.replaceChildren(
        topbar({ title: item ? ACTIVITIES[item.activity].name : 'Workout', onBack: actions.back }),
        h('div', { class: 'screen__body stats' }, content(data, actions)),
    );
}

const section = (title, ...children) => h('section', { class: 'stats__section' }, h('h2', { class: 'section-title' }, title), ...children);
const tile = (value, label) => h('div', { class: 'stats__tile' }, h('span', { class: 'stats__number mono' }, value), h('span', { class: 'stats__label' }, label));

function content({ today, workout, settings }, actions) {
    const { item: w } = workout;
    if (!w) {
        if (workout.notFound) return h('p', { class: 'empty' }, 'This workout isn’t in your log.');
        return workout.error ? loadError('Couldn’t load this workout.', actions.retry) : h('p', { class: 'empty' }, 'Scanning…');
    }
    const pace = speed(w);
    return [
        h('section', { class: 'stats__section' },
            h('p', { class: 'stats__text' }, [formatLongDate(w.date, today), w.indoor && 'Indoors', w.source].filter(Boolean).join(' · ')),
            h('div', { class: 'stats__tiles stats__tiles--two' },
                tile(milesText(w.meters), 'Distance'), tile(timeText(w.seconds), 'Time'), tile(pace.text, pace.label), tile(feetText(w.climbMeters), 'Climbed'))),
        heartRate(w, maxHeartRate(settings, today), actions),
        w.route && section('Route', h('div', { class: 'stats__panel' }, routeChart(w.route),
            h('p', { class: 'stats__text' }, 'North is up. The ring is where you started. No map service is used, so nobody else sees where you went.'))),
        details(workout, actions),
    ];
}

function heartRate(w, max, actions) {
    if (!w.heart) {
        return section('Heart Rate', w.avgHr ? h('div', { class: 'stats__tiles stats__tiles--two' }, tile(w.avgHr, 'Average bpm'), tile(w.maxHr ?? '–', 'Highest bpm')) : null,
            h('p', { class: 'stats__text' }, w.avgHr ? 'Only the average was sent, so there’s no chart.' : 'No heart rate was recorded. It needs your watch or a chest strap.'));
    }
    const length = Math.max(w.heart.at(-1)[0], Math.round((Date.parse(w.endedAt) - Date.parse(w.startedAt)) / 1000));
    return section('Heart Rate',
        h('div', { class: 'stats__tiles stats__tiles--two' }, tile(w.avgHr ?? '–', 'Average bpm'), tile(w.maxHr ?? '–', 'Highest bpm')),
        h('div', { class: 'stats__panel' }, heartChart({ heart: w.heart, seconds: length, max: max?.bpm ?? null })),
        max ? zones(w, length, max) : h('p', { class: 'stats__text' }, 'Add your birth year to see heart rate zones.'),
        max && w.maxHr > max.bpm && h('p', { class: 'stats__text' },
            `You reached ${w.maxHr} here, above the ${max.estimated ? 'estimated ' : ''}max of ${max.bpm}. If that reading looks right, set your max to ${w.maxHr}.`),
        (!max || max.estimated || w.maxHr > max.bpm) && h('button', { type: 'button', class: 'link-btn home__view-all', onClick: actions.setup }, max ? 'Change Max Heart Rate' : 'Cardio Setup'));
}

function zones(w, length, max) {
    const seconds = zoneSeconds(w.heart, length, max.bpm);
    const from = (i) => Math.round(ZONES[i].from * max.bpm);
    const rows = ZONES.map((z, i) => ({ zone: z, i })).reverse();
    return h('div', { class: 'stats__panel' },
        h('p', { class: 'stats__headline' }, 'Time in each zone'),
        rowChart(rows.map(({ i }) => ({ label: `Z${i + 1}`, parts: [seconds[i + 1]], text: seconds[i + 1] ? timeText(seconds[i + 1]) : '–' })),
            { track: true, max: Math.max(1, ...seconds.slice(1)), label: `Time in each zone: ${rows.map(({ zone, i }) => `${zone.name}, ${timeText(seconds[i + 1])}`).join('; ')}` }),
        h('p', { class: 'stats__text' }, rows.map(({ zone, i }) => `Z${i + 1} ${zone.name} ${from(i)}+`).join(' · ')),
        h('p', { class: 'stats__text' }, max.estimated ? `Based on a max of ${max.bpm}, estimated from your age. It can be off by 10 or more.` : `Based on your max of ${max.bpm}.`));
}

function details({ item: w, busy }, actions) {
    return section('This Workout',
        h('div', { class: 'field' },
            h('label', { class: 'field__label', for: 'workout-activity' }, 'Activity'),
            h('select', { id: 'workout-activity', class: 'field__select', disabled: busy, onChange: (e) => actions.setActivity(e.target.value) },
                Object.entries(ACTIVITIES).map(([key, { name }]) => h('option', { value: key, selected: key === w.activity }, name)))),
        ACTIVITIES[w.activity].counts
            ? h('button', { type: 'button', class: 'btn btn--secondary', disabled: busy, onClick: () => actions.setCounted(!w.counted) },
                w.counted ? 'Leave Out of Totals' : 'Count in Totals')
            : h('p', { class: 'stats__text' }, `${ACTIVITIES[w.activity].plural === 'Other' ? 'Other workouts don’t' : 'Walks don’t'} count toward your goal or totals. If this was a hike, run or ride, change it above and it will.`));
}

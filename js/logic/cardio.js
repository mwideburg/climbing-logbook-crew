// The numbers on the Cardio screens. Plain functions, no page access (architecture rule 2).
//
// A workout: { workoutId, activity, counted, date, startedAt, endedAt (ISO), seconds, meters, climbMeters,
//   avgHr, maxHr, indoor, source, heart ([[seconds, bpm]] or null), route ([[lat, lon, meters high, seconds]] or null) }.
//   A list has hasHeart instead of heart and route.

import { addDays, weekOf } from './stats.js';

export const ACTIVITIES = {
    hike: { name: 'Hike', plural: 'Hikes', counts: true },
    run: { name: 'Run', plural: 'Runs', counts: true },
    mtb: { name: 'Mountain Bike', plural: 'Mountain Biking', counts: true },
    ride: { name: 'Bike Ride', plural: 'Bike Rides', counts: true },
    // Kept, but left out of the goal and totals until they're changed to one of the above.
    walk: { name: 'Walk', plural: 'Walks', counts: false },
    other: { name: 'Other', plural: 'Other', counts: false },
};
/** Whether a workout is part of the goal and totals. */
export const counts = (w) => w.counted && ACTIVITIES[w.activity].counts;
/** Zones as parts of your max heart rate. */
export const ZONES = [
    { name: 'Warm Up', from: 0.5 }, { name: 'Easy', from: 0.6 }, { name: 'Steady', from: 0.7 }, { name: 'Hard', from: 0.8 }, { name: 'Max', from: 0.9 },
];
const LONGEST_GAP = 60;   // seconds without a reading before the time stops counting

// ---- Text ----

export const miles = (meters) => meters / 1609.344;
export const milesText = (meters) => (meters === null ? '–' : `${miles(meters).toFixed(miles(meters) < 100 ? 1 : 0)} mi`);
export const feetText = (meters) => (meters === null ? '–' : `${Math.round(meters / 0.3048).toLocaleString('en-US')} ft`);

/** 5400 -> '1h 30m', 2700 -> '45 min', 40 -> '40 sec'. */
export function timeText(seconds) {
    if (seconds < 60) return `${Math.round(seconds)} sec`;
    const minutes = Math.round(seconds / 60);
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

/** Miles per hour on a bike, minutes per mile on foot: { label, text }. */
export function speed({ activity, meters, seconds }) {
    const bike = activity === 'mtb' || activity === 'ride';
    const label = bike ? 'Speed' : 'Pace';
    if (!meters || miles(meters) < 0.05) return { label, text: '–' };
    if (bike) return { label, text: `${(miles(meters) / (seconds / 3600)).toFixed(1)} mph` };
    const pace = Math.round(seconds / miles(meters));
    return { label, text: `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')} /mi` };
}

// ---- Syncing ----

/** The shortcut's name on the iPhone. CARDIO.md tells people to call it exactly this. */
export const SHORTCUT = 'Sync Cardio';

/**
 * The link that runs the shortcut, which has Health Auto Export send new workouts. returnTo is opened
 * when it's done; leave it out for the Home Screen app, because iOS would open it in Safari instead.
 */
export function syncLink(returnTo) {
    const name = encodeURIComponent(SHORTCUT);
    return returnTo ? `shortcuts://x-callback-url/run-shortcut?name=${name}&x-success=${encodeURIComponent(returnTo)}` : `shortcuts://run-shortcut?name=${name}`;
}

// ---- Heart rate ----

/** { bpm, estimated }, or null without a max or a birth year. The estimate is 208 - 0.7 x age (Tanaka, 2001). */
export function maxHeartRate(settings, today) {
    if (settings?.maxHr) return { bpm: settings.maxHr, estimated: false };
    if (!settings?.birthYear) return null;
    return { bpm: Math.round(208 - 0.7 * (Number(today.slice(0, 4)) - settings.birthYear)), estimated: true };
}

/** The zone a heart rate is in, 1-5, or 0 below them. */
export const zoneOf = (bpm, max) => ZONES.filter(z => bpm >= Math.round(z.from * max)).length;

/** Seconds in each zone: [below, zone 1, ... zone 5]. A reading counts until the next one, or a minute at most. */
export function zoneSeconds(heart, length, max) {
    const seconds = [0, 0, 0, 0, 0, 0];
    heart.forEach(([at, bpm], i) => {
        const next = heart[i + 1]?.[0] ?? length;
        seconds[zoneOf(bpm, max)] += Math.max(0, Math.min(next - at, LONGEST_GAP));
    });
    return seconds;
}

/** The readings in unbroken stretches, so the chart has no line across a gap. */
export function stretches(heart) {
    const parts = [];
    heart.forEach((point, i) => {
        if (!i || point[0] - heart[i - 1][0] > LONGEST_GAP * 2) parts.push([]);
        parts.at(-1).push(point);
    });
    return parts;
}

// ---- Totals ----

const before = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byTime = (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || before(a.workoutId, b.workoutId);

/**
 * The same workout recorded by two apps: overlapping for more than half of the shorter one. The one with
 * heart rate is kept, then the longer one. Returns the IDs of the others.
 */
export function copies(workouts) {
    const better = (a, b) => (b.hasHeart - a.hasHeart) || b.seconds - a.seconds || before(a.workoutId, b.workoutId);
    const kept = [], extra = new Set();
    for (const w of workouts.filter(counts).sort(better)) {
        const from = Date.parse(w.startedAt), to = Date.parse(w.endedAt);
        const overlaps = kept.some(k => Math.min(to, k.to) - Math.max(from, k.from) > Math.min(to - from, k.to - k.from) / 2);
        if (overlaps) extra.add(w.workoutId);
        else kept.push({ from, to });
    }
    return extra;
}

const sum = (list, what) => list.reduce((n, w) => n + (w[what] || 0), 0);

/**
 * Everything on the Cardio screen: {
 *   week: { days: [{ date, active, future }] Sunday to Saturday, active, goal, miles and seconds },
 *   streak (weeks in a row that reached the goal; this week counts once it has),
 *   weeks: the last twelve, [{ start, meters, seconds, active }],
 *   totals: [{ activity, count, meters, seconds, climbMeters }], most often first,
 *   copies: IDs left out as recorded twice }.
 */
export function overview(workouts, goal, today) {
    const twice = copies(workouts);
    const counted = workouts.filter(w => counts(w) && !twice.has(w.workoutId) && w.date <= today);
    const inWeek = (start) => counted.filter(w => w.date >= start && w.date <= addDays(start, 6));
    const activeDays = (list) => new Set(list.map(w => w.date)).size;
    const thisWeek = weekOf(today), current = inWeek(thisWeek);

    const first = counted.reduce((a, w) => (w.date < a ? w.date : a), today);
    let streak = activeDays(current) >= goal ? 1 : 0;
    for (let start = addDays(thisWeek, -7); addDays(start, 6) >= first && activeDays(inWeek(start)) >= goal; start = addDays(start, -7)) streak++;

    return {
        week: {
            days: Array.from({ length: 7 }, (_, i) => addDays(thisWeek, i))
                .map(date => ({ date, active: current.some(w => w.date === date), future: date > today })),
            active: activeDays(current), goal, meters: sum(current, 'meters'), seconds: sum(current, 'seconds'),
        },
        streak,
        weeks: Array.from({ length: 12 }, (_, i) => addDays(thisWeek, (i - 11) * 7)).map(start => {
            const list = inWeek(start);
            return { start, meters: sum(list, 'meters'), seconds: sum(list, 'seconds'), active: activeDays(list) };
        }),
        totals: Object.keys(ACTIVITIES).map(activity => {
            const list = counted.filter(w => w.activity === activity);
            return { activity, count: list.length, meters: sum(list, 'meters'), seconds: sum(list, 'seconds'), climbMeters: sum(list, 'climbMeters') };
        }).filter(t => t.count).sort((a, b) => b.count - a.count),
        copies: twice,
    };
}

/** Newest first. */
export const newestFirst = (workouts) => [...workouts].sort((a, b) => byTime(b, a));

/** The route as points in a box, north up and in proportion: [[x, y], ...]. */
export function drawn(route, width, height) {
    const squeeze = Math.cos(route[0][0] * Math.PI / 180);   // a degree east is shorter away from the equator
    const xs = route.map(p => p[1] * squeeze), ys = route.map(p => -p[0]);
    const left = Math.min(...xs), top = Math.min(...ys), wide = Math.max(...xs) - left, high = Math.max(...ys) - top;
    const scale = Math.min(width / (wide || 1e-9), height / (high || 1e-9));
    const round = (n) => Math.round(n * 10) / 10;
    return route.map((_, i) => [round((xs[i] - left) * scale + (width - wide * scale) / 2), round((ys[i] - top) * scale + (height - high * scale) / 2)]);
}

/** What's wrong with the numbers typed in Setup, or null. */
export function settingsProblem({ birthYear, maxHr }, today) {
    const year = Number(today.slice(0, 4));
    if (birthYear !== null && !(Number.isInteger(birthYear) && birthYear >= year - 100 && birthYear <= year - 10)) return 'Check your birth year.';
    if (maxHr !== null && !(Number.isInteger(maxHr) && maxHr >= 100 && maxHr <= 250)) return 'Max heart rate should be between 100 and 250.';
    return null;
}

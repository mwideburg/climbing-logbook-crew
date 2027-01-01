// The numbers on the Stats screen. Plain functions, no page access (architecture rule 2).
//
// log: { sessions: [{ sessionId, date, location }], climbs: [{ climbId, sessionId, date, location,
//   boulderName, grade, gradeEstimated, tagColor, board, boardAngle, sendStatus, attempts, isRepeat }] },
//   climbing only.
//
// A climb tried on several days is several rows. "Sends" counts rows. Flash rate, tries and the next
// grade count each climb once, over every day it was tried (see boulders).

import { GRADES } from './grades.js';

export const PERIODS = [
    { key: 'all', label: 'All' },
    { key: 'year', label: 'Year' },
    { key: '3m', label: '90 Days' },
    { key: '30d', label: '30 Days' },
];

/** This many different sends make a grade yours. */
export const SOLID = 3;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 24 * 60 * 60 * 1000;
const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);   // UTC, so clock changes can't shift a day
const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso, n) => toIso(utc(iso) + n * DAY);
export const gradeNumber = (grade) => GRADES.indexOf(grade);
export const sent = (c) => c.sendStatus === 'Flash' || c.sendStatus === 'Send';
/** The first day of a day's week, a Sunday. */
export const weekOf = (iso) => addDays(iso, -new Date(utc(iso)).getUTCDay());
const byGrade = (a, b) => gradeNumber(b.grade) - gradeNumber(a.grade);

/** '2026-12' and -1 -> '2026-11'. */
export function addMonths(month, n) {
    const [y, m] = month.split('-').map(Number);
    const total = y * 12 + m - 1 + n;
    return `${Math.floor(total / 12)}-${String(total % 12 + 1).padStart(2, '0')}`;
}

/** The first day of a period, or null for all time. */
export function periodStart(period, today) {
    if (period === 'year') return `${today.slice(0, 4)}-01-01`;
    if (period === '3m') return addDays(today, -89);
    if (period === '30d') return addDays(today, -29);
    return null;
}

/** The same climb on another day: same name, on the same board and angle, or at the same gym. An unnamed one is only itself. */
function climbKey(c) {
    if (/^Unnamed( V\d+)?$/.test(c.boulderName)) return c.climbId;
    return [c.boulderName.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' '), c.board || c.location, c.board ? c.boardAngle : ''].join('|');
}

const before = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** IDs are a letter and a number, so the longer one is the later one. */
const byId = (a, b) => a.length - b.length || before(a, b);
/** Oldest first. The ID settles ties, so the order they arrived in never matters. */
const inOrder = (climbs) => [...climbs].sort((a, b) => before(a.date, b.date) || byId(a.climbId, b.climbId));

/**
 * Each different climb once: { climb (the row it was first sent in, or else the last try), date, sent,
 * flashed, tries (up to and including the first send) }. Repeats are left out: a climb with only
 * those was first sent before the log began, so how it went isn't known.
 */
export function boulders(climbs) {
    const found = new Map();
    for (const c of inOrder(climbs)) {
        if (c.isRepeat) continue;
        const key = climbKey(c);
        const b = found.get(key) || { tries: 0, sent: false, flashed: false };
        if (b.sent) continue;
        found.set(key, { climb: c, date: c.date, sent: sent(c), flashed: c.sendStatus === 'Flash' && b.tries === 0, tries: b.tries + (c.attempts || 1) });
    }
    return [...found.values()];
}

/** The hardest grade among sends: { grade, estimated (true when only color tags say so) }, or null. */
export function hardest(climbs) {
    const best = climbs.filter(sent).sort(byGrade);
    if (!best.length) return null;
    const { grade } = best[0];
    return { grade, estimated: best.filter(c => c.grade === grade).every(c => c.gradeEstimated) };
}

/** Sends per week, Sunday to Saturday, up to this week: [{ start, count, climbed, label }]. The label is the month, on its first week. */
function perWeek(climbs, dates, today, count) {
    const thisWeek = weekOf(today);
    let shown = '';
    return Array.from({ length: count }, (_, i) => {
        const start = addDays(thisWeek, (i - count + 1) * 7), end = addDays(start, 6);
        const within = (d) => d >= start && d <= end;
        const month = MONTHS[Number(start.slice(5, 7)) - 1];
        const label = month === shown ? '' : month;
        shown = month;
        return { start, label, count: climbs.filter(c => sent(c) && within(c.date)).length, climbed: dates.some(within) };
    });
}

/** Up to twelve months, from the first one climbed in: [{ month, label, sends, hardest }]. */
function perMonth(climbs, dates, today) {
    const last = today.slice(0, 7);
    const first = dates.length ? dates.reduce((a, b) => (a < b ? a : b)).slice(0, 7) : last;
    const months = [last];
    while (months[0] > first && months.length < 12) months.unshift(addMonths(months[0], -1));
    return months.map(month => {
        const sends = climbs.filter(c => sent(c) && c.date.startsWith(month));
        return { month, label: MONTHS[Number(month.slice(5)) - 1], sends: sends.length, hardest: hardest(sends) };
    });
}

/**
 * One line for each grade from the hardest tried down to the easiest, gaps included:
 * { grade, sends, estimated (how many of those sends come from a color tag), tried, flashed, sentOnce,
 *   flashRate (0-1), tries (the average to send it) }. The last two are null without anything to go on.
 */
function perGrade(climbs, tried) {
    const numbers = climbs.map(c => gradeNumber(c.grade));
    if (!numbers.length) return [];
    const top = Math.max(...numbers), low = Math.min(...numbers);
    return GRADES.slice(low, top + 1).reverse().map(grade => {
        const sends = climbs.filter(c => sent(c) && c.grade === grade);
        const here = tried.filter(b => b.climb.grade === grade), done = here.filter(b => b.sent);
        return {
            grade, sends: sends.length, estimated: sends.filter(c => c.gradeEstimated).length,
            tried: here.length, flashed: here.filter(b => b.flashed).length, sentOnce: done.length,
            flashRate: here.length ? here.filter(b => b.flashed).length / here.length : null,
            tries: done.length ? done.reduce((n, b) => n + b.tries, 0) / done.length : null,
        };
    });
}

/**
 * The next grade to break into, from the whole log: one above the hardest grade with SOLID different
 * sends, or while there's no such grade, the one closest to it. { solid (grade or null), grade, sent, open (climbs tried but not
 * sent) }, or null before the first send and at the top of the scale.
 */
export function nextGrade(climbs) {
    const all = boulders(climbs), done = all.filter(b => b.sent);
    const howMany = (g) => done.filter(b => b.climb.grade === g).length;
    const solid = GRADES.findLast(g => howMany(g) >= SOLID) || null;
    if (!done.length) return null;
    const grade = solid ? GRADES[gradeNumber(solid) + 1] : GRADES.reduce((a, g) => (howMany(g) >= howMany(a) ? g : a));
    if (!grade) return null;
    return {
        solid, grade,
        sent: howMany(grade),
        open: all.filter(b => !b.sent && b.climb.grade === grade).map(b => ({ ...b.climb, tries: b.tries })).reverse(),
    };
}

/** 'Most of your sends are V3', 'Most of your sends are V2 and V3', or '' without a clear answer. */
export function mostSends(grades) {
    const total = grades.reduce((n, g) => n + g.sends, 0);
    if (!total) return '';
    const [first, second] = [...grades].sort((a, b) => b.sends - a.sends);
    if (first.sends > total / 2) return `Most of your sends are ${first.grade}`;
    if (first.sends + (second?.sends || 0) <= total / 2) return 'Your sends are spread across the grades';
    return `Most of your sends are ${[first, second].sort((a, b) => gradeNumber(a.grade) - gradeNumber(b.grade)).map(g => g.grade).join(' and ')}`;
}

/** Everything on the screen that follows the chosen period. */
export function stats(log, period, today) {
    const start = periodStart(period, today);
    const inPeriod = (x) => (!start || x.date >= start) && x.date <= today;
    const climbs = inOrder(log.climbs.filter(inPeriod)), sessions = log.sessions.filter(inPeriod);
    const dates = [...new Set(sessions.map(s => s.date))];
    const sends = climbs.filter(sent);
    // Each climb once: the first send at the hardest grade it was logged with.
    const top = new Map();
    for (const c of sends) {
        const old = top.get(climbKey(c));
        if (!old || byGrade(c, old) < 0) top.set(climbKey(c), c);
    }
    // Every week the period touches, so none of its sends is missing; at most twelve for a year or more.
    const touched = start ? (utc(weekOf(today)) - utc(weekOf(start))) / (7 * DAY) + 1 : 12;
    const weeks = perWeek(climbs, dates, today, period === 'year' ? Math.min(touched, 12) : touched);
    return {
        sends: sends.length, days: dates.length, sessions: sessions.length,
        flashes: climbs.filter(c => c.sendStatus === 'Flash').length,
        hardest: hardest(climbs),
        weeks, weeksClimbed: weeks.filter(w => w.climbed).length,
        top: inOrder([...top.values()]).reverse().sort((a, b) => byGrade(a, b) || (b.sendStatus === 'Flash') - (a.sendStatus === 'Flash')).slice(0, 10),
        // A climb counts in the period it was sent in, with the tries it took before that.
        grades: perGrade(climbs, boulders(log.climbs).filter(inPeriod)),
        months: perMonth(climbs, dates, today),
        recent: [...climbs].reverse().slice(0, 5),
        estimated: sends.some(c => c.gradeEstimated),
    };
}

/** A month's calendar: { blanks (days before the 1st, from Sunday), days: [{ date, day, sessionId (the last session that day) or null }], climbed }. */
export function calendar(sessions, month) {
    const [y, m] = month.split('-').map(Number);
    const byDate = new Map([...sessions].sort((a, b) => byId(a.sessionId, b.sessionId)).map(s => [s.date, s.sessionId]));
    const days = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
        const date = `${month}-${String(i + 1).padStart(2, '0')}`;
        return { date, day: i + 1, sessionId: byDate.get(date) || null };
    });
    return { blanks: new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), days, climbed: days.filter(d => d.sessionId).length };
}

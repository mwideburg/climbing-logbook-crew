// Turns a Boardsesh logbook into climbs for this one, and finds what's new.
// Plain functions, no page access (architecture rule 2).
//
// A "tick" is Boardsesh's word for a logged climb. Its fields are described at
// https://docs.boardsesh.com/en/developers.

import { GRADES } from './grades.js';
import { MAX_ANGLE } from './climb-rules.js';
import { localToday } from './format.js';

const BOARD_NAMES = { kilter: 'Kilter', tension: 'Tension', decoy: 'Decoy', soill: 'So iLL', moonboard: 'MoonBoard' };
const RESULTS = { flash: 'Flash', send: 'Send' };   // anything else is an attempt, as Boardsesh asks

const isSent = (climb) => climb.sendStatus === 'Flash' || climb.sendStatus === 'Send';
const vGrade = (grade) => (GRADES.includes(`V${grade?.v}`) ? `V${grade.v}` : '');

/** Which climb it is: the same name on another board, or at another angle, is another climb. */
const climbKey = (c) => [c.board, c.boardAngle, c.boulderName.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')].join('|');

/** For sorting text. Ties always need a second key, or the result would depend on the order things arrived in. */
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Days between two 'YYYY-MM-DD' dates. */
const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/** A tick as a climb of this logbook, or null when the logbook has no place for it (another board, no name). */
export function climbFromTick(tick) {
    const board = BOARD_NAMES[tick.climb.board.type];
    if (!board || !tick.climb.name?.trim() || !(tick.angle >= 0 && tick.angle <= MAX_ANGLE)) return null;
    const own = vGrade(tick.grade);
    const grade = vGrade(tick.climb.grade) || own;   // everyone's grade first, so grades stay comparable
    const sendStatus = RESULTS[tick.status] || 'Attempt';
    const notes = [
        tick.comment?.trim(),
        own && own !== grade && `My grade: ${own}`,
        tick.mirrored && 'Mirrored',
    ].filter(Boolean).join('\n');
    return {
        externalId: tick.id,
        externalUpdatedAt: tick.updatedAt,
        climbedAt: tick.climbedAt,
        date: localToday(new Date(tick.climbedAt)),
        boulderName: tick.climb.name.trim().slice(0, 200),
        board,
        boardAngle: tick.angle,
        grade,
        sendStatus,
        attempts: sendStatus === 'Flash' ? 1 : Math.min(Math.max(tick.attempts, 1), 999),
        isRepeat: false,
        effort: '',
        notes: notes || null,
    };
}

/** What Boardsesh changed about a climb that's already here, or null. "Gave Up" is this logbook's word for an attempt. */
function changeTo(old, climb) {
    if (Date.parse(climb.externalUpdatedAt) <= Date.parse(old.externalUpdatedAt)) return null;
    const next = { sendStatus: climb.sendStatus, attempts: climb.attempts, boardAngle: climb.boardAngle };
    if (old.isRepeat && next.sendStatus === 'Flash') next.sendStatus = 'Send';
    if (old.sendStatus === 'Gave Up' && next.sendStatus === 'Attempt') next.sendStatus = 'Gave Up';
    const same = Object.keys(next).every(key => next[key] === old[key]);
    return same ? null : { climbId: old.climbId, boulderName: old.boulderName, board: old.board, old, next,
                           externalUpdatedAt: climb.externalUpdatedAt };
}

/**
 * Compares Boardsesh's ticks with the board climbs in the logbook.
 * logged: [{ climbId, boulderName, board, boardAngle, sendStatus, attempts, isRepeat, externalId, externalUpdatedAt, date, location }]
 * locations: the active gyms.
 * -> { groups: new climbs by day and board, newest first: [{ key, date, board, gym, on, climbs }],
 *      links: climbs that were logged by hand and are the same: [{ climbId, externalId, externalUpdatedAt }],
 *      changes: see changeTo(), known: how many were here already, leftOut: how many have no place here }
 */
export function compare(ticks, logged, locations) {
    const climbs = ticks.map(climbFromTick);
    const byId = new Map(logged.filter(c => c.externalId).map(c => [c.externalId, c]));
    const byHand = logged.filter(c => !c.externalId).sort((a, b) => order(a.date, b.date) || order(a.climbId, b.climbId));
    const links = [], changes = [], fresh = [];
    let known = 0;

    const incoming = climbs.filter(Boolean)
        .sort((a, b) => Date.parse(a.climbedAt) - Date.parse(b.climbedAt) || order(a.externalId, b.externalId));

    // Logged by hand: the same climb with the same outcome. A day off is fine, as near midnight or a
    // date typed later, but only for what has no match on the day itself. Each one matches a single
    // tick, so a second go that day is still new.
    const twins = new Map();
    for (const apart of [0, 1]) {
        for (const climb of incoming) {
            if (byId.has(climb.externalId) || twins.has(climb)) continue;
            const twin = byHand.find(c => climbKey(c) === climbKey(climb) && isSent(c) === isSent(climb) && daysApart(c.date, climb.date) === apart);
            if (!twin) continue;
            byHand.splice(byHand.indexOf(twin), 1);
            twins.set(climb, twin);
        }
    }

    for (const climb of incoming) {
        const old = byId.get(climb.externalId);
        if (old) {
            known++;
            const change = changeTo(old, climb);
            if (change) changes.push(change);
            continue;
        }
        const twin = twins.get(climb);
        if (twin) {
            known++;
            links.push({ climbId: twin.climbId, externalId: climb.externalId, externalUpdatedAt: climb.externalUpdatedAt });
            continue;
        }
        fresh.push(climb);
    }

    // A climb sent before is a repeat, and a repeat can't be a flash.
    const sends = logged.filter(isSent).map(c => ({ key: climbKey(c), date: c.date }));
    for (const climb of fresh) {
        const key = climbKey(climb);
        if (!isSent(climb)) continue;
        if (sends.some(s => s.key === key && s.date <= climb.date)) Object.assign(climb, { isRepeat: true, sendStatus: 'Send' });
        sends.push({ key, date: climb.date });
    }

    const groups = new Map();
    for (const climb of fresh) {
        const key = `${climb.date}|${climb.board}`;
        if (!groups.has(key)) {
            groups.set(key, { key, date: climb.date, board: climb.board, gym: usualGym(climb.board, logged, locations), on: true, climbs: [] });
        }
        groups.get(key).climbs.push(climb);
    }
    return {
        groups: [...groups.values()].sort((a, b) => (a.key < b.key ? 1 : -1)),
        links, changes, known,
        leftOut: climbs.filter(c => !c).length,
    };
}

/** Where that board was climbed last, or ''. */
function usualGym(board, logged, locations) {
    const last = logged.filter(c => c.board === board && locations.includes(c.location))
        .sort((a, b) => order(b.date, a.date) || order(b.climbId, a.climbId))[0];
    return last?.location || '';
}

/** The groups after choosing a gym for one. Others of that board without a gym get it too. */
export function withGym(groups, key, gym) {
    const { board } = groups.find(g => g.key === key);
    return groups.map(g => (g.key === key || (g.board === board && !g.gym) ? { ...g, gym } : g));
}

/** What still has to be chosen before saving, or null. */
export function syncProblem(groups) {
    const chosen = groups.filter(g => g.on);
    if (chosen.some(g => !g.gym)) return 'Choose the destination for each day';
    const bare = chosen.flatMap(g => g.climbs).find(c => !c.grade);
    return bare ? `Choose a grade for ${bare.boulderName}` : null;
}

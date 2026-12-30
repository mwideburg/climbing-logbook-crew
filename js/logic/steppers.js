// Training set logic: where the Reps and Weight steppers start, weight
// steps and typed weights, and the text shown for sets and exercises.
// Plain functions, no page access (architecture rule 2).
//
// Decided 2026-12-25/26: a new set starts from the previous set in this
// session; an exercise's first set starts from its last logged set (from an
// earlier session), or blank if it has none. Weight moves in 1 lb steps and
// can be typed (e.g. 32.5).

import { formatShortDate } from './format.js';

export const MAX_REPS = 999;
export const MAX_WEIGHT = 2000;
export const MIN_EDGE = 1;      // mm
export const MAX_EDGE = 30;
export const MAX_HANG = 30;     // seconds
export const DEFAULT_EDGE = 20;
export const DEFAULT_HANG = 10;
export const READY_CHOICES = [5, 10];   // seconds to get ready before a timed hang

const range = (from, to, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

// What the hangboard's wheels offer.
export const HANG_WEIGHTS = range(-150, 250);   // lb; negative = taken off
export const EDGES = range(5, MAX_EDGE, 5);
export const HANG_TIMES = range(0, MAX_HANG);
export const heldTimes = (goal) => range(0, goal);

/**
 * Exercises with "hangboard" in the name record weight added (or taken off, as a
 * negative number), edge size and hang time, and no reps.
 */
export const isHangExercise = (name) => /hangboard/i.test(name || '');

/** '20 mm · 10 s', or '20 mm · 7/10 s' for a failed hang. '–' for a value that wasn't recorded. */
export function hangText(set) {
    const held = set.completed === false ? `${set.heldSeconds ?? '–'}/` : '';
    return `${set.edgeMm ?? '–'} mm · ${held}${set.hangSeconds ?? '–'} s`;
}

/** Whole seconds left on a timer, counting 3, 2, 1 and then 0 when it's over. */
export const secondsLeft = (endsAt, now) => Math.max(0, Math.ceil((endsAt - now) / 1000));

/** Whole seconds held when a hang of `goal` seconds that ends at `endsAt` is stopped now. */
export const secondsHeld = (endsAt, goal, now) =>
    Math.min(goal, Math.max(0, Math.floor(goal - (endsAt - now) / 1000)));

/** What a logged set of this exercise is called: each hang is a rep. */
export const setNoun = (exercise) => (isHangExercise(exercise) ? 'rep' : 'set');

/**
 * The entry a new set of `exercise` starts with.
 * sessionSets: the sets on screen, oldest first; last: the exercise's last
 * set from an earlier session ({ reps, weight }) or null.
 * Returns { reps: number | null, weight: string } (weight is text, as typed).
 */
export function startingEntry(exercise, sessionSets, last) {
    const mine = sessionSets.filter(s => s.exercise === exercise);
    const from = mine.length ? mine[mine.length - 1] : last;
    const hang = isHangExercise(exercise)
        ? { edgeMm: from?.edgeMm ?? DEFAULT_EDGE, hangSeconds: from?.hangSeconds ?? DEFAULT_HANG }
        : {};
    if (!from) return { reps: null, weight: isHangExercise(exercise) ? '0' : '', ...hang };
    return { reps: from.reps ?? null, weight: formatWeight(from.weight), ...hang };
}

/** Reps after a +/- tap. From blank, + starts at 1. */
export function stepReps(reps, delta) {
    if (reps === null || reps === undefined) return delta > 0 ? 1 : null;
    return Math.min(MAX_REPS, Math.max(1, reps + delta));
}

/**
 * Typed weight text -> a number, or null when blank. NaN when it isn't a
 * weight (letters, negative, more than 2 decimals, over MAX_WEIGHT).
 * A comma counts as the decimal point.
 */
export function parseWeight(text, signed = false) {
    const t = String(text ?? '').trim().replace(',', '.');
    if (!t) return null;
    if (!(signed ? /^-?(\d+(\.\d{1,2})?|\.\d{1,2})$/ : /^(\d+(\.\d{1,2})?|\.\d{1,2})$/).test(t)) return NaN;
    const n = Number(t);
    return Math.abs(n) <= MAX_WEIGHT ? n : NaN;
}

/** Weight text after a +/- tap: 1 lb steps, never below 0. Blank (or unreadable) starts at 0. */
export function stepWeight(text, delta) {
    const n = parseWeight(text);
    const base = Number.isFinite(n) ? n : 0;
    const next = Math.min(MAX_WEIGHT, Math.max(0, Math.round((base + delta) * 100) / 100));
    return formatWeight(next);
}

/** 120 -> '120', 32.5 -> '32.5', null -> ''. Postgres numerics may arrive as strings. */
export function formatWeight(weight) {
    if (weight === null || weight === undefined || weight === '') return '';
    const n = Number(weight);
    return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '';
}

/** '12 reps' / '1 rep' / '– reps' (a row edited by hand may have no reps). */
export function repsText(reps) {
    if (reps === null || reps === undefined) return '– reps';
    return reps === 1 ? '1 rep' : `${reps} reps`;
}

/** '110 lb' / '– lb'. */
export function weightText(weight) {
    const w = formatWeight(weight);
    return w === '' ? '– lb' : `${w} lb`;
}

/** Hangboard weight: '+10 lb' added, '-10 lb' taken off, '0 lb' bodyweight. */
export function addedWeightText(weight) {
    return Number(weight) > 0 ? `+${weightText(weight)}` : weightText(weight);
}

const short = (v) => (v === null || v === undefined || v === '' ? '–' : formatWeight(v) || String(v));

/**
 * The collapsed card's summary: '2 × 5 @ 55 lb' when every set is the same,
 * otherwise '3 sets @ 110–125 lb', '3 × 10 @ 110–125 lb' or '3 sets @ 55 lb'.
 * 'No sets yet' for an exercise added but not logged.
 */
export function exerciseSummary(sets, hang = false) {
    if (!sets.length) return 'No sets yet';
    const reps = sets.map(s => s.reps ?? null);
    const weights = sets.map(s => (s.weight === null || s.weight === undefined ? null : Number(s.weight)));
    const sameReps = reps.every(r => r === reps[0]);
    const noun = hang ? 'rep' : 'set';
    const count = sets.length === 1 ? `1 ${noun}` : `${sets.length} ${noun}s`;
    const repsPart = sameReps && reps[0] !== null ? `${sets.length} × ${reps[0]}` : count;
    const known = weights.filter(w => w !== null);
    let weightPart = '';
    if (known.length) {
        const min = Math.min(...known), max = Math.max(...known);
        const signed = (v) => (hang && v > 0 ? `+${short(v)}` : short(v));
        weightPart = min === max ? ` @ ${signed(min)} lb` : ` @ ${signed(min)}${hang ? ' to ' : '–'}${signed(max)} lb`;
    }
    return repsPart + weightPart;
}

/** 'Last: 10 @ 125 lb · Dec 16', or null when there is no earlier set. */
export function lastLine(last, todayIso, hang = false) {
    if (!last) return null;
    if (hang) return `Last: ${addedWeightText(last.weight)} · ${hangText(last)} · ${formatShortDate(last.date, todayIso)}`;
    return `Last: ${short(last.reps)} @ ${short(last.weight)} lb · ${formatShortDate(last.date, todayIso)}`;
}

/** Exercise names in the order they appear: logged ones by first set, then ones added but not logged yet. */
export function exerciseOrder(sets, pending) {
    const names = [];
    for (const s of sets) if (!names.includes(s.exercise)) names.push(s.exercise);
    for (const p of pending) if (!names.includes(p)) names.push(p);
    return names;
}

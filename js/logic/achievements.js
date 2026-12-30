// Achievements: what a climb just earned, and what the pop-up says about it.
// Plain functions, no page access (architecture rule 2).

import { climbName } from './format.js';

const sent = (climb) => climb?.sendStatus === 'Flash' || climb?.sendStatus === 'Send';

/**
 * What saving `climb` earned, best first: 'hardest', 'project', 'flash'.
 * before: the climb as it was, or null for a new one. Saving a change that has
 * nothing to do with the send earns nothing, so editing notes stays quiet.
 * isHardest: no other send in the logbook is this hard or harder.
 */
export function earned(climb, before, isHardest) {
    if (!sent(climb) || climb.isRepeat) return [];
    const flash = climb.sendStatus === 'Flash' && before?.sendStatus !== 'Flash';
    const project = climb.isProject && !(before?.isProject && sent(before));
    const hardest = isHardest && !(sent(before) && before.grade === climb.grade);
    return [hardest && 'hardest', project && 'project', flash && 'flash'].filter(Boolean);
}

/** True when a save could be a new hardest grade, so it's worth asking the database. */
export const mayBeHardest = (climb, before) =>
    sent(climb) && !climb.isRepeat && !(sent(before) && before.grade === climb.grade);

const TITLES = { hardest: 'New Hardest Grade', project: 'Project Sent', flash: 'Flash' };

// Each line is a sentence of its own. {name} is never first, because an unnamed climb is "this one".
const LINES = {
    hardest: [
        'I checked every send in your log. {grade} is the new top of the list.',
        'So {grade} is a thing you do now. I’ve updated my expectations.',
        'Nothing else you’ve sent is as hard as {grade}. I enjoyed looking that up.',
    ],
    project: [
        'You kept coming back to {name}, and now you don’t have to.',
        'Trying again costs me nothing. It cost you skin, and you did it anyway.',
        'I get to file {name} under finished. That’s my favorite kind of filing.',
    ],
    flash: [
        'First try. I’d say I saw it coming, but all I get is a form.',
        'One attempt, done. I don’t have hands and I’m still a little jealous.',
        'No notes from me on {name}. You didn’t leave room for any.',
    ],
};

/**
 * The pop-up for what was earned: { titles, lines }, or null for nothing.
 * pick: a whole number that chooses among the lines, so they vary.
 */
export function achievement(kinds, climb, pick = 0) {
    if (!kinds.length) return null;
    const unnamed = climb.boulderName === climbName('', climb.grade);
    const fill = (line) => line
        .replaceAll('{name}', () => (unnamed ? 'this one' : climb.boulderName))
        .replaceAll('{grade}', () => climb.grade);
    return {
        titles: kinds.map(kind => TITLES[kind]),
        lines: kinds.map(kind => fill(LINES[kind][pick % LINES[kind].length])),
    };
}

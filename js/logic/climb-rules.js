// What fits together in a climb. The database enforces the same rules (add-voice-logging.sql);
// here they keep the form from ever showing a combination that can't be saved.
// Plain functions, no page access (architecture rule 2).

export const BOARDS = ['Kilter', 'Tension', 'Decoy', 'So iLL', 'MoonBoard'];
export const EFFORTS = ['Easy', 'Moderate', 'Hard', 'Limit'];
export const HOLD_TYPES = ['crimp', 'sloper', 'pinch', 'jug', 'pocket', 'edge', 'sidepull', 'undercling', 'gaston', 'volume'];
export const MAX_ANGLE = 70;
export const ANGLES = Array.from({ length: MAX_ANGLE / 5 + 1 }, (_, i) => i * 5);

/**
 * The form after a change, with whatever else has to follow from it.
 * tags: this gym's color tags, [{ color, low, high, countsAs }].
 */
export function withRules(form, patch, tags = []) {
    const f = { ...form, ...patch };
    if (patch.sendStatus === 'Flash') Object.assign(f, { attempts: 1, isRepeat: false });
    if (patch.attempts > 1 && f.sendStatus === 'Flash') f.sendStatus = 'Send';
    if (patch.isRepeat && f.sendStatus === 'Flash') f.sendStatus = 'Send';
    if (patch.grade) f.gradeEstimated = false;
    if ('board' in patch) {
        if (!f.board) f.boardAngle = null;
        else if (f.tagColor) Object.assign(f, noTag(f));
    }
    if ('tagColor' in patch) {
        const tag = tags.find(t => t.color === f.tagColor);
        if (!f.tagColor) Object.assign(f, noTag(form));
        else {
            Object.assign(f, { board: '', boardAngle: null });
            // A grade chosen by hand stays; otherwise the tag's own is used.
            if (tag && (!form.grade || form.gradeEstimated)) Object.assign(f, { grade: tag.countsAs, gradeEstimated: true });
        }
    }
    return f;
}

const noTag = (f) => ({ tagColor: '', gradeEstimated: false, grade: f.gradeEstimated ? '' : f.grade });

/** 'V5' for an exact grade, '~V5' for one that comes from a color tag. */
export const gradeText = (climb) => (climb.grade ? `${climb.gradeEstimated ? '~' : ''}${climb.grade}` : '–');

/** The second line of a climb in a list: 'Tension 40° · Hard · Repeat · crimp'. Empty when there's nothing to say. */
export function climbDetails(climb) {
    return [
        climb.board && `${climb.board}${climb.boardAngle === null ? '' : ` ${climb.boardAngle}°`}`,
        climb.gradeEstimated && climb.gradeLow && `${climb.gradeLow}–${climb.gradeHigh}`,
        climb.effort,
        climb.isRepeat && 'Repeat',
        climb.sessionsTaken > 1 && `${climb.sessionsTaken} sessions`,
        climb.holdTypes?.length && climb.holdTypes.join(', '),
    ].filter(Boolean).join(' · ');
}

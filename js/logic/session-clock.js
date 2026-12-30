// The hangboard session clock: the overall time since the first Start Hang, and
// the rest since the last rep. Plain functions; times are in milliseconds.
//
// Only the start is stored while it runs, so the clock keeps counting when the
// phone closes the app. Save Session stores the total, which ends it.

/** A clock that was never ended (Save Session wasn't tapped) counts as over after this long. */
export const MAX_CLOCK = 6 * 60 * 60 * 1000;

const isHang = (set) => set.hangSeconds !== null && set.hangSeconds !== undefined;

/** session: { hangStartedAt (ms) | null, hangTotal (seconds) | null } */
export function clockRunning({ hangStartedAt, hangTotal }, now) {
    return hangStartedAt !== null && hangTotal === null && now - hangStartedAt < MAX_CLOCK;
}

/**
 * What Start Hang changes: starts the clock, or carries on with one that was
 * saved earlier the same day. Null when there's nothing to change.
 */
export function startClock({ hangStartedAt, hangTotal }, now) {
    if (hangStartedAt === null) return { hangStartedAt: now, hangTotal: null };
    if (hangTotal !== null && now - hangStartedAt < MAX_CLOCK) return { hangTotal: null };
    return null;
}

/** The total in seconds to store on Save Session. One left running ends at its last rep. */
export function clockTotal(session, now) {
    const { hangStartedAt: start, hangTotal, sets } = session;
    if (start === null || hangTotal !== null) return hangTotal;
    if (clockRunning(session, now)) return seconds(start, now);
    const ends = sets.filter(isHang).map(s => Date.parse(s.createdAt)).filter(t => t >= start && t - start < MAX_CLOCK);
    return ends.length ? seconds(start, Math.max(...ends)) : null;
}

/** When the last rep of a reopened session was logged, for its rest clock. Null if there's none. */
export function lastRepAt(sets) {
    const times = sets.filter(isHang).map(s => Date.parse(s.createdAt)).filter(Number.isFinite);
    return times.length ? Math.max(...times) : null;
}

/** Whole seconds from one time to another, never below 0. */
export const seconds = (from, to) => Math.max(0, Math.floor((to - from) / 1000));

/** 42 -> '0:42', 750 -> '12:30', 3725 -> '1:02:05'. */
export function clockText(total) {
    const two = (n) => String(n).padStart(2, '0');
    const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
    return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** For the lists: '32 min', '1 h 5 min'. */
export function totalText(total) {
    if (total < 60) return '<1 min';
    const min = Math.round(total / 60);
    if (min < 60) return `${min} min`;
    return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
}

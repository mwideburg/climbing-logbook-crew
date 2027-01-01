// Shared app state plus subscribe() (architecture rule 4).
//
// One plain object. set() merges a patch and tells every subscriber; screens
// never keep state of their own between renders, they get it passed in.

const listeners = new Set();

let state = {
    authReady: false,          // false until supabase-js reports the stored sign-in
    user: null,                // { id, email } or null
    cantConnect: false,        // at startup: there's a stored sign-in, but no connection to renew it
    connecting: false,         // trying that again
    route: { name: 'home', params: {} },

    // Login
    signingIn: false,
    loginEmail: '',
    loginError: null,

    // Home
    locations: null,           // null = not loaded yet
    selectedLocation: '',
    recentSessions: null,      // null = not loaded yet
    homeError: null,           // Recent Sessions failed to load
    locationsError: null,      // the locations failed to load

    // All Sessions: { filter ('all' | 'climbing' | 'training'), sessions
    //   (newest first; null = first page not loaded), hasMore, loadingMore,
    //   stale (a refresh is running or failed, so it may be outdated), error }.
    //   null = not open yet.
    sessionList: null,

    // Climbing session screen. The session on screen, saved or not:
    // { key (tells this draft from any other; never changes), sessionId,
    //   sessionType, isNew, date, location, rating, notes, climbs, loading,
    //   loadError, notFound, dirty, saving, leaving (being closed) }.
    //   null = none open.
    climbing: null,
    // Add Climb / Edit Climb form: { key, sessionId, climbId (null = new),
    //   newClimbId (the ID a new climb gets), grade, boulderName, sendStatus,
    //   attempts, isProject, performanceHighlight, notes, tagColor, gradeEstimated,
    //   board, boardAngle, effort, isRepeat, sessionsTaken, holdTypes, original, loading,
    //   loadError, notFound, saving, confirmingDelete, deleting,
    //   leaving (being closed) }.
    addClimb: null,
    tags: null,                // every gym's color tags (db.getTags); null = not loaded yet

    // Sync Boards. { phase ('start' | 'connecting' | 'loading' | 'review' | 'saving' | 'done'),
    //   error, found (climbs read so far), groups, changes (each also on), known, leftOut
    //   (logic/board-sync.js), sessions (climbing sessions: { sessionId, date, location }),
    //   added (sessions made while saving, kept for trying again), open (keys of the groups whose climbs show), saved }. null = not open.
    sync: null,

    // Stats: { log (every climbing session and climb, db.getClimbingLog; null = not loaded),
    //   period (logic/stats.js), month (the calendar's, 'YYYY-MM'), error }. null = not open yet.
    stats: null,

    // Cardio: { workouts (without heart and route, newest first; null = not loaded), settings
    //   ({ weeklyDays, birthYear, maxHr, keyMadeAt }; null = not loaded), measure, shown, missing, error,
    //   setup: { busy, error, newKey } }. Kept between its three screens. null = not open yet.
    // workout: the one on screen: { workoutId, item, busy, error, notFound }.
    cardio: null,
    workout: null,

    // A connector asking for access: { id, name, redirectUrl, loading, busy, error }. null = none.
    approval: null,

    // Training session screen. { key, sessionId, sessionType, isNew, date,
    //   savedDate (the date its sets are on; null = not saved, or moving them
    //   failed), rating, notes, sets (oldest first), pending (exercises
    //   added but not logged), setIds { [exercise]: the ID of a set that
    //   hasn't been confirmed as logged, for trying again }, open (the
    //   exercise whose card is open), entry { reps, weight (text) } for the
    //   next set (hangboard: also edgeMm, hangSeconds), entryTouched (the user
    //   changed it), timer { phase ('ready' | 'hang' | 'ask'), endsAt (ms) | null,
    //   goal (seconds), held (seconds) | null, startedAt, endedAt (of the hang, ms),
    //   before (what Cancel puts back) } | null (the hang timer), hangStartedAt (ms),
    //   hangTotal (seconds, once saved), restFrom (ms, when the last rep ended):
    //   the hangboard clock, each null when there's none,
    //   last { [exercise]: { reps, weight, date } | null | 'loading' },
    //   editing { key (this edit's own), trainingId, reps, weight, saving,
    //   and for hangboard edgeMm, hangSeconds, completed, heldSeconds } | null,
    //   confirmingDelete (a set's ID) | null, deleting, loading, loadError,
    //   notFound, dirty, saving, logging, leaving }. null = none open.
    training: null,
    readySeconds: null,        // seconds to get ready before a hang (5 or 10); null = not chosen since the app opened
    exercises: null,           // active exercise names; null = not loaded yet
    exercisesError: null,
};

export function get() {
    return state;
}

/**
 * Merges patch into the state and re-renders.
 * { quiet: true } stores it without re-rendering: for text the user is typing,
 * which the page already shows (a re-render would move the cursor).
 */
export function set(patch, { quiet = false } = {}) {
    state = { ...state, ...patch };
    if (quiet) return;
    for (const fn of listeners) fn(state);
}

/** Calls fn(state) after every set(). Returns an unsubscribe function. */
export function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

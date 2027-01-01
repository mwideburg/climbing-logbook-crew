// Every Supabase call lives here (architecture rule 1). Screens and app.js call
// these functions and get plain camelCase objects back; they never build queries.
//
// Errors are thrown as DbError. `auth` is true when the failure means the
// sign-in has expired, so the caller can send the user back to the login screen.

import { createClient } from '@supabase/supabase-js';
import { GRADES } from './logic/grades.js';
import { BOARDS } from './logic/climb-rules.js';
import { SESSION_FIELDS, CLIMB_FIELDS, TRAINING_FIELDS, columns, fromRow, toRow } from './fields.js';

// The project's address and public key come from config.js, a plain script that
// index.html loads first. If it's missing or has a typo, there's nothing here.
const { supabaseUrl = '', supabaseKey = '' } = window.LOGBOOK_CONFIG || {};

/**
 * What's wrong with config.js: 'missing' (not filled in), 'secret' (a secret
 * key, which must never be published) or null when the app can use it.
 */
export const configProblem = checkConfig(supabaseUrl.trim(), supabaseKey.trim());

function checkConfig(url, key) {
    if (isSecretKey(key)) return 'secret';
    if (!/^https?:\/\/[^\s/]+\.[^\s]+$/.test(url) || !key || key.startsWith('YOUR_')) return 'missing';
    return null;
}

/** A new-style secret key, or an old-style service_role key: both bypass the database's security. */
function isSecretKey(key) {
    if (key.startsWith('sb_secret_')) return true;
    try {
        return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role';
    } catch {
        return false;   // not an old-style key
    }
}

// Only the site's address: a pasted "/rest/v1/" or slash at the end would break every request.
const sb = configProblem ? null : createClient(new URL(supabaseUrl.trim()).origin, supabaseKey.trim());

export class DbError extends Error {
    constructor(message, { auth = false, code = null } = {}) {
        super(message);
        this.name = 'DbError';
        this.auth = auth;
        this.code = code;
    }
}

function isAuthMessage(message) {
    const msg = (message || '').toLowerCase();
    return msg.includes('jwt') || msg.includes('refresh token') || msg.includes('not authenticated');
}

function fail(error, what) {
    throw new DbError(`${what}: ${error.message}`, {
        auth: isAuthMessage(error.message),
        code: error.code || null,
    });
}

/**
 * The stored sign-in, renewed first if it has expired: supabase-js's { data, error }.
 * After a failed renewal supabase-js repeats that failure for a minute without
 * trying again, so Try Again would keep failing after the connection is back.
 * lastRefreshFailure is private to supabase-js: check it when updating the version.
 */
function getSignIn() {
    forgetFailedRenewal();
    return sb.auth.getSession();
}

function forgetFailedRenewal() {
    if (navigator.onLine) sb.auth.lastRefreshFailure = null;
}

/**
 * True when the sign-in couldn't be renewed but is still stored, so trying
 * again can work: no connection, or another tab renewed it at the same moment.
 */
const canRenewLater = error => ['AuthRetryableFetchError', 'AuthRefreshDiscardedError'].includes(error?.name);

/**
 * Sends a query and returns its data; throws a DbError when it fails.
 * Every query goes through here. When an expired sign-in can't be renewed,
 * supabase-js sends the query anyway, as a visitor, and row-level security
 * answers with no rows and no error: real data would look empty. So nothing is
 * sent without a sign-in. (A query is only sent once it's awaited.)
 */
async function run(what, query) {
    const signIn = await getSignIn();
    if (canRenewLater(signIn.error)) {
        throw new DbError(`${what}: Can’t connect. Check your signal and try again.`);
    }
    if (!signIn.data.session) throw new DbError(`${what}: Not signed in`, { auth: true });
    const { data, error } = await query;
    if (error) fail(error, what);
    return data;
}

// ---- Row mapping (snake_case rows <-> camelCase objects, via fields.js) ----

const rowToSession = r => fromRow(SESSION_FIELDS, r);
const rowToClimb = r => fromRow(CLIMB_FIELDS, r);
const rowToSet = r => fromRow(TRAINING_FIELDS, r);

let lastId = 0;

/**
 * A new row ID 'S' + milliseconds for sessions, 'C' for climbs, 'T' for sets.
 * Never the same twice, because inserting an ID again overwrites its row.
 */
export function newId(prefix) {
    lastId = Math.max(Date.now(), lastId + 1);
    return prefix + lastId;
}

// ---- Auth ----

const toUser = session => (session ? { id: session.user.id, email: session.user.email } : null);

/**
 * Who's signed in, tried again from scratch: { user, cantConnect }. cantConnect
 * is true when there's a stored sign-in that can't be renewed right now.
 */
export async function getUser() {
    const { data, error } = await getSignIn();
    return { user: toUser(data.session), cantConnect: canRenewLater(error) };
}

/**
 * Calls `callback({ user, cantConnect })` (see getUser) now and on every change
 * (sign-in, sign-out, token refresh). Returns an unsubscribe function.
 *
 * supabase-js runs this callback while holding its auth lock, so the callback
 * is deferred: anything it triggers can call back into Supabase without
 * deadlocking.
 */
export function onAuthChange(callback) {
    const { data } = sb.auth.onAuthStateChange((event, session) => {
        setTimeout(async () => {
            // At startup, no session can also mean no connection. This repeats
            // what supabase-js just found, so it doesn't wait for the network.
            const { data: now, error } = event === 'INITIAL_SESSION' && !session
                ? await sb.auth.getSession() : { data: { session } };
            callback({ user: toUser(now.session), cantConnect: canRenewLater(error) });
        }, 0);
    });
    return () => data.subscription.unsubscribe();
}

export async function signIn(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new DbError(error.message, { code: error.code || null });
}

/**
 * Signs out this device only; supabase-js would sign out every device by default.
 * It tells the server too. Without a connection that's an error, whether or not
 * the sign-in was removed from this device, so what counts is whether it's still here.
 */
export async function signOut() {
    forgetFailedRenewal();
    const { error } = await sb.auth.signOut({ scope: 'local' });
    if (!error) return;
    const { data, error: renewal } = await sb.auth.getSession();
    if (data.session || canRenewLater(renewal)) {
        throw new DbError('Can’t connect, so you’re still signed in. Check your signal and try again.');
    }
}

// ---- Letting a connector in (VOICE.md) ----

/** Who is asking for access: { name, redirectUrl }, or { done: url } when it was already approved. */
export async function getApproval(id) {
    const { data, error } = await sb.auth.oauth.getAuthorizationDetails(id);
    if (error) fail(error, 'Couldn’t load the request');
    if (!data.authorization_id) return { done: data.redirect_url };
    return { name: data.client.name, redirectUrl: data.redirect_uri || data.redirect_url || '' };
}

/** Allows or refuses the request; returns the address to go back to. */
export async function answerApproval(id, allow) {
    const options = { skipBrowserRedirect: true };
    const { data, error } = allow
        ? await sb.auth.oauth.approveAuthorization(id, options) : await sb.auth.oauth.denyAuthorization(id, options);
    if (error) fail(error, 'Couldn’t answer the request');
    return data.redirect_url;
}

// ---- Reads ----

/** Active location names, A-Z. */
export async function getLocations() {
    const data = await run('Failed to load locations', sb.from('locations')
        .select('name')
        .eq('active', true)
        .order('name'));
    return data.map(r => r.name);
}

/** Every gym's color tags, easiest first: { location, color, low, high, countsAs }. */
export async function getTags() {
    const data = await run('Failed to load the color tags', sb.from('tag_colors').select('location, color, low, high, counts_as'));
    const grade = (t) => Number(t.countsAs.slice(1));
    return data.map(({ counts_as: countsAs, ...tag }) => ({ ...tag, countsAs })).sort((a, b) => grade(a) - grade(b));
}

/** The most recent sessions of both types, newest first. */
export async function getRecentSessions(limit = 5) {
    const data = await run('Failed to load sessions', sb.from('sessions')
        .select('session_id, session_type, date, location, hangboard_seconds, created_at')
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit));
    return data.map(rowToSession);
}

/**
 * A page of sessions for All Sessions, newest first: { sessions, hasMore }.
 * type: 'all', 'climbing' or 'training'; the filter is part of the query, so
 * paging counts only that type. One extra row is fetched to tell whether
 * there's another page. session_id breaks ties so pages never overlap.
 */
export async function getSessions({ type = 'all', offset = 0, limit = 50 } = {}) {
    let query = sb.from('sessions')
        .select('session_id, session_type, date, location, hangboard_seconds, created_at');
    if (type !== 'all') query = query.eq('session_type', type);
    const data = await run('Failed to load sessions', query
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('session_id', { ascending: false })
        .range(offset, offset + limit));   // inclusive: limit + 1 rows
    return {
        sessions: data.slice(0, limit).map(rowToSession),
        hasMore: data.length > limit,
    };
}

/**
 * One session with its climbs and its sets (each oldest first), or null if
 * it doesn't exist. A climbing session has no sets and a training session no
 * climbs; both are asked for at once so it's one round trip either way.
 */
export async function getSession(sessionId) {
    const [session, climbs, sets] = await Promise.all([
        run('Failed to load the session', sb.from('sessions').select(columns(SESSION_FIELDS)).eq('session_id', sessionId).maybeSingle()),
        run('Failed to load climbs', sb.from('climbs').select(columns(CLIMB_FIELDS)).eq('session_id', sessionId).order('created_at')),
        run('Failed to load sets', sb.from('training').select(columns(TRAINING_FIELDS)).eq('session_id', sessionId).order('created_at')),
    ]);
    if (!session) return null;
    return {
        ...rowToSession(session),
        climbs: climbs.map(rowToClimb),
        sets: sets.map(rowToSet),
    };
}

/** Active exercise names, A-Z. */
export async function getExercises() {
    const data = await run('Failed to load exercises', sb.from('exercises')
        .select('name')
        .eq('active', true)
        .order('name'));
    return data.map(r => r.name);
}

/**
 * The exercise's latest set before `beforeDate` ('YYYY-MM-DD'), as
 * { reps, weight, date }, or null if it has none for the "Last:" line.
 * Goes by the set's own date, which always matches its session's date
 * (moveSessionSets keeps them in step).
 */
export async function getLastSet(exercise, beforeDate) {
    const data = await run('Failed to load the last set', sb.from('training')
        .select('reps, weight, edge_mm, hang_seconds, completed, held_seconds, date')
        .eq('exercise', exercise)
        .lt('date', beforeDate)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1));
    if (!data.length) return null;
    const { reps, weight, edgeMm, hangSeconds, completed, heldSeconds, date } = rowToSet(data[0]);
    return { reps, weight, edgeMm, hangSeconds, completed, heldSeconds, date };
}

/** One climb, or null if it doesn't exist. */
export async function getClimb(climbId) {
    const data = await run('Failed to load the climb', sb.from('climbs').select(columns(CLIMB_FIELDS)).eq('climb_id', climbId).maybeSingle());
    return data ? rowToClimb(data) : null;
}

/** True when no other climb in the logbook was sent at this climb's grade or harder. */
export async function isHardestSend({ climbId, grade }) {
    const data = await run('Failed to check the hardest grade', sb.from('climbs')
        .select('climb_id')
        .in('grade', GRADES.slice(GRADES.indexOf(grade)))
        .in('send_status', ['Flash', 'Send'])
        .neq('climb_id', climbId)
        .limit(1));
    return data.length === 0;
}

/** Every row of a query, however many there are: the server gives at most 1000 at a time. */
async function all(what, makeQuery) {
    const rows = [];
    for (;;) {
        const page = await run(what, makeQuery().range(rows.length, rows.length + 999));
        rows.push(...page);
        if (page.length < 1000) return rows;
    }
}

/**
 * What Sync Boards compares with: { climbs: the board climbs, each with its session's
 * date and location, sessions: the climbing sessions, newest first }.
 */
export async function getBoardLog() {
    const what = 'Failed to load your log';
    const [sessions, climbs] = await Promise.all([
        all(what, () => sb.from('sessions').select('session_id, date, location').eq('session_type', 'climbing')
            .order('date', { ascending: false }).order('session_id', { ascending: false })),
        all(what, () => sb.from('climbs').select('climb_id, session_id, boulder_name, board, board_angle, send_status, attempts, is_repeat, external_id, external_updated_at')
            .in('board', BOARDS).order('climb_id')),
    ]);
    const bySession = new Map(sessions.map(s => [s.session_id, s]));
    return {
        sessions: sessions.map(s => ({ sessionId: s.session_id, date: s.date, location: s.location })),
        climbs: climbs.map(c => ({
            climbId: c.climb_id, boulderName: c.boulder_name, board: c.board, boardAngle: c.board_angle, sendStatus: c.send_status,
            attempts: c.attempts, isRepeat: !!c.is_repeat, externalId: c.external_id, externalUpdatedAt: c.external_updated_at,
            date: bySession.get(c.session_id)?.date, location: bySession.get(c.session_id)?.location,
        })).filter(c => c.date),   // its session was added between the two queries
    };
}

/** Every climbing session and climb, for the Stats screen: { sessions, climbs, each with its session's date and location }. */
export async function getClimbingLog() {
    const what = 'Failed to load your stats';
    const wanted = ['climbId', 'sessionId', 'grade', 'boulderName', 'tagColor', 'gradeEstimated', 'gradeLow', 'gradeHigh', 'board', 'boardAngle',
        'sendStatus', 'attempts', 'effort', 'isRepeat', 'sessionsTaken', 'holdTypes', 'isProject'];
    const fields = CLIMB_FIELDS.filter(f => wanted.includes(f.prop));
    const [sessions, climbs] = await Promise.all([
        all(what, () => sb.from('sessions').select('session_id, date, location').eq('session_type', 'climbing').order('session_id')),
        all(what, () => sb.from('climbs').select(columns(fields)).order('climb_id')),
    ]);
    const bySession = new Map(sessions.map(s => [s.session_id, s]));
    return {
        sessions: sessions.map(s => ({ sessionId: s.session_id, date: s.date, location: s.location })),
        climbs: climbs.filter(c => bySession.has(c.session_id))   // not one whose session was added between the two queries
            .map(c => ({ ...fromRow(fields, c), date: bySession.get(c.session_id).date, location: bySession.get(c.session_id).location })),
    };
}

// ---- Cardio (add-cardio.sql) ----

/** Where the phone sends workouts: the cardio function. */
export const cardioAddress = configProblem ? '' : `${new URL(supabaseUrl.trim()).origin}/functions/v1/cardio`;

const WORKOUT_COLUMNS = 'workout_id, activity, counted, date, started_at, ended_at, seconds, meters, climb_meters, avg_hr, max_hr, indoor, source';

const rowToWorkout = r => ({
    workoutId: r.workout_id, activity: r.activity, counted: r.counted, date: r.date, startedAt: r.started_at, endedAt: r.ended_at,
    seconds: r.seconds, meters: r.meters, climbMeters: r.climb_meters, avgHr: r.avg_hr, maxHr: r.max_hr, indoor: !!r.indoor, source: r.source,
    hasHeart: r.avg_hr !== null,
});

/** Every workout, without its heart rate line and route: those are big, and only one is shown at a time. */
export async function getWorkouts() {
    return (await all('Failed to load your cardio', () => sb.from('cardio_workouts').select(WORKOUT_COLUMNS).order('workout_id'))).map(rowToWorkout);
}

/** One workout with its heart rate line and route, or null. */
export async function getWorkout(workoutId) {
    const row = await run('Failed to load the workout',
        sb.from('cardio_workouts').select(`${WORKOUT_COLUMNS}, heart, route`).eq('workout_id', workoutId).maybeSingle());
    return row && { ...rowToWorkout(row), heart: row.heart?.length ? row.heart : null, route: row.route?.length > 1 ? row.route : null };
}

/** { weeklyDays, birthYear, maxHr, keyMadeAt }. */
export async function getCardioSettings() {
    const row = await run('Failed to load your cardio settings',
        sb.from('cardio_settings').select('weekly_days, birth_year, max_hr, key_made_at').eq('id', 1).maybeSingle());
    return { weeklyDays: row?.weekly_days ?? 2, birthYear: row?.birth_year ?? null, maxHr: row?.max_hr ?? null, keyMadeAt: row?.key_made_at ?? null };
}

/** True when an error means add-cardio.sql hasn't been run. */
export const cardioMissing = err => ['PGRST205', '42P01'].includes(err?.code);

/** A change made in the app is kept when the phone sends the workout again. */
export async function changeWorkout(workoutId, { activity, counted }) {
    const patch = activity === undefined ? { counted } : { activity, activity_fixed: true };
    const rows = await run('Failed to save the workout', sb.from('cardio_workouts').update(patch).eq('workout_id', workoutId).select('workout_id'));
    if (!rows.length) throw new DbError('Failed to save the workout: it isn’t in your log');
}

export async function saveCardioSettings({ weeklyDays, birthYear, maxHr }) {
    await run('Failed to save your settings', sb.from('cardio_settings')
        .upsert({ id: 1, weekly_days: weeklyDays, birth_year: birthYear, max_hr: maxHr }, { onConflict: 'id' }));
}

/** Makes the phone's key and returns it. Only its fingerprint is stored, so it can't be read back later. */
export async function makePhoneKey() {
    const text = (bytes, chars) => [...bytes].map(chars).join('');
    const key = `log_${text(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0'))}`;
    const hash = text(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))), b => b.toString(16).padStart(2, '0'));
    const keyMadeAt = new Date().toISOString();
    await run('Failed to save the key', sb.from('cardio_settings').upsert({ id: 1, key_hash: hash, key_made_at: keyMadeAt }, { onConflict: 'id' }));
    return { key, keyMadeAt };
}

// ---- Writes ----
// Callers check the object with fields.validate() first, so they can show the
// message; the database's own constraints are the backstop.
//
// New rows are upserted on their ID. When an insert reached the database but
// its reply was lost, trying again with the same ID updates that row instead
// of adding a second one. Callers keep the ID until they get a reply.

/** Inserts a new session; returns it as saved. */
export async function createSession(session) {
    const data = await run('Save failed', sb.from('sessions')
        .upsert(toRow(SESSION_FIELDS, session), { onConflict: 'session_id' })
        .select(columns(SESSION_FIELDS))
        .single());
    return rowToSession(data);
}

/** Saves changes to an existing session (its ID and type never change); returns it as saved. */
export async function updateSession(session) {
    const row = toRow(SESSION_FIELDS, session);
    delete row.session_id;
    delete row.session_type;
    const data = await run('Save failed', sb.from('sessions')
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq('session_id', session.sessionId)
        .select(columns(SESSION_FIELDS))
        .single());
    return rowToSession(data);
}

/** Inserts a climb; returns it as saved. */
export async function addClimb(climb) {
    const data = await run('Couldn’t log the climb', sb.from('climbs')
        .upsert(toRow(CLIMB_FIELDS, climb), { onConflict: 'climb_id' })
        .select(columns(CLIMB_FIELDS))
        .single());
    return rowToClimb(data);
}

/** Adds the sessions Sync Boards needs: [{ sessionId, date, location }]. */
export async function addSyncedSessions(sessions) {
    if (!sessions.length) return;
    await run('Save failed', sb.from('sessions').upsert(sessions.map(s => ({
        ...toRow(SESSION_FIELDS, { ...s, sessionType: 'climbing' }), logged_by: 'boardsesh',
    })), { onConflict: 'session_id' }));
}

/** Adds climbs from Boardsesh, all or none of each 500. They keep the time they were climbed, so they stay in order. */
export async function addSyncedClimbs(climbs) {
    for (let i = 0; i < climbs.length; i += 500) {
        await run('Save failed', sb.from('climbs').upsert(climbs.slice(i, i + 500).map(c => ({
            ...toRow(CLIMB_FIELDS, c), logged_by: 'boardsesh', created_at: c.climbedAt,
            external_id: c.externalId, external_updated_at: c.externalUpdatedAt,
        })), { onConflict: 'climb_id' }));
    }
}

/** Notes which Boardsesh climb each of these is. Nothing the user sees changes. */
export async function linkClimbs(links) {
    await Promise.all(links.map(l => run('Couldn’t match a climb', sb.from('climbs')
        .update({ external_id: l.externalId, external_updated_at: l.externalUpdatedAt }).eq('climb_id', l.climbId))));
}

/** Takes over a change made in Boardsesh. */
export async function applyChange({ climbId, next, externalUpdatedAt }) {
    await run('Couldn’t save the change', sb.from('climbs')
        .update({ ...toRow(CLIMB_FIELDS, next), external_updated_at: externalUpdatedAt, updated_at: new Date().toISOString() })
        .eq('climb_id', climbId));
}

/** Saves changes to a climb (its ID and session never change); returns it as saved. */
export async function updateClimb(climb) {
    const row = toRow(CLIMB_FIELDS, climb);
    delete row.climb_id;
    delete row.session_id;
    const data = await run('Couldn’t save the climb', sb.from('climbs')
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq('climb_id', climb.climbId)
        .select(columns(CLIMB_FIELDS))
        .single());
    return rowToClimb(data);
}

/**
 * Deletes a row, and makes sure: a delete that matches nothing isn't an error.
 * That's fine when the row is gone, as when an earlier try worked but its
 * reply was lost.
 */
async function deleteRow(what, table, key, id) {
    const deleted = await run(what, sb.from(table).delete().eq(key, id).select(key));
    if (deleted.length) return;
    const left = await run(what, sb.from(table).select(key).eq(key, id));
    if (left.length) throw new DbError(`${what}: It’s still in your logbook. Try again.`);
}

/** Deletes a session; the database cascade deletes its climbs or sets with it. */
export async function deleteSession(sessionId) {
    await deleteRow('Couldn’t delete the session', 'sessions', 'session_id', sessionId);
}

export async function deleteClimb(climbId) {
    await deleteRow('Couldn’t delete the climb', 'climbs', 'climb_id', climbId);
}

/** Inserts a set; returns it as saved. */
export async function addSet(set) {
    const data = await run('Couldn’t log the set', sb.from('training')
        .upsert(toRow(TRAINING_FIELDS, set), { onConflict: 'training_id' })
        .select(columns(TRAINING_FIELDS))
        .single());
    return rowToSet(data);
}

/** Saves a set's reps and weight (and edge and hang time, when given); returns it as saved. Other columns keep what's stored. */
export async function updateSet({ trainingId, ...values }) {
    const data = await run('Couldn’t save the set', sb.from('training')
        .update({ ...toRow(TRAINING_FIELDS, values), updated_at: new Date().toISOString() })
        .eq('training_id', trainingId)
        .select(columns(TRAINING_FIELDS))
        .single());
    return rowToSet(data);
}

export async function deleteSet(trainingId) {
    await deleteRow('Couldn’t delete the set', 'training', 'training_id', trainingId);
}

/**
 * Moves a session's sets to the session's new date. Every set keeps its
 * session's date (the "Last:" line relies on it).
 */
export async function moveSessionSets(sessionId, date) {
    await run('Couldn’t move the sets to the new date', sb.from('training')
        .update({ date, updated_at: new Date().toISOString() })
        .eq('session_id', sessionId));
}

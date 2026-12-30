// Every call to Boardsesh lives here, as db.js does for Supabase.
//
// The app is registered with Boardsesh as a public browser app: there is no
// secret, and its client ID in config.js may be seen by anyone. The sign-in is
// OAuth with PKCE. Its tokens stay in this browser and can only read.
// https://docs.boardsesh.com/en/developers

const API = 'https://api.boardsesh.com';
const AUTH = `${API}/api/auth`;
const RESOURCE = `${API}/v1`;
const TOKENS_KEY = 'boardseshTokens';     // { access, refresh, expiresAt }
const PENDING_KEY = 'boardseshPending';   // the sign-in under way: { state, verifier }
const MAX_WAIT = 20;                      // seconds to wait when Boardsesh is busy, before giving up

const clientId = (window.LOGBOOK_CONFIG?.boardseshClientId || '').trim();

/** Whether config.js has a client ID. Without one the app doesn't mention Boardsesh. */
export const available = !!clientId;

export class BoardseshError extends Error {
    /** reconnect: the permission has ended, so Boardsesh has to be asked again. */
    constructor(message, { reconnect = false } = {}) {
        super(message);
        this.name = 'BoardseshError';
        this.reconnect = reconnect;
    }
}

function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

export const connected = () => available && !!read(TOKENS_KEY)?.refresh;

/** Drops the permission from this browser. */
export function forget() {
    localStorage.removeItem(TOKENS_KEY);
    localStorage.removeItem(PENDING_KEY);
}

// ---- Signing in ----

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** This page's own address, exactly as it's registered with Boardsesh. */
const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

/** The address of Boardsesh's own page that asks for permission. */
export async function signInAddress() {
    const pending = { state: random(), verifier: random() };
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
    return `${AUTH}/oauth2/authorize?` + new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri(),
        scope: 'logbook:read offline_access',
        resource: RESOURCE,
        state: pending.state,
        code_challenge: base64url(new Uint8Array(hash)),
        code_challenge_method: 'S256',
    });
}

/**
 * Whether this page was opened by Boardsesh, coming back from signInAddress(). If
 * so, takes the answer out of the address, because a code works only once, and
 * returns a function that finishes the sign-in. Otherwise null.
 */
export function takeAnswer() {
    const answer = new URLSearchParams(location.search);
    const pending = read(PENDING_KEY);
    if (!pending || answer.get('state') !== pending.state) return null;
    localStorage.removeItem(PENDING_KEY);
    return async () => {
        if (answer.get('error') === 'access_denied') throw new BoardseshError('Boardsesh wasn’t given permission.');
        if (answer.get('error') || !answer.get('code') || (answer.get('iss') || AUTH) !== AUTH) {
            throw new BoardseshError('Couldn’t connect to Boardsesh. Try again.');
        }
        await getTokens({
            grant_type: 'authorization_code', code: answer.get('code'),
            redirect_uri: redirectUri(), code_verifier: pending.verifier,
        });
    };
}

async function request(url, options) {
    try {
        return await fetch(url, options);
    } catch {
        throw new BoardseshError('Couldn’t reach Boardsesh. Check your connection.');
    }
}

async function getTokens(params) {
    const response = await request(`${AUTH}/oauth2/token`, {
        method: 'POST',
        body: new URLSearchParams({ ...params, client_id: clientId, resource: RESOURCE }),
    });
    const reply = await response.json().catch(() => ({}));
    if (reply.error === 'invalid_grant') {
        forget();
        throw new BoardseshError('The connection to Boardsesh has ended. Connect again.', { reconnect: true });
    }
    if (reply.error === 'invalid_client') {
        throw new BoardseshError('Boardsesh doesn’t accept this app’s registration. It has to be the Public type (BOARDSESH.md, step 2).');
    }
    if (!response.ok || !reply.access_token) throw new BoardseshError('Boardsesh didn’t accept the sign-in. Try again in a moment.');
    const tokens = {
        access: reply.access_token,
        refresh: reply.refresh_token || read(TOKENS_KEY)?.refresh,
        expiresAt: Date.now() + (reply.expires_in - 60) * 1000,
    };
    localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
    return tokens;
}

/**
 * A token that works. Each renewal ends the one before it, and using an ended one
 * ends the whole connection, so only one tab may renew at a time.
 */
function accessToken(rejected = null) {
    const renew = async () => {
        const tokens = read(TOKENS_KEY);
        if (!tokens?.refresh) throw new BoardseshError('Connect to Boardsesh first.', { reconnect: true });
        if (tokens.access !== rejected && tokens.expiresAt > Date.now()) return tokens.access;
        return (await getTokens({ grant_type: 'refresh_token', refresh_token: tokens.refresh })).access;
    };
    return navigator.locks ? navigator.locks.request('boardsesh-tokens', renew) : renew();
}

// ---- Reading ----

async function get(path) {
    let rejected = null;
    for (let attempt = 0; attempt < 4; attempt++) {
        const token = await accessToken(rejected);
        const response = await request(API + path, { headers: { Authorization: `Bearer ${token}` } });
        if (response.ok) return response.json();
        if (response.status === 401 && !rejected) {
            rejected = token;
            continue;
        }
        if (response.status === 401) {
            forget();
            throw new BoardseshError('The connection to Boardsesh has ended. Connect again.', { reconnect: true });
        }
        const wait = Number(response.headers.get('Retry-After')) || 2 ** attempt;
        if ((response.status === 429 || response.status >= 500) && wait <= MAX_WAIT) {
            await new Promise(resolve => setTimeout(resolve, wait * 1000));
            continue;
        }
        if (response.status === 429) throw new BoardseshError('Boardsesh is busy. Try again in a minute.');
        break;
    }
    throw new BoardseshError('Couldn’t read your Boardsesh logbook. Try again in a moment.');
}

/**
 * The whole logbook as Boardsesh has it now, as ticks. Read in full every time:
 * it's a few pages, and there's nothing to keep in step between devices.
 */
export async function getTicks(onProgress = () => {}) {
    const ticks = new Map();
    let cursor = null;
    for (;;) {
        const page = await get('/v1/logbook/changes?' + new URLSearchParams({ limit: 200, ...(cursor && { cursor }) }));
        for (const change of page.changes) {
            if (change.type === 'tick') ticks.set(change.tick.id, change.tick);
            if (change.type === 'tick.deleted') ticks.delete(change.id);
        }
        onProgress(ticks.size);
        if (!page.hasMore) return [...ticks.values()];
        if (page.cursor === cursor) throw new BoardseshError('Boardsesh sent the same page twice. Try again.');
        cursor = page.cursor;
    }
}

/** Ends the connection at Boardsesh too. If it can't be reached, this browser forgets it all the same. */
export async function disconnect() {
    try {
        const token = await accessToken();
        await request(`${API}/v1/connection`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    } finally {
        forget();
    }
}

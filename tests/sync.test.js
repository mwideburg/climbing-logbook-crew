// Sync Boards, with a stand-in for Boardsesh: it follows the rules in their developer guide.
import { check, eq, sleep, until, $, $$, byText, finish } from './helpers.js';

const db = window.__db;
// The test browser's clock skips ahead of real locks, so these are the same thing in one page.
let queue = Promise.resolve();
Object.defineProperty(navigator, 'locks', { value: { request: (name, run) => (queue = queue.catch(() => {}).then(run)) } });
const API = 'https://api.boardsesh.com';
window.confirm = () => true;

const site = { calls: [], ticks: [], pageSize: 2, access: 'a1', refresh: 'r1', n: 1, busy: 0, revoked: false };
const reply = (status, body, headers = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
const realFetch = window.fetch;
window.fetch = async (url, options = {}) => {
    url = String(url);
    if (!url.startsWith(API)) return realFetch(url, options);
    const path = url.slice(API.length);
    site.calls.push({ path, method: options.method || 'GET', body: options.body && Object.fromEntries(options.body) });
    await sleep(5);
    if (site.offline) throw new TypeError('Failed to fetch');
    if (path === '/api/auth/oauth2/token') {
        const b = Object.fromEntries(options.body);
        if (site.wrongType) return reply(400, { error: 'invalid_client' });
        if (site.revoked || (b.grant_type === 'refresh_token' && b.refresh_token !== site.refresh)) return reply(400, { error: 'invalid_grant' });
        site.n++;
        Object.assign(site, { access: `a${site.n}`, refresh: `r${site.n}` });
        return reply(200, { access_token: site.access, refresh_token: site.refresh, expires_in: 3600 });
    }
    if (options.headers?.Authorization !== `Bearer ${site.access}`) return reply(401, { error: 'invalid_token' });
    if (path === '/v1/connection') return reply(204);
    if (site.busy) { site.busy--; return reply(429, {}, { 'Retry-After': '1' }); }
    const from = Number(new URL(url).searchParams.get('cursor') || 0);
    const changes = site.ticks.slice(from, from + site.pageSize);
    return reply(200, { changes, cursor: String(from + changes.length), hasMore: from + changes.length < site.ticks.length });
};

const tick = (id, name, more = {}) => ({ type: 'tick', tick: {
    id, climbedAt: '2026-12-10T17:00:00Z', updatedAt: '2026-12-10T17:00:05Z', status: 'send', attempts: 2, angle: 40, mirrored: false, grade: null, comment: null, ...more,
    climb: { name, board: { type: more.board || 'decoy', layout: 'x' }, grade: more.noGrade ? null : { v: 4 } },
} });
const tokens = (more = {}) => localStorage.setItem('boardseshTokens', JSON.stringify({ access: site.access, refresh: site.refresh, expiresAt: Date.now() + 1e6, ...more }));

function change(el, value) {
    el.value = value;
    el.dispatchEvent(new Event('change'));
}
async function open() {
    location.hash = '#/';
    await until(() => byText('button', 'Sync Boards'));
    byText('button', 'Sync Boards').click();
    await until(() => $('.sync') && !/Scanning/.test($('.sync').textContent), 6000);
}
const connectedHere = () => !!localStorage.getItem('boardseshTokens');
const text = () => $('.sync').textContent;
const saveBtn = () => $('.bottom-bar .btn--bar');

async function connecting() {
    await open();
    check('asks to connect first', !!byText('button', 'Connect Boardsesh') && site.calls.length === 0, text());
    check('and shows nothing else', !/false|undefined|null/.test($('#app').textContent), $('#app').textContent);
    const { signInAddress } = await import('../js/boardsesh.js');
    const address = new URL(await signInAddress());
    const q = Object.fromEntries(address.searchParams);
    eq('asks Boardsesh for reading only', [address.origin + address.pathname, q.client_id, q.scope, q.resource, q.code_challenge_method],
        [`${API}/api/auth/oauth2/authorize`, 'bsk_test', 'logbook:read offline_access', `${API}/v1`, 'S256']);
    const pending = JSON.parse(localStorage.getItem('boardseshPending'));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier)));
    eq('the challenge fits the verifier', q.code_challenge, btoa(String.fromCharCode(...hash)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
    check('and the state is this one’s', q.state === pending.state && q.state.length >= 40, q.state);
}

/** The app as Boardsesh opens it on the way back, in a frame with the same stand-in. */
async function comingBack(query) {
    const frame = document.createElement('iframe');
    frame.src = 'about:blank';
    document.body.append(frame);
    frame.src = `app.html?${query}`;
    await until(() => frame.contentDocument?.querySelector('.topbar') && frame.contentWindow.location.pathname.endsWith('app.html'), 8000);
    await sleep(400);
    const result = { hash: frame.contentWindow.location.hash, search: frame.contentWindow.location.search, text: frame.contentDocument.querySelector('#app').textContent };
    frame.remove();
    return result;
}
async function answers() {
    let state = JSON.parse(localStorage.getItem('boardseshPending')).state;
    let back = await comingBack(`error=access_denied&state=${state}`);
    check('refused: says so, and offers to connect', /wasn’t given permission/.test(back.text) && /Connect Boardsesh/.test(back.text), back.text);
    eq('the answer leaves the address', [back.search, back.hash], ['', '#/sync']);
    localStorage.setItem('boardseshPending', JSON.stringify({ state: 'mine', verifier: 'v' }));
    back = await comingBack('code=stolen&state=other');
    check('an answer that wasn’t asked for is ignored', back.search !== '' && !/Boardsesh’s own site/.test(back.text), JSON.stringify(back));
    back = await comingBack('code=x&state=mine&iss=https%3A%2F%2Fevil.example');
    check('so is one from another site', /Couldn’t connect/.test(back.text), back.text);
    localStorage.setItem('boardseshPending', JSON.stringify({ state: 'mine', verifier: 'v' }));
    localStorage.removeItem('boardseshPending');
}

async function reviewing() {
    const gym = db.locations.filter(l => l.active !== false)[0].name;
    db.sessions.push({ session_id: 'S900', session_type: 'climbing', date: '2026-12-10', location: gym, created_at: '2026-12-10T10:00:00Z' });
    db.climbs.push({ climb_id: 'C900', session_id: 'S900', boulder_name: 'Typed By Hand', grade: 'V5', send_status: 'Send', attempts: 2, board: 'Decoy', board_angle: 40, created_at: '2026-12-10T10:00:01Z' });
    site.ticks = [tick('t1', 'Typed By Hand'), tick('t2', 'Decoy One'), tick('t3', 'Decoy Two', { status: 'flash', attempts: 1, climbedAt: '2026-12-10T17:10:00Z' }),
        tick('t4', 'So Far', { board: 'soill', noGrade: true, climbedAt: '2026-12-11T17:00:00Z' }), tick('gone', 'Deleted'), { type: 'tick.deleted', id: 'gone' },
        tick('t5', 'Elsewhere', { board: 'woods' }), { type: 'session', session: {} }];
    tokens({ expiresAt: 0 });   // expired, so it's renewed first
    site.busy = 1;
    const before = db.climbs.length;
    await open();
    eq('renews the token once', site.calls.filter(c => c.path.includes('token')).map(c => c.body.grant_type), ['refresh_token']);
    check('keeps the renewed one', JSON.parse(localStorage.getItem('boardseshTokens')).refresh === site.refresh);
    check('counts what’s new, known and left out', /3 new climbs/.test(text()) && /1 already in your log/.test(text()) && /1 left out/.test(text()), text());
    eq('the one typed by hand is matched, and only that', [db.climbs.find(c => c.climb_id === 'C900').external_id, db.climbs.find(c => c.climb_id === 'C900').grade], ['t1', 'V5']);
    eq('nothing is added before saving', db.climbs.length, before);
    eq('the button counts', saveBtn().textContent, 'Save 3 Climbs');
    const gyms = () => $$('.sync__group .field__select');
    eq('the usual gym is filled in', gyms().map(s => s.value), ['', gym]);
    saveBtn().click();
    await until(() => /destination/.test($('#status').textContent));
    check('a gym is needed', /Choose the destination/.test($('#status').textContent), $('#status').textContent);
    change(gyms()[0], gym);
    saveBtn().click();
    await until(() => /grade for/.test($('#status').textContent));
    check('and a grade', /Choose a grade for So Far/.test($('#status').textContent), $('#status').textContent);
    change($('[aria-label="Grade: So Far"]'), 'V2');
    check('the grade can still be changed', $('[aria-label="Grade: So Far"]').value === 'V2');
    change($('[aria-label="Effort: Decoy One"]'), 'Hard');

    window.__failNext = 'offline';
    saveBtn().click();
    await until(() => /offline/.test($('#status').textContent) && saveBtn() && !saveBtn().disabled);
    eq('a failed save adds nothing and keeps the choices', [db.climbs.length, $('[aria-label="Effort: Decoy One"]').value], [before, 'Hard']);
    window.__loseReplyNext = true;
    saveBtn().click();
    await until(() => saveBtn() && !saveBtn().disabled);
    saveBtn().click();
    await until(() => /saved to your log/.test(text()));
    const added = db.climbs.filter(c => c.logged_by === 'boardsesh');
    eq('saved once, after a lost reply too', added.map(c => [c.external_id, c.boulder_name, c.board, c.board_angle, c.grade, c.send_status, c.attempts, c.effort]), [
        ['t4', 'So Far', 'So iLL', 40, 'V2', 'Send', 2, null], ['t2', 'Decoy One', 'Decoy', 40, 'V4', 'Send', 2, 'Hard'], ['t3', 'Decoy Two', 'Decoy', 40, 'V4', 'Flash', 1, null]]);
    eq('that day’s session is used, and one is added for the other', [db.sessions.filter(s => s.date === '2026-12-10' && s.location === gym).length, added[1].session_id,
        db.sessions.filter(s => s.logged_by === 'boardsesh').map(s => [s.date, s.location, s.session_type])], [1, 'S900', [['2026-12-11', gym, 'climbing']]]);
    eq('they keep the time they were climbed', added[1].created_at, '2026-12-10T17:00:00Z');
}

async function again() {
    const count = db.climbs.length;
    await open();
    check('syncing again finds nothing new', /Nothing new/.test(text()) && !saveBtn(), text());
    site.ticks[1] = tick('t2', 'Decoy One', { attempts: 6, updatedAt: '2026-12-12T09:00:00Z' });
    await open();
    check('a change is offered', /Changed in Boardsesh/.test(text()) && /2 tries.*6 tries/.test(text()) && saveBtn()?.textContent === 'Save 1 Entry', text());
    saveBtn().click();
    await until(() => /Your log is updated/.test(text()));
    const row = db.climbs.find(c => c.external_id === 't2');
    eq('and saved without touching the rest', [row.attempts, row.effort, row.grade, db.climbs.length], [6, 'Hard', 'V4', count]);

    site.offline = true;
    await open();
    check('without a connection it says so', /Couldn’t reach Boardsesh/.test(text()) && !!byText('button', 'Try Again'), text());
    site.offline = false;
    byText('button', 'Try Again').click();
    await until(() => /Nothing new/.test(text()));
    check('and can try again', /Nothing new/.test(text()), text());

    site.wrongType = true;
    tokens({ expiresAt: 0 });
    await open();
    check('a wrong registration says what to fix, and keeps the connection', /has to be the Public type/.test(text()) && connectedHere(), text());
    site.wrongType = false;
    tokens();

    site.access = 'changed';
    site.revoked = true;
    await open();
    check('a connection that ended asks to connect again', /has ended/.test(text()) && !!byText('button', 'Connect Boardsesh') && !localStorage.getItem('boardseshTokens'), text());
    site.revoked = false;
    tokens();
    await open();
    byText('button', 'Disconnect Boardsesh').click();
    await until(() => byText('button', 'Connect Boardsesh'));
    eq('disconnecting tells Boardsesh and forgets', [site.calls.at(-1).method, site.calls.at(-1).path, localStorage.getItem('boardseshTokens')], ['DELETE', '/v1/connection', null]);
    eq('the climbs stay', db.climbs.length, count);
}

finish(async () => {
    localStorage.removeItem('boardseshTokens');
    await until(() => byText('button', 'Begin Expedition'));
    await connecting();
    await answers();
    await reviewing();
    await again();
});

// Asks whether a connector (your AI) may log climbs. Supabase opens the app
// with ?authorization_id=... when one wants access; VOICE.md explains it.
//
// data:    { approval: state.approval (see state.js) }
// actions: { answer(allow), retry() }

import { h } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { loadError } from '../components/load-error.js';

const KNOWN = ['claude.ai', 'claude.com'];

/** The site a request goes back to, or '' if its address can't be read. */
function siteOf(url) {
    try { return new URL(url).hostname; } catch { return ''; }
}

export function render(container, { approval }, actions) {
    container.replaceChildren(
        topbar({ title: 'Incoming Request' }),
        h('div', { class: 'screen__body' }, content(approval, actions)));
}

function content(a, actions) {
    if (a.loading) return h('p', { class: 'empty' }, 'Scanning…');
    if (a.error) return loadError(a.error, actions.retry);
    const site = siteOf(a.redirectUrl);
    return [
        h('p', { class: 'approve__who' }, `${a.name || 'An app'} wants to connect to your log.`),
        h('p', { class: 'approve__site mono' }, site ? `Answers to ${site}` : 'Its address is unknown'),
        !KNOWN.includes(site) && h('p', { class: 'error-text', role: 'alert' },
            'This isn’t Claude’s address. Refuse it unless you set it up yourself.'),
        h('div', { class: 'approve__list' },
            h('h2', { class: 'section-title' }, 'It can'),
            h('p', {}, 'Read your sessions, climbs and training.'),
            h('p', {}, 'Log climbs, and fix the ones it logged for 24 hours.'),
            h('h2', { class: 'section-title' }, 'It can’t'),
            h('p', {}, 'Change anything you logged yourself, or delete anything.')),
        h('button', { type: 'button', class: 'btn btn--primary', disabled: a.busy, onClick: () => actions.answer(true) },
            a.busy ? 'Answering…' : 'Allow'),
        h('button', { type: 'button', class: 'btn btn--secondary', disabled: a.busy, onClick: () => actions.answer(false) }, 'Refuse'),
    ];
}

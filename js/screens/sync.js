// Sync Boards: what's new in Boardsesh, checked before it's saved.
//
// data: { today, locations, connected, sync: state.sync (see state.js) }
// actions: { back(), connect(), disconnect(), load(), toggleGroup(key), openGroup(key),
//            setGym(key, gym), setClimb(externalId, patch), toggleChange(climbId), save() }

import { h } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { loadError } from '../components/load-error.js';
import { GRADES } from '../logic/grades.js';
import { EFFORTS } from '../logic/climb-rules.js';
import { formatLongDate } from '../logic/format.js';

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function render(container, data, actions) {
    const { sync } = data;
    const chosen = sync.groups.filter(g => g.on).reduce((n, g) => n + g.climbs.length, 0) + sync.changes.filter(c => c.on).length;
    const saving = sync.phase === 'saving';
    container.replaceChildren(...[
        topbar({ title: 'Sync Boards', onBack: actions.back }),
        h('div', { class: 'screen__body sync' }, content(data, actions)),
        (sync.phase === 'review' || saving) && chosen > 0 && h('div', { class: 'bottom-bar' },
            h('button', { type: 'button', class: 'btn btn--primary btn--bar', disabled: saving, onClick: actions.save },
                saving ? 'Saving…' : `Save ${count(chosen, sync.changes.some(c => c.on) ? 'Entry' : 'Climb').replace('Entrys', 'Entries')}`)),
    ].filter(Boolean));
}

function content(data, actions) {
    const { sync, connected } = data;
    if (sync.phase === 'connecting') return h('p', { class: 'empty' }, 'Opening a channel to Boardsesh…');
    if (!connected) return connect(sync, actions);
    if (sync.phase === 'loading') {
        return h('p', { class: 'empty', role: 'status' }, sync.found ? `Scanning… ${count(sync.found, 'climb')} found` : 'Scanning…');
    }
    if (sync.phase === 'done') return done(sync, actions);
    if (sync.error) return loadError(sync.error, actions.load);

    const nothing = !sync.groups.length && !sync.changes.length;
    return [
        h('p', { class: 'sync__summary' }, summary(sync, nothing)),
        sync.groups.map(group => groupCard(group, data, actions)),
        sync.changes.length > 0 && changesCard(sync.changes, actions),
        nothing && h('button', { type: 'button', class: 'btn btn--secondary', onClick: actions.load }, 'Scan Again'),
        h('button', { type: 'button', class: 'link-btn link-btn--quiet', onClick: actions.disconnect }, 'Disconnect Boardsesh'),
    ];
}

function connect(sync, actions) {
    return [
        sync.error && h('p', { class: 'error-text', role: 'alert' }, sync.error),
        h('p', { class: 'sync__intro' }, 'Bring your board climbs in from Boardsesh.'),
        h('p', {}, 'You’ll sign in on Boardsesh’s own site. This app can then read your logbook there, and can’t change it.'),
        h('button', { type: 'button', class: 'btn btn--primary', onClick: actions.connect }, 'Connect Boardsesh'),
    ];
}

function done(sync, actions) {
    return [
        h('p', { class: 'sync__summary' }, sync.saved ? `${count(sync.saved, 'climb')} saved to your log.` : 'Your log is updated.'),
        h('button', { type: 'button', class: 'btn btn--primary', onClick: actions.back }, 'Back to the Log'),
    ];
}

function summary(sync, nothing) {
    const fresh = sync.groups.reduce((n, g) => n + g.climbs.length, 0);
    return [
        nothing ? 'Nothing new.' : fresh ? `${count(fresh, 'new climb')}.` : '',
        sync.known ? `${sync.known} already in your log.` : '',
        sync.leftOut ? `${sync.leftOut} left out: from a board this log doesn’t have, or without a name.` : '',
    ].filter(Boolean).join(' ');
}

function checkbox(id, label, checked, disabled, onChange) {
    return h('label', { class: 'sync__check', for: id },
        h('input', { type: 'checkbox', id, checked, disabled, onChange }), h('span', {}, label));
}

function groupCard(group, { today, locations, sync }, actions) {
    const busy = sync.phase === 'saving';
    const open = sync.open.includes(group.key);
    const id = `sync-${group.key.replace(/[^\w-]/g, '-')}`;
    const missing = group.climbs.filter(c => !c.grade).length;
    return h('section', { class: ['sync__group', !group.on && 'sync__group--off'] },
        checkbox(id, `${formatLongDate(group.date, today)} · ${group.board}`, group.on, busy, () => actions.toggleGroup(group.key)),
        group.on && h('div', { class: 'field' },
            h('label', { class: 'field__label', for: `${id}-gym` }, 'Destination'),
            h('select', { id: `${id}-gym`, class: 'field__select', disabled: busy, onChange: (e) => actions.setGym(group.key, e.target.value) },
                h('option', { value: '' }, 'Choose destination'),
                locations.map(name => h('option', { value: name, selected: name === group.gym }, name)))),
        group.on && h('button', { type: 'button', class: 'link-btn', 'aria-expanded': open ? 'true' : 'false', onClick: () => actions.openGroup(group.key) },
            `${open ? 'Hide' : 'Show'} ${count(group.climbs.length, 'climb')}${missing && !open ? ` (${missing} without a grade)` : ''}`),
        group.on && open && h('div', { class: 'card' }, group.climbs.map(c => climbRow(c, busy, actions))));
}

const tries = (c) => (c.sendStatus === 'Flash' ? 'Flash' : `${c.sendStatus} · ${c.attempts} ${c.attempts === 1 ? 'try' : 'tries'}`);

function climbRow(c, busy, actions) {
    const pick = (label, options, value, onChange) => h('select', { class: 'sync__pick', 'aria-label': `${label}: ${c.boulderName}`, disabled: busy, onChange: (e) => onChange(e.target.value) },
        h('option', { value: '' }, label), options.map(o => h('option', { value: o, selected: o === value }, o)));
    return h('div', { class: 'sync__climb' },
        h('span', { class: 'climb-row__grade mono' }, c.grade || '–'),
        h('span', { class: 'climb-row__text' },
            h('span', { class: 'climb-row__name' }, c.boulderName),
            h('span', { class: 'climb-row__details' }, [`${c.boardAngle}°`, tries(c), c.isRepeat && 'Repeat'].filter(Boolean).join(' · '))),
        c.gradeMissing
            ? pick('Grade', GRADES, c.grade, (grade) => actions.setClimb(c.externalId, { grade }))
            : pick('Effort', EFFORTS, c.effort, (effort) => actions.setClimb(c.externalId, { effort })));
}

function changesCard(changes, actions) {
    return h('section', { class: 'sync__group' },
        h('h2', { class: 'section-title' }, 'Changed in Boardsesh'),
        changes.map(c => checkbox(`sync-change-${c.climbId}`,
            `${c.boulderName}: ${tries(c.old)}, ${c.old.boardAngle}° → ${tries(c.next)}, ${c.next.boardAngle}°`, c.on, false, () => actions.toggleChange(c.climbId))));
}

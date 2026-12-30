// A bottom sheet that confirms a delete:
// dimmed screen, title, what will be lost, a red confirm button and Cancel.
// Used by Edit Climb, Delete Set and Delete Session. With danger: false and its
// own labels it asks about something else: ending a hangboard session.

import { h } from '../dom.js';

export function confirmSheet({ title, text, confirmLabel, busy = false, onConfirm, onCancel,
    danger = true, busyLabel = 'Deleting…', cancelLabel = 'Cancel' }) {
    return h('div', { class: 'sheet' },
        h('div', { class: 'sheet__backdrop', onClick: busy ? null : onCancel }),
        h('div', { class: 'sheet__panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title' },
            h('h2', { id: 'sheet-title', class: 'sheet__title' }, title),
            h('p', { class: 'sheet__text' }, text),
            h('button', { type: 'button', class: ['btn', danger ? 'btn--danger' : 'btn--primary', 'btn--bar'], disabled: busy, onClick: onConfirm },
                busy ? busyLabel : confirmLabel),
            h('button', { type: 'button', class: 'btn btn--secondary', disabled: busy, onClick: onCancel }, cancelLabel),
        ),
    );
}

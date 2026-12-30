// The hangboard session clock at the top of a training session: the overall
// time, and after a rep the rest time in large numbers. It stays in view while
// the page scrolls. Like the hang timer, it counts without redrawing the screen.

import { h } from '../dom.js';
import { clockText } from '../logic/session-clock.js';

const TOTAL_ID = 'clock-total', REST_ID = 'clock-rest';

/** total and rest: seconds; rest is null before the first rep. */
export function sessionClock({ total, rest }) {
    return h('div', { class: ['clock', rest !== null && 'clock--rest'], role: 'timer', 'aria-label': 'Hangboard session' },
        rest !== null && h('div', { class: 'clock__rest' },
            h('span', { class: 'clock__label' }, 'Rest'),
            h('span', { id: REST_ID, class: 'clock__big mono' }, clockText(rest))),
        h('div', { class: 'clock__total' },
            h('span', { class: 'clock__label' }, 'Session'),
            h('span', { id: TOTAL_ID, class: 'mono' }, clockText(total))),
    );
}

/** Puts the current times on the clock. False when there's no clock on screen. */
export function showClock({ total, rest }) {
    const el = document.getElementById(TOTAL_ID);
    if (!el) return false;
    el.textContent = clockText(total);
    const restEl = document.getElementById(REST_ID);
    if (restEl && rest !== null) restEl.textContent = clockText(rest);
    return true;
}

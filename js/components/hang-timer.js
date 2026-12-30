// The full-screen hang timer: a "get ready" count, then the hang, then a
// question: completed or failed? Used by the training session's hangboard card.
//
// timer: { phase: 'ready' | 'hang' | 'ask', endsAt, goal, held } (see state.js)
//
// The count changes every second through showSeconds(), without redrawing the
// screen: replacing the Stop button under a finger would lose the tap.

import { h } from '../dom.js';
import { stepper } from './stepper.js';

const COUNT_ID = 'hang-count';

export function hangTimer({ timer, seconds, busy, summary, actions }) {
    if (timer.phase === 'ask') return askPanel(timer, busy, summary, actions);
    const ready = timer.phase === 'ready';
    return h('div', {
        class: ['hang', ready ? 'hang--ready' : 'hang--on'],
        role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Hang timer',
    },
        h('p', { class: 'hang__phase', 'aria-live': 'assertive' }, ready ? 'Get ready' : 'Hang'),
        h('p', { id: COUNT_ID, class: 'hang__count mono' }, seconds),
        h('p', { class: 'hang__summary mono' }, summary),
        h('button', {
            type: 'button', class: 'btn btn--secondary hang__stop',
            onClick: ready ? actions.cancelTimer : actions.stopHang,
        }, ready ? 'Cancel' : 'Stop'),
    );
}

/** Puts the current second on the timer that's showing. */
export function showSeconds(seconds) {
    const el = document.getElementById(COUNT_ID);
    if (el && el.textContent !== String(seconds)) el.textContent = seconds;
}

function askPanel(timer, busy, summary, actions) {
    return h('div', { class: 'sheet' },
        h('div', { class: 'sheet__backdrop' }),
        h('div', { class: 'sheet__panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'hang-title' },
            h('h2', { id: 'hang-title', class: 'sheet__title' }, 'How did it go?'),
            h('p', { class: 'hang__goal mono' }, summary),
            stepper({
                label: 'Seconds held', noun: 'seconds held', value: timer.held, min: 0, max: timer.goal,
                onChange: actions.setHeld,
            }),
            h('div', { class: 'hang__result' },
                h('button', { type: 'button', class: 'btn btn--outline-danger', disabled: busy, onClick: () => actions.finishHang(false) }, 'Failed'),
                h('button', { type: 'button', class: 'btn btn--primary', disabled: busy, onClick: () => actions.finishHang(true) }, 'Completed'),
            ),
            h('button', { type: 'button', class: 'link-btn', disabled: busy, onClick: actions.cancelTimer },
                busy ? 'Logging…' : 'Don’t log this rep'),
        ),
    );
}

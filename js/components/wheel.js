// A wheel picker, like the drum on a phone's timer: values you flick up or down
// (or drag with a mouse), curving away above and below the picked one in the
// middle. Used for the hangboard's weight, edge and times.
//
// Picking a value must not redraw the screen, or the wheel would stop under
// the finger, so onPick stores it with { quiet: true } and the wheel marks the
// picked value itself. After showing a screen with wheels, call placeWheels():
// an element can only be scrolled once it's on the page.

import { h } from '../dom.js';

/**
 * values: numbers, in order; value: the picked one, or null (shown as '–').
 * A value that isn't in the list (saved before the steps changed) is added to it.
 * text(v): how a value is shown. onPick(v) runs when another value reaches the middle.
 */
export function wheel({ label, value, values, onPick, text = String }) {
    let items = values;
    if (value === null) items = [null, ...values];
    else if (!values.includes(value)) items = [...values, value].sort((a, b) => a - b);
    const shown = (v) => (v === null ? '–' : text(v));
    let picked = items.indexOf(value);

    const options = items.map((v, i) => h('div', {
        class: itemClass(i - picked), 'aria-hidden': 'true',
        onClick: () => list.scrollTo({ top: i * rowHeight(list), behavior: 'smooth' }),
    }, shown(v)));

    const list = h('div', {
        class: 'wheel__list mono', tabindex: 0, role: 'spinbutton', 'aria-label': label,
        'aria-valuenow': value, 'aria-valuetext': shown(value),
        'aria-valuemin': values[0], 'aria-valuemax': values.at(-1),
        'data-index': picked,
        onScroll: () => {
            const row = rowHeight(list);
            if (!row) return;
            const i = Math.min(items.length - 1, Math.max(0, Math.round(list.scrollTop / row)));
            if (i === picked) return;
            const before = picked;
            picked = i;
            for (const at of [before, i]) {
                for (let n = Math.max(0, at - 2); n <= Math.min(items.length - 1, at + 2); n++) {
                    options[n].className = itemClass(n - picked);
                }
            }
            list.dataset.index = i;
            list.setAttribute('aria-valuetext', shown(items[i]));
            if (items[i] === null) return;
            list.setAttribute('aria-valuenow', items[i]);
            onPick(items[i]);
        },
        onKeydown: (e) => {
            const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
            if (!by) return;
            e.preventDefault();
            list.scrollTop = (picked + by) * rowHeight(list);
        },
        onPointerdown: (e) => { if (e.pointerType === 'mouse' && e.button === 0) dragWith(list, e, () => picked); },
    }, options);

    return h('div', { class: 'wheel' },
        h('span', { class: 'wheel__label' }, label),
        h('div', { class: 'wheel__window' }, list));
}

/** How an item looks by its distance from the picked one: the middle, one away, two away or hidden. */
function itemClass(away) {
    const kind = ['on', 'near', 'far'][Math.abs(away)];
    return `wheel__item${kind ? ` wheel__item--${kind}` : ''}${kind && away ? (away < 0 ? ' wheel__item--above' : ' wheel__item--below') : ''}`;
}

/** Turns the wheel with a held mouse button. Touch and trackpads already scroll it. */
function dragWith(list, down, picked) {
    const from = list.scrollTop;
    let dragging = false;
    const move = (e) => {
        const by = down.clientY - e.clientY;
        if (!dragging && Math.abs(by) < 4) return;   // still a click on a value
        if (!dragging) {
            dragging = true;
            list.setPointerCapture(down.pointerId);   // so letting go doesn't click a value
            list.classList.add('wheel__list--drag');
        }
        list.scrollTop = from + by;
    };
    const end = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        if (!dragging) return;
        list.scrollTo({ top: picked() * rowHeight(list), behavior: 'smooth' });
        setTimeout(() => list.classList.remove('wheel__list--drag'), 300);   // snapping again once it has settled
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
}

const rowHeight = (list) => list.firstElementChild.offsetHeight;

/** Turns every wheel on the page to its picked value. */
export function placeWheels(container) {
    for (const list of container.querySelectorAll('.wheel__list')) {
        list.scrollTop = Number(list.dataset.index) * rowHeight(list);
    }
}

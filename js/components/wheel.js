// A wheel picker: a short list of values you flick up or down, with the picked
// one in the middle. Used for the hangboard's weight, edge and times.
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
        class: ['wheel__item', i === picked && 'wheel__item--on'], 'aria-hidden': 'true',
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
            options[picked].classList.remove('wheel__item--on');
            options[i].classList.add('wheel__item--on');
            picked = i;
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
    }, options);

    return h('div', { class: 'wheel' },
        h('span', { class: 'wheel__label' }, label),
        h('div', { class: 'wheel__window' }, list));
}

const rowHeight = (list) => list.firstElementChild.offsetHeight;

/** Turns every wheel on the page to its picked value. */
export function placeWheels(container) {
    for (const list of container.querySelectorAll('.wheel__list')) {
        list.scrollTop = Number(list.dataset.index) * rowHeight(list);
    }
}

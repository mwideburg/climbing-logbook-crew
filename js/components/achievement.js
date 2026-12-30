// The achievement pop-up under the header. It goes away by itself or when
// tapped, and never blocks the screen behind it.

import { h } from '../dom.js';

const SHOWN_FOR = 9000;
let timer = null;

/** achievement: { titles, lines } from logic/achievements.js. */
export function showAchievement({ titles, lines }) {
    const box = document.getElementById('achievement');
    if (!box) return;
    clearTimeout(timer);
    const close = () => {
        clearTimeout(timer);
        box.replaceChildren();
    };
    box.replaceChildren(h('button', { type: 'button', class: 'achievement__card', onClick: close },
        h('span', { class: 'achievement__title' }, titles.join(' + ')),
        h('span', { class: 'achievement__body' },
            lines.map(line => h('span', { class: 'achievement__line' }, line)),
            h('span', { class: 'achievement__hint' }, 'Tap to dismiss'))));
    timer = setTimeout(close, SHOWN_FOR);
}

// Cardio Setup: the weekly goal, heart rate zones, and the phone that sends workouts.
//
// data: { today, settings (null while loading), setup: { busy, error, newKey (shown once, until you leave) }, address (the cardio function's) }
// actions: { back(), save({ weeklyDays, birthYear, maxHr }), makeKey(), copy(text), retry() }

import { h } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { loadError } from '../components/load-error.js';
import { maxHeartRate } from '../logic/cardio.js';
import { formatShortDate, localToday } from '../logic/format.js';

export function render(container, data, actions) {
    container.replaceChildren(
        topbar({ title: 'Cardio Setup', onBack: actions.back }),
        h('div', { class: 'screen__body stats' }, content(data, actions)),
    );
}

function content({ today, settings, setup, address }, actions) {
    if (!settings) return setup.error ? loadError('Couldn’t load your settings.', actions.retry) : h('p', { class: 'empty' }, 'Scanning…');
    const max = maxHeartRate({ birthYear: settings.birthYear }, today);
    const goal = h('select', { id: 'cardio-goal', class: 'field__select' },
        [1, 2, 3, 4, 5, 6, 7].map(n => h('option', { value: n, selected: n === settings.weeklyDays }, n === 1 ? '1 day' : `${n} days`)));
    const year = number('cardio-year', settings.birthYear, 'Such as 1990');
    const beats = number('cardio-max', settings.maxHr, max ? `Estimated: ${max.bpm}` : 'Estimated from your age');
    const value = (box) => (box.value.trim() === '' ? null : Number(box.value));
    return [
        h('section', { class: 'stats__section' },
            h('h2', { class: 'section-title' }, 'Goal and Zones'),
            field('cardio-goal', 'Days a week', goal),
            field('cardio-year', 'Birth year', year),
            field('cardio-max', 'Max heart rate, if you know it', beats),
            h('button', { type: 'button', class: 'btn btn--primary', disabled: setup.busy,
                onClick: () => actions.save({ weeklyDays: Number(goal.value), birthYear: value(year), maxHr: value(beats) }) }, 'Save')),
        h('section', { class: 'stats__section' },
            h('h2', { class: 'section-title' }, 'Your Phone'),
            h('p', { class: 'stats__text' }, 'Health Auto Export on your iPhone sends your workouts here. CARDIO.md has the steps.'),
            copyable('Address', address, actions),
            setup.newKey
                ? [copyable('Authorization header', `Bearer ${setup.newKey}`, actions),
                    h('p', { class: 'stats__text' }, 'Copy it now: it’s shown only this once. Keep it private. It can only add cardio.')]
                : h('p', { class: 'stats__text' }, settings.keyMadeAt
                    ? `Your phone key was made on ${formatShortDate(localToday(new Date(settings.keyMadeAt)), today)}. A new one replaces it, and your phone needs the new one.`
                    : 'Your phone needs a key of its own.'),
            !setup.newKey && h('button', { type: 'button', class: 'btn btn--secondary', disabled: setup.busy, onClick: actions.makeKey },
                settings.keyMadeAt ? 'Replace Phone Key' : 'Make Phone Key')),
    ];
}

const field = (id, label, control) => h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), control);
const number = (id, value, placeholder) => h('input', { id, class: 'field__input', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: value ?? '', placeholder });

function copyable(label, text, actions) {
    return h('div', { class: 'field' },
        h('span', { class: 'field__label' }, label),
        h('p', { class: 'copyable' }, text),
        h('button', { type: 'button', class: 'btn-small copyable__btn', onClick: () => actions.copy(text) }, 'Copy'));
}

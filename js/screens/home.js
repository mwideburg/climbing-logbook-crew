// Home: location, start buttons, Recent Sessions.
//
// data: {
//   today,              'YYYY-MM-DD'
//   locations,          string[] or null while loading
//   selectedLocation,   '' when none chosen
//   recentSessions,     session[] or null while loading
//   error,              string or null (Recent Sessions failed to load)
//   locationsError,     string or null
//   canSync,            whether Boardsesh is set up
// }
// actions: { selectLocation(name), startClimbing(), startTraining(),
//            openSession(id), viewAll(), viewStats(), viewCardio(), syncBoards(), retry(), signOut() }

import { h } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { loadError } from '../components/load-error.js';
import { sessionRow } from '../components/session-row.js';
import { formatLongDate } from '../logic/format.js';

export function render(container, data, actions) {
    container.replaceChildren(
        topbar({ title: 'Captain’s Log', date: formatLongDate(data.today, data.today) }),
        h('div', { class: 'screen__body' },
            locationField(data, actions),
            h('div', { class: 'home__start' },
                h('button', { type: 'button', class: 'btn btn--primary', onClick: actions.startClimbing },
                    'Begin Expedition'),
                h('button', { type: 'button', class: 'btn btn--amber', onClick: actions.startTraining },
                    'Begin Holodeck Training'),
                h('button', { type: 'button', class: 'btn btn--secondary', onClick: actions.viewStats }, 'Mission Stats'),
                h('button', { type: 'button', class: 'btn btn--secondary', onClick: actions.viewCardio }, 'Cardio'),
                data.canSync && h('button', { type: 'button', class: 'btn btn--secondary', onClick: actions.syncBoards },
                    'Sync Boards'),
            ),
            recentSessions(data, actions),
            h('div', { class: 'home__footer' },
                h('button', { type: 'button', class: 'link-btn link-btn--quiet', onClick: actions.signOut },
                    'Sign Out')),
        ),
    );
}

function locationField(data, actions) {
    const loading = data.locations === null;
    const failed = loading && data.locationsError;
    const options = loading
        ? [h('option', { value: '' }, failed ? 'Choose destination' : 'Scanning…')]
        : [
            h('option', { value: '' }, 'Choose destination'),
            ...data.locations.map(name =>
                h('option', { value: name, selected: name === data.selectedLocation }, name)),
        ];
    return h('div', { class: 'field' },
        h('label', { class: 'field__label', for: 'home-location' }, 'Destination'),
        h('select', {
            id: 'home-location',
            class: 'field__select',
            disabled: loading,
            onChange: (e) => actions.selectLocation(e.target.value),
        }, options),
        failed && loadError('Couldn’t load locations.', actions.retry),
    );
}

function recentSessions(data, actions) {
    let list;
    if (data.recentSessions === null) {
        list = data.error ? null : h('p', { class: 'empty' }, 'Scanning…');
    } else if (data.recentSessions.length === 0) {
        list = h('p', { class: 'empty' }, 'The log is empty. Go climb something.');
    } else {
        list = data.recentSessions.map(s => sessionRow(s, data.today, actions.openSession));
    }
    return h('section', { class: 'home__recent' },
        h('h2', { class: 'home__recent-title' }, 'Recent Log Entries'),
        data.error && loadError('Couldn’t load sessions.', actions.retry),
        list && h('div', { class: 'card' }, list),
        h('button', { type: 'button', class: 'link-btn home__view-all', onClick: actions.viewAll },
            'View Full Log'),
    );
}

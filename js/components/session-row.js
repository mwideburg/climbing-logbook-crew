// One session in a list: type marker, name, date. Used by Home and All Sessions.

import { h } from '../dom.js';
import { formatShortDate, sessionName } from '../logic/format.js';
import { totalText } from '../logic/session-clock.js';

/** session: { sessionId, sessionType, date, location, hangTotal (seconds) | null }; onOpen(sessionId). */
export function sessionRow(session, today, onOpen) {
    const isTraining = session.sessionType === 'training';
    const hasTime = session.hangTotal !== null && session.hangTotal !== undefined;   // hangboard time
    return h('button', {
        type: 'button',
        class: 'session-row',
        onClick: () => onOpen(session.sessionId),
    },
        h('span', { class: ['session-row__marker', isTraining && 'session-row__marker--training'] }),
        h('span', { class: 'session-row__name' }, sessionName(session),
            hasTime && h('span', { class: 'session-row__time' }, ` · ${totalText(session.hangTotal)}`)),
        h('span', { class: 'session-row__date mono' }, formatShortDate(session.date, today)),
    );
}

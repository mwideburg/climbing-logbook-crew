// Shown instead of the app while config.js can't be used.
//
// data: { problem: 'missing' | 'secret' }

import { h } from '../dom.js';
import { topbar } from '../components/topbar.js';

const TEXT = {
    missing: 'Finish setup: put your Supabase project’s URL and publishable key in config.js (SETUP.md, step 5). '
        + 'If you already did, check that both values still have quote marks around them, then wait 10 minutes and reload.',
    secret: 'config.js has a secret key. It gives anyone full access to your data, and config.js is public. '
        + 'Delete that key in Supabase now (Settings, API Keys), then put the publishable key in config.js.',
};

export function render(container, data) {
    container.replaceChildren(
        topbar({ title: 'Captain’s Log' }),
        h('div', { class: 'screen__body' },
            h('div', { class: 'load-error' },
                h('p', { class: 'error-text', role: 'alert' }, TEXT[data.problem]))),
    );
}

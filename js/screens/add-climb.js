// Add Climb and Edit Climb: grade, boulder name, send status, attempts,
// Project and Performance Highlight, notes. Opens over a climbing session,
// which is already saved by the time this screen shows.
// Edit Climb (form.climbId set) is the same form, prefilled, with Save
// Changes and Delete Climb (which asks first, in a bottom sheet).
//
// data:    { form: state.addClimb (see state.js), tags: this gym's color tags }
// actions: { close(), retry(), set(patch), setText(patch), log(),
//            askDelete(), cancelDelete(), confirmDelete() }
//   set() re-renders (buttons, stepper, checkboxes); setText() doesn't (typing).

import { h, icon, show } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { stepper } from '../components/stepper.js';
import { loadError } from '../components/load-error.js';
import { confirmSheet } from '../components/confirm-sheet.js';
import { climbName } from '../logic/format.js';
import { GRADES } from '../logic/grades.js';
import { SEND_STATUSES } from '../fields.js';
import { BOARDS, EFFORTS, HOLD_TYPES, ANGLES } from '../logic/climb-rules.js';

const CHECK = 'M5 12l5 5 9-10';

export function render(container, data, actions) {
    const f = data.form;
    const editing = !!f.climbId;
    const header = topbar({ title: editing ? 'Edit Climb' : 'Add Climb', onClose: actions.close });

    if (f.loading || f.notFound || f.loadError) {
        show(container, header, h('div', { class: 'screen__body' },
            f.loadError ? loadError(f.loadError, actions.retry)
                : h('p', { class: 'empty' }, f.loading ? 'Scanning…' : 'This climb doesn’t exist any more.')));
        return;
    }

    const busy = f.saving || f.deleting;
    show(container,
        header,
        h('div', { class: 'screen__body screen__body--with-bar add-climb' },
            h('div', { class: 'add-climb__top' },
                gradeField(f, actions),
                h('div', { class: 'field add-climb__name' },
                    h('label', { class: 'field__label', for: 'climb-name' }, 'Boulder Name (optional)'),
                    h('input', {
                        id: 'climb-name', class: 'field__input', type: 'text', value: f.boulderName,
                        autocomplete: 'off', autocapitalize: 'words',
                        onInput: (e) => actions.setText({ boulderName: e.target.value }),
                    })),
            ),
            whereFields(f, data.tags, actions),
            sendStatusField(f, actions),
            stepper({
                label: 'Attempts', value: f.attempts, min: 1, max: 999,
                onChange: (attempts) => actions.set({ attempts }),
            }),
            effortField(f, actions),
            h('div', { class: 'card' },
                checkRow('Repeat (sent it before)', 'climb-repeat', f.isRepeat, (v) => actions.set({ isRepeat: v })),
                checkRow('Project', 'climb-project', f.isProject, (v) => actions.set({ isProject: v })),
                checkRow('Performance Highlight', 'climb-highlight', f.performanceHighlight,
                    (v) => actions.set({ performanceHighlight: v })),
            ),
            f.isProject && stepper({
                label: 'Sessions it took', value: f.sessionsTaken, min: 0, max: 999, noun: 'sessions',
                onChange: (n) => actions.set({ sessionsTaken: n || null }),
            }),
            holdsField(f, actions),
            h('div', { class: 'field' },
                h('label', { class: 'field__label', for: 'climb-notes' }, 'Notes'),
                h('textarea', {
                    id: 'climb-notes', class: 'field__textarea add-climb__notes', value: f.notes,
                    placeholder: 'Beta, technique, thoughts...',
                    onInput: (e) => actions.setText({ notes: e.target.value }),
                })),
            f.said && h('p', { class: 'add-climb__said' }, `You said: “${f.said}”`),
            editing && h('button', {
                type: 'button', class: 'link-btn link-btn--danger add-climb__delete',
                disabled: busy, onClick: actions.askDelete,
            }, 'Delete Climb'),
        ),
        h('div', { class: 'bottom-bar' },
            h('button', {
                type: 'button', class: 'btn btn--primary btn--bar',
                disabled: busy, onClick: actions.log,
            }, saveLabel(f, editing))),
        // show (unlike h) would print a bare `false`, so add the sheet only when open.
        ...(f.confirmingDelete ? [confirmSheet({
            title: 'Delete this climb?',
            text: `${climbName(f.original.boulderName, f.original.grade)}${f.original.grade ? ` (${f.original.grade})` : ''} will be deleted. This can’t be undone.`,
            confirmLabel: 'Delete Climb',
            busy: f.deleting,
            onConfirm: actions.confirmDelete,
            onCancel: actions.cancelDelete,
        })] : []),
    );
}

function saveLabel(f, editing) {
    if (editing) return f.saving ? 'Saving…' : 'Save Changes';
    return f.saving ? 'Logging…' : 'Log Climb';
}

function gradeField(f, actions) {
    return h('div', { class: 'field add-climb__grade' },
        h('label', { class: 'field__label', for: 'climb-grade' }, f.gradeEstimated ? 'Grade (est.)' : 'Grade'),
        h('select', {
            id: 'climb-grade', class: 'field__select mono',
            onChange: (e) => actions.set({ grade: e.target.value }),
        },
            h('option', { value: '', disabled: true, selected: !f.grade }, '–'),
            GRADES.map(g => h('option', { value: g, selected: g === f.grade }, g)),
        ));
}

/** A select in a labelled field. options: [value, text] pairs. */
function selectField(id, label, options, chosen, onChange) {
    return h('div', { class: 'field' },
        h('label', { class: 'field__label', for: id }, label),
        h('select', { id, class: 'field__select', onChange: (e) => onChange(e.target.value) },
            options.map(([value, text]) => h('option', { value, selected: value === chosen }, text))));
}

const capital = (word) => word[0].toUpperCase() + word.slice(1);

/** The board and its angle, or the gym's color tag. A climb has one or the other. */
function whereFields(f, tags, actions) {
    const colors = tags.map(t => t.color);
    if (f.tagColor && !colors.includes(f.tagColor)) colors.push(f.tagColor);
    const angles = f.boardAngle === null || ANGLES.includes(f.boardAngle) ? ANGLES : [...ANGLES, f.boardAngle].sort((a, b) => a - b);
    return h('div', { class: 'add-climb__where' },
        colors.length > 0 && !f.board && selectField('climb-tag', 'Color Tag',
            [['', 'None'], ...colors.map(c => [c, capital(c)])], f.tagColor, (tagColor) => actions.set({ tagColor })),
        !f.tagColor && selectField('climb-board', 'Board',
            [['', 'None'], ...BOARDS.map(b => [b, b])], f.board, (board) => actions.set({ board })),
        f.board && selectField('climb-angle', 'Angle',
            [['', '–'], ...angles.map(a => [String(a), `${a}°`])], f.boardAngle === null ? '' : String(f.boardAngle),
            (angle) => actions.set({ boardAngle: angle === '' ? null : Number(angle) })),
    );
}

/** Tapping the chosen effort again clears it (effort is optional). */
function effortField(f, actions) {
    return h('div', { class: 'field', role: 'group', 'aria-label': 'Effort' },
        h('span', { class: 'field__label' }, 'Effort'),
        h('div', { class: 'segmented' }, EFFORTS.map(effort => {
            const on = f.effort === effort;
            return h('button', {
                type: 'button', class: ['segmented__btn', on && 'segmented__btn--on'], 'aria-pressed': on ? 'true' : 'false',
                onClick: () => actions.set({ effort: on ? '' : effort }),
            }, effort);
        })));
}

function holdsField(f, actions) {
    return h('div', { class: 'field', role: 'group', 'aria-label': 'Holds' },
        h('span', { class: 'field__label' }, 'Holds'),
        h('div', { class: 'chips' }, HOLD_TYPES.map(hold => {
            const on = f.holdTypes.includes(hold);
            return h('button', {
                type: 'button', class: ['chip', on && 'chip--on'], 'aria-pressed': on ? 'true' : 'false',
                onClick: () => actions.set({ holdTypes: on ? f.holdTypes.filter(x => x !== hold) : [...f.holdTypes, hold] }),
            }, hold);
        })));
}

function sendStatusField(f, actions) {
    return h('div', { class: 'field', role: 'group', 'aria-label': 'Send Status' },
        h('span', { class: 'field__label' }, 'Send Status'),
        h('div', { class: 'segmented' },
            SEND_STATUSES.map(status => {
                const on = f.sendStatus === status;
                return h('button', {
                    type: 'button',
                    class: ['segmented__btn', on && 'segmented__btn--on'],
                    'aria-pressed': on ? 'true' : 'false',
                    onClick: () => actions.set({ sendStatus: status }),
                }, status);
            })),
    );
}

function checkRow(label, id, checked, onChange) {
    return h('label', { class: 'check-row', for: id },
        h('span', {}, label),
        h('input', {
            id, type: 'checkbox', class: 'check-row__input', checked,
            onChange: (e) => onChange(e.target.checked),
        }),
        h('span', { class: 'check-row__box', 'aria-hidden': 'true' }, icon(CHECK, 18)),
    );
}

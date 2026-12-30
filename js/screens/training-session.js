// Training session: date,
// one card per exercise, Add Exercise, rating, Training Notes, Save Session.
// Sets are optional: a session can be saved with just a rating and notes.
// A session opened from a list says Save Changes; once saved, Delete Session
// sits below the content and asks first in a bottom sheet.
//
// The open exercise's card shows its "Last:" line, the sets logged so far
// and big Reps and Weight steppers with "Log Set N". Other exercises
// collapse to a summary row; tapping one opens it. Tapping a set row edits
// that set in place (steppers, Delete Set, Done).
//
// data: {
//   today,       'YYYY-MM-DD'
//   now,         the time in milliseconds, for the hang timer
//   clock,       { total, rest } for the hangboard clock, or null to hide it
//   running,     whether the hangboard clock is running, so Save Session ends it
//   readySeconds,   the count before a hang: 5 or 10
//   session,     state.training (see state.js)
//   exercises,   active exercise names, or null while loading
//   exercisesError,   string or null
// }
// actions: { back(), setDate(iso), setRating(n | null), setNotes(text),
//            addExercise(name), changeExercise(from, to), removeExercise(name),
//            openExercise(name), stepReps(target, delta), stepWeight(target, delta),
//            pickWeight(target, n), pickEdge(target, n), pickHang(target, n), setReady(n),
//            startHang(), askHang(), stopHang(), cancelTimer(), setHeld(n),
//            finishHang(completed), setCompleted(bool), pickHeld(n) (hangboard only),
//            typeWeight(target, text), logSet(), editSet(trainingId), doneEdit(),
//            askDeleteSet(), cancelDeleteSet(), confirmDeleteSet(), save(), keepGoing(), retry(),
//            retryExercises(),
//            askDeleteSession(), cancelDeleteSession(), confirmDeleteSession() }
//   target is 'entry' (the next set) or 'edit' (the set being edited).

import { h, icon, show } from '../dom.js';
import { topbar } from '../components/topbar.js';
import { picker } from '../components/picker.js';
import { loadError } from '../components/load-error.js';
import { ratingRow } from '../components/rating-row.js';
import { stepper } from '../components/stepper.js';
import { wheel, placeWheels } from '../components/wheel.js';
import { hangTimer } from '../components/hang-timer.js';
import { sessionClock } from '../components/session-clock.js';
import { clockText } from '../logic/session-clock.js';
import { confirmSheet } from '../components/confirm-sheet.js';
import { formatLongDate, sessionDeletePrompt } from '../logic/format.js';
import {
    exerciseOrder, exerciseSummary, lastLine, repsText, weightText, parseWeight,
    isHangExercise, hangText, addedWeightText, setNoun, secondsLeft,
    HANG_WEIGHTS, EDGES, HANG_TIMES, READY_CHOICES,
} from '../logic/steppers.js';

const REMOVE = '__remove__';
const PLUS = 'M12 5v14M5 12h14';
const CHEVRON = 'M6 9l6 6 6-6';

export function render(container, data, actions) {
    const s = data.session;
    const header = topbar({ title: 'Training Session', onBack: actions.back });

    if (s.loading || s.loadError || s.notFound) {
        show(container, header, h('div', { class: 'screen__body' }, loadingMessage(s, actions)));
        return;
    }

    const names = exerciseOrder(s.sets, s.pending);
    const busy = s.saving || s.logging;
    const deleting = s.confirmingDelete && s.sets.find(x => x.trainingId === s.confirmingDelete);

    show(container,
        header,
        h('div', { class: 'screen__body screen__body--with-bar training' },
            data.clock && sessionClock(data.clock),
            datePicker(s, data.today, actions),
            names.map(name => (name === s.open
                ? openCard(name, s, data, actions)
                : collapsedRow(name, s, actions))),
            data.exercises === null && data.exercisesError
                ? loadError('Couldn’t load exercises.', actions.retryExercises)
                : addExercisePicker(data.exercises, actions),
            h('div', { class: 'training__end' },
                ratingRow({ value: s.rating, onSelect: actions.setRating }),
                h('div', { class: 'field' },
                    h('label', { class: 'field__label', for: 'training-notes' }, 'Training Notes'),
                    h('textarea', {
                        id: 'training-notes', class: 'field__textarea training__notes', value: s.notes,
                        placeholder: 'Form notes, how it felt...',
                        onInput: (e) => actions.setNotes(e.target.value),
                    })),
            ),
            !s.isNew && h('button', {
                type: 'button', class: 'link-btn link-btn--danger session__delete',
                disabled: busy, onClick: actions.askDeleteSession,
            }, 'Delete Session'),
        ),
        h('div', { class: 'bottom-bar' },
            h('button', {
                type: 'button', class: ['btn', data.running ? 'btn--secondary' : 'btn--primary', 'btn--bar'],   // quieter mid-workout
                disabled: busy || s.deletingSession, onClick: actions.save,
            }, s.saving ? 'Saving…' : (s.startedHere || data.running ? 'Save Session' : 'Save Changes'))),
        ...(s.confirmingEnd ? [confirmSheet({
            title: 'Finished training?',
            text: endText(s.sets),
            confirmLabel: 'Save Session', busyLabel: 'Saving…', cancelLabel: 'Keep Going', danger: false,
            busy: s.saving,
            onConfirm: actions.save,
            onCancel: actions.keepGoing,
        })] : []),
        ...(s.confirmingSessionDelete ? [confirmSheet({
            title: 'Delete this session?',
            ...sessionDeletePrompt(s, s.sets.length, data.today),
            busy: s.deletingSession,
            onConfirm: actions.confirmDeleteSession,
            onCancel: actions.cancelDeleteSession,
        })] : []),
        ...(deleting ? [confirmSheet({
            title: `Delete this ${setNoun(deleting.exercise)}?`,
            text: `${deleting.exercise}, ${setNoun(deleting.exercise)} ${setNumber(s.sets, deleting)}: ${setText(deleting, ' @ ')} will be deleted. This can’t be undone.`,
            confirmLabel: deleteLabel(deleting.exercise),
            busy: s.deleting,
            onConfirm: actions.confirmDeleteSet,
            onCancel: actions.cancelDeleteSet,
        })] : []),
        ...(s.timer ? [hangTimer({
            timer: s.timer,
            seconds: s.timer.endsAt === null ? null : secondsLeft(s.timer.endsAt, data.now),
            busy: s.logging || s.saving,
            summary: `${addedWeightText(s.entry.weight)} · ${hangText(s.entry)}`,
            actions,
        })] : []),
    );
    placeWheels(container);
}

function loadingMessage(s, actions) {
    if (s.loading) return h('p', { class: 'empty' }, 'Loading…');
    if (s.notFound) return h('p', { class: 'empty' }, 'This session doesn’t exist any more.');
    return h('div', { class: 'session__load-error' },
        h('p', { class: 'error-text' }, s.loadError),
        h('button', { type: 'button', class: 'link-btn', onClick: actions.retry }, 'Try again'));
}

/** A set in words: reps and weight, or for hangboard weight, edge and hang time. */
function setText(set, joiner) {
    return isHangExercise(set.exercise)
        ? `${addedWeightText(set.weight)}, ${hangText(set)}`
        : `${repsText(set.reps)}${joiner}${weightText(set.weight)}`;
}

/** What Save Session ends: '3 reps logged. …' */
function endText(sets) {
    const n = sets.filter(x => isHangExercise(x.exercise)).length;
    const reps = n === 1 ? '1 rep is' : `${n || 'No'} reps are`;
    return `${reps} logged. Saving stops the clock and closes this session.`;
}

const deleteLabel = (exercise) => (isHangExercise(exercise) ? 'Delete Rep' : 'Delete Set');

function setNumber(sets, set) {
    return sets.filter(x => x.exercise === set.exercise).indexOf(set) + 1;
}

function datePicker(s, today, actions) {
    const input = h('input', {
        type: 'date', 'aria-label': 'Date', value: s.date, required: true,
        onChange: (e) => { if (e.target.value) actions.setDate(e.target.value); },
    });
    return picker({
        control: input, text: formatLongDate(s.date, today), mono: true, extraClass: 'training__date',
    });
}

/** The exercise list as a native select, for Add Exercise and for changing an empty card's exercise. */
function exerciseSelect(exercises, { label, current = null, withRemove = false, onPick }) {
    const names = exercises ? [...exercises] : [];
    if (current && !names.includes(current)) names.unshift(current);
    return h('select', {
        'aria-label': label,
        disabled: exercises === null,
        onChange: (e) => onPick(e.target.value),
    },
        h('option', { value: '', disabled: true, selected: !current }, label),
        names.map(name => h('option', { value: name, selected: name === current }, name)),
        withRemove && h('option', { value: REMOVE }, 'Remove this exercise'),
    );
}

function addExercisePicker(exercises, actions) {
    return picker({
        control: exerciseSelect(exercises, {
            label: 'Add Exercise',
            onPick: (name) => { if (name) actions.addExercise(name); },
        }),
        text: h('span', { class: 'training__add-text' },
            icon(PLUS, 20), exercises === null ? 'Loading exercises…' : 'Add Exercise'),
        extraClass: 'training__add',
    });
}

function collapsedRow(name, s, actions) {
    const sets = s.sets.filter(x => x.exercise === name);
    return h('button', {
        type: 'button', class: 'training__row', onClick: () => actions.openExercise(name),
    },
        h('span', { class: 'training__row-name' }, name),
        h('span', { class: 'training__row-summary mono' }, exerciseSummary(sets, isHangExercise(name))),
    );
}

function openCard(name, s, data, actions) {
    const sets = s.sets.filter(x => x.exercise === name);
    const last = s.last[name];
    const line = last && last !== 'loading' ? lastLine(last, data.today, isHangExercise(name)) : null;
    const editing = s.editing && sets.some(x => x.trainingId === s.editing.trainingId);

    const hang = isHangExercise(name);
    const rows = sets.map((set, i) => (s.editing?.trainingId === set.trainingId
        ? editPanel(i + 1, s, actions)
        : setRow(i + 1, set, s, actions)));
    // Hangboard: newest first, under the controls, so Start Hang stays put however many reps there are.
    const list = sets.length > 0 && h('div', { class: 'training__sets' }, hang ? rows.reverse() : rows);
    const next = !editing && entry(sets.length + 1, s, data, actions);

    return h('section', { class: 'card training__card', 'aria-label': name },
        h('div', { class: 'training__card-head' },
            h('h2', { class: 'training__name' }, name),
            sets.length === 0 && h('label', { class: 'training__change' },
                icon(CHEVRON, 22),
                exerciseSelect(data.exercises, {
                    label: 'Change exercise', current: name, withRemove: true,
                    onPick: (to) => (to === REMOVE ? actions.removeExercise(name) : actions.changeExercise(name, to)),
                })),
        ),
        line && h('p', { class: 'training__last mono' }, line),
        hang ? [next, list] : [list, next],
    );
}

function setRow(n, set, s, actions) {
    const failed = isHangExercise(set.exercise) && set.completed === false;
    const rest = set.restSeconds ?? null;
    return h('div', { class: 'training__set' },
        h('button', {
            type: 'button', class: ['set-row mono', isHangExercise(set.exercise) && 'set-row--hang'],
            disabled: s.saving || s.logging,
            'aria-label': `${isHangExercise(set.exercise) ? 'Rep' : 'Set'} ${n}: ${setText(set, ', ')}${failed ? ', failed' : ''}${rest !== null ? `, after ${clockText(rest)} rest` : ''}. Edit`,
            onClick: () => actions.editSet(set.trainingId),
        },
            h('span', { class: 'set-row__n' }, n),
            h('span', {}, isHangExercise(set.exercise) ? addedWeightText(set.weight) : repsText(set.reps)),
            h('span', { class: 'set-row__weight' }, isHangExercise(set.exercise) ? hangText(set) : weightText(set.weight)),
        ),
        (rest !== null || failed) && h('p', { class: 'set-row__more' },
            h('span', {}, rest !== null && `Rest ${clockText(rest)}`),
            failed && h('span', { class: 'set-row__failed' }, 'Failed')),
        set.notes && h('p', { class: 'set-row__notes' }, set.notes),
    );
}

function weightStepper(target, text, actions, layout) {
    return stepper({
        label: 'Weight (lb)', value: text, layout,
        input: { id: `weight-${target}`, label: 'Weight in pounds', onInput: (t) => actions.typeWeight(target, t) },
        onStep: (delta) => actions.stepWeight(target, delta),
        canDecrease: (t) => parseWeight(t) > 0,
        lessLabel: '1 lb less', moreLabel: '1 lb more',
    });
}

function repsStepper(target, reps, actions, layout) {
    return stepper({
        label: 'Reps', value: reps, min: 1, layout,
        onStep: (delta) => actions.stepReps(target, delta),
        canDecrease: (n) => n !== null && n > 1,
    });
}

/** The hangboard's wheels, side by side. A failed rep being edited also has the seconds held. */
function hangWheels(target, values, actions) {
    return h('div', { class: 'wheels' },
        wheel({
            label: 'Weight (lb)', value: parseWeight(values.weight, true), values: HANG_WEIGHTS,
            text: (v) => (v > 0 ? `+${v}` : String(v)), onPick: (v) => actions.pickWeight(target, v),
        }),
        wheel({ label: 'Edge (mm)', value: values.edgeMm ?? null, values: EDGES, onPick: (v) => actions.pickEdge(target, v) }),
        wheel({ label: 'Hang (sec)', value: values.hangSeconds ?? null, values: HANG_TIMES, onPick: (v) => actions.pickHang(target, v) }),
        values.completed === false && wheel({
            label: 'Held (sec)', value: values.heldSeconds, values: HANG_TIMES, onPick: actions.pickHeld,
        }),
    );
}

/** A row of buttons where one is chosen. options: [value, label] pairs. */
function choice(label, options, chosen, onChoose) {
    return h('div', { class: ['segmented', 'segmented--2'], role: 'group', 'aria-label': label },
        options.map(([value, text]) => h('button', {
            type: 'button',
            class: ['segmented__btn', chosen === value && 'segmented__btn--on'],
            'aria-pressed': chosen === value ? 'true' : 'false',
            onClick: () => onChoose(value),
        }, text)));
}

function entry(n, s, data, actions) {
    if (isHangExercise(s.open)) return hangEntry(s, data, actions);
    return h('div', { class: 'training__entry' },
        h('div', { class: 'training__steppers' },
            repsStepper('entry', s.entry.reps, actions, 'column'),
            weightStepper('entry', s.entry.weight, actions, 'column'),
        ),
        h('button', {
            type: 'button', class: 'btn btn--amber training__log',
            disabled: s.saving || s.logging, onClick: () => actions.logSet(),
        }, s.logging ? 'Logging…' : `Log Set ${n}`),
    );
}

function hangEntry(s, data, actions) {
    const busy = s.saving || s.logging;
    return h('div', { class: 'training__entry' },
        hangWheels('entry', s.entry, actions),
        h('div', { class: 'training__ready' },
            h('span', { class: 'wheel__label' }, 'Countdown'),
            choice('Countdown before the hang', READY_CHOICES.map(n => [n, `${n} sec`]), data.readySeconds, actions.setReady)),
        h('button', {
            type: 'button', class: 'btn btn--amber training__log', disabled: busy, onClick: actions.startHang,
        }, 'Start Hang'),
        h('button', {
            type: 'button', class: 'btn btn--secondary', disabled: busy, onClick: actions.askHang,
        }, s.logging ? 'Logging…' : 'Log Rep'),
    );
}

function editPanel(n, s, actions) {
    const e = s.editing;
    const hang = isHangExercise(s.open);
    return h('div', { class: 'set-edit', role: 'group', 'aria-label': `Edit ${setNoun(s.open)} ${n}` },
        h('span', { class: 'set-edit__title' }, `${hang ? 'Rep' : 'Set'} ${n}`),
        hang
            ? [hangWheels('edit', e, actions),
                choice('Result', [[true, 'Completed'], [false, 'Failed']], e.completed, actions.setCompleted)]
            : [repsStepper('edit', e.reps, actions, 'compact'), weightStepper('edit', e.weight, actions, 'compact')],
        h('div', { class: 'set-edit__buttons' },
            h('button', {
                type: 'button', class: 'btn btn--outline-danger', disabled: e.saving,
                onClick: actions.askDeleteSet,
            }, deleteLabel(s.open)),
            h('button', {
                type: 'button', class: 'btn btn--primary', disabled: e.saving, onClick: actions.doneEdit,
            }, e.saving ? 'Saving…' : 'Done'),
        ),
    );
}

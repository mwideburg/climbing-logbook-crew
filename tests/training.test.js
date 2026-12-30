// Training sessions: moving sets to a new date, set edits and the next set's
// steppers. Each block names its GitHub issue.
import { check, eq, sleep, until, $, $$, byText, finish } from './helpers.js';

const db = window.__db;
db.exercises.push({ name: 'Hangboard', active: true });

let asked = 0, answer = true;
window.confirm = () => { asked++; return answer; };

const saveBtn = () => $('.bottom-bar .btn--bar');
const logSetBtn = () => $('.training__log');
const doneBtn = () => byText('.set-edit button', 'Done');
const row = (id) => db.sessions.find(s => s.session_id === id);
const setsOf = (id) => db.training.filter(t => t.session_id === id);
const setDates = (id) => [...new Set(setsOf(id).map(t => t.date))];
const lastStatus = () => $('#status').textContent;
const clear = () => $('#status').replaceChildren();
const openName = () => $('.training__name')?.textContent;
const reps = (box = '.training__entry') => $(`${box} span.stepper__value`)?.textContent;
/** The next set's reps and weight, as shown. */
const nextSet = () => [reps(), $('#weight-entry')?.value];
const minus = (target) => $(`${target === 'entry' ? '.training__entry' : '.set-edit'} [aria-label="1 lb less"]`);
const moves = () => window.__writes.filter(w => w.table === 'training' && w.op === 'update' && w.patch.date).length;
const training = db.sessions.filter(s => s.session_type === 'training' && setsOf(s.session_id).length >= 2).map(s => s.session_id);

function change(el, value) {
    el.value = value;
    el.dispatchEvent(new Event('change'));
}
function type(el, text) {
    el.value = text;
    el.dispatchEvent(new Event('input'));
}

async function home() {
    location.hash = '#/';
    await until(() => byText('button', 'Start Training Session'));
    await sleep(50);   // let Home's own queries finish
    clear();
}
async function open(id) {
    location.hash = `#/session/${id}`;
    await until(() => location.hash === `#/session/${id}` && $('.training'));
    await sleep(50);
}
async function setDate(date) {
    change($('input[type="date"]'), date);
    await sleep(50);   // its "Last:" set
}
async function save() {
    clear();
    saveBtn().click();
    await until(() => lastStatus() && !byText('.bottom-bar button', 'Saving…'));
    await sleep(50);
}
/** Makes the query after the next one fail: the save works, then moving its sets doesn't. */
async function saveWithoutMove({ replyLost = false } = {}) {
    window.__release = null;
    window.__holdNext = true;
    clear();
    saveBtn().click();
    await until(() => window.__release);
    if (replyLost) window.__loseReplyNext = true;
    else window.__failNext = 'offline';
    window.__release();
    await until(() => /offline|Failed to fetch/.test(lastStatus()));
    await sleep(50);
}
async function addExercise(name) {
    change($('.training__add select'), name);
    await until(() => openName() === name);
    await sleep(50);   // its "Last:" set
}
async function newTraining(name) {
    await home();
    byText('button', 'Start Training Session').click();
    await until(() => location.hash === '#/training/new' && $('.training__add select:not([disabled])'));
    await addExercise(name);
}
async function setEntry(count, weight, target = 'entry') {
    const box = target === 'entry' ? '.training__entry' : '.set-edit';
    const value = () => Number(reps(box)) || 0;
    while (value() !== count) $(`${box} [aria-label="${value() < count ? 'More' : 'Fewer'} reps"]`).click();
    type($(`#weight-${target}`), String(weight));
}
async function logSet(count, weight) {
    if (count) await setEntry(count, weight);
    clear();
    logSetBtn().click();
    await until(() => /logged/.test(lastStatus()));
}
async function done() {
    doneBtn().click();
    await until(() => !$('.set-edit'));
}
async function deleteFirstSet() {
    $('.set-row').click();
    byText('.set-edit button', 'Delete Set').click();
    await until(() => $('.sheet .btn--danger'));
    clear();
    $('.sheet .btn--danger').click();
    await until(() => /Set deleted/.test(lastStatus()));
}

// Hangboard sets also record edge size and hang time.
async function hangboard() {
    const wheel = (label, box) => $(`${box} [role="spinbutton"][aria-label^="${label}"]`);
    /** Turns a wheel to the value shown as `text`, as a finger would. */
    const pick = async (label, text, box = '.training__entry') => {
        const el = wheel(label, box);
        const i = [...el.children].findIndex(item => item.textContent === text);
        el.scrollTop = i * el.firstElementChild.offsetHeight;
        el.dispatchEvent(new Event('scroll'));   // a headless page may not draw the frame that sends it
        await until(() => el.getAttribute('aria-valuetext') === text);
    };
    const offered = (label) => [...wheel(label, '.training__entry').children].map(item => item.textContent);
    localStorage.removeItem('hangReadySeconds');
    await newTraining('Hangboard');
    eq('hangboard: edges go up in fives', offered('Edge'), ['5', '10', '15', '20', '25', '30']);
    eq('hangboard: hang times go up in ones', [offered('Hang').length, offered('Hang')[1]], [31, '1']);
    const middle = (label) => { const el = wheel(label, '.training__entry'); return el.children[Math.round(el.scrollTop / el.firstElementChild.offsetHeight)].textContent; };
    eq('hangboard: the wheels start on 0 lb, 20 mm and 10 s', ['Weight', 'Edge', 'Hang'].map(middle), ['0', '20', '10']);
    await pick('Edge', '25'); await pick('Hang', '8');
    check('hangboard: no reps', !$('.training__entry').textContent.includes('Reps'));
    const turned = wheel('Edge', '.training__entry');
    await pick('Weight', '-5');
    check('hangboard: picking does not redraw the wheels', turned.isConnected);
    eq('hangboard clock: 0:00 until the first Start Hang', $('.clock').textContent, 'Session0:00');
    byText('button', 'Log Rep').click();
    byText('.hang__result button', 'Completed').click();
    await until(() => /rep 1 logged/.test(lastStatus()));
    const id = location.hash.split('/').pop();
    eq('hangboard: weight, edge and hang time are saved', setsOf(id).map(t => [t.reps, t.weight, t.edge_mm, t.hang_seconds]), [[null, -5, 25, 8]]);
    check('hangboard: the set row shows them', $('.training__set').textContent.includes('-5 lb25 mm · 8 s'));
    $('.set-row').click();
    await pick('Edge', '15', '.set-edit');
    await done();
    eq('hangboard: an edit saves them', setsOf(id).map(t => [t.edge_mm, t.hang_seconds]), [[15, 8]]);

    // Timed: 10 seconds to get ready, then the hang; stopping it asks how it went.
    const count = () => Number($('#hang-count')?.textContent);
    byText('button', 'Start Hang').click();
    eq('hang timer: starts with 10 seconds to get ready', [$('.hang__phase').textContent, count()], ['Get ready', 10]);
    byText('.hang button', 'Cancel').click();
    check('hang timer: Cancel logs nothing', !$('.hang') && setsOf(id).length === 1);
    eq('hangboard clock: Cancel puts it back', $('.clock').textContent, 'Session0:00');
    byText('button', 'Start Hang').click();
    await until(() => $('.hang--on'), 12000);
    eq('hang timer: then counts the hang down', count(), 8);
    await until(() => count() === 5, 5000);
    byText('.hang button', 'Stop').click();
    window.__failNext = 'offline';
    clear();
    byText('.hang__result button', 'Failed').click();
    await until(() => /offline/.test(lastStatus()));
    check('hang timer: a rep that didn’t save can be tried again', byText('.hang__result button', 'Failed') && setsOf(id).length === 1);
    clear();
    byText('.hang__result button', 'Failed').click();
    await until(() => /rep 2 logged/.test(lastStatus()));
    const held = setsOf(id).at(-1);
    eq('hang timer: a failed rep keeps the seconds held', [held.completed, held.held_seconds, held.hang_seconds], [false, 3, 8]);
    check('hang timer: the row says so', $$('.training__set')[0].textContent.includes('3/8 s') && $$('.training__set')[0].textContent.endsWith('Failed'), $$('.training__set')[0].textContent);

    const time = (el) => el.textContent.split(':').reduce((sum, n) => sum * 60 + Number(n), 0);
    check('hangboard: a rep keeps the session open, ready for the next', location.hash.endsWith(id) && byText('button', 'Start Hang') && !$('.hang'));
    eq('hangboard: newest rep first', $$('.set-row__n').map(el => el.textContent), ['2', '1']);
    check('hangboard: reps are under the controls', byText('button', 'Start Hang').compareDocumentPosition($('.training__sets')) & Node.DOCUMENT_POSITION_FOLLOWING);
    check('hangboard clock: rest is large after a rep', $('.clock--rest') && time($('#clock-rest')) <= 2, $('.clock').textContent);
    const total = time($('#clock-total'));
    check('hangboard clock: counts from Start Hang', total >= 13 && total <= 16, String(total));
    const later = () => time($('#clock-total')) >= total + 3 && time($('#clock-rest')) >= 3;
    check('hangboard clock: keeps counting', await until(later, 5000), $('.clock').textContent);
    check('hangboard clock: its start is saved, its total not yet', row(id).hangboard_started_at && row(id).hangboard_seconds === null);

    byText('button', 'Start Hang').click();
    await until(() => byText('.hang__result button', 'Completed'), 25000);
    check('hangboard clock: rest starts when the hang ends', time($('#clock-rest')) <= 1, $('.clock').textContent);
    byText('.hang__result button', 'Completed').click();
    await until(() => /rep 3 logged/.test(lastStatus()));
    eq('hang timer: a full hang is completed', [setsOf(id).at(-1).completed, setsOf(id).at(-1).held_seconds], [true, 8]);
    const rest = setsOf(id).at(-1).rest_seconds;
    check('hangboard clock: the rest before a rep is saved', rest >= 13 && rest <= 16, String(rest));
    check('hangboard clock: and shown', $$('.training__set')[0].textContent.includes(`Rest 0:${rest}`), $$('.training__set')[0].textContent);

    byText('.training__ready button', '5 sec').click();
    byText('button', 'Start Hang').click();
    eq('hang timer: the countdown can be 5 seconds', count(), 5);
    byText('.hang button', 'Cancel').click();

    // A value the wheel doesn't offer, saved before the steps changed, stays as it is.
    setsOf(id)[2].edge_mm = 18;
    // Leaving during a hang stops the timer.
    byText('button', 'Start Hang').click();
    await home();
    await open(id);
    eq('hangboard: an edge between the steps is kept', middle('Edge'), '18');
    eq('hang timer: the countdown choice is remembered', $('.training__ready .segmented__btn--on').textContent, '5 sec');
    check('hang timer: gone after leaving', !$('.hang') && setsOf(id).length === 3);

    check('hangboard clock: still counting after reopening', $('.clock--rest') && time($('#clock-total')) >= 30, $('.clock')?.textContent);
    await addExercise('Squat');
    check('hangboard clock: hidden with another exercise open', !$('.clock'));
    saveBtn().click();
    check('hangboard: Save Session asks before ending the workout', /^3 reps are logged/.test($('.sheet__text')?.textContent) && row(id).hangboard_seconds === null);
    byText('.sheet button', 'Keep Going').click();
    check('hangboard: Keep Going stays in the session', !$('.sheet') && $('.training') && location.hash.endsWith(id));
    saveBtn().click();
    clear();
    byText('.sheet button', 'Save Session').click();
    await until(() => /Session saved/.test(lastStatus()));
    await sleep(50);
    check('hangboard clock: Save Session stores the total', row(id).hangboard_seconds >= 30, String(row(id).hangboard_seconds));
    await home();
    check('hangboard clock: the lists show it', $$('.session-row__name').some(el => /^Training · (<1|1) min$/.test(el.textContent)));
    const was = row(id).hangboard_seconds;
    await open(id);
    check('hangboard clock: over once saved', !$('.clock'));
    await save();
    eq('hangboard clock: saving again keeps the total', row(id).hangboard_seconds, was);

    // Never ended: it stops at the last rep instead of running for days.
    const day = 24 * 60 * 60 * 1000, start = Date.now() - 2 * day;
    Object.assign(row(id), { hangboard_seconds: null, hangboard_started_at: new Date(start).toISOString() });
    setsOf(id).forEach((s, i) => { s.created_at = new Date(start + (i + 1) * 60000).toISOString(); });
    await home();
    await open(id);
    check('hangboard clock: one left running for days is over', !$('.clock'));
    await save();
    eq('hangboard clock: and ends at its last rep', row(id).hangboard_seconds, 180);
}

// #56: sets left on the old date by a failed move are moved by the next save.
async function failedMove() {
    // After leaving and opening it again.
    let id = training[0], old = row(id).date;
    await open(id);
    await setDate('2025-03-03');
    await saveWithoutMove();
    eq('#56 (setup) the session moved, its sets did not', [row(id).date, setDates(id)], ['2025-03-03', [old]]);
    await home();
    await open(id);
    await save();
    eq('#56 opened again and saved: the sets are moved', setDates(id), ['2025-03-03']);

    // If the repair fails too, the session counts as unsaved, and Log Set still works.
    id = training[1]; old = row(id).date;
    await open(id);
    await setDate('2025-04-04');
    await saveWithoutMove();
    await home();
    await open(id);
    await saveWithoutMove();
    asked = 0; answer = false;
    $('.topbar__back').click();
    await sleep(50);
    check('#56 a failed repair: leaving asks first', asked === 1 && location.hash === `#/session/${id}`, `${asked} ${location.hash}`);
    answer = true;
    await logSet();
    eq('#56 a failed repair: Log Set repairs it', setDates(id), ['2025-04-04']);

    // The sets moved but the reply was lost, then the old date was chosen again.
    await home();
    id = training[2]; old = row(id).date;
    await open(id);
    await setDate('2025-05-05');
    await saveWithoutMove({ replyLost: true });
    eq('#56 (setup) the sets moved', setDates(id), ['2025-05-05']);
    await setDate(old);
    await save();
    eq('#56 back to the old date after a lost reply: the sets follow', [row(id).date, setDates(id)], [old, [old]]);

    // Nothing to move: nothing is sent.
    await home();
    await open(training[3]);
    const before = moves();
    await save();
    eq('#56 same date: no move is sent', moves() - before, 0);
}

// #57: Add Exercise asks before discarding a changed set edit.
async function addExerciseWhileEditing() {
    await newTraining('Squat');
    await logSet(5, 120);
    const id = db.sessions.at(-1).session_id;
    $('.set-row').click();
    type($('#weight-edit'), '125');
    asked = 0; answer = false;
    change($('.training__add select'), 'Deadlift');
    await sleep(50);
    eq('#57 asks first', asked, 1);
    eq('#57 cancelling keeps the edit', [openName(), $('#weight-edit')?.value], ['Squat', '125']);
    check('#57 cancelling doesn’t add the exercise', !$$('.training__row, .training__name').some(r => /Deadlift/.test(r.textContent)));
    eq('#57 cancelling resets the list, so it can be picked again', $('.training__add select').value, '');
    answer = true;
    change($('.training__add select'), 'Deadlift');
    await sleep(50);
    eq('#57 saying yes adds it', [asked, openName(), setsOf(id)[0].weight], [2, 'Deadlift', 120]);

    // An unchanged edit doesn't ask.
    $('.training__row').click();
    $('.set-row').click();
    asked = 0;
    change($('.training__add select'), 'Bench Press');
    await sleep(50);
    eq('#57 an unchanged edit doesn’t ask', [asked, openName()], [0, 'Bench Press']);
}

// #62: the weight's minus button follows what's typed.
async function minusAfterTyping() {
    await newTraining('Squat');
    type($('#weight-entry'), '');
    $('.training__entry [aria-label="More reps"]').click();   // draws the screen with a blank weight
    check('#62 blank: minus is off', minus('entry').disabled);
    type($('#weight-entry'), '100');
    check('#62 typed: minus is on', !minus('entry').disabled);
    minus('entry').click();
    eq('#62 and it works', $('#weight-entry').value, '99');
    type($('#weight-entry'), '0');
    check('#62 typed 0: minus is off', minus('entry').disabled);
    type($('#weight-entry'), '100');
    await logSet();
    $('.set-row').click();
    type($('#weight-edit'), '');
    $('.set-edit [aria-label="More reps"]').click();
    check('#62 editing, blank: minus is off', minus('edit').disabled);
    type($('#weight-edit'), '50');
    minus('edit').click();
    eq('#62 editing: minus works after typing', $('#weight-edit').value, '49');
    await done();
}

// #70: after an exercise's only set is deleted, the next one starts from "Last:".
async function deleteOnlySet() {
    await newTraining('Squat');
    const last = nextSet();
    check('#70 (setup) starts from the "Last:" set', Number(last[0]) > 0 && Number(last[1]) > 0, last.join());
    await logSet(9, 300);
    await deleteFirstSet();
    eq('#70 the steppers start from "Last:" again', nextSet(), last);
    check('#70 its "Last:" line is shown', $('.training__last')?.textContent.includes(`${last[0]} @ ${last[1]} lb`), $('.training__last')?.textContent);

    // With other sets left, it follows the last one of them.
    await logSet(6, 200);
    await logSet(7, 210);
    await deleteFirstSet();
    eq('#70 with a set left: starts from that one', nextSet(), ['7', '210']);
}

// #71: values entered for the next set survive correcting or deleting another one.
async function keepNextSet() {
    await newTraining('Squat');
    await logSet(5, 120);
    await setEntry(6, 130);
    $('.set-row').click();
    await setEntry(4, 120, 'edit');
    await done();
    eq('#71 values entered survive an edit', nextSet(), ['6', '130']);
    $('.set-row').click();
    await done();
    eq('#71 and an edit that changed nothing', nextSet(), ['6', '130']);

    // Once logged they're the last set, not values for the next one.
    await logSet();
    $$('.set-row')[1].click();
    await setEntry(8, 140, 'edit');
    await done();
    eq('#71 untouched steppers follow the last set', nextSet(), ['8', '140']);

    await setEntry(9, 150);
    await deleteFirstSet();
    eq('#71 values entered survive a delete', nextSet(), ['9', '150']);

    // Changed while the set before is still being logged.
    window.__delayNext = 200;
    clear();
    logSetBtn().click();
    await setEntry(10, 160);
    await until(() => /logged/.test(lastStatus()));
    $('.set-row').click();
    await setEntry(3, 100, 'edit');
    await done();
    eq('#71 values entered while logging survive too', nextSet(), ['10', '160']);
}

finish(async () => {
    await failedMove();
    await addExerciseWhileEditing();
    await minusAfterTyping();
    await deleteOnlySet();
    await keepNextSet();
    await hangboard();
});

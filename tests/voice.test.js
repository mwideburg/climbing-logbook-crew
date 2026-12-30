// The fields voice logging added to the climb form, and the screen that lets a connector in.
import { check, eq, sleep, until, $, $$, byText, finish } from './helpers.js';

const db = window.__db;
window.confirm = () => true;
const saveBtn = () => $('.bottom-bar .btn--bar');

function change(el, value) {
    el.value = value;
    el.dispatchEvent(new Event('change'));
}
const session = db.sessions.findLast(s => s.session_type === 'climbing');
db.tag_colors.push(
    { location: session.location, color: 'red', low: 'V5', high: 'V7', counts_as: 'V6' },
    { location: session.location, color: 'orange', low: 'V4', high: 'V6', counts_as: 'V5' },
    { location: 'Another Gym', color: 'pink', low: 'V0', high: 'V1', counts_as: 'V0' });
const last = () => db.climbs.at(-1);

async function addClimb() {
    location.hash = '#/';
    await until(() => $('#home-location'));
    location.hash = `#/session/${session.session_id}`;
    await until(() => byText('button', 'Add Climb'));
    byText('button', 'Add Climb').click();
    await until(() => $('#climb-tag'));
}
async function save() {
    $('#status').replaceChildren();
    saveBtn().click();
    await until(() => $('#status').textContent);
    await sleep(50);
}

async function form() {
    await addClimb();
    eq('only this gym’s tags, easiest first', $$('#climb-tag option').map(o => o.value), ['', 'orange', 'red']);
    change($('#climb-tag'), 'orange');
    eq('a tag fills in its grade', [$('#climb-grade').value, $('.add-climb__grade .field__label').textContent], ['V5', 'Grade (est.)']);
    check('and hides the board', !$('#climb-board'));
    byText('.segmented__btn', 'Send').click();
    byText('.segmented__btn', 'Limit').click();
    byText('.chip', 'crimp').click();
    byText('.chip', 'pinch').click();
    await save();
    eq('a tag climb is saved', [last().tag_color, last().grade, last().grade_estimated, last().effort, last().hold_types, last().board],
        ['orange', 'V5', true, 'Limit', ['crimp', 'pinch'], null]);
    const row = $$('.climb-row').at(-1);
    check('and shown with its color and an estimated grade', /orange/.test(row.textContent) && /~V5/.test(row.textContent) && /Limit · crimp, pinch/.test(row.textContent), row.textContent);

    await addClimb();
    change($('#climb-board'), 'Tension');
    change($('#climb-grade'), 'V3');
    byText('.segmented__btn', 'Send').click();
    const count = db.climbs.length;
    await save();
    check('a board climb needs its name', db.climbs.length === count && /name of the board climb/.test($('#status').textContent), $('#status').textContent);
    $('#climb-name').value = 'End of All Sorrows';
    $('#climb-name').dispatchEvent(new Event('input'));
    await save();
    check('and its angle', db.climbs.length === count && /angle/.test($('#status').textContent), $('#status').textContent);
    change($('#climb-angle'), '40');
    await save();
    eq('then it’s saved', [last().board, last().board_angle, last().tag_color], ['Tension', 40, null]);

    // One logged by voice opens as it was, at an angle that isn't in the list.
    Object.assign(last(), { board_angle: 42, said: 'tension board at 42', logged_by: 'voice' });
    location.hash = '#/';
    await until(() => $('#home-location'));
    location.hash = `#/session/${session.session_id}/climb/${last().climb_id}`;
    await until(() => $('#climb-angle'));
    eq('any angle is kept', $('#climb-angle').value, '42');
    check('the words are shown', /tension board at 42/.test($('.add-climb__said')?.textContent), $('.add-climb').textContent);
    byText('.segmented__btn', 'Hard').click();
    window.__writes.length = 0;
    await save();
    check('and never sent back', window.__writes.length === 1 && !('said' in window.__writes[0].patch) && !('logged_by' in window.__writes[0].patch) && window.__writes[0].patch.effort === 'Hard', JSON.stringify(window.__writes));
}

/** The app opened as Supabase does it, in a frame. */
async function open(query) {
    const frame = document.createElement('iframe');
    frame.src = `app.html?${query}`;
    document.body.append(frame);
    await until(() => frame.contentDocument?.querySelector('.topbar'), 8000);
    await sleep(200);
    const find = (label) => [...frame.contentDocument.querySelectorAll('button')].find(b => b.textContent === label);
    return { frame, find, text: () => frame.contentDocument.querySelector('#app').textContent };
}
async function approval() {
    let page = await open('authorization_id=abc');
    check('approval: names who asks, and where it answers', /Claude wants to connect/.test(page.text()) && /Answers to claude\.ai/.test(page.text()) && !/isn’t Claude/.test(page.text()), page.text());
    eq('approval: nothing is allowed by itself', page.frame.contentWindow.__approvals, []);
    page.find('Allow').click();
    await sleep(100);
    eq('approval: Allow allows it', page.frame.contentWindow.__approvals, ['approve']);
    check('approval: an unsafe address isn’t opened', /can’t be opened/.test(page.text()), page.text());
    page.frame.remove();
    page = await open('authorization_id=stranger');
    check('approval: warns about an unknown address', /isn’t Claude’s address/.test(page.text()), page.text());
    page.find('Refuse').click();
    await sleep(100);
    eq('approval: Refuse refuses it', page.frame.contentWindow.__approvals, ['deny']);
    page.frame.remove();
    page = await open('authorization_id=gone');
    check('approval: a request that has expired says so', /not found/.test(page.text()) && !!page.find('Try Again'), page.text());
    page.frame.remove();
    page = await open('authorization_id=abc&token=none');
    check('approval: asks to sign in first', !!page.frame.contentDocument.querySelector('#login-email'), page.text());
    page.frame.remove();
}

finish(async () => {
    await until(() => byText('button', 'Begin Expedition'));
    await form();
    await approval();
});

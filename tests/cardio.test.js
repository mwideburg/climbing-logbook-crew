// The Cardio screens, with made-up workouts.
import { check, eq, until, $, $$, byText, finish } from './helpers.js';

const db = window.__db;
const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function add(id, back, more = {}) {
    const start = Date.now() - back * 86400000 - 7200000;
    db.cardio_workouts.push({ workout_id: id, activity: 'mtb', activity_fixed: false, counted: true, date: day(back), started_at: new Date(start).toISOString(), ended_at: new Date(start + 3600000).toISOString(),
        seconds: 3500, meters: 16093.44, climb_meters: 300, avg_hr: 140, max_hr: 171, indoor: false, source: 'Watch',
        heart: Array.from({ length: 360 }, (_, i) => [i * 10, 110 + i % 60]), route: Array.from({ length: 200 }, (_, i) => [40 + Math.sin(i / 30) / 100, -75 + i / 9000, 100, i * 18]), ...more });
}
const text = () => $('#app').textContent;
const clean = () => !/undefined|null|NaN|false|Infinity/.test($('#app').innerHTML.replace(/aria-pressed="false"/g, ''));
async function open() {
    location.hash = '#/';
    await until(() => byText('button', 'Cardio'));
    byText('button', 'Cardio').click();
    return until(() => $('.week') || byText('button', 'Cardio Setup'));
}

finish(async () => {
    await open();
    check('an empty log says what to do', /No workouts yet/.test(text()), text());

    // ---- Setup ----
    byText('button', 'Cardio Setup').click();
    await until(() => $('#cardio-goal'));
    check('the address is this project’s', text().includes('https://example.supabase.co/functions/v1/cardio'));
    eq('starts at two days', $('#cardio-goal').value, '2');
    $('#cardio-year').value = '90';
    byText('button', 'Save').click();
    check('a wrong year isn’t saved', !db.cardio_settings.length);
    $('#cardio-year').value = '1990';
    $('#cardio-goal').value = '1';
    byText('button', 'Save').click();
    await until(() => db.cardio_settings.length);
    eq('saved', [db.cardio_settings[0].weekly_days, db.cardio_settings[0].birth_year, db.cardio_settings[0].max_hr], [1, 1990, null]);
    await until(() => !byText('button', 'Make Phone Key').disabled);
    byText('button', 'Make Phone Key').click();
    const shown = await until(() => text().match(/Bearer (log_[0-9a-f]{64})/));
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(shown[1])))].map(b => b.toString(16).padStart(2, '0')).join('');
    eq('only the key’s fingerprint is stored', db.cardio_settings[0].key_hash, hash);
    check('the key itself is nowhere in the database', !JSON.stringify(db).includes(shown[1]));
    eq('making a key keeps the other settings', [db.cardio_settings[0].weekly_days, db.cardio_settings[0].birth_year], [1, 1990]);
    $('.topbar__back').click();
    await until(() => !$('#cardio-goal'));
    byText('button', 'Cardio Setup').click();
    await until(() => $('#cardio-goal'));
    check('it’s shown only once', !text().includes('log_') && !!byText('button', 'Replace Phone Key'), text());

    // ---- Syncing ----
    await open();
    await until(() => /on your iPhone/.test(text()));
    check('on a computer, it says to use the iPhone', !$('a.btn'));
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' });
    await open();
    const link = await until(() => $('a.btn'));
    check('on an iPhone, the button runs the shortcut', link.textContent === 'Sync Cardio' && link.href.startsWith('shortcuts://x-callback-url/run-shortcut?name=Sync%20Cardio&x-success='), link.href);
    link.addEventListener('click', e => e.preventDefault());   // there are no shortcuts here
    link.click();
    add('NEW', 1);
    document.dispatchEvent(new Event('visibilitychange'));
    check('coming back shows what it sent', !!await until(() => $('button.workout-row')));
    db.cardio_workouts.length = 0;

    // ---- The list ----
    add('W1', 0);
    add('W2', 0, { avg_hr: null, max_hr: null, heart: null, source: 'Strava' });   // the same ride, from another app
    add('W3', 8, { activity: 'hike', meters: 8046.72 });
    add('W4', 9, { activity: 'run', heart: null, route: null, avg_hr: null, max_hr: null });
    for (let i = 0; i < 12; i++) add(`X${i}`, 100 + i);
    await open();
    await until(() => $('.week'));
    eq('this week', $('.stats__hero').textContent, '1 of 1 day');
    check('recorded twice is counted once', $('.stats__tiles').textContent.includes('10.0Miles1.0Hours') && /Recorded twice/.test(text()), $('.stats__tiles').textContent);
    check('nothing odd in the text', clean(), $('#app').innerHTML.slice(0, 300));
    eq('ten at first', $$('button.workout-row').length, 10);
    byText('button', 'Show More').click();
    eq('then the rest', $$('button.workout-row').length, 16);
    check('the list doesn’t load routes', window.__queries.filter(q => q.table === 'cardio_workouts').every(q => !/route/.test(q.columns)));
    byText('button', 'Hours').click();
    check('hours per week', byText('button', 'Hours').getAttribute('aria-pressed') === 'true' && $('.chart').getAttribute('aria-label').startsWith('Hours per week'));

    // ---- One workout ----
    $$('button.workout-row').find(r => /140 bpm/.test(r.textContent)).click();
    await until(() => $('.heart-line'));
    check('heart rate, zones and route are drawn', $('.route-line') && $$('.zone-band').length >= 3 && /Time in each zone/.test(text()));
    check('the estimate is called one', /estimated from your age/.test(text()));
    check('no NaN in the drawings', clean());
    $('#workout-activity').value = 'ride';
    $('#workout-activity').dispatchEvent(new Event('change', { bubbles: true }));
    const saved = () => db.cardio_workouts.find(x => x.workout_id === 'W1');
    await until(() => saved().activity === 'ride');
    check('a changed activity is kept when it’s sent again', saved().activity_fixed === true);
    await until(() => !byText('button', 'Leave Out of Totals').disabled);
    byText('button', 'Leave Out of Totals').click();
    await until(() => saved().counted === false);
    await until(() => byText('button', 'Count in Totals'));
    $('.topbar__back').click();
    await until(() => $('.week'));
    check('back on the list, it’s marked and hours are still chosen', /Not counted/.test(text()) && byText('button', 'Hours').getAttribute('aria-pressed') === 'true', text().slice(0, 400));

    location.hash = '#/cardio/W4';
    await until(() => /No heart rate was recorded/.test(text()));
    check('without heart rate or a route it still shows', clean() && !$('.route-line'));
    location.hash = '#/cardio/nope';
    check('one that isn’t there', !!await until(() => /isn’t in your log/.test(text())));

    add('O1', 50, { activity: 'other' });
    await open();
    await until(() => $('.week'));
    const count = () => $$('.workout-row--still').map(r => r.textContent).join();
    const before = count();
    location.hash = '#/cardio/O1';
    await until(() => /Other workouts don’t count/.test(text()));
    check('Other can’t be counted as it is', !byText('button', 'Leave Out of Totals'));
    $('#workout-activity').value = 'hike';
    $('#workout-activity').dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => byText('button', 'Leave Out of Totals'));
    eq('changed to a hike', [db.cardio_workouts.at(-1).activity, db.cardio_workouts.at(-1).activity_fixed], ['hike', true]);
    await open();
    await until(() => $('.week') && count() !== before);
    check('and then it counts', /Hikes.*2×/.test(count()), count());

    // ---- When it fails ----
    location.hash = '#/cardio/W3';
    await until(() => $('.heart-line'));
    window.__failNext = 'Server says no';
    byText('button', 'Leave Out of Totals').click();
    await until(() => window.__failNext === null);
    await until(() => !byText('button', 'Leave Out of Totals').disabled);
    check('a failed change isn’t shown as done', !!byText('button', 'Leave Out of Totals') && db.cardio_workouts.find(x => x.workout_id === 'W3').counted);
    check('climbing was never written to', window.__writes.every(x => x.table.startsWith('cardio')), JSON.stringify(window.__writes.map(x => x.table)));
});

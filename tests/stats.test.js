// The Stats screen, on the made-up log. What it works out is checked in logic.test.js.
import { check, eq, sleep, until, $, $$, byText, finish } from './helpers.js';

const db = window.__db;
const text = () => $('.stats')?.textContent || '';
const on = () => $('.stats .segmented__btn--on')?.textContent;

async function open() {
    location.hash = '#/';
    await until(() => byText('button', 'Mission Stats'));
    byText('button', 'Mission Stats').click();
    await until(() => $('.chart'));
}

finish(async () => {
    const sends = db.climbs.filter(c => ['Send', 'Flash'].includes(c.send_status)).length;
    const days = new Set(db.sessions.filter(s => s.session_type === 'climbing').map(s => s.date)).size;

    await until(() => $('.session-row'));
    window.__holdNext = true;
    byText('button', 'Mission Stats').click();
    await until(() => $('.stats'));
    check('says it’s loading', /Scanning/.test(text()), text());
    window.__release();
    await until(() => $('.chart'));
    eq('counts every send and climbing day', $('.stats__hero').textContent, `${sends} sends over ${days} days`);
    check('nothing odd in the text', !/undefined|null|NaN|false/.test($('#app').innerHTML.replace(/aria-pressed="false"/g, '')), text().slice(0, 300));
    check('every chart can be read out', $$('.chart').length >= 6 && $$('.chart').every(c => c.getAttribute('aria-label').length > 20));
    check('asks only for climbing', window.__queries.every(q => q.table !== 'training'));

    byText('button', '30 Days').click();
    check('a shorter period has fewer sends', parseInt($('.stats__hero').textContent, 10) < sends && on() === '30 Days', $('.stats__hero').textContent);

    const month = () => $('.calendar__head p').textContent, now = month();
    check('the calendar stops at this month', $$('.calendar__turn')[1].disabled);
    $$('.calendar__turn')[0].click();
    check('and goes back', month() !== now, month());
    const day = await until(() => { if (!$('.calendar__day--on')) $$('.calendar__turn')[0].click(); return $('.calendar__day--on'); });
    const shown = month();

    day.click();
    await until(() => $('.session__location'));
    check('a day opens its session', /^#\/session\/S/.test(location.hash), location.hash);
    await until(() => !/Scanning/.test($('#app').textContent));
    $('.topbar__back').click();
    await until(() => $('.stats .chart'));
    eq('Back returns to the same period and month', [location.hash, on(), month()], ['#/stats', '30 Days', shown]);

    const s = db.sessions.findLast(x => x.session_type === 'climbing');
    db.climbs.push({ climb_id: 'C9', session_id: s.session_id, grade: 'V15', grade_estimated: true, tag_color: 'black', boulder_name: 'Unnamed V15', send_status: 'Flash', attempts: 1 });
    await open();
    check('opening it again shows a new climb, marked as an estimate', $('.stats__tiles').textContent.includes('~V15') && $('.top-send').textContent.includes('~V15'), $('.stats__tiles').textContent);
    check('and starts at all time', on() === 'All', on());

    location.hash = '#/';
    await until(() => $('.session-row'));
    await sleep(50);
    window.__failNext = 'Server says no';
    byText('button', 'Mission Stats').click();
    await until(() => byText('button', 'Try Again'));
    check('a failed load says so', /Couldn’t load your stats/.test(text()), text());
    byText('button', 'Try Again').click();
    check('and can be tried again', !!await until(() => $('.chart')));

    // Tapping as fast as possible, with answers arriving late and the screen left halfway.
    const seen = () => $('.stats__section').textContent + $('.stats__tiles').textContent;
    const calm = seen();
    for (let i = 0; i < 40; i++) {
        $$('.stats .segmented__btn')[i % 4].click();
        $$('.calendar__turn')[i % 2].click();
    }
    byText('button', 'All').click();
    eq('fast tapping ends on the right numbers', seen(), calm);
    for (let i = 0; i < 6; i++) {
        location.hash = '#/';
        await until(() => byText('button', 'Mission Stats'));
        window.__delayNext = i % 2 ? 200 : 0;
        byText('button', 'Mission Stats').click();
        await sleep(i * 10);
    }
    await until(() => $('.chart'));
    await sleep(400);
    eq('so does opening and leaving it over and over', seen(), calm);
    check('looking at stats never writes anything', window.__writes.length === 0, JSON.stringify(window.__writes));

    db.climbs.length = 0;
    location.hash = '#/';
    await until(() => byText('button', 'Mission Stats'));
    byText('button', 'Mission Stats').click();
    check('an empty log says what to do', !!await until(() => /Log a climb and your stats/.test(text())), text());
});

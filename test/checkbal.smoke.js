// Checkups one question at a time, and balance after the gym, through the real page. Run: node test/checkbal.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore; let bad = 0, n = 0; const all = [];
const check = (name, ok, A) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (A) console.log(A.text().slice(0, 1500)); } };
const page = (seed, h = 12) => { const c = { now: new Date(2026, 11, 23, h, 0).getTime() }, s = LS.migrate({ days: {}, imports: [], sample: false }); s.units = 'us'; s.profile = { setupAt: '2026-10-01T08:00' }; s.hrAge = 36; s.sex = 'm'; if (seed) seed(s); const A = app(s, { clock: c }); A.c = c; all.push(A); return A; };
const has = (A, act, id) => A.html().includes('data-act="' + act + '"' + (id === undefined ? '' : ' data-id="' + id + '"'));
const live = (A, t) => A.st().log.filter(e => e.type === t && !e.del), items = A => A.ctx.Lumen && JSON.parse(A.state);

/* checkups */
let A = page(s => { delete s.hrAge; delete s.sex; });
A.click('mopen', 'checks'); check('without an age it asks for one', /Your age and sex/.test(A.text()) && has(A, 'mcknosex') === false, A);
A.field('lg-age', '36'); A.click('bage'); check('sex can be skipped', has(A, 'mcknosex'), A); A.click('mcknosex'); check('then the first question', /When was your last dental visit/.test(A.text()), A);
A = page(); A.click('mopen', 'checks');
A.click('mckans', 'dental|24-'); check('one question, then the next', /When was your last eye exam/.test(A.text()) && !/dental/.test(A.text()), A);
A.click('mckback'); check('Back goes to the one before', /dental visit/.test(A.text()) && !(A.st().checks.a || {}).dental, A);
A.click('mckans', 'dental|24-'); A.click('mckans', 'eye|0-12'); A.click('mckans', 'flu|before'); A.click('mckans', 'td|0-60'); A.click('mckans', 'hepb|yes'); A.click('mckans', 'bp|year'); A.click('mckans', 'hepc|no');
check('the last question', /HIV test/.test(A.text()), A); A.click('mckans', 'hiv|unsure');
check('then what is left, grouped', /That’s everything/.test(A.text()) && /Due now Dental visit .*Flu shot .*Not sure HIV test .*Up to date/.test(A.text()) && /Left out: 1/.test(A.text()), A);
A.click('mckopen', 'dental'); check('Had it offers today as the date', /value="2026-12-23"/.test(A.html()) && has(A, 'mckday', 'dental'), A);
A.field('ck-when', '2026-12-24'); A.click('mckday', 'dental'); check('not a day still to come', live(A, 'exam').length === 0, A);
A.field('ck-when', '2026-12-20'); A.click('mckday', 'dental'); check('the date goes to the care history and it is up to date', live(A, 'exam')[0].day === '2026-12-20' && live(A, 'exam')[0].kind === 'dental' && !/Due now Dental/.test(A.text()), A);
A.undo(); check('Undo brings it back', live(A, 'exam').length === 0 && /Due now Dental/.test(A.text()), A);
A.click('mckopen', 'hiv'); check('Android Back closes the question', A.back() !== false && /Not sure/.test(A.text()) && !has(A, 'mckday', 'hiv'), A);
A.click('mckin', 'hepc'); check('a left out one comes back and is asked', /Answer 1 quick question/.test(A.text()), A);
A.tab('log'); A.click('fopen', 'care'); check('Care has a row for it', /Checkups Dental visit, Flu shot due/.test(A.text()), A);
A.click('mopen', 'checks'); A.click('mback'); check('Back returns to Care', /Care history/.test(A.text()), A);
A.click('fkgo', 'visit'); check('what is due is in the appointment notes', /Checkups to ask about/i.test(A.text()) && /Dental visit: due/.test(A.text()) && /not sure when I last had: .*hepatitis C test.*HIV test/i.test(A.text()), A);
A.tab('today'); check('nothing overdue shows on Today', !/Dental visit|Flu shot/.test(A.text()), A);
// The colon question needs the kind of test.
A = page(s => { s.hrAge = 60; }); A.click('mopen', 'checks'); check('from 50 it asks about smoking first', /ever smoked/.test(A.text()), A); A.click('mckans', 'smoke|never');
let q = 0; while (!/colon cancer/.test(A.text()) && q++ < 20) { const k = A.html().match(/data-id="(\w+)\|unsure"/)[1]; A.click('mckans', k + '|unsure'); }
A.click('mckans', 'colon|12-36'); check('a rough date leads to which test', /Which test was it/.test(A.text()), A); A.click('mckans', 'colon:test|FIT'); check('and the answer settles it', A.st().checks.a.colon.test === 'FIT', A);
// Reminders: once, on the day, saying nothing.
{ const sent = [], c = { now: new Date(2026, 11, 23, 12).getTime() }, s = LS.migrate({ days: {}, imports: [], sample: false }); s.hrAge = 36; s.sex = 'm'; s.profile = { setupAt: '2026-10-01T08:00' }; s.checks = { list: true, a: {} };
  LS.add(s, 'exam', { kind: 'dental', title: 'Cleaning' }, { at: '2026-01-10T12:00' });
  const B = app(s, { clock: c, native: true, answer: (m, a) => { if (/remind/i.test(m) && a && a.items) sent.push(a.items); return null; } }); all.push(B); B.click('mopen', 'checks'); B.click('mckopen', 'eye'); B.click('mckans', 'eye|0-12');
  const L = (sent.pop() || []).filter(i => /^chk:/.test(i.key)); check('one reminder on the day it comes due', L.length === 1 && L[0].key === 'chk:2027-01-10' && !/dental|clean/i.test(L[0].title + L[0].text), B);
  B.ctx.Lumen.runAction('checkups'); B.flush(); check('it opens the page', /Checkups/.test(B.text()) && /Dental visit/.test(B.text()), B);
  B.click('settings'); }

/* balance */
const lift = (s, at) => LS.add(s, 'strength', { exercise: 'Leg press', sets: [{ reps: 10, kg: 80 }] }, { at });
A = page(); check('nothing about balance before the gym', !/minutes of balance/.test(A.text()), A);
const seed = s => { s.nextSkip = { day: '2026-12-23', keys: ['qstart:morning'] }; s.quizDone = { morning: '2026-12-23' }; lift(s, '2026-12-23T11:00'); };
A = page(seed); check('after the gym it is the next step', /5 minutes of balance/.test(A.text()), A);
check('hours later it is not', !/5 minutes of balance/.test(page(seed, 16).text()));
check('three times this week is enough', !/5 minutes of balance/.test(page(s => { seed(s); ['20', '21', '22'].forEach(d => LS.setDayTag(s, 'Balance and mobility', 'yes', '2026-12-' + d, '2026-12-' + d + 'T12:00')); }).text()));
A.click('mopen', 'balance'); check('the page says why now', /You’re warm/.test(A.text()) && /Ankle rocks/.test(A.text()) && /Sore anywhere/.test(A.text()), A);
A.click('mbalsore', 'legs'); check('sore legs swap two moves', /Calf raise Instead of ankle rocks/.test(A.text()) && /Standing hip stretch/.test(A.text()), A);
const run = (X, s) => { for (let i = 0; i < s * 2; i++) { X.c.now += 500; X.ticks[X.ticks.length - 1](); } X.flush(); };
A.field('bal-n', ''); A.click('mbalgo'); check('one move fills the screen', /Move 1 of 5/.test(A.text()) && !/Heel-to-toe/.test(A.text()), A);
A.click('mbalrun'); run(A, 64); check('it is still on the right leg at 64 seconds', /Move 1 of 5/.test(A.text()), A); run(A, 2); check('and moves on by itself after both', /Move 2 of 5/.test(A.text()), A);
A.click('mbalnext', 'did'); check('the swapped move is there', /Calf raise/.test(A.text()), A); A.click('mbalnext', 'did'); A.click('mbalnext'); A.click('mbalnext', 'did');
check('it is logged and done for today', live(A, 'dailyTag').some(e => e.name === 'Balance and mobility' && e.status === 'yes') && /Done for today/.test(A.text()), A);
A.undo(); check('Undo takes it back', !live(A, 'dailyTag').length, A);
A.click('mbalgo'); for (let i = 0; i < 5; i++) A.click('mbalnext'); check('skipping it all logs nothing', !live(A, 'dailyTag').length && /Five moves/.test(A.text()), A);
A = page(s => LS.add(s, 'mood', { score: 4, energy: 3, soreAt: ['back'] }, { at: '2026-12-23T08:00' })); A.click('mopen', 'balance'); check('the morning’s answer is used and not asked again', /Pelvic tilt Instead of upper back turn/.test(A.text()) && !/Sore anywhere/.test(A.text()), A);
/* the one-leg stand */
const tryIt = s => { A.click('mbaltry'); run(A, 5); run(A, s); A.click('mbaldown'); };
A.click('mbaltest'); check('left leg first', /Stand on your left leg/.test(A.text()), A);
tryIt(20); check('the seconds are counted after the get ready', /20 seconds/.test(A.text()) && /Best so far: 20/.test(A.text()), A); tryIt(31); tryIt(25); check('three tries at most', !has(A, 'mbaltry') && /Best so far: 31/.test(A.text()), A);
A.click('mbaldrop'); check('a bad one can be dropped', has(A, 'mbaltry'), A); A.click('mbalside'); check('then the right leg', /right leg/.test(A.text()), A);
A.click('mbaltry'); run(A, 5); A.c.now += 60000; A.ticks[A.ticks.length - 1](); A.flush(); check('time away does not count', /Stand on your right leg/.test(A.text()), A);
A.click('mbaltry'); run(A, 60); check('it stops itself at 45', /45 seconds/.test(A.text()) && !has(A, 'mbaltry'), A); A.click('mbalside');
check('both legs are saved', live(A, 'metric').map(e => e.name + e.value).join() === 'One-leg stand, left31,One-leg stand, right45' && /31 s Left leg/.test(A.text()) && /Under 40, the average is about 45/.test(A.text()) && /Next one around/.test(A.text()), A);
A.click('mbaltest'); A.back(); check('Back leaves the test, then the page', /Five moves/.test(A.text()), A); A.back(); check('and lands on Today', !/Five moves/.test(A.text()), A);
A = page(s => { s.gymPlan = { on: true }; }); A.click('mopen', 'gym'); check('the Gym page has a way in', has(A, 'mopen', 'balance'), A); A.click('mopen', 'balance'); A.click('mback'); check('and Back returns to it', /Turn the plan off/.test(A.text()), A);
A = page(s => { s.sample = true; }); A.click('mopen', 'checks'); check('sample data asks nothing', /Sample data/.test(A.text()) && !has(A, 'mckans'), A);
check('no errors along the way', all.every(x => !x.errors.length));
console.log(bad ? '\n' + bad + ' of ' + n + ' FAILED' : '\n' + n + ' checkups and balance page checks passed'); process.exit(bad ? 1 : 0);

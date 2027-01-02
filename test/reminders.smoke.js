/* Reminders and logging: a tap opens what it was about, and one already answered in Lumen is named to the phone so it
   leaves the shade. The real app over the fake phone (page.fixture.js). Made-up data. */
'use strict';
const app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), CR = require('../assets/web/js/care.js');
let n = 0; const check = (name, ok, more) => { n++; if (!ok) { console.error('FAIL ' + name, more === undefined ? '' : more); process.exitCode = 1; } };
const DAY = '2026-03-18', S = LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' } });
LS.saveItem(S, 'supplement', { name: 'Example medicine', med: true, dose: 1, unit: 'tablet', active: true, tod: 'evening', slots: ['evening'], remind: true });
LS.saveItem(S, 'supplement', { name: 'Creatine', dose: 5, unit: 'g', active: true, tod: 'evening', remind: true });
LS.saveItem(S, 'food', { id: 'f1', name: 'Shake', kcal: 200 }); S.foodDay = { mode: 'times', routines: [{ id: 'r', food: 'f1', name: 'Shake', times: ['09:00', '20:00'], remind: true }] };
CR.setRemind(S, 'evening', 1290);
const med = LS.items(S, 'supplement').filter(x => x.med)[0].id, key = 's:' + med + ':' + DAY + ':evening';
const open = (h, m, s) => { const sent = {}, A = app(JSON.parse(JSON.stringify(s || S)), { native: true, clock: { now: new Date(2026, 2, 18, h, m || 0).getTime() }, answer: (q, a) => { if (/^set|^bgSet/.test(q)) { sent[q] = a; return { ok: true }; } return null; } }); A.sent = sent; return A; };
const run = (A, a, id) => A.ctx.Lumen.runAction(a, id);

let A = open(17), r = A.sent.setReminders, it = r.items.filter(x => x.key === key)[0];
check('a medicine reminder knows its dose and has no Taken button', it && it.act === 'dose' && it.arg === 'evening|' + DAY + '|' + med && it.taken === false, it);
check('a food time opens Log', r.items.filter(x => /^f:/.test(x.key)).every(x => x.act === 'log'));
check('the phone passes on every arg', r.items.every(x => x.arg === undefined || /^[A-Za-z0-9|_-]{0,80}$/.test(x.arg)));
check('nothing is answered yet', r.done.length === 0, r.done);

run(A, 'dose', it.arg);
check('the tap opens that dose and logs nothing', /Example medicine/.test(A.text()) && /Took it now/.test(A.text()) && !A.st().log.length, A.text().slice(-400));
A.click('lldose', 'now');
check('one tap logs it', A.st().log.filter(e => e.type === 'supplement' && !e.del).length === 1);
check('and the phone is told to take the reminder down', A.sent.setReminders.done.join() === key, A.sent.setReminders.done);
run(A, 'dose', it.arg);
check('a late tap on one already taken only opens Log', !/Took it now/.test(A.text()) && !A.errors.length, A.errors);

A = open(25, 30); run(A, 'dose', it.arg); // half past one at night still belongs to that evening
check('after midnight it is still that evening\'s dose', /Took it/.test(A.text()));
A = open(33); run(A, 'dose', it.arg); A.click('lldose', 'then');
check('the next morning it goes on the evening it was for', (A.st().log.filter(e => !e.del)[0] || {}).day === DAY && !A.errors.length, A.st().log);
A = open(17); run(A, 'dose', 'x"<b>|2020-01-01'); check('an odd arg opens Log and nothing else', !A.errors.length && !/Took it/.test(A.text()), A.errors);

A = open(20, 30); run(A, 'log'); A.click('fopen', 'food'); A.click('lzat', 'r@20:00');
check('a food time answered is named too', A.sent.setReminders.done.indexOf('f:r:' + DAY + ':2000') >= 0, A.sent.setReminders.done);
const T = JSON.parse(JSON.stringify(S)); LS.add(T, 'skin', { routine: 'evening' }, { at: DAY + 'T21:00' }); T.quizDone = { evening: DAY };
A = open(22, 0, T); check('skincare and the evening review too', A.sent.setReminders.done.join() === 'q:e:' + DAY + ',c:evening:' + DAY, A.sent.setReminders.done);
console.log('reminders.smoke.js: ' + n + ' checks' + (process.exitCode ? ', some failed' : ' passed'));

/* The real app marks a log entry with its real time only when it knows it (remtimes.js). Made-up data. */
'use strict';
const app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, JSON.stringify(A.st().log).slice(0, 1500)); process.exit(1); } };
const DAY = '2026-03-18', at = (h, m) => ({ now: new Date(2026, 2, 18, h, m || 0).getTime() });
const S = LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' }, quizDone: { morning: DAY } });
LS.saveItem(S, 'habit', { id: 'h1', name: 'Read', remind: [1200] }); LS.saveItem(S, 'habit', { id: 'h2', name: 'Stretch' }); LS.saveItem(S, 'habit', { id: 'h3', name: 'Practice', kind: 'timer', goal: 10, remind: [1200] });
LS.saveItem(S, 'food', { id: 'f1', name: 'Shake', kcal: 200 }); S.foodDay = { mode: 'times', routines: [{ id: 'r', food: 'f1', name: 'Shake', times: ['09:00', '12:00'], remind: true }] };
const open = (h, m, o) => app(JSON.parse(JSON.stringify(S)), Object.assign({ clock: at(h, m) }, o)), last = A => A.st().log.filter(e => !e.del).pop();

let A = open(20, 41); A.click('tab', 'habits'); A.click('htap', 'h1'); check('a habit tapped today carries that moment', last(A).item === 'h1' && last(A).did === DAY + 'T20:41', A);
check('and the reminder is being watched', A.st().remLearn.seen['h:h1'].cur === 1200 && A.st().remLearn.seen['f:r@09:00'].cur === 540, A);
A.click('htap', 'h1'); check('taking it back leaves nothing', !A.st().log.some(e => e.did), A);

A = open(9, 40); A.click('tab', 'log'); A.click('fopen', 'food'); A.click('lzhad', 'r@09:00'); check('Had It carries its moment', last(A).slot === 'r@09:00' && last(A).did === DAY + 'T09:40' && !last(A).typed, A);
A = open(11, 0); A.click('tab', 'log'); A.click('fopen', 'food'); A.click('lzat', 'r@09:00'); check('"At 9:00" is Lumen\'s guess and carries nothing', last(A).at === DAY + 'T09:00' && !last(A).did, A);
A = open(10, 30); A.click('lfood', 'f1'); check('a food logged on the spot does', last(A).did === DAY + 'T10:30', A);

A = open(21, 30); A.click('qstart', 'evening'); A.click('qhabit', 'done:h1'); check('a habit answered in the evening check-in carries nothing', last(A) && last(A).item === 'h1' && !last(A).did, A);

const ts = at(20, 43).now, items = [{ type: 'habitTap', id: 'h1', day: DAY, ts, actionId: 'a1' }, { type: 'foodTake', id: 'r', slot: '0900', day: DAY, ts: at(9, 25).now, actionId: 'a2' }, { type: 'habitTap', id: 'h2', day: '2026-03-17', ts, actionId: 'a3' }];
let given = false; A = open(22, 0, { native: true, answer: m => m === 'takeActions' && !given ? (given = true, { items }) : null }); const L = A.st().log, by = f => L.filter(f)[0];
check('Done on a reminder carries the moment of the tap, not of opening Lumen', by(e => e.item === 'h1').did === DAY + 'T20:43', A);
check('so does Had It', by(e => e.type === 'food').did === DAY + 'T09:25', A); check('a tick for yesterday does not', by(e => e.item === 'h2') && !by(e => e.item === 'h2').did, A);
check('no reminder moved by itself', A.st().items.habit.filter(h => h.id === 'h1')[0].remind[0] === 1200 && A.st().foodDay.routines[0].times.join() === '09:00,12:00' && !A.errors.length, A);

/* ---------- the question, in the evening check-in ---------- */
const HB = require('../assets/web/js/habits.js'), RT = require('../assets/web/js/remtimes.js'), T = JSON.parse(JSON.stringify(S)); T.remLearn = { seen: { 'h:h1': { cur: 1200, since: '2026-01-01' } } };
for (let i = -15; i <= 0; i++) { const d = HB.addDays(DAY, i), p = d.split('-'), now = new Date(+p[0], p[1] - 1, +p[2], 20, 40 + (i & 3)).getTime(); HB.tap(T, 'h1', d, { now }); RT.ticked(T, 'h1', d, now); }
const eve = s => { const A = app(JSON.parse(JSON.stringify(s)), { clock: at(21, 30) }); A.click('qstart', 'evening'); return A; }, rem = A => A.st().items.habit.filter(h => h.id === 'h1')[0].remind[0];
A = eve(T); check('the evening asks', /Move your Read reminder to 8:40 PM\?/.test(A.text()) && /Keep 8:00 PM/.test(A.text()) && rem(A) === 1200 && !/undefined|NaN/.test(A.text()), A);
A.click('qremind', 'move'); check('yes moves it', rem(A) === 1240 && /Moved to 8:40 PM/.test(A.text()) && !/Move your/.test(A.text()), A);
A.click('qregap', 'r'); check('Change puts it back and asks again', rem(A) === 1200 && /Move your Read/.test(A.text()), A);
A.click('qremind', 'keep'); check('keep leaves it', rem(A) === 1200 && /Kept at 8:00 PM/.test(A.text()), A);
A = eve(A.st()); check('and it is not asked again', !/Move your/.test(A.text()) && !A.errors.length, A);
check('nothing on a normal evening', !/Move your|>Reminder</.test(eve(S).text()));
T.away = { from: '2026-03-08', to: '2026-03-30', mute: [], tags: [] }; check('days away do not count', !/Move your/.test(eve(T).text()));
console.log('remtimes.smoke.js: ' + n + ' checks passed');

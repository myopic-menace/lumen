/* Morning light as the one next step, through the real page: when it shows, Done, Undo, Not today, and that the morning comes first.
   Made-up data. Run: TZ=America/Denver node test/morning-light.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore;
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name + (A ? '\n' + A.text().slice(0, 700) : '')); process.exit(1); } console.log('  ok ' + name); };
const DAY = '2026-12-28';
function open(h, m, f) {
  const S = LS.migrate({ days: { [DAY]: { total: 27000, bedStart: '2026-12-27T22:30:00-07:00', bedEnd: DAY + 'T06:30:00-07:00' } }, imports: [], sample: false });
  S.profile = { setupAt: '2026-01-01T08:00', wake: '06:30', bed: '22:30' }; S.quizDone = { setup: 1, morning: DAY }; if (f) f(S);
  const sent = {}, A = app(S, { native: true, answer: (m, a) => { sent[m] = a; }, clock: { now: new Date(2026, 11, 28, h, m).getTime() } }); A.flush(); A.sent = sent; return A;
}
const light = A => /aria-label="One next step: Get (10|5) minutes of morning light/i.test(A.html());
check('in December it waits for daylight', !light(open(7, 30)));
check('it is the next step at 8', light(open(8, 0)));
check('and gone by mid-morning', !light(open(10, 5)));
check('the morning check-in still comes first', !light(open(8, 15, S => { S.quizDone = { setup: 1 }; })));
check('not when something outside is logged already', !light(open(8, 15, S => LS.add(S, 'dailyTag', { name: 'Time outside', status: 'yes' }, { at: DAY + 'T07:50' }))));
check('not on a rest day', !light(open(8, 15, S => { S.restDays = { [DAY]: true }; })));
let A = open(8, 15); check('the widget has it too, and opens Lumen', /morning light/.test(JSON.stringify(A.sent.setWidget)), A);
A.click('nalight', ''); const got = LS.forDay(A.st(), DAY);
check('Done logs morning sunlight once, for Patterns', got.length === 1 && got[0].type === 'dailyTag' && got[0].name === 'Morning sunlight' && got[0].status === 'yes' && !light(A), A);
A.undo(); check('Undo takes it back', !LS.forDay(A.st(), DAY).length && light(A), A);
A.click('naskip', 'nalight:'); check('Not today hides it', !light(A), A);
console.log(n + ' morning light checks passed');

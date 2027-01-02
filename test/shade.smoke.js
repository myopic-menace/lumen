// A reminder left in the phone's shade goes once its thing is logged in Lumen, and only then.
// Run: TZ=America/Denver node test/shade.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(JSON.stringify(more).slice(0, 900)); } };
const NOW = new Date(2026, 11, 21, 12, 15).getTime(), D = '2026-12-21';
const all = ['s:mg:' + D + ':morning', 's:mg:' + D + ':evening', 's:gone:' + D + ':morning', 'f:shake:' + D + ':1200', 'f:shake:' + D + ':0900', 'q:m:' + D, 'q:e:' + D, 'c:oral:' + D, 'c:evening:' + D, 'glp:' + D, 'n:own', 'w:' + D, 'sun:' + D];
function shade(change) {
  const S = LS.migrate({ days: {}, imports: [], sample: false, quizDone: {}, foodDay: { mode: 'times', routines: [{ id: 'shake', name: 'Shake', times: ['09:00', '12:00'], remind: true, foods: [] }] } });
  S.items.supplement = [{ id: 'mg', name: 'Magnesium', doses: ['morning', 'evening'], remind: true }];
  change(S);
  let gone = []; const A = app(S, { native: true, clock: { now: NOW }, answer: (m, a) => { if (m === 'remindersShown') return { keys: all }; if (m === 'remindersClear') { gone = a.keys; return { ok: true }; } } });
  A.flush(); A.ctx.Lumen.resume(); A.flush(); return gone.slice().sort();
}
const e = (type, x) => Object.assign({ id: type + Math.random(), type, at: D + 'T12:05', day: D }, x);
check('nothing logged: only the one for a removed supplement goes', shade(() => {}).join() === 's:gone:' + D + ':morning', shade(() => {}));
const got = shade(S => { S.log.push(e('supplement', { name: 'Magnesium', slot: 'morning', item: 'mg' }), e('food', { name: 'Shake', kcal: 400, slot: 'shake@12:00' }), e('oral', {}), e('glp', { dose: '0.5 mg' })); S.quizDone.morning = D; });
const want = ['s:gone:' + D + ':morning', 's:mg:' + D + ':morning', 'f:shake:' + D + ':1200', 'q:m:' + D, 'c:oral:' + D, 'glp:' + D];
check('a dose, a food, the check-in and teeth take theirs down', want.every(k => got.includes(k)), got);
check('the evening dose, the evening review, his own reminder and the rest stay', ['s:mg:' + D + ':evening', 'q:e:' + D, 'c:evening:' + D, 'n:own', 'w:' + D, 'sun:' + D].every(k => !got.includes(k)), got);
check('a dose logged as taken counts for its own day only', !shade(S => { S.log.push(Object.assign(e('supplement', { name: 'Magnesium', slot: 'morning', item: 'mg' }), { at: '2026-12-20T08:00', day: '2026-12-20' })); }).includes('s:mg:' + D + ':morning'));
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);

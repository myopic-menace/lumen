/* Weeks of ordinary and messy life through the real roadmap in app.js (longlife.fixture.js): what it asks each morning and
   what is done about it. One check for each way life gets in the way. Made-up numbers. */
'use strict';
const { live, add } = require('./longlife.fixture.js');
let bad = 0, n = 0; const check = (name, ok, more) => { n++; if (!ok) bad++; console.log((ok ? '  ok ' : 'FAIL ') + name + (ok || !more ? '' : '\n' + more)); };
const was = dw => ({ mod: [0, 2, 4].includes(dw) ? 25 : 0, str: dw === 1 ? 25 : 0 }), START = '2026-09-07', run = (days, life, o) => live(Object.assign({ start: START, days, was, life }, o));
const show = R => R.map(r => r.d.slice(5) + ' ' + (r.dots || []).map(v => v ? v[0] : '-').join('') + ' ' + (r.steps || []).map(s => s.k[0] + s.ask + '/' + s.goal).join(' ') + ' ' + (r.now ? r.now.step + ' | ' + r.now.why + ' [' + r.now.mode + '] ' + r.now.alts.map(a => a.k) : '')).join('\n');
const ask = (r, k) => (r.steps.find(s => s.k === k) || {}).ask || 0, goal = (r, k) => (r.steps.find(s => s.k === k) || {}).goal || 0, trained = (R, a) => R.slice(a, a + 7).filter(r => r.did.mod + r.did.str >= 10).length, EVERY = [];
const keep = R => { EVERY.push(R); return R; };
let R, t;

R = keep(run(35, () => ({ steps: 6500 })));
check('an ordinary month grows, in five days a week or fewer', goal(R[28], 'easy') > goal(R[0], 'easy') && [0, 7, 14, 21, 28].every(a => trained(R, a) <= 5), show(R));
R = keep(run(28, i => ({ does: i >= 14 && i < 21 ? 'no' : 1 }))); t = R.slice(14, 21);
check('two planned days gone by make the rest of the week small, and say so', t.filter(r => r.now.mode === 'busy').length >= 3 && t[6].now.min <= 15 && /Smaller this week/.test(t[6].now.why) && t[6].now.alts[0].k === 'full', show(t));
check('after a busy week nothing is added, and the goal is kept', goal(R[21], 'easy') === goal(R[14], 'easy') && R[21].now.min === undefined || R[21].now.min <= 45, show(R.slice(21)));
R = keep(run(21, i => ({ does: i >= 14 ? 'no' : 1, taps: i === 18 ? [['mroadalt', 'full']] : i === 19 ? [['mroadalt', 'skip']] : [] })));
check('Back to full size brings the whole week back', R[17].now.mode === 'busy' && R[18].now.mode !== 'busy' && R[18].now.min > 15, show(R.slice(14)));
check('Not today frees the day and names the next one', R[19].now.mode === 'moved' && /Moved to tomorrow|Let go/.test(R[19].now.why) && R[20].now.mode !== 'moved', show(R.slice(14)));
R = keep(run(42, i => ({ ill: i >= 15 && i < 24, steps: i >= 15 && i < 24 ? 2000 : 6500 })));
check('ill: rest, then half the size or so, then a step at a time back to the same goal', R.slice(15, 24).every(r => r.now.mode === 'sick' && !r.now.alts.length) && ask(R[28], 'easy') <= goal(R[28], 'easy') * 0.6 && ask(R[35], 'easy') > ask(R[28], 'easy') && goal(R[35], 'easy') === goal(R[14], 'easy') && R[24].now.min <= 10, show(R.slice(14)));
R = keep(run(28, i => ({ away: i >= 14 && i < 19, does: i >= 14 && i < 19 ? 'no' : 1, taps: i === 15 ? [['mroadalt', 'room']] : [] })));
check('a trip: a walk or ten minutes in the room, a bonus, and nothing counts as missed', R[14].now.mode === 'trip' && /walk/.test(R[14].now.step) && /in your room/.test(R[15].now.step) && /bonus/.test(R[16].now.why) && ask(R[19], 'easy') < goal(R[19], 'easy') && goal(R[21], 'easy') === goal(R[14], 'easy'), show(R.slice(14)));
R = keep(run(84, i => ({ closed: i >= 14 && i < 70, noRing: i >= 14 && i < 70, does: i >= 14 && i < 70 ? 'no' : 1 })));
check('back after eight weeks: about half, growing over the next weeks', ask(R[70], 'easy') <= goal(R[70], 'easy') * 0.6 && ask(R[77], 'easy') > ask(R[70], 'easy') && R[70].now.min <= 20, show(R.slice(70)));
R = keep(run(35, (i, dw) => ({ does: dw >= 5 ? 1 : 'no' })));
check('weekends only: after three weeks it asks on those two days, in full, and holds', R.slice(28).filter(r => r.dow < 5).every(r => r.now.mode === 'free') && R[33].now.min >= 25 && ask(R[28], 'easy') >= ask(R[21], 'easy'), show(R.slice(14)));
R = keep(run(21, i => ({ short: i >= 14 ? 180 : 0 })));
check('short nights: ten minutes on those days', R.slice(14).some(r => r.now.min === 10) && R.slice(14).every(r => !r.now.min || r.now.min <= 45), show(R.slice(14)));
R = keep(run(21, (i, dw) => ({ does: i === 14 ? 'no' : 1 }), { gym: true }));
check('a missed gym day moves to the next day, and the weekend holds what moved', /strength|weights/.test(R[14].now.step) && /strength|weights/.test(R[15].now.step) && R[16].now.id === 'easy' && R[19].now.id === 'strength' && R[20].now.mode === 'free', show(R.slice(14)));
R = keep(run(21, i => ({ away: i >= 14 && i < 20, does: i >= 14 && i < 20 ? 'no' : 1 }), { gym: true }));
check('away, the gym waits', R.slice(14, 20).every(r => !r.g && r.now.mode === 'trip'), show(R.slice(14)));
for (const v of ['less', 'same', 'more']) {
  R = keep(run(16, i => ({ taps: i === 13 ? [['mroadsize', v]] : [] }))); const w = goal(R[13], 'easy');
  check('next week, ' + v + ': chosen on Sunday, there on Monday', !R[12].sizeOn && R[13].sizeOn && R[13].size === v && (v === 'less' ? ask(R[14], 'easy') < w : v === 'same' ? ask(R[14], 'easy') === w : goal(R[14], 'easy') > w), show(R.slice(7)));
}
check('no day asks for more than 75 minutes, a trip or a rest day never asks for more than 15, and nothing fails', EVERY.every(Q => !Q.A.errors.length && Q.every(r => !r.now || !(r.now.min > 75) && !(r.now.mode === 'trip' && r.now.min > 15) && !(r.now.mode === 'sick' && r.now.min))));
check('the roadmap page itself reads clean on every kind of day', EVERY.every(Q => Q.every(r => !r.page || !/undefined|NaN|null|\[object/.test(r.page))), EVERY.map(Q => (Q.find(r => r.page && /undefined|NaN|null/.test(r.page)) || {}).page).filter(Boolean)[0]);
check('every day it is open has one step, one short reason and seven marks', EVERY.every(Q => Q.every(r => r.x.closed || !r.now || r.now.step && r.now.why && r.now.why.length <= 75 && r.dots.length === 7 && !/undefined|NaN|null/.test(JSON.stringify(r.now)))), EVERY.map(Q => Q.filter(r => r.now && (r.now.why || '').length > 75).map(r => r.now.why)[0]).filter(Boolean)[0]);
console.log(n - bad + ' of ' + n + ' passed'); if (bad) process.exit(1);

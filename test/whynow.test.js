// "Why this, why now" and which session goes first. Run: node test/whynow.test.js
'use strict';
const assert = require('node:assert/strict'), W = require('../assets/web/js/whynow.js'), D = require('../assets/web/js/longday.js');
let n = 0; const ok = (name, f) => { f(); n++; };
const log = (days, mins, type = 'cardio', min = 30) => days.map((d, i) => ({ type, min, at: d + 'T' + String(Math.floor(mins[i % mins.length] / 60)).padStart(2, '0') + ':' + String(mins[i % mins.length] % 60).padStart(2, '0') }));
const WD = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'], WE = ['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13', '2026-11-28'];
ok('the usual hour is the middle of the first workouts on such days', () => { const u = W.usual(log(WD, [1030, 1040, 1035, 1020, 1050]).concat(log(WE, [540])), '2026-12-16'); assert.equal(u.mid, 1035); assert.equal(u.n, 5); assert.equal(W.usual(log(WE, [540]), '2026-12-19').mid, 540); });
ok('too few days, or hours all over the place, give none', () => { assert.equal(W.usual(log(WD.slice(1), [1030]), '2026-12-16'), null); assert.equal(W.usual(log(WD, [400, 1150, 420, 1100, 700]), '2026-12-16'), null); });
ok('deleted entries, today and old days do not count', () => { const L = log(WD, [1030]); L[0].del = true; assert.equal(W.usual(L, '2026-12-16'), null); assert.equal(W.usual(log(WD, [1030]), '2026-12-11'), null); assert.equal(W.usual(log(WD, [1030]), '2027-03-01'), null); });
ok('a second workout the same day does not move it', () => assert.equal(W.usual(log(WD, [600]).concat(log(WD, [1100])), '2026-12-16').mid, 600));
ok('each kind of training has its own hour, and a short walk is not training', () => {
  const gym = log(WD, [1048], 'strength'), walk = log(WD, [725], 'cardio', 18), ride = log(WD, [400], 'cardio', 45), all = gym.concat(walk);
  assert.equal(W.usual(all, '2026-12-16', 'strength').mid, 1050); assert.equal(W.usual(all, '2026-12-16', 'cardio'), null);
  assert.equal(W.usual(all.concat(ride), '2026-12-16', 'cardio').mid, 400); assert.equal(W.usual(all.concat(ride), '2026-12-16', 'strength').mid, 1050);
});
ok('the hint is only there while it helps', () => { const u = { from: 1020, mid: 1035, to: 1050 }; assert.match(W.cue(u, 600, 1170), /around 5:15 PM/); assert.match(W.cue(u, 1030, 1170), /About when/); assert.equal(W.cue(u, 1150, 1170), ''); assert.equal(W.cue(u, 600, 1000), ''); assert.equal(W.cue(null, 600, 1170), ''); });
ok('the week in one line', () => { assert.equal(W.week({ done: 40.4, ask: 150, left: 4 }), '40 of 150 minutes this week, 4 days left, today included'); assert.match(W.week({ done: 0, ask: 60, left: 1 }), /None of this week’s 60 minutes yet, today is the last day/); assert.match(W.week({ done: 0, ask: 60, left: 7 }), /just started/); assert.equal(W.week(null), ''); });
const base = { k: 'easy', day: { kind: 'normal' }, readiness: 82, slept: 7.17, low: '', care: '', lifted: null, today: '2026-12-16', sore: [], week: { done: 40, ask: 150, left: 5 }, usual: null, now: 600, end: 1170, worth: '3 to 5 points' };
const say = o => W.reasons(Object.assign({}, base, o)).map(r => r.join(': ')).join('\n');
ok('a goal already met is said, with why there is more', () => {
  const week = { done: 94, ask: 30, left: 4 }; assert.match(say({ week }), /94 minutes this week, past the 30 you needed\. More still helps/); assert.match(say({ week, gym: true }), /comes from your gym plan, not from the goal/);
  assert.doesNotMatch(say({ week }), /94 of 30/);
});
ok('an early estimate is called one', () => { const t = say({ readiness: 99, early: true }); assert.match(t, /Readiness 99 \(an estimate\)/); assert.match(t, /doesn’t know your normal yet/); assert.doesNotMatch(t, /hold back/); });
ok('reasons use the numbers they were given', () => { const t = say({}); assert.match(t, /Readiness 82, 7h 10m asleep\. Nothing in it says to hold back/); assert.match(t, /40 of 150/); assert.match(t, /Before 7:30 PM/); assert.match(t, /3 to 5 points/); });
ok('a low or strained morning is never called fine', () => { for (const o of [{ readiness: 55 }, { flag: 'HRV is 8% below your normal' }]) { const t = say(o); assert.doesNotMatch(t, /Nothing in it says/); assert.match(t, /gentle/); } assert.match(say({ k: 'strength', readiness: 60 }), /reps left/); });
ok('no reading is said, never filled in', () => { const t = say({ readiness: null, slept: null }); assert.match(t, /No reading from last night/); assert.doesNotMatch(t, /Readiness|asleep/); });
ok('a held-back day never says nothing holds it back', () => { const t = say({ low: 'You slept 4h 10m.', day: { kind: 'small', why: 'You slept 4h 10m.' } }); assert.match(t, /slept 4h 10m\. That is why this is the small version/); assert.doesNotMatch(t, /hold back/); });
ok('a push says how much more', () => assert.match(say({ day: { kind: 'push', extra: 10 } }), /You picked Push, so it is 10 minutes longer/));
ok('lifting says when the last one was', () => { assert.match(say({ k: 'strength', lifted: '2026-12-14' }), /Last lifted 2 days ago/); assert.match(say({ k: 'strength', lifted: '2026-12-15' }), /You lifted yesterday/); assert.match(say({ k: 'strength' }), /No lifting in the last four weeks/); });
ok('after the last good hour nothing is said about time', () => assert.doesNotMatch(say({ now: 1200 }), /The time/));
/* Which goes first. */
const st = (k, ask) => ({ k, ask }), day = o => D.today(Object.assign({ steps: [st('easy', 90), st('strength', 40)], done: {}, today: {}, dow: 0, mode: null, base: {} }, o));
ok('the plan order holds early in the week', () => { const o = day({}); assert.equal(o.k, 'easy'); assert.equal(o.pick, undefined); });
ok('lifting goes first when its days would run out', () => { const o = day({ dow: 4, done: { mod: 60 } }); assert.equal(o.k, 'strength'); assert.equal(o.pick, 'space'); });
ok('but not when the week can no longer hold everything', () => assert.equal(day({ dow: 5 }).k, 'easy'));
ok('no lifting two days in a row while something else fits', () => { const o = day({ steps: [st('strength', 40), st('easy', 90)], dow: 2, done: { str: 20 }, liftedYesterday: true }); assert.equal(o.k, 'easy'); assert.equal(o.pick, 'apart'); });
ok('alone in the plan, lifting still comes, and says why', () => { const o = day({ steps: [st('strength', 60)], dow: 6, done: { str: 20 }, liftedYesterday: true }); assert.equal(o.k, 'strength'); assert.equal(o.pick, 'tight'); });
/* Whole weeks, following the pick every day: nothing gets lost that the old order kept. */
ok('following it, the week still holds as much, with fewer lifting days in a row', () => {
  let row = 0, oldRow = 0, less = 0, runs = 0;
  for (const easy of [45, 90, 120, 150]) for (const str of [20, 40, 60, 80]) for (const flip of [0, 1]) for (let skip = 0; skip < 128; skip++) {
    const go = smart => { const done = { mod: 0, vig: 0, str: 0 }; let last = {}, r = 0; for (let dow = 0; dow < 7; dow++) { const steps = [st('easy', easy), st('strength', str)]; if (flip) steps.reverse(); let o = D.today({ steps, done, today: {}, dow, mode: null, base: {}, liftedYesterday: smart && (last.str || 0) >= 10, trainedYesterday: false }); const t = {}; if (o && o.min && !(skip >> dow & 1)) { t[D.FIELD[o.k]] = o.min; done[D.FIELD[o.k]] += o.min; if (o.k === 'strength' && last.str) r++; } last = t; } return { r, part: Math.min(1, done.mod / easy) + Math.min(1, done.str / str) }; };
    const a = go(true), b = go(false); runs++; row += a.r; oldRow += b.r; if (a.part < b.part - 0.34) less++;
  }
  assert.ok(row < oldRow, row + ' against ' + oldRow); assert.ok(less / runs < 0.02, less + ' of ' + runs + ' weeks lost a session');
  console.log('  lifting days in a row: ' + row + ', in the old order ' + oldRow + '; weeks that lost over a third of a step: ' + less + ' of ' + runs);
});
console.log('whynow.test.js: ' + n + ' checks passed');

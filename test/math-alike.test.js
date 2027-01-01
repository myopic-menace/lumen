/* Averages compare like with like: nights the ring maker read and nights Lumen estimates measure sleep differently, so a
   usual, a need, a debt or a month never mixes them. All nights are made up. */
'use strict';
const assert = require('assert'), J = '../assets/web/js/';
const SC = require(J + 'score.js'), LB = require(J + 'lookback.js'), QZ = require(J + 'quiz.js'), EV = require(J + 'evening.js'), SL = require(J + 'sleepcoach.js'), PE = require(J + 'personal.js'), VS = require(J + 'visit.js'), NT = require(J + 'notice.js'), OP = require(J + 'optimize.js');
const T = '2026-11-20', at = n => SC.addDays(T, -n);
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, m + ': ' + a + ' is not ' + b);
function night(d, h, eff, est, o) {
  const r = { src: est ? 'ring' : 'export', total: h * 3600, timeInBed: h * 36e4 / eff, efficiency: eff, latency: est ? 300 : 1500, hrv: 40, hrAvg: 60, hrLow: 52, steps: 6000, bedStart: SC.addDays(d, -1) + 'T23:00:00-07:00', bedEnd: d + 'T07:00:00-07:00' };
  return Object.assign(r, est ? { sleepSource: 'ring', sleepFrom: 'heart', stagesMissing: true } : {}, o);
}
// 60 maker's nights at 6h 30m and 80%, then the last `n` estimated at 7h 30m and 92%.
function days(n) { const D = {}; for (let i = 74; i >= 0; i--) D[at(i)] = i < n ? night(at(i), 7.5, 92, true) : night(at(i), 6.5, 80, false); return D; }

{ // which nights are read alike
  assert.strictEqual(SC.sleepHow({ src: 'export' }), SC.sleepHow({ src: 'ring', sleepSource: 'ring' }), 'the ring’s own stages and the maker’s export are one method');
  assert.notStrictEqual(SC.sleepHow(night(T, 7, 90, true)), SC.sleepHow(night(T, 7, 80, false)));
  const D = days(5), L = Object.keys(D).sort(); assert.strictEqual(SC.alike(D, L).length, 5);
  D[T] = night(T, 8, 99, false, { sleepEstimated: true }); assert.strictEqual(SC.alike(D, L).length, 4, 'a time in bed alone is not a night read');
  assert.deepStrictEqual(SC.alike({}, L), []);
}
{ // need and debt: seven estimated nights are not held against a need from the maker's nights
  const D = days(9); assert.strictEqual(SC.sleepNeed(D, T, 7.5), 7.5, 'not enough nights read this way: the target stands in');
  const b = SC.debt(D, T, 7.5); assert.strictEqual(b.nights, 9); assert.strictEqual(b.min, 0);
  assert.strictEqual(SC.debt(days(5), T, 8), null, 'five alike nights are too few');
  assert.strictEqual(SC.sleepNeed(days(0), T, 7.5), 7, 'one source all along works as before');
  assert.strictEqual(SC.sleepNeed(days(40), T, 8), 7.5);
}
{ // the month against the month before
  const D = days(15), R = { sleep: () => null, readiness: () => null }, S = { days: D, log: [] };
  const M = LB.month(S, '2026-11', T, R), g = k => M.rows.find(r => r.k === k);
  assert.strictEqual(g('total').now, '7h 30m'); assert.strictEqual(g('total').n, 15); assert.strictEqual(g('total').before, null); assert.ok(g('total').apart); assert.strictEqual(g('total').change, null);
  assert.strictEqual(LB.month({ days: days(0), log: [] }, '2026-11', T, R).rows.find(r => r.k === 'total').before, '6h 30m');
  D[T].steps = 10; assert.strictEqual(LB.month(S, '2026-11', T, R).rows.find(r => r.k === 'steps').now, '6,000', 'today’s steps so far are not a day');
  D[T].hrvCount = 2; D[T].hrv = 200; assert.strictEqual(LB.month(S, '2026-11', T, R).rows.find(r => r.k === 'hrv').now, '40 ms', 'a thin HRV reading stays out');
}
{ // per-week counts leave today out of the days they are divided by
  const S = { days: {}, log: [] }; for (let i = 1; i <= 14; i++) S.log.push({ id: 'a' + i, type: 'alcohol', drinks: 1, day: '2026-11-' + String(i).padStart(2, '0'), at: '2026-11-' + String(i).padStart(2, '0') + 'T19:00' });
  assert.strictEqual(LB.month(S, '2026-11', '2026-11-15', { sleep: () => null, readiness: () => null }).rows.find(r => r.k === 'drinks').now, '7');
}
{ // bedtime planning
  const w = QZ.windDown({ days: days(10), log: [], profile: {} }, T, true); near(w.eff, 0.92, 0.001, 'efficiency'); assert.strictEqual(w.need, 7.5 * 3600);
  assert.strictEqual(EV.falling(days(10), T, 0).min, 5); assert.strictEqual(EV.falling(days(3), T, 0).min, null, 'three nights read this way are too few');
  assert.strictEqual(SL.lightsOut(days(10), T, 400).latency, 5);
  const f = NT.forecast(days(40), T); assert.strictEqual(f.src, 'ring');
}
{ // a night the ring cut short has no wake-up; an estimated night can't steer a sleep window; the spread is a sample's
  const D = days(0); D[T] = night(T, 3, 90, true, { nightCut: true, sleepEstimated: true, bedEnd: T + 'T02:00:00-07:00' });
  assert.strictEqual(SL.stats(D, T, 420).early, 0); assert.strictEqual(SL.night(D, {}, T, 400), null);
  const q = SL.night(D, { [T]: { sol: 20, waso: 20 } }, T, 400); assert.strictEqual(q.bed, 400); assert.strictEqual(q.asleep, 360);
  assert.strictEqual(SL.night(days(3), {}, T), null); assert.strictEqual(SL.night(days(0), {}, T).from, 'ring');
  assert.notStrictEqual(SL.tip({ n: 14, gap: 0, late: 4, early: 8, sri: 90, last7: 7, hit7: 1 }).k, 'late', 'mostly early is not "sleeping in"');
}
{ // chance: with nothing going on, little is said
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283185 * rnd());
  let said = 0, best = 0, tried = 0;
  for (let k = 0; k < 300; k++) {
    const N = []; for (let i = 0; i < 40; i++) N.push({ yes: i % 5 === 0, hrv: 40 + 6 * g(), rhr: 55 + 3 * g(), sleep: 75 + 8 * g() });
    if (VS.nightsAfter(N, 5).rows.some(r => r.clear)) said++;
    const rows = []; for (let i = 0; i < 30; i++) rows.push({ d: SC.addDays('2026-09-01', i), factors: {}, data: { 'Morning energy': { v: 3 + g(), source: 'log' }, Sleep: { v: 420 + 40 * g(), source: 'ring' }, 'Sleep midpoint': { v: 540 + 30 * g(), source: 'ring' }, Steps: { v: 7000 + 2000 * g(), source: 'ring' }, Movement: { v: 30 + 10 * g(), source: 'log' }, Caffeine: { v: 150 + 50 * g(), source: 'log' } } });
    const b = PE.bestDays(rows, 'energy'); if (b.status === 'ok') { tried++; if (b.inputs.some(i => i.status === 'clear')) best++; }
  }
  assert.ok(said / 300 < 0.07, 'drinks card: ' + said); assert.ok(tried > 200 && best / tried < 0.1, 'best days: ' + best + ' of ' + tried);
  const N = []; for (let i = 0; i < 40; i++) N.push({ yes: i % 5 === 0, hrv: (i % 5 ? 40 : 25) + 3 * g(), rhr: 55, sleep: 75 }); assert.ok(VS.nightsAfter(N, 5).rows[0].clear, 'a real difference is still said');
}
console.log('math-alike: ok');
{ // a best bedtime: almost never from chance, still found when it is real, and the goal decides otherwise
  const BD = require(J + 'bedtime.js'); let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283185 * rnd());
  const run = gain => { let n = 0; for (let k = 0; k < 200; k++) { const D = {}, P = {}; for (let i = 0; i < 45; i++) { const d = at(i), m = Math.round(1365 + 30 * g()), t = m % 1440; D[d] = { src: 'ring', total: 27000, bedStart: (m >= 1440 ? d : SC.addDays(d, -1)) + 'T' + String(t / 60 | 0).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') }; P[d] = 78 + 8 * g() + (m < 1350 ? gain : 0); }
    const b = BD.ideal(D, T, d => P[d] === undefined ? null : P[d], { bed: 1365, wake: 420, need: 25200, eff: 0.9, target: 1365, fromRing: true }); if (b.from === 'nights') n++; else assert.ok(b.even && !b.short && b.target % 5 === 0); } return n / 200; };
  const none = run(0), real = run(14); assert.ok(none < 0.05, 'chance names a bedtime ' + none); assert.ok(real > 0.8, 'a real one is found ' + real);
  console.log('math-alike: bedtime ok');
}

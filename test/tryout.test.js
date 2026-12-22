/* Experiments on made-up people: does the verdict match what is really going on? */
'use strict';
const assert = require('node:assert/strict'), TR = require('../assets/web/js/tryout.js'), { random } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
const add = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10), S0 = '2026-03-01';
const trial = (id, start) => ({ id, start: start || S0 }), end = add(S0, 50);
// Nights around a base with day-to-day noise and a slow drift, moved by effect when the change was made.
function run(o) {
  const R = random(o.seed), g = () => { let s = 0; for (let i = 0; i < 12; i++) s += R(); return s - 6; }, x = trial(o.id || 'meal', add(S0, o.seed % 300)), V = {}, D = {};
  for (let i = 0; i < TR.MOST; i++) { const d = add(x.start, i), p = TR.day(x, d), did = R() < (o.keep ?? 1) ? +p.on : R() < 0.5 ? null : +!p.on; D[d] = did; V[d] = 58 + (o.drift || 0) * i + g() * (o.sd ?? 2) + (did ? o.effect || 0 : 0); }
  return TR.result(x, add(x.start, o.days || 50), d => V[d], d => D[d], o.skip);
}
t('each pair has one day of each kind, and the order is a fair draw that never changes', () => {
  let first = 0, all = 0; for (let k = 0; k < 200; k++) { const x = trial('meal', add(S0, k)); for (let i = 0; i < TR.MOST; i += 2) { const a = TR.day(x, add(x.start, i)), b = TR.day(x, add(x.start, i + 1)); assert.equal(a.pair, b.pair); assert.notEqual(a.on, b.on); first += a.on; all++; assert.deepEqual(a, TR.day(x, add(x.start, i))); } }
  assert.ok(Math.abs(first / all - 0.5) < 0.03, String(first / all)); assert.equal(TR.day(trial('meal'), add(S0, -1)), null); assert.equal(TR.day(trial('nope'), S0), null);
});
t('a change that does nothing is rarely called a help, even with a drift', () => {
  let bad = 0; for (let s = 1; s <= 2000; s++) { const v = run({ seed: s, drift: -0.05 }).verdict; if (v === 'helps' || v === 'worse') bad++; } console.log('  false calls ' + bad / 20 + '%'); assert.ok(bad / 2000 < 0.065);
});
t('a real change is found, and never called the wrong way round', () => {
  let hit = 0, wrong = 0; for (let s = 1; s <= 1000; s++) { const v = run({ seed: s, effect: -3 }).verdict; hit += v === 'helps'; wrong += v === 'worse'; } console.log('  a 3 bpm drop is found ' + hit / 10 + '%'); assert.ok(hit > 750); assert.equal(wrong, 0);
});
t('no verdict before the end, however good it looks', () => { const r = run({ seed: 4, effect: -20, days: 18 }); assert.equal(r.done, false); assert.equal(r.verdict, null); assert.equal(r.pairs, 9); });
t('days off the plan, unknown days and skipped days leave the pair out', () => {
  const r = run({ seed: 5, keep: 0.8 }); assert.ok(r.lost > 0 && r.pairs <= 10); const x = trial('meal'); const z = TR.result(x, end, () => 60, () => null); assert.equal(z.pairs, 0); assert.equal(z.verdict, 'few');
  const y = TR.result(x, end, () => 60, d => +TR.day(x, d).on, d => d < add(S0, 4)); assert.equal(y.lost, 2); assert.equal(y.pairs, 10);
});
t('no difference and too little to tell are told apart', () => {
  const x = trial('meal'), did = d => +TR.day(x, d).on; let i = 0; assert.equal(TR.result(x, end, () => 60 + (i++ % 2) * 0.1, did).verdict, 'no'); let u = 0, no = 0; for (let s = 1; s <= 300; s++) { const v = run({ seed: s, sd: 6, effect: -1.5 }).verdict; u += v === 'unclear'; no += v === 'no'; } assert.ok(u > 200 && no < 45, u + ' ' + no);
});
t('a higher HRV is good and a higher heart rate is not', () => {
  const f = id => { const x = trial(id), did = d => +TR.day(x, d).on; let i = 0; return TR.result(x, end, d => 50 + did(d) * 6 + (i++ % 3) * 0.5, did).verdict; }; assert.equal(f('breathe'), 'helps'); assert.equal(f('meal'), 'worse');
});
t('offers follow the weakest reading, need readings, and leave out what was answered lately', () => {
  const all = { hr: 14, hrv: 14, latency: 14, late: 14 }; assert.equal(TR.offer(all, { hr: 40, hrv: 80, latency: 80, late: 80 }, [], S0)[0], 'meal'); assert.deepEqual(TR.offer({ hr: 14 }, {}, [], S0), ['meal', 'walk']); assert.deepEqual(TR.offer({}, {}, [], S0), []);
  assert.ok(!TR.offer(all, {}, [{ id: 'meal', end: add(S0, -30), verdict: 'no' }], S0).includes('meal')); assert.ok(TR.offer(all, {}, [{ id: 'meal', end: add(S0, -30), verdict: 'few' }], S0).includes('meal'));
});
t('meal times stay clear of bed and far enough apart', () => { assert.deepEqual(TR.mealTimes(1200, 0, 1320), null); assert.deepEqual(TR.mealTimes(900, 840, 1320), { a: 840, b: 1020 }); assert.deepEqual(TR.mealTimes(1080, 0, 1350), { a: 1020, b: 1170 }); assert.deepEqual(TR.mealTimes(1290, 0, 1350), { a: 1170, b: 1290 }); assert.equal(TR.mealTimes(0, 0, 1320), null); });
t('every idea says what it rests on, and none touches medicines or supplements', () => {
  for (const [k, x] of Object.entries(TR.ITEMS)) { assert.ok(TR.OUT[x.out] && x.on && x.off && x.why && (x.auto || x.ask), k); if (x.basis === 'tested') assert.ok(x.src, k); else assert.match(x.why, /guess/i); assert.doesNotMatch(x.name + x.on, /supplement|melatonin|magnesium|dose|pill/i); }
});
console.log('tryout.test.js: ' + n + ' checks passed');

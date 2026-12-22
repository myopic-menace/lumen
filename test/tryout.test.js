/* Experiments on made-up people: does the verdict match what is really going on? */
'use strict';
const assert = require('node:assert/strict'), TR = require('../assets/web/js/tryout.js'), { random } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
const add = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10), S0 = '2026-06-01';
// Nights that resemble their neighbours (rho) with a slow drift a month, moved by eff once the change begins.
function person(o) {
  const R = random(o.seed), g = () => { let s = 0; for (let i = 0; i < 12; i++) s += R(); return s - 6; }, rho = o.rho ?? 0.3, V = {}; let e = g();
  for (let i = -60; i < 50; i++) { e = rho * e + Math.sqrt(1 - rho * rho) * g(); V[add(S0, i)] = 58 + e * (o.sd || 2.2) + (o.drift || 0) * i / 30 + (i >= 0 ? o.eff || 0 : 0); }
  return V;
}
const run = (o, days) => { const V = person(o); return TR.result({ id: o.id || 'meal', start: S0 }, add(S0, days || 48), d => V[d], d => +(d >= S0)); };
const share = (o, v) => { let c = 0; for (let s = 1; s <= 1000; s++) c += v.includes(run({ ...o, seed: s }).verdict); return c / 10; };
t('a change that does nothing is rarely called a help or a harm', () => { [0, 0.3, 0.5].forEach(rho => { const p = share({ rho }, ['helps', 'worse']); console.log('  does nothing, nights alike ' + rho + ': wrong ' + p + '%'); assert.ok(p < 6); }); });
t('a slow drift of its own is seldom taken for the change', () => assert.ok(share({ drift: -0.5 }, ['helps']) < 6));
t('a real change is found, and never called the wrong way round', () => { const p = share({ eff: -3 }, ['helps']); console.log('  a 3 bpm drop is found ' + p + '%'); assert.ok(p > 80); assert.equal(share({ eff: -3 }, ['worse', 'no']), 0); });
t('a higher HRV is good', () => assert.ok(share({ id: 'breathe', eff: 7 }, ['helps']) > 95));
t('no verdict before the end, however good it looks', () => { const r = run({ seed: 4, eff: -20 }, 18); assert.equal(r.done, false); assert.equal(r.verdict, null); assert.equal(r.nights, 18); });
t('unknown days and skipped days are left out, never read as a no', () => {
  const V = person({ seed: 2 }), T = { id: 'away', start: S0 }; let r = TR.result(T, add(S0, 30), d => V[d], d => d >= S0 && +d.slice(8) % 2 ? 1 : null); assert.equal(r.nights, 15); assert.equal(r.done, false);
  r = TR.result(T, add(S0, 48), d => V[d], () => null); assert.equal(r.verdict, 'few'); r = TR.result(T, add(S0, 25), d => V[d], () => 1, d => d >= S0 && d < add(S0, 5)); assert.equal(r.nights, 20);
});
t('looking back needs enough days of both kinds and a real difference between them', () => {
  const R = random(5), rows = (gap, eff, k) => Array.from({ length: k }, (_, i) => { const late = i % 2; return { at: 840 + late * gap + R() * 20, v: 58 + (late ? eff : 0) + (R() - 0.5) * 3 }; });
  assert.equal(TR.lookBack(rows(180, 3, 20)), null); assert.equal(TR.lookBack(rows(20, 3, 60)), null); const r = TR.lookBack(rows(180, 3, 60)); assert.equal(r.verdict, 'helps'); assert.ok(r.cut > 840 && r.cut <= 1040); assert.equal(TR.lookBack(rows(180, 0, 60)).verdict, 'no');
});
t('offers follow the weakest reading and leave out what does not fit or was answered lately', () => {
  const all = { hr: 14, hrv: 14, latency: 14, late: 14 }; assert.equal(TR.offer(all, { hr: 40, hrv: 80, latency: 80 }, {}, [], S0)[0], 'meal'); assert.deepEqual(TR.offer({ hr: 14 }, {}, {}, [], S0), ['meal', 'walk']); assert.deepEqual(TR.offer({}, {}, {}, [], S0), []);
  assert.ok(!TR.offer(all, {}, { meal: true }, [], S0).includes('meal')); const past = v => [{ id: 'walk', end: add(S0, -40), verdict: v }]; assert.ok(!TR.offer(all, {}, {}, past('no'), S0).includes('walk')); assert.ok(TR.offer(all, {}, {}, past('stopped'), S0).includes('walk'));
});
t('the meal time is never earlier than 3 hours before bed, and never later than usual', () => { assert.equal(TR.mealTime(840, 1320), null); assert.equal(TR.mealTime(1290, 1320), 1140); assert.equal(TR.mealTime(1180, 1320), null); assert.equal(TR.mealTime(0, 1320), null); });
t('every idea is a healthy one, says what it rests on, and never asks for a worse day', () => {
  for (const [k, x] of Object.entries(TR.ITEMS)) { assert.ok(TR.OUT[x.out] && x.act && x.why && (x.auto || x.ask) && !x.off, k); if (x.basis === 'tested') assert.ok(x.src, k); else assert.match(x.why, /guess/i); assert.doesNotMatch(x.name + x.act, /supplement|melatonin|magnesium|dose|pill|skip|later|less sleep/i); }
});
console.log('tryout.test.js: ' + n + ' checks passed');

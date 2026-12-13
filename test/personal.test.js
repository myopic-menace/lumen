/* Personal ranges, best days and sleep shortfall (personal.js). Synthetic rows only. */
'use strict';
const assert = require('assert');
const PE = require('../assets/web/js/personal.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function day(i) { const d = new Date(Date.UTC(2026, 6, 1 + i, 12)); return d.toISOString().slice(0, 10); }
// rows like OP.collect makes, oldest first
function rows(len, fill) {
  const out = [];
  for (let i = 0; i < len; i++) { const r = { d: day(i), data: {}, factors: {}, g: { sleep: 8 }, issue: false }; fill(r, i); out.push(r); }
  return out;
}
const put = (r, k, v, source = 'ring') => { r.data[k] = { v, unit: '', source }; };

t('a range that holds in both halves is named, with its counts', () => {
  const R = rng(1), L = rows(90, (r) => {
    const sleep = 360 + R() * 150; put(r, 'Sleep', sleep);
    put(r, 'Morning energy', (sleep > 460 ? 4 : 3) + (R() - 0.5) * 0.6, 'log');
  });
  const x = PE.range(L, 'energy', PE.EXPOSURES[0]);
  assert.strictEqual(x.status, 'range'); assert.strictEqual(x.best, 2); assert.strictEqual(x.n, 90);
  assert.ok(/or more$/.test(PE.rangeText(x)));
  assert.ok(x.gap > 0.5 && x.from === day(0) && x.to === day(89));
});

t('noise gives no range', () => {
  const R = rng(7), L = rows(90, (r) => { put(r, 'Sleep', 360 + R() * 150); put(r, 'Morning energy', 1 + R() * 4, 'log'); });
  assert.notStrictEqual(PE.range(L, 'energy', PE.EXPOSURES[0]).status, 'range');
});

t('too few days, other sources and symptom days are left out and counted', () => {
  const L = rows(30, (r, i) => { put(r, 'Sleep', 400 + i); put(r, 'HRV', 50, i < 12 ? 'phone' : 'ring'); if (i === 29) r.issue = true; });
  const x = PE.range(L, 'hrv', PE.EXPOSURES[0]);
  assert.strictEqual(x.status, 'few'); assert.strictEqual(x.n, 17); assert.strictEqual(x.excluded, 12); assert.strictEqual(x.source, 'ring');
});

t('readiness is never ranged against sleep, which its own formula uses', () => {
  const L = rows(40, (r) => { put(r, 'Sleep', 420); put(r, 'Readiness', 70); });
  assert.ok(PE.ranges(L, 'readiness').every(x => !x.exposure.circular));
});

t('activity the day before pairs with the next morning only when the days are consecutive', () => {
  const L = rows(3, (r, i) => { put(r, 'Steps', 1000 * (i + 1)); put(r, 'Morning energy', 3, 'log'); });
  L.splice(1, 1); // a gap
  const x = PE.range(L, 'energy', PE.EXPOSURES[2]);
  assert.strictEqual(x.n, 0);
});

t('best days: a weekend habit is not mistaken for an effect', () => {
  const R = rng(3), L = rows(120, (r) => {
    const we = [0, 6].includes(new Date(r.d + 'T12:00:00Z').getUTCDay());
    put(r, 'Sleep', (we ? 510 : 420) + (R() - 0.5) * 30);
    put(r, 'Morning energy', (we ? 4 : 3) + R() * 1.2, 'log');
  });
  const b = PE.bestDays(L, 'energy');
  assert.strictEqual(b.status, 'ok');
  assert.ok(b.weekendBest > b.best / 2, 'most best days are weekends');
  const s = b.inputs.find(x => x.name === 'Sleep');
  assert.notStrictEqual(s.status, 'clear', 'within weekends, sleep does not separate best days');
});

t('best days: ties at the top rating are said plainly', () => {
  const L = rows(40, (r, i) => put(r, 'Morning energy', i % 2 ? 5 : 3, 'log'));
  const b = PE.bestDays(L, 'energy');
  assert.strictEqual(b.status, 'ties'); assert.ok(/tie at the top/.test(b.reason));
});

t('sleep shortfall counts measured nights against the plan; missing nights stay missing', () => {
  const L = rows(14, (r, i) => { if (i % 4 !== 0) put(r, 'Sleep', i % 2 ? 420 : 500); });
  const s = PE.shortfall(L, 14);
  assert.strictEqual(s.missing, 4); assert.strictEqual(s.measured, 10);
  const shortNights = L.filter(r => r.data.Sleep && r.data.Sleep.v === 420).length;
  assert.strictEqual(s.short, shortNights * 60); assert.strictEqual(s.nShort, shortNights);
  assert.strictEqual(PE.shortfall(rows(14, () => {}), 14).status, 'few');
});

t('diminishing returns: more than the middle range adds nothing more', () => {
  const R = rng(11); let prev = 0;
  const L = rows(120, (r) => {
    const steps = 2000 + R() * 12000; put(r, 'Steps', steps, 'phone');
    put(r, 'Morning energy', (prev > 5000 ? 4 : 2.8) + (R() - 0.5) * 0.6, 'log'); prev = steps;
  });
  const x = PE.range(L, 'energy', PE.EXPOSURES[2]);
  assert.strictEqual(x.status, 'plateau'); assert.ok(x.top - x.rest > 0.8);
});

t('delayed effects: a planted two-day lag holds; noise and an outlier do not', () => {
  const R = rng(21), alc = [];
  const L = rows(160, (r, i) => {
    const a = R() < 0.3 ? 1 : 0; alc.push(a); r.factors.Alcohol = a;
    const two = i >= 2 ? alc[i - 2] : 0;
    put(r, 'Morning energy', 3.6 - two * 1.0 + (R() - 0.5) * 0.8, 'log');
  });
  const D = PE.delayed(L, 'energy');
  assert.ok(D.held.some(h => h.input.key === 'Alcohol' && h.lag === 2 && h.late.diff < 0), 'two days later');
  assert.ok(!D.held.some(h => h.input.key === 'Alcohol' && h.lag === 1), 'not the next day');
  const R2 = rng(5), N = rows(160, (r, i) => { r.factors.Alcohol = R2() < 0.3 ? 1 : 0; put(r, 'Steps', R2() * 10000); put(r, 'Morning energy', 1 + R2() * 4 + (i === 80 ? 40 : 0), 'log'); });
  assert.strictEqual(PE.delayed(N, 'energy').held.length, 0);
  assert.strictEqual(PE.delayed(rows(10, () => {}), 'energy').status, 'few');
});

t('35.3 bottleneck: one constraint is ranked, by room, evidence, feasibility and relevance', () => {
  // Sleep and steps both go with better mornings. Lately sleep is short on most nights; steps are mostly fine.
  const R = rng(21); let prev = 9000;
  const L = rows(100, (r, i) => {
    const late = i >= 86, sleep = late && i % 4 ? 380 + R() * 40 : 400 + R() * 110, steps = late ? 9500 + R() * 3000 : 3000 + R() * 10000;
    put(r, 'Sleep', sleep); put(r, 'Steps', steps, 'phone');
    put(r, 'Morning energy', 2.6 + (sleep > 470 ? 1 : 0) + (prev > 8500 ? 0.7 : 0) + (R() - 0.5) * 0.5, 'log'); prev = steps;
  });
  const B = PE.bottleneck(L, 'energy');
  assert.strictEqual(B.status, 'one');
  assert.strictEqual(B.pick.range.exposure.k, 'sleep');
  assert.ok(B.pick.room >= 0.6 && B.pick.recent.below >= 9 && B.pick.recent.n === 14, JSON.stringify(B.pick.recent));
  ['room', 'evidence', 'feasibility', 'relevance', 'score'].forEach(k => assert.ok(B.pick[k] > 0 && B.pick[k] <= 1, k + ' ' + B.pick[k]));
  assert.ok(B.checked >= 3 && B.held >= 1);
  const T = PE.bottleneckText(B);
  assert.strictEqual(T.title, 'Sleep');
  assert.ok(/^On \d+ of your last 14 recorded nights, sleep was under \dh \d\dm\. Mornings after .+ averaged [\d.]+\/5 morning energy; the rest averaged [\d.]+\/5\./.test(T.text), T.text);
  assert.ok(/^Observed: [\d.]+ points? higher morning energy in that range, over \d+ mornings, Jul 1 to Oct 8, one source \(log\)\.$/.test(T.why[0]), T.why[0]);
  assert.ok(/outside the range/.test(T.why[1]) && /things were compared/.test(T.why[2]) && /not proof/.test(T.why[3]));
  // Never a list: one pick, the rest only counted.
  assert.ok(!Array.isArray(B.pick) && typeof B.lower === 'number');
  // Hidden for good: the next one in line, or nothing.
  const H = PE.bottleneck(L, 'energy', { never: { sleep: 1 } });
  assert.ok(H.status === 'none' ? H.reason === 'hidden' : H.pick.range.exposure.k !== 'sleep');
  // Progression paused: no suggestion at all.
  const P = PE.bottleneck(L, 'energy', { paused: true });
  assert.strictEqual(P.status, 'none'); assert.strictEqual(P.reason, 'paused'); assert.strictEqual(P.pick, undefined);
});

t('35.3 bottleneck: nothing when the comparison is weak, or when recent days are already in range', () => {
  const R = rng(7), noise = rows(90, (r) => { put(r, 'Sleep', 360 + R() * 150); put(r, 'Morning energy', 1 + R() * 4, 'log'); });
  const W = PE.bottleneck(noise, 'energy');
  assert.strictEqual(W.status, 'none'); assert.strictEqual(W.reason, 'weak');
  const R2 = rng(1), fine = rows(90, (r, i) => {
    const sleep = i >= 76 ? 480 + R2() * 25 : 360 + R2() * 150; put(r, 'Sleep', sleep);
    put(r, 'Morning energy', (sleep > 460 ? 4 : 3) + (R2() - 0.5) * 0.6, 'log');
  });
  const F = PE.bottleneck(fine, 'energy');
  assert.strictEqual(F.status, 'none'); assert.strictEqual(F.reason, 'inrange');
  // Too few recent readings of the exposure: not ranked on a guess.
  const gap = fine.map((r, i) => i >= 80 ? Object.assign({}, r, { data: { 'Morning energy': r.data['Morning energy'] } }) : r);
  const G = PE.bottleneck(gap, 'energy');
  assert.strictEqual(G.status, 'none'); assert.strictEqual(G.reason, 'recent');
});

t('38.3 delayed effects: an answered tag two days before holds; unanswered days are never counted as no', () => {
  const R = rng(31), yes = [];
  const L = rows(120, (r, i) => {
    const a = R(); yes.push(a < 0.4 ? 1 : a < 0.8 ? 0 : null);            // a fifth of the days: no answer
    if (yes[i] !== null) r.factors['Tag · late meal'] = yes[i];
    put(r, 'Morning energy', 3.6 - (i >= 2 && yes[i - 2] === 1 ? 0.9 : 0) + (R() - 0.5) * 0.5, 'log');
  });
  const D = PE.delayed(L, 'energy'), hit = D.held.filter(c => c.input.tag === 'late meal');
  assert.strictEqual(D.tags, 1);
  assert.ok(hit.some(c => c.lag === 2 && c.late.z < 0), JSON.stringify(D.held.map(c => [c.input.key, c.lag])));
  const two = hit.filter(c => c.lag === 2)[0], answered = yes.filter(v => v !== null).length;
  assert.ok(two.n <= answered && two.n < 110, 'only answered days are compared: ' + two.n + ' of ' + answered);
  // A tag answered a handful of times is not looked at.
  const few = rows(120, (r, i) => { if (i % 20 === 0) r.factors['Tag · sauna'] = 1; put(r, 'Morning energy', 3 + R(), 'log'); });
  assert.strictEqual(PE.delayed(few, 'energy').tags, 0);
});

console.log(n + ' personal tests passed');

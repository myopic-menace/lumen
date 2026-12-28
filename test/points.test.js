'use strict';
const assert = require('node:assert/strict'), PO = require('../assets/web/js/points.js'), SC = require('../assets/web/js/score.js'), SM = require('../assets/web/js/sample.js'), LP = require('../assets/web/js/parse.js');
let n = 0; const t = (name, f) => { f(); n++; };
const P = (k, w, score) => ({ k, w, score, v: String(score) });
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, a + ' is not ' + b);
const sum = a => a.reduce((x, y) => x + y, 0);

t('each part has its share of 100, and what they earn adds up to the score', () => {
  const d = PO.day({ score: 80, parts: [P('A', 60, 100), P('B', 40, 50)] });
  assert.deepEqual(d.parts.map(p => [p.share, p.got]), [[60, 60], [40, 20]]); assert.equal(d.cap, 0);
});
t('a part with no reading gives its share to the others, as the score does', () => {
  const d = PO.day({ score: 90, parts: [P('A', 50, 100), P('B', 25, null), P('C', 25, 70)] });
  near(sum(d.parts.map(p => p.share)), 100); near(d.parts[1].share, 0); near(sum(d.parts.map(p => p.got)), 90);
});
t('a reading of zero earns nothing and keeps its share; no reading has no share', () => {
  const z = PO.day({ score: 60, parts: [P('A', 60, 100), P('B', 40, 0)] }), m = PO.day({ score: 100, parts: [P('A', 60, 100), P('B', 40, null)] });
  assert.deepEqual([z.parts[1].share, z.parts[1].got, z.parts[1].has], [40, 0, true]);
  assert.deepEqual([m.parts[1].share, m.parts[1].got, m.parts[1].has], [0, 0, false]); near(m.parts[0].share, 100);
});
t('a day with no score is left out, not counted as zero', () => {
  const w = PO.week([null, { score: null, parts: [P('A', 1, 50)] }, { score: 80, parts: [P('A', 1, 80)] }, { score: 60, parts: [P('A', 1, 60)] }]);
  assert.equal(w.n, 2); assert.equal(w.score, 70); near(w.parts[0].miss, 30);
});
t('no days at all', () => { const w = PO.week([]); assert.deepEqual([w.n, w.score, w.parts], [0, null, []]); assert.equal(PO.pick(w), null); });
t('a week still adds up when parts come and go', () => {
  const w = PO.week([{ score: 80, parts: [P('A', 50, 80), P('B', 50, 80)] }, { score: 40, parts: [P('A', 50, 40), P('B', 50, null)] }]);
  near(sum(w.parts.map(p => p.share)), 100); near(sum(w.parts.map(p => p.got)), 60); assert.deepEqual(w.parts.map(p => p.n), [2, 1]);
});
t('the ceiling on a short night is kept apart, and counts toward sleeping longer', () => {
  const N = {}; for (let i = 0; i < 8; i++) N[SC.addDays('2026-12-21', -i)] = { total: 5.5 * 3600, efficiency: 95, latency: 300, bedStart: SC.addDays('2026-12-20', -i) + 'T22:30', bedEnd: SC.addDays('2026-12-21', -i) + 'T04:50' };
  const S = SC.sleepScore(N, '2026-12-21', { sleep: 8 });
  assert.equal(S.score, 50);
  const w = PO.week([S, S, S, S]); near(sum(w.parts.map(p => p.got)) - w.cap, 50, .51); assert.ok(w.cap > 0);
  const p = PO.pick(w); assert.equal(p.k, 'Total sleep'); assert.ok(p.gain > w.cap);
});
t('real scores: parts and ceiling add up for every scored day', () => {
  const days = {}; LP.ingestFile(days, 's.json', JSON.stringify(SM.make('2026-12-21', 60))); let c = 0;
  Object.keys(days).forEach(d => { const s = SC.day(days, d, { sleep: 8, train: () => ({ mod: 30, vig: 5, str: 10 }) }); ['sleep', 'readiness', 'activity'].forEach(k => {
    const x = PO.day(s[k]); if (!x) return; c++; near(sum(x.parts.map(p => p.got)) - x.cap, s[k].score, .51 + 1e-9); near(sum(x.parts.map(p => p.share)), 100, 1e-6); }); });
  assert.ok(c > 100);
});
t('the biggest loss a person can act on, 3 points or more, from 4 scored days', () => {
  const x = { score: 50, parts: [P('Last night\'s sleep', 40, 0), P('HRV last night', 30, 80), P('Efficiency', 30, 90)] };
  assert.equal(PO.pick(PO.week([x, x, x])), null);
  const p = PO.pick(PO.week([x, x, x, x])); assert.equal(p.k, 'HRV last night'); near(p.gain, 6);
  assert.equal(PO.pick(PO.week([x, x, x, x]), k => k !== 'HRV last night').k, 'Efficiency');
  const y = { score: 99, parts: [P('Steps', 60, 97), P('Strength', 40, 100)] }; assert.equal(PO.pick(PO.week([y, y, y, y])), null);
});
t('rounded points still add up', () => {
  assert.deepEqual(PO.whole([33.4, 33.3, 33.3]), [34, 33, 33]); assert.equal(sum(PO.whole([10.5, 20.5, 30.5, 8.4])), 70); assert.deepEqual(PO.whole([]), []);
});
t('two groups of days: six on each side and a clear gap', () => {
  const hi = [7000, 7200, 7400, 7100, 7300, 7200], lo = [4000, 4300, 4100, 4200, 4400, 4000];
  assert.deepEqual([PO.groups(hi, lo).nOn, Math.round(PO.groups(hi, lo).on)], [6, 7200]);
  assert.equal(PO.groups(hi.slice(1), lo), null); assert.equal(PO.groups(lo, hi), null); assert.equal(PO.groups([1, 9, 2, 8, 3, 7], [1, 8, 2, 8, 3, 7]), null);
  assert.equal(PO.groups([5, 5, 5, 5, 5, 5], [5, 5, 5, 5, 5, 5]), null);
});
console.log(n + ' points checks passed');

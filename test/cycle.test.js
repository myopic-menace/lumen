/* Cycle tracking: periods, cycle day, phase and the next period's window (cycle.js). Synthetic entries only. */
'use strict';
const assert = require('assert');
const CY = require('../assets/web/js/cycle.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function add(d, k) { return new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10); }
let id = 0;
function period(log, start, days, extra) { for (let i = 0; i < days; i++) log.push(Object.assign({ id: 'c' + (id++), type: 'cycle', day: add(start, i), at: add(start, i) + 'T08:00', flow: i === 0 ? 'heavy' : 'light' }, extra || {})); }

t('bleeding days group into periods; spotting alone does not start one', () => {
  const log = [];
  period(log, '2026-09-01', 5);
  log.push({ id: 's', type: 'cycle', day: '2026-09-20', at: '2026-09-20T08:00', flow: 'spotting' });
  period(log, '2026-09-29', 4);
  const P = CY.periods(log);
  assert.deepStrictEqual(P.map(p => [p.start, p.days]), [['2026-09-01', 5], ['2026-09-29', 4]]);
});

t('with no periods there is nothing to say', () => {
  assert.deepStrictEqual(CY.status([], '2026-12-14'), { periods: 0, enough: false });
});

t('one period: the cycle day and phase, but no estimate of the next yet', () => {
  const log = []; period(log, '2026-12-01', 5);
  const st = CY.status(log, '2026-12-14');
  assert.strictEqual(st.day, 14); assert.strictEqual(st.enough, false); assert.strictEqual(st.phase, 'between', 'no phase out of a borrowed 28 days');
});

t('regular cycles give the usual length, the phase and the next window', () => {
  const log = [];
  ['2026-08-03', '2026-08-31', '2026-09-28', '2026-10-27', '2026-11-24'].forEach(d => period(log, d, 5));
  const st = CY.status(log, '2026-12-14');
  assert.strictEqual(st.avgLen, 28); assert.strictEqual(st.periodLen, 5); assert.strictEqual(st.enough, true);
  assert.strictEqual(st.day, 21); assert.strictEqual(st.phase, 'luteal');
  assert.strictEqual(st.next.day, '2026-12-22'); assert.ok(st.next.from <= '2026-12-20' && st.next.to >= '2026-12-24');
  assert.strictEqual(CY.status(log, '2026-11-26').phase, 'period');
  assert.strictEqual(CY.status(log, '2026-12-01').phase, 'follicular');
  assert.strictEqual(CY.status(log, '2026-12-28').phase, 'late');
});

t('entries after "today" are not counted', () => {
  const log = []; period(log, '2026-11-01', 5); period(log, '2026-12-20', 5);
  assert.strictEqual(CY.status(log, '2026-12-14').periods, 1);
});

t('ring numbers by phase need complete cycles, and estimated sleep is left out', () => {
  const log = [], days = {};
  ['2026-08-03', '2026-08-31', '2026-09-28', '2026-10-27'].forEach(d => period(log, d, 5));
  for (let i = 0; i < 85; i++) { const d = add('2026-08-03', i); days[d] = { hrv: 50, hrLow: 52, tempDev: 0.1, total: 27000, sleepEstimated: i % 2 === 0 }; }
  const B = CY.byPhase(log, days, '2026-12-14');
  assert.ok(B.period && B.luteal && B.follicular);
  assert.strictEqual(B.luteal.hrv, 50);
  assert.strictEqual(CY.byPhase(log.slice(0, 5), days, '2026-12-14'), null);
});

t('symptoms are counted with the phase they mostly fall in', () => {
  const log = [];
  ['2026-09-01', '2026-09-29', '2026-10-27'].forEach(d => period(log, d, 5, { symptoms: ['Cramps'] }));
  log.push({ id: 'x', type: 'cycle', day: '2026-09-23', at: '2026-09-23T08:00', symptoms: ['Cyst pain'] });
  const C = CY.symptomCounts(log, '2026-12-14');
  assert.deepStrictEqual(C[0], { name: 'Cramps', n: 15, phase: 'period' });
  assert.strictEqual(C.find(c => c.name === 'Cyst pain').phase, null);
});

t('0.87 history lists complete cycles with their period length', () => {
  const log = []; [['2026-06-21', 5], ['2026-07-20', 6], ['2026-08-15', 5], ['2026-12-19', 2]].forEach(p => period(log, p[0], p[1]));
  const H = CY.history(log, '2026-12-20');
  assert.deepStrictEqual(H, [{ start: '2026-06-21', len: 29, period: 5 }, { start: '2026-07-20', len: 26, period: 6 }]);
});

t('0.87 status gives the spread and range for "± days"', () => {
  const log = []; ['2026-06-21', '2026-07-20', '2026-08-15', '2026-09-17', '2026-10-15', '2026-11-15', '2026-12-19'].forEach(d => period(log, d, 5));
  const st = CY.status(log, '2026-12-20');
  assert.strictEqual(st.avgLen, 30); assert.strictEqual(st.spread, 4); assert.strictEqual(st.minLen, 26); assert.strictEqual(st.maxLen, 34);
});

t('0.87 calendar marks: logged days, past fertile windows, then estimates only after two cycles', () => {
  const log = []; ['2026-10-01', '2026-10-29', '2026-11-26'].forEach(d => period(log, d, 5));
  const m = CY.marks(log, '2026-11-27', '2026-10-01', '2027-01-31');
  assert.strictEqual(m['2026-11-26'], 'per'); assert.strictEqual(m['2026-10-14'], 'ov'); assert.strictEqual(m['2026-10-12'], 'fer');
  // Five days before ovulation and that day, never after it: past and to come alike.
  const fer = (a, b) => Object.keys(m).filter(d => d >= a && d <= b && /fer|ov/.test(m[d])).sort().join();
  assert.strictEqual(fer('2026-10-01', '2026-10-28'), '2026-10-09,2026-10-10,2026-10-11,2026-10-12,2026-10-13,2026-10-14');
  assert.strictEqual(fer('2026-11-28', '2026-12-23'), '2026-12-04,2026-12-05,2026-12-06,2026-12-07,2026-12-08,2026-12-09');
  const ph = d => CY.status(log, d).phase; assert.strictEqual([ph('2026-12-03'), ph('2026-12-04'), ph('2026-12-09'), ph('2026-12-10')].join(), 'follicular,fertile,fertile,luteal');
  const P = CY.periods(log, '2026-11-27'); assert.strictEqual(['2026-10-08', '2026-10-09', '2026-10-14', '2026-10-15'].map(d => CY.phaseOf(P, d)).join(), 'follicular,fertile,fertile,luteal');
  assert.strictEqual(m['2026-11-28'], 'pper', 'the rest of the period under way');
  assert.strictEqual(m['2026-12-09'], 'ov'); assert.strictEqual(m['2026-12-24'], 'pper');
  assert.ok(!Object.keys(m).some(d => d < '2026-11-27' && m[d] === 'pper'), 'no estimates in the past');
  const one = []; period(one, '2026-11-26', 5);
  assert.ok(!Object.values(CY.marks(one, '2026-11-27', '2026-11-01', '2027-01-31')).some(k => k === 'pper' || k === 'fer'), 'no estimates from one period');
  const sp = log.concat([{ id: 's', type: 'cycle', day: '2026-11-10', at: '2026-11-10T08:00', flow: 'spotting' }]);
  assert.strictEqual(CY.marks(sp, '2026-11-27', '2026-11-01', '2026-11-30')['2026-11-10'], 'spot');
});

t('0.87 temperature by cycle day and the rise after ovulation', () => {
  const log = [], days = {}; const S = ['2026-10-01', '2026-10-29', '2026-11-26', '2026-12-24'];
  S.forEach(d => period(log, d, 5));
  for (let c = 0; c < 3; c++) for (let k = 0; k < 28; k++) { const d = add(S[c], k); days[d] = { tempDev: k + 1 <= 14 ? -0.1 : 0.2 }; }
  const C = CY.tempCycles(log, days, '2026-12-25', 3);
  assert.strictEqual(C.length, 4); assert.strictEqual(C[0].len, null); assert.strictEqual(C[0].temps.length, 2); assert.strictEqual(C[1].len, 28);
  const r = CY.tempRise(C); assert.strictEqual(r.n, 3); assert.ok(Math.abs(r.rise - 0.3) < 0.01);
  assert.strictEqual(CY.tempRise(C.slice(0, 2)), null, 'one cycle is not a pattern');
});

t('which half of a cycle a day is in: before, after, or not known', () => {
  const log = []; period(log, '2026-09-01', 5); period(log, '2026-09-29', 5); period(log, '2026-10-27', 5);
  const f = CY.sides(log, '2026-11-20');
  assert.strictEqual(f('2026-09-02'), 'before'); assert.strictEqual(f('2026-09-24'), 'after'); assert.strictEqual(f('2026-09-15'), null, 'around ovulation');
  assert.strictEqual(f('2026-08-20'), null, 'before the first period logged'); assert.strictEqual(f('2026-11-04'), 'before'); assert.strictEqual(f('2026-11-18'), 'after');
  assert.strictEqual(CY.sides(log, '2026-11-28')('2026-11-27'), 'after', 'a late period is still after'); assert.strictEqual(CY.sides(log, '2027-02-01')('2027-01-30'), null, 'long gone is not known');
  assert.strictEqual(CY.sides([], '2026-11-20')('2026-11-18'), null);
  const one = []; period(one, '2026-10-27', 5); assert.strictEqual(CY.sides(one, '2026-11-20')('2026-11-18'), null, 'one period is not a pattern');
});

console.log(n + ' cycle tests passed');

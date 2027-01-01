/* Health pages against the same numbers worked out by hand: blood pressure windows, blood work ranges, weeks, nights. */
'use strict';
const assert = require('assert'), J = '../assets/web/js/', SC = require(J + 'score.js'), BW = require(J + 'longlabs.js'), WA = require(J + 'watch.js'), MN = require(J + 'menopause.js'), WH = require(J + 'whole.js');
const T = '2026-12-20', at = n => SC.addDays(T, -n), m = (name, value, n, o) => Object.assign({ type: 'metric', name, value, unit: 'mmHg', day: at(n), at: at(n) + 'T08:00' }, o);
const bp = (s, d, n) => [m('Systolic BP', s, n), m('Diastolic BP', d, n)], rows = L => BW.read(BW.fromLog(L, T), 0, 'm', 0).rows, sys = L => rows(L).find(r => r.name === 'Systolic BP');
{ // three days before a reading is judged, one 30-day window everywhere, and two averages that never share a day
  const two = [...bp(150, 92, 0), ...bp(146, 90, 1)], r = sys(two); assert.strictEqual(r.value, 148); assert.strictEqual(r.state, 'repeat'); assert.strictEqual(r.few, 2); assert.strictEqual(r.moved, null);
  assert.strictEqual(sys(two.concat(bp(148, 91, 2))).state, 'doctor'); assert.strictEqual(sys(bp(118, 76, 0)).state, 'fine');
  const L = []; for (let i = 0; i < 7; i++) L.push(...bp(120, 75, i)); for (let i = 8; i < 15; i++) L.push(...bp(140, 88, i)); const q = sys(L); assert.strictEqual(q.value, 120); assert.strictEqual(q.was, 140); assert.strictEqual(q.moved, 'better');
  assert.strictEqual(sys(L.slice(0, 14)).was, null, 'yesterday’s average shares six days with today’s');
  const old = [...bp(118, 76, 1), ...bp(118, 76, 2), ...bp(118, 76, 3), ...bp(170, 99, 40), ...bp(170, 99, 41)];
  assert.strictEqual(sys(old).value, 118); assert.ok(!WA.look({ log: old, today: T, days: {}, rows: [] }).length, 'readings from six weeks ago no longer count as now');
}
{ // ranges as labs print them
  const B = BW.bounds; assert.deepStrictEqual(B('<5.7 normal; 5.7-6.4 prediabetes; >6.4 diabetes'), { hi: 5.7 }); assert.deepStrictEqual(B('Prediabetes: 5.7-6.4, Normal: <5.7'), { hi: 5.7 });
  assert.deepStrictEqual(B('Optimal <100, near optimal 100-129, high >160'), { hi: 100 }); assert.deepStrictEqual(B('1,000-4,800'), { lo: 1000, hi: 4800 }); assert.deepStrictEqual(B('High: >200'), { hi: 200 }); assert.deepStrictEqual(B('Deficient <20'), { lo: 20 });
  assert.deepStrictEqual([B('0-130'), B('4.0 – 5.6'), B('>= 40'), B('13.0 to 17.0'), B('')], [{ lo: 0, hi: 130 }, { lo: 4, hi: 5.6 }, { lo: 40 }, { lo: 13, hi: 17 }, {}]);
}
{ // a result is listed once, whatever it was called
  const e = [Object.assign(m('LDL Cholesterol', 210, 3), { unit: 'mg/dL', reference: '<100' })], p = WA.look({ log: e, today: T, days: {}, rows: rows(e) }).find(x => x.id === 'labs');
  assert.ok(p && p.title === 'A result to show your doctor' && p.key === 'LDL-C', JSON.stringify(p));
  assert.strictEqual(rows(e)[0].day, at(3), 'dated by its own day, not by whole weeks');
}
{ // night sweats: written down in the morning is the night just over, in the evening the one ahead
  const D = {}, L = []; for (let i = 0; i < 40; i++) D[at(i)] = { src: 'ring', total: (i % 4 === 1 ? 6 : 7.5) * 3600, hrv: 40 };
  for (let i = 1; i < 40; i += 4) L.push({ type: 'cycle', day: at(i), at: at(i) + 'T07:30', symptoms: ['Night sweats'] });
  let n = MN.nights(L, D, T); assert.strictEqual(n.n, 10); assert.strictEqual(n.sleep.with, 360); assert.strictEqual(n.sleep.without, 450);
  L.forEach(e => { e.day = SC.addDays(e.day, -1); e.at = e.day + 'T22:00'; }); n = MN.nights(L, D, T); assert.strictEqual(n.sleep.with, 360);
  const P = ['2026-08-01', '2026-08-29', '2026-09-26', '2026-10-24'].map(s => ({ start: s, end: s })); assert.ok(/Your last 3 cycles ran 28 days/.test(MN.signs(P, '2026-11-01').text[0]), 'four starts are three cycles');
}
{ // two weeks of records are averaged over two weeks
  const days = {}; for (let i = 1; i <= 15; i++) days[at(i)] = { steps: 8000 };
  const no = () => null, x = { today: T, days, age: 40, log: [], train: d => d >= at(15) ? { mod: 20, vig: 0, str: 0 } : null, pulse: no, fit: no, labs: () => [], food: no, plan: () => ({}), checkin: no, no: () => [], due: () => [], len: String, nice: String, bed: no, pct: no };
  assert.ok(/14\d a week/.test(JSON.stringify(WH.rate(x, T).move.rows)), JSON.stringify(WH.rate(x, T).move.rows));
}
{ // midnight the day before, away from home, on the mornings the clocks change
  const PL = require(J + 'place.js'), u = s => Date.parse(s) / 1000, iso = s => new Date(PL.dayBefore(u(s)) * 1000).toISOString().slice(0, 16);
  PL.use([{ at: 0, tz: 'America/Denver' }, { at: 1000, tz: 'America/New_York' }]);
  assert.strictEqual(iso('2026-11-02T20:00:00Z'), '2026-11-01T04:00'); assert.strictEqual(iso('2026-11-03T20:00:00Z'), '2026-11-02T05:00'); assert.strictEqual(iso('2026-03-09T20:00:00Z'), '2026-03-08T05:00'); PL.use([]);
}
console.log('math-health: ok');

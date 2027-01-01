// Lumen monthly look-back tests (Node). Run: node test/lookback.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const LB = require('../assets/web/js/lookback.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

function addDays(day, k) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); }
// November: 7 h a night, HRV 40, 6000 steps, bed 11:30 PM, one run a week.
// December 1 to 15: 7.5 h, HRV 46, 6100 steps, bed 10:45 PM, three runs a week.
function data() {
  const S = LS.migrate({ days: {}, log: [] });
  for (let d = '2026-11-01'; d <= '2026-11-30'; d = addDays(d, 1)) S.days[d] = { total: 7 * 3600, hrv: 40, hrLow: 55, steps: 6000, bedStart: addDays(d, -1) + 'T23:30:00-07:00' };
  for (let d = '2026-12-01'; d <= '2026-12-15'; d = addDays(d, 1)) S.days[d] = { total: 7.5 * 3600, hrv: 46, hrLow: 55, steps: 6100, bedStart: addDays(d, -1) + 'T22:45:00-07:00' };
  ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'].forEach(d => LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: d + 'T07:00' }));
  for (let d = '2026-12-01'; d <= '2026-12-15'; d = addDays(d, 1)) if ([1, 3, 5].indexOf(new Date(d + 'T12:00:00Z').getUTCDay()) >= 0) LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: d + 'T07:00' });
  return S;
}
const read = { sleep: d => d.endsWith('-10') ? 92 : 80, readiness: () => 75 };

t('compares the month so far with the month before', () => {
  const R = LB.month(data(), '2026-12', '2026-12-15', read);
  assert.strictEqual(R.name, 'December'); assert.strictEqual(R.prevName, 'November'); assert.strictEqual(R.soFar, true);
  assert.strictEqual(R.days, 15); assert.strictEqual(R.ringDays, 15);
  const row = k => R.rows.filter(r => r.k === k)[0];
  assert.strictEqual(row('total').now, '7h 30m'); assert.strictEqual(row('total').before, '7h 00m');
  assert.strictEqual(row('total').change, 'up 30 min'); assert.strictEqual(row('total').tone, 'neutral');
  assert.strictEqual(row('hrv').change, 'up 15%'); assert.strictEqual(row('hrv').tone, 'neutral');
  assert.strictEqual(row('bed').now, '10:45 PM'); assert.strictEqual(row('bed').change, '45 min earlier'); assert.strictEqual(row('bed').tone, 'neutral');
  assert.strictEqual(row('steps').change, 'about the same');
  assert.strictEqual(row('hrLow').change, 'about the same');
  assert.ok(row('active').tone === 'neutral' && /^up /.test(row('active').change));
  assert.ok(!row('drinks'), 'no drinks logged: no drinks row');
  assert.ok(!row('mood'), 'no mood logged: no mood row');
  assert.ok(R.lines.length >= 2 && R.lines.length <= 3);
  assert.deepStrictEqual(R.best, { d: '2026-12-10', v: 92 });
});

t('the change that stands out most is named before a small one', () => {
  const S = data(), D = Object.keys(S.days).sort(); D.forEach(d => { S.days[d].steps = d < '2026-12-07' ? 9000 : 5000; S.days[d].hrvAvg = S.days[d].hrv = 50; S.days[d].total = d < '2026-12-07' ? 27000 : 28500; });
  const W = LB.week(S, '2026-12-13', { sleep: () => 80, readiness: () => 75 });
  assert.ok(W.lines.length && /^Steps a day down 4\d%$/.test(W.lines[0]), JSON.stringify(W.lines));
});

t('a month with no data before shows a dash, and the first week opens last month', () => {
  const R = LB.month(data(), '2026-11', '2026-12-15', read);
  assert.ok(R.rows.length && R.rows.every(r => r.before === null && r.change === null));
  assert.strictEqual(R.soFar, false); assert.strictEqual(R.days, 30);
  assert.strictEqual(LB.defaultMonth('2026-12-03'), '2026-11');
  assert.strictEqual(LB.defaultMonth('2026-12-15'), '2026-12');
  assert.strictEqual(LB.shift('2026-01', -1), '2025-12'); assert.strictEqual(LB.shift('2026-12', 1), '2027-01');
});

t('too few days: per-week counts wait a week, other numbers need three days', () => {
  const R = LB.month(data(), '2026-12', '2026-12-02', read);
  const ks = R.rows.map(r => r.k);
  assert.ok(ks.indexOf('active') < 0 && ks.indexOf('exMin') < 0, 'two days is too short for a weekly rate');
  assert.ok(ks.indexOf('hrv') < 0, 'two days of HRV is not enough');
  assert.strictEqual(LB.month(data(), '2027-01', '2027-01-05', read).rows.length, 0);
});

t('a measured zero baseline is not reported as unchanged when steps rise', () => {
  const S = data();
  for (let d = '2026-11-01'; d <= '2026-11-30'; d = addDays(d, 1)) S.days[d].steps = 0;
  const R = LB.month(S, '2026-12', '2026-12-15', read);
  const row = R.rows.find(r => r.k === 'steps');
  assert.strictEqual(row.before, '0');
  assert.strictEqual(row.change, 'up 6,100');
  assert.strictEqual(row.tone, 'neutral');
});

console.log('\n' + n + ' look-back tests passed');

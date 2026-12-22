// Lumen logic tests (Node). Run: node test/logic.test.js
'use strict';
const assert = require('assert');
const P = require('../assets/web/js/parse.js');
const S = require('../assets/web/js/score.js');
const Sample = require('../assets/web/js/sample.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

t('CSV with quotes, semicolons and BOM', () => {
  const rows = P.parseCSV('﻿day;steps;note\n2026-12-01;8000;"a; b"\n2026-12-02;9000;"say ""hi"""\n');
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].note, 'a; b');
  assert.strictEqual(rows[1].note, 'say "hi"');
});

t('old trends CSV (human column names, seconds)', () => {
  const csv = 'date,Sleep Score,Total Sleep Time,Total Bedtime,Deep Sleep Time,REM Sleep Time,Light Sleep Time,Awake Time,Sleep Efficiency,Sleep Latency,Bedtime Start,Bedtime End,Lowest Resting Heart Rate,Average HRV,Temperature Deviation (°C),Steps,Active Calories,Readiness Score\n' +
    '2026-11-30,81,27000,30000,4200,6000,16800,3000,90,600,2026-11-29T22:00:00-07:00,2026-11-30T06:20:00-07:00,52,55,-0.2,9100,420,84\n';
  const days = {};
  const r = P.ingestFile(days, 'trends.csv', csv);
  assert.strictEqual(r.days, 1);
  const d = days['2026-11-30'];
  assert.strictEqual(d.total, 27000);
  assert.strictEqual(d.hrLow, 52);
  assert.strictEqual(d.tempDev, -0.2);
  assert.strictEqual(d.makerSleep, 81);
  assert.strictEqual(d.makerReadiness, 84);
  assert.strictEqual(d.steps, 9100);
});

t('API v2 JSON: keeps long_sleep over a nap, reads nested readiness', () => {
  const days = {};
  P.ingestFile(days, 'sleep.json', JSON.stringify({ data: [
    { day: '2026-12-01', type: 'late_nap', total_sleep_duration: 1800, average_hrv: 30 },
    { day: '2026-12-01', type: 'long_sleep', total_sleep_duration: 26000, average_hrv: 50, lowest_heart_rate: 53 }] }));
  P.ingestFile(days, 'daily_readiness.json', JSON.stringify({ data: [{ day: '2026-12-01', score: 77, temperature_deviation: 0.1 }] }));
  const d = days['2026-12-01'];
  assert.strictEqual(d.total, 26000);
  assert.strictEqual(d.hrv, 50);
  assert.strictEqual(d.makerReadiness, 77);
  assert.strictEqual(d.tempDev, 0.1);
});

t('0.84: API v2 JSON: the readiness score inside a sleep period is not the sleep score', () => {
  const period = { day: '2026-12-01', type: 'long_sleep', total_sleep_duration: 27000, time_in_bed: 30000, average_hrv: 45,
    readiness: { contributors: { activity_balance: 80 }, score: 71, temperature_deviation: -0.12, temperature_trend_deviation: 0.05 } };
  const daily = { data: [{ day: '2026-12-01', score: 88, contributors: { deep_sleep: 90 } }] };
  // In either order: the daily sleep file gives the sleep score, the period gives the readiness score and the temperature.
  [['daily_sleep.json', 'sleep.json'], ['sleep.json', 'daily_sleep.json']].forEach(order => {
    const days = {};
    order.forEach(name => P.ingestFile(days, name, JSON.stringify(name === 'sleep.json' ? { data: [period] } : daily)));
    const d = days['2026-12-01'];
    assert.strictEqual(d.makerSleep, 88, order.join(' then '));
    assert.strictEqual(d.makerReadiness, 71);
    assert.strictEqual(d.tempDev, -0.12);
    assert.strictEqual(d.total, 27000);
  });
  // The period file on its own leaves the sleep score empty instead of borrowing the readiness score.
  const alone = {};
  P.ingestFile(alone, 'sleep.json', JSON.stringify({ data: [period] }));
  assert.strictEqual(alone['2026-12-01'].makerSleep, undefined);
  assert.strictEqual(alone['2026-12-01'].makerReadiness, 71);
});

t('daily_sleep contributors are sub-scores, not durations', () => {
  const days = {};
  P.ingestFile(days, 'sleep.json', JSON.stringify({ data: [{ day: '2026-12-01', type: 'long_sleep', total_sleep_duration: 27000, deep_sleep_duration: 5400 }] }));
  P.ingestFile(days, 'daily_sleep.json', JSON.stringify({ data: [{ day: '2026-12-01', score: 81, contributors: { deep_sleep: 70, total_sleep: 90 } }] }));
  const d = days['2026-12-01'];
  assert.strictEqual(d.deep, 5400);
  assert.strictEqual(d.total, 27000);
  assert.strictEqual(d.makerSleep, 81);
});

t('durations in hours or minutes are converted to seconds', () => {
  const days = {};
  P.ingestFile(days, 'x.csv', 'day,total_sleep_duration,deep_sleep_duration\n2026-12-01,7.5,1.25\n2026-12-02,6.5,1\n');
  assert.strictEqual(days['2026-12-01'].total, 27000);
  assert.strictEqual(days['2026-12-01'].deep, 4500);
  const d2 = {};
  P.ingestFile(d2, 'x.csv', 'day,total_sleep_duration\n2026-12-01,450\n');
  assert.strictEqual(d2['2026-12-01'].total, 27000);
});

t('heart rate time series gives the lowest resting value per day', () => {
  const days = {};
  P.ingestFile(days, 'heartrate.csv', 'timestamp,bpm,source\n2026-12-01T02:00:00-07:00,51,sleep\n2026-12-01T03:00:00-07:00,49,sleep\n2026-12-01T15:00:00-07:00,40,workout\n');
  assert.strictEqual(days['2026-12-01'].hrLowSeries, 49);
});

t('re-importing a night replaces it instead of mixing', () => {
  const days = {};
  P.ingestFile(days, 'a.csv', 'day,total_sleep_duration,deep_sleep_duration\n2026-12-01,20000,3000\n');
  P.ingestFile(days, 'b.csv', 'day,total_sleep_duration\n2026-12-01,25000\n');
  assert.strictEqual(days['2026-12-01'].total, 25000);
  assert.strictEqual(days['2026-12-01'].deep, undefined);
});

t('sleep score: 8h efficient night near 100, 5h night low', () => {
  const good = { '2026-12-01': { total: 8 * 3600, efficiency: 93, latency: 600, bedStart: '2026-11-30T22:20', bedEnd: '2026-12-01T07:00', deep: 1.3 * 3600, rem: 1.8 * 3600 } };
  const bad = { '2026-12-01': { total: 5 * 3600, efficiency: 72, latency: 2700, deep: 0.3 * 3600, rem: 0.6 * 3600 } };
  const g = S.sleepScore(good, '2026-12-01').score, b = S.sleepScore(bad, '2026-12-01').score;
  assert.ok(g >= 90, 'good ' + g);
  assert.ok(b < 50, 'bad ' + b);
});

t('readiness drops with low HRV, high resting HR and fever', () => {
  const days = {};
  for (let i = 1; i <= 30; i++) days[S.addDays('2026-12-01', -i)] = { hrv: 50 + (i % 3), hrLow: 54 + (i % 2), tempDev: 0, total: 8 * 3600 };
  days['2026-12-01'] = { hrv: 50, hrLow: 54, tempDev: 0.0, total: 8 * 3600 };
  const normal = S.readiness(days, '2026-12-01').score;
  days['2026-12-01'] = { hrv: 32, hrLow: 61, tempDev: 0.9, total: 8 * 3600 };
  const r = S.readiness(days, '2026-12-01');
  assert.ok(normal >= 78 && normal <= 88, 'a normal night is good, not top: ' + normal);
  assert.ok(r.score < 55, 'strained ' + r.score);
  assert.ok(r.notes.some(x => /HRV/.test(x)) && r.notes.some(x => /temperature/.test(x)));
});

t('a small dip in HRV is a number, a large one is strain', () => {
  const days = {}, at = v => { days['2026-12-01'] = { hrv: v, hrLow: 54, tempDev: 0, total: 8 * 3600 }; return S.readiness(days, '2026-12-01').notes.filter(x => /HRV/.test(x)).join(' '); };
  for (let i = 1; i <= 30; i++) days[S.addDays('2026-12-01', -i)] = { hrv: 40 + (i % 5) * 5, hrLow: 54 + (i % 2), tempDev: 0, total: 8 * 3600 };
  const small = at(44), large = at(28);
  assert.ok(!/strain/.test(small), small);
  assert.ok(/below your normal, a sign your body is under strain/.test(large), large);
});

t('readiness waits for a baseline', () => {
  const r = S.readiness({ '2026-12-01': { total: 28000 } }, '2026-12-01');
  assert.strictEqual(r.score, null);
});

t('one day scored against the goals only under the old rules', () => {
  const at = (steps, activeCal, rules) => S.activity({ '2026-12-01': { steps, activeCal } }, '2026-12-01', { rules }).score;
  assert.deepStrictEqual([at(8000, 400, 'before'), at(4000, 200, 'before')], [100, 50]);
  assert.strictEqual(at(8000, 400), null, 'one day is not a week');
});

t('midpoint handles nights crossing midnight', () => {
  const m = S.midpoint({ bedStart: '2026-11-30T22:00:00-07:00', bedEnd: '2026-12-01T06:00:00-07:00' });
  assert.strictEqual(m, 8 * 60); // 02:00 is 8h after 18:00
});

t('sample data runs end to end and the sick days score lower', () => {
  const days = {};
  const data = Sample.make('2026-12-11', 90);
  Object.keys(data).forEach(k => P.ingestFile(days, k + '.json', JSON.stringify(data[k])));
  assert.strictEqual(Object.keys(days).length, 90);
  const sick = S.readiness(days, S.addDays('2026-12-11', -10)).score;
  const fine = [20, 25, 30, 35].map(i => S.readiness(days, S.addDays('2026-12-11', -i)).score);
  assert.ok(fine.every(f => f > sick), 'sick ' + sick + ' fine ' + fine);
  const sl = S.sleepScore(days, '2026-12-11');
  assert.ok(sl.score > 40 && sl.score <= 100);
});

console.log('\n' + n + ' tests passed');

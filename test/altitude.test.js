/* Altitude-aware blood oxygen and the cardio fitness estimate (altitude.js). */
'use strict';
const assert = require('assert');
const AL = require('../assets/web/js/altitude.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

t('at sea level, overnight 95-99% is usual and under 93 is flagged', () => {
  const r = AL.spo2Range(0);
  assert.deepStrictEqual([r.lo, r.hi, r.flag, r.altitude], [95, 99, 93, false]);
  assert.strictEqual(AL.spo2Read(97, 0), 'ok'); assert.strictEqual(AL.spo2Read(90, 0), 'low');
});

t('at about 7,200 ft, a normal night reads lower and is not flagged', () => {
  const r = AL.spo2Range(7200);
  assert.ok(r.altitude); assert.ok(r.mid > 91 && r.mid < 94, String(r.mid));
  assert.strictEqual(AL.spo2Read(92, 7200), 'ok');
  assert.strictEqual(AL.spo2Read(92, 0), 'low');
  assert.strictEqual(AL.spo2Read(87, 7200), 'low');
});

t('cardio fitness needs a max heart rate and five resting nights, and uses the median', () => {
  assert.strictEqual(AL.vo2Estimate(190, [50, 52, 51]), null);
  assert.strictEqual(AL.vo2Estimate(null, [50, 52, 51, 49, 50]), null);
  assert.strictEqual(AL.vo2Estimate(190, [50, 52, 51, 49, 50, 200]), Math.round(15.3 * 190 / (50 * 1.2) * 10) / 10);
});

t('a test at altitude reads lower than at sea level, by about 6% per 1,000 m', () => {
  assert.strictEqual(AL.vo2Drop(500), 0);
  const d = AL.vo2Drop(7200); assert.ok(d > 0.1 && d < 0.13, String(d));
});

console.log(n + ' altitude tests passed');

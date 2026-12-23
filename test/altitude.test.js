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

const man = x => Object.assign({ age: 40, sex: 'm', kg: 81, cm: 180, rest: [48, 50, 50, 51, 52], min: 40 }, x);
t('cardio fitness without a test is the 2005 NASA equation, from the median resting heart rate', () => {
  // 18.07 + 2.77 - 4 - 0.17 x 25 - 0.03 x 60 + 1.06 = 11.85 METs, times 3.5.
  assert.strictEqual(AL.vo2Estimate(man()), 41.5);
  assert.strictEqual(AL.vo2Estimate(man({ rest: [48, 50, 50, 51, 52, 200] })), 41.5, 'an impossible reading is left out');
});
t('with anything it needs missing there is no estimate, never a guess', () => {
  [{ rest: [50, 50, 50, 50] }, { age: null }, { age: 12 }, { sex: null }, { sex: '' }, { kg: null }, { cm: null }, { cm: 1.8 }, { min: NaN }, { min: undefined }].forEach(x => {
    assert.strictEqual(AL.vo2Estimate(man(x)), null, JSON.stringify(x));
  });
});
t('ten beats of resting heart rate move it by about one, and more training never lowers it', () => {
  const at = b => AL.vo2Estimate(man({ rest: [b, b, b, b, b] })), d = at(50) - at(60); assert.ok(d > 0.8 && d < 1.6, String(d));
  let last = 0; for (let m = 0; m <= 900; m += 5) { const v = AL.vo2Estimate(man({ min: m })); assert.ok(v >= last && v - last < 1 || !last, m + ' min'); last = v; }
});
t('it stays inside what real people reach', () => {
  for (const sex of ['m', 'f']) for (let age = 18; age <= 90; age += 6) for (let kg = 45; kg <= 160; kg += 23) for (const b of [35, 55, 80]) for (const min of [0, 100, 600]) {
    const v = AL.vo2Estimate({ age, sex, kg, cm: 172, rest: [b, b, b, b, b], min }); assert.ok(v === null || v > 10 && v < 66, [sex, age, kg, b, min, v].join(' '));
  }
});

t('a test at altitude reads lower than at sea level, by about 6% per 1,000 m', () => {
  assert.strictEqual(AL.vo2Drop(500), 0);
  const d = AL.vo2Drop(7200); assert.ok(d > 0.1 && d < 0.13, String(d));
});

console.log(n + ' altitude tests passed');

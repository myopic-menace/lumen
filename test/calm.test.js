/* Stress and time outside: what counts as a stressful day, what counts as outside, and when either one may ask. */
'use strict';
const assert = require('assert'), CA = require('../assets/web/js/calm.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('✓ ' + name); };
const base = { min: 720, rating: null, tag: false, ring: null, breathed: false, today: false, yesterday: false, noLight: false, small: false };
const step = o => CA.step(Object.assign({}, base, o));
const ringDay = { stressDay: 'stressful', stressSource: 'ring', stressMin: 95 };

t('a stressful day comes from what was said, a tag, or the ring\'s own readings', () => {
  assert.equal(CA.high(base), null);
  for (const v of [1, 2, 3]) assert.equal(CA.high({ ...base, rating: { v, min: 700 } }), null);
  assert.equal(CA.high({ ...base, rating: { v: 4, min: 420 } }).from, 'said');
  assert.match(CA.high({ ...base, rating: { v: 5, min: 420 } }).why, /overwhelmed/);
  assert.equal(CA.high({ ...base, tag: true }).from, 'tag');
  assert.match(CA.high({ ...base, ring: ringDay }).why, /About 95 minutes .* looked like stress to the ring/);
  assert.equal(CA.high({ ...base, ring: { ...ringDay, stressSource: 'export' } }), null, 'an imported word is not a reading');
  assert.equal(CA.high({ ...base, ring: { ...ringDay, stressDay: 'normal' } }), null);
});
t('the person\'s word comes before the ring, for four hours', () => {
  assert.equal(CA.high({ ...base, ring: ringDay, rating: { v: 2, min: 600 } }), null);
  assert.equal(CA.high({ ...base, ring: ringDay, rating: { v: 2, min: 400 } }).from, 'ring');
});
t('breathing first, then outside, then nothing', () => {
  const r = { rating: { v: 4, min: 600 } };
  assert.equal(step(r).k, 'breathe');
  assert.equal(step({ ...r, breathed: true }).k, 'outside');
  assert.equal(step({ ...r, breathed: true, small: true }).min, 10);
  assert.equal(step({ ...r, breathed: true, today: true }), null);
  assert.equal(step({ ...r, breathed: true, yesterday: true, noLight: true }).k, 'outside', 'a stressful day asks anyway');
});
t('an ordinary day only asks last, in daylight, after two days with nothing logged outside', () => {
  assert.equal(step({}), null);
  assert.match(step({ last: true }).sub, /Nothing outside is logged/);
  assert.equal(step({ last: true, yesterday: true }), null);
  assert.equal(step({ last: true, noLight: true }), null);
  for (const [min, on] of [[539, false], [540, true], [959, true], [960, false], [1500, false]]) assert.equal(!!step({ last: true, min }), on, String(min));
});
t('morning light is offered soon after waking, in daylight, and never past noon', () => {
  const light = o => CA.light(Object.assign({ min: 480, wake: 400, winter: false, today: false, small: false }, o));
  assert.match(light({}).title, /10 minutes of morning light/); assert.equal(light({ small: true }).min, 5);
  assert.equal(light({ today: true }), null, 'already outside today');
  for (const [min, on] of [[419, false], [420, true], [599, true], [600, false]]) assert.equal(!!light({ min }), on, 'woke 6:40, ' + min);
  for (const [min, on] of [[479, false], [480, true]]) assert.equal(!!light({ min, winter: true }), on, 'winter, ' + min);
  for (const [min, on] of [[479, false], [480, true], [599, true], [600, false]]) assert.equal(!!light({ min, wake: 290, winter: true }), on, 'up at 4:50 in winter, ' + min);
  for (const [min, on] of [[599, false], [600, true], [719, true], [720, false]]) assert.equal(!!light({ min, wake: 600 }), on, 'woke 10:00, ' + min);
  for (const [min, on] of [[430, true], [659, true], [660, false]]) assert.equal(!!light({ min, wake: null }), on, 'no wake time, ' + min);
});
t('time outside is only what the log shows', () => {
  const tag = (name, status = 'yes') => CA.isOutside({ type: 'dailyTag', name, status });
  assert.ok(tag('Morning sunlight') && tag('time outside') && tag('Hike') && tag('Time in nature'));
  assert.ok(!tag('Time outside', 'no') && !tag('Walk') && !tag('Rainy day'));
  assert.ok(CA.isOutside({ type: 'cardio', activity: 'Run', out: true }) && CA.isOutside({ type: 'cardio', activity: 'Trail run' }));
  assert.ok(!CA.isOutside({ type: 'cardio', activity: 'Walk' }) && !CA.isOutside({ type: 'cardio', activity: 'Hiking', del: true }));
});
console.log('\n' + n + ' calm tests passed');

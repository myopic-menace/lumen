/* Balance and mobility: the moves, their swaps, the hold timer and the monthly one-leg stand. */
'use strict';
const assert = require('assert'), BL = require('../assets/web/js/balance.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('✓ ' + name); };
const names = s => BL.moves(s).map(m => m.name), m = (day, side, value, more) => Object.assign({ type: 'metric', name: BL.NAMES[side], unit: 'sec', value, day }, more);

t('five moves, and a sore spot swaps only the ones it gets in the way of', () => {
  assert.deepEqual(names(), ['One-leg stand', 'Heel-to-toe walk', 'Ankle rocks', 'Hip stretch', 'Upper back turn']); assert.deepEqual(names(['none']), names());
  assert.deepEqual(names(['legs']), ['One-leg stand', 'Heel-to-toe walk', 'Calf raise', 'Standing hip stretch', 'Upper back turn']);
  assert.equal(names(['back'])[4], 'Pelvic tilt'); assert.equal(names(['arms'])[4], 'Knee drops'); assert.equal(names(['arms', 'back'])[4], 'Pelvic tilt');
  for (const s of [['legs'], ['back'], ['arms'], ['legs', 'back', 'arms']]) for (const x of BL.moves(s)) { assert.ok(x.how && (x.secs || x.n && x.unit)); assert.equal(!!x.for, !!x.was); }
});
t('a hold runs left, then right, then ends', () => {
  const r = BL.start(BL.MOVES[0]); for (let i = 0; i < 30; i++) BL.tick(r, 1000); assert.equal(r.side, 'right'); assert.equal(r.left, 30000);
  for (let i = 0; i < 5; i++) BL.tick(r, 1000); assert.equal(r.left, 30000, 'five seconds to switch'); assert.equal(r.wait, 0);
  for (let i = 0; i < 30; i++) BL.tick(r, 1000); assert.ok(r.done);
});
t('time away from the screen is not counted as holding', () => { const r = BL.start(BL.MOVES[0]); BL.tick(r, 600000); assert.ok(r.left > 28000); assert.equal(r.side, 'left'); });
t('a test is both legs on one day, at the best of its tries', () => {
  const T = BL.tests([m('2026-10-01', 'left', 26), m('2026-10-01', 'right', 30), m('2026-11-02', 'left', 34), m('2026-11-02', 'left', 31), m('2026-11-02', 'right', 60), m('2026-12-01', 'left', 40), m('2026-12-02', 'right', 40, { del: true })]);
  assert.deepEqual(T, [{ day: '2026-10-01', left: 26, right: 30 }, { day: '2026-11-02', left: 34, right: 45 }]); assert.deepEqual(BL.trend(T).map(x => x.v), [26, 34]);
});
t('due once a month', () => { const T = [{ day: '2026-11-23', left: 30, right: 30 }]; assert.ok(BL.due([], '2026-12-23')); assert.ok(BL.due(T, '2026-12-23')); assert.ok(!BL.due(T, '2026-12-22')); });
t('averages are the published ones, and only with an age', () => {
  assert.equal(BL.average(null), null); assert.equal(BL.averageSay(0), ''); assert.equal(BL.average(36), 44.7); assert.ok(/40s is about 42/.test(BL.averageSay(44))); assert.ok(/from 80 is about 9/.test(BL.averageSay(83)));
  assert.ok(BL.low({ left: 9, right: 30 }, 61)); assert.ok(!BL.low({ left: 9, right: 30 }, 36)); assert.ok(!BL.low(null, 61));
});
console.log('\n' + n + ' balance tests passed');

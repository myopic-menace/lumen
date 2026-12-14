// Self-checking habits (Node). Run: TZ=America/Denver node test/autohabit.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const HB = require('../assets/web/js/habits.js');
global.LumenHabits = HB;
const AH = require('../assets/web/js/autohabit.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh(days) { return LS.migrate({ days: days || {} }); }
const TODAY = '2026-12-14';
const ctx = { today: TODAY };

t('rules are checked and described', () => {
  assert.strictEqual(AH.valid({ k: 'steps', n: 50 }), null);
  assert.deepStrictEqual(AH.valid({ k: 'steps', n: '8000' }), { k: 'steps', n: 8000 });
  assert.deepStrictEqual(AH.valid({ k: 'bed', t: 1350 }), { k: 'bed', t: 1350 });
  assert.strictEqual(AH.valid({ k: 'nope' }), null);
  assert.strictEqual(AH.describe({ k: 'steps', n: 8000 }), '8,000 steps');
  assert.strictEqual(AH.describe({ k: 'bed', t: 1350 }), 'In bed by 10:30 PM');
});

t('steps: met, a past miss, today still open, and no data is unknown', () => {
  const S = fresh({ '2026-12-12': { steps: 9000 }, '2026-12-13': { steps: 4000 }, '2026-12-14': { steps: 3000 } });
  const r = { k: 'steps', n: 8000 };
  assert.strictEqual(AH.check(S, r, '2026-12-12', ctx), 'met');
  assert.strictEqual(AH.check(S, r, '2026-12-13', ctx), 'miss');
  assert.strictEqual(AH.check(S, r, TODAY, ctx), 'open');
  assert.strictEqual(AH.check(S, r, '2026-12-11', ctx), 'unknown');
});

t('bedtime and sleep read the right night', () => {
  // The night of Dec 12 is filed under Dec 13, the day you woke.
  const S = fresh({ '2026-12-13': { bedStart: '2026-12-12T22:10:00-07:00', total: 7.5 * 3600 }, '2026-12-14': { bedStart: '2026-12-14T00:20:00-07:00', total: 6 * 3600 } });
  assert.strictEqual(AH.check(S, { k: 'bed', t: 1350 }, '2026-12-12', ctx), 'met');
  assert.strictEqual(AH.check(S, { k: 'bed', t: 1350 }, '2026-12-13', ctx), 'miss'); // after midnight is late, not early
  assert.strictEqual(AH.check(S, { k: 'bed', t: 1350 }, TODAY, ctx), 'open');
  assert.strictEqual(AH.check(S, { k: 'sleep', n: 7 }, '2026-12-13', ctx), 'met');
  assert.strictEqual(AH.check(S, { k: 'sleep', n: 7 }, TODAY, ctx), 'miss');
  assert.strictEqual(AH.check(S, { k: 'sleep', n: 7 }, '2026-12-10', ctx), 'unknown');
});

t('last meal before bed needs both a meal and a bedtime', () => {
  const S = fresh({ '2026-12-13': { bedStart: '2026-12-12T22:00:00-07:00' } });
  assert.strictEqual(AH.check(S, { k: 'meal', n: 3 }, '2026-12-12', ctx), 'unknown');
  LS.add(S, 'food', { name: 'Dinner', kcal: 600 }, { at: '2026-12-12T18:30' });
  assert.strictEqual(AH.check(S, { k: 'meal', n: 3 }, '2026-12-12', ctx), 'met');
  LS.add(S, 'food', { name: 'Snack', kcal: 200 }, { at: '2026-12-12T20:00' });
  assert.strictEqual(AH.check(S, { k: 'meal', n: 3 }, '2026-12-12', ctx), 'miss');
});

t('workout: silence is a miss only on a day movement was recorded', () => {
  const S = fresh({ '2026-12-12': { steps: 7000 } });
  assert.strictEqual(AH.check(S, { k: 'workout', n: 20 }, '2026-12-12', ctx), 'miss');
  assert.strictEqual(AH.check(S, { k: 'workout', n: 20 }, '2026-12-11', ctx), 'unknown');
  LS.add(S, 'cardio', { activity: 'Walk', min: 25 }, { at: '2026-12-11T08:00' });
  assert.strictEqual(AH.check(S, { k: 'workout', n: 20 }, '2026-12-11', ctx), 'met');
});

t('supplements: all doses taken, a skipped one is a miss, nothing marked is unknown', () => {
  const S = fresh();
  const c = v => ({ today: TODAY, supps: () => v });
  assert.strictEqual(AH.check(S, { k: 'supps' }, '2026-12-12', c({ due: 3, taken: 3, skipped: 0 })), 'met');
  assert.strictEqual(AH.check(S, { k: 'supps' }, '2026-12-12', c({ due: 3, taken: 2, skipped: 1 })), 'miss');
  assert.strictEqual(AH.check(S, { k: 'supps' }, '2026-12-12', c({ due: 3, taken: 1, skipped: 0 })), 'unknown');
  assert.strictEqual(AH.check(S, { k: 'supps' }, '2026-12-12', c({ due: 0, taken: 0, skipped: 0 })), 'unknown');
});

t('sync ticks met days, keeps the streak through days with no data, and follows late data', () => {
  const S = fresh({ '2026-12-10': { steps: 9000 }, '2026-12-12': { steps: 8500 }, '2026-12-13': { steps: 12000 } });
  const h = LS.saveItem(S, 'habit', { name: '8k steps', created: '2026-12-10', auto: { k: 'steps', n: 8000 } });
  assert.strictEqual(AH.sync(S, ctx), true);
  const v = HB.values(S, h.id);
  assert.strictEqual(v['2026-12-10'], 1); assert.strictEqual(v['2026-12-12'], 1); assert.strictEqual(v['2026-12-13'], 1);
  assert.ok(!v[TODAY]);
  const H = HB.findItem(S, 'habit', h.id);
  assert.deepStrictEqual(H.nodata, ['2026-12-11']);
  assert.strictEqual(HB.streak(S, H, TODAY), 3); // Dec 11 had no data and doesn't break it
  assert.strictEqual(AH.sync(S, ctx), false); // nothing new: nothing written
  // Dec 11 syncs late, short of the goal: now it is a real miss.
  S.days['2026-12-11'] = { steps: 2000 };
  assert.strictEqual(AH.sync(S, ctx), true);
  assert.deepStrictEqual(HB.findItem(S, 'habit', h.id).nodata, []);
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', h.id), TODAY), 2);
  // Today crosses the goal: ticked now.
  S.days[TODAY] = { steps: 8100 };
  AH.sync(S, ctx);
  assert.strictEqual(HB.values(S, h.id)[TODAY], 1);
  // A tap never changes a self-checking habit.
  assert.strictEqual(HB.tap(S, h.id, TODAY), 1);
  assert.strictEqual(HB.values(S, h.id)[TODAY], 1);
});

t('an ordinary habit is left alone', () => {
  const S = fresh({ '2026-12-13': { steps: 12000 } });
  const h = LS.saveItem(S, 'habit', { name: 'Walk', created: '2026-12-10' });
  assert.strictEqual(AH.sync(S, ctx), false);
  assert.deepStrictEqual(HB.values(S, h.id), {});
});

console.log(n + ' self-checking habit checks passed');

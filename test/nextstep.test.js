/* One-next-step engine: focus habit, small version that counts in full, never miss twice, sizing from the day,
   the person's own switch, a rotating menu, and consistency instead of streaks (nextstep.js, habits.js). */
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const HB = require('../assets/web/js/habits.js');
global.LumenHabits = HB;
const NS = require('../assets/web/js/nextstep.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh() { return LS.migrate({ days: {} }); }
const today = '2026-12-14';

function setup(fields) {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', Object.assign({ name: 'Walk outside', tod: 'morning', created: '2026-12-01', cue: 'After coffee', small: 'Step outside for two minutes' }, fields || {}));
  NS.setFocus(S, h.id);
  return { S, h };
}

t('no focus habit, no step', () => {
  assert.strictEqual(NS.step(fresh(), today, {}), null);
});

t('a normal day offers the full version with its cue', () => {
  const { S, h } = setup();
  HB.setValue(S, h.id, '2026-12-13', 1);
  const st = NS.step(S, today, {});
  assert.strictEqual(st.size, 'full'); assert.strictEqual(st.text, 'Walk outside'); assert.strictEqual(st.cue, 'After coffee');
  assert.strictEqual(st.other, 'Step outside for two minutes'); assert.strictEqual(st.done, false);
});

t('never miss twice: after a missed day the step shrinks on its own', () => {
  const { S, h } = setup();
  HB.setValue(S, h.id, '2026-12-12', 1); // done Saturday, nothing logged Sunday
  assert.strictEqual(NS.step(S, today, {}).size, 'full'); // a blank day is unknown, not a miss
  HB.setNo(S, h.id, '2026-12-13', true);
  const st = NS.step(S, today, {});
  assert.strictEqual(st.size, 'small'); assert.strictEqual(st.key, 'miss'); assert.strictEqual(st.text, 'Step outside for two minutes');
  // An excused day (away) is not a miss.
  HB.skip(S, h.id, '2026-12-13', true);
  assert.strictEqual(NS.step(S, today, {}).size, 'full');
});

t('illness, a minimum viable day or low readiness make it small; the person can switch it either way', () => {
  const { S, h } = setup();
  HB.setValue(S, h.id, '2026-12-13', 1);
  assert.strictEqual(NS.step(S, today, { illness: true }).key, 'ill');
  assert.strictEqual(NS.step(S, today, { mode: 'mvd' }).key, 'mode');
  const low = NS.step(S, today, { low: 'Readiness is low today.' });
  assert.strictEqual(low.size, 'small'); assert.ok(/Readiness is low today\./.test(low.why));
  NS.choose(S, today, 'full');
  assert.strictEqual(NS.step(S, today, { illness: true }).size, 'full');
  NS.choose(S, today, null);
  assert.strictEqual(NS.step(S, today, { illness: true }).size, 'small');
});

t('the small version counts as a full day, for an amount habit too', () => {
  const { S, h } = setup({ name: 'Push-ups', kind: 'amount', goal: 30, unit: 'reps', step: 5, small: '' });
  assert.strictEqual(NS.smallText(HB.habit(h)), 'Push-ups: just 6 reps');
  NS.done(S, '2026-12-13', true);
  const H = NS.focus(S);
  assert.strictEqual(HB.values(S, h.id)['2026-12-13'], 6);
  assert.strictEqual(HB.complete(H, 6, '2026-12-13'), true);
  assert.strictEqual(HB.complete(H, 6, '2026-12-12'), false);
  assert.strictEqual(NS.step(S, today, {}).size, 'full'); // yesterday counted, so no shrink today
  NS.done(S, today, false);
  assert.strictEqual(HB.values(S, h.id)[today], 30); assert.deepStrictEqual(NS.focus(S).minis, ['2026-12-13']);
});

t('a menu of up to three ways rotates, one a day', () => {
  const { S } = setup({ menu: ['Walk to the mailbox', 'Coffee on the porch', 'Ten minutes round the block', 'ignored fourth'] });
  const seen = new Set(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].map(d => NS.fullText(NS.focus(S), d)));
  assert.strictEqual(seen.size, 3); assert.ok(!seen.has('ignored fourth'));
});

t('consistency, not streaks: small days count, today only once it is done', () => {
  const { S, h } = setup();
  ['2026-12-08', '2026-12-09', '2026-12-11', '2026-12-12'].forEach(d => HB.setValue(S, h.id, d, 1));
  NS.done(S, '2026-12-13', true);
  const c = NS.consistency(S, NS.focus(S), today);
  assert.strictEqual(c.n, 5); assert.strictEqual(c.pct, 100); // blank days are left out
  ['2026-12-05', '2026-12-06', '2026-12-07'].forEach(d => HB.setNo(S, h.id, d, true));
  const c2 = NS.consistency(S, NS.focus(S), today);
  assert.strictEqual(c2.n, 8); assert.strictEqual(c2.pct, 63);
  assert.strictEqual(c.week, 0); // Monday: this week starts today
  NS.done(S, today, false);
  assert.strictEqual(NS.consistency(S, NS.focus(S), today).week, 1);
});

console.log('nextstep.test.js: ' + n + ' passed');

/* Food by your own day (foodday.js, 0.89): routines at set times, which slot is due, skips, and the reminders the
   phone gets. Ev's real schedule (a shake at 7, 9, 11, 1 and 1:50); synthetic entries only. */
'use strict';
const assert = require('assert');
const FD = require('../assets/web/js/foodday.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const R = { id: 'r1', food: 'f1', name: 'Huel Shake', times: ['07:00', '09:00', '11:00', '13:00', '13:50'], remind: true };
const S0 = () => ({ foodDay: { mode: 'times', routines: [JSON.parse(JSON.stringify(R))] } });
const food = (day, hm, slot) => ({ id: 'e' + hm, type: 'food', name: 'Huel Shake', day, at: day + 'T' + hm, slot });
const D = '2026-12-20';

t('the plain list is the default since 0.92: meals and set times are opt-in (Ev, Dec 21)', () => {
  assert.deepStrictEqual(FD.settings({}), { mode: 'timeline', routines: [] });
  assert.strictEqual(FD.settings({ foodDay: { mode: 'nonsense' } }).mode, 'timeline');
  assert.strictEqual(FD.settings({ foodDay: { mode: 'meals' } }).mode, 'meals');
});
t('slots are named the way Ev says them', () => {
  assert.strictEqual(FD.slotName(R, '11:00'), '11:00 Shake');
  assert.strictEqual(FD.slotName(R, '13:50'), '1:50 Shake');
  assert.strictEqual(FD.clock('13:50'), '1:50 PM');
  assert.strictEqual(FD.labelOf({ name: 'Greek yogurt' }), 'Yogurt');
  assert.strictEqual(FD.labelOf({ name: 'Huel Shake', label: 'Huel' }), 'Huel');
});
t('at 11:24 with two shakes logged, 11:00 is due and the rest are later', () => {
  const l = FD.slots(S0(), D, [food(D, '07:04', 'r1@07:00'), food(D, '09:10', 'r1@09:00')], D + 'T11:24');
  assert.deepStrictEqual(l.map(x => x.state), ['done', 'done', 'due', 'later', 'later']);
  assert.deepStrictEqual(FD.count(l), { done: 2, all: 5 });
  assert.strictEqual(FD.next(l, D + 'T11:24').time, '11:00');
});
t('only the latest open one is due; an earlier one nobody ticked is just open', () => {
  const l = FD.slots(S0(), D, [], D + 'T11:24');
  assert.deepStrictEqual(l.map(x => x.state), ['open', 'open', 'due', 'later', 'later']);
});
t('a slot is due 15 minutes early', () => {
  assert.strictEqual(FD.slots(S0(), D, [], D + 'T12:46')[3].state, 'due');
  assert.strictEqual(FD.slots(S0(), D, [], D + 'T12:44')[3].state, 'later');
});
t('a skipped slot is skipped, never missed, and the next one takes over', () => {
  const S = S0(); FD.setSkip(S, D, 'r1@11:00', true);
  const l = FD.slots(S, D, [], D + 'T11:24');
  assert.strictEqual(l[2].state, 'skipped'); assert.strictEqual(l[1].state, 'open');
  FD.setSkip(S, D, 'r1@11:00', false); assert.strictEqual(S.foodSkip[D], undefined);
});
t('the Today card shows the next one within the hour, and nothing when all are done', () => {
  const l = FD.slots(S0(), D, ['07:00', '09:00', '11:00'].map(t => food(D, t, 'r1@' + t)), D + 'T12:05');
  assert.strictEqual(FD.next(l, D + 'T12:05').time, '13:00');
  assert.strictEqual(FD.next(FD.slots(S0(), D, ['07:00', '09:00', '11:00'].map(t => food(D, t, 'r1@' + t)), D + 'T11:30'), D + 'T11:30'), null);
  const all = R.times.map(t => food(D, t, 'r1@' + t));
  assert.strictEqual(FD.next(FD.slots(S0(), D, all, D + 'T14:00'), D + 'T14:00'), null);
});
t('0.98: nobody touched the 7:00, so after two hours, or once a later one is logged, it is not asked about again', () => {
  const others = ['09:00', '11:00', '13:00', '13:50'].map(x => food(D, x, 'r1@' + x));
  const l = FD.slots(S0(), D, others, D + 'T20:10');
  assert.strictEqual(l[0].state, 'open'); assert.strictEqual(FD.next(l, D + 'T20:10'), null);
  assert.strictEqual(FD.count(l).done, 4);
  const one = n => FD.slots(S0(), D, [], D + 'T' + n);
  assert.strictEqual(one('15:50')[4].state, 'due'); assert.strictEqual(one('15:51')[4].state, 'open');
  assert.strictEqual(FD.next(one('15:51'), D + 'T15:51'), null);
});
t('a past day has nothing due', () => {
  assert.ok(FD.slots(S0(), '2026-12-19', [], D + 'T11:24').every(x => x.state === 'open'));
});
t('a deleted entry does not count', () => {
  const e = food(D, '07:02', 'r1@07:00'); e.del = true;
  assert.strictEqual(FD.slots(S0(), D, [e], D + 'T08:00')[0].state, 'due');
});
t('reminders: one per time with a Had It, none for one done or skipped today, none when off or not in times', () => {
  const S = S0(); FD.setSkip(S, D, 'r1@13:00', true);
  const now = new Date(2026, 11, 20, 8, 0).getTime();
  const r = FD.reminders(S, now, 2, d => d === D ? [food(D, '09:00', 'r1@09:00')] : [], D);
  assert.deepStrictEqual(r.filter(x => x.key.indexOf(':' + D + ':') > 0).map(x => x.title), ['11:00 Shake', '1:50 Shake']);
  assert.strictEqual(r.length, 2 + 5);
  assert.strictEqual(r[0].key, 'f:r1:' + D + ':1100'); assert.strictEqual(r[0].taken, true);
  S.foodDay.routines[0].remind = false; assert.strictEqual(FD.reminders(S, now, 2, () => [], D).length, 0);
  S.foodDay.routines[0].remind = true; S.foodDay.mode = 'meals'; assert.strictEqual(FD.reminders(S, now, 2, () => [], D).length, 0);
});
t('times are cleaned: real times only, no repeats, in order', () => {
  assert.deepStrictEqual(FD.cleanTimes(['13:50', '07:00', '25:00', '07:00', 'x']), ['07:00', '13:50']);
});
t('skips keep two weeks at most', () => {
  const S = {}; for (let i = 1; i <= 20; i++) FD.setSkip(S, '2026-12-' + String(i).padStart(2, '0'), 'meal@lunch', true);
  assert.strictEqual(Object.keys(S.foodSkip).length, 14); assert.ok(!S.foodSkip['2026-12-01']);
});
console.log(n + ' food day checks passed');

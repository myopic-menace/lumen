// 0.42: meal quality, the weekly review, the appointment summary, caffeine and alcohol cards.
const assert = require('assert');
const MQ = require('../assets/web/js/meals.js');
const VS = require('../assets/web/js/visit.js');
const LB = require('../assets/web/js/lookback.js');
const LS = require('../assets/web/js/store.js');
let pass = 0; function t(name, fn) { fn(); pass++; }

t('meal quality reads only the numbers every food has, and flags low fiber plainly', () => {
  const foods = [
    { meal: 'breakfast', kcal: 400, protein: 30, fiber: 1, carbs: 40, fat: 12 },
    { meal: 'lunch', kcal: 600, protein: 35, fiber: 10, carbs: 60 },
    { meal: 'lunch', kcal: 150, protein: 2, fiber: 2, carbs: 30 }
  ];
  const D = MQ.day(foods, { fiber: 30 }, false, true);
  assert.strictEqual(D.total.kcal, 1150); assert.strictEqual(D.total.fiber, 13); assert.strictEqual(D.total.fat, null);
  assert.ok(D.fiber.low); assert.match(D.fiber.text, /Low fiber today: 13 of 30 g/);
  const b = D.meals.find(m => m.meal === 'breakfast');
  assert.deepStrictEqual(b.notes.map(n => n.k), ['lowFiber', 'protein']);
  assert.deepStrictEqual(D.meals.find(m => m.meal === 'lunch').notes.map(n => n.k), ['fiber', 'protein']);
  const early = MQ.day(foods, { fiber: 30 }, false, false);
  assert.ok(!early.fiber.low); assert.match(early.fiber.text, /so far/);
  assert.strictEqual(MQ.day([{ meal: 'snack', kcal: 100 }], {}, true, true).fiber.g, null);
});
t('caffeine left at bedtime halves every 5 hours', () => {
  const r = VS.caffeineLeft([{ at: '2026-12-14T07:00', mg: 200 }, { at: '2026-12-14T17:00', mg: 80 }], '2026-12-14T22:00');
  assert.strictEqual(r.of, 280); assert.strictEqual(r.mg, Math.round(200 * Math.pow(0.5, 3) + 40));
  assert.strictEqual(VS.caffeineLeft([{ at: '2026-12-14T23:00', mg: 100 }], '2026-12-14T22:00').mg, 0);
  assert.strictEqual(VS.caffeineLeft([{ at: '2026-12-14T21:00', mg: 100 }], '2026-12-15T02:00').mg, 50);
});
t('nights after compares only with enough nights on both sides', () => {
  const nights = [];
  for (let i = 0; i < 10; i++) nights.push({ yes: false, hrv: 60, rhr: 50, sleep: 85 });
  assert.strictEqual(VS.nightsAfter(nights.concat([{ yes: true, hrv: 50, rhr: 54, sleep: 80 }]), 2).rows.length, 0);
  const r = VS.nightsAfter(nights.concat([{ yes: true, hrv: 50, rhr: 54, sleep: 80 }, { yes: true, hrv: 52, rhr: 55, sleep: 78 }]), 2);
  assert.deepStrictEqual(r.rows.map(x => [x.k, x.diff, x.worse]), [['hrv', -9, true], ['rhr', 5, true], ['sleep', -6, true]]);
});
t('the appointment summary is plain text with only the sections that have something', () => {
  const V = VS.build({ date: 'Dec 14', items: [{ name: 'Airborne', dose: '3 gummies', times: 'morning', taken: 20, of: 30, ings: 'Vitamin C 250 mg', doc: 'Is this much vitamin C fine?' }], note: 'Knee pain when running\n', symptoms: [], numbers: [{ label: 'Resting heart rate', now: '52 bpm', before: '54 bpm' }], labs: [], care: [] });
  assert.deepStrictEqual(V.sections.map(s => s.t), ['Medications and supplements', 'Questions and notes', 'Numbers, last 30 days']);
  assert.match(V.text, /- Airborne, 3 gummies, morning\. Logged on 20 of the last 30 days\. Contains: Vitamin C 250 mg\. Ask: Is this much vitamin C fine\?/);
  assert.match(V.text, /Not a medical record/);
});
t('the weekly review: last Monday to Sunday, supplements started and stopped, new tags', () => {
  const S = { days: {}, log: LS.blankLog ? [] : [], items: {} };
  if (LS.migrate) LS.migrate(S);
  const end = LB.lastSunday('2026-12-16');
  assert.strictEqual(end, '2026-12-13');
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.UTC(2026, 11, 13 - i)).toISOString().slice(0, 10);
    S.days[d] = { total: (i < 7 ? 7.5 : 6.5) * 3600, steps: 8000 };
    if (i >= 7) LS.add(S, 'supplement', { name: 'Zinc' }, { at: d + 'T08:00' });
    if (i < 7) LS.add(S, 'supplement', { name: 'Magnesium' }, { at: d + 'T21:00' });
    if (i < 3) LS.add(S, 'dailyTag', { name: 'Joint pain', status: 'yes' }, { at: d + 'T12:00' });
  }
  const W = LB.week(S, end, { sleep: () => null, readiness: () => null });
  assert.deepStrictEqual(W.changes.started, ['Magnesium']);
  assert.deepStrictEqual(W.changes.stopped, ['Zinc']);
  // One name, one line: it says it is new where it says how often it came up.
  assert.ok(!W.changes.fresh.includes('Joint pain'));
  assert.ok(W.changes.top.some(x => /Joint pain on 3 days, new/.test(x)));
  const sl = W.rows.find(r => r.k === 'total');
  assert.strictEqual(sl.tone, 'neutral'); assert.match(sl.change, /up 60 min/);
});
console.log('review tests: ' + pass + ' passed');

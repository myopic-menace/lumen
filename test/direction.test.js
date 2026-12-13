// Acceptance checks from the product direction notes, with made-up data. Run: node test/direction.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const HB = require('../assets/web/js/habits.js');
const PR = require('../assets/web/js/progress.js');
const IN = require('../assets/web/js/insights.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh() { return LS.migrate({ days: {} }); }
const T0 = new Date(2026, 11, 12, 7, 42).getTime();

t('a saved shake logs in one tap at the actual time, and Undo takes it back', () => {
  const S = fresh();
  LS.add(S, 'food', { name: 'Protein shake', qty: 1, unit: 'bottle', kcal: 400, protein: 20 }, { at: '2026-12-10T08:00' });
  const item = LS.recent(S, 'food')[0];
  const e = LS.logSaved(S, 'food', item.id, { now: T0 });
  assert.strictEqual(e.at, '2026-12-12T07:42');
  assert.strictEqual(e.meal, 'breakfast');
  assert.strictEqual(e.kcal, 400);
  assert.strictEqual(LS.forDay(S, '2026-12-12').length, 1);
  assert.strictEqual(LS.items(S, 'food').length, 1); // no duplicate saved item
  assert.strictEqual(LS.items(S, 'food')[0].uses, 2);
  LS.remove(S, e.id); // Undo
  assert.strictEqual(LS.forDay(S, '2026-12-12').length, 0);
  LS.update(S, LS.logSaved(S, 'food', item.id, { now: T0 }).id, { qty: 2, kcal: 800, meal: 'snack', at: '2026-12-12T10:15' });
  assert.deepStrictEqual(LS.forDay(S, '2026-12-12').map(x => [x.at, x.kcal, x.meal]), [['2026-12-12T10:15', 800, 'snack']]);
});

t('favorites come first, then the most recent', () => {
  const S = fresh();
  LS.add(S, 'food', { name: 'Toast' }, { at: '2026-12-01T08:00' });
  LS.add(S, 'food', { name: 'Soup' }, { at: '2026-12-11T12:00' });
  LS.add(S, 'food', { name: 'Apple' }, { at: '2026-12-05T15:00' });
  assert.deepStrictEqual(LS.recent(S, 'food').map(x => x.name), ['Soup', 'Apple', 'Toast']);
  LS.saveItem(S, 'food', { id: LS.recent(S, 'food')[2].id, fav: true });
  assert.deepStrictEqual(LS.recent(S, 'food').map(x => x.name), ['Toast', 'Soup', 'Apple']);
});

const BACKUP = { v: 4, habits: [{ id: 'x1', name: 'Walk', values: { '2026-12-10': 1, '2026-12-11': 1 } }], todos: [{ id: 'y1', title: 'Renew library card', repeat: 'NONE' }],
  lists: [{ id: 'z1', name: 'Errands', type: 0 }], moods: {}, journal: {}, log: [], settings: {} };

t('import preview writes nothing; importing the same backup twice adds nothing', () => {
  const S = fresh();
  const p = HB.previewHabits(S, BACKUP);
  assert.deepStrictEqual([p.newHabits, p.newTodos, p.newLists, p.newEntries], [1, 1, 1, 2]);
  assert.strictEqual(p.first, '2026-12-10');
  assert.strictEqual(S.items.habit.length + S.items.todo.length + S.log.length, 0);
  HB.importHabits(S, BACKUP, {});
  const snap = JSON.stringify([S.items, S.log]);
  const p2 = HB.previewHabits(S, BACKUP);
  assert.deepStrictEqual([p2.newHabits, p2.newTodos, p2.newLists, p2.newEntries, p2.changed], [0, 0, 0, 0, 0]);
  HB.importHabits(S, BACKUP, {});
  assert.strictEqual(JSON.stringify([S.items, S.log]), snap);
});

t('bodyweight and per-hand lifts do not inflate volume', () => {
  const S = fresh();
  const pu = LS.add(S, 'strength', { exercise: 'Push-up', variant: 'incline', mode: 'bodyweight', sets: [{ reps: 12, kg: 80 }, { reps: 10 }] }, { at: '2026-12-12T18:00' });
  assert.strictEqual(pu.sets[0].kg, undefined); // no invented weight
  assert.strictEqual(LS.volume(pu), null);
  const curl = LS.add(S, 'strength', { exercise: 'Curl', mode: 'perHand', sets: [{ reps: 10, kg: 10, side: 'L' }, { reps: 10, kg: 10, side: 'R' }] }, { at: '2026-12-12T18:10' });
  assert.strictEqual(LS.volume(curl), 200); // per-hand convention, as entered, not doubled
  assert.notStrictEqual(PR.keyOf(curl), PR.keyOf({ type: 'strength', exercise: 'Curl', mode: 'total' })); // never compared with total-load curls
  assert.throws(() => LS.add(S, 'strength', { exercise: 'Row', sets: [] }), /at least one set/);
  const csv = LS.files(S).find(f => f.name === 'lumen-training.csv').text;
  assert.ok(csv.includes('2026-12-12,18:00,strength,Push-up,incline,bodyweight,1,,12,,'));
  assert.ok(csv.includes('Curl,,perHand,2,R,10,10,22'));
});

function lift(S, day, reps, effort, kg) {
  const f = { exercise: 'Goblet squat', mode: 'total', sets: reps.map(r => ({ reps: r, kg: kg || 20 })) };
  if (effort !== undefined) f.effort = effort;
  return LS.add(S, 'strength', f, { at: day + 'T18:00' });
}

t('suggestions: hold with one session or no effort rating; missing ring data never escalates', () => {
  const S = fresh();
  lift(S, '2026-12-08', [10, 10, 10], 6);
  const k = PR.keyOf(S.log[0]);
  assert.strictEqual(PR.suggest(S, k, { day: '2026-12-12' }).action, 'hold');
  lift(S, '2026-12-10', [10, 10, 10]);
  const s = PR.suggest(S, k, { day: '2026-12-12' });
  assert.strictEqual(s.action, 'hold');
  assert.ok(s.why.join(' ').includes('no effort rating'));
  assert.deepStrictEqual(s.plan.sets.map(x => x.reps), [10, 10, 10]);
  assert.ok(s.why.join(' ').includes('never raise'));
});

t('suggestions: progress after two easy sessions, by the smallest step', () => {
  const S = fresh();
  lift(S, '2026-12-08', [10, 10, 9], 6);
  lift(S, '2026-12-10', [10, 10, 10], 7);
  const k = PR.keyOf(S.log[0]);
  const s = PR.suggest(S, k, { day: '2026-12-12' });
  assert.strictEqual(s.action, 'progress');
  assert.deepStrictEqual(s.plan.sets.map(x => x.reps), [11, 10, 10]);
  const s2 = PR.suggest(S, k, { day: '2026-12-12', loadStepKg: 2 });
  assert.deepStrictEqual(s2.plan.sets.map(x => [x.reps, x.kg]), [[10, 22], [10, 22], [10, 22]]);
  assert.ok(s.options.repeat && s.options.ease); // all three offered
  assert.strictEqual(s.options.ease.sets.length, 2);
});

t('suggestions: repeat after a hard session or fewer reps; ease back with pain or a long gap', () => {
  const S = fresh();
  lift(S, '2026-12-08', [10, 10, 10], 6);
  lift(S, '2026-12-10', [10, 10, 10], 9);
  const k = PR.keyOf(S.log[0]);
  assert.strictEqual(PR.suggest(S, k, { day: '2026-12-12' }).action, 'repeat');
  const S2 = fresh();
  lift(S2, '2026-12-08', [10, 10, 10], 6);
  lift(S2, '2026-12-10', [10, 9, 8], 6);
  assert.strictEqual(PR.suggest(S2, k, { day: '2026-12-12' }).action, 'repeat');
  LS.add(S2, 'mood', { score: 3, issue: 'pain' }, { at: '2026-12-12T07:00' });
  const s = PR.suggest(S2, k, { day: '2026-12-12' });
  assert.strictEqual(s.action, 'ease');
  assert.strictEqual(s.plan.sets.length, 2);
  const gap = PR.suggest(S2, k, { day: '2026-12-30' });
  assert.strictEqual(gap.action, 'ease');
  assert.ok(/20 days/.test(gap.why[0]));
  assert.strictEqual(PR.suggest(S2, k, { day: '2027-02-15' }), null); // nothing in the last six weeks
});

t('cardio: progress only with a step the person set', () => {
  const S = fresh();
  LS.add(S, 'cardio', { activity: 'Treadmill', min: 30, km: 4, effort: 5 }, { at: '2026-12-08T07:00' });
  LS.add(S, 'cardio', { activity: 'treadmill', min: 30, km: 4.2, effort: 6 }, { at: '2026-12-10T07:00' });
  const k = PR.keyOf(S.log[0]);
  assert.strictEqual(PR.suggest(S, k, { day: '2026-12-12' }).action, 'repeat');
  const s = PR.suggest(S, k, { day: '2026-12-12', cardioStepMin: 5 });
  assert.strictEqual(s.action, 'progress');
  assert.strictEqual(s.plan.min, 35);
});

t('comparisons: "not logged" is never "no", and small groups are not compared', () => {
  const S = fresh(), sleep = {}, hrv = {};
  // 20 days: 10 with drinks, 6 with a logged zero, 4 with nothing logged.
  for (let i = 0; i < 20; i++) {
    const d = '2026-11-' + String(i + 1).padStart(2, '0'), wake = '2026-11-' + String(i + 2).padStart(2, '0');
    if (i < 10) LS.add(S, 'alcohol', { drinks: 2 }, { at: d + 'T20:00' });
    else if (i < 16) LS.add(S, 'alcohol', { drinks: 0 }, { at: d + 'T20:00' });
    hrv[wake] = i < 10 ? 40 : 55;
    LS.add(S, 'food', { name: 'Dinner' }, { at: d + (i % 2 ? 'T21:30' : 'T18:00') });
    sleep[wake] = i % 2 ? 70 : 82;
  }
  const read = { sleep: d => sleep[d] === undefined ? null : sleep[d], hrv: d => hrv[d] === undefined ? null : hrv[d] };
  const R = IN.compare(S, read, '2026-11-30', 30);
  const alc = R.find(r => r.id === 'alcohol');
  assert.deepStrictEqual(alc.groups.map(g => g.n), [10, 6]); // the 4 unlogged days are left out
  assert.ok(alc.suppressed && /7 days/.test(alc.suppressed));
  const meal = R.find(r => r.id === 'lateMeal');
  assert.deepStrictEqual(meal.groups.map(g => g.n), [10, 10]);
  assert.strictEqual(meal.diff, -12);
  assert.ok(/not a cause/.test(meal.note));
  assert.strictEqual(meal.period.from, '2026-11-01');
  // no meals logged at all: no meal comparison, rather than calling every day a fast
  assert.ok(!IN.compare(fresh(), read, '2026-11-30', 30).some(r => r.id === 'lateMeal'));
});


t('insight windows use in-range baselines and keep post-midnight meals on their prior evening', () => {
  const S = fresh(), sleep = {};
  for (let i = 1; i <= 14; i++) {
    const d = '2026-11-' + String(i).padStart(2,'0');
    const wake = '2026-11-' + String(i+1).padStart(2,'0');
    // Every other dinner runs after midnight. Attribute it to the preceding evening.
    LS.add(S, 'food', { name: 'Dinner' }, { at: i % 2 ? d + 'T18:00' : wake + 'T01:00' });
    LS.add(S, 'caffeine', { name: 'Coffee', mg: 120 }, { at: d + (i % 2 ? 'T08:00' : 'T14:00') });
    sleep[wake] = i % 2 ? 92 : 66;
    S.days[wake] = {};
    LS.add(S, 'mood', { score: i % 2 ? 5 : 2 }, { at: wake + 'T08:00' });
  }
  const read = { sleep: d => sleep[d] ?? null, hrv: () => null };
  const before = IN.compare(S, read, '2026-11-15', 15).filter(x => ['lateMeal','lateCaffeine','sleepMood'].includes(x.id));
  assert.strictEqual(before.length, 3);
  before.forEach(x => { assert.deepStrictEqual(x.groups.map(g => g.n), [7,7]); assert.ok(!x.suppressed); });

  for (let i = 1; i <= 28; i++) {
    const d = '2026-10-' + String(i).padStart(2,'0');
    LS.add(S, 'food', { name: 'Earlier dinner' }, { at: d + 'T15:00' });
    LS.add(S, 'caffeine', { name: 'Coffee', mg: 120 }, { at: d + 'T06:00' });
    S.days[d] = {}; sleep[d] = 42;
  }
  LS.add(S, 'food', { name: 'Outside the window' }, { at: '2026-11-16T18:00' });
  const after = IN.compare(S, read, '2026-11-15', 15).filter(x => ['lateMeal','lateCaffeine','sleepMood'].includes(x.id));
  assert.deepStrictEqual(after, before);
});

console.log(n + ' direction checks passed');

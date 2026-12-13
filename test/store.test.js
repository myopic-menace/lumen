// Lumen log store tests (Node). Run: node test/store.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh() { return LS.migrate({ v: 1, days: { '2026-12-01': { hrv: 50 } }, imports: [] }); }
const T0 = Date.UTC(2026, 11, 12, 15, 0);

t('migrate keeps ring days and adds the log', () => {
  const S = fresh();
  assert.strictEqual(S.v, 2);
  assert.strictEqual(S.days['2026-12-01'].hrv, 50);
  assert.deepStrictEqual(S.log, []);
  assert.deepStrictEqual(Object.keys(S.items).sort(), ['food', 'habit', 'list', 'supplement', 'todo']);
  assert.strictEqual(S.units, 'us');
  LS.migrate(S); // twice is harmless
  assert.strictEqual(S.v, 2);
});

t('add checks required fields and ranges', () => {
  const S = fresh();
  assert.throws(() => LS.add(S, 'weight', {}), /Weight/);
  assert.throws(() => LS.add(S, 'weight', { kg: 5 }), /Weight/);
  assert.throws(() => LS.add(S, 'measure', { site: 'elbow', cm: 30 }), /Where/);
  assert.throws(() => LS.add(S, 'nope', {}), /Unknown/);
  assert.throws(() => LS.add(S, 'water', { ml: 250 }, { at: '12/12/2026' }), /time/);
  const w = LS.add(S, 'weight', { kg: '81,4' }, { now: T0, at: '2026-12-12T07:10' });
  assert.strictEqual(w.kg, 81.4);
  assert.strictEqual(w.day, '2026-12-12');
  assert.strictEqual(S.log.length, 1);
});

t('food and supplements are remembered for one-tap logging', () => {
  const S = fresh();
  LS.add(S, 'supplement', { name: 'Vitamin D', dose: 2000, unit: 'IU' }, { now: T0 });
  LS.add(S, 'supplement', { name: 'vitamin d', dose: 2000, unit: 'IU' }, { now: T0 + 1 });
  LS.add(S, 'food', { name: 'Oatmeal', kcal: 300, protein: 10 }, { now: T0 });
  assert.strictEqual(LS.items(S, 'supplement').length, 1);
  assert.strictEqual(LS.items(S, 'supplement')[0].dose, 2000);
  assert.strictEqual(LS.items(S, 'food')[0].kcal, 300);
});

t('day summary adds up food, water and caffeine and keeps the last weight', () => {
  const S = fresh(), d = '2026-12-12';
  LS.add(S, 'food', { name: 'Eggs', meal: 'breakfast', kcal: 210, protein: 18, fat: 15 }, { at: d + 'T08:00' });
  LS.add(S, 'food', { name: 'Rice bowl', meal: 'lunch', kcal: 640, protein: 32, carbs: 90, fat: 14 }, { at: d + 'T12:30' });
  LS.add(S, 'water', { ml: 500 }, { at: d + 'T09:00' });
  LS.add(S, 'water', { ml: 250 }, { at: d + 'T14:00' });
  LS.add(S, 'caffeine', { mg: 95, name: 'Coffee' }, { at: d + 'T07:30' });
  LS.add(S, 'caffeine', { mg: 64, name: 'Tea' }, { at: d + 'T15:10' });
  LS.add(S, 'weight', { kg: 82 }, { at: d + 'T07:00' });
  LS.add(S, 'weight', { kg: 81.6, fatPct: 19.5 }, { at: d + 'T07:05' });
  LS.add(S, 'measure', { site: 'waist', cm: 86 }, { at: d + 'T07:06' });
  LS.add(S, 'mood', { score: 4, energy: 3 }, { at: d + 'T20:00' });
  LS.add(S, 'supplement', { name: 'Magnesium' }, { at: d + 'T21:00' });
  LS.add(S, 'food', { name: 'Yesterday', kcal: 999 }, { at: '2026-12-11T20:00' });
  const s = LS.summary(S, d);
  assert.strictEqual(s.kcal, 850);
  assert.strictEqual(s.protein, 50);
  assert.strictEqual(s.carbs, 90);
  assert.strictEqual(s.waterMl, 750);
  assert.strictEqual(s.caffeineMg, 159);
  assert.strictEqual(s.lastCaffeine, d + 'T15:10');
  assert.strictEqual(s.weightKg, 81.6);
  assert.strictEqual(s.fatPct, 19.5);
  assert.strictEqual(s.measures.waist, 86);
  assert.strictEqual(s.mood, 4);
  assert.deepStrictEqual(s.supplements, ['Magnesium']);
  assert.strictEqual(s.lastMeal, d + 'T12:30');
});

t('update and delete leave a tombstone that is hidden everywhere', () => {
  const S = fresh();
  const e = LS.add(S, 'food', { name: 'Toast', kcal: 120 }, { at: '2026-12-12T08:00', now: T0 });
  LS.update(S, e.id, { kcal: 150, fat: '' }, { now: T0 + 5 });
  assert.strictEqual(LS.find(S, e.id).kcal, 150);
  assert.throws(() => LS.update(S, e.id, { kcal: -1 }), /Calories/);
  assert.ok(LS.remove(S, e.id, { now: T0 + 10 }));
  assert.strictEqual(LS.find(S, e.id).del, true);
  assert.strictEqual(LS.find(S, e.id).kcal, undefined);
  assert.strictEqual(LS.forDay(S, '2026-12-12').length, 0);
  assert.strictEqual(LS.summary(S, '2026-12-12').kcal, null);
  assert.ok(!/Toast/.test(LS.files(S).filter(f => f.name !== 'lumen-data.json').map(f => f.text).join(''))); // the saved food list still offers it
  assert.strictEqual(LS.purge(S, 90, T0 + 91 * 864e5), 1);
});

t('habits tick on and off once per day, to-dos finish and reopen', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', { name: 'Walk' });
  LS.checkHabit(S, h.id, '2026-12-12', true);
  LS.checkHabit(S, h.id, '2026-12-12', true);
  assert.deepStrictEqual(LS.summary(S, '2026-12-12').habitsDone, ['Walk']);
  LS.checkHabit(S, h.id, '2026-12-12', false);
  assert.deepStrictEqual(LS.summary(S, '2026-12-12').habitsDone, []);
  const td = LS.saveItem(S, 'todo', { name: 'Book dentist', due: '2026-12-15' });
  assert.throws(() => LS.saveItem(S, 'todo', { name: 'x', due: 'soon' }), /due/);
  LS.finishTodo(S, td.id, true, { at: '2026-12-12T10:00' });
  assert.strictEqual(LS.items(S, 'todo')[0].done, true);
  assert.deepStrictEqual(LS.summary(S, '2026-12-12').todosDone, ['Book dentist']);
  LS.finishTodo(S, td.id, false);
  assert.strictEqual(LS.items(S, 'todo')[0].done, false);
  assert.deepStrictEqual(LS.summary(S, '2026-12-12').todosDone, []);
});

const HABITS = {
  v: 4,
  habits: [
    { id: 'h1', name: 'Stretch', emoji: '', avoid: false, goal: 1, unit: '', values: { '2026-12-11': 1, '2026-12-12': 1, bad: 3 } },
    { id: 'h2', name: 'Doomscroll', avoid: true, values: { '2026-12-12': 1 } }],
  todos: [{ id: 't1', title: 'Renew passport', due: '2026-12-20', checked: false, repeat: 'NONE' }],
  lists: [],
  moods: { '2026-12-12': { score: 4, tags: ['calm'], note: 'private note', auto: [] } },
  journal: { '2026-12-12': { breakfast: 'Oats', lunch: 'Soup', caffeine: 2, notes: 'kept out', gratitude: { lines: ['x'] } } },
  log: [{ d: '2026-12-12', t: 'Take out trash', l: 'Home' }],
  settings: {}
};

t('reads a Habits app backup without its private journal text', () => {
  assert.ok(!LS.isHabitsBackup({ days: {} }));
  const H = LS.readHabits(HABITS, 'habits-backup-2026-12-12.json', T0);
  assert.strictEqual(H.habits.length, 2);
  assert.deepStrictEqual(H.habits[0].values, { '2026-12-11': 1, '2026-12-12': 1 });
  assert.strictEqual(H.todos[0].name, 'Renew passport');
  assert.deepStrictEqual(H.done, [{ day: '2026-12-12', name: 'Take out trash' }]);
  assert.strictEqual(H.moods['2026-12-12'].score, 4);
  assert.strictEqual(H.moods['2026-12-12'].note, undefined);
  assert.deepStrictEqual(H.food['2026-12-12'], { breakfast: 'Oats', lunch: 'Soup', caffeineCups: 2 });
  assert.ok(!/kept out|private note/.test(JSON.stringify(H)));
  const S = fresh(); S.habitsApp = H;
  const s = LS.summary(S, '2026-12-12');
  assert.deepStrictEqual(s.habitsDone, ['Stretch']); // avoid-habits are not "done"
  assert.deepStrictEqual(s.todosDone, ['Take out trash']);
  assert.strictEqual(s.mood, 4);
  assert.ok(LS.days(S).indexOf('2026-12-11') >= 0);
});

t('export files: one per area, CSV quoting, US units next to metric', () => {
  const S = fresh(), d = '2026-12-12';
  S.habitsApp = LS.readHabits(HABITS, 'b.json', T0);
  LS.add(S, 'food', { name: 'Chili, "hot"', kcal: 500, meal: 'dinner' }, { at: d + 'T18:00' });
  LS.add(S, 'weight', { kg: 80 }, { at: d + 'T07:00' });
  LS.add(S, 'measure', { site: 'waist', cm: 86.36 }, { at: d + 'T07:01' });
  LS.add(S, 'note', { kind: 'gratitude', text: 'Sunny walk\nwith a friend' }, { at: d + 'T21:00' });
  LS.add(S, 'metric', { name: 'Blood pressure systolic', value: 118, unit: 'mmHg' }, { at: d + 'T08:00' });
  const F = {}; LS.files(S, { version: '0.3.0' }).forEach(f => { F[f.name] = f.text; });
  assert.deepStrictEqual(Object.keys(F).sort(), ['lumen-body.csv', 'lumen-care.csv', 'lumen-data.json', 'lumen-food.csv', 'lumen-habits.csv', 'lumen-journal.md', 'lumen-labs.csv', 'lumen-log.csv', 'lumen-mood.csv', 'lumen-supplements.csv', 'lumen-todos.csv', 'lumen-training.csv']);
  assert.ok(F['lumen-food.csv'].includes('"Chili, ""hot"""'));
  assert.ok(F['lumen-body.csv'].includes('2026-12-12,07:00,weight,80,kg,176.4,lb'));
  assert.ok(F['lumen-body.csv'].includes('waist,86.36,cm,34,in'));
  assert.ok(F['lumen-habits.csv'].includes('2026-12-11,Stretch,1,habits app'));
  assert.ok(F['lumen-todos.csv'].includes('Renew passport,2026-12-20,open'));
  assert.ok(F['lumen-log.csv'].includes('metric,Blood pressure systolic,118,mmHg'));
  assert.ok(F['lumen-journal.md'].includes('## 2026-12-12'));
  assert.ok(F['lumen-journal.md'].includes('- Gratitude: Sunny walk / with a friend'));
  assert.ok(F['lumen-journal.md'].includes('Food (Habits journal): breakfast Oats; lunch Soup'));
  const back = JSON.parse(F['lumen-data.json']);
  assert.strictEqual(back.lumenBackup, 1);
  assert.strictEqual(back.state.log.length, 5);
  // Same data gives the same files, so an unchanged export can be skipped.
  assert.strictEqual(LS.files(S, { version: '0.3.0' }).map(f => f.text).join(), LS.files(S, { version: '0.3.0' }).map(f => f.text).join());
});

t('day columns line up with their header', () => {
  const S = fresh();
  LS.add(S, 'weight', { kg: 80 }, { at: '2026-12-12T07:00' });
  const row = LS.dayCols(S, '2026-12-12');
  assert.strictEqual(row.length, LS.DAY_COLS.length);
  assert.strictEqual(row[LS.DAY_COLS.indexOf('weight_lb')], 176.4);
});

t('merge keeps the newer copy of each entry and brings back nothing deleted', () => {
  const A = fresh(), B = fresh();
  const e = LS.add(A, 'water', { ml: 250 }, { now: T0, id: 'w1', at: '2026-12-12T09:00' });
  B.log.push(JSON.parse(JSON.stringify(e)));
  LS.update(B, 'w1', { ml: 400 }, { now: T0 + 100 });
  LS.add(B, 'water', { ml: 300 }, { now: T0 + 50, id: 'w2', at: '2026-12-12T10:00' });
  LS.add(A, 'water', { ml: 100 }, { now: T0 + 60, id: 'w3', at: '2026-12-12T11:00' });
  LS.remove(A, 'w3', { now: T0 + 70 });
  const old = JSON.parse(JSON.stringify(A)); old.log = old.log.filter(x => x.id !== 'w3'); old.log.push({ id: 'w3', type: 'water', at: '2026-12-12T11:00', day: '2026-12-12', ml: 100, mod: T0 + 60 });
  assert.strictEqual(LS.merge(A, B), 2);
  assert.strictEqual(LS.merge(A, old), 0);
  assert.strictEqual(LS.summary(A, '2026-12-12').waterMl, 700);
});

t('unit conversions', () => {
  assert.strictEqual(Math.round(LS.toUS(100, 'kg') * 10) / 10, 220.5);
  assert.strictEqual(Math.round(LS.fromUS(34, 'cm') * 100) / 100, 86.36);
  assert.strictEqual(LS.shownUnit('ml', 'us'), 'fl oz');
  assert.strictEqual(LS.shownUnit('ml', 'metric'), 'ml');
  assert.strictEqual(LS.shownUnit('mg', 'us'), 'mg');
});

t('quick picks: often and lately first, one-offs drop out after 30 days but stay saved', () => {
  const S = fresh();
  LS.add(S, 'food', { name: 'Big Mac', kcal: 590 }, { at: '2026-04-02T12:00' });
  ['2026-05-20', '2026-05-24', '2026-05-29'].forEach((d) => LS.add(S, 'food', { name: 'Huel', kcal: 400 }, { at: d + 'T08:00' }));
  LS.add(S, 'food', { name: 'Toast', kcal: 120 }, { at: '2026-05-30T08:00' });
  const q = LS.quick(S, 'food', 10, { today: '2026-05-31' }).map((x) => x.name);
  assert.deepStrictEqual(q, ['Huel', 'Toast']);
  assert.ok(LS.items(S, 'food').some((x) => x.name === 'Big Mac'));
  assert.ok(LS.quick(S, 'food', 10, { today: '2026-05-31', days: 90 }).some((x) => x.name === 'Big Mac'));
  S.quickDays = 90;
  assert.ok(LS.quick(S, 'food', 10, { today: '2026-05-31' }).some((x) => x.name === 'Big Mac'));
});

t('remembered portions and the meal guess', () => {
  const S = fresh();
  LS.add(S, 'food', { name: 'Huel', qty: 1, unit: 'bottle', kcal: 400, meal: 'lunch' }, { at: '2026-05-20T12:00' });
  LS.add(S, 'food', { name: 'Huel', qty: 2, unit: 'bottle', kcal: 800 }, { at: '2026-05-21T12:00' });
  let it = LS.items(S, 'food')[0];
  assert.strictEqual(it.qty, 2); // a tie goes to the latest
  LS.add(S, 'food', { name: 'Huel', qty: 1, unit: 'bottle', kcal: 400 }, { at: '2026-05-22T12:00' });
  LS.add(S, 'food', { name: 'Huel', qty: 1, unit: 'bottle', kcal: 400 }, { at: '2026-05-23T12:00' });
  LS.add(S, 'food', { name: 'Huel', qty: 3, unit: 'bottle', kcal: 1200 }, { at: '2026-05-24T12:00' });
  it = LS.items(S, 'food')[0];
  assert.strictEqual(it.qty, 1); assert.strictEqual(it.kcal, 400);
  const e = LS.logSaved(S, 'food', it.id, { at: '2026-05-25T08:10' });
  assert.strictEqual(e.meal, 'breakfast'); assert.strictEqual(e.kcal, 400);
});

t('meal combos log several foods at once', () => {
  const S = fresh();
  LS.add(S, 'food', { name: 'Chicken bowl', kcal: 610 }, { at: '2026-05-20T12:00' });
  LS.add(S, 'food', { name: 'Iced tea', kcal: 90 }, { at: '2026-05-20T12:05' });
  const ids = LS.items(S, 'food').map((x) => x.id);
  assert.throws(() => LS.saveCombo(S, 'Lunch', [ids[0]]), /two foods/);
  const c = LS.saveCombo(S, 'My usual lunch', ids);
  const out = LS.logCombo(S, c.id, { at: '2026-05-21T12:30' });
  assert.strictEqual(out.length, 2);
  assert.ok(out.every((x) => x.meal === 'lunch' && x.combo === c.id));
  assert.strictEqual(LS.combos(S)[0].uses, 1);
  assert.ok(LS.dropCombo(S, c.id)); assert.strictEqual(LS.combos(S).length, 0);
});

t('invalid times cannot partly change a food entry or clear a complete day', () => {
  const s = fresh(), entry = LS.add(s, 'food', { name: 'Toast', kcal: 100 }, { at: '2024-02-29T08:15' });
  s.foodComplete = { '2024-02-29': true };
  const snapshot = JSON.stringify(s);
  for (const at of ['bad', '2026-02-29T08:15', '2026-01-01T24:00', '2026-01-01T23:60']) {
    assert.throws(() => LS.update(s, entry.id, { kcal: 400, at }), /Check the time/);
    assert.throws(() => LS.add(s, 'food', { name: 'Toast' }, { at }), /Check the time/);
    assert.strictEqual(JSON.stringify(s), snapshot);
  }
});

console.log(n + ' store tests passed');

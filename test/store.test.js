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
  assert.deepStrictEqual(Object.keys(S.items).sort(), ['food', 'habit', 'list', 'skincare', 'supplement', 'todo']);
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

// The shape early Lumen stored in S.habitsApp from the old Habits app's backup. Nothing writes it now,
// but a phone that still has it keeps showing and exporting it.
const HABITS_APP = {
  file: 'habits-backup-2026-12-12.json', readAt: T0, v: 4,
  habits: [
    { id: 'h1', name: 'Stretch', emoji: '', avoid: false, goal: 1, unit: '', values: { '2026-12-11': 1, '2026-12-12': 1 } },
    { id: 'h2', name: 'Doomscroll', emoji: '', avoid: true, goal: 1, unit: '', values: { '2026-12-12': 1 } }],
  todos: [{ id: 't1', name: 'Renew passport', due: '2026-12-20', checked: false, repeat: 'NONE', quest: false }],
  done: [{ day: '2026-12-12', name: 'Take out trash' }],
  moods: { '2026-12-12': { score: 4, tags: ['calm'] } },
  food: { '2026-12-12': { breakfast: 'Oats', lunch: 'Soup', caffeineCups: 2 } }
};

t('an old Habits app mirror already on the phone still shows in the summary', () => {
  assert.strictEqual(LS.isHabitsBackup, undefined);
  assert.strictEqual(LS.readHabits, undefined);
  const S = fresh(); S.habitsApp = JSON.parse(JSON.stringify(HABITS_APP));
  const s = LS.summary(S, '2026-12-12');
  assert.deepStrictEqual(s.habitsDone, ['Stretch']); // avoid-habits are not "done"
  assert.deepStrictEqual(s.todosDone, ['Take out trash']);
  assert.strictEqual(s.mood, 4);
  assert.ok(LS.days(S).indexOf('2026-12-11') >= 0);
});

t('export files: one per area, CSV quoting, US units next to metric', () => {
  const S = fresh(), d = '2026-12-12';
  S.habitsApp = JSON.parse(JSON.stringify(HABITS_APP));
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
  assert.strictEqual(it.qty, 1); assert.strictEqual(it.kcal, 400); // once is not a habit
  LS.add(S, 'food', { name: 'Huel', qty: 1, unit: 'bottle', kcal: 400 }, { at: '2026-05-22T12:00' });
  LS.add(S, 'food', { name: 'Huel', qty: 1, unit: 'bottle', kcal: 400 }, { at: '2026-05-23T12:00' });
  LS.add(S, 'food', { name: 'Huel', qty: 3, unit: 'bottle', kcal: 1200 }, { at: '2026-05-24T12:00' });
  it = LS.items(S, 'food')[0];
  assert.strictEqual(it.qty, 1); assert.strictEqual(it.kcal, 400);
  const e = LS.logSaved(S, 'food', it.id, { at: '2026-05-25T08:10' });
  assert.strictEqual(e.meal, 'breakfast'); assert.strictEqual(e.kcal, 400);
});

t('a usual changes only when it is edited, or when another amount is clearly the usual', () => {
  const S = fresh(), at = i => ({ at: '2026-05-' + (10 + i) + 'T12:00' });
  LS.saveItem(S, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 400, protein: 35 });
  const it = () => { const x = LS.items(S, 'food').filter(f => f.name === 'Shake')[0]; return [x.qty, x.kcal, x.protein]; };
  LS.add(S, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 930, protein: 81 }, at(0)); assert.deepStrictEqual(it(), [1, 400, 35]); // a number typed for one day
  LS.add(S, 'food', { name: 'Shake', qty: .5, unit: 'bottle', kcal: 200 }, at(1)); assert.deepStrictEqual(it(), [1, 400, 35]);
  LS.add(S, 'food', { name: 'Shake', qty: 8, unit: 'oz', kcal: 250 }, at(2)); assert.deepStrictEqual(it(), [1, 400, 35]);
  [3, 4, 5].forEach(i => LS.add(S, 'food', { name: 'Shake', qty: 2, unit: 'bottles', kcal: 800 }, at(i))); assert.deepStrictEqual(it(), [2, 800, 70]);
  // The first time it is logged doesn't make half of one, or two beers, the usual.
  LS.add(S, 'food', { name: 'Bagel', qty: .5, unit: 'bagel', kcal: 135 }, at(6)); LS.add(S, 'food', { name: 'Beer', qty: 2, unit: 'cans', kcal: 310, drinks: 2 }, at(6));
  const g = n => LS.items(S, 'food').filter(f => f.name === n)[0]; assert.deepStrictEqual([g('Bagel').qty, g('Bagel').kcal, g('Beer').qty, g('Beer').kcal, g('Beer').drinks], [1, 270, 1, 155, 1]);
  // From Lumen's list: the ordinary helping, whatever was logged first.
  global.LumenFoods = require('../assets/web/js/foods.js');
  LS.add(S, 'food', { name: 'Pizza, any kind', qty: 8, unit: 'slice (14 in)', kcal: 2480, db: 'Lumen estimate' }, at(6)); assert.deepStrictEqual([g('Pizza, any kind').qty, g('Pizza, any kind').kcal], [2, 620]);
  // Undo on the log that moved a usual moves it back, and later ones count from there.
  LS.saveItem(S, 'food', { name: 'Bar', qty: 1, unit: 'bar', kcal: 200 }); const two = [6, 7, 8].map(i => LS.add(S, 'food', { name: 'Bar', qty: 2, unit: 'bars', kcal: 400 }, at(i))); assert.strictEqual(g('Bar').qty, 2); LS.remove(S, two[2].id); assert.deepStrictEqual([g('Bar').qty, g('Bar').kcal], [1, 200]);
  LS.add(S, 'food', { name: 'Bar', qty: 2, unit: 'bars', kcal: 400 }, at(9)); assert.strictEqual(g('Bar').qty, 2);
  // Saved by name alone, the first numbers fill it in.
  LS.saveItem(S, 'food', { name: 'Stew' }); LS.add(S, 'food', { name: 'Stew', qty: 1, unit: 'bowl', kcal: 300 }, at(7)); assert.deepStrictEqual([g('Stew').qty, g('Stew').kcal], [1, 300]);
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

t('37.2 addAll saves every row or none, and leaves saved items as they were on failure', () => {
  const S = fresh();
  LS.add(S, 'food', { name: 'Oats', qty: 1, unit: 'bowl', kcal: 300 }, { now: T0, at: '2026-12-11T07:30' });
  const before = JSON.stringify(S);
  const rows = [
    { type: 'food', fields: { name: 'Oats', qty: 2, unit: 'bowl', kcal: 600, meal: 'breakfast' }, at: '2026-12-12T07:30' },
    { type: 'water', fields: { ml: 350 }, at: '2026-12-12T07:35' },
    { type: 'supplement', fields: { name: 'Magnesium', dose: 200, unit: 'mg' }, at: '2026-12-12T21:00' }];
  // One bad row anywhere: nothing is added.
  assert.throws(() => LS.addAll(S, rows.concat([{ type: 'water', fields: { ml: 0 }, at: '2026-12-12T08:00' }]), { now: T0 }), /Amount/);
  assert.throws(() => LS.addAll(S, rows.concat([{ type: 'water', fields: { ml: 200 }, at: '2026-12-12T25:00' }]), { now: T0 }), /time/);
  assert.throws(() => LS.addAll(S, rows, { now: T0, notAfter: '2026-12-12T12:00' }), /later than now/);
  assert.throws(() => LS.addAll(S, [], { now: T0 }), /at least one/);
  assert.strictEqual(JSON.stringify(S), before);
  // A failure after the checks (here: the log refusing a push part-way) rolls everything back.
  const push = S.log.push; let calls = 0;
  S.log.push = function (e) { if (++calls === 2) throw new Error('disk'); return push.call(S.log, e); };
  assert.throws(() => LS.addAll(S, rows, { now: T0 }), /disk/);
  delete S.log.push;
  assert.strictEqual(JSON.stringify(S), before);
  // The good path: all three, with their own times, quantities and units; unrelated entries untouched.
  const out = LS.addAll(S, rows, { now: T0 });
  assert.deepStrictEqual(out.map(e => e.type + ' ' + e.at.slice(11)), ['food 07:30', 'water 07:35', 'supplement 21:00']);
  assert.strictEqual(out[0].qty, 2); assert.strictEqual(out[0].unit, 'bowl');
  assert.strictEqual(new Set(out.map(e => e.id)).size, 3);
  assert.strictEqual(LS.forDay(S, '2026-12-11').length, 1);
  // Undo of the batch removes exactly those entries.
  out.forEach(e => LS.remove(S, e.id));
  assert.strictEqual(LS.forDay(S, '2026-12-12').length, 0);
  assert.strictEqual(LS.forDay(S, '2026-12-11').length, 1);
});

t('37.5 reunit reinterprets wrong-unit values, all or nothing, and undoes after a restart', () => {
  let S = fresh();
  // Typed 80 meaning kg while the app read lb: stored as 36.2874 kg.
  const w1 = LS.add(S, 'weight', { kg: 80 / 2.2046226218 }, { now: T0, at: '2026-12-10T07:00' });
  const w2 = LS.add(S, 'weight', { kg: 81 / 2.2046226218, fatPct: 20 }, { now: T0, at: '2026-12-11T07:00' });
  const wa = LS.add(S, 'water', { ml: 500 }, { now: T0, at: '2026-12-11T09:00' });
  const st = LS.add(S, 'strength', { exercise: 'Squat', sets: [{ reps: 5, kg: 100 / 2.2046226218 }, { reps: 5, kg: 100 / 2.2046226218, side: 'L' }] }, { now: T0, at: '2026-12-11T18:00' });
  const bw = LS.add(S, 'strength', { exercise: 'Pull-up', mode: 'bodyweight', sets: [{ reps: 8 }] }, { now: T0, at: '2026-12-11T18:20' });
  const before = JSON.stringify(S);
  const dry = LS.reunit(S, [w1.id, w2.id, wa.id, st.id, bw.id], 'kg', 'metric', { dry: true });
  assert.strictEqual(JSON.stringify(S), before, 'a preview changes nothing');
  assert.deepStrictEqual(dry.map(p => p.k), ['kg', 'kg', 'sets']);
  assert.strictEqual(dry[0].val, 80); assert.strictEqual(dry[1].val, 81); assert.strictEqual(dry[2].val[0].kg, 100);
  // One value out of range: nothing changes (190 kg read as lb and "fixed" to kg twice over is past 400).
  const big = LS.add(S, 'weight', { kg: 190 }, { now: T0, at: '2026-12-12T07:00' });
  const mid = JSON.stringify(S);
  assert.throws(() => LS.reunit(S, [w1.id, big.id], 'kg', 'metric'), /out of range/);
  assert.throws(() => LS.reunit(S, [w1.id, 'gone'], 'kg', 'metric'), /gone/);
  assert.throws(() => LS.reunit(S, [wa.id], 'kg', 'metric'), /Nothing picked/);
  assert.throws(() => LS.reunit(S, [w1.id], 'stone', 'metric'), /unit/);
  assert.strictEqual(JSON.stringify(S), mid);
  const plan = LS.reunit(S, [w1.id, w2.id, wa.id, st.id, bw.id], 'kg', 'metric', { now: T0 + 1000 });
  assert.strictEqual(LS.find(S, w1.id).kg, 80); assert.strictEqual(LS.find(S, w2.id).kg, 81);
  assert.strictEqual(LS.find(S, w2.id).fatPct, 20, 'other fields stay');
  assert.strictEqual(LS.find(S, wa.id).ml, 500, 'another unit stays');
  assert.deepStrictEqual(LS.find(S, st.id).sets, [{ reps: 5, kg: 100 }, { reps: 5, kg: 100, side: 'L' }]);
  assert.deepStrictEqual(LS.find(S, bw.id).sets, [{ reps: 8 }]);
  assert.strictEqual(LS.find(S, w1.id).mod, T0 + 1000, 'the change syncs as newer');
  // Restart: the state and the plan both survive as plain JSON, and undo restores the exact old values.
  S = LS.migrate(JSON.parse(JSON.stringify(S)));
  assert.strictEqual(LS.reunitBack(S, JSON.parse(JSON.stringify(plan)), { now: T0 + 2000 }), 3);
  assert.strictEqual(LS.find(S, w1.id).kg, plan[0].old); assert.ok(Math.abs(plan[0].old - 36.287) < 0.001);
  assert.strictEqual(LS.find(S, st.id).sets[1].kg, Math.round(100 / 2.2046226218 * 1000) / 1000);
  // The other direction: typed 16 meaning fl oz while the app read ml.
  const sip = LS.add(S, 'water', { ml: 16 }, { now: T0, at: '2026-12-12T09:00' });
  LS.reunit(S, [sip.id], 'ml', 'us');
  assert.strictEqual(LS.find(S, sip.id).ml, 473.18);
});

t('0.37: the day turns at 3 AM for every entry, and stamps stay true clock times', () => {
  const S = LS.migrate({ days: {} });
  const late = LS.add(S, 'food', { name: 'Toast' }, { at: '2026-12-14T01:30' });
  assert.strictEqual(late.day, '2026-12-13');
  assert.strictEqual(late.at, '2026-12-14T01:30');
  assert.strictEqual(LS.add(S, 'water', { ml: 200 }, { at: '2026-12-14T03:00' }).day, '2026-12-14');
  assert.deepStrictEqual(LS.forDay(S, '2026-12-13').map(e => e.id), [late.id]);
  assert.strictEqual(LS.stampFor(S, '2026-12-13', '01:30'), '2026-12-14T01:30');
  assert.strictEqual(LS.stampFor(S, '2026-12-13', '07:00'), '2026-12-13T07:00');
  LS.update(S, late.id, { at: '2026-12-14T09:00' });
  assert.strictEqual(LS.find(S, late.id).day, '2026-12-14');
  // Moving a 1:30 AM entry to another day keeps it on that day, still at 1:30 AM after it.
  LS.update(S, late.id, { at: '2026-12-14T01:30' });
  LS.moveDay(S, [late.id], '2026-12-10');
  assert.strictEqual(LS.find(S, late.id).at, '2026-12-11T01:30');
  assert.strictEqual(LS.find(S, late.id).day, '2026-12-10');
  // A different day start (Settings) is honored.
  S.plan = { dayStart: 0 };
  assert.strictEqual(LS.add(S, 'water', { ml: 100 }, { at: '2026-12-14T01:30' }).day, '2026-12-14');
});

t('editing a strength entry checks the sets the same way adding one does', () => {
  const S = LS.migrate({}, {});
  const e = LS.add(S, 'strength', { exercise: 'Row', sets: [{ reps: 8, kg: 20, goal: 8, feel: 'hard' }, { reps: 8, kg: 20 }] }, { now: T0, at: '2026-12-11T18:00' });
  [-3, 5000].forEach(r => assert.throws(() => LS.update(S, e.id, { sets: [{ reps: r, kg: 20 }] }), /Check the reps/));
  assert.throws(() => LS.update(S, e.id, { sets: [{ reps: 0 }] }), /at least one set/);
  assert.strictEqual(LS.find(S, e.id).sets.length, 2);
  LS.update(S, e.id, { sets: [{ reps: 8, kg: 20, goal: 8, feel: 'hard' }, { reps: 0 }] });
  assert.deepStrictEqual(LS.find(S, e.id).sets, [{ reps: 8, kg: 20, goal: 8, feel: 'hard' }]);
});

console.log(n + ' store tests passed');

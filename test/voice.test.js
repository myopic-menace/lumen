// Lumen voice and quick-text logging tests (Node). Run: node test/voice.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const V = require('../assets/web/js/voice.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh(units) {
  const S = LS.migrate({ days: {} });
  if (units) S.units = units;
  LS.saveItem(S, 'food', { name: 'Egg', qty: 1, unit: 'egg', kcal: 72, protein: 6.3, fat: 4.8 });
  LS.saveItem(S, 'food', { name: 'Toast', qty: 1, unit: 'slice', kcal: 80, carbs: 15 });
  LS.saveItem(S, 'food', { name: 'Huel Black Edition', qty: 90, unit: 'g', kcal: 400, protein: 40 });
  LS.saveItem(S, 'food', { name: 'Mac and cheese', qty: 1, unit: 'cup', kcal: 310 });
  LS.saveItem(S, 'supplement', { name: 'Creatine', dose: 5, unit: 'g' });
  return S;
}
const types = r => r.items.map(i => i.type).join(',');

t('two eggs and toast, a coffee and a glass of water', () => {
  const r = V.parse('I had two eggs and toast, a coffee and a glass of water for breakfast', fresh(), { hour: 9 });
  assert.strictEqual(types(r), 'food,food,caffeine,water');
  assert.strictEqual(r.items[0].fields.qty, 2); assert.strictEqual(r.items[0].fields.kcal, 144); assert.strictEqual(r.items[0].fields.meal, 'breakfast');
  assert.strictEqual(r.items[1].fields.name, 'Toast');
  assert.strictEqual(r.items[2].fields.mg, 95); assert.ok(r.items[2].guess);
  assert.strictEqual(r.items[3].fields.ml, 250);
  assert.deepStrictEqual(r.unknown, []);
});

t('a food with "and" in its name stays one food, plural and half amounts', () => {
  const r = V.parse('mac and cheese and half a Huel black edition', fresh(), { hour: 13 });
  assert.strictEqual(types(r), 'food,food');
  assert.strictEqual(r.items[0].fields.name, 'Mac and cheese'); assert.strictEqual(r.items[0].fields.meal, 'lunch');
  assert.strictEqual(r.items[1].fields.qty, 45); assert.strictEqual(r.items[1].fields.kcal, 200);
});

t('unknown foods are left for a search, never given calories', () => {
  const r = V.parse('a burrito and some chips', fresh(), { hour: 19 });
  assert.strictEqual(r.items.length, 0);
  assert.deepStrictEqual(r.unknown.map(u => u.phrase), ['burrito', 'chips']);
});

t('water amounts in ml, ounces, liters and bare numbers', () => {
  assert.strictEqual(V.parse('500 ml of water', fresh()).items[0].fields.ml, 500);
  assert.strictEqual(V.parse('drank 1.5 liters of water', fresh()).items[0].fields.ml, 1500);
  assert.strictEqual(V.parse('16 oz water', fresh()).items[0].fields.ml, 473);
  assert.strictEqual(V.parse('2 bottles of water', fresh()).items[0].fields.ml, 1000);
  assert.strictEqual(V.parse('20 water', fresh('us')).items[0].fields.ml, 591);
});

t('runs, walks, weight, mood, drinks and a saved supplement', () => {
  const r = V.parse('ran 3 miles in 28 minutes, took my creatine, weighed 182 pounds, feeling good, and two beers', fresh(), { hour: 20 });
  assert.strictEqual(types(r), 'weight,mood,cardio,supplement,alcohol');
  assert.strictEqual(r.items[0].fields.kg, 82.6);
  assert.strictEqual(r.items[1].fields.score, 4);
  assert.deepStrictEqual(r.items[2].fields, { activity: 'Run', min: 28, km: 4.83 });
  assert.strictEqual(r.items[3].fields.dose, 5);
  assert.strictEqual(r.items[4].fields.drinks, 2);
  const w = V.parse('went for a walk, half an hour', fresh());
  assert.strictEqual(w.items[0].fields.activity, 'Walk');
  const w2 = V.parse('walked for 45 minutes', fresh());
  assert.strictEqual(w2.items[0].fields.min, 45);
  const w3 = V.parse('went for a run', fresh());
  assert.strictEqual(w3.items[0].needs, 'min');
});

t('a coffee saved as a food logs as that food', () => {
  const S = fresh(); LS.saveItem(S, 'food', { name: 'Coffee', qty: 1, unit: 'cup', kcal: 5 });
  assert.strictEqual(types(V.parse('a coffee', S)), 'food');
  assert.strictEqual(types(V.parse('a latte', S)), 'caffeine');
});

t('every entry it suggests passes the store checks', () => {
  const S = fresh();
  const r = V.parse('two eggs, toast, a red bull, a liter of water, 2 glasses of wine, felt 3/5, biked for an hour, weight 80 kg', S, { hour: 12 });
  r.items.forEach(i => { if (!i.needs) LS.add(S, i.type, i.fields, { at: '2026-12-12T12:00' }); });
  assert.strictEqual(S.log.length, r.items.length);
  assert.strictEqual(types(r), 'weight,mood,food,food,caffeine,water,alcohol,cardio');
  assert.strictEqual(r.items[7].fields.min, 60);
});

console.log(n + ' voice tests passed');

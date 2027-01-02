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

t('foods not saved come from the built-in list, marked when they are a guess; nonsense is left for a search', () => {
  const r = V.parse('a burrito and some chips', fresh(), { hour: 19 });
  assert.deepStrictEqual(r.items.map(i => i.fields.name), ['Burrito, chicken', 'Potato chips']);
  assert.strictEqual(r.items[0].est, true); assert.ok(/about/.test(r.items[0].detail)); assert.strictEqual(r.items[0].fields.db, 'Lumen estimate');
  assert.ok(!r.items[1].est); assert.ok(!/about/.test(r.items[1].detail));
  const u = V.parse('a blorptwig', fresh(), { hour: 19 });
  assert.strictEqual(u.items.length, 0); assert.deepStrictEqual(u.unknown.map(x => x.phrase), ['blorptwig']);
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
  assert.strictEqual(types(r), 'weight,mood,cardio,supplement,food');
  assert.strictEqual(r.items[0].fields.kg, 82.554);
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
  assert.strictEqual(types(V.parse('a black tea', S)), 'caffeine');
});

t('every entry it suggests passes the store checks', () => {
  const S = fresh();
  const r = V.parse('two eggs, toast, a red bull, a liter of water, 2 glasses of wine, felt 3/5, biked for an hour, weight 80 kg', S, { hour: 12 });
  r.items.forEach(i => { if (!i.needs) LS.add(S, i.type, i.fields, { at: '2026-12-12T12:00' }); });
  assert.strictEqual(S.log.length, r.items.length + 2, 'the red bull brings its caffeine, the wine its alcohol');
  assert.strictEqual(types(r), 'weight,mood,food,food,food,water,food,cardio');
  assert.deepStrictEqual(S.log.filter(e => e.food).map(e => e.type + ' ' + (e.mg || e.drinks)), ['caffeine 80', 'alcohol 2']);
  assert.strictEqual(r.items[7].fields.min, 60);
});

const N = { hour: 20, now: '2026-12-09T20:10', day: '2026-12-09' }; // a Wednesday
const one = (s, S, o) => { const r = V.parse(s, S || fresh('us'), o || N); return r.items[0] || {}; };
const amount = (s, S) => { const x = one(s, S), f = x.fields || {}; return [f.mg, f.ml, f.drinks, f.dose, f.min].find(v => v !== undefined); };

t('a time in the words is the time of the entry', () => {
  [['coffee at 7am', '2026-12-09T07:00'], ['coffee at 7 a.m.', '2026-12-09T07:00'], ['coffee at 7', '2026-12-09T19:00'], ['coffee at noon', '2026-12-09T12:00'], ['walked 30 min at 5:15pm', '2026-12-09T17:15'],
    ['2 beers last night at 11', '2026-12-08T23:00'], ['a beer last night at 1', '2026-12-09T01:00'], ['coffee yesterday at 7', '2026-12-08T07:00'], ['coffee 2 hours ago', '2026-12-09T18:10'], ['weighed 184.6 at 6:40am', '2026-12-09T06:40']]
    .forEach(([s, at]) => { const x = one(s); assert.strictEqual(x.at, at, s); assert.ok(!/night|yester|ago/.test(JSON.stringify(x.fields)), s); });
  assert.strictEqual(one('coffee').at, undefined); assert.strictEqual(one('coffee at 9pm').at, undefined, 'still to come');
  assert.strictEqual(one('coffee at 11pm', null, { now: '2026-12-09T08:00', day: '2026-12-09' }).at, '2026-12-08T23:00');
  assert.strictEqual(one('a beer at 1am', null, { now: '2026-12-10T01:30', day: '2026-12-09' }).at, '2026-12-10T01:00');
});

t('a day without an hour gives a time marked as a guess', () => {
  [['coffee this morning', '2026-12-09T08:00'], ['2 beers last night', '2026-12-08T20:00'], ['2 beers yesterday', '2026-12-08T20:00'], ['coffee yesterday', '2026-12-08T12:00'], ['a beer on saturday night', '2026-12-05T20:00'],
    ['coffee 3 days ago', '2026-12-06T12:00'], ['weighed 184 a week ago', '2026-12-02T12:00'], ['2 beers on november 20th at night', '2026-11-20T20:00'], ['coffee on dec 20', '2025-12-20T12:00']]
    .forEach(([s, at]) => { const x = one(s); assert.strictEqual(x.at, at, s); assert.strictEqual(x.about, true, s); });
});

t('one time covers everything said with it, several keep to their own', () => {
  const r = V.parse('an egg and a coffee at 7am', fresh(), N); assert.deepStrictEqual(r.items.map(x => x.at), ['2026-12-09T07:00', '2026-12-09T07:00']); assert.strictEqual(r.items[0].fields.meal, 'breakfast');
  assert.deepStrictEqual(V.parse('coffee at 7am, 2 beers at 6', fresh(), N).items.map(x => x.at.slice(11)), ['07:00', '18:00']);
});

t('ounces, gallons and fractions are sizes, not counts', () => {
  [['16 oz coffee', 190], ['16 oz of cold brew', 200], ['two cups of coffee', 190], ['1 gallon of water', 3785], ['half a gallon of water', 1893], ['1/2 cup water', 120], ['two 16 oz waters', 946], ['a 12 oz beer', 1], ['a bottle of wine', 5], ['caffeine 200', 200],
    ['an hour and a half walk', 90], ['walked for an hour and ten minutes', 70]].forEach(([s, v]) => assert.strictEqual(amount(s), v, s));
  assert.strictEqual(one('200 g of Huel black edition').fields.kcal, 889);
  // A weight for your own food that is counted in slices: Lumen's own list knows what it weighs.
  const tg = one('200 g of toast').fields; assert.ok(tg.qty === 200 && tg.unit === 'g' && tg.kcal > 450 && tg.kcal < 700);
});

t('the dose said is the dose logged', () => {
  const S = fresh(); LS.saveItem(S, 'supplement', { name: 'Magnesium', dose: 1, unit: 'capsule' }); LS.saveItem(S, 'supplement', { name: 'Omega 3', dose: 2, unit: 'softgel' });
  [['took 2 magnesium', 2, 'capsule'], ['magnesium', 1, 'capsule'], ['magnesium 400 mg', 400, 'mg'], ['omega 3', 2, 'softgel'], ['creatine 3 g', 3, 'g'], ['took 2 creatine', 10, 'g']]
    .forEach(([s, d, u]) => { const f = one(s, S).fields; assert.strictEqual(f.dose, d, s); assert.strictEqual(f.unit, u, s); });
});

t('what did not happen is never logged', () => {
  ['didn’t have coffee', "didn't have any wine", 'not feeling good', 'feeling not great', 'no coffee but a tea', 'bp 76/118', 'weight 1846'].forEach(s => assert.strictEqual(V.parse(s, fresh('us'), N).items.length, 0, s));
  ['rum cake', 'mocha ice cream'].forEach(s => assert.deepStrictEqual(V.parse(s, fresh('us'), N).items.map(x => x.type), ['food'], s));
  assert.strictEqual(one("didn't drink").fields.drinks, 0);
  assert.deepStrictEqual(V.parse('didn’t have coffee', fresh(), N).left, ['didnt have coffee']);
});

t('a weight keeps its tenth of a pound', () => {
  for (let lb = 1500; lb < 2300; lb += 7) assert.strictEqual(Math.round(LS.toUS(one('weighed ' + lb / 10).fields.kg, 'kg') * 10), lb);
});

t('a drink with calories counts them, and its caffeine or alcohol', () => {
  [['coke', 140, 34], ['large iced latte', 270, 210], ['red bull', 110, 80], ['diet coke', undefined, 46], ['coffee', undefined, 95]].forEach(([s, kcal, mg]) => { const f = one(s).fields; assert.strictEqual(f.kcal, kcal, s); assert.strictEqual(f.caffeine || f.mg, mg, s); });
  [['2 beers', 310, 2], ['a margarita', 220, 1], ['a bottle of wine', 630, 5], ['a pint of ipa', 280, 1.33]].forEach(([s, kcal, d]) => { const f = one(s).fields; assert.strictEqual(f.kcal, kcal, s); assert.strictEqual(f.drinks, d, s); });
  const S = fresh(), f = LS.add(S, 'food', one('2 beers').fields, { at: '2026-12-09T19:00' }), al = () => LS.ofType(S, 'alcohol').filter(e => !e.del);
  assert.strictEqual(LS.summary(S, '2026-12-09').alcohol, 2); LS.update(S, f.id, { drinks: 1, at: '2026-12-09T20:00' }); assert.deepStrictEqual([al().length, al()[0].drinks, al()[0].at], [1, 1, '2026-12-09T20:00']);
  LS.remove(S, f.id); assert.strictEqual(al().length, 0);
});

t('a number said with a food is its calories', () => {
  [['big mac 560', 560], ['500 calorie burrito', 500], ['pizza 600 cal', 600], ['300 calories', 300], ['sandwich 450', 450], ['huel black edition 200', 200]].forEach(([s, k]) => { const r = V.parse(s, fresh(), N); assert.strictEqual(r.items.length, 1, s); assert.strictEqual(r.items[0].fields.kcal, k, s); });
  assert.strictEqual(one('water 500').type, 'water'); assert.strictEqual(one('blorp 400 calories').fields.kcal, 400);
  [['3 cookies 150 calories each', 450], ['2 100 calorie packs', 200]].forEach(([s, k]) => assert.strictEqual(one(s).fields.kcal, k, s));
  ['burger and fries 1100 calories', 'burger and fries 1100'].forEach(s => { const r = V.parse(s, fresh(), N); assert.deepStrictEqual([r.items.length, r.items[0].fields.kcal + r.items[1].fields.kcal], [2, 1100], s); assert.ok(r.items[0].fields.kcal > r.items[1].fields.kcal); });
  assert.deepStrictEqual(V.parse('toast and a banana 100 calories', fresh(), N).items.map(x => x.fields.kcal), [80, 100]);
});

t('a number is not calories after words that are no food', () => {
  ['bench 225', 'squat 225'].forEach(s => { const r = V.parse(s, fresh(), N); assert.strictEqual(r.items.length, 0, s); assert.ok(r.other && r.left.length === 1, s); });
  assert.strictEqual(V.parse('blorp 400', fresh(), N).items.length, 0); assert.strictEqual(one('vitamin water').type, 'food'); assert.strictEqual(one('iron skillet cornbread').type, 'food');
});

t('a clock time without its colon is a time for a food of your own', () => {
  const S = fresh(); LS.saveItem(S, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 400 });
  const D = Object.assign({}, N, { now: '2026-12-09T13:10', day: '2026-12-09', hour: 13 }), r = s => V.parse(s, S, D).items.map(x => [x.fields.kcal, x.at && x.at.slice(11)].join());
  assert.deepStrictEqual(r('shake 1130'), ['400,11:30']); assert.deepStrictEqual(r('shake 930'), ['400,09:30']); assert.deepStrictEqual(r('shake at 1130'), ['400,11:30']);
  assert.deepStrictEqual(r('shake 9 and 1130'), ['400,09:00', '400,11:30']); assert.deepStrictEqual(r('shake 200'), ['200,']); assert.deepStrictEqual(r('shake 930 calories'), ['930,']); assert.deepStrictEqual(r('shake 600'), ['600,']);
});

t('alcohol is counted when there is some, every time, and never when there is none', () => {
  const S = fresh(), dr = (s, q) => { const f = V.parse(s, q || S, N).items[0].fields; return [f.kcal, f.drinks || 0]; };
  [['jack and coke', 1], ['rum and coke', 1], ['long island iced tea', 2.5], ['hard apple cider', 1], ['pitcher of beer', 5], ['6 pack of beer', 6], ['hot apple cider', 0], ['cup of apple cider', 0], ['virgin margarita', 0], ['na beer', 0], ['0.0 beer', 0], ['wine braised short ribs', 0], ['penne alla vodka', 0], ['sparkling cider', 0], ['irish coffee', 1], ['case of beer', 24], ['hot toddy', 1], ['beer battered fish', 0], ['mocktail', 0]].forEach(([s, n]) => assert.strictEqual(dr(s)[1], n, s));
  ['2 beers', '2 margaritas', '2 ipas', 'a light beer', '2 rum and cokes', '2 glasses of wine'].forEach(s => { const Q = fresh(), a = dr(s, Q); LS.add(Q, 'food', V.parse(s, Q, N).items[0].fields, { at: '2026-12-09T12:00' }); assert.deepStrictEqual(dr(s, Q), a, s + ', the second time'); assert.ok(a[0] > 90 && a[1] >= 1, s); });
  LS.saveItem(S, 'food', { name: 'Hazy ale beer', qty: 1, unit: 'can', kcal: 240 }); assert.deepStrictEqual(dr('2 hazy ale beers'), [480, 2]);
});

t('a count is that many, whatever the usual amount is', () => {
  const S = fresh(); LS.saveItem(S, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 400 });
  for (let i = 0; i < 6; i++) { const f = one('2 shakes', S).fields; assert.deepStrictEqual([f.qty, f.kcal], [2, 800], 'time ' + i); LS.add(S, 'food', f, { at: '2026-12-0' + (i + 1) + 'T12:00' }); }
  [['shake', 800], ['1 shake', 400], ['a shake', 400], ['half a shake', 200], ['one bottle of shake', 400], ['3 shakes', 1200]].forEach(([s, k]) => assert.strictEqual(one(s, S).fields.kcal, k, s));
});

t('scoops and slices are parts of a helping, so a count of the food is helpings', () => {
  const S = fresh(); LS.saveItem(S, 'food', { name: 'Shake', qty: 2, unit: 'scoops', kcal: 400 }); const k = s => { const f = one(s, S).fields; return [f.qty, f.kcal]; };
  const all = () => { assert.deepStrictEqual(k('a shake'), [2, 400]); assert.deepStrictEqual(k('half a shake'), [1, 200]); assert.deepStrictEqual(k('2 shakes'), [4, 800]); assert.deepStrictEqual(k('3 scoops of shake'), [3, 600]); };
  all(); for (let i = 0; i < 6; i++) { LS.add(S, 'food', one('2 shakes', S).fields, { at: '2026-12-0' + (i + 1) + 'T12:00' }); all(); } assert.deepStrictEqual(k('shake'), [4, 800]);
  const it = LS.items(S, 'food').filter(f => f.name === 'Shake')[0]; LS.saveItem(S, 'food', { id: it.id, qty: 3, kcal: 600 }); assert.deepStrictEqual(k('a shake'), [3, 600]); // edited since
});

t('one word of a saved food does not take over a plain food', () => {
  const D = Object.assign({}, N), go = (name, q) => { const S = fresh(); LS.saveItem(S, 'food', { name, qty: 1, unit: 'serving', kcal: 999 }); const r = V.parse(q, S, D); return r.items[0].fields.kcal === 999; };
  [['Banana bread', 'banana'], ['Apple and peanut butter', 'apple'], ['Apple and peanut butter', 'peanut butter'], ['Salmon, rice and broccoli', 'rice'], ['Chocolate chip cookie', 'chips'], ['Turkey sandwich', 'turkey']].forEach(([n, q]) => assert.strictEqual(go(n, q), false, q));
  [['Vanilla shake mix', 'vanilla shake'], ['Chicken burrito bowl', 'burrito'], ['Turkey sandwich', 'sandwich'], ['Protein shake', 'shake'], ['Oatmeal with berries', 'oatmeal'], ['Chocolate chip cookie', 'cookie'], ['Banana bread', 'banana bread']].forEach(([n, q]) => assert.strictEqual(go(n, q), true, q));
});

t('beer and light beer stay two drinks once saved', () => {
  const S = fresh(); ['beer', 'light beer'].forEach(s => LS.add(S, 'food', one(s, S).fields, { at: '2026-12-08T19:00' })); assert.strictEqual(one('light beer', S).fields.kcal, 100); assert.strictEqual(one('beer', S).fields.kcal, 150); assert.strictEqual(one('beer', S).label, 'Beer');
});

t('a number that could be calories or a time offers the other one', () => {
  const D = Object.assign({}, N, { now: '2026-12-09T14:10', day: '2026-12-09', hour: 14 }), S = fresh(), r = V.parse('steak 1200', S, D); assert.strictEqual(r.items[0].at.slice(11), '12:00'); assert.strictEqual(V.parse(r.either, S, D).items[0].fields.kcal, 1200);
  LS.saveItem(S, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 400 }); const q = V.parse('shake 700', S, D); assert.ok(/at 7:00|700 calories/.test(q.either)); assert.ok(!V.parse('burger 560', S, D).either); assert.ok(!V.parse('sandwich 450', S, D).either);
  assert.strictEqual(V.parse('oatmeal 7', S, D).items[0].at.slice(11), '07:00'); assert.strictEqual(one('tacos 3').fields.qty, 3); assert.strictEqual(one('eggs 2').fields.qty, 2);
});

t('zero sugar drinks, sizes of coffee, a whole pizza', () => {
  assert.strictEqual(one('coke zero').fields.mg, 46); assert.strictEqual(one('sprite zero').fields.kcal, 0); assert.strictEqual(one('monster ultra zero').fields.mg, 160); assert.strictEqual(one('sweet tea').fields.caffeine, 47);
  assert.strictEqual(one('large coffee').fields.mg, 190); assert.strictEqual(one('coffee').fields.mg, 95);
  ['a whole pizza', 'whole pizza', 'an entire pizza', 'ate a whole pizza', 'a full pizza'].forEach(s => assert.strictEqual(one(s).fields.qty, 8, s)); assert.strictEqual(one('pizza').fields.qty, 2);
});

t('only the plate that was shared is divided', () => {
  const q = s => V.parse(s, fresh(), N).items.map(x => x.fields.qty);
  assert.deepStrictEqual(q('i had a burger and split fries with my wife'), [1, .5]); assert.deepStrictEqual(q('split a burrito with my wife and a coke'), [.5, 1]); assert.deepStrictEqual(q('split a burrito and had a coke'), [.5, 1]);
  assert.deepStrictEqual(q('half of a pizza we split'), [4]); assert.deepStrictEqual(q('2 slices of pizza i split with my wife'), [2]); assert.deepStrictEqual(q('split pea soup'), [1]);
});

t('what is left off comes off', () => {
  const k = s => one(s).fields; assert.ok(k('burger no bun').kcal < k('burger').kcal - 100); assert.ok(k('salad without dressing').kcal < k('salad').kcal); assert.ok(/no dressing/.test(k('salad without dressing').name)); assert.ok(/no mayo/.test(k('no mayo turkey sandwich').name));
});

t('leftovers and "same as last night" are what was logged then', () => {
  const S = fresh(); LS.add(S, 'food', { name: 'Lasagna', meal: 'dinner', qty: 2, unit: 'pieces', kcal: 700 }, { at: '2026-12-08T18:30' });
  ['leftovers', 'same as last night', 'leftovers from last night'].forEach(s => { const x = one(s, S); assert.strictEqual(x.label, 'Lasagna', s); assert.strictEqual(x.fields.kcal, 700, s); assert.strictEqual(x.at, undefined, s); });
  LS.add(S, 'food', { name: 'Beer', meal: 'dinner', qty: 1, unit: 'can', kcal: 150, drinks: 1 }, { at: '2026-12-08T18:40' });
  assert.strictEqual(V.parse('leftovers', S, N).items.length, 1); assert.strictEqual(V.parse('same as last night', S, N).items[1].fields.drinks, 1); assert.deepStrictEqual([one('half the leftovers', S).fields.kcal, one('half the leftovers', S).fields.qty], [350, 1]);
  LS.add(S, 'food', { name: 'Wrap', meal: 'lunch', qty: 1, unit: 'wrap', kcal: 450 }, { at: '2026-12-08T12:30' }); ["same as yesterday's lunch", 'same lunch as yesterday'].forEach(s => assert.strictEqual(one(s, S).label, 'Wrap', s));
  assert.strictEqual(one('ate out no idea').fields.kcal, 900);
  assert.deepStrictEqual(V.parse('leftovers', fresh(), N).unknown.map(u => u.phrase), ['leftovers']);
});

console.log(n + ' voice tests passed');

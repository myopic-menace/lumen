/* Food amounts against the size a helping gives itself and USDA household weights; recipes, doses and missing values. */
'use strict';
const assert = require('assert'), J = '../assets/web/js/', FD = require(J + 'foods.js'), IG = require(J + 'ingredients.js'), MP = require(J + 'mealplan.js');
function kcal(q) { const a = FD.amount(q), f = FD.find(a.rest); assert.ok(f, q); const s = FD.share(f.x, a, a.rest); return s && f.x.kcal * s.f; }
const near = (q, want, pc) => { const k = kcal(q); assert.ok(k !== null && Math.abs(k - want) <= want * (pc || 4) / 100, q + ': ' + k + ', worked out ' + want); };
// USDA SR28, calories per 100 g times the weight, worked out by hand.
near('5 oz wine', 125); near('10 oz red wine', 250); near('100 ml wine', 85, 5); near('12 oz coke', 140); near('44 g chocolate bar', 235); near('2 chocolate bars', 470);
near('200 g rice', 260); near('8 oz rice', 295); near('6 oz chicken', 281); near('1 cup chicken', 231); near('1 cup yogurt', 208, 5); near('1 cup almonds', 828, 3); near('1 tbsp peanut butter', 94); near('2 cups rice', 410); near('100 g strawberries', 32, 5); near('8 oz milk', 120, 3);
// What can't be known stays unknown: a cup of something sold by the slice or by weight alone.
['1 cup pizza', '1 cup beef'].forEach(q => assert.strictEqual(kcal(q), null, q));
// A number USDA never measured is missing, not zero.
const cookie = FD.BASICS.find(x => x.name === 'Oatmeal raisin cookie'); assert.ok(cookie && cookie.fiber == null && cookie.sugar == null && cookie.kcal === 131);
assert.ok(FD.BASICS.every(x => x.sugar !== 0 || !/cookie|cake|syrup|sundae|bread\b/i.test(x.name)), 'sweets never say 0 g of sugar');
// A dose typed as an amount is one serving of its label; one counted in capsules multiplies it.
const dose = (d, u, n, a) => IG.dayTotals([{ type: 'supplement', name: 'x', dose: d, unit: u, ings: [{ n: n || 'Vitamin C', a: a || 500, u: 'mg' }] }]);
assert.strictEqual(dose(500, 'mg').list[0].total, 500); assert.strictEqual(dose(1000, 'IU').list[0].total, 500); assert.strictEqual(dose(2, 'capsules').list[0].total, 1000); assert.strictEqual(dose(3, 'gummies').nutr.vitC, 1500); assert.strictEqual(dose(2, 'grapes').list[0].total, 1000);
assert.deepStrictEqual(dose(1, 'capsule', 'Sodium hyaluronate', 100).nutr, {}); assert.deepStrictEqual(dose(1, 'capsule', 'Calcium pantothenate', 10).nutr, {}); assert.strictEqual(dose(1, 'tablet', 'Calcium citrate', 300).nutr.calcium, 300);
// The usual meal at a time is the middle one; of an even number, between the middle two.
assert.strictEqual(MP.usual([400, 500, 900, 1000].map(k => ({ min: 1080, kcal: k })), '18:00'), 700);
console.log('math-food: ok');

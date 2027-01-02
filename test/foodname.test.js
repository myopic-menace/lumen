/* Food names as they are drawn (foodname.js). Made-up lists. Run: node test/foodname.test.js */
'use strict';
const assert = require('assert'), F = require('../assets/web/js/foodname.js'); let n = 0;
const is = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
[['Huel Cookies & Cream Drink - Black Edition', 'Huel'], ['Huel Black Edition Ready-to-drink Strawberry Banana', 'Huel'], ['Huel Complete Nutrition Bar Chocolate Orange', 'Huel Bar'],
  ['Kirkland Signature Organic Creamy Peanut Butter', 'Peanut Butter'], ['Chobani Nonfat Greek Yogurt Vanilla 5.3 oz', 'Chobani Greek Yogurt'], ['Quest Nutrition Protein Bar Cookies & Cream', 'Quest Protein Bar'],
  ['Chicken, broilers or fryers, breast, meat only, cooked, roasted', 'Chicken breast'], ['Beef, ground, 80% lean meat / 20% fat, patty, cooked, broiled', 'Ground beef'], ['Milk, reduced fat, fluid, 2% milkfat, with added vitamin A', 'Milk'], ['Rice, white, long-grain, regular, cooked, enriched', 'White rice'],
  ['McDonald\'s Quarter Pounder with Cheese', 'McDonald\'s Quarter Pounder'], ['Chipotle Chicken Burrito Bowl', 'Chipotle Chicken Burrito Bowl'], ['Ben & Jerry\'s Chocolate Chip Cookie Dough Ice Cream', 'Ben & Jerry\'s Ice Cream'], ['Chocolate chip cookies, homemade', 'Chocolate chip cookies'],
  ['Egg, large', 'Egg'], ['Oats', 'Oats'], ['', '']].forEach(x => is(F.short(x[0]), x[1], x[0]));
// A name someone chose is theirs.
is(F.short({ name: 'The very long name I gave my breakfast shake', was: ['oats'] }), 'The very long name I gave my breakfast shake'); is(F.short({ name: 'Grandma’s slow cooked chili with beans', recipe: { yield: 4 } }), 'Grandma’s slow cooked chili with beans');
// No food ends up without a name, or longer than it was.
require('../assets/web/js/foods.js').BASICS.forEach(b => { const s = F.short(b); assert.ok(s && s.length <= Math.max(30, 0) && s.length <= b.name.length && !/_|undefined/.test(s), b.name + ' -> ' + s); }); n++;
// Two of one short name say what tells them apart, and only then.
const L = ['Huel Cookies & Cream Drink - Black Edition', 'Huel Black Edition Ready-to-drink Strawberry Banana', 'Huel Black Edition Ready-to-drink Strawberry Banana 500 ml', 'Oats'].map((name, i) => ({ id: 'f' + i, name }));
is(F.kind(L[0], L.slice(0, 2)), 'Cookies & Cream'); is(F.kind(L[1], L.slice(0, 2)), 'Strawberry Banana'); is(F.kind(L[0], [L[0], L[3]]), ''); is(F.whole(L[0], L), 'Huel, Cookies & Cream');
const k = L.slice(0, 3).map(x => F.kind(x, L)); is(new Set(k).size, 3, k.join(' | '));
// Amounts.
is(F.amount(1, 'serving (1 bottle (500 ml))'), [1, 'bottle']); is(F.amount(2, 'serving (1 bottle (500 ml))'), [2, 'bottle']); is(F.amount(1, 'serving (2 cookies (30 g))'), [2, 'cookie']); is(F.amount(1, 'serving (40 g)'), [40, 'g']); is(F.amount(100, 'g'), [100, 'g']);
is([F.one(1, 'serving (1 bottle (500 ml))'), F.one(2, 'bottle'), F.one(100, 'g'), F.one(2, 'eggs'), F.one(1, 'shake')], [true, false, false, false, true]);
// Supplements keep their name and strength, and lose the rest. Two alike stay whole.
is([F.pill('Example complex with one thing and another'), F.pill('Example acid (fish free), 90 softgels'), F.pill('Calcium with vitamin D'), F.pill('Example medicine 10 mg tablet')], ['Example complex', 'Example acid', 'Calcium with vitamin D', 'Example medicine 10 mg']);
const pair = [{ name: 'Example tablet' }, { name: 'Example capsules' }]; is(F.pill('Example tablet'), 'Example'); is(F.pill('Example tablet', pair), 'Example tablet'); is(F.pill('Cap'), 'Cap');
const two = [{ name: 'Example complex with one thing and another' }, { name: 'Example complex with something else' }]; is(F.pill(two[0].name, two), two[0].name);
is([F.short('Egg, large'), F.short('Toast, plain'), F.short('Milk, whole'), F.short('Chocolate peanut butter meal replacement shake')], ['Egg', 'Toast', 'Milk, whole', 'Chocolate peanut butter shake']);
console.log(n + ' food name checks passed');

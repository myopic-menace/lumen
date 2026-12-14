/* Lumen meal quality: what a meal and a day give you, without judging how the food was made.
   Nothing here rates foods as "whole" or "processed": a meal is read only by its numbers, and only by the numbers
   every food in it has. A fiber supplement counts as fiber; a protein shake counts as protein.
   day(): each meal and the day so far, layer by layer: energy, protein and fiber first; then carbs, fat, sugar,
   saturated fat and sodium; the vitamins and minerals stay in the existing nutrition panel.
   Fiber is flagged plainly when it runs low: under 3 g in a meal of 250 kcal or more, and for the day under half
   the target once the day is done (or after 6 PM), else said as "so far". Plain JS, no DOM. */
(function (root) {
  'use strict';
  var MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
  var MACROS = [['carbs', 'Carbs', 'g'], ['fat', 'Fat', 'g'], ['sugar', 'Sugar', 'g'], ['satFat', 'Saturated fat', 'g'], ['sodium', 'Sodium', 'mg']];
  var KEYS = ['kcal', 'protein', 'fiber'].concat(MACROS.map(function (m) { return m[0]; }));
  // Sum a list of food entries. A nutrient is known only when every food has it.
  function sum(list) {
    var out = { n: list.length };
    KEYS.forEach(function (k) {
      var have = list.filter(function (e) { return typeof e[k] === 'number' && isFinite(e[k]); });
      out[k] = have.length && have.length === list.length ? Math.round(have.reduce(function (a, e) { return a + e[k]; }, 0) * 10) / 10 : null;
      out[k + 'N'] = have.length;
    });
    return out;
  }
  function mealNotes(m) {
    var out = [];
    if (m.fiber !== null && m.kcal !== null && m.kcal >= 250 && m.fiber < 3) out.push({ k: 'lowFiber', text: 'Low fiber', tone: 'warn' });
    else if (m.fiber !== null && m.fiber >= 8) out.push({ k: 'fiber', text: 'Good fiber', tone: 'ok' });
    if (m.protein !== null && m.kcal !== null && m.kcal >= 300 && m.protein < 15) out.push({ k: 'lowProtein', text: 'Light on protein', tone: 'flat' });
    else if (m.protein !== null && m.protein >= 25) out.push({ k: 'protein', text: 'Protein ' + Math.round(m.protein) + ' g', tone: 'ok' });
    return out;
  }
  /* foods: the day's food entries. t: { fiber, protein } targets. done: the day is marked complete. late: it is after 6 PM. */
  function day(foods, t, done, late) {
    var meals = MEALS.map(function (k) {
      var L = foods.filter(function (e) { return (e.meal || 'snack') === k; });
      if (!L.length) return null;
      var s = sum(L); s.meal = k; s.notes = mealNotes(s); return s;
    }).filter(Boolean);
    var all = sum(foods), ft = t && t.fiber > 0 ? t.fiber : 30, pt = t && t.protein > 0 ? t.protein : null;
    var fiber = { g: all.fiber, known: all.fiberN, target: ft, final: !!done || !!late };
    if (all.fiber !== null) {
      fiber.pct = Math.round(100 * all.fiber / ft);
      fiber.low = fiber.final && all.fiber < ft * 0.5;
      fiber.text = fiber.low ? 'Low fiber today: ' + Math.round(all.fiber) + ' of ' + ft + ' g' : all.fiber >= ft ? 'Fiber target met: ' + Math.round(all.fiber) + ' g' : Math.round(all.fiber) + ' of ' + ft + ' g fiber' + (fiber.final ? '' : ' so far');
    } else if (all.fiberN) fiber.text = 'Fiber: ' + all.fiberN + ' of ' + all.n + ' foods have a value';
    return { meals: meals, total: all, fiber: fiber, protein: { g: all.protein, target: pt }, macros: MACROS.map(function (m) { return { k: m[0], label: m[1], unit: m[2], v: all[m[0]], known: all[m[0] + 'N'], of: all.n }; }) };
  }
  // Ways to get more fiber, said once and without rules about food quality.
  var FIBER_IDEAS = 'Beans and lentils, berries, oats, chia, whole-grain bread or pasta, vegetables, nuts, or a fiber supplement all count.';
  var api = { MEALS: MEALS, MACROS: MACROS, sum: sum, mealNotes: mealNotes, day: day, FIBER_IDEAS: FIBER_IDEAS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenMeals = api;
})(this);

/* Made-up people for the Longevity roadmap tests. None of these numbers are real. */
'use strict';
var BASE = { sd: 45, h: 6.7, dsd: 50, eff: 88, on: 23.6, bpm: 60, mod: 80, vig: 0, str: 20, steps: 6500 };
// n weeks around a base week, with a small steady wobble.
function weeks(o, n) {
  var a = [];
  for (var i = 0; i < n; i++) { var z = Math.sin(i * 2.4), b = Object.assign({}, BASE, o); a.push(Object.assign({ any: true, min: 0, sore: 0 }, b, { h: b.h + z * 0.08, mod: Math.max(0, Math.round(b.mod * (1 + z * 0.12))), bpm: b.bpm + z * 0.5 })); }
  return a;
}
// The same numbers every run.
function random(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
/* Anyone from unfit to very fit, 20 to 82, with and without a fitness test, some just ill or back from a trip. */
function person(R, needed) {
  var U = function (a, b) { return a + (b - a) * R(); }, pick = function (a) { return a[Math.floor(R() * a.length)]; }, lvl = R(), q = function (a, b) { return a + (b - a) * Math.min(1, Math.max(0, lvl + U(-0.45, 0.45))); };
  var who = { age: Math.round(U(20, 82)), sex: pick(['m', 'f']), okHard: pick([true, true, null, false]) }, noSteps = R() < 0.1;
  var w = weeks({ sd: q(105, 12), h: q(5, 8), dsd: q(95, 18), eff: q(76, 94), on: U(21.5, 25.5), bpm: q(74, 46), mod: Math.max(0, q(-60, 330)), vig: Math.max(0, q(-60, 85)), str: Math.max(0, q(-30, 110)), steps: q(1800, 12500) }, Math.floor(U(1, 14)));
  if (R() < 0.45) { who.vo2 = needed(50, who.age, who.sex) * q(0.7, 1.45); who.vo2wk = Math.floor(U(0, 70)); }
  if (R() < 0.5) who.push = Math.round(Math.max(0, q(-5, 45)));
  if (noSteps) w.forEach(function (x) { x.steps = null; });
  if (R() < 0.08) w[w.length - 1].sick = true; if (R() < 0.05) w[w.length - 1].away = true;
  return { who: who, weeks: w, sickNow: R() < 0.04 };
}
module.exports = { weeks: weeks, random: random, person: person, BASE: BASE };

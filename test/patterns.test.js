/* 0.133.6: Trends pairs each day with the nearest free day on the other side without sorting them again for every day.
   The pairs, and so every number in Patterns, must be the ones the sorting gave. */
'use strict';
var assert = require('assert'), OP = require('../assets/web/js/optimize.js'), SC = require('../assets/web/js/score.js');
var seed = 11, R = function () { return (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; };
// The old way: the days left are sorted by distance for each day, and the first is taken when it is within three weeks.
function pairs(a, b) {
  var out = []; b = b.slice();
  a.forEach(function (x) {
    if (!b.length) return;
    b.sort(function (u, v) { return Math.abs(u.i - x.i) - Math.abs(v.i - x.i); });
    if (Math.abs(b[0].i - x.i) <= 21) out.push([x.v, b.shift().v]);
  });
  return out;
}
var checked = 0;
for (var t = 0; t < 300; t++) {
  var rows = [], n = 20 + Math.floor(R() * 100), many = R();
  for (var i = 0; i < n; i++) rows.push({ d: SC.addDays('2026-01-01', i), data: R() < .8 ? { Sleep: { v: Math.round(R() * 200), unit: 'min', source: 'ring' } } : {}, factors: R() < .9 ? { Alcohol: +(R() < many) } : {}, assumedTags: [], bedSource: 'ring', context: 'home', issue: false });
  var half = (n - 1) / 2, B = {};
  rows.slice(0, -1).forEach(function (r, i) {
    var next = rows[i + 1].data.Sleep, f = r.factors.Alcohol; if (f === undefined || !next) return;
    var day = new Date(r.d + 'T12:00Z').getUTCDay(), key = (day % 6 === 0) + '|' + (i < half);
    (B[key] = B[key] || { a: [], b: [] })[f ? 'a' : 'b'].push({ i: i, v: next.v });
  });
  var want = Object.keys(B).reduce(function (o, k) { return o.concat(pairs(B[k].a, B[k].b)); }, []);
  var item = OP.patterns(rows).filter(function (x) { return x.name === 'Alcohol'; })[0], got = item && item.results[0];
  if (!got) continue;
  var mean = function (k) { return want.reduce(function (s, p) { return s + p[k]; }, 0) / want.length; };
  assert.strictEqual(got.n, want.length); assert(Math.abs(got.a - mean(0)) < .051 && Math.abs(got.b - mean(1)) < .051, 'the same pairs in try ' + t); checked++;
}
assert(checked > 150, 'enough tries had pairs: ' + checked);
// Many things looked at, nothing to find: luck must hardly ever get a line, and a real difference must still get one.
function life(real) {
  var g = function () { return Math.sqrt(-2 * Math.log(R() || .5)) * Math.cos(2 * Math.PI * R()); }, rows = [], was = 0;
  var F = ['Dinner', 'Last caffeine', 'First food', 'Tag · sauna', 'Tag · reading', 'Alcohol'], M = ['Sleep', 'HRV', 'Readiness', 'Steps', 'Breathing', 'energy', 'Overnight heart rate', 'Efficiency', 'Sleep midpoint', 'Sleep score'];
  for (var i = 0; i < 91; i++) {
    var data = {}, factors = {};
    M.forEach(function (m) { data[m] = { v: 50 + 5 * g() - (real && was && m === 'HRV' ? 7 : 0), unit: 'x', source: 'ring' }; });
    F.forEach(function (f) { factors[f] = /^Tag|Alc/.test(f) ? +(R() < .45) : 1140 + 40 * g(); }); factors['Last food'] = factors.Dinner; factors['Dinner to bed'] = 200 + 40 * g(); was = factors.Alcohol;
    rows.push({ d: SC.addDays('2026-01-01', i), data: data, factors: factors, context: '' });
  }
  return OP.patterns(rows);
}
var luck = 0, lead = 0, seen = 0, N = 60;
for (var k = 0; k < N; k++) {
  var none = life(false); if (none.some(function (x) { return x.results.some(function (r) { return r.repeated; }); })) luck++;
  if (OP.highlight(none, [])) lead++;
  if (life(true).find(function (x) { return x.name === 'Alcohol'; }).results.find(function (r) { return r.metric === 'HRV'; }).repeated) seen++;
  assert(!none.find(function (x) { return x.name === 'Dinner to bed'; }).results.some(function (r) { return /^Sleep/.test(r.metric); }), 'a gap to bedtime says nothing about sleep length or timing');
}
assert(luck <= N * .15, 'luck is named too often: ' + luck); assert(lead <= N * .05, 'luck leads the page: ' + lead); assert(seen >= N * .85, 'a real 7 is missed: ' + seen);
console.log('patterns.test.js: ' + checked + ' comparisons pair the same days as before');

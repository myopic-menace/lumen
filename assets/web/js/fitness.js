/* Lumen fitness check: cardio fitness from a timed run or a shuttle test, and the strength marks kept beside it
   (docs/LONGEVITY-ROADMAP.md). The walk test belongs to the VO2 max estimate, not here. Plain JS, no DOM. */
(function (root) {
  'use strict';
  // Shuttles in each level of the 20 m shuttle run, levels 1 to 15 (HAMR chart).
  var PER = [7, 8, 8, 9, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 13];
  function r1(v) { return Math.round(v * 10) / 10; }
  /* Each returns mL/kg/min as measured where it was run, or null when the numbers can't be right.
     1.5 miles: 483 / minutes + 3.5 (the American College of Sports Medicine's running equation over that distance).
     2 miles: 99.7 - 3.35 x minutes for men, 72.9 - 1.77 x minutes for women (Mello et al., 1984), from runs of about
     10 to 19 minutes for men; slower than 22 is outside what it was made from, so it gives nothing.
     Shuttle: 6 x top speed - 27.4, with level 1 at 8.5 km/h and 0.5 more each level. That is the equation of Léger et al.,
     1988 (31.025 + 3.238 V - 3.248 A + 0.1536 A V) with the age held at 18, as they say to do for adults. It read 24.4
     here until 0.133, which was 3 too high at every level. */
  function run15(min) { return min >= 7 && min <= 30 ? r1(483 / min + 3.5) : null; }
  function run2(min, sex) { return !(min >= 9.5 && min <= 22) ? null : sex === 'm' ? r1(99.7 - 3.35 * min) : sex === 'f' ? r1(72.9 - 1.77 * min) : null; }
  function level(shuttles) { var n = shuttles, i = 0; while (i < PER.length && n >= PER[i]) n -= PER[i++]; return i; }
  function shuttle(total) { var L = level(total); return L >= 1 && total <= 155 ? r1(6 * (8 + 0.5 * L) - 27.4) : null; }
  // "12:45", "12.45" is not a time: a dot is read as part of a minute. Minutes, or null.
  function minutes(t) {
    var m = /^\s*(\d{1,2}):([0-5]\d)\s*$/.exec(String(t || '')); if (m) return +m[1] + m[2] / 60;
    m = /^\s*(\d{1,2}(?:\.\d+)?)\s*$/.exec(String(t || '')); return m ? +m[1] : null;
  }
  // A hold in seconds: "1:15", a bare number under 10 as minutes ("2"), and from 10 up as seconds ("120").
  function hold(t) {
    var s = String(t || '').trim(); if (s.indexOf(':') >= 0) { var m = minutes(s); return m === null ? null : m * 60; }
    return /^\d+(?:\.\d+)?$/.test(s) ? (+s < 10 ? +s * 60 : +s) : null;
  }
  var TESTS = { run15: '1.5 mile run', run2: '2 mile run', shuttle: '20 m shuttle run' };
  // The strength marks. Push-ups count in Longevity (longevity.js strength); the rest never change a score. Names match OP.measures.
  var MARKS = [['push', 'Push-ups in one set', 'reps', 'Push-ups in one set', 0, 200], ['plank', 'Plank hold', 'sec', 'Plank', 5, 1800],
    ['leg', 'Leg press · 8 reps', 'lb', 'Leg press, 8 reps', 5, 1500], ['chest', 'Chest press · 8 reps', 'lb', 'Chest press, 8 reps', 5, 800], ['lat', 'Lat pulldown · 8 reps', 'lb', 'Lat pulldown, 8 reps', 5, 600], ['row', 'Seated row · 8 reps', 'lb', 'Seated row, 8 reps', 5, 600]];
  // A set of 1 to 20 reps as the weight for 8 (Epley: a rep is worth a thirtieth of the best single). Null outside that.
  function eight(w, reps) { return !(w > 0 && reps >= 1 && reps <= 20) ? null : reps === 8 ? w : w * (30 + reps) / 38; }
  // A logged mark in `unit`, or 0 when it isn't one: a weight typed in kilograms counts in pounds too.
  function markOf(e, unit) { return e.unit === unit ? +e.value : unit === 'lb' && e.unit === 'kg' ? Math.round(e.value * 22.0462) / 10 : 0; }
  /* First and newest of each mark, oldest entry first. entries: metric entries. */
  function marks(entries) {
    return MARKS.map(function (m) {
      var L = entries.filter(function (e) { return !e.del && e.name === m[1] && (markOf(e, m[2]) > 0 || m[0] === 'push' && e.unit === 'reps' && +e.value === 0); }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
      return { k: m[0], name: m[3], unit: m[2], n: L.length, all: L.map(function (e) { return { v: markOf(e, m[2]), day: e.day }; }), first: L.length ? { v: markOf(L[0], m[2]), day: L[0].day } : null, last: L.length ? { v: markOf(L[L.length - 1], m[2]), day: L[L.length - 1].day, from: L[L.length - 1].method || '' } : null };
    });
  }
  var api = { run15: run15, run2: run2, shuttle: shuttle, level: level, minutes: minutes, hold: hold, TESTS: TESTS, MARKS: MARKS, marks: marks, markOf: markOf, eight: eight };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenFitness = api;
})(this);

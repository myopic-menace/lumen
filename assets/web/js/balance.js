/* Lumen balance and mobility (docs/BALANCE.md): five short moves after the gym, a swap for each move that a sore spot
   gets in the way of, and a one-leg stand timed once a month. Plain JS, no DOM, so Node tests can run it.

   moves(sore) -> the five to do, [{ k, name, how, secs } | { k, name, how, n, unit }], with `for` naming the sore spot a
     swapped one stands in for. sore: the morning check-in's list, of 'back', 'legs', 'arms'.
   start(m), tick(run, ms) -> the hold timer, with five seconds to switch sides (wait). It moves on by at most TICK at a time, so a phone that slept or an app
     that was left never counts time nobody was holding for.
   tests(metrics) -> [{ day, left, right }], oldest first. due(tests, today) -> whether this month's is still to do.
   average(age) -> seconds, or null without an age. trend(tests) -> the weaker leg's best on each day. */
(function (root) {
  'use strict';
  var TAG = 'Balance and mobility', CAP = 45, EVERY = 30, TICK = 1500, SWITCH = 5000, TRIES = 3, WEEK = 3;
  var NAMES = { left: 'One-leg stand, left', right: 'One-leg stand, right' };
  var MOVES = [
    { k: 'stand', name: 'One-leg stand', how: 'Near a wall. Look at one spot.', secs: 30 },
    { k: 'walk', name: 'Heel-to-toe walk', how: 'Each heel touches the other toes. Go there and back.', n: 10, unit: 'steps each way' },
    { k: 'ankle', name: 'Ankle rocks', how: 'Knee over toes, heel stays down.', n: 10, unit: 'each side' },
    { k: 'hip', name: 'Hip stretch', how: 'One knee down, lean forward slowly.', secs: 30 },
    { k: 'turn', name: 'Upper back turn', how: 'On your side, open the top arm.', n: 6, unit: 'each side' }
  ];
  // What stands in, by the sore spot. The first spot listed that has a swap for the move decides.
  var SWAPS = {
    legs: { ankle: { k: 'calf', name: 'Calf raise', how: 'Hold the wall. Up and down slowly, only as high as feels easy.', n: 10, unit: 'slow ones' },
      hip: { k: 'hipup', name: 'Standing hip stretch', how: 'Short step back, squeeze that side’s glute. No kneeling.', secs: 30 } },
    back: { turn: { k: 'tilt', name: 'Pelvic tilt', how: 'On your back, knees bent. Gently press your low back down.', n: 10, unit: 'slow ones' } },
    arms: { turn: { k: 'drop', name: 'Knee drops', how: 'On your back, knees bent. Let both knees fall to one side.', n: 6, unit: 'each side' } }
  };
  function moves(sore) {
    var at = (Array.isArray(sore) ? sore : []).filter(function (s) { return SWAPS[s]; }).sort(function (a, b) { return a === 'back' ? -1 : b === 'back' ? 1 : 0; });
    return MOVES.map(function (m) { var s = at.filter(function (x) { return SWAPS[x][m.k]; })[0]; return s ? Object.assign({ for: s, was: m.name }, SWAPS[s][m.k]) : m; });
  }
  function start(m) { return { left: m.secs * 1000, secs: m.secs, side: 'left', wait: 0, done: false }; }
  function tick(r, ms) {
    if (r.done) return r; ms = Math.max(0, Math.min(ms, TICK)); if (r.wait > 0) { r.wait = Math.max(0, r.wait - ms); return r; }
    r.left -= ms; if (r.left > 0) return r;
    if (r.side === 'left') { r.side = 'right'; r.left = r.secs * 1000; r.wait = SWITCH; } else { r.done = true; r.left = 0; }
    return r;
  }
  function gap(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
  // A day with only one leg on file (the other deleted) says nothing about both.
  function tests(metrics) {
    var by = {};
    (metrics || []).forEach(function (e) {
      if (e.del || e.unit !== 'sec' || !(+e.value > 0)) return; var s = e.name === NAMES.left ? 'left' : e.name === NAMES.right ? 'right' : null; if (!s) return;
      var o = by[e.day] = by[e.day] || { day: e.day }; o[s] = Math.max(o[s] || 0, Math.min(CAP, +e.value));
    });
    return Object.keys(by).sort().map(function (d) { return by[d]; }).filter(function (o) { return o.left && o.right; });
  }
  function due(T, today) { var t = T[T.length - 1]; return !t || gap(t.day, today) >= EVERY; }
  /* Best of three, eyes open, stopping at 45 seconds: Springer et al., 2007, men and women together. */
  function average(age) { return !(age >= 18) ? null : age < 40 ? 44.7 : age < 50 ? 41.9 : age < 60 ? 41.2 : age < 70 ? 32.1 : age < 80 ? 21.5 : 9.4; }
  function averageSay(age) {
    var a = average(age); if (a === null) return '';
    return age < 40 ? 'Under 40, the average is about 45 seconds, where the test stops.' : 'The average ' + (age < 80 ? 'in your ' + Math.floor(age / 10) + '0s' : 'from 80') + ' is about ' + Math.round(a) + ' seconds.';
  }
  // From 50, under 10 seconds is linked with worse health later on (Araujo et al., 2022), so it is worth a doctor's look.
  function low(t, age) { return age >= 50 && !!t && Math.min(t.left, t.right) < 10; }
  function trend(T) { return T.map(function (t) { return { day: t.day, v: Math.min(t.left, t.right) }; }); }
  var api = { TAG: TAG, CAP: CAP, TRIES: TRIES, WEEK: WEEK, EVERY: EVERY, NAMES: NAMES, MOVES: MOVES, SWAPS: SWAPS, moves: moves, start: start, tick: tick, tests: tests, due: due, average: average, averageSay: averageSay, low: low, trend: trend };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenBalance = api;
})(this);

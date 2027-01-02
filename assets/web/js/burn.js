/* Lumen: active calories for workouts the ring's motion misses. The ring works out effort from how the hand moves, so a
   stair machine with hands on the rails, cycling or lifting looks almost like sitting still. For each logged workout this
   estimates what it took and adds only what the ring did not already count in those minutes, so nothing counts twice.

   What a workout took, best evidence first:
   1. Calories typed or imported with it.
   2. Heart rate, when the session has trusted readings (zones.js sessionFor): the share of heart rate reserve used is
      close to the share of oxygen uptake reserve used (Swain, ACSM), and oxygen uptake gives calories. Not for lifting,
      where heart rate runs well ahead of the work done.
   3. The kind of workout, its minutes and how hard it felt, from the 2024 Compendium of Physical Activities. No effort
      given counts as moderate.
   Walking and running swing the arm, so without heart rate the ring's own figure stands unless it saw almost nothing.

   All of it is an estimate, and net of resting, the same as the ring's figure. Days whose calories come from another
   app are left alone. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var KEEP = 21;      // days the 5-minute calories are kept, so a workout logged late still counts
  var SET_MIN = 3;    // minutes a set takes with its rest, as in autowalk.js
  var GAP = 45;       // minutes between exercises that still make one lifting session

  // MET at easy, moderate and hard effort. foot: the ring measures it well by itself.
  var KINDS = [
    [/stair|step ?mill|step machine|climb/i, [6, 8, 9.3]],
    [/run|jog|sprint/i, [7, 9, 11], true],
    [/hik|ruck/i, [4.5, 5.5, 7], true],
    [/walk|treadmill/i, [2.8, 3.8, 4.8], true],
    [/cycl|bik|spin|peloton/i, [4.5, 6.8, 8.8]],
    [/row|erg\b/i, [3.5, 5, 7.3]],
    [/ellip|cross ?train/i, [4, 5, 9]],
    [/swim/i, [4.8, 5.8, 9.8]],
    [/yoga|stretch|pilates|mobility/i, [2, 2.8, 4]],
    [/lift|weight|strength|resistance/i, [3, 3.5, 6]]
  ];
  var OTHER = [3, 4.5, 6.5], LIFT = [3, 3.5, 6];
  function kindOf(name) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0].test(name || '')) return { met: KINDS[i][1], foot: !!KINDS[i][2], lift: KINDS[i][1] === KINDS[9][1] }; return { met: OTHER }; }
  function effortMet(m, effort) { return effort > 0 ? (effort <= 4 ? m[0] : effort <= 7 ? m[1] : m[2]) : m[1]; }

  var SCD = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null); // the same answer by arithmetic
  var addDays = SCD && SCD.addDays || function (day, n) { var t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  function minOf(at) { var m = /T(\d\d):(\d\d)/.exec(at || ''); return m ? +m[1] * 60 + +m[2] : null; }

  // What the ring counted from minute a to b of a day; either end can run past midnight.
  function ringKcal(days, day, a, b) {
    var sum = 0;
    [-1, 0, 1].forEach(function (k) {
      var r = days[addDays(day, k)], off = k * 1440;
      if (!r || !Array.isArray(r.burn5)) return;
      r.burn5.forEach(function (x) { var s = x[0] + off, over = Math.min(b, s + 5) - Math.max(a, s); if (over > 0) sum += x[1] * over / 5; });
    });
    return sum;
  }

  /* Net calories from heart rate bands { bpm: seconds }, spread over the whole session. ctx: { kg, rest (awake), max, vo2 }.
     null when the readings cover under half the session or something needed is not known. */
  function fromHeart(rec, min, ctx) {
    if (!rec || !rec.bins || !(ctx.rest > 0) || !(ctx.max > ctx.rest + 20) || !(ctx.vo2 > 10)) return null;
    var secs = 0, vo2 = 0;
    Object.keys(rec.bins).forEach(function (b) {
      var s = +rec.bins[b]; if (!(s > 0)) return;
      var share = Math.max(0, Math.min(1, (+b + 2 - ctx.rest) / (ctx.max - ctx.rest))); // a band holds beats b to b + 4
      secs += s; vo2 += s * share * (ctx.vo2 - 3.5);
    });
    if (secs < min * 30) return null;
    return vo2 / secs * ctx.kg / 1000 * 5 * min; // 5 kcal for each litre of oxygen
  }

  /* The log's workouts by the calendar day they started on, in the log's own order. run() reads three weeks of days on
     every save: looking through the whole log for each of them was the slowest part of saving once the log held a year. */
  function byDate(S) {
    var by = {};
    (S.log || []).forEach(function (e) {
      if (!e || e.del || e.type !== 'strength' && e.type !== 'cardio' && e.type !== 'workout') return;
      var d = String(e.at).slice(0, 10); (by[d] = by[d] || []).push(e);
    });
    return by;
  }
  // The day's workouts: [{ day, from, min, kcal, foot, exact }]. exact: `from` is known to be the start.
  // by: byDate(S) when the caller already has it.
  function sessions(S, day, ctx, by) {
    var out = [], lifts = [];
    (by ? by[day] || [] : S.log || []).forEach(function (e) {
      if (!e || e.del || String(e.at).slice(0, 10) !== day) return;
      var t = minOf(e.at); if (t === null) return;
      if (e.type === 'strength') { lifts.push({ t: t, sets: (e.sets || []).length || 1, effort: e.effort }); return; }
      if (e.type !== 'cardio' && e.type !== 'workout' || !(e.min > 0)) return;
      if (e.src === 'ring') return; // measured by the ring in the first place
      var k = kindOf(e.activity || e.name), hit = k.lift || !ctx.session ? null : ctx.session(e), heart = hit ? fromHeart(hit.rec, hit.rec.min, ctx) : null;
      var top = ctx.vo2 > 10 ? Math.max(3, ctx.vo2 / 3.5 * 0.85) : Infinity; // nobody holds more than their own ceiling
      var w = { day: day, from: t, min: +e.min, exact: e.src === 'hc' || e.timed > 0 };
      if (e.kcal > 0) w.kcal = +e.kcal;
      else if (heart !== null) { w.kcal = heart * w.min / hit.rec.min; w.exact = true; if (!(e.hr && hit.id === e.hr) && String(hit.rec.at).slice(0, 10) === day) w.from = minOf(hit.rec.at); }
      else { w.kcal = (Math.min(top, effortMet(k.met, e.effort)) - 1) * ctx.kg * w.min / 60; w.foot = !!k.foot; }
      out.push(w);
    });
    lifts.sort(function (a, b) { return a.t - b.t; });
    var cur = null;
    lifts.forEach(function (x) {
      if (!cur || x.t > cur.from + cur.min + GAP) { cur = { day: day, from: x.t, min: 0, met: 0, exact: true }; out.push(cur); }
      cur.min += x.sets * SET_MIN; cur.met += effortMet(LIFT, x.effort) * x.sets * SET_MIN;
    });
    out.forEach(function (w) { if (w.met) { w.kcal = (w.met / w.min - 1) * ctx.kg * w.min / 60; delete w.met; } });
    return out;
  }

  // Calories to add to the ring's figure for a day.
  function extra(S, day, ctx, by) {
    var claimed = [], sum = 0;
    sessions(S, day, ctx, by).sort(function (a, b) { return b.kcal - a.kcal; }).forEach(function (w) {
      // A typed time can be the start or the end. The reading in which the ring saw more is the careful one.
      if (!w.exact && ringKcal(S.days, day, w.from - w.min, w.from) > ringKcal(S.days, day, w.from, w.from + w.min)) w.from -= w.min;
      var seen = ringKcal(S.days, day, w.from, w.from + w.min), free = 0;
      for (var m = 0; m < w.min; m++) { var at = w.from + m; if (!claimed[at + 1440]) { free++; claimed[at + 1440] = 1; } } // the same minutes logged twice count once
      if (w.foot && seen >= w.kcal * 0.4) return;
      sum += Math.max(0, w.kcal - seen) * free / w.min;
    });
    return sum;
  }

  /* Bring activeCal up to date for the last three weeks. ctx: { kg, rest, max, vo2, session(entry) -> { rec } or null }.
     Returns how many days changed. */
  function run(S, ctx, today) {
    var n = 0, from = addDays(today, -KEEP), by = null;
    if (S.sample || !S.days || !(ctx.kg > 0)) return 0;
    Object.keys(S.days).forEach(function (d) {
      var r = S.days[d]; if (!r || r.activeCalRing === undefined) return;
      if (d < from) { delete r.burn5; return; }
      if (r.activeCalSource !== 'ring') return;
      var add = Math.round(extra(S, d, ctx, by || (by = byDate(S)))), v = r.activeCalRing + add;
      if (add) r.activeCalLogged = add; else delete r.activeCalLogged;
      if (r.activeCal !== v) { r.activeCal = v; n++; }
    });
    return n;
  }

  var api = { run: run, extra: extra, sessions: sessions, ringKcal: ringKcal, fromHeart: fromHeart, kindOf: kindOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenBurn = api;
})(this);

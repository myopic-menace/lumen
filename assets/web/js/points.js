/* Lumen points (docs/TRENDS.md): where the points in each score went over a week.
   A score is a weighted average of its parts (score.js, combine). So each part has a share of the 100 points, and it
   earns part of that share every day. This file only does that arithmetic: what each part could earn, what it did
   earn, and which one costs the most. It never decides what caused it.
   A part marked off (temperature and breathing in Readiness) has no share: what it earns is 0 at best and below it
   otherwise, so the sums still come out right.
   Plain JS, no DOM. A part with no reading that day has no share that day, and the others split the 100 points,
   the same way combine() does. A day with no score is left out, never counted as zero. */
(function (root) {
  'use strict';
  var MIN_DAYS = 4, MIN_POINTS = 3;
  // Parts nobody can act on directly, or that another score already covers. They still show in the score's own list.
  var SKIP = { 'Last night\'s sleep': 1, 'Body temperature': 1, 'Breathing rate': 1 };

  function num(v) { return typeof v === 'number' && isFinite(v); }
  /* One day. x: { score, parts: [{ k, w, score, v }] } from score.js. Returns null when the day has no score.
     cap: points the score lost to a ceiling rather than to a part (a night stops 25 points above its length).
     est: the part of cap that is the limit on an estimated night, which no longer sleep lifts. */
  function day(x) {
    if (!x || !num(x.score)) return null;
    var on = x.parts.filter(function (p) { return num(p.score); }), W = on.reduce(function (t, p) { return t + (p.off ? 0 : p.w); }, 0);
    if (!W) return null;
    var out = x.parts.map(function (p) { var has = num(p.score); return { k: p.k, v: p.v, has: has, off: p.off ? p.w : 0, share: has && !p.off ? p.w / W * 100 : 0, got: !has ? 0 : p.off ? p.w * (p.score - 100) / 100 : p.w * p.score / W }; });
    // A score stops at 0, so what is taken off can't be more than what was earned.
    var add = function (off) { return out.reduce(function (t, p) { return t + (!!p.off === off ? p.got : 0); }, 0); }, up = add(false), down = add(true);
    if (up + down < 0) out.forEach(function (p) { if (p.off) p.got *= up / -down; });
    var sum = Math.max(0, up + down);
    return { score: x.score, parts: out, cap: sum - x.score > 0.5 + 1e-9 ? sum - x.score : 0, est: num(x.held) ? Math.min(x.held, sum) - x.score : 0 };
  }
  /* Several days averaged, oldest first. Every scored day counts the same, so the parts still add up to the average
     score plus the ceiling. n: scored days; parts: in the score's own order, each with the days it had a reading. */
  function week(list) {
    var D = (list || []).map(day).filter(Boolean), n = D.length, by = {}, order = [];
    D.forEach(function (d) {
      d.parts.forEach(function (p) {
        var b = by[p.k]; if (!b) { b = by[p.k] = { k: p.k, off: p.off, share: 0, got: 0, n: 0, last: null }; order.push(p.k); }
        b.share += p.share / n; b.got += p.got / n; if (p.has) { b.n++; b.last = p.v; }
      });
    });
    return { n: n, score: n ? D.reduce(function (t, d) { return t + d.score; }, 0) / n : null, cap: n ? D.reduce(function (t, d) { return t + d.cap; }, 0) / n : 0, est: n ? D.reduce(function (t, d) { return t + d.est; }, 0) / n : 0,
      parts: order.map(function (k) { var b = by[k]; b.miss = b.share - b.got; return b; }) };
  }
  /* What to work on in one score: the part missing the most, among the ones a person can act on. The ceiling on a
     short night is lifted by sleeping longer, so it counts toward Total sleep. Null when too few days are scored or
     nothing costs MIN_POINTS. ok(k): false leaves a part out. */
  function pick(w, ok) {
    if (!w || w.n < MIN_DAYS) return null;
    var c = w.parts.filter(function (p) { return p.n && !SKIP[p.k] && (!ok || ok(p.k)); }).map(function (p) { return { k: p.k, gain: p.miss + (p.k === 'Total sleep' ? Math.max(0, w.cap - (w.est || 0)) : 0), part: p }; })
      .sort(function (a, b) { return b.gain - a.gain; })[0];
    return c && c.gain >= MIN_POINTS ? c : null;
  }
  // Whole numbers that still add up to the rounded total: the largest leftovers are rounded up first.
  function whole(values) {
    var want = Math.round(values.reduce(function (t, v) { return t + v; }, 0)), out = values.map(Math.floor), left = want - out.reduce(function (t, v) { return t + v; }, 0);
    values.map(function (v, i) { return [v - Math.floor(v), i]; }).sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; }).slice(0, Math.max(0, left)).forEach(function (x) { out[x[1]]++; });
    return out;
  }
  /* Two groups of days for one measure, the better one first, or null. Both sides need MIN_SIDE days, the first has to
     be higher, and the gap has to be more than twice what chance gives groups this size. */
  var MIN_SIDE = 6;
  function groups(on, off) {
    if (on.length < MIN_SIDE || off.length < MIN_SIDE) return null;
    var mean = function (a) { return a.reduce(function (t, v) { return t + v; }, 0) / a.length; };
    var vr = function (a, m) { return a.reduce(function (t, v) { return t + (v - m) * (v - m); }, 0) / (a.length - 1); };
    var a = mean(on), b = mean(off), se = Math.sqrt(vr(on, a) / on.length + vr(off, b) / off.length);
    return a - b > 2 * se && a > b ? { on: a, off: b, nOn: on.length, nOff: off.length } : null;
  }
  var api = { MIN_DAYS: MIN_DAYS, MIN_POINTS: MIN_POINTS, MIN_SIDE: MIN_SIDE, day: day, week: week, pick: pick, whole: whole, groups: groups };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenPoints = api;
})(this);

/* Lumen cardio fitness from walking: a VO2 max estimate from GPS distance and the ring's heart rate, either quietly
   from walks and runs started in Lumen or from a timed walk. Plain JS, no DOM.

   Altitude is allowed for once. A walk costs the same oxygen at any altitude, but the most a person can take in falls
   with it, so the same walk takes a larger share of their heart rate range higher up. That means:
   - sharing the walk's cost out over the heart rate range (cost, spans) gives the VO2 max at the altitude of the walk;
     dividing by 1 - vo2Drop gives the sea-level figure.
   - the one-mile equation comes from people near sea level and barely reacts to that extra heart rate, so the heart rate
     is first put back to what the same walk would have taken at sea level, and the equation then gives the sea-level figure.
   Every result keeps the sea-level figure. What it reads at home is worked out from that when it is shown.

   All of it is an estimate. Published checks of this kind of estimate put it within about 5 mL/kg/min of a lab test for
   two people in three; the ranges here are no narrower than that. */
(function (root) {
  'use strict';
  var AL = typeof module === 'object' && module.exports ? require('./altitude.js') : root.LumenAltitude;
  var MILE = 1609.344, KEEP = 120, NEED = 5, DAYS = 60, USE = 8;
  var ASLEEP = 1.2; // awake resting heart rate over the lowest asleep, as in altitude.js
  var SPAN = 180000, SETTLE = 180000, LAG = 20000; // heart rate takes a few minutes to settle, then trails pace a little
  var PLUS = { mile: 5, timed: 6, six: 7, quiet: 6 }, KLINE = [30, 69];

  function r1(x) { return Math.round(x * 10) / 10; }
  function mean(a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; }
  function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function restAwake(low) { return low > 0 ? low * ASLEEP : null; }

  /* Oxygen cost in mL/kg/min at v metres per minute on a gentle slope (grade as a fraction). Walking: Looney et al. 2019
     (1.44 + 1.94 S^0.43 + 0.24 S^4 W/kg, for under 2 m/s), which holds at brisk speeds where the older ACSM line reads
     low. Running and both slopes: ACSM. Between a fast walk and a slow run neither fits, so there is no answer. */
  function cost(v, grade) {
    var g = grade || 0, s = v / 60;
    if (s >= 0.9 && s < 2) return (1.44 + 1.94 * Math.pow(s, 0.43) + 0.24 * Math.pow(s, 4)) * 60 / 20.9 + 1.8 * v * g;
    if (v >= 134 && v <= 350) return 3.5 + 0.2 * v + 0.9 * v * g;
    return null;
  }
  // fix: [[ms, metres so far, height in metres or null]], in time order. A value at a moment, between two fixes.
  function at(fix, t, i) {
    if (!fix.length || t < fix[0][0] || t > fix[fix.length - 1][0]) return null;
    for (var j = 1; j < fix.length; j++) if (fix[j][0] >= t) {
      var a = fix[j - 1], b = fix[j]; if (a[i] === null || b[i] === null || a[i] === undefined || b[i] === undefined) return null;
      return b[0] === a[0] ? b[i] : a[i] + (b[i] - a[i]) * (t - a[0]) / (b[0] - a[0]);
    }
    return fix[0][i];
  }
  // Height averaged over 20 seconds: one reading alone is too noisy for a slope.
  function height(fix, t) { var v = fix.filter(function (f) { return Math.abs(f[0] - t) <= 10000 && typeof f[2] === 'number'; }).map(function (f) { return f[2]; }); return v.length ? mean(v) : null; }
  function gap(fix, a, b) { var last = a, m = 0; fix.forEach(function (f) { if (f[0] < a || f[0] > b) return; m = Math.max(m, f[0] - last); last = f[0]; }); return Math.max(m, b - last); }
  function beats(hr, a, b) { return hr.filter(function (x) { return x[0] >= a && x[0] <= b && x[1] >= 40 && x[1] <= 220; }).map(function (x) { return x[1]; }); }

  /* One stretch from a to b: { v: VO2 max where it was walked, speed, hr, share } or { why }.
     why: gps, hr, stop, hill, pace, easy, hard. */
  function stretch(x, a, b) {
    var m0 = at(x.fix, a, 1), m1 = at(x.fix, b, 1), mid = at(x.fix, (a + b) / 2, 1);
    if (m0 === null || m1 === null || gap(x.fix, a, b) > 15000) return { why: 'gps' };
    var mins = (b - a) / 60000, d = m1 - m0, v = d / mins;
    if (v < 54) return { why: 'stop' };
    var half = (mid - m0) / d; if (half < 0.44 || half > 0.56) return { why: 'stop' };
    var h0 = height(x.fix, a), h1 = height(x.fix, b); if (h0 === null || h1 === null) return { why: 'hill' };
    var g = (h1 - h0) / d; if (g < -0.015 || g > 0.03) return { why: 'hill' };
    var c = cost(v, g); if (c === null) return { why: 'pace' };
    var bs = beats(x.hr, a + LAG, b + LAG); if (bs.length < (b - a) / 9000) return { why: 'hr' };
    var hr = mean(bs), sd = Math.sqrt(mean(bs.map(function (y) { return (y - hr) * (y - hr); })));
    if (sd > 10) return { why: 'hr' };
    var share = (hr - x.rest) / (x.max - x.rest);
    if (share < 0.3) return { why: 'easy' };
    if (share > 0.92) return { why: 'hard' };
    var out = 3.5 + (c - 3.5) / share;
    return out >= 12 && out <= 85 ? { v: out, speed: v, hr: hr, share: share } : { why: 'hr' };
  }
  function common(why) { var n = {}, best = null; why.forEach(function (w) { n[w] = (n[w] || 0) + 1; if (!best || n[w] > n[best]) best = w; }); return best; }
  function ready(x) {
    if (!x || !Array.isArray(x.fix) || x.fix.length < 10) return 'gps';
    if (!Array.isArray(x.hr) || x.hr.length < 20) return 'hr';
    if (!(x.rest >= 35 && x.rest <= 120)) return 'rest';
    if (!(x.max >= 120 && x.max > x.rest + 40)) return 'max';
    return null;
  }
  function done(kind, here, x, more) {
    var out = { kind: kind, sea: r1(here / (1 - AL.vo2Drop(x.altFt))), altFt: Math.round(x.altFt || 0) };
    Object.keys(more || {}).forEach(function (k) { out[k] = more[k]; });
    return out;
  }

  /* An ordinary walk or run: x = { fix, hr, rest (awake), max, altFt }. Steady three-minute stretches after the first
     three minutes, at least two of them, and the middle one counts. */
  function quiet(x) {
    var bad = ready(x); if (bad) return { why: bad };
    var a = x.fix[0][0] + SETTLE, end = x.fix[x.fix.length - 1][0] - LAG, ok = [], why = [];
    if (end - a < 2 * SPAN) return { why: 'short' };
    for (; a + SPAN <= end; a += SPAN) { var s = stretch(x, a, a + SPAN); if (s.v) ok.push(s); else why.push(s.why); }
    if (ok.length < 2) return { why: common(why) || 'short' };
    return done('quiet', median(ok.map(function (s) { return s.v; })), x, { n: ok.length });
  }
  // Six minutes at a brisk pace: the last three count, once heart rate has settled.
  function six(x) {
    var bad = ready(x); if (bad) return { why: bad };
    var t0 = x.fix[0][0], b = Math.min(t0 + 360000, x.fix[x.fix.length - 1][0]);
    if (b - t0 < 355000) return { why: 'short' };
    var s = stretch({ fix: x.fix, hr: x.hr, rest: x.rest, max: x.max }, t0 + SETTLE - LAG, b - LAG);
    return s.v ? done('six', s.v, x, { m: Math.round(at(x.fix, b, 1) - x.fix[0][1]), hr: Math.round(s.hr) }) : s;
  }
  /* One mile as fast as you can walk (Kline et al. 1987): time, heart rate over the last quarter, weight, age and sex.
     x adds kg, age and sex ('m' or 'f').
     The equation was made from people aged 30 to 69. In college students it read 16 to 23% too high (Dolgener et al.,
     1994), and in active women of 70 to 79 about 10 too low (30 women, 2009). Outside those ages the same walk is read from its
     pace and heart rate instead, like an ordinary walk: kind 'timed'. */
  function mile(x) {
    var bad = ready(x); if (bad) return { why: bad };
    if (!(x.kg >= 30 && x.kg <= 300)) return { why: 'kg' };
    if (!(x.age >= 18 && x.age <= 100)) return { why: 'age' };
    if (x.sex !== 'm' && x.sex !== 'f') return { why: 'sex' };
    var m0 = x.fix[0][1], t0 = x.fix[0][0], t = null, q = null;
    for (var i = 1; i < x.fix.length && t === null; i++) {
      var a = x.fix[i - 1], b = x.fix[i], when = function (m) { return a[0] + (b[0] - a[0]) * (m - a[1]) / (b[1] - a[1]); };
      if (q === null && b[1] - m0 >= MILE * 0.75) q = when(m0 + MILE * 0.75);
      if (b[1] - m0 >= MILE) t = when(m0 + MILE);
    }
    if (t === null) return { why: 'short' };
    if (gap(x.fix, t0, t) > 30000) return { why: 'gps' };
    var mins = (t - t0) / 60000; if (mins < 10) return { why: 'pace' };
    if (mins > 25) return { why: 'slow' };
    var h0 = height(x.fix, t0), h1 = height(x.fix, t); if (h0 !== null && h1 !== null && Math.abs(h1 - h0) > 16) return { why: 'hill' };
    var bs = beats(x.hr, q, t); if (bs.length < (t - q) / 9000) return { why: 'hr' };
    var hr = mean(bs), share = (hr - x.rest) / (x.max - x.rest); if (share < 0.3) return { why: 'easy' };
    // Under 12 minutes is a jog for nearly everyone, and the equation is for walking: it read a jogger about 9 too high.
    var ran = mins < 12; if (ran || x.age < KLINE[0] || x.age > KLINE[1]) {
      var q2 = quiet(x); if (q2.why) return ran ? { why: 'pace' } : q2;
      return done('timed', q2.sea * (1 - AL.vo2Drop(x.altFt)), x, { min: r1(mins), sec: Math.round(mins * 60), hr: Math.round(hr) });
    }
    var drop = AL.vo2Drop(x.altFt), hrSea = x.rest + (hr - x.rest) * (1 - drop);
    var sea = 132.853 - 0.0769 * x.kg * 2.20462 - 0.3877 * x.age + (x.sex === 'm' ? 6.315 : 0) - 3.2649 * mins - 0.1565 * hrSea;
    if (!(sea >= 12 && sea <= 85)) return { why: 'hr' };
    return done('mile', sea * (1 - drop), x, { min: r1(mins), sec: Math.round(mins * 60), hr: Math.round(hr) });
  }

  // How a sea-level figure reads at an altitude, with its range.
  function shown(o, altFt) {
    var k = 1 - AL.vo2Drop(altFt), p = PLUS[o.kind] || PLUS.quiet;
    return { v: r1(o.sea * k), sea: r1(o.sea), lo: r1(Math.max(0, o.sea - p) * k), hi: r1((o.sea + p) * k), plus: p };
  }

  /* S.fitWalks: { id: { d: 'YYYY-MM-DD', sea, altFt, n, kind } }, one per walk. No route is ever kept. */
  function keep(S, id, day, o) {
    if (!S.fitWalks || typeof S.fitWalks !== 'object' || Array.isArray(S.fitWalks)) S.fitWalks = {};
    S.fitWalks[id] = { d: day, kind: o.kind, sea: o.sea, altFt: o.altFt };
    var ks = Object.keys(S.fitWalks).sort(function (a, b) { return S.fitWalks[a].d < S.fitWalks[b].d ? -1 : 1; });
    while (ks.length > KEEP) delete S.fitWalks[ks.shift()];
  }
  /* The best walking estimate on a day: a timed walk from the last 90 days, else the middle of the newest eight ordinary
     walks from the last 60 days once there are five. Null before that; have says how many ordinary walks there are. */
  function back(day, n) { return new Date(Date.parse(day + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10); }
  function within(S, day, n) {
    var W = S.fitWalks || {}; if (!Object.keys(W).length) return [];
    var from = back(day, n);
    return Object.keys(W).map(function (k) { return { id: k, o: W[k] }; }).filter(function (x) { return x.o && x.o.sea > 0 && x.o.d <= day && x.o.d > from; })
      .sort(function (a, b) { return a.o.d === b.o.d ? (a.id < b.id ? -1 : 1) : a.o.d < b.o.d ? -1 : 1; }).map(function (x) { return x.o; });
  }
  function have(S, day) { return within(S, day, DAYS).filter(function (o) { return o.kind === 'quiet'; }).length; }
  function best(S, day, altFt) {
    var timed = within(S, day, 90).filter(function (o) { return o.kind !== 'quiet'; }).pop();
    var o = timed; if (!o) {
      var q = within(S, day, DAYS).filter(function (y) { return y.kind === 'quiet'; }).slice(-USE); if (q.length < NEED) return null;
      o = { kind: 'quiet', sea: r1(median(q.map(function (y) { return y.sea; }))), d: q[q.length - 1].d };
    }
    var out = shown(o, altFt); out.day = o.d; out.src = o.kind === 'timed' ? 'mile' : o.kind; return out;
  }

  var WHY = {
    gps: 'The GPS signal dropped out', hr: 'There was no steady heart rate', rest: 'It needs five nights of resting heart rate first', max: 'It needs your age or your max heart rate',
    kg: 'It needs your weight', age: 'It needs your age', sex: 'It needs your sex', stop: 'There were stops along the way', hill: 'The route was too hilly', pace: 'It was between a walk and a run',
    slow: 'The mile took over 25 minutes', easy: 'The pace was too gentle to tell', hard: 'It was close to all out, which this can’t read', 'short': 'It was too short'
  };
  var api = { MILE: MILE, NEED: NEED, WHY: WHY, cost: cost, restAwake: restAwake, quiet: quiet, six: six, mile: mile, shown: shown, keep: keep, have: have, best: best };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenFit = api;
})(this);

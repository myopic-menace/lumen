/* Lumen notice: a few personal patterns that have to earn their place, one optional thing worth repeating, and a
   forecast that is only shown when it has beaten a plain average on nights it had not seen. Plain JS, no DOM, so Node
   tests can run it. See docs/PATTERNS.md.

   The rules. A pattern is something that was observed, never a cause: it is looked for in the earlier half of the
   nights and only reported when the later half, which it was not picked from, shows the same thing clearly. The
   list of things looked for is short and fixed, and the bar rises with the number of them. Readings from different
   sources are not mixed. A forecast is checked night by night using only earlier nights, against the person's own
   recent average, and when it is not better there is no forecast. Nothing here asks for an experiment or extra
   logging, and nothing here is a diagnosis or a treatment. */
(function (root) {
  'use strict';
  // Thousands separators from score.js when it is loaded (the app), or the plain call it stands for (a Node test).
  var fmtNum = (root.LumenScore && root.LumenScore.fmtNum) || function (v) { return v.toLocaleString('en-US'); };

  var WINDOW = 120;     // days looked at
  var MIN_SIDE = 6;     // nights needed on each side of a comparison, in each of the two periods
  var STEADY = 30;      // minutes either side of the usual bedtime that still counts as steady
  var Z = [1.96, 2.24, 2.39, 2.5, 2.58, 2.64]; // two-sided 95% bar, raised for 1..6 things looked at (Bonferroni)
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(day, k) { if (root.LumenScore) return root.LumenScore.addDays(day, k); var t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); }
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : null; }
  function sd(a) { if (a.length < 2) return 0; var m = mean(a), s = 0; a.forEach(function (x) { s += (x - m) * (x - m); }); return Math.sqrt(s / (a.length - 1)); }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function quantile(a, q) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] : null; }
  function niceDay(d) { return MONTHS[+d.slice(5, 7) - 1] + ' ' + +d.slice(8, 10); }
  function clock(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; var h = Math.floor(m / 60), mm = m % 60; return (h % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + (h < 12 ? ' AM' : ' PM'); }
  function hm(h) { var m = Math.round(h * 60); return Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + m % 60 + 'm'; }
  function mins(h) { var m = Math.round(Math.abs(h) * 60); return m >= 90 ? Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + m % 60 + 'm' : m + ' min'; }
  // Bedtime in minutes after midnight; a bedtime after midnight counts as late, not early.
  function bedMin(rec) { var m = /T(\d\d):(\d\d)/.exec(rec && rec.bedStart || ''); if (!m) return null; var t = +m[1] * 60 + +m[2]; return t < 720 ? t + 1440 : t; }
  function weekendNight(wake) { var w = new Date(wake + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6; }
  // The source most of the readings came from. Only those readings are used, so a change of device is not a change in the person.
  function majority(list, key) {
    var n = {}, best = null; list.forEach(function (x) { var s = x[key] || 'unknown'; n[s] = (n[s] || 0) + 1; if (best === null || n[s] > n[best]) best = s; });
    return best;
  }

  /* One row a day, oldest first, for the days up to and including `end`. A night belongs to the day it ended on.
     Missing readings are null: a missing night is not a short night and a missing step count is not zero. A night that is
     only time in bed says nothing about time asleep. */
  function rows(days, end, n) {
    var out = [];
    for (var i = (n || WINDOW) - 1; i >= 0; i--) {
      var d = addDays(end, -i), r = days[d] || {};
      out.push({ d: d, sleep: r.total > 0 && !r.sleepEstimated ? r.total / 3600 : null, bed: bedMin(r), hrv: r.hrv > 0 ? r.hrv : null, steps: r.steps >= 0 && r.steps !== null && r.steps !== undefined ? r.steps : null,
        src: r.sleepSource || r.src || 'unknown', hsrc: r.hrvSource || r.src || 'unknown', ssrc: r.stepsSource || r.stepsSrc || r.src || 'unknown' });
    }
    return out;
  }
  // What "usual" meant on a given day: the median of the 14 readings before it, when at least 7 of them exist.
  function usualBefore(R, i, key) {
    var v = []; for (var j = Math.max(0, i - 14); j < i; j++) if (R[j][key] !== null) v.push(R[j][key]);
    return v.length >= 7 ? median(v) : null;
  }

  /* The things looked for. Each is a yes or no about a day or night the person already has data for, and one outcome.
     minSize is the smallest difference worth mentioning. */
  var OUT = { sleep: { key: 'sleep', src: 'src', minSize: 10 / 60 }, hrv: { key: 'hrv', src: 'hsrc', minSize: 2 } };
  var LOOK = [
    { k: 'steady-sleep', factor: 'steady', outcome: 'sleep' },
    { k: 'active-sleep', factor: 'active', outcome: 'sleep' },
    { k: 'steady-hrv', factor: 'steady', outcome: 'hrv' },
    { k: 'active-hrv', factor: 'active', outcome: 'hrv' }
  ];
  // The observations for one thing looked for: { d, on, y } in date order, one source only.
  function observe(R, look) {
    var O = OUT[look.outcome], obs = [];
    for (var i = 0; i < R.length; i++) {
      if (look.factor === 'steady') {
        var u = usualBefore(R, i, 'bed');
        if (u === null || R[i].bed === null || R[i][O.key] === null) continue;
        obs.push({ d: R[i].d, on: Math.abs(R[i].bed - u) <= STEADY, y: R[i][O.key], src: R[i][O.src] });
      } else {
        // A day's steps against the night that followed it. The last day is still in progress and is left out.
        var us = usualBefore(R, i, 'steps'), next = R[i + 1];
        if (us === null || R[i].steps === null || !next || next[O.key] === null || i === R.length - 1) continue;
        obs.push({ d: next.d, on: R[i].steps >= us, y: next[O.key], src: next[O.src], fsrc: R[i].ssrc });
      }
    }
    var s = majority(obs, 'src'); obs = obs.filter(function (o) { return o.src === s; });
    if (look.factor === 'active') { var fs = majority(obs, 'fsrc'); obs = obs.filter(function (o) { return (o.fsrc || 'unknown') === fs; }); }
    return { obs: obs, src: s };
  }
  function gap(list) {
    var a = list.filter(function (o) { return o.on; }).map(function (o) { return o.y; }), b = list.filter(function (o) { return !o.on; }).map(function (o) { return o.y; });
    if (a.length < MIN_SIDE || b.length < MIN_SIDE) return { ok: false, on: a.length, off: b.length };
    return { ok: true, on: a.length, off: b.length, onMean: mean(a), offMean: mean(b), diff: mean(a) - mean(b), se: Math.sqrt(sd(a) * sd(a) / a.length + sd(b) * sd(b) / b.length), from: list[0].d, to: list[list.length - 1].d };
  }
  /* Every thing looked for, with what the earlier and the later nights show.
     status: 'held' (seen earlier, and clearly again in later nights it was not picked from), 'unclear' (enough nights,
     but the two periods do not agree clearly), 'thin' (not enough nights on each side yet).
     diff, lo and hi come from the later nights only. good: the difference is in the helpful direction. */
  function patterns(days, end, n) {
    var R = rows(days, end, n), list = LOOK.map(function (look) {
      var o = observe(R, look), obs = o.obs, half = Math.floor(obs.length / 2);
      var E = gap(obs.slice(0, half)), L = gap(obs.slice(half)), last = obs.slice(-7);
      return { k: look.k, factor: look.factor, outcome: look.outcome, src: o.src, nights: obs.length, early: E, late: L, status: E.ok && L.ok ? 'unclear' : 'thin',
        recent: { on: last.filter(function (x) { return x.on; }).length, of: last.length }, minSize: OUT[look.outcome].minSize };
    });
    var rated = list.filter(function (p) { return p.status !== 'thin'; }).length, z = Z[Math.max(0, Math.min(Z.length, rated) - 1)];
    list.forEach(function (p) {
      p.tested = rated; p.z = z;
      if (p.status === 'thin') return;
      var E = p.early, L = p.late, same = E.diff * L.diff > 0;
      p.diff = L.diff; p.lo = L.diff - z * L.se; p.hi = L.diff + z * L.se;
      if (same && Math.abs(E.diff) >= p.minSize && Math.abs(L.diff) >= p.minSize && Math.abs(L.diff) > z * L.se) p.status = 'held';
      p.good = p.status === 'held' && p.diff > 0; // longer sleep and higher overnight HRV are the helpful directions
    });
    // What "usual" is right now, for the suggestion.
    var ub = usualBefore(R, R.length, 'bed'), us = usualBefore(R.slice(0, -1), R.length - 1, 'steps');
    return { list: list, held: list.filter(function (p) { return p.status === 'held'; }), usualBed: ub, usualSteps: us, end: end, days: R.length };
  }

  /* ---------- words: what was seen, how sure, and on which nights ---------- */
  var WHEN = { steady: 'On nights when your bedtime was within ' + STEADY + ' minutes of your usual', active: 'After days at or above your usual steps' };
  function amount(p, v) { v = Math.abs(v); return p.outcome === 'sleep' ? mins(v) : Math.round(v) + ' ms'; }
  function describe(p) {
    var up = p.diff > 0, sleep = p.outcome === 'sleep';
    var title = (p.factor === 'steady' ? 'A steady bedtime' : 'An active day') + ' and ' + (sleep ? 'time asleep' : 'overnight HRV');
    if (p.status === 'thin') {
      var have = Math.min(p.early.on, p.early.off, p.late.on, p.late.off);
      return { title: title, text: 'Not enough nights to compare yet.', evidence: 'Needs ' + MIN_SIDE + ' nights of each kind in both the earlier and the later half of your history; the smallest group has ' + have + '.' };
    }
    if (p.status !== 'held') return { title: title, text: 'No clear pattern.', evidence: 'Your earlier and later nights do not agree clearly, so Lumen does not report one. ' + p.nights + ' nights compared.' };
    var lo = Math.min(Math.abs(p.lo), Math.abs(p.hi)), hi = Math.max(Math.abs(p.lo), Math.abs(p.hi));
    return { title: title,
      text: WHEN[p.factor] + (sleep ? ', you tended to sleep ' + (up ? 'longer' : 'less') : ', your overnight HRV tended to be ' + (up ? 'higher' : 'lower')) + (p.factor === 'active' && sleep ? ' that night.' : '.'),
      size: 'About ' + amount(p, p.diff) + ' ' + (sleep ? (up ? 'longer' : 'less') : (up ? 'higher' : 'lower')) + ', somewhere between ' + amount(p, lo) + ' and ' + amount(p, hi) + '.',
      evidence: 'First seen in your nights from ' + niceDay(p.early.from) + ' to ' + niceDay(p.early.to) + ', then checked on later nights it was not picked from (' + niceDay(p.late.from) + ' to ' + niceDay(p.late.to) + '): ' +
        p.late.on + (p.factor === 'steady' ? ' steady nights' : ' nights after active days') + ' against ' + p.late.off + ' others.',
      caution: 'This is what happened alongside, not proof of what caused it.' };
  }

  /* ---------- one thing worth repeating ---------- */
  /* The first pattern that held, in the helpful direction, in the fixed order above. It names something the person
     already does and how often they did it lately. off: { until } hides it (the person said "not now").
     Returns null when nothing held: no pattern, no suggestion. */
  function suggestion(P, off, never) {
    if (off && off.until && off.until >= P.end) return null;
    var p = P.held.filter(function (x) { return x.good && !(never && never[x.k]); })[0];
    if (!p) return null;
    var d = describe(p), did = p.recent.on + ' of your last ' + p.recent.of + (p.factor === 'steady' ? ' nights' : ' days');
    var gain = (p.outcome === 'sleep' ? 'you tended to sleep about ' + amount(p, p.diff) + ' longer' : 'your overnight HRV tended to be about ' + amount(p, p.diff) + ' higher');
    if (p.factor === 'steady') {
      if (P.usualBed === null) return null;
      return { k: p.k, factor: p.factor, from: P.usualBed - STEADY, to: P.usualBed + STEADY, title: d.title,
        text: 'Bed between ' + clock(P.usualBed - STEADY).replace(/ [AP]M$/, '') + ' and ' + clock(P.usualBed + STEADY) + ' tonight.',
        sub: 'You already did on ' + did + '. On nights like that, ' + gain + '.' };
    }
    if (P.usualSteps === null) return null;
    var steps = Math.round(P.usualSteps / 100) * 100;
    return { k: p.k, factor: p.factor, steps: steps, title: d.title, text: 'A day at or above your usual ' + fmtNum(steps) + ' steps.',
      sub: 'You already did on ' + did + '. After days like that, ' + gain + '.' };
  }

  /* ---------- forecast: tonight's time asleep, only if it has earned it ---------- */
  // Nights in the 56 days before `target`, from one source, oldest first.
  function priorNights(N, target) { var from = addDays(target, -56); return N.filter(function (x) { return x.d >= from && x.d < target; }); }
  /* The plain average: the last 28 recorded nights. The estimate: that average, moved toward what the same kind of
     night (before a weekday or before a weekend day) has been, more so the more of those nights there are. */
  function predict(prior, weekend) {
    var recent = prior.slice(-28); if (recent.length < 14) return null;
    var base = mean(recent.map(function (x) { return x.sleep; })), all = mean(prior.map(function (x) { return x.sleep; }));
    var same = prior.filter(function (x) { return x.weekend === weekend; }).map(function (x) { return x.sleep; });
    var eff = same.length >= 3 ? (mean(same) - all) * same.length / (same.length + 4) : 0;
    return { base: base, model: base + eff };
  }
  /* status 'ok': value, lo and hi (hours) for the night that ends tomorrow, with how it did when checked: n nights it
     had not seen, its average miss (mae) and the plain average's (baseMae), in hours.
     status 'abstain': it was checked and was not better than the plain average, so there is no forecast.
     status 'thin': not enough nights to check it (need more).
     target: the day tonight's sleep ends on; tomorrow unless given. */
  function forecast(days, end, n, target) {
    var R = rows(days, end, n), got = R.filter(function (x) { return x.sleep !== null; }), src = got.length ? got[got.length - 1].src : null; // tonight is read the way the newest night was
    var N = R.filter(function (x) { return x.sleep !== null && x.src === src; }).map(function (x) { return { d: x.d, sleep: x.sleep, weekend: weekendNight(x.d) }; });
    var errs = [];
    N.forEach(function (x) {
      var p = predict(priorNights(N, x.d), x.weekend); // only nights before this one
      if (p) errs.push({ m: Math.abs(p.model - x.sleep), b: Math.abs(p.base - x.sleep) });
    });
    var out = { n: errs.length, src: src, nights: N.length };
    if (errs.length < 14) { out.status = 'thin'; out.need = 14 - errs.length; return out; }
    var m = function (list, k) { return mean(list.map(function (e) { return e[k]; })); }, late = errs.slice(Math.floor(errs.length / 2));
    out.mae = m(errs, 'm'); out.baseMae = m(errs, 'b');
    // Better overall by a margin, and still better on the most recent half of the checks.
    if (!(out.mae <= 0.95 * out.baseMae && m(late, 'm') < m(late, 'b'))) { out.status = 'abstain'; return out; }
    // "Tonight" is the night that ends tomorrow, unless the caller says the night in progress ends today (after midnight).
    target = target || addDays(end, 1);
    var p = predict(priorNights(N, target), weekendNight(target));
    if (!p) { out.status = 'thin'; out.need = 1; return out; }
    var q = quantile(errs.map(function (e) { return e.m; }), 0.8);
    out.status = 'ok'; out.value = p.model; out.lo = p.model - q; out.hi = p.model + q; out.base = p.base; out.weekend = weekendNight(target); out.target = target;
    return out;
  }
  function forecastText(F) {
    if (F.status === 'thin') return { head: 'No forecast yet', text: 'Lumen checks a forecast against nights it has not seen before showing one. It needs about ' + F.need + ' more ' + (F.need === 1 ? 'night' : 'nights') + ' to do that.' };
    if (F.status === 'abstain') return { head: 'No forecast', text: 'Checked on ' + F.n + ' nights it had not seen, Lumen’s estimate missed by ' + mins(F.mae) + ' on average and your plain four-week average by ' + mins(F.baseMae) + '. That is not better, so Lumen shows no forecast.' };
    return { head: 'About ' + hm(F.value) + ' asleep tonight', range: 'Likely between ' + hm(F.lo) + ' and ' + hm(F.hi) + '. Four nights in five landed inside a range this wide.',
      text: 'An estimate, not a measurement. It uses your recent average for ' + (F.weekend ? 'nights before a weekend day' : 'nights before a weekday') + '. Checked on ' + F.n + ' nights it had not seen, it missed by ' + mins(F.mae) + ' on average, against ' + mins(F.baseMae) + ' for your plain four-week average.' };
  }

  var api = { WINDOW: WINDOW, MIN_SIDE: MIN_SIDE, STEADY: STEADY, LOOK: LOOK, rows: rows, patterns: patterns, describe: describe, suggestion: suggestion, forecast: forecast, forecastText: forecastText,
    addDays: addDays, clock: clock, hm: hm, mins: mins, median: median };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenNotice = api;
})(this);

/* Lumen cycle tracking: period days, symptoms and ovulation tests, with the cycle's length, today's cycle day,
   an estimated phase and the next period's likely window. Off unless turned on (S.cycle.on); while off,
   nothing about it shows anywhere.

   Entries are type 'cycle': { flow: spotting|light|medium|heavy, symptoms: [..], ovTest: positive|negative, note }.
   A period starts on a bleeding day (light or more) with none in the 7 days before. Every prediction is an estimate
   from your own past cycles; it says so, and it is never a form of contraception. */
(function (root) {
  'use strict';

  var FLOW = [['spotting', 'Spotting'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']];
  var SYMPTOMS = ['Cramps', 'Cyst pain', 'Pelvic pain', 'Back pain', 'Bloating', 'Breast tenderness', 'Headache', 'Migraine', 'Acne', 'Fatigue',
    'Mood swings', 'Irritable', 'Anxious', 'Low mood', 'Cravings', 'Nausea', 'Trouble sleeping', 'Hot flashes', 'Joint pain', 'Muscle aches'];
  var BLEED = { light: 1, medium: 1, heavy: 1 };

  // A day as a number, remembered: a phase for every day there is asks for the same few period days each time.
  var DN = new Map();
  function dnum(d) { var n = DN.get(d); if (n === undefined) { if (DN.size > 5000) DN.clear(); DN.set(d, n = Math.floor(Date.parse(d + 'T12:00:00Z') / 864e5)); } return n; }
  function dstr(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  function entries(log, upTo) {
    return (log || []).filter(function (e) { return e && !e.del && e.type === 'cycle' && (!upTo || e.day <= upTo); });
  }
  // Each period: { start, end, days } from the bleeding days, oldest first.
  function periods(log, upTo) {
    var days = {};
    entries(log, upTo).forEach(function (e) { if (BLEED[e.flow]) days[e.day] = 1; });
    var list = Object.keys(days).sort(), out = [];
    list.forEach(function (d) {
      var last = out[out.length - 1];
      if (last && dnum(d) - dnum(last.end) <= 7) { last.end = d; last.days++; }
      else out.push({ start: d, end: d, days: 1 });
    });
    return out;
  }

  // Where things stand on `today`: { day (cycle day, 1 = first period day), phase, avgLen, periodLen, next: { from, to, day },
  // lengths (past cycles, start to start, only 15-60 days), cycles (how many complete), enough (2+ cycles for estimates) }.
  // Past this many days either way, a date for ovulation or the next period would be a guess dressed as a number.
  var WIDE = 7;
  /* The fertile window: the five days before ovulation and that day, never after it (Wilcox et al., NEJM 1995; BMJ 2000).
     Until 0.135.0 it was wrongly drawn as two days either side. cd: the cycle day, ov: the cycle day of ovulation. */
  var FERTILE = 5;
  function fertile(cd, ov) { return cd >= ov - FERTILE && cd <= ov; }
  function status(log, today) {
    var P = periods(log, today);
    if (!P.length) return { periods: 0, enough: false };
    var lengths = [];
    for (var i = 1; i < P.length; i++) { var L = dnum(P[i].start) - dnum(P[i - 1].start); if (L >= 15 && L <= 60) lengths.push(L); }
    var recent = lengths.slice(-6), avgLen = recent.length ? Math.round(median(recent)) : 28;
    var pl = P.slice(-6).filter(function (p, j, a) { return j < a.length - 1 || dnum(today) - dnum(p.end) > 1; }).map(function (p) { return dnum(p.end) - dnum(p.start) + 1; });
    var periodLen = pl.length ? Math.round(median(pl)) : 5;
    var last = P[P.length - 1], day = dnum(today) - dnum(last.start) + 1;
    var spread = recent.length >= 2 ? Math.max(2, Math.ceil((Math.max.apply(null, recent) - Math.min.apply(null, recent)) / 2)) : 3;
    var nextN = dnum(last.start) + avgLen, ov = avgLen - 14;
    var phase = day <= Math.max(periodLen, dnum(last.end) - dnum(last.start) + 1) ? 'period'
      : lengths.length < 2 ? 'between' // no usual of their own yet, and 28 days is somebody else's
      : day > avgLen + spread ? 'late'
      : fertile(day, ov) ? 'fertile' : day < ov ? 'follicular' : 'luteal';
    return { periods: P.length, cycles: lengths.length, lengths: lengths, avgLen: avgLen, periodLen: periodLen, day: day, phase: phase,
      lastStart: last.start, lastEnd: last.end, enough: lengths.length >= 2, spread: spread,
      wide: lengths.length >= 2 && spread > WIDE,
      minLen: recent.length ? Math.min.apply(null, recent) : null, maxLen: recent.length ? Math.max.apply(null, recent) : null,
      minPer: pl.length ? Math.min.apply(null, pl) : null, maxPer: pl.length ? Math.max.apply(null, pl) : null,
      next: { from: dstr(nextN - spread), to: dstr(nextN + spread), day: dstr(nextN), inDays: nextN - dnum(today) } };
  }
  var PHASE = { period: 'Period', follicular: 'Follicular phase', fertile: 'Fertile window (estimate)', luteal: 'Luteal phase', late: 'Period later than usual', between: 'Between periods' };

  // Which phase a past day was in, from the periods around it (only between two known period starts). null otherwise.
  function phaseOf(P, day) {
    var n = dnum(day);
    for (var i = 0; i + 1 < P.length; i++) {
      var a = dnum(P[i].start), b = dnum(P[i + 1].start), L = b - a;
      if (n < a || n >= b || L < 15 || L > 60) continue;
      var cd = n - a + 1, ov = L - 14;
      if (n <= dnum(P[i].end)) return 'period';
      if (fertile(cd, ov)) return 'fertile';
      return cd < ov ? 'follicular' : 'luteal';
    }
    return null;
  }
  /* Which side of ovulation each day falls on, for comparing a night with nights like it: 'after' or 'before', and null
     for the days around it and wherever it is not known. After ovulation the body runs warmer, the heart a little
     faster and breathing quicker for about two weeks, and none of that is illness or poor recovery. The current cycle
     is judged by the usual length, so it needs two complete ones. A period that is late is still after. */
  function sides(log, today) {
    var P = periods(log, today).map(function (p) { return { a: dnum(p.start), z: dnum(p.end) }; }), st = status(log, today), from = st.enough ? dnum(st.lastStart) : 0, memo = {};
    return function (day) {
      if (day in memo) return memo[day];
      var x = dnum(day), off = null, n = st.enough ? x - from + 1 : 0;
      for (var i = 0; i + 1 < P.length; i++) { var a = P[i].a, L = P[i + 1].a - a; if (x >= a && x < a + L && L >= 15 && L <= 60) { if (x <= P[i].z) return memo[day] = 'before'; off = x - a + 1 - (L - 14); } }
      if (off === null && n >= 1 && n <= st.avgLen + 14 && day <= today) { if (day <= st.lastEnd) return memo[day] = 'before'; off = n - (st.avgLen - 14); }
      // Two days either side of the estimate it could be either half, so it is compared with neither.
      return memo[day] = off === null || Math.abs(off) <= 2 ? null : off > 0 ? 'after' : 'before';
    };
  }
  // Ring and day numbers by phase over complete past cycles: { phase: { hrv, hrLow, tempDev, total (s), n } }.
  // Only once two complete cycles are known; a phase with fewer than 3 nights is left out.
  function byPhase(log, days, today) {
    var P = periods(log, today);
    if (P.length < 3) return null;
    var acc = {};
    Object.keys(days || {}).forEach(function (d) {
      var ph = phaseOf(P, d), r = days[d];
      if (!ph || !r) return;
      var a = acc[ph] = acc[ph] || { hrv: [], hrLow: [], tempDev: [], total: [] };
      ['hrv', 'hrLow', 'tempDev', 'total'].forEach(function (k) { if (typeof r[k] === 'number' && !(k === 'total' && r.sleepEstimated)) a[k].push(r[k]); });
    });
    var out = {};
    Object.keys(acc).forEach(function (ph) {
      var a = acc[ph], o = { n: Math.max(a.hrv.length, a.hrLow.length, a.tempDev.length, a.total.length) };
      if (o.n < 3) return;
      ['hrv', 'hrLow', 'tempDev', 'total'].forEach(function (k) { if (a[k].length >= 3) { var m = a[k].reduce(function (s, x) { return s + x; }, 0) / a[k].length; o[k] = k === 'tempDev' ? Math.round(m * 100) / 100 : Math.round(m * 10) / 10; } });
      out[ph] = o;
    });
    return Object.keys(out).length ? out : null;
  }
  // Symptoms logged, most common first, with the phase they mostly fall in: [{ name, n, phase }].
  function symptomCounts(log, today) {
    var P = periods(log, today), c = {};
    entries(log, today).forEach(function (e) {
      (e.symptoms || []).forEach(function (s) {
        var k = String(s), o = c[k] = c[k] || { name: k, n: 0, ph: {} }, ph = phaseOf(P, e.day);
        o.n++; if (ph) o.ph[ph] = (o.ph[ph] || 0) + 1;
      });
    });
    return Object.keys(c).map(function (k) {
      var o = c[k], best = null; Object.keys(o.ph).forEach(function (p) { if (!best || o.ph[p] > o.ph[best]) best = p; });
      return { name: o.name, n: o.n, phase: best && o.ph[best] >= 2 ? best : null };
    }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
  }

  /* 0.87: the Cycle page's history, calendar and temperature.
     history: complete past cycles, oldest first: [{ start, len, period }] (len 15-60 days only, like status). */
  function history(log, today) {
    var P = periods(log, today), out = [];
    for (var i = 0; i + 1 < P.length; i++) {
      var L = dnum(P[i + 1].start) - dnum(P[i].start);
      if (L >= 15 && L <= 60) out.push({ start: P[i].start, len: L, period: dnum(P[i].end) - dnum(P[i].start) + 1 });
    }
    return out;
  }
  /* What each day from `from` to `to` shows on the calendar: { day: 'per' | 'spot' | 'fer' | 'ov' | 'pper' }.
     Logged days win. Past days get the fertile window their own cycle implies (only between two known periods).
     Days after today get estimates from the usual cycle: the rest of a period under way, then the next two cycles'
     fertile windows and periods. Estimates need two complete cycles (status.enough); before that only logged days show. */
  function marks(log, today, from, to) {
    var out = {}, P = periods(log, today), st = status(log, today), a = dnum(from), b = dnum(to), tn = dnum(today);
    function put(n, k) { if (n >= a && n <= b && !out[dstr(n)]) out[dstr(n)] = k; }
    entries(log, today).forEach(function (e) { var n = dnum(e.day); if (n < a || n > b || !e.flow) return; if (BLEED[e.flow]) out[e.day] = 'per'; else if (!out[e.day]) out[e.day] = 'spot'; });
    for (var n = a; n <= Math.min(b, tn); n++) { var ph = phaseOf(P, dstr(n)); if (ph === 'fertile') put(n, isOv(P, dstr(n)) ? 'ov' : 'fer'); }
    // A late period moves everything after it, and cycles that vary this much give no date to draw.
    if (st.enough && !st.wide && st.phase !== 'late') {
      var start = dnum(st.lastStart);
      if (st.phase === 'period') for (var k = tn + 1; k < start + st.periodLen; k++) put(k, 'pper');
      for (var c = 0; c < 3; c++) {
        var cs = start + c * st.avgLen, ov = cs + st.avgLen - 15; // cycle day avgLen - 14, as in status()
        if (c > 0) for (var j = 0; j < st.periodLen; j++) if (cs + j > tn) put(cs + j, 'pper');
        for (var f = -FERTILE; f <= 0; f++) if (ov + f > tn) put(ov + f, f === 0 ? 'ov' : 'fer');
      }
    }
    return out;
  }
  function isOv(P, day) {
    var n = dnum(day);
    for (var i = 0; i + 1 < P.length; i++) { var s = dnum(P[i].start), L = dnum(P[i + 1].start) - s; if (n >= s && n < s + L) return n - s + 1 === L - 14; }
    return false;
  }
  /* Nightly temperature change (°C, the ring's tempDev) by cycle day, for the current cycle and up to `max` complete
     ones before it, newest first: [{ start, len (null while current), temps: [value or null, ...] }]. */
  function tempCycles(log, days, today, max) {
    var P = periods(log, today), out = [];
    for (var i = P.length - 1; i >= 0 && out.length <= (max || 3); i--) {
      var s = dnum(P[i].start), cur = i === P.length - 1, L = cur ? null : dnum(P[i + 1].start) - s;
      if (!cur && (L < 15 || L > 60)) break;
      var n = cur ? dnum(today) - s + 1 : L, temps = [];
      for (var d = 0; d < n; d++) { var r = (days || {})[dstr(s + d)]; temps.push(r && typeof r.tempDev === 'number' ? r.tempDev : null); }
      out.push({ start: P[i].start, len: L, temps: temps });
    }
    return out;
  }
  /* How much warmer the second half of the cycle runs than the first, averaged over complete cycles that have at
     least 5 nights on each side of the estimated ovulation: { n (cycles), rise (°C) }, or null below 2 such cycles. */
  function tempRise(cycles) {
    var r = [];
    (cycles || []).forEach(function (c) {
      if (!c.len) return;
      var ov = c.len - 14, pre = [], post = [];
      c.temps.forEach(function (v, i) { if (v === null) return; if (i + 1 <= ov) pre.push(v); else if (i + 1 > ov + 1) post.push(v); });
      if (pre.length >= 5 && post.length >= 5) r.push(post.reduce(function (s, x) { return s + x; }, 0) / post.length - pre.reduce(function (s, x) { return s + x; }, 0) / pre.length);
    });
    return r.length >= 2 ? { n: r.length, rise: Math.round(r.reduce(function (s, x) { return s + x; }, 0) / r.length * 100) / 100 } : null;
  }

  var api = { FERTILE: FERTILE, sides: sides, history: history, marks: marks, tempCycles: tempCycles, tempRise: tempRise, BLEED: BLEED, FLOW: FLOW, SYMPTOMS: SYMPTOMS, PHASE: PHASE, periods: periods, status: status, phaseOf: phaseOf, byPhase: byPhase, symptomCounts: symptomCounts, entries: entries };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenCycle = api;
})(this);

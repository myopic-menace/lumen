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

  function dnum(d) { return Math.floor(Date.parse(d + 'T12:00:00Z') / 864e5); }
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
      : day > avgLen + spread ? 'late'
      : Math.abs(day - ov) <= 2 ? 'fertile' : day < ov ? 'follicular' : 'luteal';
    return { periods: P.length, cycles: lengths.length, lengths: lengths, avgLen: avgLen, periodLen: periodLen, day: day, phase: phase,
      lastStart: last.start, enough: lengths.length >= 2,
      next: { from: dstr(nextN - spread), to: dstr(nextN + spread), day: dstr(nextN), inDays: nextN - dnum(today) } };
  }
  var PHASE = { period: 'Period', follicular: 'Follicular phase', fertile: 'Fertile window (estimate)', luteal: 'Luteal phase', late: 'Period later than usual' };

  // Which phase a past day was in, from the periods around it (only between two known period starts). null otherwise.
  function phaseOf(P, day) {
    var n = dnum(day);
    for (var i = 0; i + 1 < P.length; i++) {
      var a = dnum(P[i].start), b = dnum(P[i + 1].start), L = b - a;
      if (n < a || n >= b || L < 15 || L > 60) continue;
      var cd = n - a + 1, ov = L - 14;
      if (n <= dnum(P[i].end)) return 'period';
      if (Math.abs(cd - ov) <= 2) return 'fertile';
      return cd < ov ? 'follicular' : 'luteal';
    }
    return null;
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

  var api = { FLOW: FLOW, SYMPTOMS: SYMPTOMS, PHASE: PHASE, periods: periods, status: status, phaseOf: phaseOf, byPhase: byPhase, symptomCounts: symptomCounts, entries: entries };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenCycle = api;
})(this);

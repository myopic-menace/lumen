/* Lumen heart rate zones. Health Connect workouts come with the time spent in each 5-bpm band (worked out on the
   phone from the heart rate samples recorded during the session). This turns those bands into five zones from the
   person's own max heart rate: Zone 1 50-60%, 2 60-70%, 3 70-80%, 4 80-90%, 5 90% and up.
   Zones are only shown where heart rate was actually recorded: never estimated from calories or minutes.
   S.hrz holds one record per session: { at, min, name, o, bins: { "120": seconds, ... } }.
   Lumen's own sessions ("lumen-...") carry ex: 1 when the ring's exercise measurement read them (0.125). Earlier ones
   were read beat by beat, which comes out far too low while a hand moves, so they are kept but never counted.
   S.hrMax (bpm) or S.hrAge (years, max = 208 - 0.7 x age) set the max. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var EDGES = [0.5, 0.6, 0.7, 0.8, 0.9], KEEP = 400; // days of sessions kept
  var NAMES = ['Zone 1 · easy', 'Zone 2 · steady', 'Zone 3 · moderate', 'Zone 4 · hard', 'Zone 5 · max'];

  function maxHr(S) {
    if (S.hrMax >= 120 && S.hrMax <= 230) return Math.round(S.hrMax);
    if (S.hrAge >= 10 && S.hrAge <= 100) return Math.round(208 - 0.7 * S.hrAge);
    return null;
  }
  function zoneOf(bpm, max) { var f = bpm / max, z = 0; for (var i = 0; i < EDGES.length; i++) if (f >= EDGES[i] - 1e-9) z = i + 1; return z; }
  /* Seconds in zones 1..5 (index 0 = below zone 1) for one session's bands. A band holds the whole beats b to b + 4.
     When a zone starts inside it, its seconds are shared out by how many of those five fall on each side, so a zone
     line that cuts a band never moves all of it up or down. */
  function split(bins, max) {
    var out = [0, 0, 0, 0, 0, 0];
    Object.keys(bins || {}).forEach(function (b) {
      var s = +bins[b]; if (!(s > 0)) return;
      var lo = zoneOf(+b, max), hi = zoneOf(+b + 4, max);
      if (lo === hi) { out[lo] += s; return; }
      for (var k = 0; k < 5; k++) out[zoneOf(+b + k, max)] += s / 5;
    });
    return out;
  }
  /* A workout's own samples [[ms, bpm]] as 5-bpm bands in seconds. Each sample stands for the time to the next one,
     10 seconds at most, and only while the workout was running: spans is [[fromMs, toMs]], the stretches between its
     start, its pauses and its end (none given: every sample counts). Heart rate while paused, or after End and before
     Save, is recovery and belongs to no zone. */
  function inSpan(t, spans) { if (!spans) return [-Infinity, Infinity]; for (var i = 0; i < spans.length; i++) if (t >= spans[i][0] && t < spans[i][1]) return spans[i]; return null; }
  function kept(list, spans) {
    return (list || []).filter(function (x) { return x && x[1] >= 30 && x[1] <= 230 && inSpan(x[0], spans); }).sort(function (a, b) { return a[0] - b[0]; });
  }
  function bands(list, spans) {
    var bins = {}, xs = kept(list, spans);
    for (var i = 0; i < xs.length; i++) {
      var sp = inSpan(xs[i][0], spans), until = i + 1 < xs.length ? Math.min(xs[i + 1][0], sp[1]) : Math.min(xs[i][0] + 2000, sp[1]);
      var secs = Math.min(10, (until - xs[i][0]) / 1000), b = Math.floor(xs[i][1] / 5) * 5;
      if (secs > 0) bins[b] = Math.round(((bins[b] || 0) + secs) * 10) / 10;
    }
    return bins;
  }
  // The same samples in one line: average, highest and lowest. null with under 12 of them.
  function summary(list, spans) {
    var v = kept(list, spans).map(function (x) { return x[1]; });
    if (v.length < 12) return null;
    return { avg: Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length), max: Math.max.apply(null, v), min: Math.min.apply(null, v) };
  }
  /* How far heart rate falls in the first minute after End, from the ring's own samples: the middle of the last 20 seconds
     against the middle of 52 to 68 seconds after. Three samples on each side at least, or it says nothing; a workout that
     ended under 60% of max (110 without one) has too little to fall from. A fall over 75 is a reading that jumped.
     Returns { from, to, drop }, or { no: 'easy' | 'wait' | 'unclear' }; now: the time it is, for 'wait'. */
  function recovery(list, endAt, max, now) {
    var mid = function (a, b) { var v = (list || []).filter(function (x) { return x && x[1] >= 30 && x[1] <= 230 && x[0] >= endAt + a * 1000 && x[0] <= endAt + b * 1000; }).map(function (x) { return x[1]; }).sort(function (p, q) { return p - q; }); return v.length < 3 ? null : v[Math.floor(v.length / 2)]; };
    var from = mid(-20, 2), to = mid(52, 68); if (from === null) return { no: 'unclear' };
    if (from < (max ? 0.6 * max : 110)) return { no: 'easy' };
    if (now < endAt + 68000 && !(now >= endAt + 60000 && to !== null)) return { no: 'wait', from: from };
    if (to === null || from - to > 75 || to > from + 5) return { no: 'unclear' };
    return { from: from, to: to, drop: Math.max(0, from - to) };
  }
  // Every saved one, oldest first: { at, id, from, to, drop }.
  function recoveries(S) {
    var on = counted(S);
    return Object.keys(S.hrz || {}).filter(function (k) { var r = S.hrz[k]; return on[k] && r && r.ex === 1 && r.rec && r.rec.drop >= 0 && r.at; }).map(function (k) { return Object.assign({ id: k, at: atOf(S, k, S.hrz[k]) }, S.hrz[k].rec); }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
  }
  // What is usual after a similar effort: the middle of the last 8 that ended within 15 beats. Null under 3 of them.
  function usualDrop(list, from) {
    var v = (list || []).filter(function (x) { return Math.abs(x.from - from) <= 15; }).slice(-8).map(function (x) { return x.drop; }).sort(function (a, b) { return a - b; });
    return v.length < 3 ? null : { drop: Math.round((v[Math.floor((v.length - 1) / 2)] + v[Math.ceil((v.length - 1) / 2)]) / 2), n: v.length };
  }
  /* The sessions that count, each stretch of time once. The same workout can be here twice, from Lumen's own timer and as
     another app's record of it, or from two apps: Lumen's own stands, else the one with the most heart rate. A session
     whose workout was deleted from the log counts no more, unless another entry covers the same time. */
  var LAST = null;
  function counted(S) { return look(S).on; }
  // When a session was: as its workout says now (store.js hrLink), or as it was recorded.
  function atOf(S, k, r) { return look(S).at[k] || r.at; }
  function look(S) {
    var H = S.hrz || {}, log = S.log || [], ks = Object.keys(H), rev = LS && LS.revision ? LS.revision() : 0;
    if (LAST && LAST.H === H && LAST.log === log && LAST.n === log.length && LAST.k === ks.length && LAST.rev === rev) return LAST;
    var ms = function (at) { return Date.parse(String(at).slice(0, 16) + ':00Z'); }, work = function (e) { return e && (e.type === 'cardio' || e.type === 'workout' || e.type === 'strength'); }, dead = {}, live = {}, on = {}, kept = {}, moved = {};
    log.forEach(function (e) {
      if (!work(e)) return;
      if (e.hr && !e.del) moved[e.hr] = e.at;
      if (e.del) { dead[e.id] = 1; if (e.hr) dead[e.hr] = 1; if (e.src !== 'hc') dead['lumen ' + String(e.at).slice(0, 16)] = 1; }
      else { var d = String(e.at).slice(0, 10), t = ms(e.at); (live[d] = live[d] || []).push([t, t + (e.min > 0 ? e.min : 30) * 60000]); if (e.src !== 'hc' && !e.timed && e.min > 0) live[d].push([t - e.min * 60000, t]); } // a typed time can be the end
    });
    var over = function (a, b) { return Math.min(a[1], b[1]) - Math.max(a[0], b[0]); }, half = function (a, b) { return over(a, b) >= Math.min(a[1] - a[0], b[1] - b[0]) / 2; };
    var by = function (M, at, x, f) { var d = String(at).slice(0, 10); return [-1, 0, 1].some(function (n) { return (M[n ? SCD.addDays(d, n) : d] || []).some(function (y) { return f(x, y); }); }); };
    var secs = function (r) { var n = 0; Object.keys(r.bins || {}).forEach(function (b) { n += +r.bins[b] || 0; }); return n; };
    var when = function (k) { return moved[k] || H[k].at; };
    ks.filter(function (k) { if (!counts(k, H[k])) return false; if (isFinite(ms(when(k)))) return true; on[k] = 1; return false; }).map(function (k) { return { k: k, r: H[k], at: when(k), own: k.indexOf('lumen-') === 0 ? 1 : 0, s: secs(H[k]) }; })
      .sort(function (a, b) { return b.own - a.own || b.s - a.s || (a.k < b.k ? -1 : 1); }).forEach(function (o) {
        var t = ms(o.at), x = [t, t + Math.max(1, +o.r.min || 0) * 60000], d = String(o.at).slice(0, 10);
        if (!moved[o.k] && (dead[o.k] || o.own && dead['lumen ' + String(o.at).slice(0, 16)]) && !by(live, o.at, x, half)) return;
        if (by(kept, o.at, x, half)) return;
        (kept[d] = kept[d] || []).push(x); on[o.k] = 1;
      });
    LAST = { H: H, log: log, n: log.length, k: ks.length, rev: rev, on: on, at: moved };
    return LAST;
  }
  function counts(id, rec) { return !!rec && (id.indexOf('lumen-') !== 0 || rec.ex === 1); }
  /* The day a session counts for: the day its workout is logged on. Lumen's day starts at 3 AM unless changed (store.js
     dayOf), so a workout at half past midnight belongs to the evening before, in the log and here alike. Before 0.133.4
     its zone minutes showed up a day later than the workout they came from. */
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null), SCD = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null);
  function startOf(S) { return LS && LS.dayStartOf ? LS.dayStartOf(S) : 180; }
  // Before the day's start. A stamp with no time in it, or one that can't be read, is not early.
  function early(at, ds) { return at.length >= 16 && at.charCodeAt(10) === 84 && +at.slice(11, 13) * 60 + +at.slice(14, 16) < ds; }
  function dayOf(S, at) { at = String(at); var c = at.slice(0, 10); return early(at, startOf(S)) ? SCD.addDays(c, -1) : c; }
  function stamp(ms, off) { var d = new Date(ms + (off || 0) * 1000); return d.toISOString().slice(0, 16); }
  // Keep the bands from a Health Connect read. Returns how many sessions were new or changed.
  function collect(S, raw, today) {
    var n = 0, keep = today ? new Date(Date.parse(today + 'T12:00:00Z') - KEEP * 864e5).toISOString().slice(0, 10) : '';
    if (!S.hrz || typeof S.hrz !== 'object' || Array.isArray(S.hrz)) S.hrz = {};
    (raw && raw.ex || []).forEach(function (x) {
      if (!x || !x.hrz || !Number.isFinite(x.s) || !(x.min > 0)) return;
      var id = 'hc-' + String(x.o || 'app').replace(/[^\w.]/g, '').slice(0, 60) + '-' + x.s, at = stamp(x.s, x.off || 0);
      var rec = { at: at, min: Math.round(x.min), name: String(x.title || '').slice(0, 60), bins: x.hrz };
      if (JSON.stringify(S.hrz[id]) !== JSON.stringify(rec)) { S.hrz[id] = rec; n++; }
    });
    if (keep) Object.keys(S.hrz).forEach(function (k) { if (!S.hrz[k] || !(S.hrz[k].at >= keep)) delete S.hrz[k]; });
    return n;
  }
  // Minutes in each zone on one day (index 0 below zone 1), or null when no session that day had heart rate.
  function day(S, d) {
    var max = maxHr(S); if (!max || !S.hrz) return null;
    // Trends asks this for every day it draws, so the two dates a session can carry are found once, not for each session.
    var out = null, on = counted(S), ds = startOf(S), next = ds > 0 ? SCD.addDays(d, 1) : '';
    Object.keys(S.hrz).forEach(function (k) {
      var r = S.hrz[k]; if (!on[k]) return;
      var at = String(atOf(S, k, r)), c = at.slice(0, 10); if (c === d ? early(at, ds) : c !== next || !early(at, ds)) return;
      var z = split(r.bins, max); out = out || [0, 0, 0, 0, 0, 0];
      for (var i = 0; i < 6; i++) out[i] += z[i] / 60;
    });
    return out;
  }
  // With all, sessions that don't count are found too.
  // The session recorded during a logged workout, for its own zone line: they share a third of the shorter one at
  // least, and the one that shares the most wins. A workout right after another never borrows its heart rate.
  function sessionFor(S, e, all) {
    if (!S.hrz || !e || !e.at) return null;
    if (e.hr && S.hrz[e.hr]) return all || counts(e.hr, S.hrz[e.hr]) ? { id: e.hr, rec: S.hrz[e.hr] } : null;
    var t = Date.parse(e.at.slice(0, 16) + ':00Z'), em = (e.min > 0 ? e.min : 30) * 60000, best = null;
    if (!isFinite(t)) return null;
    // Only a session within a day of the workout can overlap it, and the dates say so without reading every time.
    var lo = new Date(t - 864e5).toISOString().slice(0, 10), hi = new Date(t + em).toISOString().slice(0, 10);
    Object.keys(S.hrz).forEach(function (k) {
      var r = S.hrz[k]; if (!r || !all && !counts(k, r) || look(S).at[k]) return; // one another workout names is that one's
      var d = String(r.at).slice(0, 10); if (!(r.min > 1440) && (d < lo || d > hi)) return;
      var s = Date.parse(String(r.at).slice(0, 16) + ':00Z'), rm = r.min * 60000;
      var over = Math.min(t + em, s + rm) - Math.max(t, s);
      if (over > 0 && 3 * over >= Math.min(em, rm) && (!best || over > best.over || over === best.over && Math.abs(s - t) < best.gap)) best = { over: over, gap: Math.abs(s - t), id: k, r: r };
    });
    return best && { id: best.id, rec: best.r };
  }
  function forEntry(S, e) {
    var max = maxHr(S), x = max ? sessionFor(S, e) : null;
    return x && split(x.rec.bins, max).map(function (y) { return y / 60; });
  }
  // The average heart rate of a session's bands, or null.
  function average(bins) {
    var n = 0, sum = 0; Object.keys(bins || {}).forEach(function (b) { var s = +bins[b]; if (s > 0) { n += s; sum += s * (+b + 2); } }); // b to b + 4: the middle is b + 2
    return n ? Math.round(sum / n) : null;
  }
  // Totals over days from..to (inclusive): minutes per zone and how many sessions had heart rate.
  function span(S, from, to) {
    var max = maxHr(S), out = { mins: [0, 0, 0, 0, 0, 0], sessions: 0, max: max };
    if (!max || !S.hrz) return out;
    var on = counted(S);
    Object.keys(S.hrz).forEach(function (k) {
      var r = S.hrz[k], d = r ? dayOf(S, atOf(S, k, r)) : ''; if (!on[k] || d < from || d > to) return;
      var z = split(r.bins, max); out.sessions++;
      for (var i = 0; i < 6; i++) out.mins[i] += z[i] / 60;
    });
    return out;
  }
  // The whole beats each zone covers, the way zoneOf counts them: 112.2 is where zone 2 starts, so 113 is its first beat.
  function first(max, e) { return Math.ceil(max * e - 1e-9); }
  function ranges(max) { return EDGES.map(function (e, i) { return [first(max, e), i < 4 ? first(max, EDGES[i + 1]) - 1 : null]; }); }

  var api = { recovery: recovery, recoveries: recoveries, usualDrop: usualDrop, EDGES: EDGES, NAMES: NAMES, maxHr: maxHr, zoneOf: zoneOf, split: split, collect: collect, day: day, forEntry: forEntry, sessionFor: sessionFor, counts: counts, average: average, span: span, ranges: ranges, bands: bands, summary: summary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenZones = api;
})(this);

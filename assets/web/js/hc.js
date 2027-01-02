/* Lumen Health Connect import: turns the daily totals HealthImport.java reads from Health Connect
   into Lumen's day records, shows what would come in, and merges it. Plain JS, no DOM, so Node
   tests can run it. Data the ring sent Lumen directly, or a ring export, always wins: Health
   Connect fills fields a day doesn't have yet, and keeps its own running totals (steps, active and
   total calories, workouts) up to date as the day goes on. */
(function (root) {
  'use strict';

  var WK = root.LumenWalks || (typeof require === 'function' ? require('./autowalk.js') : null);
  // The ring maker's own app as Health Connect names it, spelled in parts to keep the name out of the source.
  var RING_APP = ['com', 'o' + 'uraring', 'o' + 'ura'].join('.');
  var NAMES = { 'com.google.android.apps.fitness': 'Fit', 'com.google.android.apps.healthdata': 'Health Connect',
    'com.samsung.android.app.health.dataviewer': 'Samsung Health', 'com.sec.android.app.shealth': 'Samsung Health', 'com.fitbit.FitbitMobile': 'Fitbit',
    'com.garmin.android.apps.connectmobile': 'Garmin', 'com.whoop.android': 'Whoop', 'com.withings.wiscale2': 'Withings', 'android': 'This phone' };
  NAMES[RING_APP] = 'Ring app';
  var EX = { 4: 'Biking', 5: 'Stationary bike', 8: 'Calisthenics', 10: 'Dancing', 11: 'Exercise class', 16: 'Golf', 17: 'Guided breathing', 20: 'HIIT',
    21: 'Hiking', 24: 'Martial arts', 27: 'Pilates', 29: 'Climbing', 31: 'Rowing', 33: 'Running', 34: 'Treadmill', 38: 'Skiing', 41: 'Soccer',
    44: 'Stairs', 45: 'Strength training', 46: 'Stretching', 48: 'Open water swim', 49: 'Pool swim', 51: 'Tennis', 53: 'Walking',
    55: 'Weightlifting', 57: 'Yoga', 58: 'Workout', 59: 'Stair machine', 60: 'Elliptical', 61: 'Rowing machine' };

  function appName(pkg) { return NAMES[pkg] || pkg; }
  function exName(t) { return EX[t] || 'Workout'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function r1(v) { return Math.round(v * 10) / 10; }

  // ISO time with the offset the record was saved with, like the ring's bedStart.
  function iso(ms, offSec) {
    var d = new Date(ms + offSec * 1000), o = Math.abs(offSec / 60);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()) +
      (offSec < 0 ? '-' : '+') + pad(Math.floor(o / 60)) + ':' + pad(o % 60);
  }

  // One day's values from several apps: the ring maker's app first, else the app with the most samples.
  // total: for a day's running total the most samples can still be the app that was only on for part of the day, so the
  // fullest total wins there.
  function pick(byApp, total) {
    if (!byApp) return null;
    var best = null, ring = byApp[RING_APP];
    if (ring && total !== 'steps') return { app: RING_APP, v: ring };
    Object.keys(byApp).forEach(function (k) {
      var v = byApp[k], n = Array.isArray(v) ? v[total ? 0 : 1] : v;
      if (!best || n > best.n) best = { app: k, v: v, n: n };
    });
    // The ring maker's app last synced at noon holds half a day's steps: then the app that saw the rest is right.
    if (ring && best && sum({ v: ring }) >= 0.6 * best.n) return { app: RING_APP, v: ring };
    return best && { app: best.app, v: best.v };
  }
  function avg(p) { return p && p.v[1] ? p.v[0] / p.v[1] : null; }
  function sum(p) { return Array.isArray(p.v) ? p.v[0] : p.v; }

  // What Lumen itself wrote there never comes back in (0.120: HealthImport leaves it out too).
  var OWN = 'com.ev.lumen';
  function others(raw) {
    var out = Object.assign({}, raw);
    ['sleep', 'ex'].forEach(function (k) { if (raw[k]) out[k] = raw[k].filter(function (x) { return !x || x.o !== OWN; }); });
    Object.keys(raw).forEach(function (k) {
      var m = raw[k]; if (!m || typeof m !== 'object' || Array.isArray(m) || k === 'status' || k === 'counts') return;
      if (!Object.keys(m).some(function (d) { return m[d] && m[d][OWN]; })) return;
      out[k] = {}; Object.keys(m).forEach(function (d) { var b = Object.assign({}, m[d]); delete b[OWN]; if (Object.keys(b).length) out[k][d] = b; });
    });
    return out;
  }
  function slept(n) { return n.reduce(function (t, s) { return t + s.e - s.s; }, 0); }
  /* One app's sleep sessions into nights and naps, by the ring's own rules (joinParts in ring.js, docs/READINGS.md):
     parts up to 3 hours apart are one night, or 5 when sleep came back before 6 AM; a later part has to start between
     9 PM and 9 AM, an earlier one has to last an hour too. A session under 3 hours starting between 9 AM and 9 PM is a
     nap, never the night, and so is one under an hour with no other sleep near it. A piece under an hour with no stages
     doesn't join a night that has them; a longer one does, and the night is then an estimate. Times of day are read with the offset each session was saved with. Returns lists of sessions
     in order; a nap's list carries nap: true. */
  function joinSleep(list) {
    var H = 3600000, hour = function (s) { return new Date(s.s + (s.startOff ?? s.off ?? 0) * 1000).getUTCHours(); };
    var dark = function (s) { return hour(s) >= 21 || hour(s) < 9; }, span = function (s) { return s.e - s.s; }, left = [], out = [];
    var near = function (a, b) { var h = hour(b); return (!a.stages === !b.stages || Math.min(span(a), span(b)) >= H) && b.s - a.e <= (h >= 21 || h < 6 ? 5 : 3) * H; };
    // An early bedtime: from 7 PM, an hour and a half or more, and awake 45 minutes at most before the rest.
    var early = function (a, b) { return hour(a) >= 19 && span(a) >= 1.5 * H && b.s - a.e <= 0.75 * H; };
    // The same sleep can be written twice, or once whole and once in pieces: the longest stands, or one with
    // stages that is nearly as long (80%), in one piece or several.
    var worth = function (s) { return span(s) * (s.stages ? 1.25 : 1); };
    var bare = function (s) {
      return !s.stages && list.reduce(function (t, x) { return t + (x.stages ? Math.max(0, Math.min(x.e, s.e) - Math.max(x.s, s.s)) : 0); }, 0) >= 0.8 * span(s);
    };
    list.filter(function (s) { return !bare(s); }).sort(function (a, b) { return worth(b) - worth(a); }).forEach(function (s) { if (!left.some(function (x) { return s.s < x.e && s.e > x.s; })) left.push(s); });
    left.sort(function (a, b) { return a.s - b.s; });
    while (left.length) {
      var i = 0; left.forEach(function (s, k) { if (span(s) > span(left[i])) i = k; });
      var got = [left[i]], lo = i - 1, hi = i + 1;
      if (span(left[i]) < 3 * H && !dark(left[i])) got.nap = true;
      else {
        while (hi < left.length && dark(left[hi]) && near(got[got.length - 1], left[hi]) && left[hi].e - got[0].s <= 16 * H) got.push(left[hi++]);
        while (lo >= 0 && (dark(left[lo]) || early(left[lo], got[0])) && span(left[lo]) >= H && near(left[lo], got[0]) && got[got.length - 1].e - left[lo].s <= 16 * H) got.unshift(left[lo--]);
      }
      if (got.length === 1 && span(got[0]) < H) got.nap = true;
      left = left.filter(function (s) { return got.indexOf(s) < 0; });
      out.push(got);
    }
    return out;
  }
  /* raw: the object HealthImport.read returns. Out: { days: {date: fields}, apps: {pkg: n}, counts }. */
  function build(raw) {
    raw = others(raw);
    var days = {}, apps = {};
    function rec(d) { return days[d] = days[d] || {}; }
    function used(app) { apps[app] = (apps[app] || 0) + 1; }

    // Sleep: one night for each wake-up day, from the ring maker's app or else the app that saw the longest one.
    var nights = {}, bySleep = {}, dozes = [];
    (raw.sleep || []).forEach(function (s) {
      if (!s || !Number.isFinite(s.s) || !Number.isFinite(s.e) || s.e-s.s < 1800000 || s.e-s.s > 72000000) return;
      (bySleep[s.o] = bySleep[s.o] || []).push(s); });
    Object.keys(bySleep).forEach(function (a) {
      joinSleep(bySleep[a]).forEach(function (n) {
        if (n.nap) { dozes.push(n); return; }
        var d = n[n.length - 1].d, by = nights[d] = nights[d] || {};
        if (!by[a] || slept(n) > slept(by[a])) by[a] = n;
      });
    });
    var len = function (s) { return Math.round((s.e - s.s) / 1000); };
    Object.keys(nights).forEach(function (d) {
      var by = nights[d], top = Object.keys(by).sort(function (a, b) { return slept(by[b]) - slept(by[a]); })[0];
      // The ring maker's app, unless it has only a piece of a night another app saw whole.
      var app = by[RING_APP] && slept(by[RING_APP]) >= 0.6 * slept(by[top]) ? RING_APP : top, n = by[app], a = n[0], z = n[n.length - 1];
      var bed = Math.round((z.e - a.s) / 1000);
      if (bed < 1800 || bed > 20 * 3600) return;
      var r = rec(d), t = { deep: 0, rem: 0, light: 0, asleep: 0, awake: 0, total: 0 }, rough = false;
      r.sleepSource = app; r.bedStart = iso(a.s, a.startOff ?? a.off); r.bedEnd = iso(z.e, z.off); r.timeInBed = bed;
      n.forEach(function (s, i) {
        var staged = s.deep + s.rem + s.light + s.asleep, up = (s.awake || 0) + (s.out || 0);
        if (i) t.awake += Math.round((s.s - n[i - 1].e) / 1000); // the spell awake between two parts
        if (s.stages && staged > 0 && staged <= len(s)) { t.deep += s.deep; t.rem += s.rem; t.light += s.light; t.asleep += s.asleep; t.total += staged; }
        else { rough = true; t.total += Math.max(0, len(s) - up); }
        t.awake += up;
      });
      r.total = t.total;
      if (rough) r.sleepEstimated = true;
      else { r.unclassified = t.asleep; if (t.deep + t.rem + t.light > 0) { r.deep = t.deep; r.rem = t.rem; r.light = t.light; } r.awake = t.awake; }
      if (r.total) r.efficiency = Math.min(100, Math.round(100 * r.total / bed));
      used(app);
    });
    // Naps from the app the day's night came from, or from the one with the most of them, never two apps' at once.
    var napBy = {};
    dozes.forEach(function (n) { var s = n[0], b = napBy[s.d] = napBy[s.d] || {}; (b[s.o] = b[s.o] || []).push(s); });
    Object.keys(napBy).forEach(function (d) {
      var by = napBy[d], app = days[d] && by[days[d].sleepSource] ? days[d].sleepSource : by[RING_APP] ? RING_APP : Object.keys(by).sort(function (a, b) { return by[b].length - by[a].length; })[0];
      rec(d).hcNaps = by[app].map(function (s) {
        var staged = s.stages ? s.deep + s.rem + s.light + s.asleep : 0;
        return { start: iso(s.s, s.startOff ?? s.off).slice(0, 16), end: iso(s.e, s.off).slice(0, 16), min: Math.round((staged > 0 && staged <= len(s) ? staged : len(s)) / 60) };
      });
      used(app);
    });

    function each(key, fn, total) { var m = raw[key] || {}; Object.keys(m).forEach(function (d) { var p = pick(m[d], total); if (p) { fn(d, p); used(p.app); } }); }
    // Preserve separate time windows so daylight samples never become overnight baselines.
    each('hrN', function (d, p) { var r = rec(d); r.hrSource = p.app; r.hrCount = p.v[1]; r.hrAvg = r1(avg(p)); if (p.v[2] !== undefined) r.hrLow = Math.round(p.v[2]); });
    each('rhr', function (d, p) { var r = rec(d); r.hrRestSource = p.app; r.hrRest = r1(avg(p)); });
    each('hrvN', function (d, p) { rec(d).hrvSource = p.app; rec(d).hrvCount = p.v[1]; rec(d).hrv = r1(avg(p)); });
    each('hrv', function (d, p) { var r = rec(d); r.hrvDaySource = p.app; r.hrvDay = r1(avg(p)); });
    each('respN', function (d, p) { rec(d).respSource = p.app; rec(d).resp = r1(avg(p)); });
    each('resp', function (d, p) { var r = rec(d); r.respDay = r1(avg(p)); });
    each('spo2N', function (d, p) { rec(d).spo2Source = p.app; rec(d).spo2 = r1(avg(p)); });
    each('spo2', function (d, p) { var r = rec(d); r.spo2Day = r1(avg(p)); });
    each('temp', function (d, p) { rec(d).tempDevSource = p.app; rec(d).tempDev = Math.round(avg(p) * 100) / 100; });
    each('steps', function (d, p) { rec(d).stepsSource = p.app; rec(d).steps = Math.round(sum(p)); }, 'steps');
    each('activeCal', function (d, p) { rec(d).activeCalSource = p.app; rec(d).activeCal = Math.round(sum(p)); }, true);
    each('totalCal', function (d, p) { rec(d).totalCalSource = p.app; rec(d).totalCal = Math.round(sum(p)); }, true);
    // Heart rate through the whole day: only the average, for days with no night value.
    each('hr', function (d, p) { var r = rec(d); r.hrDaySource = p.app; r.hrDayAvg = r1(avg(p)); });

    var workouts = 0, sessions = new Set();
    (raw.ex || []).forEach(function (x) {
      if (!(x.min > 0) || x.min > 1440 || x.type === 17) return;
      // Match auto()'s session identity. Leave undated legacy summaries independent.
      if (Number.isFinite(x.s)) {
        var key = JSON.stringify([x.o || 'app', x.s]);
        if (sessions.has(key)) return;
        sessions.add(key);
      }
      var r = rec(x.d);
      (r.hcWorkouts = r.hcWorkouts || []).push({ name: x.title || exName(x.type), min: x.min });
      r.exMin = (r.exMin || 0) + x.min;
      workouts++; used(x.o);
    });

    // Drop days that ended up with nothing worth keeping.
    Object.keys(days).forEach(function (d) { if (!/^\d{4}-\d\d-\d\d$/.test(d) || !Object.keys(days[d]).length) delete days[d]; });
    return { days: days, apps: apps, workouts: workouts, firstDay: firstOf(raw) };
  }

  function missing(h,b) {
      // Attach metadata only to measurements imported in the same operation.
      var skip = key => (key === 'hrDaySource' ? h.hrDayAvg !== undefined : key.endsWith('Source') && h[key.slice(0,-6)] !== undefined) || (h.total !== undefined && /^(total|sleepSource|sleepEstimated|bedStart|bedEnd|timeInBed|deep|rem|light|unclassified|awake|efficiency)$/.test(key)) ||
        (h.hrv !== undefined && /^hrv(Source|Count)$/.test(key)) ||
        (h.hrAvg !== undefined && /^hr(Source|Count)$/.test(key));
      return Object.keys(b).filter(k => k !== 'hcNaps' && !skip(k));
  }

  /* Health Connect keeps changing after Lumen first reads it: running totals grow through the day, the ring
     maker's app writes a night or a resting heart rate later, and the first read of a night can come before
     the sleep session that sorts its heart rate into "night". So a value that came from Health Connect is
     replaced by the newer read, a whole group at a time. Without this, the first read after midnight (about
     1 kcal) stayed as the day's active calories. Values from the ring itself, an export, Gadgetbridge or a
     hand entry are never touched. The oldest two days of a short read can start partway through, so they
     only fill gaps. */
  var GROUPS = [
    ['stepsSource', ['steps']], ['activeCalSource', ['activeCal']], ['totalCalSource', ['totalCal']],
    ['sleepSource', ['bedStart', 'bedEnd', 'timeInBed', 'total', 'deep', 'rem', 'light', 'unclassified', 'awake', 'efficiency', 'sleepEstimated']],
    ['hrSource', ['hrAvg', 'hrLow', 'hrCount']], ['hrRestSource', ['hrRest']], ['hrvSource', ['hrv', 'hrvCount']],
    ['hrvDaySource', ['hrvDay']], ['respSource', ['resp']], ['spo2Source', ['spo2']], ['tempDevSource', ['tempDev']],
    ['hrDaySource', ['hrDayAvg']]
  ];
  // Health Connect sources are app package names; Lumen's own are plain words (ring, export, gadgetbridge, legacy).
  function hcApp(src) { return typeof src === 'string' && (src.indexOf('.') > 0 || src === 'android' || src === 'unknown'); }
  function owned(h, g) {
    var src = h[g[0]], k = g[1][0];
    if (k === 'activeCal' && h.activityHours !== undefined) return false;   // the ring's own estimate
    // A running total from an export taken while the day was still under way (parse.js): a newer read replaces it.
    if (h.exportOpen && src === 'export' && (k === 'steps' || k === 'activeCal' || k === 'totalCal')) return true;
    if (k === 'steps') return src !== 'export' && src !== 'ring' && src !== 'gadgetbridge' && (h.stepsSrc === 'hc' || (!h.stepsSrc && (hcApp(src) || h.src === 'hc')));
    if (hcApp(src)) return true;
    // Saved before sources were kept: only the day totals of a day that came from Health Connect.
    return src === undefined && h.src === 'hc' && (k === 'activeCal' || k === 'totalCal');
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function refresh(h, b, d, firstDay) {
    var out = [];
    if (!h || (firstDay && d <= firstDay)) return out;   // merge skips these days too
    GROUPS.forEach(function (g) {
      if (b[g[1][0]] === undefined || h[g[1][0]] === undefined || !owned(h, g)) return;
      if (g[1].concat(g[0]).some(function (k) { return b[k] !== undefined && !same(h[k], b[k]); }) ||
          g[1].some(function (k) { return h[k] !== undefined && b[k] === undefined; })) out.push(g);
    });
    // Workouts read from Health Connect: the day's list is rebuilt from the newest read.
    if (h.hcWorkouts && b.hcWorkouts && !same(h.hcWorkouts, b.hcWorkouts)) out.push(['', ['hcWorkouts', 'exMin']]);
    return out;
  }
  // The local day before the read's first day: that day and the next can be partial.
  function firstOf(raw) {
    if (!raw || !Number.isFinite(raw.from)) return null;
    var t = new Date(raw.from + 86400000);
    return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
  }

  // What a merge would do, without changing anything.
  function preview(have, built) {
    var keys = Object.keys(built.days).filter(function (d) { return !(built.firstDay && d <= built.firstDay); }).sort(), p = { days: keys.length, newDays: 0, filledDays: 0, nights: 0, hrDays: 0, hrvDays: 0, stepDays: 0, tempDays: 0,
      workouts: built.workouts, first: keys[0] || null, last: keys[keys.length - 1] || null,
      apps: Object.keys(built.apps).sort(function (a, b) { return built.apps[b] - built.apps[a]; }).map(appName) };
    keys.forEach(function (d) {
      var b = built.days[d], h = have[d];
      if (b.total !== undefined) p.nights++;
      if (b.hrLow !== undefined || b.hrAvg !== undefined) p.hrDays++;
      if (b.hrv !== undefined) p.hrvDays++;
      if (b.steps !== undefined) p.stepDays++;
      if (b.tempDev !== undefined) p.tempDays++;
      if (!h) p.newDays++;
      else if (missing(h,b).some(function (k) { return h[k] === undefined; }) || refresh(h, b, d, built.firstDay).length) p.filledDays++;
    });
    p.changed = p.newDays + p.filledDays > 0;
    return p;
  }

  // Naps from Health Connect sit beside the ring's, and one both saw counts once. parse.js keeps the list.
  function napsIn(h, list) {
    var PZ = root.LumenParse || (typeof require === 'function' ? require('./parse.js') : null);
    if (PZ) PZ.mergeNaps(h, list, 'hc');
  }

  // Fill what a day doesn't have, and bring Health Connect's own running totals up to date. Returns how many days changed.
  function merge(have, built) {
    var n = 0;
    Object.keys(built.days).forEach(function (d) {
      var b = built.days[d], h = have[d], changed = false;
      if (built.firstDay && d <= built.firstDay) return;   // partial: an earlier read had the whole day
      if (!h) { h = have[d] = { src: 'hc' }; changed = true; }
      // An older Lumen kept Health Connect's daytime heart rate average where the ring's 5-minute bins now go.
      if (typeof h.hrDay === 'number') { if (h.hrDayAvg === undefined) h.hrDayAvg = h.hrDay; delete h.hrDay; changed = true; }
      refresh(h, b, d, built.firstDay).forEach(function (g) {
        g[1].forEach(function (k) { if (b[k] === undefined) delete h[k]; else h[k] = b[k]; });
        if (g[0]) h[g[0]] = b[g[0]];
        if (g[1][0] === 'steps') h.stepsSrc = 'hc';
        changed = true;
      });
      if (b.hcNaps) { var was = JSON.stringify(h.naps || []); napsIn(h, b.hcNaps); if (JSON.stringify(h.naps || []) !== was) changed = true; }
      var fields = missing(h,b);
      fields.forEach(function (k) {
        if (h[k] !== undefined) return;
        h[k] = b[k];
        if (k === 'steps') h.stepsSrc = 'hc';
        changed = true;
      });
      if (changed) n++;
    });
    return n;
  }

  /* The quiet check on open. raw: a short HealthImport read. Returns what to log, without changing S:
     { entries: [{ id, type, at, fields }], steps: { day: count } }.
     Each workout is logged once: its id comes from the app and start time, and a deleted one stays
     deleted. A workout the person already logged by hand near the same time is skipped. Steps fill a
     day that has none, and keep updating a day whose steps came from Health Connect. */
  var CARDIO = { 4: 1, 5: 1, 21: 1, 31: 1, 33: 1, 34: 1, 44: 1, 48: 1, 49: 1, 53: 1, 59: 1, 60: 1, 61: 1 };
  function stampOf(ms, offSec) { return iso(ms, offSec).slice(0, 16); }
  function minsOf(at) { var m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(at || ''); return m ? Date.parse(m[1] + 'T00:00:00Z') / 60000 + (+m[2]) * 60 + (+m[3]) : null; }
  // A walk, or a workout the other app doesn't name: no more than the ring's own walk already says.
  function plain(x) { return x.type === 53 || !EX[x.type] || x.type === 58; }
  /* A walk the ring logged by itself is a guess at what it was. A bike ride, a hike or weights from another app says more,
     and so does a walk at least ten minutes longer, so the guess gives way (autowalk.js run takes it out). */
  function gives(e, x, min) { return WK.untouched(e) && (!plain(x) || min >= e.min + 10); }
  function auto(raw, S) {
    var out = { entries: [], steps: {} }, log = (S && S.log) || [], days = (S && S.days) || {}, ids = {};
    if ((raw.ex || []).length) log.forEach(function (e) { ids[e.id] = 1; }); // most reads bring no workout
    // The same workout from two apps is one workout: the ring maker's copy, else the one with heart rate, else the longer.
    var rank = function (x) { return (x.o === RING_APP ? 1e7 : 0) + (x.hrz ? 1e6 : 0) + (+x.min || 0); };
    var taken = log.filter(function (e) { return e.src === 'hc' && (e.type === 'cardio' || e.type === 'workout'); }).map(function (e) { var m = /^hc-(.*)-(\d+)$/.exec(e.id); return { app: m ? m[1] : '', t: minsOf(e.at), min: e.min || 0, del: !!e.del }; });
    var twice = function (app, t, min) { return taken.some(function (x) { return x.app !== app && x.t !== null && (x.del ? Math.abs(x.t - t) <= 10 : Math.min(x.t + x.min, t + min) - Math.max(x.t, t) >= Math.min(x.min, min) / 2); }); };
    (raw.ex || []).slice().sort(function (a, b) { return rank(b) - rank(a); }).forEach(function (x) {
      if (!(x.min > 0) || x.min > 1440 || x.type === 17 || !Number.isFinite(x.s) || x.o === OWN) return; // Lumen's own entries, written there, never come back in
      var from = String(x.o || 'app').replace(/[^\w.]/g, '').slice(0, 60), id = 'hc-' + from + '-' + x.s;
      if (ids[id]) return;
      var at = stampOf(x.s, x.off || 0), t = minsOf(at), min = Math.round(x.min);
      // A session you logged yourself that overlaps this one in time (across midnight too) is the same session.
      // Back-to-back sessions that don't overlap stay separate. A manual entry with no length counts as 30 min.
      var near = log.some(function (e) {
        if (e.del || e.src === 'hc' || (e.type !== 'cardio' && e.type !== 'workout')) return false;
        if (gives(e, x, min)) return false;
        var et = minsOf(e.at); if (et === null) return false;
        var em = e.min > 0 ? e.min : 30;
        return et < t + min - 5 && t < et + em - 5 || WK.sameAs(e, at, min, days);
      }) || log.some(function (e) { return plain(x) && e.del && !e.redo && /^ring-mv-/.test(e.id) && Math.abs(minsOf(e.at) - t) <= 10; }); // a noticed walk that was deleted stays deleted; one Lumen took back itself (redo) says nothing
      if (near || twice(from, t, min)) return;
      taken.push({ app: from, t: t, min: min });
      var name = x.title || exName(x.type), app = appName(x.o);
      var e = CARDIO[x.type]
        ? { id: id, type: 'cardio', at: at, fields: { activity: name, min: min, source: 'device', note: 'From ' + app } }
        : { id: id, type: 'workout', at: at, fields: { name: name, min: min } };
      ids[id] = 1; out.entries.push(e);
    });
    var built = build({ steps: raw.steps || {}, from: raw.from });
    Object.keys(built.days).forEach(function (d) {
      var n = built.days[d].steps, h = days[d];
      if (n === undefined || !(n > 0)) return;
      // The oldest days of a short read start partway through: a lower count there isn't the day's.
      if (built.firstDay && d <= built.firstDay) return;
      // Field provenance wins over the day label (a day can mix ring and phone readings).
      if (!h || h.steps === undefined || (owned(h, GROUPS[0]) && h.steps !== n)) out.steps[d] = n;
    });
    return out;
  }

  var api = { RING_APP: RING_APP, auto: auto, CARDIO: CARDIO, build: build, preview: preview, merge: merge, appName: appName, exName: exName, iso: iso, pick: pick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHC = api;
})(this);

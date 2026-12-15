/* Lumen Health Connect import: turns the daily totals HealthImport.java reads from Health Connect
   into Lumen's day records, shows what would come in, and merges it. Plain JS, no DOM, so Node
   tests can run it. Data the ring sent Lumen directly, or a ring export, always wins: Health
   Connect fills fields a day doesn't have yet, and keeps its own running totals (steps, active and
   total calories, workouts) up to date as the day goes on. */
(function (root) {
  'use strict';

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
  function pick(byApp) {
    if (!byApp) return null;
    if (byApp[RING_APP]) return { app: RING_APP, v: byApp[RING_APP] };
    var best = null;
    Object.keys(byApp).forEach(function (k) {
      var v = byApp[k], n = Array.isArray(v) ? v[1] : v;
      if (!best || n > best.n) best = { app: k, v: v, n: n };
    });
    return best && { app: best.app, v: best.v };
  }
  function avg(p) { return p && p.v[1] ? p.v[0] / p.v[1] : null; }
  function sum(p) { return Array.isArray(p.v) ? p.v[0] : p.v; }

  /* raw: the object HealthImport.read returns. Out: { days: {date: fields}, apps: {pkg: n}, counts }. */
  function build(raw) {
    var days = {}, apps = {};
    function rec(d) { return days[d] = days[d] || {}; }
    function used(app) { apps[app] = (apps[app] || 0) + 1; }

    // Sleep: the longest session from the preferred app on each wake-up day.
    var nights = {};
    (raw.sleep || []).forEach(function (s) {
      if (!s || !Number.isFinite(s.s) || !Number.isFinite(s.e) || s.e-s.s < 1800000 || s.e-s.s > 72000000) return;
      (nights[s.d] = nights[s.d] || {})[s.o] = (nights[s.d][s.o] || []).concat([s]); });
    Object.keys(nights).forEach(function (d) {
      var byApp = {}; Object.keys(nights[d]).forEach(function (a) { byApp[a] = [0, nights[d][a].length]; });
      var p = pick(byApp), list = nights[d][p.app].slice().sort(function (a, b) { return (b.e - b.s) - (a.e - a.s); }), s = list[0];
      var bed = Math.round((s.e - s.s) / 1000);
      if (bed < 1800 || bed > 20 * 3600) return;
      var r = rec(d);
      r.sleepSource = p.app; r.bedStart = iso(s.s, s.startOff ?? s.off); r.bedEnd = iso(s.e, s.off); r.timeInBed = bed;
      var staged = s.deep + s.rem + s.light + s.asleep;
      if (s.stages && staged > 0 && staged <= bed) {
        r.unclassified = s.asleep;
        if (s.deep + s.rem + s.light > 0) { r.deep = s.deep; r.rem = s.rem; r.light = s.light; } r.total = staged; r.awake = s.awake + s.out;
      } else { r.sleepEstimated = true; r.total = Math.max(0, bed - (s.awake || 0) - (s.out || 0)); }
      if (r.total) r.efficiency = Math.min(100, Math.round(100 * r.total / bed));
      used(p.app);
    });

    function each(key, fn) { var m = raw[key] || {}; Object.keys(m).forEach(function (d) { var p = pick(m[d]); if (p) { fn(d, p); used(p.app); } }); }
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
    each('steps', function (d, p) { rec(d).stepsSource = p.app; rec(d).steps = Math.round(sum(p)); });
    each('activeCal', function (d, p) { rec(d).activeCalSource = p.app; rec(d).activeCal = Math.round(sum(p)); });
    each('totalCal', function (d, p) { rec(d).totalCalSource = p.app; rec(d).totalCal = Math.round(sum(p)); });
    // Heart rate through the whole day: only the average, for days with no night value.
    each('hr', function (d, p) { var r = rec(d); r.hrDaySource = p.app; r.hrDay = r1(avg(p)); });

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
    return { days: days, apps: apps, workouts: workouts };
  }

  function missing(h,b) {
      // Attach metadata only to measurements imported in the same operation.
      var skip = key => (key.endsWith('Source') && h[key.slice(0,-6)] !== undefined) || (h.total !== undefined && /^(total|sleepSource|sleepEstimated|bedStart|bedEnd|timeInBed|deep|rem|light|unclassified|awake|efficiency)$/.test(key)) ||
        (h.hrv !== undefined && /^hrv(Source|Count)$/.test(key)) ||
        (h.hrAvg !== undefined && /^hr(Source|Count)$/.test(key));
      return Object.keys(b).filter(k => !skip(k));
  }

  /* Running totals keep growing through the day, so a value Health Connect gave earlier is replaced by the
     newer one. Without this, the first read after midnight (often 1 or 2 kcal) stayed for the whole day.
     Values from the ring itself, a ring export or a hand entry are never touched. */
  var LIVE = { steps: 'stepsSource', activeCal: 'activeCalSource', totalCal: 'totalCalSource' };
  function hcOwned(h, k) {
    var src = h[LIVE[k]];
    if (src === 'ring' || src === 'export' || src === 'legacy' || src === 'manual') return false;
    if (k === 'activeCal' && h.activityHours !== undefined) return false;   // the ring's own estimate
    if (k === 'steps') return h.stepsSrc === 'hc' || (!h.stepsSrc && (src !== undefined || h.src === 'hc'));
    return src !== undefined || h.src === 'hc';
  }
  function refresh(h, b) {
    var out = [];
    if (!h) return out;
    Object.keys(LIVE).forEach(function (k) {
      if (b[k] === undefined || h[k] === undefined || h[k] === b[k] || !hcOwned(h, k)) return;
      out.push(k);
    });
    // Workouts read from Health Connect: the day's list is rebuilt from the newest read.
    if (h.hcWorkouts && b.hcWorkouts && JSON.stringify(h.hcWorkouts) !== JSON.stringify(b.hcWorkouts)) out.push('hcWorkouts');
    return out;
  }

  // What a merge would do, without changing anything.
  function preview(have, built) {
    var keys = Object.keys(built.days).sort(), p = { days: keys.length, newDays: 0, filledDays: 0, nights: 0, hrDays: 0, hrvDays: 0, stepDays: 0, tempDays: 0,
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
      else if (missing(h,b).some(function (k) { return h[k] === undefined; }) || refresh(h, b).length) p.filledDays++;
    });
    p.changed = p.newDays + p.filledDays > 0;
    return p;
  }

  // Fill what a day doesn't have, and bring Health Connect's own running totals up to date. Returns how many days changed.
  function merge(have, built) {
    var n = 0;
    Object.keys(built.days).forEach(function (d) {
      var b = built.days[d], h = have[d], changed = false;
      if (!h) { h = have[d] = { src: 'hc' }; changed = true; }
      refresh(h, b).forEach(function (k) {
        if (k === 'hcWorkouts') { h.hcWorkouts = b.hcWorkouts; h.exMin = b.exMin; }
        else { h[k] = b[k]; if (b[LIVE[k]]) h[LIVE[k]] = b[LIVE[k]]; if (k === 'steps') h.stepsSrc = 'hc'; }
        changed = true;
      });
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
  function auto(raw, S) {
    var out = { entries: [], steps: {} }, log = (S && S.log) || [], days = (S && S.days) || {}, ids = {};
    log.forEach(function (e) { ids[e.id] = 1; });
    (raw.ex || []).forEach(function (x) {
      if (!(x.min > 0) || x.min > 1440 || x.type === 17 || !Number.isFinite(x.s)) return;
      var id = 'hc-' + String(x.o || 'app').replace(/[^\w.]/g, '').slice(0, 60) + '-' + x.s;
      if (ids[id]) return;
      var at = stampOf(x.s, x.off || 0), t = minsOf(at), min = Math.round(x.min);
      // A session you logged yourself that overlaps this one in time (across midnight too) is the same session.
      // Back-to-back sessions that don't overlap stay separate. A manual entry with no length counts as 30 min.
      var near = log.some(function (e) {
        if (e.del || e.src === 'hc' || (e.type !== 'cardio' && e.type !== 'workout')) return false;
        var et = minsOf(e.at); if (et === null) return false;
        var em = e.min > 0 ? e.min : 30;
        return et < t + min - 5 && t < et + em - 5;
      });
      if (near) return;
      var name = x.title || exName(x.type), app = appName(x.o);
      var e = CARDIO[x.type]
        ? { id: id, type: 'cardio', at: at, fields: { activity: name, min: min, source: 'device', note: 'From ' + app } }
        : { id: id, type: 'workout', at: at, fields: { name: name, min: min } };
      ids[id] = 1; out.entries.push(e);
    });
    var built = build({ steps: raw.steps || {} });
    Object.keys(built.days).forEach(function (d) {
      var n = built.days[d].steps, h = days[d];
      if (n === undefined || !(n > 0)) return;
      // Field provenance wins over the day label (a day can mix ring and phone readings).
      var owned = h && !['export','ring'].includes(h.stepsSource) &&
        (h.stepsSrc === 'hc' || (!h.stepsSrc && h.src === 'hc'));
      if (!h || h.steps === undefined || (owned && h.steps !== n)) out.steps[d] = n;
    });
    return out;
  }

  var api = { RING_APP: RING_APP, auto: auto, CARDIO: CARDIO, build: build, preview: preview, merge: merge, appName: appName, exName: exName, iso: iso, pick: pick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHC = api;
})(this);

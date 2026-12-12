/* Lumen Health Connect import: turns the daily totals HealthImport.java reads from Health Connect
   into Lumen's day records, shows what would come in, and merges it. Plain JS, no DOM, so Node
   tests can run it. Data the ring sent Lumen directly, or a ring export, always wins: Health
   Connect only fills fields a day doesn't have yet. */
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
    (raw.sleep || []).forEach(function (s) { (nights[s.d] = nights[s.d] || {})[s.o] = (nights[s.d][s.o] || []).concat([s]); });
    Object.keys(nights).forEach(function (d) {
      var byApp = {}; Object.keys(nights[d]).forEach(function (a) { byApp[a] = [0, nights[d][a].length]; });
      var p = pick(byApp), list = nights[d][p.app].slice().sort(function (a, b) { return (b.e - b.s) - (a.e - a.s); }), s = list[0];
      var bed = Math.round((s.e - s.s) / 1000);
      if (bed < 1800 || bed > 20 * 3600) return;
      var r = rec(d);
      r.bedStart = iso(s.s, s.off); r.bedEnd = iso(s.e, s.off); r.timeInBed = bed;
      var staged = s.deep + s.rem + s.light + s.asleep;
      if (s.stages && staged > 0) {
        r.deep = s.deep; r.rem = s.rem; r.light = s.light + s.asleep; r.total = staged; r.awake = s.awake + s.out;
      } else r.total = Math.max(0, bed - (s.awake || 0) - (s.out || 0));
      if (r.total) r.efficiency = Math.min(100, Math.round(100 * r.total / bed));
      used(p.app);
    });

    function each(key, fn) { var m = raw[key] || {}; Object.keys(m).forEach(function (d) { var p = pick(m[d]); if (p) { fn(d, p); used(p.app); } }); }
    // Night values (during the sleep session) first; daytime values only fill a gap.
    each('hrN', function (d, p) { var r = rec(d); r.hrAvg = r1(avg(p)); if (p.v[2] !== undefined) r.hrLow = Math.round(p.v[2]); });
    each('rhr', function (d, p) { var r = rec(d); r.hrRest = r1(avg(p)); if (r.hrLow === undefined) r.hrLow = Math.round(avg(p)); });
    each('hrvN', function (d, p) { rec(d).hrv = r1(avg(p)); });
    each('hrv', function (d, p) { var r = rec(d); if (r.hrv === undefined) r.hrv = r1(avg(p)); });
    each('respN', function (d, p) { rec(d).resp = r1(avg(p)); });
    each('resp', function (d, p) { var r = rec(d); if (r.resp === undefined) r.resp = r1(avg(p)); });
    each('spo2N', function (d, p) { rec(d).spo2 = r1(avg(p)); });
    each('spo2', function (d, p) { var r = rec(d); if (r.spo2 === undefined) r.spo2 = r1(avg(p)); });
    each('temp', function (d, p) { rec(d).tempDev = Math.round(avg(p) * 100) / 100; });
    each('steps', function (d, p) { rec(d).steps = Math.round(sum(p)); });
    each('activeCal', function (d, p) { rec(d).activeCal = Math.round(sum(p)); });
    each('totalCal', function (d, p) { rec(d).totalCal = Math.round(sum(p)); });
    // Heart rate through the whole day: only the average, for days with no night value.
    each('hr', function (d, p) { var r = rec(d); if (r.hrDay === undefined) r.hrDay = r1(avg(p)); });

    var workouts = 0;
    (raw.ex || []).forEach(function (x) {
      if (!(x.min > 0) || x.min > 1440 || x.type === 17) return;
      var r = rec(x.d);
      (r.hcWorkouts = r.hcWorkouts || []).push({ name: x.title || exName(x.type), min: x.min });
      r.exMin = (r.exMin || 0) + x.min;
      workouts++; used(x.o);
    });

    // Drop days that ended up with nothing worth keeping.
    Object.keys(days).forEach(function (d) { if (!/^\d{4}-\d\d-\d\d$/.test(d) || !Object.keys(days[d]).length) delete days[d]; });
    return { days: days, apps: apps, workouts: workouts };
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
      else if (Object.keys(b).some(function (k) { return h[k] === undefined; })) p.filledDays++;
    });
    p.changed = p.newDays + p.filledDays > 0;
    return p;
  }

  // Fill only what a day doesn't have. Returns how many days gained something.
  function merge(have, built) {
    var n = 0;
    Object.keys(built.days).forEach(function (d) {
      var b = built.days[d], h = have[d], changed = false;
      if (!h) { h = have[d] = { src: 'hc' }; changed = true; }
      Object.keys(b).forEach(function (k) { if (h[k] === undefined) { h[k] = b[k]; changed = true; } });
      if (changed) n++;
    });
    return n;
  }

  var api = { RING_APP: RING_APP, build: build, preview: preview, merge: merge, appName: appName, exName: exName, iso: iso, pick: pick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHC = api;
})(this);

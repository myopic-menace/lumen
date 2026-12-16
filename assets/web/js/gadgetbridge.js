/* Lumen: reads a Gadgetbridge database export into Lumen's day records (the same shape as the ring and the maker's
   export, see sources.js). Gadgetbridge is the open-source companion app that talks to many rings and bands; its
   "Export database" writes one SQLite file. The phone (GadgetbridgeDb.java) copies the sample tables out of that
   file as plain rows: { gadgetbridge: 1, tables: { NAME: { cols: [...], rows: [[...]] } } }. This file turns
   those rows into nights and days. Plain JS, no DOM, so Node tests can run it.

   Tables are recognised by Gadgetbridge's own naming, so any device that follows it works without a list here:
     ..._SLEEP_SESSION_SAMPLE   TIMESTAMP (ms) to WAKEUP_TIME (ms): one night in bed
     ..._ACTIVITY_SAMPLE        TIMESTAMP (seconds), STEPS, HEART_RATE: one row a minute
     ..._HEART_RATE_SAMPLE      TIMESTAMP (ms), HEART_RATE
     ..._HRV_VALUE_SAMPLE       TIMESTAMP (ms), VALUE: RMSSD in ms
     ..._SPO2_SAMPLE            TIMESTAMP (ms), SPO2
   Sleep stages differ by device and are not read: a night is its time in bed, flagged as such (sleepEstimated,
   stagesMissing), exactly as Lumen treats a ring night that came without stages. Nothing is guessed.
   Lumen's own ring read wins: a Gadgetbridge value only fills a field that has no reading from the ring. */
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function localDay(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function localIso(ms) {
    var d = new Date(ms), off = -d.getTimezoneOffset(), sg = off >= 0 ? '+' : '-';
    off = Math.abs(off);
    return localDay(ms) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + sg + pad(Math.floor(off / 60)) + ':' + pad(off % 60);
  }
  // Gadgetbridge keeps activity samples in seconds and the newer samples in milliseconds.
  function toMs(ts) { ts = +ts; return !isFinite(ts) || ts <= 0 ? null : ts > 1e11 ? ts : ts * 1000; }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }

  function isDump(o) { return !!(o && typeof o === 'object' && o.gadgetbridge && o.tables && typeof o.tables === 'object'); }

  // Rows of every table whose name matches, as objects with lower-case keys.
  function rows(dump, re) {
    var out = [];
    Object.keys(dump.tables).forEach(function (name) {
      if (!re.test(name)) return;
      var t = dump.tables[name], cols = (t.cols || []).map(function (c) { return String(c).toLowerCase(); });
      (t.rows || []).forEach(function (r) { var o = {}; cols.forEach(function (c, i) { o[c] = r[i]; }); o._dev = name + '#' + (o.device_id === undefined ? '' : o.device_id); out.push(o); });
    });
    return out;
  }

  // Readings as [ms, value], sorted, keeping only values in range.
  function series(list, key, lo, hi) {
    var out = [];
    list.forEach(function (r) { var t = toMs(r.timestamp), v = +r[key]; if (t !== null && isFinite(v) && v >= lo && v <= hi) out.push([t, v]); });
    return out.sort(function (a, b) { return a[0] - b[0]; });
  }
  function within(s, a, b) { return s.filter(function (x) { return x[0] >= a && x[0] <= b; }).map(function (x) { return x[1]; }); }
  // The lowest 5-minute average, the way the ring's own nights count their lowest heart rate.
  function lowest5(s, a, b) {
    var buckets = {};
    s.forEach(function (x) { if (x[0] < a || x[0] > b) return; var k = Math.floor((x[0] - a) / 300000); (buckets[k] || (buckets[k] = [])).push(x[1]); });
    var lows = Object.keys(buckets).map(function (k) { return mean(buckets[k]); });
    return lows.length ? Math.min.apply(null, lows) : null;
  }

  /* dump -> { days: { 'YYYY-MM-DD': record }, nights, stepDays } */
  function toDays(dump) {
    var days = {}, nights = 0, stepDays = 0;
    if (!isDump(dump)) return { days: days, nights: 0, stepDays: 0 };
    var act = rows(dump, /ACTIVITY_SAMPLE$/i);
    var hr = series(act, 'heart_rate', 25, 220).concat(series(rows(dump, /HEART_RATE_SAMPLE$/i), 'heart_rate', 25, 220)).sort(function (a, b) { return a[0] - b[0]; });
    var hrv = series(rows(dump, /HRV_VALUE_SAMPLE$/i), 'value', 5, 300);
    var spo2 = series(rows(dump, /SPO2_SAMPLE$/i), 'spo2', 70, 100);

    // Nights: the longest session ending on each day.
    var best = {};
    rows(dump, /SLEEP_SESSION_SAMPLE$/i).forEach(function (r) {
      var a = toMs(r.timestamp), b = toMs(r.wakeup_time);
      if (a === null || b === null || b <= a || b - a < 30 * 60000 || b - a > 20 * 3600000) return;
      var d = localDay(b);
      if (!best[d] || best[d].b - best[d].a < b - a) best[d] = { a: a, b: b };
    });
    Object.keys(best).forEach(function (d) {
      var n = best[d], tib = Math.round((n.b - n.a) / 1000), rec = days[d] || (days[d] = {});
      rec.bedStart = localIso(n.a); rec.bedEnd = localIso(n.b); rec.timeInBed = tib; rec.total = tib;
      rec.sleepEstimated = true; rec.stagesMissing = true; rec.sleepSource = 'gadgetbridge';
      var h = within(hr, n.a, n.b), v = within(hrv, n.a, n.b), o = within(spo2, n.a, n.b);
      if (h.length >= 6) { rec.hrAvg = Math.round(mean(h) * 10) / 10; rec.hrLow = Math.round(lowest5(hr, n.a, n.b)); rec.hrSource = 'gadgetbridge'; }
      if (v.length >= 3) { rec.hrv = Math.round(mean(v)); rec.hrvSource = 'gadgetbridge'; }
      if (o.length >= 3) { rec.spo2 = Math.round(mean(o) * 10) / 10; rec.spo2Source = 'gadgetbridge'; }
      nights++;
    });

    // Steps: summed per local day for each device (a table, and a device id inside it), then the device that counted
    // the most that day. Two bands worn together, or one ring paired twice, count the same steps: adding them doubles.
    var perDev = {}, steps = {};
    act.forEach(function (r) { var t = toMs(r.timestamp), s = +r.steps; if (t === null || !isFinite(s) || s <= 0 || s > 5000) return; var k = localDay(t) + '|' + r._dev; perDev[k] = (perDev[k] || 0) + s; });
    Object.keys(perDev).forEach(function (k) { var d = k.slice(0, 10); if (!(steps[d] >= perDev[k])) steps[d] = perDev[k]; });
    Object.keys(steps).forEach(function (d) { var rec = days[d] || (days[d] = {}); rec.steps = Math.round(steps[d]); rec.stepsSource = 'gadgetbridge'; stepDays++; });
    return { days: days, nights: nights, stepDays: stepDays };
  }

  var SLEEP = ['bedStart', 'bedEnd', 'timeInBed', 'total', 'sleepEstimated', 'stagesMissing', 'sleepSource'];
  // Merge into the day store. A night from Lumen's own ring read is kept whole; otherwise Gadgetbridge fills what is
  // missing. Returns { rows, days, touched: [day] } like the other importers.
  function ingest(store, dump) {
    var r = toDays(dump), touched = [];
    Object.keys(r.days).forEach(function (d) {
      var g = r.days[d], cur = store[d] || (store[d] = {}), any = false;
      var ringNight = cur.sleepSource === 'ring' || (cur.total > 0 && !cur.sleepEstimated);
      Object.keys(g).forEach(function (k) {
        if (SLEEP.indexOf(k) >= 0) { if (ringNight || (cur.total > 0 && cur.sleepSource && cur.sleepSource !== 'gadgetbridge')) return; }
        else if (/Source$/.test(k)) return;
        else if (cur[k] !== undefined && cur[k] !== null && cur[k + 'Source'] !== 'gadgetbridge' && (k !== 'hrLow' && k !== 'hrAvg' || cur.hrSource !== 'gadgetbridge')) return;
        cur[k] = g[k]; any = true;
        var sk = k === 'hrLow' || k === 'hrAvg' ? 'hrSource' : k + 'Source';
        if (g[sk]) cur[sk] = g[sk];
      });
      if (any) touched.push(d);
    });
    return { rows: r.nights + r.stepDays, days: touched.length, touched: touched, nights: r.nights };
  }

  var api = { isDump: isDump, toDays: toDays, ingest: ingest, toMs: toMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LumenGadgetbridge = api;
})(this);

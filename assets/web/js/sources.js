/* Lumen data sources: one description of every night and day number Lumen keeps, so the ring read directly,
   Health Connect and imported files all land in the same shape, and every number can say where it came from.

   check(days, from) runs over a batch of day records before they are saved. A value that can't be real (a
   heart rate of 4, 30 hours of sleep, stages that add up to more than the time in bed) is left out instead of
   saved, and counted, so one bad reading can't move a baseline. Nothing is converted or invented.

   A new ring or app plugs in by producing these fields; the screens and scores never need to know which. */
(function (root) {
  'use strict';

  // k: [label, unit, min, max, which key names its source]
  var F = {
    // Sleep times are kept in seconds, as the ring and Health Connect give them.
    timeInBed: ['Time in bed', 's', 1800, 72000, 'sleepSource'],
    total: ['Sleep', 's', 0, 72000, 'sleepSource'],
    deep: ['Deep sleep', 's', 0, 36000, 'sleepSource'],
    rem: ['REM sleep', 's', 0, 36000, 'sleepSource'],
    light: ['Light sleep', 's', 0, 60000, 'sleepSource'],
    awake: ['Awake in bed', 's', 0, 60000, 'sleepSource'],
    latency: ['Time to fall asleep', 's', 0, 18000, 'sleepSource'],
    efficiency: ['Sleep efficiency', '%', 0, 100, 'sleepSource'],
    hrv: ['HRV overnight', 'ms', 5, 300, 'hrvSource'],
    hrLow: ['Lowest heart rate', 'bpm', 25, 130, 'hrSource'],
    hrAvg: ['Heart rate overnight', 'bpm', 25, 150, 'hrSource'],
    hrRest: ['Resting heart rate', 'bpm', 25, 150, 'hrRestSource'],
    resp: ['Breathing rate', '/min', 4, 40, 'respSource'],
    spo2: ['Blood oxygen overnight', '%', 70, 100, 'spo2Source'],
    tempC: ['Skin temperature', '°C', 30, 40, null],
    tempDev: ['Temperature change', '°C', -5, 5, 'tempDevSource'],
    steps: ['Steps', '', 0, 150000, 'stepsSource'],
    activeCal: ['Active calories', 'kcal', 0, 8000, 'activeCalSource']
  };
  var ORDER = Object.keys(F);
  var STAGES = ['deep', 'rem', 'light'];

  // Where a value came from, in words. Anything else is an app's package name (Health Connect names the app).
  var NAMES = { ring: 'Your ring, read by Lumen', hc: 'Health Connect', csv: 'An imported file', file: 'An imported file', json: 'An imported file', export: 'An imported file', import: 'An imported file',
    sample: 'Sample data', legacy: 'An earlier import', manual: 'You', phone: 'This phone' };
  function sourceName(s, appName) {
    if (!s) return 'Not recorded';
    if (NAMES[s]) return NAMES[s];
    // Health Connect names apps by package (com.example.app); anything else is an older label, shown as it is.
    return /\./.test(s) ? (appName ? appName(s) : s) + ' via Health Connect' : String(s);
  }
  function sourceOf(rec, k) {
    var key = F[k] && F[k][4], s = key ? rec[key] : null;
    if (k === 'steps') s = s || rec.stepsSrc;
    return s || rec.src || null;
  }

  // Check a batch of day records in place of the originals: returns { days (copies), dropped: [{ day, k, v }] }.
  function check(days, from) {
    var out = {}, dropped = [];
    Object.keys(days || {}).forEach(function (d) {
      var r = days[d];
      if (!/^\d{4}-\d\d-\d\d$/.test(d) || !r || typeof r !== 'object') return;
      var c = {};
      Object.keys(r).forEach(function (k) { c[k] = r[k]; });
      ORDER.forEach(function (k) {
        if (c[k] === undefined || c[k] === null) return;
        var v = +c[k];
        if (!isFinite(v) || v < F[k][2] || v > F[k][3]) { dropped.push({ day: d, k: k, v: c[k] }); delete c[k]; }
      });
      // Stages that don't fit the night are not stages: keep the time in bed, drop the split.
      if (c.timeInBed > 0 && STAGES.some(function (k) { return c[k] !== undefined; })) {
        var sum = STAGES.reduce(function (s, k) { return s + (+c[k] || 0); }, 0);
        if (sum > c.timeInBed * 1.05 + 300) {
          STAGES.concat(['awake']).forEach(function (k) { if (c[k] !== undefined) { dropped.push({ day: d, k: k, v: c[k] }); delete c[k]; } });
          c.stagesMissing = true;
        }
      }
      if (c.total !== undefined && c.timeInBed > 0 && c.total > c.timeInBed * 1.05 + 300) { dropped.push({ day: d, k: 'total', v: c.total }); delete c.total; delete c.efficiency; }
      if (c.hrLow !== undefined && c.hrAvg !== undefined && c.hrLow > c.hrAvg + 1) { dropped.push({ day: d, k: 'hrLow', v: c.hrLow }); delete c.hrLow; }
      // A field without its own source key gets the batch's.
      if (from) ORDER.forEach(function (k) { var key = F[k][4]; if (c[k] !== undefined && key && !c[key]) c[key] = from; });
      out[d] = c;
    });
    return { days: out, dropped: dropped };
  }

  // Every number a day holds, with where it came from: [{ k, label, value, unit, source }], in a fixed order.
  // estimated: sleep that is time in bed only (no stages came).
  function describe(rec, appName) {
    if (!rec) return [];
    return ORDER.filter(function (k) { return rec[k] !== undefined && rec[k] !== null; }).map(function (k) {
      var v = rec[k], u = F[k][1];
      return { k: k, label: F[k][0], value: v, unit: u, source: sourceName(sourceOf(rec, k), appName),
        estimated: (k === 'total' && !!rec.sleepEstimated) || (STAGES.indexOf(k) >= 0 && !!rec.stagesMissing) };
    });
  }
  // For the card: the fields grouped by source, so "Your ring: sleep, HRV, heart rate · Health Connect: steps" reads in one line each.
  function bySource(rec, appName) {
    var g = {}, order = [];
    describe(rec, appName).forEach(function (x) { if (!g[x.source]) { g[x.source] = []; order.push(x.source); } g[x.source].push(x); });
    return order.map(function (s) { return { source: s, fields: g[s] }; });
  }

  var api = { FIELDS: F, ORDER: ORDER, check: check, describe: describe, bySource: bySource, sourceName: sourceName, sourceOf: sourceOf };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenSources = api;
})(this);

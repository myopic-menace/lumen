/* Made-up sample data in the shape of the ring maker's export, so the app can be tried before a real export arrives. */
(function (root) {
  'use strict';
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function stamp(d, min) { // wall clock with a -07:00 offset
    var t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0) + min * 60000);
    return iso(t) + 'T' + pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes()) + ':00-07:00';
  }
  function make(endDay, n) {
    var r = rng(42), sleep = [], readiness = [], act = [];
    var end = new Date(endDay + 'T12:00:00Z');
    for (var i = n - 1; i >= 0; i--) {
      var d = new Date(end.getTime() - i * 864e5), day = iso(d);
      var sick = i >= 9 && i <= 11, late = r() < 0.12;
      var startMin = -150 + Math.round((r() - 0.5) * 50) + (late ? 110 : 0); // ~21:30 the evening before
      var prev = new Date(d.getTime() - 864e5);
      var inBed = 9 * 60 + 20 + Math.round((r() - 0.5) * 60) - (late ? 90 : 0);
      var awake = 25 + Math.round(r() * 35) + (sick ? 30 : 0);
      var total = (inBed - awake) * 60;
      var deep = Math.round(total * (0.15 + (r() - 0.5) * 0.06)), rem = Math.round(total * (0.22 + (r() - 0.5) * 0.06));
      var hrv = Math.round(48 + (r() - 0.5) * 12 - (sick ? 14 : 0) - (late ? 5 : 0));
      var low = Math.round(54 + (r() - 0.5) * 4 + (sick ? 5 : 0));
      sleep.push({ day: day, type: 'long_sleep', bedtime_start: stamp(prev, 24 * 60 + startMin), bedtime_end: stamp(prev, 24 * 60 + startMin + inBed),
        time_in_bed: inBed * 60, total_sleep_duration: total, deep_sleep_duration: deep, rem_sleep_duration: rem, light_sleep_duration: total - deep - rem,
        awake_time: awake * 60, efficiency: Math.round(100 * total / (inBed * 60)), latency: (8 + Math.round(r() * 20)) * 60,
        average_hrv: hrv, average_heart_rate: low + 4, lowest_heart_rate: low, average_breath: 14.5 });
      if (r() < 0.15) sleep.push({ day: day, type: 'late_nap', total_sleep_duration: 1500, average_hrv: 40, lowest_heart_rate: 60 });
      readiness.push({ day: day, score: null, temperature_deviation: +((r() - 0.5) * 0.4 + (sick ? 0.7 : 0)).toFixed(2) });
      act.push({ day: day, steps: Math.round(4000 + r() * 7000 - (sick ? 2500 : 0)), active_calories: Math.round(180 + r() * 380) });
    }
    return { sleep: sleep, daily_readiness: readiness, daily_activity: act };
  }
  var api = { make: make };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenSample = api;
})(this);

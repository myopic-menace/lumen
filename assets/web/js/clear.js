/* Lumen "Clear Console": what Today and Trends say, worked out away from the screen so Node tests can run it.
   Three rules live here. A reading that is not on the phone is unknown, never zero. A number from an older sync
   says so. And two periods are only compared over readings from the same source. Plain JS, no DOM. */
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayOf(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hmOf(ms) { var d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function addDays(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function known(v) { return v !== null && v !== undefined && isFinite(v); }

  /* ---------- Today ---------- */
  // Steps done and left against the day's target. steps null or undefined means no reading yet: it stays
  // unknown (done: null) and nothing is worked out from it. rest: the day has no step target.
  function movement(steps, target, rest) {
    var has = known(steps), t = known(target) && target > 0 ? Math.round(target) : null, done = has ? Math.max(0, Math.round(steps)) : null;
    var o = { known: has, done: done, target: rest ? null : t, rest: !!rest, left: null, over: null, pct: null, met: false };
    if (!has || rest || t === null) return o;
    o.left = Math.max(0, t - done); o.over = Math.max(0, done - t); o.met = done >= t;
    o.pct = Math.max(0, Math.min(100, Math.round(100 * done / t)));
    return o;
  }

  /* The line under Today: when the ring last synced and when the steps last changed, and whether that is old.
     x: { now, today, sample, paired, busy, pending, error, lastSync (ms), battery, steps, stepsAt ('YYYY-MM-DDTHH:MM'),
     newest (newest ring day), clock(hh:mm) -> text, nice(day) -> text }. Returns { parts: [text], stale }. */
  function syncLine(x) {
    var parts = [], stale = false, clock = x.clock || function (t) { return t; }, nice = x.nice || function (d) { return d; };
    if (x.sample) return { parts: ['Sample data, not your numbers'], stale: false };
    if (x.paired) {
      if (x.busy) parts.push('Syncing the ring…');
      else if (x.pending) parts.push('Ring readings received, save pending');
      else if (x.lastSync > 0) {
        var d = dayOf(x.lastSync), t = clock(hmOf(x.lastSync));
        if (d === x.today) parts.push((x.error ? 'Ring last synced at ' : 'Ring synced at ') + t);
        else { stale = true; parts.push(d === addDays(x.today, -1) ? 'Ring last synced yesterday at ' + t : 'Ring last synced ' + nice(d)); }
        if (x.error) { stale = true; parts.push('the last try did not finish'); }
      } else { stale = true; parts.push(x.error ? 'Ring sync did not finish' : 'Ring not synced yet'); }
      if (known(x.battery) && x.battery >= 0 && x.battery < 20) parts.push('ring battery ' + Math.round(x.battery) + '%');
    } else if (x.newest) {
      if (x.newest >= x.today) parts.push('Last night is on this phone');
      else { stale = true; parts.push('Newest night on this phone: ' + nice(x.newest)); }
    } else parts.push('No ring data yet');
    if (!known(x.steps)) parts.push('no steps yet today');
    else if (x.stepsAt && String(x.stepsAt).slice(0, 10) === x.today) parts.push('steps updated at ' + clock(String(x.stepsAt).slice(11, 16)));
    return { parts: parts, stale: stale };
  }

  /* ---------- Trends ---------- */
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function stat(pts, useMedian) {
    var vals = pts.map(function (p) { return p.v; });
    return { pts: pts, n: pts.length, avg: !vals.length ? null : useMedian ? median(vals) : vals.reduce(function (a, b) { return a + b; }, 0) / vals.length };
  }
  /* This period against the one before, like with like. cur and prev are the readings in each window:
     [{ d, i, v, src }]. Both sides keep only the source most of this period's readings came from (the newest
     reading breaks a tie), so a change of device or app never reads as a change in the person.
     Returns { src, a, b, out: { cur, prev, by: { src: n } } } with a and b as stat(). */
  function compare(cur, prev, o) {
    o = o || {};
    var count = {}, src = null, best = 0;
    cur.forEach(function (p) { count[p.src] = (count[p.src] || 0) + 1; });
    for (var i = cur.length - 1; i >= 0; i--) if (count[cur[i].src] > best) { best = count[cur[i].src]; src = cur[i].src; }
    if (src === null && prev.length) src = prev[prev.length - 1].src;
    var same = function (p) { return src === null || p.src === src; }, by = {};
    cur.concat(prev).forEach(function (p) { if (!same(p)) by[p.src] = (by[p.src] || 0) + 1; });
    var a = cur.filter(same), b = prev.filter(same);
    return { src: src, a: stat(a, o.median), b: stat(b, o.median), out: { cur: cur.length - a.length, prev: prev.length - b.length, by: by } };
  }
  // Runs of readings on consecutive days. A chart draws each run as its own line, so a missing day is a gap.
  function segments(pts) {
    var out = [], run = null;
    pts.forEach(function (p) {
      if (run && p.i === run[run.length - 1].i + 1) run.push(p); else out.push(run = [p]);
    });
    return out;
  }

  var api = { movement: movement, syncLine: syncLine, compare: compare, stat: stat, segments: segments, dayOf: dayOf, known: known };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenClear = api;
})(this);

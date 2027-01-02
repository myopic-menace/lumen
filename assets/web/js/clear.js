/* Lumen "Clear Console": what Today and Trends say, worked out away from the screen so Node tests can run it.
   Three rules live here. A reading that is not on the phone is unknown, never zero. A number from an older sync
   says so. And two periods are only compared over readings from the same source. Plain JS, no DOM. */
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayOf(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hmOf(ms) { var d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(day, n) { if (root.LumenScore) return root.LumenScore.addDays(day, n); var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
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

  // Minutes of brisk walking that burn about this many active calories. kg is the person's weight when known.
  function walkMin(kcal, kg) {
    if (!known(kcal) || kcal <= 0) return 0;
    var per = known(kg) && kg >= 30 && kg <= 250 ? 0.055 * kg : 4.5;
    return Math.max(5, Math.round(kcal / per / 5) * 5);
  }
  // Active calories done and left against the day's target: the same rules as movement(). No reading is unknown, never zero.
  function energy(cal, target, rest, kg) {
    var o = movement(cal, target, rest);
    o.walk = o.left ? walkMin(o.left, kg) : 0;
    return o;
  }
  /* Where one weekly target stands. kind 'sum': now is the week's total so far and pace is what the days already over
     asked for. kind 'avg': now is the average of the days that have a reading. Returns { state, pct, left }: state is
     'none' (nothing recorded), 'met', 'pace' (on the way) or 'behind'. */
  function standing(now, goal, o) {
    o = o || {};
    if (!known(now) || !known(goal) || goal <= 0) return { state: 'none', pct: 0, left: null };
    var pct = Math.max(0, Math.min(100, Math.round(100 * now / goal))), left = Math.max(0, goal - now);
    if (o.kind === 'avg') return { state: now >= goal * 0.98 ? 'met' : now >= goal * 0.9 ? 'pace' : 'behind', pct: pct, left: left };
    if (now >= goal) return { state: 'met', pct: 100, left: 0 };
    var pace = known(o.pace) ? o.pace : 0;
    return { state: now >= pace * 0.9 ? 'pace' : 'behind', pct: pct, left: left };
  }

  /* The line under Today: when the ring last synced and when today's active calories last changed, and whether that is old.
     Past midnight Lumen is still on the evening before, so a sync a minute ago carries a later date than today's.
     x: { now, today, sample, paired, busy, pending, error (true, or why in a few words), lastSync (ms), battery, cal, calAt ('YYYY-MM-DDTHH:MM'),
     newest (newest ring day), clock(hh:mm) -> text, nice(day) -> text }. Returns { parts: [text], stale }. */
  function syncLine(x) {
    var parts = [], stale = false, clock = x.clock || function (t) { return t; }, nice = x.nice || function (d) { return d; };
    if (x.sample) return { parts: ['Sample data, not your numbers'], stale: false };
    if (x.paired) {
      if (x.busy) parts.push('Syncing the ring…');
      else if (x.pending) parts.push('Ring readings received, save pending');
      else if (x.lastSync > 0) {
        var d = dayOf(x.lastSync), t = clock(hmOf(x.lastSync));
        if (d >= x.today) parts.push((x.error ? 'Ring last synced at ' : 'Ring synced at ') + t);
        else { stale = true; parts.push(d === addDays(x.today, -1) ? 'Ring last synced yesterday at ' + t : 'Ring last synced ' + nice(d)); }
        if (x.error) { stale = true; parts.push(typeof x.error === 'string' ? x.error : 'the last try did not finish'); }
      } else { stale = true; parts.push(x.error ? (typeof x.error === 'string' ? x.error : 'Ring sync did not finish') : 'Ring not synced yet'); }
      if (known(x.battery) && x.battery >= 0 && x.battery < 20) parts.push('ring battery ' + Math.round(x.battery) + '%');
    } else if (x.newest) {
      if (x.newest >= x.today) parts.push('Last night recorded');
      else { stale = true; parts.push('Newest night on this phone: ' + nice(x.newest)); }
    } else parts.push('No ring data yet');
    if (!known(x.cal)) parts.push('no active calories yet today');
    else if (x.calAt && String(x.calAt).slice(0, 10) >= x.today) parts.push('calories updated at ' + clock(String(x.calAt).slice(11, 16)));
    return { parts: parts, stale: stale };
  }

  /* Which Health subject a logged number belongs to, by its name: 'bp', 'fit', 'food', 'mind', 'body', 'heart', or 'labs' for
     everything a lab would report and any name nobody here knows. */
  function measureOf(name) {
    var n = String(name || '').toLowerCase();
    if (/systolic|diastolic|blood pressure/.test(n)) return 'bp';
    if (/vo₂|vo2|heart rate recovery|exercise heart rate|grip strength|plank|push-?ups?|pull-?ups?|sit-?ups?|squat|deadlift|leg press|chest press|bench press|pulldown|row ·|seated row|one.leg stand|balance|mile|shuttle|walk test|\breps?\b|\b[1-9]rm\b/.test(n)) return 'fit';
    if (/drinks?\b|servings?\b|^caffeine|^coffee|^water$/.test(n)) return 'food';
    if (/^mood|^focus|mental fatigue|reaction time|day demand|screen time|time outdoors|daylight|^stress$|^energy$/.test(n)) return 'mind';
    if (/pulse at rest|^blood oxygen|body temperature|peak flow|^sauna|cold exposure/.test(n)) return 'heart';
    if (/^pain$|waist|hips|body fat|muscle mass|lean mass|^bmi$/.test(n)) return 'body';
    return 'labs';
  }
  function labLike(name) { return measureOf(name) === 'labs'; }

  /* ---------- Trends ---------- */
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function stat(pts, useMedian) {
    var vals = pts.map(function (p) { return p.v; });
    return { pts: pts, n: pts.length, avg: !vals.length ? null : useMedian ? median(vals) : vals.reduce(function (a, b) { return a + b; }, 0) / vals.length };
  }
  /* This period against the one before, like with like. cur and prev are the readings in each window:
     [{ d, i, v, src }]. Both sides keep only the source most of this period's readings came from (the newest
     reading breaks a tie), so a change of device or app never reads as a change in the person.
     Returns { src, a, b, rest, out: { cur, prev, by: { src: n } } } with a and b as stat(). rest is this period's
     readings from any other source: they stay out of the average, but a page still shows them, so the nights after
     a change of device never look like nights with no reading. */
  function compare(cur, prev, o) {
    o = o || {};
    var count = {}, src = null, best = 0;
    cur.forEach(function (p) { count[p.src] = (count[p.src] || 0) + 1; });
    for (var i = cur.length - 1; i >= 0; i--) if (count[cur[i].src] > best) { best = count[cur[i].src]; src = cur[i].src; }
    if (src === null && prev.length) src = prev[prev.length - 1].src;
    var same = function (p) { return src === null || p.src === src; }, by = {};
    cur.concat(prev).forEach(function (p) { if (!same(p)) by[p.src] = (by[p.src] || 0) + 1; });
    var a = cur.filter(same), b = prev.filter(same);
    return { src: src, a: stat(a, o.median), b: stat(b, o.median), rest: cur.filter(function (p) { return !same(p); }), out: { cur: cur.length - a.length, prev: prev.length - b.length, by: by } };
  }
  // Runs of readings on consecutive days. A chart draws each run as its own line, so a missing day is a gap.
  function segments(pts) {
    var out = [], run = null;
    pts.forEach(function (p) {
      if (run && p.i === run[run.length - 1].i + 1) run.push(p); else out.push(run = [p]);
    });
    return out;
  }

  var api = { movement: movement, energy: energy, walkMin: walkMin, standing: standing, syncLine: syncLine, compare: compare, stat: stat, segments: segments, measureOf: measureOf, labLike: labLike, dayOf: dayOf, known: known };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenClear = api;
})(this);

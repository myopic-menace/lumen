/* Lumen: the ring's daytime readings. The ring measures heart rate beat by beat a few times an hour while you are
   awake (green-light inter-beat intervals on a Ring 5, the older IBI event on earlier rings) and logs how much you
   move every minute. From those this works out, per day:

   - hrDay: 5-minute bins while awake, [minute of day, heart rate, RMSSD or 0, MET x 10], kept for three weeks
   - stressMin / restoreMin / stressDay: daytime minutes that look like stress (heart rate up and HRV down while you
     sit still) or recovery (heart rate low and HRV up while still), against your own daytime baseline
   - moves: stretches of 10 minutes or more at 3.5 MET or above; walks log themselves (autowalk.js), the rest are offered
   - the high-heart-rate-at-rest threshold handed to the background check

   Nothing here is a diagnosis: the words are "looked like stress", never "you were stressed", and readings right
   after moving are left out, because a raised heart rate after the stairs is not stress.
   Plain JS, no DOM, so Node tests can run it. */
(function (root) {
  'use strict';
  var BIN = 300, KEEP_DAYS = 21;

  // The wall clock where the reading was taken (place.js).
  var PL = root.LumenPlace || (typeof require === 'function' ? require('./place.js') : null);
  function localDay(unix) { return PL.day(unix); }
  function minOfDay(unix) { return PL.minute(unix); }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function mad(a, m) { return median(a.map(function (x) { return Math.abs(x - m); })); }
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  var SCD = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null); // the same answer by arithmetic
  var addDays = SCD && SCD.addDays || function (day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  /* Every beat with its time: events carry the time of their last beat; earlier beats are counted back by their
     intervals. Invalid beats (0) break a run, so RMSSD never spans a gap. [{ t, ibi }] sorted. */
  function beats(ev, toUnix) {
    var out = [];
    ev.forEach(function (e) {
      if (!e.ibi) return;
      var end = toUnix(e.ts); if (end === null) return;
      var t = end, list = [];
      for (var i = e.ibi.length - 1; i >= 0; i--) { var v = e.ibi[i]; list.push({ t: t, ibi: v, run: e.ts }); t -= (v || 800) / 1000; }
      // The step from the beat before, taken inside the event: some hours hold two kinds of beats side by side, and once
      // they are in time order the beat before is often the other kind's.
      for (var j = list.length - 1; j >= 0; j--) { var p = list[j + 1], b = list[j]; if (p && p.ibi && b.ibi && Math.abs(b.ibi - p.ibi) < 0.2 * p.ibi) b.step = b.ibi - p.ibi; if (e.raw) b.raw = true; out.push(b); }
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  /* MET per minute (unix minute -> MET) from the ring's activity events, as ring.js reads them. */
  function metMap(ev, toUnix) {
    var acts = ev.filter(function (e) { return e.tag === 0x50 && e.met; }), out = {}, secs = [];
    for (var i = 0; i + 1 < acts.length; i++) { var g = (acts[i + 1].ts - acts[i].ts) / 10, n = acts[i].met.length; if (n && g > 0) { var s = g / n; if (s >= 20 && s <= 300) secs.push(s); } }
    var bin = median(secs) || 60;
    acts.forEach(function (e) {
      var u = toUnix(e.ts); if (u === null) return;
      e.met.forEach(function (m, k) { var t = u - (e.met.length - k) * bin; for (var x = 0; x < bin; x += 60) out[Math.floor((t + x) / 60)] = m; });
    });
    return out;
  }

  /* 5-minute bins while awake, by local day. asleep: [[startUnix, endUnix]] (nights and naps) to leave out. */
  function bins(ev, toUnix, asleep, firstUnix) {
    var bt = beats(ev, toUnix), met = metMap(ev, toUnix), by = {};
    bt.forEach(function (b) {
      if (b.t < firstUnix || !b.ibi) return;
      if (asleep.some(function (w) { return b.t >= w[0] && b.t <= w[1]; })) return;
      var k = Math.floor(b.t / BIN), o = by[k] = by[k] || { ibi: [], diffs: [], raw: [] };
      o.ibi.push(b.ibi);
      if (b.step !== undefined) (b.raw ? o.raw : o.diffs).push(b.step);
    });
    var out = {};
    Object.keys(by).forEach(function (k) {
      var o = by[k]; if (o.ibi.length < 8) return;
      var t = +k * BIN, mid = median(o.ibi), hr = Math.round(60000 / mid);
      if (hr < 30 || hr > 220) return;
      // Real beats keep close together. A moving hand gives a scatter of lengths whose middle says nothing, mostly a heart rate far too low.
      if (mad(o.ibi, mid) > 0.12 * mid) return;
      // HRV from the beats the ring itself vouched for, when there are enough: the unchecked kind reads it a fifth higher.
      if (o.diffs.length < 10) o.diffs = o.raw;
      var rm = o.diffs.length >= 10 ? Math.round(Math.sqrt(mean(o.diffs.map(function (d) { return d * d; })))) : 0;
      var ms = []; for (var m = Math.floor(t / 60); m < Math.floor(t / 60) + 5; m++) if (met[m] !== undefined) ms.push(met[m]);
      // Movement in the 15 minutes before counts too: heart rate stays up for a while after the stairs.
      var before = []; for (var m2 = Math.floor(t / 60) - 15; m2 < Math.floor(t / 60); m2++) if (met[m2] !== undefined) before.push(met[m2]);
      var mt = ms.length ? Math.max.apply(null, ms) : -1, mb = before.length ? Math.max.apply(null, before) : -1;
      var d = localDay(t);
      (out[d] = out[d] || []).push([minOfDay(t), hr, rm > 0 && rm < 250 ? rm : 0, mt < 0 ? -1 : Math.round(mt * 10), mb < 0 ? -1 : Math.round(mb * 10), o.ibi.length]);
    });
    // Under 30 beats, a fifth or more off the readings on both sides, and off the same way: those are not the heart either.
    Object.keys(out).forEach(function (d) {
      var l = out[d].sort(function (a, b) { return a[0] - b[0]; }), off = function (b, c) { return c && Math.abs(c[0] - b[0]) <= 30 ? b[1] > c[1] * 1.2 ? 1 : b[1] < c[1] * 0.8 ? -1 : 0 : 0; };
      out[d] = l.filter(function (b, i) { var x = off(b, l[i - 1]); return b[5] >= 30 || !x || x !== off(b, l[i + 1]); }).map(function (b) { return b.slice(0, 5); });
    });
    // A flight west lives some clock hours twice. The day keeps the later reading of each, in order.
    if (PL.moved()) Object.keys(out).forEach(function (d) { var m = {}; out[d].forEach(function (b) { m[b[0]] = b; }); out[d] = Object.keys(m).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return m[k]; }); });
    return out;
  }

  /* Workouts from movement alone: 10 minutes or more at 3.5 MET or above, short dips under 3 minutes bridged.
     It doesn't guess the kind of workout. { day: [{ start, end, min, met, kcal }] } in local wall time. */
  function moves(ev, toUnix, firstUnix, kg) {
    var met = metMap(ev, toUnix), mins = Object.keys(met).map(Number).sort(function (a, b) { return a - b; }), runs = [], cur = null;
    mins.forEach(function (m) {
      if (m * 60 < firstUnix) return;
      var hi = met[m] >= 3.5;
      if (hi) { if (cur && m - cur.last <= 3) { cur.last = m; cur.ms.push(met[m]); } else { cur = { first: m, last: m, ms: [met[m]] }; runs.push(cur); } }
    });
    var out = {};
    runs.forEach(function (r) {
      var len = r.last - r.first + 1;
      if (len < 10 || len > 600) return; // ten hours: a long hike, and past it the sensor is more likely stuck
      var s = r.first * 60, e = (r.last + 1) * 60, avg = mean(r.ms), all = [];
      // Calories come from every minute of it, the easy ones in between too: the brisk minutes alone read too high.
      for (var m = r.first; m <= r.last; m++) if (met[m] !== undefined) all.push(met[m]);
      var day = localDay(s), mv = { start: PL.wall(s), end: PL.wall(e), min: len, met: Math.round(avg * 10) / 10, kcal: Math.round(Math.max(0, mean(all) - 1) * (kg || 75) * len / 60) };
      if (PL.moved()) mv.u = s; // after a flight west the same clock time comes twice: this is the real moment
      (out[day] = out[day] || []).push(mv);
    });
    return out;
  }

  /* Your daytime baseline from the bins of the 14 days before `day` (and the day itself while history is short):
     heart rate and RMSSD while still (under 1.5 MET now and in the 15 minutes before). Needs 40 still bins. */
  function baseline(days, day) {
    var hr = [], rm = [], at = [];
    for (var i = 1; i <= 15; i++) {
      if (i === 15 && hr.length >= 40) break; // the day itself comes last, and only while the days before are too few
      var r = days[i === 15 ? day : addDays(day, -i)]; if (!r || !Array.isArray(r.hrDay)) continue;
      r.hrDay.forEach(function (b) { if (still(b)) { hr.push(b[1]); at.push(b[0] / 60); if (b[2] > 0) rm.push(b[2]); } });
    }
    if (hr.length < 40) return null;
    /* How far the still heart rate of an hour usually sits from the day's. It runs higher after noon and lower in the
       evening, by 5 to 10 beats, so against one number an ordinary afternoon looked tense. From the hour and its two
       neighbours; with few readings it stays close to 0. */
    function hourly(h) {
      var v = hr.filter(function (x, j) { var gap = Math.abs(at[j] - h - 0.5); return Math.min(gap, 24 - gap) <= 1.5; });
      return v.length ? (median(v) - mh) * v.length / (v.length + 15) : 0;
    }
    var mh = median(hr), mr = rm.length >= 20 ? median(rm) : null;
    var hours = [], off = []; for (var h = 0; h < 24; h++) hours.push(hourly(h));
    hr.forEach(function (v, j) { off.push(Math.abs(v - mh - hours[Math.floor(at[j])])); });
    return { hours: hours, hourMad: Math.max(2, median(off)), hr: mh, hrMad: Math.max(2, mad(hr, mh)), rm: mr, rmMad: mr === null ? null : Math.max(3, mad(rm, mr)), n: hr.length };
  }
  function still(b) { return b[3] >= 0 && b[3] < 15 && (b[4] < 0 || b[4] < 25); }

  /* Heart rate at rest while awake: the middle of the day's still readings, one number per hour first, so an evening
     on the sofa with many readings doesn't stand for the day. Needs an hour of them, over 5 different hours. */
  function quiet(bins) {
    var by = {}, n = 0;
    bins.forEach(function (b) { if (still(b)) { var h = Math.floor(b[0] / 60); (by[h] = by[h] || []).push(b[1]); n++; } });
    var hours = Object.keys(by).map(function (h) { return median(by[h]); });
    return n >= 12 && hours.length >= 5 ? Math.round(median(hours)) : null;
  }
  /* Whether a day's stressed and restorative minutes can stand beside another day's. They are counted from readings, so a
     day with two hours of them has few of either. Another app's minutes, and days saved before this was kept, count. */
  var ENOUGH = 180;
  function enough(r) {
    if (!r || r.stressSource !== 'ring') return true;
    var seen = Array.isArray(r.hrDay) ? r.hrDay.length * 5 : r.stressSeen;
    return seen === undefined || seen >= ENOUGH;
  }

  /* A day's stressed minutes, counted the way today's are. Days saved before the hour of the day was looked at read high
     after noon, so beside new days they made stress seem to fall. While such a day still has its readings (three weeks)
     it is counted again here. What is saved stays as it is. */
  var HOW = 2, again = typeof WeakMap === 'function' ? new WeakMap() : null;
  function stressed(days, day) {
    var r = days[day]; if (!r || r.stressMin === undefined || r.stressMin === null) return null;
    if (r.stressSource !== 'ring' || r.stressHow === HOW || !Array.isArray(r.hrDay)) return r.stressMin;
    if (again && again.has(r.hrDay)) return again.get(r.hrDay);
    var c = classify(days, day), v = c ? c.stressMin : r.stressMin;
    if (again) again.set(r.hrDay, v);
    return v;
  }

  /* Stress is a heart rate above the usual for that hour. Recovery is a low heart rate in itself, whatever the hour: a quiet
     evening is rest even when every evening is quiet.
     Classify one day's bins against the baseline. Minutes are bins x 5, so read them as "about". Needs 6 hours of
     bins for the day's word. { stressMin, restoreMin, stressDay, covered } or null. */
  function classify(days, day) {
    var r = days[day], B = baseline(days, day);
    if (!r || !Array.isArray(r.hrDay) || !B) return null;
    var st = 0, rs = 0;
    r.hrDay.forEach(function (b) {
      if (!still(b)) return;
      var hrZ = (b[1] - B.hr) / B.hrMad, rmZ = b[2] > 0 && B.rm !== null ? (b[2] - B.rm) / B.rmMad : null;
      if (b[1] >= B.hr + B.hours[Math.floor(b[0] / 60) % 24] + Math.max(6, 1.5 * B.hourMad) && (rmZ === null || rmZ <= -0.5)) st++;
      else if (b[1] <= B.hr - 0.5 * B.hrMad && (rmZ === null ? hrZ <= -1 : rmZ >= 0.5)) rs++;
    });
    var covered = r.hrDay.length * 5, res = { stressMin: st * 5, restoreMin: rs * 5, covered: covered };
    if (covered >= 360) res.stressDay = res.stressMin >= 60 && res.stressMin >= 2 * res.restoreMin ? 'stressful' : res.restoreMin >= res.stressMin + 30 ? 'restored' : 'normal';
    return res;
  }

  /* Write the day's stress and restorative minutes (ring readings replace imported ones) and drop bins older than
     three weeks. Returns true when something changed. */
  function apply(days, day) {
    var c = classify(days, day), r = days[day], changed = false;
    if (c && r) {
      ['stressMin', 'restoreMin', 'stressDay'].forEach(function (k) { if (c[k] !== undefined && r[k] !== c[k]) { r[k] = c[k]; changed = true; } });
      if (r.stressSource !== 'ring') { r.stressSource = 'ring'; changed = true; }
      if (r.stressHow !== HOW) { r.stressHow = HOW; changed = true; }
    }
    if (r && Array.isArray(r.hrDay)) {
      // How much of the day was seen, and the heart rate at rest: both outlive the bins.
      var seen = r.hrDay.length * 5, q = quiet(r.hrDay);
      if (r.stressSource === 'ring' && r.stressSeen !== seen) { r.stressSeen = seen; changed = true; }
      if (q !== null && r.hrStill !== q) { r.hrStill = q; changed = true; }
      else if (q === null && r.hrStill !== undefined) { delete r.hrStill; changed = true; }
    }
    var cut = addDays(day, -KEEP_DAYS);
    Object.keys(days).forEach(function (k) {
      var x = days[k]; if (!x || x.hrDay === undefined) return;
      // A number here is an older Health Connect daytime average, not bins: keep it under its own name.
      if (typeof x.hrDay === 'number') { if (x.hrDayAvg === undefined) x.hrDayAvg = x.hrDay; delete x.hrDay; changed = true; }
      else if (k < cut) { delete x.hrDay; changed = true; }
    });
    return changed;
  }

  /* The bpm above which a stretch of sitting still is worth a nudge: well above your still daytime normal and at
     least 30 above your resting heart rate, between 75 and 130. Null until there is a baseline. */
  function alertBpm(days, day, restHr) {
    var B = baseline(days, day); if (!B) return null;
    var v = Math.max(B.hr + Math.max(15, 3 * B.hrMad), restHr > 0 ? restHr + 30 : 0);
    return Math.round(Math.min(130, Math.max(75, v)));
  }

  var api = { beats: beats, bins: bins, moves: moves, baseline: baseline, classify: classify, stressed: stressed, apply: apply, alertBpm: alertBpm, still: still, quiet: quiet, enough: enough };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenDaytime = api;
})(this);

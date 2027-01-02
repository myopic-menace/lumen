/* Lumen scoring: sleep, readiness and activity scores worked out on the phone from published guidance.
   Every score is 0-100 and comes with plain-language reasons. Weights are Lumen's own choice, listed in METHODS. */
(function (root) {
  'use strict';

  var METHODS = [
    { k: 'Night length', w: 'Sleep 50%', t: '7 h 15 min to 9 h is full marks, 7 h earns 90, 6 h 30 min earns 62 and 6 h earns 40. This range is the same for everyone and does not follow your sleep goal.', src: 'Windred et al., 2024; Li et al., 2025 (sleep, activity and diet together)' },
    { k: 'Usual time', w: 'Sleep 30%', t: 'Middle of the night within 15 minutes of your 2-week usual is full marks. Half an hour off earns 88, an hour off 55.', src: 'Windred et al., 2024: regular sleep predicted long life better than long sleep' },
    { k: 'Efficiency', w: 'Sleep 20%', t: '92% asleep or more is full marks, 90% earns 93 and 85% earns 72.', src: 'Lumen, from cohorts where only 85% or less carried extra risk' },
    { k: 'Bedtime on the clock', w: 'No points', t: 'No set bedtime earns points. The evidence for one best clock time is weak, so what counts is how close you keep to your own usual time.', src: 'Windred et al., 2024 (regular timing)' },
    { k: 'The whole night', w: 'Sleep limit', t: 'A night scores at most 25 points above what its length earned. Stages, wake-ups and the time to fall asleep are shown without points, because rings read them poorly.', src: 'Lumen' },
    { k: 'Estimated nights', w: 'Sleep limit', t: 'When the ring sends no sleep stages, Lumen works out the night from your heartbeats and movement, lying awake included, and it stops at 90. It misses some minutes awake, so a perfect score would claim more than the ring showed.', src: 'Lumen' },
    { k: 'Heart rate asleep', w: 'Readiness 46%', t: 'Against your own normal, the 60 nights before the last 7. Once a spell of very different nights is over, such as an illness, it is left out. Your normal earns 78, and one standard deviation below it is full marks. How low it is in itself counts in Longevity, not here.', src: 'Buchheit, 2014; Quer et al., 2020 (people differ widely, and one person little)' },
    { k: 'HRV last night', w: 'Readiness 27%', t: 'Against your own normal, the 60 nights before the last 7. Your normal earns 78, and one standard deviation above it is full marks. There is no fixed target, because healthy people differ too much.', src: 'HRV-guided training (Plews et al., 2012-2013; Kiviniemi et al., 2007)' },
    { k: 'HRV over 7 days', w: 'Readiness 27%', t: 'The same normal, with the average of your last 7 nights. An average moves less than one night, so half a standard deviation above is full marks.', src: 'Plews et al., 2012-2013' },
    { k: 'Body temperature', w: 'Readiness, up to −12.5', t: 'Only takes points off. Night skin temperature up to 0.3 °C (0.5 °F) above your normal takes off nothing; 0.5 °C (0.9 °F) above takes off 3 and is flagged, and 1 °C (1.8 °F) takes off 10. A cooler night costs nothing: a cool room does that, and only warmth goes with illness.', src: 'Mason et al., 2022; Phipps et al., 2024 (wearable temperature and illness)' },
    { k: 'Breathing rate', w: 'Readiness, up to −12.5', t: 'Only takes points off. Up to half a breath a minute above your normal takes off nothing, one breath takes off 4 and two take off 10. A rate Lumen works out from your heartbeats counts after a month of nights, and only past that rate\'s own ordinary wobble.', src: 'Lumen, from wearable illness studies' },
    { k: 'When the ring stops', w: 'Readiness', t: 'A night the ring stopped in is compared with the same hours of your other nights, because early sleep has a faster heart than the whole night.', src: 'Lumen' },
    { k: 'Across a cycle', w: 'Readiness', t: 'With cycle tracking on, heart rate, HRV, temperature and breathing are compared with earlier nights from the same half of the cycle, once there are 7. The body runs warmer and the heart 2 to 4 beats faster after ovulation, and that is normal.', src: 'Goodale et al., 2019; Alzueta et al., 2022' },
    { k: 'Short sleep', w: 'Readiness limit', t: 'Under 6 h 30 min of sleep, naps included, readiness stops at a limit: 85 after 6 h, 55 after 5 h and 45 after 4 h. HRV barely notices a short night, but attention and reaction time do.', src: 'Van Dongen et al., 2003 (short sleep and attention). The limits are Lumen\'s own' },
    { k: 'Two warning signs', w: 'Readiness limit', t: 'When two of temperature, breathing, heart rate and HRV point to illness on the same night, and one of them is temperature or breathing, readiness stops at 40. Heart rate and HRV alone move together on many healthy nights, so they never do that. Drinks the evening before are mentioned, but do not lift the limit.', src: 'Mason et al., 2022 (temperature and breathing lead). The limit is Lumen\'s own' },
    { k: 'Aerobic minutes', w: 'Movement 40%', t: 'The last 7 days. 450 moderate minutes is full marks, with each hard minute counting as two. 150 earns 50 and 300 earns 85. Zone 2 and zone 3 count as moderate, zones 4 and 5 as hard. A brisk walk counts as moderate even with a low heart rate, once the ring or its pace (3 mph or 4.8 km/h) shows it was brisk. More than 450 adds nothing.', src: 'Lee et al., 2022 (116,221 adults over 30 years)' },
    { k: 'Strength', w: 'Movement 25%', t: '90 minutes over 7 days is full marks, 60 earns 85 and 40 earns 65. Sets logged without a time count as 3 minutes each. Other work that builds muscle counts too: hard work like shoveling in full, lighter work half.', src: 'Momma et al., 2022; three US cohorts in BJSM, 2026' },
    { k: 'Steps', w: 'Movement 20%', t: 'An average of 10,000 a day is full marks, 8,000 earns 85. From age 60, 8,000 is full marks. Rest days are left out of the average. On a day your phone was left behind, the ring\'s estimate counts.', src: 'Paluch et al., Lancet Public Health 2022' },
    { k: 'Hard minutes', w: 'Movement 15%', t: '75 minutes over 7 days is full marks, 30 earns 60.', src: 'Lumen, from Lee et al., 2022' },
    { k: 'Days without the ring', w: 'Movement', t: 'Left out, and the other days stand in for them. Workouts you log there still count.', src: 'Lumen' },
    { k: 'Active calories', w: 'No points', t: 'Shown against your goal, but they earn nothing: rings estimate them poorly and no study here ties them to a longer life.', src: 'Kristiansson et al., 2023 (ring accuracy)' }
  ];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  /* A number with thousands separators, exactly as toLocaleString('en-US') writes it (0.90). That call builds a new
     formatter every time, which in Chromium (the phone's WebView) costs about 25 times a reused one, and the app asks
     for hundreds of them: three for every day it scores, many more on Patterns. Whole numbers, nearly all of them, are
     grouped here directly; anything else goes to one formatter made once. test/numfmt.test.js holds it to the original. */
  var NF = null;
  function fmtNum(v) {
    if (typeof v !== 'number') return v.toLocaleString('en-US');
    if (v % 1 === 0 && v >= -9007199254740991 && v <= 9007199254740991 && (v !== 0 || 1 / v > 0)) {
      var s = String(v < 0 ? -v : v), out = '', i = s.length;
      while (i > 3) { out = ',' + s.slice(i - 3, i) + out; i -= 3; }
      return (v < 0 ? '-' : '') + s.slice(0, i) + out;
    }
    return (NF || (NF = new Intl.NumberFormat('en-US'))).format(v);
  }
  function lerp(x, x0, y0, x1, y1) { if (x <= x0) return y0; if (x >= x1) return y1; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  // The line through a list of [x, y] points, flat beyond both ends.
  function curve(x, pts) {
    for (var i = 1; i < pts.length; i++) if (x < pts[i][0]) return lerp(x, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    return pts[pts.length - 1][1];
  }
  /* How each reading turns into points, from the longevity studies named in METHODS (docs/TRENDS.md has the reasoning).
     Every curve is flat past the point where studies stop finding more benefit, so 100 never rewards overdoing it.
     z: standard deviations from normal. onset has 9 minutes of grace either side: a ring times falling asleep no better. */
  var C = {
    dur: [[4.5, 0], [5, 10], [6, 40], [6.5, 62], [7, 90], [7.25, 100], [9, 100], [10, 80], [11, 60], [13, 0]],
    usual: [[15, 100], [30, 88], [60, 55], [90, 25], [120, 0]],
    eff: [[70, 0], [75, 20], [80, 45], [85, 72], [90, 93], [92, 100]],
    onset: [[21, 85], [21.85, 100], [23.65, 100], [24, 88], [25, 60], [26, 35], [28, 0]],
    spread: [[15, 100], [30, 85], [45, 65], [60, 45], [90, 15], [120, 0]],
    steady: [[20, 100], [30, 92], [45, 75], [60, 50], [90, 20], [120, 0]],
    hr: [[47, 100], [51, 90], [56, 75], [61, 58], [66, 40], [75, 22], [85, 8], [95, 0]],
    hr147: [[47, 100], [51, 90], [56, 75], [61, 58], [66, 40], [75, 10], [80, 0]], // up to 0.147, for the before and now page
    z: [[-3, 0], [-2, 25], [-1, 55], [0, 78], [1, 100]],
    temp: [[0.3, 100], [0.5, 75], [1, 20], [1.5, 0]],
    resp: [[0.5, 100], [1, 70], [2, 20], [3, 0]],
    short: [[3, 30], [4, 45], [5, 55], [6, 85], [6.5, 100]], // the most readiness can reach after so many hours of sleep
    aerobic: [[0, 0], [75, 25], [150, 50], [300, 85], [450, 100]],
    hard: [[0, 0], [15, 35], [30, 60], [75, 100]],
    strength: [[0, 0], [20, 35], [40, 65], [60, 85], [90, 100]],
    steps: [[2000, 0], [4000, 30], [6000, 60], [8000, 85], [10000, 100]]
  };
  /* 100 means every part was at its best, never a 99.6 rounded up, and never a night with a part it needs missing. */
  function whole100(score, parts, need) {
    if (score !== 100) return score;
    return parts.some(function (p) { return p.score === null ? need.indexOf(p.k) >= 0 : p.score < 100 - 1e-6; }) ? 99 : 100;
  }
  /* What full marks takes in each part, in plain words, and the points it is short of them. A part with no reading is left out. */
  function to100(parts, goals) {
    goals = goals || {};
    var W = parts.reduce(function (a, p) { return a + (p.score === null || p.off ? 0 : p.w); }, 0);
    var NEED = { 'Total sleep': '7h 15m to 9h 00m', 'Usual time': 'Within 15 minutes of your usual', 'Efficiency': '92% or more of the time in bed asleep', 'Fell asleep': 'Between 10:00 and 11:30 PM',
      'Heart rate asleep': 'Well below your own normal', 'HRV last night': 'Well above your own normal', 'HRV over 7 days': 'Clearly above your own normal',
      'Body temperature': 'No more than ' + (goals.us ? '0.5 °F' : '0.3 °C') + ' above your normal', 'Breathing rate': 'No more than half a breath above your normal', 'Last night\'s sleep': 'A sleep score of 100',
      'Aerobic minutes': '450 minutes in 7 days, hard ones counting twice', 'Strength': '90 minutes in 7 days', 'Steps': (goals.age >= 60 ? '8,000' : '10,000') + ' a day on average', 'Hard minutes': '75 minutes in 7 days' };
    return parts.filter(function (p) { return p.score !== null; }).map(function (p) { return { k: p.k, need: NEED[p.k] || '', met: p.score >= 100 - 1e-6, lost: p.off ? p.w * (100 - p.score) / 100 : W ? p.w / W * (100 - p.score) : 0 }; }).sort(function (a, b) { return b.lost - a.lost; });
  }
  /* goals.rules === 'before' is the scoring up to 0.143, kept only for the before and now page. Nothing is saved with
     either, so every day is always worked out from its readings. */
  function isBefore(goals) { return !!goals && goals.rules === 'before'; }
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : null; }
  function sd(a) { if (a.length < 2) return null; var m = mean(a), s = 0; for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return Math.sqrt(s / (a.length - 1)); }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }

  /* The day n days after `day` (before it when n is negative). Every score asks this thousands of times while it walks
     back through its baseline windows, so a plain calendar date is stepped with arithmetic. Anything else (a date that
     does not exist, a fraction of a day) takes the original route through Date and gives exactly what it always gave. */
  var DAY_RE = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, DIM = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function leap(y) { return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0); }
  function addDays(day, n) {
    if (n === (n | 0) && n > -4e5 && n < 4e5 && typeof day === 'string' && DAY_RE.test(day)) {
      var y = +day.slice(0, 4), m = +day.slice(5, 7), d = +day.slice(8), dim = m === 2 && leap(y) ? 29 : DIM[m];
      if (d <= dim) {
        d += n;
        if (d >= 1 && d <= dim) return day.slice(0, 8) + (d < 10 ? '0' : '') + d;
        while (d < 1) { if (--m < 1) { m = 12; y--; } d += m === 2 && leap(y) ? 29 : DIM[m]; }
        while (d > (dim = m === 2 && leap(y) ? 29 : DIM[m])) { d -= dim; if (++m > 12) { m = 1; y++; } }
        if (y >= 1000 && y <= 9999) return y + (m < 10 ? '-0' : '-') + m + (d < 10 ? '-0' : '-') + d;
      }
    }
    var t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10);
  }

  /* The day before, remembered: a baseline steps back through the same nights for every score and every measure. */
  var YESTERDAY = new Map();
  function priorDay(day) {
    var b = YESTERDAY.get(day);
    if (b === undefined) { if (YESTERDAY.size > 5000) YESTERDAY.clear(); YESTERDAY.set(day, b = addDays(day, -1)); }
    return b;
  }

  /* values of field f on the `win` days before `day` */
  function signal(r,f) {
    if (!r) return null;
    var h = f === 'hrv', src = h ? r.hrvSource : r.hrSource, count = h ? r.hrvCount : r.hrCount;
    if ((r.src === 'hc' && !src) || src === 'hc' || (count != null && count < 6)) return null;
    return r[f] > 0 ? r[f] : null;
  }
  function source(r,f) {
    return (f === 'lnHrv' || f === 'hrv' ? r.hrvSource : r.hrSource) || r.src || 'legacy';
  }
  /* Sources that measure the same thing the same way: the ring read by Lumen, the ring maker's own export and the
     maker's app through Health Connect (registered with sameRing) are one ring, so after a switch from the maker's
     app to Lumen, those nights carry the baseline until there are seven of Lumen's own. */
  var RING_FAMILY = { ring: 1, export: 1, legacy: 1 };
  function sameRing(pkg) { if (pkg) RING_FAMILY[pkg] = 1; }
  function family(s) { return RING_FAMILY[s] ? 'ring' : s; }
  /* How a night's sleep was worked out. Nights the ring sends without stages are estimated by Lumen from heart readings or
     stillness, and lying awake reads as asleep more often there than in the maker's own nights. So an average, a usual or a
     best of time asleep, efficiency or minutes to fall asleep takes one kind of night, never a mix. */
  function sleepHow(r) {
    if (r.sleepFrom) return 'estimate';
    var s = r.sleepSource || r.src || 'legacy';
    return RING_FAMILY[s] ? 'maker' : s;
  }
  /* 0.167: time asleep, efficiency and minutes to fall asleep from Lumen's own stage estimate (stages.js), which also
     notices lying awake but still: on lab nights it missed 8 minutes of that, stillness alone about 15 (docs/SLEEP-STAGES.md).
     What stillness said stays in sleepStill. Half an hour more sleep than stillness allowed for, or under half of it, and the
     two are not about the same night: then it stays as it was. Changes nothing the second time. */
  function stagesNight(r) {
    var e = r && r.stageEst; if (!e || r.sleepSource !== 'ring' || !r.stagesMissing || r.nightCut || r.sleepEstimated || !r.sleepFrom || !(r.timeInBed > 0)) return false;
    var was = r.sleepStill || { total: r.total, efficiency: r.efficiency, latency: r.latency, from: r.sleepFrom }, t = (e.light || 0) + (e.deep || 0) + (e.rem || 0), on = t > was.total / 2 && t <= was.total + 1800;
    if (!on) { if (!r.sleepStill) return false; r.total = was.total; r.efficiency = was.efficiency; r.sleepFrom = was.from; if (was.latency === undefined) delete r.latency; else r.latency = was.latency; delete r.sleepStill; return true; }
    r.sleepStill = was; r.sleepFrom = 'stages'; r.total = Math.min(t, r.timeInBed); r.efficiency = Math.min(100, Math.round(100 * r.total / r.timeInBed));
    if (!r.windowEstimated && typeof e.latency === 'number') r.latency = e.latency;
    return true;
  }
  // The days of `list` (oldest first) with a night read the same way as the newest measured one among them.
  function alike(days, list) {
    var has = list.filter(function (d) { var r = days && days[d]; return r && r.total > 0 && !r.sleepEstimated; });
    if (!has.length) return has;
    var how = sleepHow(days[has[has.length - 1]]);
    return has.filter(function (d) { return sleepHow(days[d]) === how; });
  }
  var HEART = ['lnHrv', 'hrv', 'hrAvg'];
  // keep(date, nights back): leaves nights out, for a baseline from only some of them.
  function history(days, day, f, win, info, keep) {
    // A breathing rate worked out from the heartbeats runs a little lower than a measured one: each only among its own.
    var est = f === 'resp' && days[day] ? breathEst(days[day]) : null, out = [], fam = [], heart = HEART.includes(f) && days[day], me = heart ? source(days[day], f) : null;
    for (var i = 1, on = day; i <= win; i++) {
      on = priorDay(on);
      var r = days[on], v = r && (!keep || keep(on, i)) ? val(r, f) : null;
      if (v === null || v === undefined) continue;
      if (est !== null && breathEst(r) !== est) continue;
      if (!heart || source(r, f) === me) out.push(v);
      else if (family(source(r, f)) === family(me) && family(me) === 'ring') fam.push(v);
    }
    // The same source alone once it has a week; until then, the same ring through its other routes.
    if (heart && out.length < 7 && fam.length) { if (info) info.bridged = true; return out.concat(fam); }
    return out;
  }
  function val(r, f) {
    if (f === 'hrLow' && r.src==='hc' && !r.hrSource) return null;
    if (f === 'hrLow') return r.hrLow !== undefined ? r.hrLow : (r.hrLowSeries !== undefined ? r.hrLowSeries : null);
    if (f === 'lnHrv') return signal(r,'hrv') ? Math.log(r.hrv) : null;
    if (f === 'hrv' || f === 'hrAvg') return signal(r,f);
    if (f === 'activeCal' && r.activityHours < 16) return null;
    if (f === 'mid') return r.nightCut ? null : midpoint(r);
    return r[f] !== undefined ? r[f] : null;
  }

  /* Minutes after 18:00 of the night's midpoint, 0 to 1440, from the wall-clock times in the strings. It is a point on a
     clock, so two of them are compared with clockGap, and a list is averaged only after unwrap: 17:59 and 18:00 are a
     minute apart, not a day. */
  function wallMin(s) { var m = String(s).match(/T(\d{2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; }
  function midpoint(r) {
    if (!r.bedStart || !r.bedEnd) return null;
    var a = wallMin(r.bedStart); if (a === null) return null;
    var len = (Date.parse(r.bedEnd) - Date.parse(r.bedStart)) / 60000, b = wallMin(r.bedEnd), by = b === null ? len : (b - a + 1440) % 1440;
    if (!(len > 0 && len < 24 * 60)) return null;
    // The night the clocks change is an hour longer or shorter than it reads. The bedtime kept its clock time, so its middle does too.
    if (Math.abs(by - len) === 60) len = by;
    return (a + 6 * 60 + len / 2) % 1440;
  }
  // How far a is from b around the clock, in minutes: -720 to 720.
  function clockGap(a, b) { return ((a - b) % 1440 + 2160) % 1440 - 720; }
  // The same clock times written so they lie next to each other, each within 12 hours of where most of them are.
  function unwrap(mids) {
    var x = 0, y = 0; mids.forEach(function (m) { x += Math.cos(m * Math.PI / 720); y += Math.sin(m * Math.PI / 720); });
    var c = (Math.atan2(y, x) * 720 / Math.PI + 1440) % 1440;
    return mids.map(function (m) { return c + clockGap(m, c); });
  }

  /* combine weighted parts that have a value. A part marked off has no share of the points: at its best it changes
     nothing, and it takes off up to p.w points. Without a reading it takes off nothing. */
  function combine(parts) {
    var w = 0, s = 0, off = 0;
    parts.forEach(function (p) { if (p.score === null) return; if (p.off) off += p.w * (100 - p.score) / 100; else { w += p.w; s += p.w * p.score; } });
    return w ? Math.max(0, Math.round(s / w - off)) : null;
  }

  function listed(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  /* A night the ring stopped in, against the same hours of the others (0.167): the first hours of sleep have a faster heart
     and a lower HRV than the whole night, so a part of a night against whole ones looked like strain. Gives the days with
     each earlier ring night's heart rate and HRV cut off where this one ends; where fewer than 7 have them, whole nights stay. */
  function sameHours(days, day) {
    var r = days[day]; if (!r || !r.nightCut || !(r.timeInBed > 0)) return days;
    var hr = {}, rv = {}, nh = 0, nv = 0, k = Math.round(r.timeInBed / 1800);
    for (var i = 1, d = day; i <= 120; i++) {
      d = priorDay(d); var x = days[d]; if (!x || x.nightCut || !(x.timeInBed >= r.timeInBed)) continue;
      if (x.hrSource === 'ring' && Array.isArray(x.hrNight)) {
        var c = x.hrNight.filter(function (p) { return p[0] * x.timeInBed <= 1000 * r.timeInBed; });
        if (c.length >= 6) { hr[d] = mean(c.map(function (p) { return p[1]; })); if (i <= 67) nh++; }
      }
      if (x.hrvSource === 'ring' && Array.isArray(x.hrvHalf)) {
        var v = x.hrvHalf.slice(0, k).filter(function (y) { return y > 0; });
        if (v.length >= k / 2 && v.length) { rv[d] = mean(v); if (i <= 67) nv++; }
      }
    }
    if (nh < 7 && nv < 7) return days;
    var out = Object.assign({}, days);
    for (i = 1, d = day; i <= 120; i++) {
      d = priorDay(d); x = days[d]; if (!x) continue;
      var y = {}; if (nh >= 7) y.hrAvg = hr[d]; if (nv >= 7) y.hrv = rv[d];
      out[d] = Object.assign({}, x, y);
    }
    return out;
  }
  /* Early illness signs: two or more of a raised temperature, faster breathing, a higher overnight heart rate and
     a much lower HRV, each against your own last 30 nights (7 needed). One sign alone is ordinary variation.
     Temperature or breathing has to be one of them: heart rate and HRV move together, so the pair turns up on 3 to 10
     healthy nights in 100. Alone they only say `easy`, take it easy, when both are far off (2 standard deviations) or
     off two nights running, and that never limits the score.
     x.drank: drinks were logged the evening before. Alcohol can do all four of these, and so can an illness on the same
     night, so the caution stays and `drank` only has it mentioned. Up to 0.144 such a night was not flagged. */
  /* Earlier nights from the same half of the menstrual cycle, or null. x.side(date) says which half (cycle.js); it is
     only there when cycle tracking is on. The last week is left out, so a night is never compared with its own neighbours. */
  function sameHalf(days, day, f, x) {
    var me = x && x.side ? x.side(day) : null; if (!me) return null;
    var h = history(days, day, f, 120, null, function (d, i) { return i > 7 && x.side(d) === me; });
    return h.length >= 7 ? h : null;
  }
  // The night's temperature change, less what the same half of earlier cycles runs at.
  function warmth(days, day, x) {
    var t = days[day] && typeof days[day].tempDev === 'number' ? days[day].tempDev : null, b = t === null ? null : sameHalf(days, day, 'tempDev', x);
    return b ? t - mean(b) : t;
  }
  function illness(days, day, x, again) {
    var r = days[day], signs = [], body = false, far = 0;
    if (!r) return { flag: false, easy: false, signs: signs };
    var all = days; if (!isBefore(x)) days = sameHours(days, day);
    var t = warmth(days, day, x);
    if (t !== null && t >= 0.5) body = !!signs.push('temperature ' + tempDiff(t, x && x.us));
    var rb = sameHalf(days, day, 'resp', x) || history(days, day, 'resp', 30);
    if (breathFor(days, day, x) !== null && rb.length >= 7 && r.resp - mean(rb) >= Math.max(1, breathEst(r) ? 2 * sd(rb) : 0)) body = !!signs.push('breathing ' + (Math.round((r.resp - mean(rb)) * 10) / 10) + ' breaths/min faster');
    var hb = sameHalf(days, day, 'hrAvg', x) || history(days, day, 'hrAvg', 30), h = signal(r, 'hrAvg');
    if (h && hb.length >= 7 && h - mean(hb) >= 3) { signs.push('heart rate ' + Math.round(h - mean(hb)) + ' bpm higher'); if (h - mean(hb) >= 2 * Math.max(sd(hb) || 0, 1.5)) far++; }
    var vb = sameHalf(days, day, 'lnHrv', x) || history(days, day, 'lnHrv', 30);
    if (signal(r, 'hrv') && vb.length >= 7) { var z = (Math.log(r.hrv) - mean(vb)) / Math.max(sd(vb) || 0, 0.05); if (z <= -1) signs.push('HRV well below normal'); if (z <= -2) far++; }
    var two = signs.length >= 2;
    if (isBefore(x)) return { flag: two && !x.drank, easy: false, signs: signs, drank: two && !!x.drank };
    return { flag: two && body, drank: two && !!(x && x.drank), easy: two && !body && (far === 2 || !again && illness(all, priorDay(day), x, true).signs.length >= 2), signs: signs };
  }
  /* The nights that say when someone goes to bed now. Sleeping at night and then by day, as on a week of night shifts, leaves
     two kinds of night over 4 hours apart, and the middle of both is a time nobody slept: a bedtime after the wake-up. So with
     3 of each among the last 28, only one kind counts: the newest once it has held for 3 nights in a row and there are 5 of it to go by, else the more common.
     Any other life gets its nights back as they came. */
  function rhythm(days, keys) {
    var L = keys.slice(-28).map(function (d) { return { d: d, m: days[d] ? midpoint(days[d]) : null }; }).filter(function (x) { return x.m !== null; });
    if (L.length < 6) return keys;
    var like = function (c) { return L.filter(function (x) { return Math.abs(clockGap(x.m, c)) <= 240; }); }, end = L.slice(-3), now = like(end[2].m), best = L.map(function (x) { return like(x.m); }).sort(function (a, b) { return b.length - a.length; })[0];
    if (L.length - best.length < 3) return keys;
    var got = now.length >= 5 && end.every(function (x) { return now.indexOf(x) >= 0; }) ? now : best, on = {};
    got.forEach(function (x) { on[x.d] = 1; }); return keys.filter(function (d) { return on[d]; });
  }
  // Hours on a clock that runs past midnight (1 AM is 25) when a night's sleep began, or null.
  function onsetHour(r) {
    var m = r.bedStart ? wallMin(r.bedStart) : null; if (m === null) return null;
    m += Number.isFinite(r.latency) && r.latency > 0 ? r.latency / 60 : 0;
    return (m < 14 * 60 ? m + 1440 : m) / 60;
  }
  function clock12(h) { var m = Math.round(h * 60) % 1440, H = Math.floor(m / 60); return (H % 12 || 12) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60) + (H < 12 ? ' AM' : ' PM'); }

  // The most a night Lumen worked out itself can score: lying awake may still have counted as sleep (Everett, Jan 1 2027).
  var EST_MAX = 90;
  var CUT = 'The ring stopped reading in the night, so you may have slept longer. No sleep score for this one.';
  function sleepScore(days, day, goals) {
    var r = days[day]; if (!r || !r.total) return null;
    var old = isBefore(goals), h = r.total / 3600, parts = [], notes = [], target = (goals && goals.sleep) || 8;
    var dur = curve(h, C.dur);
    parts.push({ k: 'Total sleep', w: old ? 45 : 50, score: dur, v: hm(r.total) });
    // A night within a quarter of an hour of the plan is on the plan: a ring cannot tell 8h 11m from 8h 24m, and
    // nobody needs to hear about 13 minutes.
    // A nap that day that made up the rest leaves nothing to say either; the score itself stays the night's.
    if (target * 3600 - r.total - (r.napMin > 0 ? r.napMin * 60 : 0) >= 900) notes.push(span(target * 3600 - r.total) + ' short of your ' + hm(target * 3600) + ' sleep goal.');
    var mid = midpoint(r), mids = history(days, day, 'mid', 14), usual = null, uv = '–';
    if (mid !== null && mids.length >= 5) {
      var diff = Math.abs(clockGap(mid, median(unwrap(mids))));
      usual = curve(diff, C.usual);
      uv = diff <= 15 ? 'On your usual' : (diff < 90 ? Math.round(diff) + ' min' : hm(diff * 60)) + ' off';
      // Nights and days of sleep mixed have no usual to be off.
      var all = Object.keys(days).filter(function (d) { return d < day && d >= addDays(day, -14); }).sort(), mixed = diff > 60 && rhythm(days, all) !== all;
      if (mixed) notes.push('Your sleep times moved a lot these two weeks.');
      else if (diff > 60) notes.push('Your night was ' + (diff < 90 ? Math.round(diff) + ' minutes' : hm(diff * 60)) + ' off your usual timing.');
    }
    parts.push({ k: 'Usual time', w: old ? 25 : 30, score: usual, v: uv });
    var eff = Number.isFinite(r.efficiency) && r.efficiency >= 0 && r.efficiency <= 100 ? r.efficiency : null;
    parts.push({ k: 'Efficiency', w: old ? 18 : 20, score: eff === null ? null : curve(eff, C.eff), v: eff === null ? '–' : Math.round(eff) + '%' });
    if (eff !== null && eff < 85) notes.push('You were awake for more of the night than usual (' + Math.round(eff) + '% asleep).');
    var lat = Number.isFinite(r.latency) && r.latency >= 0 ? r.latency / 60 : null;
    if (lat !== null && lat > 30) notes.push('It took ' + Math.round(lat) + ' minutes to fall asleep.');
    // Up to 0.144 falling asleep between 10:00 and 11:30 PM earned points. Now only regular timing does.
    var on = old ? onsetHour(r) : null;
    if (old) parts.push({ k: 'Fell asleep', w: 12, score: on === null ? null : curve(on, C.onset), v: on === null ? '–' : clock12(on) });
    if (r.sleepFrom === 'stages') notes.push('Estimated from your heartbeats and movement: the ring sends no sleep stages to Lumen.');
    if (r.sleepFrom === 'heart') notes.push('Estimated from the ring\'s heart readings and movement: the ring sends no sleep stages to Lumen.');
    if (r.sleepFrom === 'motion') notes.push('Estimated from how still you were: the ring sent no sleep stages and too few heart readings, so lying awake but still counts as asleep.');
    var score = null;
    if (r.sleepEstimated || (eff === null && lat === null && usual === null) || (r.unclassified && lat === null && usual === null)) notes.push(r.nightCut ? CUT : 'Sleep quality needs more than a time window or duration.');
    else score = whole100(Math.min(combine(parts), Math.round(dur + 25)), parts, ['Usual time', 'Efficiency'].concat(old ? ['Fell asleep'] : []));
    // held: what the night would have scored, when the limit for an estimated night took points off.
    var out = { score: score, parts: parts, notes: notes };
    if (!old && score > EST_MAX && sleepHow(r) === 'estimate') { out.held = score; out.score = EST_MAX; notes.push('An estimated night stops at ' + EST_MAX + '.'); }
    return out;
  }

  /* How much the middle of the night moves about, in minutes: a standard deviation in which no night counts as more than
     2 hours off, so one flight or party doesn't outweigh a month of steady nights. Late weekends stay well inside that. */
  function near(mids) { mids = unwrap(mids); var m = median(mids); return mids.map(function (v) { return m + clamp(v - m, -120, 120); }); }
  function spread(mids) { return sd(near(mids)); }
  /* Sleep over a stretch of nights: 28 for the monthly view, 90 for the Longevity score. How much the middle of the
     night moves about and the average length weigh the same, and the total stops 25 points above the weaker of the
     two. Needs half the nights of a month (need nights). { score, parts, nights } with score null until then. */
  var SPANW = [38, 38, 11, 13]; // timing, length, steady length, efficiency (longplan.js reads them too)
  function sleepSpan(days, day, win, need, old) {
    win = win || 28; need = need || 14;
    var mids = [], hours = [], effs = [], ons = [];
    for (var i = 0; i < win; i++) {
      var r = days[addDays(day, -i)]; if (!r || !r.total || r.sleepEstimated) continue;
      hours.push(r.total / 3600);
      var m = midpoint(r), o = onsetHour(r); if (m !== null) mids.push(m); if (o !== null) ons.push(o);
      if (Number.isFinite(r.efficiency) && r.efficiency > 0 && r.efficiency <= 100) effs.push(r.efficiency);
    }
    var ok = function (a) { return a.length >= need; }, sp = ok(mids) ? (old ? sd(unwrap(mids)) : spread(mids)) : null, h = ok(hours) ? mean(hours) : null, st = ok(hours) ? sd(hours) * 60 : null, e = ok(effs) ? mean(effs) : null, on = ok(ons) ? mean(ons) : null;
    var parts = [
      { k: 'Regular timing', w: old ? 35 : SPANW[0], score: sp === null ? null : curve(sp, C.spread), v: sp === null ? '–' : 'Within ' + Math.round(sp) + ' min' },
      { k: 'Average length', w: old ? 35 : SPANW[1], score: h === null ? null : curve(h, C.dur), v: h === null ? '–' : hm(h * 3600) },
      { k: 'Steady length', w: old ? 10 : SPANW[2], score: st === null ? null : curve(st, C.steady), v: st === null ? '–' : 'Within ' + Math.round(st) + ' min' },
      { k: 'Efficiency', w: old ? 12 : SPANW[3], score: e === null ? null : curve(e, C.eff), v: e === null ? '–' : Math.round(e) + '%' }
    ];
    if (old) parts.push({ k: 'Fell asleep', w: 8, score: on === null ? null : curve(on, C.onset), v: on === null ? '–' : clock12(on) });
    var score = sp === null || h === null ? null : whole100(Math.min(combine(parts), Math.round(Math.min(parts[0].score, parts[1].score) + 25)), parts, ['Efficiency'].concat(old ? ['Fell asleep'] : []));
    return { score: score, parts: parts, nights: hours.length, need: need };
  }

  /* The ordinary nights among these (newest first). A week of illness in the normal widens it and moves it, and for two
     months after, a strained night read as a fair one: 62 where it would have been 39 (made-up people, docs/TRENDS.md).
     So nights over 2.5 robust standard deviations from the middle are left out, but only once it is over: five of the
     seven newest are ordinary again. When the newest nights are the far ones, this may be a new normal, and all count. */
  function ordinary(q, floor) { // floor: the wobble of an ordinary night, for someone whose nights are nearly all alike
    if (q.length < 14) return q;
    var m = median(q), s = Math.max(floor, 1.4826 * median(q.map(function (v) { return Math.abs(v - m); })));
    var ok = function (v) { return Math.abs(v - m) <= 2.5 * s; };
    return q.slice(0, 7).filter(ok).length >= 5 ? q.filter(ok) : q;
  }
  /* Your normal for one signal: the 60 nights before the last 7, so a week that drifts is measured against what came
     before it. Until those hold 7 nights, every earlier night in the 67 counts. With cycle tracking on, the same half of
     earlier cycles comes first. */
  function normal(days, day, f, info, x) {
    var half = sameHalf(days, day, f, x); if (half) { if (info) info.half = true; return half; }
    var all = history(days, day, f, 67, info), i = {}, wk = history(days, day, f, 7, i);
    // history lists the newest first, one source at a time, so the week's own nights lead the list.
    var older = !i.bridged && !(info && info.bridged) ? all.slice(wk.length) : all;
    var q = older.length >= 7 ? older : all;
    return isBefore(x) ? q : ordinary(q, f === 'lnHrv' ? 0.05 : f === 'hrAvg' ? 1.5 : 0.3);
  }
  function readiness(days, day, goals) {
    var r = days[day]; if (!r) return null;
    var old = isBefore(goals), whole = days; if (!old) days = sameHours(days, day);
    var parts = [], notes = [], info = {}, hv = signal(r, 'hrv'), hr = signal(r, 'hrAvg');
    // How it moves: nights so far, and whether there are enough of them for a normal.
    var hBase = hr ? normal(days, day, 'hrAvg', info, goals) : [], vInfo = {}, vBase = hv ? normal(days, day, 'lnHrv', vInfo, goals) : [];
    // Each signal has its own: heart rate borrowing nights from another app says nothing about HRV.
    info = { bridged: info.bridged || vInfo.bridged, half: info.half || vInfo.half };
    /* Against the person's own normal, on the same scale as HRV: someone whose heart is slower asleep than another's is
       not more recovered this morning. How low it runs is in Longevity. The floor is the wobble of an ordinary night. */
    function hrPart(min, floor) {
      if (hBase.length < min) return null;
      return old ? clamp(curve(hr, C.hr147) - 9 * Math.max(0, hr - mean(hBase)), 0, 100) : curve((mean(hBase) - hr) / Math.max(sd(hBase) || 0, floor), C.z);
    }
    function zOf(v, floor) { return (v - mean(vBase)) / Math.max(sd(vBase) || 0, floor); }
    var hrS = hr ? hrPart(7, 1.5) : null, nightS = null, weekS = null, weekV = '–';
    if (hrS !== null && hr - mean(hBase) >= 3) notes.push('Your heart rate asleep is ' + Math.round(hr - mean(hBase)) + ' beats above your normal.');
    if (hv && vBase.length >= 7) {
      var z = zOf(Math.log(hv), 0.05), m = mean(vBase), pct = Math.round(100 * (hv / Math.exp(m) - 1));
      nightS = curve(z, C.z);
      // Under one standard deviation is an ordinary day's wobble: said as a number, not as strain.
      if (z < -0.5) notes.push('HRV is ' + Math.abs(pct) + '% below your normal' + (z >= -1 ? '.' :
        // Until two cycles are known, both halves are in the normal, and the second one lowers HRV by itself.
        goals && goals.side && !vInfo.half ? '. The second half of a cycle can do that by itself.' : ', a sign your body is under strain.'));
      else if (z > 0.5) notes.push('HRV is ' + pct + '% above your normal.');
      var wk = [Math.log(hv)].concat(history(days, day, 'lnHrv', 6));
      // An average of a week moves about half as much as one night, so its scale is half as wide.
      if (wk.length >= 4) { weekS = curve(zOf(mean(wk), 0.05) * 2, C.z); weekV = Math.round(Math.exp(mean(wk))) + ' ms'; }
    }
    parts.push({ k: 'Heart rate asleep', w: old ? 35 : 46, score: hrS, v: hr ? Math.round(hr) + ' bpm' : '–' });
    parts.push({ k: 'HRV last night', w: old ? 20 : 27, score: nightS, v: hv ? Math.round(hv) + ' ms' : '–' });
    parts.push({ k: 'HRV over 7 days', w: old ? 20 : 27, score: weekS, v: weekV });
    var t = typeof r.tempDev === 'number' ? r.tempDev : null, tv = t === null ? '–' : tempDiff(t, goals && goals.us);
    // Only warmth costs points: illness raises it, while a cool room or a loose ring lowers it.
    var warm = warmth(days, day, goals);
    // These two sit at their best on nearly every night, so they earn nothing and only take points off.
    parts.push({ k: 'Body temperature', w: 12.5, off: !old, score: warm === null ? null : curve(Math.max(0, warm), C.temp), v: tv });
    if (warm !== null && warm >= 0.5) notes.push('Body temperature is ' + tempDiff(warm, goals && goals.us) + ' from normal. Watch for signs of getting sick.');
    var rb = breathFor(days, day, goals) > 0 ? normal(days, day, 'resp', null, goals) : [], up = rb.length >= 7 ? r.resp - mean(rb) : null;
    // An estimate wobbles more from night to night: what is ordinary for it takes nothing off.
    if (up !== null && breathEst(r)) up -= Math.max(0, 1.5 * sd(rb) - 0.5);
    parts.push({ k: 'Breathing rate', w: 12.5, off: !old, score: up === null ? null : curve(Math.max(0, up), C.resp), v: typeof r.resp === 'number' && r.resp > 0 ? (breathEst(r) ? 'About ' : '') + Math.round(r.resp * 10) / 10 + ' a minute' : '–' });
    // Context without points: sleep has its own score, and yesterday's effort shows up in the heart readings.
    var y = days[addDays(day, -1)], lb = y && val(y, 'activeCal') != null ? history(days, addDays(day, -1), 'activeCal', 14) : [], med = median(lb);
    // Someone who trains every other day has a median of quiet days: a usual session is not news, so it has to beat the third most active day too.
    if (med && lb.length >= 5 && y.activeCal / med > 1.6 && y.activeCal > 1.2 * lb.slice().sort(function (a, b) { return b - a; })[2]) notes.push('Yesterday was much more active than usual; take it easier if you feel it.');
    // HRV hardly drops after a short night, but the person does. Naps count, and a night that was only guessed at says nothing.
    var got = slept(r), most = old || got === null ? 100 : Math.round(curve(got / 60, C.short));
    var limit = function (v) { if (v <= most) return v; notes.unshift('Only ' + span(got * 60) + ' of sleep, so readiness stops at ' + most + '.'); return most; };
    // Every score with a number goes through here, an early estimate too: short sleep and signs of illness limit both.
    var ill = illness(whole, day, goals), checked = function (v) {
      var also = ill.drank ? ' You also logged drinks the evening before.' : ''; v = limit(v);
      if (ill.flag) { v = Math.min(v, 40); notes.unshift('Possible early signs of illness: ' + listed(ill.signs) + '. Take it easy, and watch for symptoms.' + also); }
      else if (ill.easy) notes.unshift('Take it easy today: ' + listed(ill.signs) + '.' + also);
      return v;
    };
    // A ring night without stages still has the ring's own overnight heart readings: score it from those.
    var ringHeart = r.stagesMissing && r.timeInBed > 3 * 3600 && (r.hrvSource === 'ring' || r.hrSource === 'ring');
    if ((nightS === null && hrS === null) || !r.total || (r.sleepEstimated && !ringHeart)) {
      // 0.65: say exactly what is missing, so a blank score is never a mystery.
      var why = !r.total ? 'night' : (r.sleepEstimated && !ringHeart) ? 'sleep' : !hv && !hr ? 'heart' : 'baseline', have = Math.max(vBase.length, hBase.length);
      /* 0.67: while the baseline is still filling (or no usable heart readings came in), an early estimate from what
         needs no baseline: temperature, and last night's sleep standing in for the rest. Heart readings count against
         the 3 or more nights there are. Clearly marked as an estimate. */
      var sl = why === 'baseline' || why === 'heart' ? sleepScore(days, day, goals) : null;
      if (sl && sl.score !== null) {
        var early = parts.map(function (p) { return Object.assign({}, p); });
        if (hr && have >= 3) early[0].score = hrPart(3, 3);
        if (hv && vBase.length >= 3) early[1].score = curve(zOf(Math.log(hv), 0.15), C.z);
        early.push({ k: 'Last night\'s sleep', w: old ? 25 : 33, score: sl.score, v: String(sl.score) });
        var est = why === 'heart' ? 'Estimate · no usable heart readings came in for this night, so this leans on sleep and temperature.' :
          'Estimate · readiness compares your heart readings with your own normal, which needs 7 nights and has ' + have + ' so far. Until then this leans on sleep and temperature' + (have >= 3 ? ', with heart readings against the nights there are.' : '.');
        return { score: old ? Math.min(99, combine(early)) : checked(Math.min(99, combine(early))), parts: early, notes: notes.concat(est), partial: true, early: true, why: why, have: have, need: 7 };
      }
      var said = why === 'night' ? 'No night is recorded for this day yet.' :
        why === 'sleep' ? 'This night is only a time window, with no heart readings from the ring to go on.' :
        why === 'heart' ? 'No usable overnight heart rate or HRV came in for this night.' :
        'Readiness compares tonight\'s heart readings with your own normal. It needs 7 earlier nights of them and has ' + have + ' so far.';
      return { score: null, parts: parts, notes: notes.concat(said), why: why, have: have, need: 7 };
    }
    if (nightS === null || hrS === null) notes.push('Partial estimate from one heart reading.');
    if (info.bridged) notes.push('Your normal includes nights from the ring maker\'s app until Lumen has a week of its own readings.');
    if (r.nightCut && days !== whole) notes.push('The ring stopped in the night, so this compares the same hours of your other nights.');
    if (info.half) notes.push('Compared with the same half of your earlier cycles.');
    var value = checked(whole100(combine(parts), parts, ['Heart rate asleep', 'HRV last night', 'HRV over 7 days'].concat(old ? [] : ['Body temperature', 'Breathing rate'])));
    return { score: value, parts: parts, notes: notes, partial: nightS === null || hrS === null };
  }

  /* Movement over 7 days. goals.train(day) gives that day's { mod, vig, str } in minutes (longevity.js), or null for a
     day with nothing recorded; goals.restOn(day) says whether it was a planned rest day.
     frac: null for a finished day. While today is still going it is the share of today gone by, and the day that is
     about to leave the window counts for the rest, so the score never drops at midnight. Steps left out on rest days.
     Days with no readings at all (a new person, a flat ring) are unknown, not idle: the days that have some stand in for
     them, and the notes say so. A workout logged on a day without readings counts for what it is, but such a day never
     stands in for another: nobody logs the days they did nothing. */
  var MOVE_DAYS = 4;
  /* A day the ring sent nothing for, though it was worn in the four weeks before. No workouts is "not known" then, not
     "none", so since 0.167 the whole day is left out of Movement, its steps too. What was logged on it still counts. */
  function worn(r) { return !!r && (r.activityHours >= 4 || r.sleepSource === 'ring' && r.total > 0); }
  function ringGone(days, d) {
    if (worn(days[d])) return false;
    for (var i = 1, n = 0; i <= 28; i++) if (worn(days[addDays(d, -i)]) && ++n >= 3) return true;
    return false;
  }
  function movement(days, day, goals, frac) {
    goals = goals || {};
    var live = frac !== null, num = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null; };
    var mod = 0, vig = 0, str = 0, steps = 0, stepW = 0, seen = 0, had = 0, read = 0, gone = 0, any = false, short = 0, ringly = 0, on7 = { eq: 0, vig: 0, str: 0 };
    for (var i = 0; i < (live ? 8 : 7); i++) {
      var d = addDays(day, -i), w = i === 7 ? 1 - frac : 1; if (!(w > 0)) continue;
      var r = days[d] || {}, t = goals.train ? goals.train(d) : null, s = num(r.steps), away = !(i === 0 && live) && ringGone(days, d), skip = away && !isBefore(goals), by = !skip && goals.stepsBy ? num(goals.stepsBy(d)) : null, part = by === null && s !== null && !!(goals.stepsShort && goals.stepsShort(d)), rest = !!(goals.restOn && goals.restOn(d)), rd = !skip && (s !== null || num(r.activeCal) !== null);
      if (skip) { s = null; part = false; }
      if (by !== null) { s = by; if (!rest) ringly++; }
      if (t) {
        mod += w * (t.mod || 0); vig += w * (t.vig || 0); str += w * (t.str || 0); if (t.mod || t.vig || t.str) any = true;
        if (rd || i === 0 && live) { on7.eq += w * ((t.mod || 0) + 2 * (t.vig || 0)); on7.vig += w * (t.vig || 0); on7.str += w * (t.str || 0); }
      }
      // Today's steps count for the part of the day that has passed, so an early hour never reads as a quiet day.
      if (part && !rest) short++;
      else if (s !== null && !rest) { steps += w * s; stepW += i === 0 && live ? frac : w; }
      if (i === 0 && live) had += frac;
      else if (rd) had += w;
      if (i < 7 && (rd || t)) seen++;
      if (i < 7 && rd) read++;
      if (i < 7 && away) gone++;
    }
    // Nothing since the day before yesterday: old days are not shown as today's.
    if (!seen && !gone || !(days[day] || days[addDays(day, -1)])) return null;
    var avg = stepW >= 0.5 ? steps / stepW : null, eq = mod + 2 * vig, k = goals.age >= 60 ? 1.25 : 1, on = !!goals.train, up = had >= 3 && had < 6.99 ? 7 / had : 1;
    var min = function (v) { return fmtNum(Math.round(v)) + ' min'; };
    // What the week comes to: everything logged, or the days with readings scaled up to seven, whichever is more.
    var wk = function (all, k) { return Math.max(all, on7[k] * up); };
    var parts = [
      { k: 'Aerobic minutes', w: 40, score: on ? curve(wk(eq, 'eq'), C.aerobic) : null, v: on ? min(eq) : '–' },
      { k: 'Strength', w: 25, score: on ? curve(wk(str, 'str'), C.strength) : null, v: on ? min(str) : '–' },
      { k: 'Steps', w: 20, score: avg === null ? null : curve(avg * k, C.steps), v: avg === null ? '–' : fmtNum(Math.round(avg)) + ' a day' },
      { k: 'Hard minutes', w: 15, score: on ? curve(wk(vig, 'vig'), C.hard) : null, v: on ? min(vig) : '–' }
    ];
    var notes = ['Counts the last 7 days, so a rest day costs nothing.'], x = { score: null, parts: parts, notes: notes, live: live };
    var lost = 'The ring sent nothing for ' + gone + ' of these 7 days, so ' + (gone === 1 ? 'that day is' : 'they are') + ' left out. What you log there still counts.';
    if (isBefore(goals)) gone = 0;
    if (seen < MOVE_DAYS) { if (gone) notes.push(lost); notes.push('Movement needs ' + MOVE_DAYS + ' days with readings and has ' + seen + (gone ? '.' : ' so far.')); return x; }
    if (!on) return x;
    if (avg === null && !any) { notes.push('No steps and no workouts came in for these 7 days, so there is nothing to score.'); return x; }
    if (gone) notes.push(lost);
    else if (up > 1 && read < 7) notes.push('Only ' + read + ' of these 7 days have readings, so they stand in for the whole week. This is an early estimate.');
    if (!any && gone < 2) notes.push('No workout is recorded in these 7 days. If you did one, log it and its points come in.');
    if (short) notes.push((short === 1 ? 'One day\'s' : short + ' days\'') + ' steps are left out: your phone missed most of a walk, so the count is not the whole day.');
    if (ringly) notes.push((ringly === 1 ? 'One day\'s steps are' : ringly + ' days\' steps are') + ' the ring\'s estimate: your phone was left behind.');
    if (avg === null && !short) notes.push('No step count came in, so the other parts share its points.');
    x.score = whole100(combine(parts), parts, ['Steps']);
    return x;
  }
  function activity(days, day, goals) { return days[day] ? movement(days, day, goals, null) : null; }
  // Today's movement while the day is still going. frac: the share of today gone by, 0 at midnight.
  function activityLive(days, day, goals, frac) { return movement(days, day, goals, clamp(isFinite(frac) ? frac : 1, 0, 1)); }

  /* Sleep you got on a day, in minutes: the measured night plus naps. Null when the night was not measured. */
  function slept(r) {
    if (!r || !(r.total > 0) || r.sleepEstimated) return null;
    return r.total / 60 + (r.napMin > 0 ? r.napMin : 0);
  }
  /* The sleep a person needs, in hours, for sleep debt: their average night over the 8 weeks before the two weeks
     being judged (naps included), kept between 7 and 8 hours. It comes from their own nights and not from a goal: a
     goal is something to grow toward (the roadmap raises it a little every week), so anyone following one would always
     look in debt to it, and a short sleeper whose target starts near their own average would look like they had none.
     The average, not the middle night: a few bad nights pull the average under the middle, and debt counted against
     the middle never reaches zero. 7 hours is the least adults are advised to get, so less than that always counts;
     over 8, a slightly shorter spell is not treated as debt. Until there are 14 such nights it is the goal that was
     set (fallbackH), or 8, inside the same limits. */
  function sleepNeed(days, day, fallbackH, sick) { // sick(d): a night slept while ill, which says nothing about an ordinary need
    // Nights read the way the newest one is: a need from the maker's nights says nothing about nights Lumen estimates.
    var v = [], list = [];
    for (var i = 69; i >= 0; i--) list.push(addDays(day, -i));
    var edge = addDays(day, -14);
    alike(days, list).forEach(function (d) { if (d <= edge && !(sick && sick(d))) v.push(slept(days[d])); });
    return clamp(v.length >= 14 ? mean(v) / 60 : fallbackH > 0 ? fallbackH : 8, 7, 8);
  }
  /* Sleep debt over the 14 nights up to `day`: each night's shortfall against your need (needH hours, 8 by default),
     the most recent nights counting most (weights 1 down to about 0.5). A long night pays back at most 2 hours, so one
     lie-in never wipes out two weeks. Unmeasured nights are left out; it needs 7 measured nights.
     { min, level: none|low|moderate|high, score 0-100 for readiness, nights, avg } or null. */
  function debt(days, day, needH) {
    var need = (needH > 0 ? needH : 8) * 60, sum = 0, n = 0, all = [], list = [], same = {};
    for (var j = 13; j >= 0; j--) list.push(addDays(day, -j));
    alike(days, list).forEach(function (d) { same[d] = 1; });
    for (var i = 0; i < 14; i++) {
      var on = addDays(day, -i), s = same[on] ? slept(days[on]) : null;
      if (s === null) continue;
      n++; all.push(s);
      sum += (1 - i / 28) * Math.max(need - s, -120);
    }
    if (n < 7) return null;
    var min = Math.max(0, Math.round(sum));
    return { min: min, level: min < 30 ? 'none' : min < 120 ? 'low' : min < 300 ? 'moderate' : 'high', score: Math.round(clamp(100 - min / 6, 0, 100)), nights: n, avg: mean(all), need: need };
  }
  /* Recovery index: when heart rate reached its lowest, as a share of the night (from the ring's 5-minute heart rate).
     Lowest in the first half means the body settled early; a low point near morning often follows a late meal,
     alcohol or a hard evening workout. The low is the lowest 45 minutes: one 5-minute reading wobbles by 2 beats, and
     going by the first one near the lowest missed the real low by over an hour and mostly called it early.
     { at (0-1), afterMin, score, text } or null. */
  function recoveryIndex(r) {
    var c = r && r.hrNight;
    if (r && r.nightCut) return null; // the ring stopped: the low may have come after
    if (!Array.isArray(c) || c.length < 12 || !(r.timeInBed > 3 * 3600)) return null;
    var half = 22.5 * 60 / r.timeInBed * 1000, best = null;
    c.forEach(function (p) {
      var near = c.filter(function (q) { return Math.abs(q[0] - p[0]) <= half; });
      // A part of the night with gaps says less: at least half of the nine readings.
      if (near.length < 5 && c.length >= 36) return;
      var v = mean(near.map(function (q) { return q[1]; }));
      if (!best || v < best.v - 1e-9 || v < best.v + 1e-9 && p[1] < best.own) best = { v: v, at: p[0], own: p[1] };
    });
    if (!best) return null;
    var at = best.at / 1000, after = Math.round(at * r.timeInBed / 60);
    var score = Math.round(at <= 0.5 ? 100 : lerp(at, 0.5, 100, 0.85, 35));
    return { at: at, afterMin: after, score: score, text: 'lowest ' + span(after * 60) + ' in' };
  }

  /* The words for a score. Readiness has lines of its own: since 0.144 temperature and breathing no longer hand out 25
     points, so the same night reads lower, and 85, 70, 60 and 55 became 80, 60, 47 and 40. A night keeps the word and the
     advice it always got. low: under it a minimum viable day is offered. */
  var READY = { high: 80, good: 60, fair: 47, low: 40 };
  function band(s, k) { var B = k === 'readiness' ? READY : { high: 85, good: 70, fair: 60 }; return s === null || s === undefined ? '' : s >= B.high ? 'High' : s >= B.good ? 'Good' : s >= B.fair ? 'Fair' : 'Pay attention'; }
  function hm(sec) { var m = Math.round(sec / 60); return Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + 'm'; }
  /* A skin temperature difference in words. Nights keep it in °C; `us` (the person reads US units) says it in °F.
     It is a difference from their own usual, so it scales by 1.8 and never adds 32. The thresholds stay in °C. */
  function tempDiff(c, us) { var x = us ? c * 1.8 : c, t = Math.abs(x).toFixed(1); return (x >= 0 || +t === 0 ? '+' : '−') + t + (us ? ' °F' : ' °C'); }
  // A length of time inside a sentence: "45 min" under an hour (never "0h 45m"), "1h 20m" from there.
  function span(sec) { var m = Math.round(sec / 60); return m < 60 ? m + ' min' : hm(sec); }

  function day(days, d, goals) {
    return { sleep: sleepScore(days, d, goals), readiness: readiness(days, d, goals), activity: activity(days, d, goals) };
  }

  /* baseline band for a metric on a day (for trend charts) */
  function baseline(days, d, f, win) {
    var h = history(days, d, f, win || 60);
    if (h.length < 7) return null;
    return { mean: mean(h), sd: sd(h) };
  }

  /* Oxygen dips an hour. The ring's come from ringDips (ring.js); what was saved as bdi before that missed most of them on
     clinic nights, so it stands beside nothing. Another app's number counts as it is. */
  /* 0.159: a breathing rate Lumen worked out from the heartbeats (ring.js, breaths), shown as an estimate. respRate: a measured
     one, which is all a doctor note may use. breathFor (0.167, Everett's yes): the one Readiness and the signs of illness
     use, which takes an estimate too once there are a month of them (BREATH_MONTH nights among the 67 before). */
  var BREATH_MONTH = 28;
  function breathFor(days, day, x) {
    var r = days[day]; if (!r || typeof r.resp !== 'number' || !breathEst(r)) return respRate(r);
    return !isBefore(x) && history(days, day, 'resp', 67).length >= BREATH_MONTH ? r.resp : null;
  }
  function breathEst(r) { return !!r && r.respSource === 'ring' && r.respHow === 'beats'; }
  function respRate(r) { return r && typeof r.resp === 'number' && !breathEst(r) ? r.resp : null; }
  function dips(r) { return typeof r.ringDips === 'number' ? r.ringDips : r.bdi === undefined || r.bdi === null || r.bdiSource === 'ring' ? null : r.bdi; }
  function dipsFrom(r) { return typeof r.ringDips === 'number' ? 'ring' : r.bdiSource; }

  /* Breathing at night over the 30 nights up to `end`: the middle night's oxygen dips, so one rough night doesn't name
     the month, and a word for it from the bands sleep clinics use (5 and 15 an hour). Nights from one source only,
     the newest one's. Needs 10. { n, mid, word } or null without any. */
  var BREATH_N = 10;
  function breathing(days, end) {
    var v = [], src;
    for (var i = 0; i < 30; i++) {
      var r = days[addDays(end, -i)], x = r ? dips(r) : null; if (x === null) continue;
      if (src === undefined) src = dipsFrom(r);
      if (dipsFrom(r) === src) v.push(x);
    }
    if (!v.length) return null;
    var m = Math.round(median(v) * 10) / 10;
    return { n: v.length, mid: m, word: v.length < BREATH_N ? null : m < 5 ? 'Few' : m < 15 ? 'Some' : 'Many' };
  }

  var api = { stagesNight: stagesNight, breathFor: breathFor, BREATH_MONTH: BREATH_MONTH, ringGone: ringGone, rhythm: rhythm, breathEst: breathEst, respRate: respRate, breathing: breathing, BREATH_N: BREATH_N, dips: dips, EST_MAX: EST_MAX, sleepHow: sleepHow, alike: alike, debt: debt, sleepNeed: sleepNeed, slept: slept, recoveryIndex: recoveryIndex, illness: illness, sameRing: sameRing, family: family, source:source, signal:signal, to100: to100, curve: curve, CURVES: C, sleepSpan: sleepSpan, SPANW: SPANW, spread: spread, unwrap: unwrap, clockGap: clockGap, day: day, sleepScore: sleepScore, readiness: readiness, activity: activity, activityLive: activityLive, band: band, span: span, tempDiff: tempDiff, hm: hm, fmtNum: fmtNum, addDays: addDays, midpoint: midpoint, baseline: baseline, METHODS: METHODS, READY: READY, val: val };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenScore = api;
})(this);

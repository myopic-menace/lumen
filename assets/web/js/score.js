/* Lumen scoring: sleep, readiness and activity scores worked out on the phone from published guidance.
   Every score is 0-100 and comes with plain-language reasons. Weights are Lumen's own choice, listed in METHODS. */
(function (root) {
  'use strict';

  var METHODS = [
    { k: 'Night length', w: 'Sleep 45%', t: '7 h 15 min to 9 h is full marks, 7 h earns 90, 6 h 30 min earns 62 and 6 h earns 40. This range is the same for everyone and does not follow your sleep goal.', src: 'Windred et al., 2024; Li et al., 2025 (sleep, activity and diet together)' },
    { k: 'Usual time', w: 'Sleep 25%', t: 'Middle of the night within 15 minutes of your 2-week usual is full marks. Half an hour off earns 88, an hour off 55.', src: 'Windred et al., 2024: regular sleep predicted long life better than long sleep' },
    { k: 'Efficiency', w: 'Sleep 18%', t: '92% asleep or more is full marks, 90% earns 93 and 85% earns 72.', src: 'Lumen, from cohorts where only 85% or less carried extra risk' },
    { k: 'Time asleep by', w: 'Sleep 12%', t: 'Falling asleep between 10:00 and 11:30 PM is full marks. The evidence for one best clock time is weak, so it counts least.', src: 'Lumen' },
    { k: 'The whole night', w: 'Sleep limit', t: 'A night scores at most 25 points above what its length earned. Stages, wake-ups and the time to fall asleep are shown without points, because rings read them poorly.', src: 'Lumen' },
    { k: 'Heart rate asleep', w: 'Readiness 35%', t: 'The level first: an average of 47 bpm or lower is full marks, 51 earns 90, 56 earns 75 and 61 earns 58. Then each beat above your own normal costs 9.', src: 'Zhang et al., 2016 and Quer et al., 2020 (level); Buchheit, 2014 (change). 47 asleep stands for about 50 by day' },
    { k: 'HRV last night', w: 'Readiness 20%', t: 'Against your own normal, the 60 nights before the last 7. Your normal earns 78, and one standard deviation above it is full marks. There is no fixed target, because healthy people differ too much.', src: 'HRV-guided training (Plews et al., 2012-2013; Kiviniemi et al., 2007)' },
    { k: 'HRV over 7 days', w: 'Readiness 20%', t: 'The same normal, with the average of your last 7 nights. An average moves less than one night, so half a standard deviation above is full marks.', src: 'Plews et al., 2012-2013' },
    { k: 'Body temperature', w: 'Readiness 12.5%', t: 'Night skin temperature up to 0.3 °C (0.5 °F) above your normal is full marks; 0.5 °C (0.9 °F) above earns 75 and is flagged, and 1 °C (1.8 °F) earns 20. A cooler night costs nothing: a cool room does that, and only warmth goes with illness.', src: 'Mason et al., 2022; Phipps et al., 2024 (wearable temperature and illness)' },
    { k: 'Breathing rate', w: 'Readiness 12.5%', t: 'Up to half a breath a minute above your normal is full marks, one breath earns 70 and two earn 20.', src: 'Lumen, from wearable illness studies' },
    { k: 'Across a cycle', w: 'Readiness', t: 'With cycle tracking on, heart rate, HRV, temperature and breathing are compared with earlier nights from the same half of the cycle, once there are 7. The body runs warmer and the heart 2 to 4 beats faster after ovulation, and that is normal.', src: 'Goodale et al., 2019; Alzueta et al., 2022' },
    { k: 'Two warning signs', w: 'Readiness limit', t: 'When two of temperature, breathing, heart rate and HRV point to illness on the same night, readiness stops at 40.', src: 'Lumen' },
    { k: 'Aerobic minutes', w: 'Movement 40%', t: 'The last 7 days. 450 moderate minutes is full marks, with each hard minute counting as two. 150 earns 50 and 300 earns 85. Zone 2 and zone 3 count as moderate, zones 4 and 5 as hard. More than 450 adds nothing.', src: 'Lee et al., 2022 (116,221 adults over 30 years)' },
    { k: 'Strength', w: 'Movement 25%', t: '90 minutes over 7 days is full marks, 60 earns 85 and 40 earns 65. Sets logged without a time count as 3 minutes each.', src: 'Momma et al., 2022; three US cohorts in BJSM, 2026' },
    { k: 'Steps', w: 'Movement 20%', t: 'An average of 10,000 a day is full marks, 8,000 earns 85. From age 60, 8,000 is full marks. Rest days are left out of the average.', src: 'Paluch et al., Lancet Public Health 2022' },
    { k: 'Hard minutes', w: 'Movement 15%', t: '75 minutes over 7 days is full marks, 30 earns 60.', src: 'Lumen, from Lee et al., 2022' },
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
    hr: [[47, 100], [51, 90], [56, 75], [61, 58], [66, 40], [75, 10], [80, 0]],
    z: [[-3, 0], [-2, 25], [-1, 55], [0, 78], [1, 100]],
    temp: [[0.3, 100], [0.5, 75], [1, 20], [1.5, 0]],
    resp: [[0.5, 100], [1, 70], [2, 20], [3, 0]],
    aerobic: [[0, 0], [75, 25], [150, 50], [300, 85], [450, 100]],
    hard: [[0, 0], [15, 35], [30, 60], [75, 100]],
    strength: [[0, 0], [20, 35], [40, 65], [60, 85], [90, 100]],
    steps: [[2000, 0], [4000, 30], [6000, 60], [8000, 85], [10000, 100]]
  };
  /* BEFORE is the scoring up to 0.98, where an ordinary night already earned about 93. It is kept only so the two can
     be shown side by side (goals.rules === 'before'); nothing is saved with either, so every day is always worked out
     from its readings. d: beats from normal. */
  var BEFORE = {
    sleepW: [50, 15, 10, 25], readyW: { hrv: 30, hr: 25, temp: 15, sleep: 20, load: 10, debt: 10, index: 5 },
    dur: function (h, target) { return lerp(h, 4, 0, target, 100); },
    eff: function (e) { return lerp(e, 65, 0, 90, 100); },
    lat: function (m) { return curve(m, [[15, 100], [30, 70], [60, 0]]); },
    timing: function (m) { return lerp(m, 30, 100, 150, 0); },
    hrvZ: function (z) { return z; },
    hrv: function (z) { return clamp(z >= 0 ? 88 + 12 * z : 88 + 30 * z, 0, 100); },
    hr: function (d) { return clamp(d <= 0 ? 92 - 2 * d : 92 - 9 * d, 0, 100); },
    temp: function (a) { return lerp(a, 0.3, 100, 1.3, 0); },
    load: function (x) { return lerp(x, 1.3, 100, 2.5, 40); },
    debt: function (db) { return db.score; },
    steps: function (v, goal) { return clamp(100 * v / goal, 0, 100); },
    cal: function (v, goal) { return clamp(100 * v / goal, 0, 100); }
  };
  /* 100 means every part was at its best, never a 99.6 rounded up, and never a night with a part it needs missing. */
  function whole100(score, parts, need) {
    if (score !== 100) return score;
    return parts.some(function (p) { return p.score === null ? need.indexOf(p.k) >= 0 : p.score < 100 - 1e-6; }) ? 99 : 100;
  }
  /* What full marks takes in each part, in plain words, and the points it is short of them. A part with no reading is left out. */
  function to100(parts, goals) {
    goals = goals || {};
    var W = parts.reduce(function (a, p) { return a + (p.score === null ? 0 : p.w); }, 0);
    var NEED = { 'Total sleep': '7h 15m to 9h 00m', 'Usual time': 'Within 15 minutes of your usual', 'Efficiency': '92% or more of the time in bed asleep', 'Fell asleep': 'Between 10:00 and 11:30 PM',
      'Heart rate asleep': 'An average of 47 bpm or lower, and not above your normal', 'HRV last night': 'Well above your own normal', 'HRV over 7 days': 'Clearly above your own normal',
      'Body temperature': 'No more than ' + (goals.us ? '0.5 °F' : '0.3 °C') + ' above your normal', 'Breathing rate': 'No more than half a breath above your normal', 'Last night\'s sleep': 'A sleep score of 100',
      'Aerobic minutes': '450 minutes in 7 days, hard ones counting twice', 'Strength': '90 minutes in 7 days', 'Steps': (goals.age >= 60 ? '8,000' : '10,000') + ' a day on average', 'Hard minutes': '75 minutes in 7 days' };
    return parts.filter(function (p) { return p.score !== null; }).map(function (p) { return { k: p.k, need: NEED[p.k] || '', met: p.score >= 100 - 1e-6, lost: W ? p.w / W * (100 - p.score) : 0 }; }).sort(function (a, b) { return b.lost - a.lost; });
  }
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
  var HEART = ['lnHrv', 'hrv', 'hrAvg'];
  // keep(date, nights back): leaves nights out, for a baseline from only some of them.
  function history(days, day, f, win, info, keep) {
    var out = [], fam = [], heart = HEART.includes(f) && days[day], me = heart ? source(days[day], f) : null;
    for (var i = 1, on = day; i <= win; i++) {
      on = priorDay(on);
      var r = days[on], v = r && (!keep || keep(on, i)) ? val(r, f) : null;
      if (v === null || v === undefined) continue;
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
    if (f === 'mid') return midpoint(r);
    return r[f] !== undefined ? r[f] : null;
  }

  /* minutes after 18:00 of the night's midpoint, from the wall-clock times in the strings */
  function wallMin(s) { var m = String(s).match(/T(\d{2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; }
  function midpoint(r) {
    if (!r.bedStart || !r.bedEnd) return null;
    var a = wallMin(r.bedStart); if (a === null) return null;
    var len = (Date.parse(r.bedEnd) - Date.parse(r.bedStart)) / 60000;
    if (!(len > 0 && len < 24 * 60)) return null;
    var s = a - 18 * 60; if (s < 0) s += 1440;
    return s + len / 2;
  }

  /* combine weighted parts that have a value */
  function combine(parts) {
    var w = 0, s = 0;
    parts.forEach(function (p) { if (p.score !== null) { w += p.w; s += p.w * p.score; } });
    return w ? Math.round(s / w) : null;
  }

  /* ---------- the scoring up to 0.98, for the before and now page only ---------- */
  function sleepBefore(days, day, goals) {
    var r = days[day]; if (!r || !r.total) return null;
    var h = r.total / 3600, parts = [], notes = [], R = BEFORE, W = R.sleepW;
    var target = (goals && goals.sleep) || 8;
    var dur = R.dur(h, target);
    parts.push({ k: 'Total sleep', w: W[0], score: dur, v: hm(r.total) });
    // A night within a quarter of an hour of the plan is on the plan: a ring cannot tell 8h 11m from 8h 24m, and
    // nobody needs to hear about 13 minutes.
    if (target * 3600 - r.total >= 900) notes.push(span(target * 3600 - r.total) + ' short of your ' + hm(target * 3600) + ' sleep plan.');
    var eff = Number.isFinite(r.efficiency) && r.efficiency >= 0 && r.efficiency <= 100 ? r.efficiency : null;
    parts.push({ k: 'Efficiency', w: W[1], score: eff === null ? null : R.eff(eff), v: eff === null ? '–' : Math.round(eff) + '%' });
    if (eff !== null && eff < 85) notes.push('You were awake for more of the night than usual (' + Math.round(eff) + '% asleep).');
    var lat = Number.isFinite(r.latency) && r.latency >= 0 ? r.latency / 60 : null;
    parts.push({ k: 'Falling asleep', w: W[2], score: lat === null ? null : R.lat(lat), v: lat === null ? '–' : Math.round(lat) + ' min' });
    if (lat !== null && lat > 30) notes.push('It took ' + Math.round(lat) + ' minutes to fall asleep.');
    var mid = midpoint(r), mids = history(days, day, 'mid', 14), timing = null, tv = '–';
    if (mid !== null && mids.length >= 5) {
      var diff = Math.abs(mid - median(mids));
      timing = R.timing(diff);
      tv = diff <= 10 ? 'On your usual' : Math.round(diff) + ' min off';
      if (diff > 60) notes.push('Your night was ' + Math.round(diff) + ' minutes off your usual timing.');
    }
    parts.push({ k: 'Timing', w: W[3], score: timing, v: tv });
    var score = combine(parts);
    if (r.sleepFrom === 'heart') notes.push('Estimated from the ring\'s heart readings and movement: the ring sends no sleep stages to Lumen.');
    if (r.sleepFrom === 'motion') notes.push('Estimated from how still you were: the ring sent no sleep stages and too few heart readings, so lying awake but still counts as asleep.');
    if (r.sleepEstimated || (eff === null && lat === null && timing === null) || (r.unclassified && lat===null && timing===null)) {
      notes.push('Sleep quality needs more than a time window or duration.'); score = null;
    } else score = Math.min(score, h < 7 ? 69 : 100, Math.round(dur + 10));
    return { score:score, parts:parts, notes:notes };
  }

  function listed(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  /* Early illness signs: two or more of a raised temperature, faster breathing, a higher overnight heart rate and
     a much lower HRV, each against your own last 30 nights (7 needed). One sign alone is ordinary variation.
     x.drank: drinks were logged the evening before. Alcohol does all four of these by itself, so that night is not
     flagged (0.79, from the research notes: "illness flag excluding alcohol nights"); `drank` says why. */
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
  function illness(days, day, x) {
    var r = days[day], signs = [];
    if (!r) return { flag: false, signs: signs };
    var t = warmth(days, day, x);
    if (t !== null && t >= 0.5) signs.push('temperature ' + tempDiff(t, x && x.us));
    var rb = sameHalf(days, day, 'resp', x) || history(days, day, 'resp', 30);
    if (typeof r.resp === 'number' && rb.length >= 7 && r.resp - mean(rb) >= 1) signs.push('breathing ' + (Math.round((r.resp - mean(rb)) * 10) / 10) + ' breaths/min faster');
    var hb = sameHalf(days, day, 'hrAvg', x) || history(days, day, 'hrAvg', 30), h = signal(r, 'hrAvg');
    if (h && hb.length >= 7 && h - mean(hb) >= 3) signs.push('heart rate ' + Math.round(h - mean(hb)) + ' bpm higher');
    var vb = sameHalf(days, day, 'lnHrv', x) || history(days, day, 'lnHrv', 30);
    if (signal(r, 'hrv') && vb.length >= 7) { var z = (Math.log(r.hrv) - mean(vb)) / Math.max(sd(vb) || 0, 0.05); if (z <= -1) signs.push('HRV well below normal'); }
    if (x && x.drank) return { flag: false, signs: signs, drank: signs.length >= 2 };
    return { flag: signs.length >= 2, signs: signs };
  }
  function readinessBefore(days, day, goals) {
    var r = days[day]; if (!r) return null;
    var parts = [], notes = [], info = null, R = BEFORE, W = R.readyW;
    // HRV balance
    var hrvS = null, hrvV = '–';
    if (signal(r,'hrv')) {
      var info = {}, base = history(days, day, 'lnHrv', 60, info);
      hrvV = Math.round(r.hrv) + ' ms';
      if (base.length >= 7) {
        var m = mean(base), s = Math.max(sd(base) || 0, 0.05), z = (Math.log(r.hrv) - m) / s;
        var wk = history(days, day, 'lnHrv', 7);
        hrvS = R.hrv(R.hrvZ(z, wk.length >= 3 ? (mean(wk) - m) / s : null));
        var pct = Math.round(100 * (r.hrv / Math.exp(m) - 1));
        // Under one standard deviation is an ordinary day's wobble: said as a number, not as strain.
        if (z < -0.5) notes.push('HRV is ' + Math.abs(pct) + '% below your normal' + (z < -1 ? ', a sign your body is under strain.' : '.'));
        else if (z > 0.5) notes.push('HRV is ' + pct + '% above your normal.');
      }
    }
    parts.push({ k: 'HRV balance', w: W.hrv, score: hrvS, v: hrvV });
    // resting heart rate
    var low = signal(r, 'hrAvg'), rhrS = null, rhrV = '–';
    if (low) {
      rhrV = Math.round(low) + ' bpm';
      var hb = history(days, day, 'hrAvg', 60, info = info || {});
      if (hb.length >= 7) {
        var d = low - mean(hb);
        rhrS = R.hr(d, low);
        if (d >= 3) notes.push('Mean overnight heart rate is ' + Math.round(d) + ' beats above your normal.');
      }
    }
    parts.push({ k: 'Mean overnight heart rate', w: W.hr, score: rhrS, v: rhrV });
    // temperature
    var t = r.tempDev, tS = null, tV = '–';
    if (t !== undefined && t !== null) {
      var a = Math.abs(t);
      tS = R.temp(a);
      tV = tempDiff(t, goals && goals.us);
      if (t >= 0.5) notes.push('Body temperature is ' + tV + ' from normal. Watch for signs of getting sick.');
    }
    parts.push({ k: 'Body temperature', w: W.temp, score: tS, v: tV });
    var sl = sleepBefore(days, day, goals);
    parts.push({ k: 'Last night\'s sleep', w: W.sleep, score: sl ? sl.score : null, v: sl && sl.score !== null ? String(sl.score) : '–' });
    // yesterday's load
    var y = days[addDays(day, -1)], loadS = null, loadV = '–';
    if (y && val(y,'activeCal') != null) {
      var lb = history(days, addDays(day, -1), 'activeCal', 14), med = median(lb);
      loadV = Math.round(y.activeCal) + ' kcal';
      if (med && lb.length >= 5) {
        var ratio = y.activeCal / med;
        loadS = R.load(ratio);
        if (ratio > 1.6) notes.push('Yesterday was much more active than usual; take it easier if you feel it.');
      }
    }
    parts.push({ k: 'Recovery from activity', w: W.load, score: loadS, v: loadV });
    // Sleep balance: the last two weeks of sleep, naps included, against your sleep need.
    var db = debt(days, day, sleepNeed(days, day, goals && goals.sleep));
    parts.push({ k: 'Sleep balance', w: W.debt, score: db ? R.debt(db) : null, v: db ? (db.min < 30 ? 'No debt' : span(db.min * 60) + ' debt') : '–' });
    if (db && db.min >= 300) notes.push('You are about ' + Math.round(db.min / 60) + ' hours short over the last two weeks. An earlier night or a nap helps more than a lie-in.');
    // Recovery index: how early in the night heart rate reached its lowest.
    var ri = recoveryIndex(r);
    parts.push({ k: 'Recovery index', w: W.index, score: ri ? ri.score : null, v: ri ? ri.text : '–' });
    // A ring night without stages still has the ring's own overnight heart readings: score it from those, as partial.
    var ringHeart = r.stagesMissing && r.timeInBed > 3 * 3600 && (r.hrvSource === 'ring' || r.hrSource === 'ring');
    if ((hrvS === null && rhrS === null) || !r.total || (r.sleepEstimated && !ringHeart)) {
      // 0.65: say exactly what is missing, so a blank score is never a mystery.
      var why = !r.total ? 'night' : (r.sleepEstimated && !ringHeart) ? 'sleep' : !signal(r, 'hrv') && !signal(r, 'hrAvg') ? 'heart' : 'baseline';
      var have = Math.max(signal(r, 'hrv') ? history(days, day, 'lnHrv', 60).length : 0, signal(r, 'hrAvg') ? history(days, day, 'hrAvg', 60).length : 0);
      // 0.67: while the heart baseline is still filling (or the ring sent no usable heart readings), give an early
      // estimate from what does not need a baseline: last night's sleep, sleep balance, temperature, the recovery
      // index, yesterday's load, and heart readings against the 3+ nights there are. Clearly marked as an estimate.
      if (why === 'baseline' || why === 'heart') {
        var early = parts.map(function (p) { return Object.assign({}, p); }), hp = early[0], rp = early[1];
        if (why === 'baseline' && have >= 3) {
          if (signal(r, 'hrv')) { var eb = history(days, day, 'lnHrv', 60); if (eb.length >= 3) { var ez = (Math.log(r.hrv) - mean(eb)) / Math.max(sd(eb) || 0, 0.15); hp.score = R.hrv(ez); } }
          if (signal(r, 'hrAvg')) { var ehb = history(days, day, 'hrAvg', 60); if (ehb.length >= 3) { var ed = signal(r, 'hrAvg') - mean(ehb); rp.score = R.hr(ed, signal(r, 'hrAvg')); } }
        }
        var sleepIn = sl && sl.score !== null, got = early.filter(function (p) { return p.score !== null; }).length;
        if (sleepIn && got >= 1) {
          var est = why === 'heart' ? 'Estimate · no usable heart readings came in for this night, so this leans on sleep, temperature and activity.' :
            'Estimate · readiness compares your heart readings with your own normal, which needs 7 nights and has ' + have + ' so far. Until then this leans on sleep, temperature and activity' + (have >= 3 ? ', with heart readings against the nights there are.' : '.');
          return { score: Math.min(99, combine(early)), parts: early, notes: notes.concat(est), partial: true, early: true, why: why, have: have, need: 7 };
        }
      }
      var said = why === 'night' ? 'No night is recorded for this day yet.' :
        why === 'sleep' ? 'This night is only a time window, with no heart readings from the ring to go on.' :
        why === 'heart' ? 'No usable overnight heart rate or HRV came in for this night.' :
        'Readiness compares tonight\'s heart readings with your own normal. It needs 7 earlier nights of them and has ' + have + ' so far.';
      return { score: null, parts: parts, notes: notes.concat(said), why: why, have: have, need: 7 };
    }
    if (hrvS === null || rhrS === null) notes.push('Partial estimate · one heart signal has a baseline.');
    if (ringHeart && r.sleepEstimated) notes.push('Partial estimate · the ring sent no sleep stages for this night, so sleep is not part of it.');
    if (info && info.bridged) notes.push('Your normal includes nights from the ring maker\'s app until Lumen has a week of its own readings.');
    var ill = illness(days, day, goals);
    if (ill.flag) notes.unshift('Possible early signs of illness: ' + listed(ill.signs) + '. Take it easy, and watch for symptoms.');
    else if (ill.drank) notes.unshift('Last night shows ' + listed(ill.signs) + '. You logged drinks the evening before, which usually does this, so it is not read as a sign of illness.');
    const value=combine(parts);
    return { score:value, parts, notes, partial:hrvS===null || rhrS===null || sl?.score==null };
  }

  function activityBefore(days, day, goals) {
    var r = days[day]; if (!r || (r.steps == null && r.activeCal == null)) return null;
    goals = goals || {}; var gs = goals.steps || 8000, gc = goals.cal || 400, R = BEFORE;
    var parts = [
      { k: 'Steps', w: 60, score: r.steps == null ? null : R.steps(r.steps, gs), v: r.steps == null ? '–' : fmtNum(Math.round(r.steps)) },
      { k: 'Active calories', w: 40, score: r.activeCal == null ? null : R.cal(r.activeCal, gc), v: r.activeCal == null ? '–' : Math.round(r.activeCal) + ' kcal' }
    ];
    var notes = [];
    if (goals.rest) return {score:null,parts:parts.map(p=>({...p,score:null})),notes:['Rest day · activity goals paused. Measurements are still recorded.']};
    if (r.activityHours != null) notes.push('Ring estimate · ' + r.activityHours + ' h covered at ' + Number(r.activityWeightKg||75).toFixed(1) + ' kg.');
    // A ring estimate that covers under 16 hours is part of a day, and part of a day is not scored.
    if (r.activeCal != null && r.activityHours < 16) return { score:null, parts:parts, notes:notes.concat('Part of a day · the ring covered ' + r.activityHours + ' of the 16 hours a score needs.') };
    /* 0.78: a ring that Lumen reads itself sends no step count, so every past day was "partial" and Movement stayed
       blank in history, while today's live score (activityLive, which leaves a missing measure out) showed a number
       that vanished at midnight. When the ring's own estimate covers the day (16 hours or more), the day is scored on
       active calories alone and says so. Any other day with one measure missing is still not scored: there a missing
       reading usually means a sync that has not finished. */
    if (r.steps == null && r.activeCal != null && r.activityHours >= 16) notes.push('Scored on active calories alone · the ring sends no step count.');
    else if (r.steps == null || r.activeCal == null) return { score:null, parts:parts, notes:notes.concat('Partial activity · both steps and active calories are needed.') };
    if (r.steps != null && r.steps < gs) notes.push(fmtNum(gs - Math.round(r.steps)) + ' steps short of ' + fmtNum(gs) + '.');
    return { score: combine(parts), parts: parts, notes: notes };
  }

  /* ---------- the scoring in use ---------- */
  // Hours on a clock that runs past midnight (1 AM is 25) when a night's sleep began, or null.
  function onsetHour(r) {
    var m = r.bedStart ? wallMin(r.bedStart) : null; if (m === null) return null;
    m += Number.isFinite(r.latency) && r.latency > 0 ? r.latency / 60 : 0;
    return (m < 14 * 60 ? m + 1440 : m) / 60;
  }
  function clock12(h) { var m = Math.round(h * 60) % 1440, H = Math.floor(m / 60); return (H % 12 || 12) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60) + (H < 12 ? ' AM' : ' PM'); }

  function sleepScore(days, day, goals) {
    if (isBefore(goals)) return sleepBefore(days, day, goals);
    var r = days[day]; if (!r || !r.total) return null;
    var h = r.total / 3600, parts = [], notes = [], target = (goals && goals.sleep) || 8;
    var dur = curve(h, C.dur);
    parts.push({ k: 'Total sleep', w: 45, score: dur, v: hm(r.total) });
    // A night within a quarter of an hour of the plan is on the plan: a ring cannot tell 8h 11m from 8h 24m, and
    // nobody needs to hear about 13 minutes.
    if (target * 3600 - r.total >= 900) notes.push(span(target * 3600 - r.total) + ' short of your ' + hm(target * 3600) + ' sleep plan.');
    var mid = midpoint(r), mids = history(days, day, 'mid', 14), usual = null, uv = '–';
    if (mid !== null && mids.length >= 5) {
      var diff = Math.abs(mid - median(mids));
      usual = curve(diff, C.usual);
      uv = diff <= 15 ? 'On your usual' : Math.round(diff) + ' min off';
      if (diff > 60) notes.push('Your night was ' + Math.round(diff) + ' minutes off your usual timing.');
    }
    parts.push({ k: 'Usual time', w: 25, score: usual, v: uv });
    var eff = Number.isFinite(r.efficiency) && r.efficiency >= 0 && r.efficiency <= 100 ? r.efficiency : null;
    parts.push({ k: 'Efficiency', w: 18, score: eff === null ? null : curve(eff, C.eff), v: eff === null ? '–' : Math.round(eff) + '%' });
    if (eff !== null && eff < 85) notes.push('You were awake for more of the night than usual (' + Math.round(eff) + '% asleep).');
    var lat = Number.isFinite(r.latency) && r.latency >= 0 ? r.latency / 60 : null;
    if (lat !== null && lat > 30) notes.push('It took ' + Math.round(lat) + ' minutes to fall asleep.');
    var on = onsetHour(r);
    parts.push({ k: 'Fell asleep', w: 12, score: on === null ? null : curve(on, C.onset), v: on === null ? '–' : clock12(on) });
    if (r.sleepFrom === 'heart') notes.push('Estimated from the ring\'s heart readings and movement: the ring sends no sleep stages to Lumen.');
    if (r.sleepFrom === 'motion') notes.push('Estimated from how still you were: the ring sent no sleep stages and too few heart readings, so lying awake but still counts as asleep.');
    var score = null;
    if (r.sleepEstimated || (eff === null && lat === null && usual === null) || (r.unclassified && lat === null && usual === null)) notes.push('Sleep quality needs more than a time window or duration.');
    else score = whole100(Math.min(combine(parts), Math.round(dur + 25)), parts, ['Usual time', 'Efficiency', 'Fell asleep']);
    return { score: score, parts: parts, notes: notes };
  }

  /* Sleep over a stretch of nights: 28 for the monthly view, 90 for the Longevity score. How much the middle of the
     night moves about and the average length weigh the same, and the total stops 25 points above the weaker of the
     two. Needs half the nights of a month (need nights). { score, parts, nights } with score null until then. */
  function sleepSpan(days, day, win, need) {
    win = win || 28; need = need || 14;
    var mids = [], hours = [], effs = [], ons = [];
    for (var i = 0; i < win; i++) {
      var r = days[addDays(day, -i)]; if (!r || !r.total || r.sleepEstimated) continue;
      hours.push(r.total / 3600);
      var m = midpoint(r), o = onsetHour(r); if (m !== null) mids.push(m); if (o !== null) ons.push(o);
      if (Number.isFinite(r.efficiency) && r.efficiency > 0 && r.efficiency <= 100) effs.push(r.efficiency);
    }
    var ok = function (a) { return a.length >= need; }, sp = ok(mids) ? sd(mids) : null, h = ok(hours) ? mean(hours) : null, st = ok(hours) ? sd(hours) * 60 : null, e = ok(effs) ? mean(effs) : null, on = ok(ons) ? mean(ons) : null;
    var parts = [
      { k: 'Regular timing', w: 35, score: sp === null ? null : curve(sp, C.spread), v: sp === null ? '–' : 'Within ' + Math.round(sp) + ' min' },
      { k: 'Average length', w: 35, score: h === null ? null : curve(h, C.dur), v: h === null ? '–' : hm(h * 3600) },
      { k: 'Steady length', w: 10, score: st === null ? null : curve(st, C.steady), v: st === null ? '–' : 'Within ' + Math.round(st) + ' min' },
      { k: 'Efficiency', w: 12, score: e === null ? null : curve(e, C.eff), v: e === null ? '–' : Math.round(e) + '%' },
      { k: 'Fell asleep', w: 8, score: on === null ? null : curve(on, C.onset), v: on === null ? '–' : clock12(on) }
    ];
    var score = sp === null || h === null ? null : whole100(Math.min(combine(parts), Math.round(Math.min(parts[0].score, parts[1].score) + 25)), parts, ['Efficiency', 'Fell asleep']);
    return { score: score, parts: parts, nights: hours.length, need: need };
  }

  /* Your normal for one signal: the 60 nights before the last 7, so a week that drifts is measured against what came
     before it. Until those hold 7 nights, every earlier night in the 67 counts. With cycle tracking on, the same half of
     earlier cycles comes first. */
  function normal(days, day, f, info, x) {
    var half = sameHalf(days, day, f, x); if (half) { if (info) info.half = true; return half; }
    var all = history(days, day, f, 67, info), i = {}, wk = history(days, day, f, 7, i);
    // history lists the newest first, one source at a time, so the week's own nights lead the list.
    var older = !i.bridged && !(info && info.bridged) ? all.slice(wk.length) : all;
    return older.length >= 7 ? older : all;
  }
  function readiness(days, day, goals) {
    if (isBefore(goals)) return readinessBefore(days, day, goals);
    var r = days[day]; if (!r) return null;
    var parts = [], notes = [], info = {}, hv = signal(r, 'hrv'), hr = signal(r, 'hrAvg');
    // How it moves: nights so far, and whether there are enough of them for a normal.
    var hBase = hr ? normal(days, day, 'hrAvg', info, goals) : [], vInfo = {}, vBase = hv ? normal(days, day, 'lnHrv', vInfo, goals) : [];
    // Each signal has its own: heart rate borrowing nights from another app says nothing about HRV.
    info = { bridged: info.bridged || vInfo.bridged, half: info.half || vInfo.half };
    function hrPart(min) { return hBase.length < min ? null : clamp(curve(hr, C.hr) - 9 * Math.max(0, hr - mean(hBase)), 0, 100); }
    function zOf(v, floor) { return (v - mean(vBase)) / Math.max(sd(vBase) || 0, floor); }
    var hrS = hr ? hrPart(7) : null, nightS = null, weekS = null, weekV = '–';
    if (hrS !== null && hr - mean(hBase) >= 3) notes.push('Your heart rate asleep is ' + Math.round(hr - mean(hBase)) + ' beats above your normal.');
    if (hv && vBase.length >= 7) {
      var z = zOf(Math.log(hv), 0.05), m = mean(vBase), pct = Math.round(100 * (hv / Math.exp(m) - 1));
      nightS = curve(z, C.z);
      // Under one standard deviation is an ordinary day's wobble: said as a number, not as strain.
      if (z < -0.5) notes.push('HRV is ' + Math.abs(pct) + '% below your normal' + (z < -1 ? ', a sign your body is under strain.' : '.'));
      else if (z > 0.5) notes.push('HRV is ' + pct + '% above your normal.');
      var wk = [Math.log(hv)].concat(history(days, day, 'lnHrv', 6));
      // An average of a week moves about half as much as one night, so its scale is half as wide.
      if (wk.length >= 4) { weekS = curve(zOf(mean(wk), 0.05) * 2, C.z); weekV = Math.round(Math.exp(mean(wk))) + ' ms'; }
    }
    parts.push({ k: 'Heart rate asleep', w: 35, score: hrS, v: hr ? Math.round(hr) + ' bpm' : '–' });
    parts.push({ k: 'HRV last night', w: 20, score: nightS, v: hv ? Math.round(hv) + ' ms' : '–' });
    parts.push({ k: 'HRV over 7 days', w: 20, score: weekS, v: weekV });
    var t = typeof r.tempDev === 'number' ? r.tempDev : null, tv = t === null ? '–' : tempDiff(t, goals && goals.us);
    // Only warmth costs points: illness raises it, while a cool room or a loose ring lowers it.
    var warm = warmth(days, day, goals);
    parts.push({ k: 'Body temperature', w: 12.5, score: warm === null ? null : curve(Math.max(0, warm), C.temp), v: tv });
    if (warm !== null && warm >= 0.5) notes.push('Body temperature is ' + tempDiff(warm, goals && goals.us) + ' from normal. Watch for signs of getting sick.');
    var rb = typeof r.resp === 'number' && r.resp > 0 ? normal(days, day, 'resp', null, goals) : [], up = rb.length >= 7 ? r.resp - mean(rb) : null;
    parts.push({ k: 'Breathing rate', w: 12.5, score: up === null ? null : curve(Math.max(0, up), C.resp), v: typeof r.resp === 'number' && r.resp > 0 ? Math.round(r.resp * 10) / 10 + ' a minute' : '–' });
    // Context without points: sleep has its own score, and yesterday's effort shows up in the heart readings.
    var y = days[addDays(day, -1)], lb = y && val(y, 'activeCal') != null ? history(days, addDays(day, -1), 'activeCal', 14) : [], med = median(lb);
    if (med && lb.length >= 5 && y.activeCal / med > 1.6) notes.push('Yesterday was much more active than usual; take it easier if you feel it.');
    // A ring night without stages still has the ring's own overnight heart readings: score it from those.
    var ringHeart = r.stagesMissing && r.timeInBed > 3 * 3600 && (r.hrvSource === 'ring' || r.hrSource === 'ring');
    if ((nightS === null && hrS === null) || !r.total || (r.sleepEstimated && !ringHeart)) {
      // 0.65: say exactly what is missing, so a blank score is never a mystery.
      var why = !r.total ? 'night' : (r.sleepEstimated && !ringHeart) ? 'sleep' : !hv && !hr ? 'heart' : 'baseline', have = Math.max(vBase.length, hBase.length);
      /* 0.67: while the baseline is still filling (or no usable heart readings came in), an early estimate from what
         needs no baseline: the heart rate's own level, temperature, and last night's sleep standing in for the rest.
         Heart readings count against the 3 or more nights there are. Clearly marked as an estimate. */
      var sl = why === 'baseline' || why === 'heart' ? sleepScore(days, day, goals) : null;
      if (sl && sl.score !== null) {
        var early = parts.map(function (p) { return Object.assign({}, p); });
        if (hr && have >= 3) early[0].score = hrPart(3);
        if (hv && vBase.length >= 3) early[1].score = curve(zOf(Math.log(hv), 0.15), C.z);
        early.push({ k: 'Last night\'s sleep', w: 25, score: sl.score, v: String(sl.score) });
        var est = why === 'heart' ? 'Estimate · no usable heart readings came in for this night, so this leans on sleep and temperature.' :
          'Estimate · readiness compares your heart readings with your own normal, which needs 7 nights and has ' + have + ' so far. Until then this leans on sleep and temperature' + (have >= 3 ? ', with heart readings against the nights there are.' : '.');
        return { score: Math.min(99, combine(early)), parts: early, notes: notes.concat(est), partial: true, early: true, why: why, have: have, need: 7 };
      }
      var said = why === 'night' ? 'No night is recorded for this day yet.' :
        why === 'sleep' ? 'This night is only a time window, with no heart readings from the ring to go on.' :
        why === 'heart' ? 'No usable overnight heart rate or HRV came in for this night.' :
        'Readiness compares tonight\'s heart readings with your own normal. It needs 7 earlier nights of them and has ' + have + ' so far.';
      return { score: null, parts: parts, notes: notes.concat(said), why: why, have: have, need: 7 };
    }
    if (nightS === null || hrS === null) notes.push('Partial estimate · one heart signal has a baseline.');
    if (info.bridged) notes.push('Your normal includes nights from the ring maker\'s app until Lumen has a week of its own readings.');
    if (info.half) notes.push('Compared with the same half of your earlier cycles.');
    var ill = illness(days, day, goals), value = whole100(combine(parts), parts, ['Heart rate asleep', 'HRV last night', 'HRV over 7 days']);
    if (ill.flag) { value = Math.min(value, 40); notes.unshift('Possible early signs of illness: ' + listed(ill.signs) + '. Take it easy, and watch for symptoms.'); }
    else if (ill.drank) notes.unshift('Last night shows ' + listed(ill.signs) + '. You logged drinks the evening before, which usually does this, so it is not read as a sign of illness.');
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
  function movement(days, day, goals, frac) {
    goals = goals || {};
    var live = frac !== null, num = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null; };
    var mod = 0, vig = 0, str = 0, steps = 0, stepW = 0, seen = 0, had = 0, read = 0, any = false, on7 = { eq: 0, vig: 0, str: 0 };
    for (var i = 0; i < (live ? 8 : 7); i++) {
      var d = addDays(day, -i), w = i === 7 ? 1 - frac : 1; if (!(w > 0)) continue;
      var r = days[d] || {}, t = goals.train ? goals.train(d) : null, s = num(r.steps), rest = !!(goals.restOn && goals.restOn(d)), rd = s !== null || num(r.activeCal) !== null;
      if (t) {
        mod += w * (t.mod || 0); vig += w * (t.vig || 0); str += w * (t.str || 0); if (t.mod || t.vig || t.str) any = true;
        if (rd || i === 0 && live) { on7.eq += w * ((t.mod || 0) + 2 * (t.vig || 0)); on7.vig += w * (t.vig || 0); on7.str += w * (t.str || 0); }
      }
      // Today's steps count for the part of the day that has passed, so an early hour never reads as a quiet day.
      if (s !== null && !rest) { steps += w * s; stepW += i === 0 && live ? frac : w; }
      if (i === 0 && live) had += frac;
      else if (rd) had += w;
      if (i < 7 && (rd || t)) seen++;
      if (i < 7 && rd) read++;
    }
    // Nothing since the day before yesterday: old days are not shown as today's.
    if (!seen || !(days[day] || days[addDays(day, -1)])) return null;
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
    if (seen < MOVE_DAYS) { notes.push('Movement needs ' + MOVE_DAYS + ' days with readings and has ' + seen + ' so far.'); return x; }
    if (!on) return x;
    if (avg === null && !any) { notes.push('No steps and no workouts came in for these 7 days, so there is nothing to score.'); return x; }
    if (up > 1 && read < 7) notes.push('Only ' + read + ' of these 7 days have readings, so they stand in for the whole week. This is an early estimate.');
    if (!any) notes.push('No workout is recorded in these 7 days. If you did one, log it and its points come in.');
    if (avg === null) notes.push('No step count came in, so the other parts share its points.');
    x.score = whole100(combine(parts), parts, ['Steps']);
    return x;
  }
  function activity(days, day, goals) { return isBefore(goals) ? activityBefore(days, day, goals) : days[day] ? movement(days, day, goals, null) : null; }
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
  function sleepNeed(days, day, fallbackH) {
    var v = [];
    for (var i = 14; i < 70; i++) { var s = slept(days[addDays(day, -i)]); if (s !== null) v.push(s); }
    return clamp(v.length >= 14 ? mean(v) / 60 : fallbackH > 0 ? fallbackH : 8, 7, 8);
  }
  /* Sleep debt over the 14 nights up to `day`: each night's shortfall against your need (needH hours, 8 by default),
     the most recent nights counting most (weights 1 down to about 0.5). A long night pays back at most 2 hours, so one
     lie-in never wipes out two weeks. Unmeasured nights are left out; it needs 7 measured nights.
     { min, level: none|low|moderate|high, score 0-100 for readiness, nights, avg } or null. */
  function debt(days, day, needH) {
    var need = (needH > 0 ? needH : 8) * 60, sum = 0, n = 0, all = [];
    for (var i = 0; i < 14; i++) {
      var s = slept(days[addDays(day, -i)]);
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
     alcohol or a hard evening workout. { at (0-1), afterMin, score, text } or null. */
  function recoveryIndex(r) {
    var c = r && r.hrNight;
    if (!Array.isArray(c) || c.length < 12 || !(r.timeInBed > 3 * 3600)) return null;
    var lo = Infinity; c.forEach(function (p) { if (p[1] < lo) lo = p[1]; });
    var first = null; c.forEach(function (p) { if (first === null && p[1] <= lo + 1) first = p[0]; });
    var at = first / 1000, after = Math.round(at * r.timeInBed / 60);
    var score = Math.round(at <= 0.5 ? 100 : lerp(at, 0.5, 100, 0.85, 35));
    return { at: at, afterMin: after, score: score, text: 'lowest ' + span(after * 60) + ' in' };
  }

  function band(s) { return s === null || s === undefined ? '' : s >= 85 ? 'High' : s >= 70 ? 'Good' : s >= 60 ? 'Fair' : 'Pay attention'; }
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

  var api = { debt: debt, sleepNeed: sleepNeed, slept: slept, recoveryIndex: recoveryIndex, illness: illness, sameRing: sameRing, family: family, source:source, signal:signal, to100: to100, curve: curve, CURVES: C, sleepSpan: sleepSpan, day: day, sleepScore: sleepScore, readiness: readiness, activity: activity, activityLive: activityLive, band: band, span: span, tempDiff: tempDiff, hm: hm, fmtNum: fmtNum, addDays: addDays, midpoint: midpoint, baseline: baseline, METHODS: METHODS, val: val };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenScore = api;
})(this);

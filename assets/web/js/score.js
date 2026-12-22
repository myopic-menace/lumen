/* Lumen scoring: sleep, readiness and activity scores worked out on the phone from published guidance.
   Every score is 0-100 and comes with plain-language reasons. Weights are Lumen's own choice, listed in METHODS. */
(function (root) {
  'use strict';

  var METHODS = [
    { k: 'Sleep duration', w: 'Sleep 40%', t: 'Full marks from your sleep goal (8 h to start with) to 9 h 15 min; much longer nights lose a little. An hour short of an 8 h goal earns about 65 of 100, and half the goal earns nothing. A night under 7 h stops at 69 whatever else went well.', src: 'Lumen heuristics. Adult range of 7 to 9 h from AASM/SRS (2015) and NSF' },
    { k: 'Sleep efficiency', w: 'Sleep 25%', t: '95% asleep earns full marks, 90% earns 78 and 85% earns 60. Estimated stages are shown separately.', src: 'Lumen, stricter than the 85% and 20 minutes awake that NSF (2017) calls good' },
    { k: 'Falling asleep', w: 'Sleep 10%', t: '15 minutes or less is full marks, 30 minutes earns 60.', src: 'Lumen' },
    { k: 'Sleep timing', w: 'Sleep 25%', t: 'Middle of the night within 10 minutes of your 2-week usual scores full marks. Half an hour off earns 80, an hour off 50.', src: 'Sleep regularity research (Phillips et al., 2017; Windred et al., 2024)' },
    { k: 'HRV balance', w: 'Readiness 28%', t: 'Last night\'s HRV (log rMSSD) against your own 60-day normal. Your normal earns 75, and full marks takes about 1.25 standard deviations above it. There is no fixed target, because healthy people differ too much. A high night after an ordinary week counts for half its rise.', src: 'HRV-guided training (Plews et al., 2012-2013; Kiviniemi et al., 2007)' },
    { k: 'Mean overnight heart rate', w: 'Readiness 24%', t: 'The level first: 50 bpm or lower is full marks, 60 earns 78 and 70 earns 60. Then the change against your prior 60 days from the same source: each beat above costs 9, a night below adds a little, but only the level earns the last points. Legacy minima are shown for context only.', src: 'Buchheit, 2014 (change from normal); Quer et al., 2020 and Zhang et al., 2016 (level)' },
    { k: 'Body temperature', w: 'Readiness 9%', t: 'Night skin temperature difference from your normal. Points start to go beyond 0.1 °C (0.2 °F); more than about 0.5 °C (0.9 °F) is flagged.', src: 'Mason et al., 2022 (wearable temperature and illness)' },
    { k: 'Last night\'s sleep', w: 'Readiness 22%', t: 'The sleep score above feeds readiness.', src: 'Lumen' },
    { k: 'Sleep balance', w: 'Readiness 8%', t: 'Your last 14 nights, naps included, against your sleep need: your average night over the 8 weeks before, kept between 7 and 8 hours. Recent nights count most; a long night pays back at most 2 hours. Under 30 minutes of debt is full marks, 5 hours is half.', src: 'Sleep debt and recovery research (Van Dongen et al., 2003; Banks et al., 2010)' },
    { k: 'Recovery index', w: 'Readiness 4%', t: 'When overnight heart rate reached its lowest. In the first half of the night is full marks.', src: 'Lumen, from the ring\'s 5-minute heart rate' },
    { k: 'Recovery from activity', w: 'Readiness 5%', t: 'Yesterday\'s active calories against your 2-week typical day. A typical day or an easier one is full marks.', src: 'Training load ratio idea (Gabbett, 2016)' },
    { k: 'Steps', w: 'Movement 60%', t: 'Personal goal, initially 8,000. Meeting it earns 85. Full marks takes a quarter more, and never less than 10,000. A score needs both measures, except on days your ring covered without a step count: those are scored on active calories.', src: 'Paluch et al., Lancet Public Health 2022' },
    { k: 'Active calories', w: 'Movement 40%', t: 'Personal goal, initially 400, Meeting it earns 85. Full marks takes half as much again, and never less than 500. Ring estimates need 16 hours of coverage.', src: 'Lumen default. The 500 floor is Lumen\'s, from 2,000 to 3,500 kcal a week in Paffenbarger et al., 1986' }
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
  /* How each reading turns into points. NOW is the scoring in use: an ordinary night against your own normal lands in
     the high 70s to low 80s, and 85 or more takes a night that is better than usual. BEFORE is the scoring up to 0.98,
     where an ordinary night already earned about 93. It is kept only so the two can be shown side by side
     (goals.rules === 'before'); nothing is saved with either, so every day is always worked out from its readings.
     z: standard deviations from normal. d: beats from normal. f: share of the goal. */
  function goalMark(v, goal, full) { return v < goal ? clamp(85 * v / goal, 0, 85) : lerp(v, goal, 85, full, 100); }
  var NOW = {
    sleepW: [40, 25, 10, 25], readyW: { hrv: 28, hr: 24, temp: 9, sleep: 22, load: 5, debt: 8, index: 4 },
    dur: function (h, target) { return h > 9.25 ? curve(h, [[9.25, 100], [10.5, 80], [12, 50]]) : curve(h / target, [[0.5, 0], [0.875, 65], [1, 100]]); },
    eff: function (e) { return curve(e, [[70, 0], [85, 60], [90, 78], [95, 100]]); },
    lat: function (m) { return curve(m, [[15, 100], [30, 60], [60, 0]]); },
    timing: function (m) { return curve(m, [[10, 100], [30, 80], [60, 50], [120, 0]]); },
    // One high night after an ordinary week is half chance: it counts for half its rise over the week. A low night counts in full.
    hrvZ: function (z, week) { return week !== null && z > week ? (z + week) / 2 : z; },
    hrv: function (z) { return clamp(z >= 0 ? 75 + 20 * z : 75 + 27 * z, 0, 100); },
    /* The level itself, on one fixed scale for everyone, then the change from normal. 50 or lower is full marks (95% of
       men sit above that, Quer 2020), about average (63 for men, 67 for women, Oura 2026) earns around 70. A night
       under your normal adds up to 10, but never past 95: the last points only come from the level. */
    hr: function (d, bpm) {
      var level = curve(bpm, [[50, 100], [60, 78], [70, 60], [85, 0]]);
      return d <= 0 ? Math.max(level, Math.min(95, level + Math.min(10, -2 * d))) : clamp(level - 9 * d, 0, 100);
    },
    temp: function (a) { return curve(a, [[0.1, 100], [0.3, 85], [0.5, 60], [1.2, 0]]); },
    load: function (x) { return curve(x, [[1, 100], [1.3, 85], [1.6, 65], [2.5, 20]]); },
    debt: function (db) { return curve(db.min, [[30, 100], [300, 50], [600, 0]]); },
    /* Meeting the goal is 85 whatever the goal is; full marks also has a fixed floor, so an easy goal cannot make 100
       easy. Steps: a quarter past the goal and at least 10,000. Calories: half past it and at least 500. */
    steps: function (v, goal) { return goalMark(v, goal, Math.max(1.25 * goal, 10000)); },
    cal: function (v, goal) { return goalMark(v, goal, Math.max(1.5 * goal, 500)); }
  };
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
  function whole100(score, parts, need, R) {
    if (score !== 100 || R === BEFORE) return score;
    return parts.some(function (p) { return p.score === null ? need.indexOf(p.k) >= 0 : p.score < 100 - 1e-6; }) ? 99 : 100;
  }
  /* What full marks takes in each part, in plain words, and the points it is short of them. A part with no reading is left out. */
  function to100(parts, goals) {
    goals = goals || {};
    var t = goals.sleep || 8, gs = goals.steps || 8000, gc = goals.cal || 400, W = parts.reduce(function (a, p) { return a + (p.score === null ? 0 : p.w); }, 0);
    var NEED = { 'Total sleep': hm(t * 3600) + ' (your goal) to 9h 15m', 'Efficiency': '95% or more of the time in bed asleep', 'Falling asleep': '15 minutes or less', 'Timing': 'Within 10 minutes of your usual',
      'HRV balance': 'Well above your own normal, and the week too', 'Mean overnight heart rate': '50 bpm or lower, and not above your normal', 'Body temperature': 'Within ' + (goals.us ? '0.2 °F' : '0.1 °C') + ' of your normal',
      'Last night\'s sleep': 'A sleep score of 100', 'Recovery from activity': 'Yesterday no harder than a typical day', 'Sleep balance': 'Under 30 minutes of debt', 'Recovery index': 'Lowest heart rate in the first half of the night',
      'Steps': fmtNum(Math.round(Math.max(1.25 * gs, 10000))) + ' steps', 'Active calories': fmtNum(Math.round(Math.max(1.5 * gc, 500))) + ' kcal' };
    return parts.filter(function (p) { return p.score !== null; }).map(function (p) { return { k: p.k, need: NEED[p.k] || '', met: p.score >= 100 - 1e-6, lost: W ? p.w / W * (100 - p.score) : 0 }; }).sort(function (a, b) { return b.lost - a.lost; });
  }
  function rules(goals) { return goals && goals.rules === 'before' ? BEFORE : NOW; }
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
  function history(days, day, f, win, info) {
    var out = [], fam = [], heart = HEART.includes(f) && days[day], me = heart ? source(days[day], f) : null;
    for (var i = 1; i <= win; i++) {
      var r = days[addDays(day, -i)], v = r ? val(r, f) : null;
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

  function sleepScore(days, day, goals) {
    var r = days[day]; if (!r || !r.total) return null;
    var h = r.total / 3600, parts = [], notes = [], R = rules(goals), W = R.sleepW;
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
    if (score !== null) score = whole100(score, parts, ['Efficiency', 'Timing'], R);
    return { score:score, parts:parts, notes:notes };
  }

  /* Early illness signs: two or more of a raised temperature, faster breathing, a higher overnight heart rate and
     a much lower HRV, each against your own last 30 nights (7 needed). One sign alone is ordinary variation.
     x.drank: drinks were logged the evening before. Alcohol does all four of these by itself, so that night is not
     flagged (0.79, from the research notes: "illness flag excluding alcohol nights"); `drank` says why. */
  function illness(days, day, x) {
    var r = days[day], signs = [];
    if (!r) return { flag: false, signs: signs };
    if (typeof r.tempDev === 'number' && r.tempDev >= 0.5) signs.push('temperature ' + tempDiff(r.tempDev, x && x.us));
    var rb = history(days, day, 'resp', 30);
    if (typeof r.resp === 'number' && rb.length >= 7 && r.resp - mean(rb) >= 1) signs.push('breathing ' + (Math.round((r.resp - mean(rb)) * 10) / 10) + ' breaths/min faster');
    var hb = history(days, day, 'hrAvg', 30), h = signal(r, 'hrAvg');
    if (h && hb.length >= 7 && h - mean(hb) >= 3) signs.push('heart rate ' + Math.round(h - mean(hb)) + ' bpm higher');
    var vb = history(days, day, 'lnHrv', 30);
    if (signal(r, 'hrv') && vb.length >= 7) { var z = (Math.log(r.hrv) - mean(vb)) / Math.max(sd(vb) || 0, 0.05); if (z <= -1) signs.push('HRV well below normal'); }
    if (x && x.drank) return { flag: false, signs: signs, drank: signs.length >= 2 };
    return { flag: signs.length >= 2, signs: signs };
  }
  function readiness(days, day, goals) {
    var r = days[day]; if (!r) return null;
    var parts = [], notes = [], info = null, R = rules(goals), W = R.readyW;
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
    var sl = sleepScore(days, day, goals);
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
    if (ill.flag) notes.unshift('Possible early signs of illness: ' + ill.signs.join(' and ') + '. Take it easy, and watch for symptoms.');
    else if (ill.drank) notes.unshift('Last night shows ' + ill.signs.join(' and ') + '. You logged drinks the evening before, which usually does this, so it is not read as a sign of illness.');
    const value=whole100(combine(parts), parts, ['HRV balance', 'Mean overnight heart rate', 'Last night\'s sleep'], R);
    return { score:value, parts, notes, partial:hrvS===null || rhrS===null || sl?.score==null };
  }

  function activity(days, day, goals) {
    var r = days[day]; if (!r || (r.steps == null && r.activeCal == null)) return null;
    goals = goals || {}; var gs = goals.steps || 8000, gc = goals.cal || 400, R = rules(goals);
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
    return { score: whole100(combine(parts), parts, [], R), parts: parts, notes: notes };
  }

  /* Today's movement while the day is still going: a rolling 24 hours, so the morning doesn't open at zero.
     Yesterday's steps and active calories carry over at (1 - frac), frac being the share of today gone by (0 at
     midnight, 1 at the end of the day), and are added to today's so far. By midnight only today counts, and the day's
     own score (activity above) is what Trends, history and exports keep. Today's running totals are used as they
     stand (no 16-hour rule: the day isn't over). A measure with no reading today counts as 0 so far; with no reading
     on either day it is left out. Null when neither day has anything. */
  function activityLive(days, day, goals, frac) {
    var r = days[day] || {}, y = days[addDays(day, -1)] || {};
    goals = goals || {}; frac = clamp(isFinite(frac) ? frac : 1, 0, 1);
    var gs = goals.steps || 8000, gc = goals.cal || 400, carry = 1 - frac, R = rules(goals);
    var num = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null; };
    var ts = num(r.steps), tc = num(r.activeCal), ys = num(y.steps), yc = num(y.activeCal);
    if (ts === null && tc === null && ys === null && yc === null) return null;
    function part(k, w, t, yv, goal, fmt) {
      if (t === null && yv === null) return { k: k, w: w, score: null, v: '–' };
      var from = yv === null ? 0 : yv * carry, total = (t || 0) + from;
      return { k: k, w: w, score: (k === 'Steps' ? R.steps : R.cal)(total, goal), v: fmt(t || 0) + (from >= 1 ? ' + ' + fmt(from) + ' from yesterday' : ''), today: t, carried: from };
    }
    var n = function (v) { return fmtNum(Math.round(v)); };
    var parts = [part('Steps', 60, ts, ys, gs, n), part('Active calories', 40, tc, yc, gc, function (v) { return n(v) + ' kcal'; })];
    if (goals.rest) return { score: null, parts: parts.map(function (p) { return Object.assign({}, p, { score: null }); }), notes: ['Rest day · activity goals paused. Measurements are still recorded.'], live: true, carry: carry };
    var notes = [];
    var pct = Math.round(carry * 100);
    // Only what yesterday really has is named: a ring that sends no step count carries over active calories alone.
    if (pct > 0 && (ys !== null || yc !== null)) notes.push('Counts the last 24 hours: today so far plus ' + pct + '% of yesterday\'s ' + (ys !== null && yc !== null ? 'steps and active calories' : ys !== null ? 'steps' : 'active calories') + '. Yesterday\'s share fades through the day and is gone by midnight.');
    if (ts === null && tc === null) notes.push('No readings yet today, so this is yesterday\'s carry-over only.');
    if (ts !== null && ts < gs && frac > 0.5) notes.push(fmtNum(gs - Math.round(ts)) + ' steps short of ' + fmtNum(gs) + ' today.');
    return { score: whole100(combine(parts), parts, [], R), parts: parts, notes: notes, live: true, carry: carry };
  }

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
  function tempDiff(c, us) { var x = us ? c * 1.8 : c; return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + (us ? ' °F' : ' °C'); }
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

  var api = { debt: debt, sleepNeed: sleepNeed, slept: slept, recoveryIndex: recoveryIndex, illness: illness, sameRing: sameRing, family: family, source:source, signal:signal, to100: to100, day: day, sleepScore: sleepScore, readiness: readiness, activity: activity, activityLive: activityLive, band: band, span: span, tempDiff: tempDiff, hm: hm, fmtNum: fmtNum, addDays: addDays, midpoint: midpoint, baseline: baseline, METHODS: METHODS, val: val };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenScore = api;
})(this);

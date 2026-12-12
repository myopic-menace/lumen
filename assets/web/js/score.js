/* Lumen scoring: sleep, readiness and activity scores worked out on the phone from published guidance.
   Every score is 0-100 and comes with plain-language reasons. Weights are Lumen's own choice, listed in METHODS. */
(function (root) {
  'use strict';

  var METHODS = [
    { k: 'Sleep duration', w: 'Sleep 30%', t: '7 to 9 hours scores full marks; under 7 hours drops to zero at 4 hours.', src: 'AASM/SRS adult consensus (Watson et al., 2015); NSF duration guidance (Hirshkowitz et al., 2015)' },
    { k: 'Sleep efficiency', w: 'Sleep 15%', t: '85% or more of time in bed asleep counts as good; 90% or more is full marks.', src: 'NSF sleep quality indicators (Ohayon et al., 2017)' },
    { k: 'Falling asleep', w: 'Sleep 10%', t: '15 minutes or less is full marks; 30 minutes still counts as good.', src: 'NSF sleep quality indicators (Ohayon et al., 2017)' },
    { k: 'Deep and REM sleep', w: 'Sleep 10% each', t: 'Deep about 13-23% and REM about 20-25% of sleep, typical for healthy adults.', src: 'Ohayon et al., 2004 meta-analysis of sleep stages across age' },
    { k: 'Sleep timing', w: 'Sleep 25%', t: 'Middle of the night within 30 minutes of your 2-week usual scores full marks.', src: 'Sleep regularity research (Phillips et al., 2017; Windred et al., 2024)' },
    { k: 'HRV balance', w: 'Readiness 30%', t: 'Last night\'s HRV (log rMSSD) against your own 60-day normal; within half a standard deviation is normal.', src: 'HRV-guided training (Plews et al., 2012-2013; Kiviniemi et al., 2007)' },
    { k: 'Resting heart rate', w: 'Readiness 25%', t: 'Lowest night heart rate against your 60-day normal; a few beats higher than usual lowers the score.', src: 'Buchheit, 2014 (monitoring with HR and HRV)' },
    { k: 'Body temperature', w: 'Readiness 15%', t: 'Night skin temperature difference from your normal; more than about 0.5 °C is flagged.', src: 'Mason et al., 2022 (wearable temperature and illness)' },
    { k: 'Last night\'s sleep', w: 'Readiness 20%', t: 'The sleep score above feeds readiness.', src: 'Lumen' },
    { k: 'Recovery from activity', w: 'Readiness 10%', t: 'Yesterday\'s active calories against your 2-week typical day.', src: 'Training load ratio idea (Gabbett, 2016)' },
    { k: 'Steps', w: 'Activity 60%', t: 'Goal 8,000 steps; benefits level off around 8,000-10,000 for adults under 60.', src: 'Paluch et al., Lancet Public Health 2022' },
    { k: 'Active calories', w: 'Activity 40%', t: 'Goal 400 active kcal a day (you can change it later).', src: 'Lumen default' }
  ];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(x, x0, y0, x1, y1) { if (x <= x0) return y0; if (x >= x1) return y1; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : null; }
  function sd(a) { if (a.length < 2) return null; var m = mean(a), s = 0; for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return Math.sqrt(s / (a.length - 1)); }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }

  function addDays(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  /* values of field f on the `win` days before `day` */
  function history(days, day, f, win) {
    var out = [];
    for (var i = 1; i <= win; i++) { var r = days[addDays(day, -i)]; var v = r ? val(r, f) : null; if (v !== null && v !== undefined) out.push(v); }
    return out;
  }
  function val(r, f) {
    if (f === 'hrLow') return r.hrLow !== undefined ? r.hrLow : (r.hrLowSeries !== undefined ? r.hrLowSeries : null);
    if (f === 'lnHrv') return r.hrv > 0 ? Math.log(r.hrv) : null;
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

  function sleepScore(days, day) {
    var r = days[day]; if (!r || !r.total) return null;
    var h = r.total / 3600, parts = [], notes = [];
    var dur = h >= 7 && h <= 9 ? 100 : h < 7 ? lerp(h, 4, 0, 7, 100) : lerp(h, 9, 100, 11, 70);
    parts.push({ k: 'Total sleep', w: 30, score: dur, v: hm(r.total) });
    if (h < 7) notes.push('You slept ' + hm(r.total) + ', under the 7 hours adults need.');
    var eff = r.efficiency !== undefined ? r.efficiency : null;
    parts.push({ k: 'Efficiency', w: 15, score: eff === null ? null : lerp(eff, 65, 0, 90, 100), v: eff === null ? '–' : Math.round(eff) + '%' });
    if (eff !== null && eff < 85) notes.push('You were awake for more of the night than usual (' + Math.round(eff) + '% asleep).');
    var lat = r.latency !== undefined ? r.latency / 60 : null;
    parts.push({ k: 'Falling asleep', w: 10, score: lat === null ? null : lat <= 15 ? 100 : lat <= 30 ? lerp(lat, 15, 100, 30, 70) : lerp(lat, 30, 70, 60, 0), v: lat === null ? '–' : Math.round(lat) + ' min' });
    if (lat !== null && lat > 30) notes.push('It took ' + Math.round(lat) + ' minutes to fall asleep.');
    var deepP = r.deep !== undefined ? 100 * r.deep / r.total : null, remP = r.rem !== undefined ? 100 * r.rem / r.total : null;
    parts.push({ k: 'Deep sleep', w: 10, score: deepP === null ? null : deepP >= 13 ? (deepP <= 23 ? 100 : lerp(deepP, 23, 100, 35, 80)) : lerp(deepP, 3, 0, 13, 100), v: deepP === null ? '–' : hm(r.deep) });
    parts.push({ k: 'REM sleep', w: 10, score: remP === null ? null : remP >= 20 ? (remP <= 25 ? 100 : lerp(remP, 25, 100, 35, 80)) : lerp(remP, 5, 0, 20, 100), v: remP === null ? '–' : hm(r.rem) });
    var mid = midpoint(r), mids = history(days, day, 'mid', 14), timing = null, tv = '–';
    if (mid !== null && mids.length >= 5) {
      var diff = Math.abs(mid - median(mids));
      timing = diff <= 30 ? 100 : lerp(diff, 30, 100, 150, 0);
      tv = diff <= 30 ? 'On your usual' : Math.round(diff) + ' min off';
      if (diff > 60) notes.push('Your night was ' + Math.round(diff) + ' minutes off your usual timing.');
    }
    parts.push({ k: 'Timing', w: 25, score: timing, v: tv });
    return { score: combine(parts), parts: parts, notes: notes };
  }

  function readiness(days, day) {
    var r = days[day]; if (!r) return null;
    var parts = [], notes = [];
    // HRV balance
    var hrvS = null, hrvV = '–';
    if (r.hrv > 0) {
      var base = history(days, day, 'lnHrv', 60);
      hrvV = Math.round(r.hrv) + ' ms';
      if (base.length >= 7) {
        var m = mean(base), s = Math.max(sd(base) || 0, 0.05), z = (Math.log(r.hrv) - m) / s;
        hrvS = z >= 0 ? clamp(88 + 12 * z, 0, 100) : clamp(88 + 30 * z, 0, 100);
        var pct = Math.round(100 * (r.hrv / Math.exp(m) - 1));
        if (z < -0.5) notes.push('HRV is ' + Math.abs(pct) + '% below your normal, a sign your body is under strain.');
        else if (z > 0.5) notes.push('HRV is ' + pct + '% above your normal.');
      }
    }
    parts.push({ k: 'HRV balance', w: 30, score: hrvS, v: hrvV });
    // resting heart rate
    var low = val(r, 'hrLow'), rhrS = null, rhrV = '–';
    if (low) {
      rhrV = Math.round(low) + ' bpm';
      var hb = history(days, day, 'hrLow', 60);
      if (hb.length >= 7) {
        var d = low - mean(hb);
        rhrS = clamp(d <= 0 ? 92 - 2 * d : 92 - 9 * d, 0, 100);
        if (d >= 3) notes.push('Resting heart rate is ' + Math.round(d) + ' beats above your normal.');
      }
    }
    parts.push({ k: 'Resting heart rate', w: 25, score: rhrS, v: rhrV });
    // temperature
    var t = r.tempDev, tS = null, tV = '–';
    if (t !== undefined && t !== null) {
      var a = Math.abs(t);
      tS = a <= 0.3 ? 100 : lerp(a, 0.3, 100, 1.3, 0);
      tV = (t >= 0 ? '+' : '−') + Math.abs(t).toFixed(1) + ' °C';
      if (t >= 0.5) notes.push('Body temperature is ' + tV + ' from normal. Watch for signs of getting sick.');
    }
    parts.push({ k: 'Body temperature', w: 15, score: tS, v: tV });
    var sl = sleepScore(days, day);
    parts.push({ k: 'Last night\'s sleep', w: 20, score: sl ? sl.score : null, v: sl && sl.score !== null ? String(sl.score) : '–' });
    // yesterday's load
    var y = days[addDays(day, -1)], loadS = null, loadV = '–';
    if (y && y.activeCal !== undefined) {
      var lb = history(days, addDays(day, -1), 'activeCal', 14), med = median(lb);
      loadV = Math.round(y.activeCal) + ' kcal';
      if (med && lb.length >= 5) {
        var ratio = y.activeCal / med;
        loadS = ratio <= 1.3 ? 100 : lerp(ratio, 1.3, 100, 2.5, 40);
        if (ratio > 1.6) notes.push('Yesterday was much more active than usual; take it easier if you feel it.');
      }
    }
    parts.push({ k: 'Recovery from activity', w: 10, score: loadS, v: loadV });
    // need at least one body signal for a readiness score
    if (hrvS === null && rhrS === null && tS === null) return { score: null, parts: parts, notes: ['Readiness needs about a week of nights to learn your normal.'] };
    return { score: combine(parts), parts: parts, notes: notes };
  }

  function activity(days, day, goals) {
    var r = days[day]; if (!r || (r.steps === undefined && r.activeCal === undefined)) return null;
    goals = goals || {}; var gs = goals.steps || 8000, gc = goals.cal || 400;
    var parts = [
      { k: 'Steps', w: 60, score: r.steps === undefined ? null : clamp(100 * r.steps / gs, 0, 100), v: r.steps === undefined ? '–' : Math.round(r.steps).toLocaleString('en-US') },
      { k: 'Active calories', w: 40, score: r.activeCal === undefined ? null : clamp(100 * r.activeCal / gc, 0, 100), v: r.activeCal === undefined ? '–' : Math.round(r.activeCal) + ' kcal' }
    ];
    var notes = [];
    if (r.steps !== undefined && r.steps < gs) notes.push((gs - Math.round(r.steps)).toLocaleString('en-US') + ' steps short of ' + gs.toLocaleString('en-US') + '.');
    return { score: combine(parts), parts: parts, notes: notes };
  }

  function band(s) { return s === null || s === undefined ? '' : s >= 85 ? 'Optimal' : s >= 70 ? 'Good' : s >= 60 ? 'Fair' : 'Pay attention'; }
  function hm(sec) { var m = Math.round(sec / 60); return Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + 'm'; }

  function day(days, d, goals) {
    return { sleep: sleepScore(days, d), readiness: readiness(days, d), activity: activity(days, d, goals) };
  }

  /* baseline band for a metric on a day (for trend charts) */
  function baseline(days, d, f, win) {
    var h = history(days, d, f, win || 60);
    if (h.length < 7) return null;
    return { mean: mean(h), sd: sd(h) };
  }

  var api = { day: day, sleepScore: sleepScore, readiness: readiness, activity: activity, band: band, hm: hm, addDays: addDays, midpoint: midpoint, baseline: baseline, METHODS: METHODS, val: val };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenScore = api;
})(this);

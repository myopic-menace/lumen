/* Lumen longevity: what a day's training adds up to, where a VO2 max sits for an age, and the long-term Longevity
   score built on them (docs/TRENDS.md, Scoring).
   The score looks at about 90 days. It says how closely those days match what large studies link to a long life. It is
   not a prediction and is never turned into years. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var SC = typeof module !== 'undefined' && module.exports ? require('./score.js') : root.LumenScore;

  /* ---------- a day's training ---------- */
  var LIFT = /strength|weight|lifting|resistance|crossfit|calisthenic|kettlebell|powerlift/i,
    LIGHT = /yoga|stretch|mobility|breath|meditat|sauna|massage|pilates|tai chi/i, HARD = /interval|hiit|sprint|4 ?x ?4/i, SET_MIN = 3;
  /* list: the day's log entries. zones(entry): minutes in each heart rate zone (0 below zone 1), or null.
     Zones 2 and 3 are moderate, 4 and 5 hard, and zone 1 is too light to count. Without heart rate the whole session is
     moderate, unless it was rated 8 or more out of 10 (hard) or named as intervals (half and half).
     brisk(entry): the minutes shown to be at a brisk pace, by the ring or by distance (autowalk.js). They count as
     moderate even when heart rate stays low, which it does in a fit person: the studies counted walking that way.
     Lifting counts as strength only. A lifting session and its logged sets are the same work, so the longer one counts.
     { mod, vig, str } in minutes, or null when the day has no training. */
  function train(list, zones, brisk) {
    var o = { mod: 0, vig: 0, str: 0 }, sets = 0, lift = 0, n = 0;
    (list || []).forEach(function (e) {
      if (!e || e.del) return;
      if (e.type === 'strength') { n++; sets += (e.sets || []).length || 1; return; }
      if ((e.type !== 'cardio' && e.type !== 'workout') || !(e.min > 0)) return;
      var name = String(e.activity || e.name || ''); n++;
      if (LIFT.test(name)) { lift += e.min; return; }
      if (LIGHT.test(name)) return;
      var z = zones ? zones(e) : null, all = z ? z.reduce(function (a, v) { return a + v; }, 0) : 0;
      /* Without heart rate: what the rating or the name says. */
      var hard = e.effort >= 8 ? 1 : HARD.test(name) ? 0.5 : 0, m = (1 - hard) * e.min, v = hard * e.min;
      /* Minutes with heart rate count as measured, and only the rest is estimated. The entry says how long the session
         was: a gap in the heart rate is not time off, and two entries that share one recording don't both get all of it.
         The gap is taken to be like the measured part, the more surely the more of the session was measured, and fully
         from half of it. So one more minute of heart rate never swings the whole session. */
      if (all > 0) {
        var k = Math.min(1, e.min / all), gap = Math.max(0, e.min - all), like = Math.min(1, 2 * all / e.min), zm = z[2] + z[3], zv = z[4] + z[5];
        m = zm * k + gap * (like * zm / all + (1 - like) * (1 - hard)); v = zv * k + gap * (like * zv / all + (1 - like) * hard);
        m += Math.max(0, Math.min(e.min, brisk ? brisk(e) || 0 : 0) - m - v);
      }
      o.mod += m; o.vig += v;
    });
    o.str = Math.max(lift, sets * SET_MIN);
    return n ? o : null;
  }

  /* ---------- cardio fitness for an age ---------- */
  /* Measured VO2 max on a treadmill, people without known heart disease, by the middle of each decade of age
     (FRIEND registry, Kaminsky et al., 2015): 5th, 10th, 25th, 50th, 75th, 90th and 95th percentile. */
  var PCT = [5, 10, 25, 50, 75, 90, 95], AGES = [25, 35, 45, 55, 65, 75], FRIEND = {
    m: [[29.0, 32.1, 40.1, 48.0, 55.2, 61.8, 66.3], [27.2, 30.2, 35.9, 42.4, 49.2, 56.5, 59.8], [24.2, 26.8, 31.9, 37.8, 45.0, 52.1, 55.6], [20.9, 22.8, 27.1, 32.6, 39.7, 45.6, 50.7], [17.4, 19.8, 23.7, 28.2, 34.5, 40.3, 43.0], [16.3, 17.1, 20.4, 24.4, 30.4, 36.6, 39.7]],
    f: [[21.7, 23.9, 30.5, 37.6, 44.7, 51.3, 56.0], [19.0, 20.9, 25.3, 30.2, 36.1, 41.4, 45.8], [17.0, 18.8, 22.1, 26.7, 32.4, 38.4, 41.7], [16.0, 17.3, 19.9, 23.4, 27.6, 32.0, 35.9], [13.4, 14.6, 17.2, 20.0, 23.8, 27.0, 29.4], [13.1, 13.6, 15.6, 18.3, 20.8, 23.1, 24.1]]
  };
  function row(age, sex) { var T = FRIEND[sex]; return PCT.map(function (_, i) { return SC.curve(age, AGES.map(function (a, j) { return [a, T[j][i]]; })); }); }
  // Where a VO2 max sits among people of the same age and sex, 0 to 95 (the table ends there). Null without both.
  function percentile(v, age, sex) {
    if (!(v > 0) || !(age >= 18 && age <= 100) || !FRIEND[sex]) return null;
    var R = row(age, sex); return SC.curve(v, [[0, 0]].concat(R.map(function (x, i) { return [x, PCT[i]]; })));
  }
  // The VO2 max a percentile takes, for "what 100 takes".
  function needed(p, age, sex) { return FRIEND[sex] && age >= 18 ? row(age, sex)[PCT.indexOf(p)] : null; }
  var FIT = [[5, 0], [25, 20], [50, 45], [75, 70], [90, 90], [95, 100]];

  /* ---------- the Longevity score ---------- */
  var SPAN = 90, NIGHTS = 28, WEEKS = 6;
  /* x: { days, day, movement(day) -> that day's movement score or null, vo2: { v, measured, sea }, age, sex }.
     x.risk: risks.js look(), the readings that can only pull the score down. x.rules 'before': the scoring up to 0.143.
     An estimated fitness weighs 20 instead of 35 until a test or a timed mile (vo2.src 'mile'): it is worked out partly
     from training minutes, which already count under Movement.
     vo2.sea is what a test done at altitude would read at sea level, where the comparison table was measured.
     The parts are multiplied together rather than averaged, so a weak one pulls the total down. Fitness, sleep or
     movement under 50 keeps it at 80 or less, and without a measured VO2 max it stops at 90. With one of the risk
     readings missing it stops at 99. Rounded down.
     { score, parts, risk, cap: '' | 'weak' | 'fitness' | 'risk', weak, wait: [what it still needs] } */
  function score(x) {
    var old = x.rules === 'before', risk = !old && x.risk || null, wait = [], SL = SC.sleepSpan(x.days, x.day, SPAN, NIGHTS, old), hr = [], mv = [], i;
    for (i = 0; i < SPAN; i++) { var r = x.days[SC.addDays(x.day, -i)], h = r && SC.signal(r, 'hrAvg'); if (h) hr.push(h); }
    // One reading a week: each covers its own 7 days, so none is counted twice.
    for (i = 0; i < 13; i++) { var m = x.movement(SC.addDays(x.day, -7 * i)); if (m !== null && m !== undefined) mv.push(m); }
    var avg = function (a) { return a.reduce(function (t, v) { return t + v; }, 0) / a.length; };
    var bpm = hr.length >= NIGHTS ? hr.sort(function (a, b) { return a - b; })[hr.length >> 1] : null, move = mv.length >= WEEKS ? avg(mv) : null;
    var vo2 = x.vo2 && x.vo2.v > 0 ? x.vo2 : null, pct = vo2 ? percentile(vo2.sea || vo2.v, x.age, x.sex) : null;
    var parts = [
      { k: 'Cardio fitness', w: old || !vo2 || vo2.measured || vo2.src === 'mile' ? 35 : 20, score: pct === null ? null : SC.curve(pct, FIT), v: vo2 ? vo2.v.toFixed(1) + ' mL/kg/min' : '–', pct: pct, measured: !!(vo2 && vo2.measured) },
      { k: 'Sleep', w: 25, score: SL.score, v: SL.score === null ? '–' : String(SL.score) },
      { k: 'Movement', w: 25, score: move, v: move === null ? '–' : String(Math.round(move)) },
      { k: 'Resting heart rate', w: 15, score: bpm === null ? null : SC.curve(bpm, SC.CURVES.hr), v: bpm === null ? '–' : Math.round(bpm) + ' bpm asleep' }
    ];
    if (SL.score === null) wait.push({ k: 'Sleep', have: SL.nights, need: NIGHTS, unit: 'nights' });
    if (bpm === null) wait.push({ k: 'Resting heart rate', have: hr.length, need: NIGHTS, unit: 'nights' });
    if (move === null) wait.push({ k: 'Movement', have: mv.length, need: WEEKS, unit: 'weeks' });
    if (wait.length) return { score: null, parts: parts, risk: risk, cap: '', weak: null, wait: wait };
    var W = 0, L = 0, on = parts.filter(function (p) { return p.score !== null; });
    on.forEach(function (p) { W += p.w; L += p.w * Math.log(Math.max(5, p.score)); });
    var s = Math.exp(L / W) * (risk ? risk.f : 1), cap = '', weak = on.slice(0, 3).filter(function (p) { return p.k !== 'Resting heart rate' && p.score < 50; }).sort(function (a, b) { return a.score - b.score; })[0] || null;
    if (weak && s > 80) { s = 80; cap = 'weak'; }
    if (!(parts[0].score !== null && parts[0].measured) && s > 90) { s = 90; cap = 'fitness'; }
    if (risk && risk.missing.length && s > 99) { s = 99; cap = 'risk'; }
    return { score: Math.floor(s + 1e-6), parts: parts, risk: risk, cap: cap, weak: weak ? weak.k : null, wait: wait };
  }

  var api = { train: train, percentile: percentile, needed: needed, score: score, SPAN: SPAN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongevity = api;
})(this);

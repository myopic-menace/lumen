/* Lumen longevity: what a day's training adds up to, where a VO2 max sits for an age, and the long-term Longevity
   score built on them (docs/TRENDS.md, Scoring).
   The score looks at about 90 days. It says how closely those days match what large studies link to a long life. It is
   not a prediction and is never turned into years. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var SC = typeof module !== 'undefined' && module.exports ? require('./score.js') : root.LumenScore;

  /* ---------- a day's training ---------- */
  var LIFT = /strength|weight|lifting|resistance|crossfit|calisthenic|kettlebell|powerlift/i,
    LIGHT = /yoga|stretch|mobility|breath|meditat|sauna|massage|pilates|tai chi/i, HARD = /interval|hiit|sprint|4 ?x ?4/i, SET_MIN = 3,
    BODY = /\b(?:push|pull|chin|sit)[- ]?ups?\b|\bsquats?\b|\blunges?\b|\bplanks?\b|\bcore\b|\babs?\b|\bcircuits?\b|\bbands?\b/i;
  /* list: the day's log entries. zones(entry): minutes in each heart rate zone (0 below zone 1), or null.
     Zones 2 and 3 are moderate, 4 and 5 hard, and zone 1 is too light to count. Without heart rate the whole session is
     moderate, unless it was rated 8 or more out of 10 (hard) or named as intervals (half and half).
     brisk(entry): the minutes shown to be at a brisk pace, by the ring or by distance (autowalk.js). They count as
     moderate even when heart rate stays low, which it does in a fit person: the studies counted walking that way.
     Lifting counts as strength only. A lifting session and its logged sets are the same work, so the longer one counts.
     muscle(entry): 0, 1 or 2 (muscle.js), how much anything else worked the muscles: digging, hauling, climbing, push-ups
     at home. Hard work counts in full as strength minutes and lighter work half, on top of what its heart rate earned:
     one hour of shoveling is both. An entry the person marked themselves (e.muscle) goes by that, lifting too.
     { mod, vig, str } in minutes, or null when the day has no training. */
  function train(list, zones, brisk, muscle) {
    var o = { mod: 0, vig: 0, str: 0 }, sets = 0, lift = 0, other = 0, n = 0;
    var part = function (v) { return v >= 2 ? 1 : v === 1 ? 0.5 : 0; };
    (list || []).forEach(function (e) {
      if (!e || e.del) return;
      if (e.type === 'strength') { n++; sets += (e.sets || []).length || 1; return; }
      if ((e.type !== 'cardio' && e.type !== 'workout') || !(e.min > 0)) return;
      var name = String(e.activity || e.name || ''); n++;
      if (LIFT.test(name)) { lift += e.min * (muscle && typeof e.muscle === 'number' ? part(e.muscle) : 1); return; }
      // Push-ups logged with minutes and again as sets are the same work too.
      if (muscle) { if (BODY.test(name)) lift += e.min * part(typeof e.muscle === 'number' ? e.muscle : 2); else other += e.min * part(muscle(e)); }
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
    o.str = Math.max(lift, sets * SET_MIN) + other;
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

  /* ---------- strength for an age ---------- */
  /* Push-ups in one set, by age and sex: where below average, average, above average, good and excellent begin
     (Golding et al., 1986, as Brian Mackenzie and Topend Sports print it). The women's numbers are for push-ups from the
     knees. Muscle strength goes with a longer life whatever the cardio fitness (Ruiz et al., 2008; grip and
     leg strength in 2 million adults, Garcia-Hermoso et al., 2018). Push-ups stand in for it because anyone can count
     them at home; the points for each group are Lumen's own judgment. */
  var PUSH_AGES = [18, 25, 35, 45, 55, 65], PUSH_PTS = [25, 40, 58, 80, 100], PUSH = {
    m: [[11, 19, 35, 47, 57], [10, 17, 30, 39, 48], [8, 13, 25, 34, 42], [6, 11, 21, 28, 35], [5, 9, 18, 25, 32], [3, 6, 17, 24, 31]],
    f: [[6, 11, 21, 27, 36], [7, 12, 23, 30, 37], [5, 10, 22, 30, 38], [4, 8, 18, 25, 32], [3, 7, 15, 21, 26], [2, 5, 13, 19, 24]]
  };
  function pushRow(age, sex) { var T = PUSH[sex]; return !T || !(age >= 17 && age <= 100) ? null : PUSH_PTS.map(function (_, i) { return SC.curve(age, PUSH_AGES.map(function (a, j) { return [a, T[j][i]]; })); }); }
  // Points for push-ups in one set, 0 to 100. Null without a count, an age or a sex.
  function strength(reps, age, sex) {
    var R = pushRow(age, sex); if (!R || typeof reps !== 'number' || !(reps >= 0)) return null;
    return SC.curve(reps, [[0, 0]].concat(R.map(function (x, i) { return [x, PUSH_PTS[i]]; })));
  }
  // How many it takes for a number of points, rounded up. Null without an age or a sex.
  function pushFor(pts, age, sex) { var R = pushRow(age, sex); return !R ? null : Math.ceil(SC.curve(pts, [[0, 0]].concat(R.map(function (x, i) { return [PUSH_PTS[i], x]; }))) - 1e-6); }

  /* ---------- the Longevity score ---------- */
  var SPAN = 90, NIGHTS = 28, WEEKS = 6;
  // What each part weighs, the least Movement can count as, and the parts that hold the score at 80 while under 50.
  var W = { fit: 35, guess: 20, sleep: 25, strength: 15, hr: 15, move: 10 }, MOVE_MIN = 30;
  // The parts multiplied together. L: [{ w, score }], scores that are null left out.
  function blend(L) { var t = 0, l = 0; L.forEach(function (p) { if (p.score !== null) { t += p.w; l += p.w * Math.log(Math.max(5, p.score)); } }); return Math.exp(l / t); }
  /* x: { days, day, movement(day) -> that day's movement score or null, vo2: { v, measured, sea }, push: { v }, age, sex }.
     x.risk: risks.js look(), the readings that can only pull the score down. x.rules 'before': the scoring of 0.144 to
     0.147, where movement weighed 25 and strength was not a part.
     What the body can do and what it measures carry the score: minutes alone are only 10 of it, and never count as under
     30, because people who move little but are fit live about as long as fit people who move (Davidson et al., 2018).
     An estimated fitness weighs 20 instead of 35 until a test or a timed mile (vo2.src 'mile'): it is worked out partly
     from training minutes, which already count under Movement.
     vo2.sea is what a test done at altitude would read at sea level, where the comparison table was measured.
     The parts are multiplied together rather than averaged, so a weak one pulls the total down. Fitness, sleep or
     strength under 50 keeps it at 80 or less, and without a measured VO2 max it stops at 90. Without a strength check it
     stops at 95. With one of the risk readings missing it stops at 99. Rounded down.
     { score, parts, risk, cap: '' | 'weak' | 'fitness' | 'strength' | 'risk', weak, wait: [what it still needs] } */
  function score(x) {
    var old = x.rules === 'before', risk = x.risk || null, wait = [], SL = SC.sleepSpan(x.days, x.day, SPAN, NIGHTS), hr = [], mv = [], i;
    for (i = 0; i < SPAN; i++) { var r = x.days[SC.addDays(x.day, -i)], h = r && SC.signal(r, 'hrAvg'); if (h) hr.push(h); }
    // One reading a week: each covers its own 7 days, so none is counted twice.
    for (i = 0; i < 13; i++) { var m = x.movement(SC.addDays(x.day, -7 * i)); if (m !== null && m !== undefined) mv.push(m); }
    var avg = function (a) { return a.reduce(function (t, v) { return t + v; }, 0) / a.length; };
    var bpm = hr.length >= NIGHTS ? hr.sort(function (a, b) { return a - b; })[hr.length >> 1] : null, move = mv.length >= WEEKS ? avg(mv) : null;
    var vo2 = x.vo2 && x.vo2.v > 0 ? x.vo2 : null, pct = vo2 ? percentile(vo2.sea || vo2.v, x.age, x.sex) : null, push = x.push && x.push.v >= 0 ? x.push.v : null;
    var parts = [
      { id: 'fit', k: 'Cardio fitness', w: !vo2 || vo2.measured || vo2.src === 'mile' ? W.fit : W.guess, score: pct === null ? null : SC.curve(pct, FIT), v: vo2 ? vo2.v.toFixed(1) + ' mL/kg/min' : '–', pct: pct, measured: !!(vo2 && vo2.measured) },
      { id: 'sleep', k: 'Sleep', w: W.sleep, score: SL.score, v: SL.score === null ? '–' : String(SL.score) },
      { id: 'strength', k: 'Strength', w: W.strength, score: push === null ? null : strength(push, x.age, x.sex), v: push === null ? '–' : push + ' push-ups' },
      { id: 'hr', k: 'Resting heart rate', w: W.hr, score: bpm === null ? null : SC.curve(bpm, old ? SC.CURVES.hr147 : SC.CURVES.hr), v: bpm === null ? '–' : Math.round(bpm) + ' bpm asleep' },
      { id: 'move', k: 'Movement', w: old ? 25 : W.move, score: move, v: move === null ? '–' : String(Math.round(move)) }
    ];
    if (old) parts.splice(2, 1);
    if (SL.score === null) wait.push({ k: 'Sleep', have: SL.nights, need: NIGHTS, unit: 'nights' });
    if (bpm === null) wait.push({ k: 'Resting heart rate', have: hr.length, need: NIGHTS, unit: 'nights' });
    if (move === null) wait.push({ k: 'Movement', have: mv.length, need: WEEKS, unit: 'weeks' });
    if (wait.length) return { score: null, parts: parts, risk: risk, cap: '', weak: null, wait: wait };
    var s = blend(parts.map(function (p) { return { w: p.w, score: p.id === 'move' && !old ? Math.max(MOVE_MIN, p.score) : p.score }; })) * (risk ? risk.f : 1), cap = '', on = parts.filter(function (p) { return p.score !== null; });
    var weak = on.filter(function (p) { return p.id !== 'hr' && (old || p.id !== 'move') && p.score < 50; }).sort(function (a, b) { return a.score - b.score; })[0] || null;
    if (weak && s > 80) { s = 80; cap = 'weak'; }
    if (!(parts[0].score !== null && parts[0].measured) && s > 90) { s = 90; cap = 'fitness'; }
    if (!old && !on.some(function (p) { return p.id === 'strength'; }) && s > 95) { s = 95; cap = 'strength'; }
    if (risk && risk.missing.length && s > 99) { s = 99; cap = 'risk'; }
    return { score: Math.floor(s + 1e-6), parts: parts, risk: risk, cap: cap, weak: weak ? weak.k : null, wait: wait };
  }

  var api = { train: train, percentile: percentile, needed: needed, strength: strength, pushFor: pushFor, blend: blend, W: W, MOVE_MIN: MOVE_MIN, FIT: FIT, score: score, SPAN: SPAN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongevity = api;
})(this);

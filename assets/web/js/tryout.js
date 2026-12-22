/* Lumen experiments (docs/LONGEVITY-ROADMAP.md): one low-risk change at a time, tested against the person's own nights.
   Days come in pairs, one with the change and one without, in an order drawn by chance, so a good week or a bad one lands
   on both sides alike. Only nights where the plan was really followed count, and there is one verdict, at the end.
   basis says how much is known: 'tested' has trials in people behind it, 'guess' is a sensible idea without them, and the
   page must always say which. Nothing here is a supplement, a medicine, a dose or a symptom, and nothing ever should be.
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  var PAIRS = 10, MOST = 42;
  /* out: the reading of the night after. auto: whether Lumen can see it in the log; the rest is one tap a day. */
  var ITEMS = {
    meal: { name: 'Finish eating earlier', out: 'hr', basis: 'tested', auto: true, on: 'Finish eating by {a}', off: 'Have your last meal around {b}', care: 'Eat the same amount on both kinds of day. If you take medicine with food or for blood sugar, ask your doctor first.',
      why: 'In a trial of 39 adults, stopping 3 hours before bed for 7 weeks made the heart rate drop more at night. Stopping even earlier than that is a guess.', src: ['Grimaldi, 2026', 'https://pubmed.ncbi.nlm.nih.gov/41674465/'] },
    away: { name: 'Phone away before bed', out: 'latency', basis: 'tested', ask: 'Was your phone away on time?', on: 'Put your phone away at {a}', off: 'Use your phone until bed if you like',
      why: 'In a trial of 38 students, no phone for the last half hour took about 12 minutes off falling asleep. They timed it themselves.', src: ['He, 2020', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7010281/'] },
    breathe: { name: 'Slow breathing before bed', out: 'hrv', basis: 'tested', auto: true, on: 'Breathe slowly for 10 minutes before bed', off: 'Skip the breathing tonight',
      why: 'In a trial of 64 adults, 15 minutes a night for a month raised a heart signal close to HRV. Whether 10 minutes shows the same night is a guess.', src: ['Laborde, 2019', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6406675/'] },
    grey: { name: 'Grayscale in the evening', out: 'late', basis: 'guess', ask: 'Was your phone in grayscale?', on: 'Turn on grayscale at {a}', off: 'Leave color on tonight',
      why: 'Grayscale cut phone time by about 20 minutes a day in one study. That it gets you to bed on time is a guess.', src: ['Dekker, 2024', 'https://dare.uva.nl/id/aabe2259-4c55-4b25-968f-43fbcdf1ed8e'] },
    walk: { name: 'Short walk after your last meal', out: 'hr', basis: 'guess', ask: 'Did you walk after your last meal?', on: 'Walk for 10 minutes after your last meal', off: 'Skip the walk after your last meal',
      why: 'A sensible guess: an easy walk may help you settle sooner. No study here measured heart rate asleep.' }
  };
  /* size: the smallest difference worth acting on. down: lower is better. */
  var OUT = {
    hr: { name: 'heart rate asleep', unit: 'bpm', down: true, size: 1 },
    hrv: { name: 'HRV', unit: 'ms', down: false, size: 3 },
    latency: { name: 'time to fall asleep', unit: 'min', down: true, size: 4 },
    late: { name: 'time in bed past your bedtime', unit: 'min', down: true, size: 10 }
  };
  // Two-sided 95% points of Student's t for 1 to 13 degrees of freedom.
  var T95 = [12.71, 4.30, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.20, 2.18, 2.16];
  function gap(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function add(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  // The same trial always draws the same order.
  function coin(id, start, i) {
    var s = id + start + ':' + i, h = 2166136261;
    for (var j = 0; j < s.length; j++) h = Math.imul(h ^ s.charCodeAt(j), 16777619);
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) % 2 === 1;
  }
  // t: { id, start, a, b, did: { day: 1 or 0 } }. What day d asks for; null outside the trial.
  function day(t, d) {
    var n = gap(t.start, d); if (!ITEMS[t.id] || n < 0 || n >= MOST) return null;
    var first = coin(t.id, t.start, n >> 1); return { pair: n >> 1, on: n % 2 ? !first : first };
  }

  /* read(day) is the reading of the night that follows the day, or null. did(day) is 1, 0 or null for unknown. skip(day):
     ill, away or drinking. A pair counts when both days went as planned and both nights have a reading. */
  function result(t, today, read, did, skip) {
    var P = {}, last = gap(t.start, today), o = OUT[ITEMS[t.id].out], D = [], on = [], off = [], used = 0, lost = 0;
    for (var i = 0; i < Math.min(last, MOST); i++) {
      var d = add(t.start, i), x = day(t, d), p = P[x.pair] = P[x.pair] || { n: 0 }, v = read(d), k = did(d);
      p.n++; if (!(skip && skip(d)) && Number.isFinite(v) && k === (x.on ? 1 : 0)) p[x.on ? 'on' : 'off'] = v;
    }
    Object.keys(P).sort(function (a, b) { return a - b; }).forEach(function (k) {
      var p = P[k]; if (p.n < 2 || used >= PAIRS) return;
      if (p.on === undefined || p.off === undefined) { lost++; return; }
      used++; D.push(p.on - p.off); on.push(p.on); off.push(p.off);
    });
    var over = last >= MOST, r = { pairs: used, need: PAIRS, lost: lost, over: over, done: used >= PAIRS || over, verdict: null, on: on, off: off };
    if (!r.done) return r;
    if (used < 7) { r.verdict = 'few'; return r; }
    var mean = function (a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }, m = mean(D), sd = Math.sqrt(D.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / (used - 1)), edge = T95[used - 2] * sd / Math.sqrt(used);
    r.diff = m; r.edge = edge; r.a = mean(on); r.b = mean(off);
    var good = o.down ? -m : m, clear = Math.abs(m) > edge && Math.abs(m) >= o.size;
    // no: even the best this could still be is too small to matter. unclear: it may help, these nights cannot tell.
    r.verdict = clear ? (good > 0 ? 'helps' : 'worse') : good + edge < o.size ? 'no' : 'unclear';
    return r;
  }

  /* What to offer: ideas whose reading comes in most nights, the weakest reading first, tested ideas ahead of guesses.
     have: { hr: nights of the last 14 with a reading, ... }. weak: { hr: 0 to 100 ... }, how each reading scores now. */
  function offer(have, weak, past, today) {
    var gone = {}; (past || []).forEach(function (p) { if (p.verdict && p.verdict !== 'few' && gap(p.end, today) < 180) gone[p.id] = true; });
    var W = function (k) { var v = (weak || {})[ITEMS[k].out]; return Number.isFinite(v) ? v : 75; };
    return Object.keys(ITEMS).filter(function (k) { return (have[ITEMS[k].out] || 0) >= 10 && !gone[k]; })
      .sort(function (a, b) { return W(a) - W(b) || (ITEMS[a].basis === 'guess') - (ITEMS[b].basis === 'guess'); });
  }
  /* The two times for the meal: the early one is what the person already aims for, or an hour before their usual last meal.
     The later one is 3 hours after it and never within 3 hours of bed. Someone who eats later than that already tests
     3 hours before bed against their own usual time. null when that leaves no real difference. */
  function mealTimes(usual, aim, bed) {
    if (!(usual > 0) && !(aim > 0)) return null;
    var clear = Math.floor((bed - 180) / 30) * 30, u = Math.round(usual / 30) * 30; if (!aim && u > clear) return u - clear >= 90 ? { a: clear, b: u } : null;
    var a = Math.round((aim || usual - 60) / 30) * 30, b = Math.min(a + 180, clear);
    return b - a >= 120 ? { a: a, b: b } : null;
  }
  var api = { ITEMS: ITEMS, OUT: OUT, PAIRS: PAIRS, MOST: MOST, day: day, result: result, offer: offer, mealTimes: mealTimes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenTryout = api;
})(this);

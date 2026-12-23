/* Lumen experiments (docs/LONGEVITY-ROADMAP.md): one healthy change at a time, tested against the person's own nights.
   Rules (Everett, Dec 22 2026): every idea is expected to make things better, and nobody is ever asked for a less healthy
   day to compare with. So a change is simply done each day, and compared with the nights before it began; the last meal can
   also be compared with days that already happened. That is weaker than a coin flip, because other things change too, so the
   bar is set higher and the page says so. basis: 'tested' has trials in people behind it, 'guess' is a sensible idea without
   them, and the page always says which. Never a supplement, a medicine, a dose or a symptom. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var NEED = 21, MOST = 42, BEFORE = 28;
  /* out: the reading of the night after. auto: Lumen sees it in the log; the rest is one tap a day. */
  var ITEMS = {
    meal: { name: 'Finish eating earlier', out: 'hr', basis: 'tested', auto: true, act: 'Finish eating by {a}', care: 'Eat as much as usual, just earlier. If you take medicine with food or for blood sugar, ask your doctor first.',
      why: 'In a study of 39 adults, stopping 3 hours before bed for 7 and a half weeks made the heart rate drop more at night.', src: ['Grimaldi, 2026', 'https://pubmed.ncbi.nlm.nih.gov/41674465/'] },
    away: { name: 'Phone away before bed', out: 'latency', basis: 'tested', act: 'Put your phone away at {a}', ask: 'Was your phone away on time last night?',
      why: 'In a study of 38 students, no phone for the last half hour took about 12 minutes off falling asleep. They timed it themselves.', src: ['He, 2020', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7010281/'] },
    breathe: { name: 'Slow breathing before bed', out: 'hrv', basis: 'tested', auto: true, act: 'Breathe slowly for {a} minutes before bed',
      why: 'In a study of 64 adults, 15 minutes a night for a month raised a heart signal close to HRV. A shorter session is a guess.', src: ['Laborde, 2019', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6406675/'] },
    grey: { name: 'Grayscale in the evening', out: 'late', basis: 'guess', act: 'Turn on grayscale at {a}', ask: 'Was your phone in grayscale last night?',
      why: 'Grayscale cut phone time by about 20 minutes a day in one study. That it also gets you to bed on time is a guess.', src: ['Dekker, 2024', 'https://dare.uva.nl/id/aabe2259-4c55-4b25-968f-43fbcdf1ed8e'] },
    walk: { name: 'Short walk after your last meal', out: 'hr', basis: 'guess', act: 'Walk for 10 minutes after your last meal', ask: 'Did you walk after your last meal yesterday?',
      why: 'An easy walk may help your body settle before bed. That it lowers your heart rate asleep is a guess.' }
  };
  /* size: the smallest difference worth acting on. down: lower is better. */
  var OUT = {
    hr: { name: 'heart rate asleep', unit: 'bpm', down: true, size: 1 },
    hrv: { name: 'HRV', unit: 'ms', down: false, size: 3 },
    latency: { name: 'time to fall asleep', unit: 'min', down: true, size: 4 },
    late: { name: 'time up past your bedtime', unit: 'min', down: true, size: 10 }
  };
  function gap(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function add(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function mean(a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }
  function spread(a) { var m = mean(a); return a.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / (a.length - 1); }
  // How much a night resembles the one before it, from both stretches. Never taken as less than 0.2: such nights carry less news.
  function sticky(a, b) {
    var up = 0, down = 0; [a, b].forEach(function (L) { var m = mean(L); L.forEach(function (v, i) { down += (v - m) * (v - m); if (i) up += (v - m) * (L[i - 1] - m); }); });
    return Math.max(0.2, Math.min(0.6, down ? up / down : 0));
  }
  /* The verdict on nights with the change (a) against nights without (b). 2.4 standard errors, widened for nights that
     resemble their neighbours; test/tryout.test.js shows how often that is wrong. */
  function judge(id, a, b) {
    var o = OUT[ITEMS[id].out], r = { a: mean(a), b: mean(b), on: a, off: b }, s = sticky(a, b), edge = 2.4 * Math.sqrt((spread(a) / a.length + spread(b) / b.length) * (1 + s) / (1 - s)), good;
    r.diff = r.a - r.b; r.edge = edge; good = o.down ? -r.diff : r.diff;
    // no: even the best this could still be is too small to matter. unclear: it may help, these nights cannot tell.
    r.verdict = Math.abs(r.diff) > edge && Math.abs(r.diff) >= o.size ? (good > 0 ? 'helps' : 'worse') : good + edge < o.size ? 'no' : 'unclear';
    return r;
  }

  /* t: { id, start, a }. read(day): the reading of the night that follows the day, or null. did(day): 1, 0 or null for
     unknown. skip(day): ill, away or drinking. Before the start a day counts unless the change is known to have been done. */
  function result(t, today, read, did, skip) {
    var n = gap(t.start, today), on = [], off = [], d, v, i;
    for (i = 0; i < Math.min(n, MOST) && on.length < NEED; i++) { d = add(t.start, i); v = read(d); if (Number.isFinite(v) && did(d) === 1 && !(skip && skip(d))) on.push(v); }
    for (i = 1; i <= 60 && off.length < BEFORE; i++) { d = add(t.start, -i); v = read(d); if (Number.isFinite(v) && did(d) !== 1 && !(skip && skip(d))) off.unshift(v); }
    var r = { nights: on.length, need: NEED, day: n + 1, done: on.length >= NEED || n >= MOST, verdict: null };
    if (!r.done) return r;
    return on.length < 14 || off.length < 14 ? Object.assign(r, { verdict: 'few' }) : Object.assign(r, judge(t.id, on, off));
  }
  /* Days that already happened: nights after an early last meal against nights after a later one, split at the middle of the
     person's own times. rows: [{ v: reading, at: last food, minutes }], oldest first, confirmed days only. null when the
     two kinds of day are under 14 nights each or less than an hour apart. */
  function lookBack(rows) {
    var T = rows.map(function (x) { return x.at; }).sort(function (a, b) { return a - b; }); if (T.length < 28) return null;
    var cut = T[T.length >> 1], a = rows.filter(function (x) { return x.at < cut; }), b = rows.filter(function (x) { return x.at >= cut; });
    if (a.length < 14 || b.length < 14 || mean(b.map(function (x) { return x.at; })) - mean(a.map(function (x) { return x.at; })) < 60) return null;
    return Object.assign(judge('meal', a.map(function (x) { return x.v; }), b.map(function (x) { return x.v; })), { cut: cut, past: true, nights: rows.length });
  }

  /* What to offer: ideas whose reading comes in most nights and that are not already done, the weakest reading first,
     studied ideas ahead of guesses. have: { hr: nights of the last 14 with a reading }. weak: { hr: 0 to 100 }.
     off: { id: true } for what does not fit this person. */
  function offer(have, weak, off, past, today) {
    var gone = {}; (past || []).forEach(function (p) { if (gap(p.end, today) < (p.verdict === 'few' || p.verdict === 'stopped' ? 30 : 180)) gone[p.id] = true; });
    var W = function (k) { var v = (weak || {})[ITEMS[k].out]; return Number.isFinite(v) ? v : 75; };
    return Object.keys(ITEMS).filter(function (k) { return (have[ITEMS[k].out] || 0) >= 10 && !gone[k] && !(off || {})[k]; })
      .sort(function (a, b) { return W(a) - W(b) || (ITEMS[a].basis === 'guess') - (ITEMS[b].basis === 'guess'); });
  }
  // The meal time to try: 3 hours before bed, only when that is at least an hour earlier than usual. Never earlier than that.
  function mealTime(usual, bed) { var a = Math.floor((bed - 180) / 30) * 30; return usual > 0 && usual - a >= 60 ? a : null; }
  var api = { ITEMS: ITEMS, OUT: OUT, NEED: NEED, MOST: MOST, result: result, lookBack: lookBack, offer: offer, mealTime: mealTime, gap: gap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenTryout = api;
})(this);

/* Lumen evening phone times (docs/LONGEVITY-ROADMAP.md): when to warm and dim the screen, when to turn colour off, when to
   breathe, and when to put the phone away. Everything is counted back from tonight's bedtime (bedtime.js, the person's own
   best nights), and how early the phone goes away follows how long they really take to fall asleep.
   Lumen only suggests times. It never changes the phone's settings. Plain JS, no DOM. Minutes count from midnight, and
   past midnight counts past 1440, as in bedtime.js.

   Where the numbers come from:
     warm   3 hours before bed: evening light at the eye under 10 lux from then on (Brown et al., 2022). Lower brightness
            counts as much as colour: warm colour alone did not change sleep in a home trial (Duraccio et al., 2021).
     away   30 minutes before bed: four weeks of this took 12 minutes off falling asleep (He et al., 2020; 38 students,
            own reports). 20 for people who already fall asleep fast, 45 for people who do not: a judgment, not a study.
     breathe the last thing on the phone. 15 minutes an evening for 30 days raised sleep quality (Laborde et al., 2019);
            Lumen asks for 5, or 10 when falling asleep is slow.
     grey   an hour before the phone goes away. Colour off cut phone use by about 20 minutes a day (Dekker and Baumgartner, 2024); when in
            the evening it helps most is not known, so the hour is a judgment. Reading looks the same in grey. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var WARM = 180, GREY = 60, NIGHTS = 28, MIN = 7, STEP = 5;
  function SC() { return root.LumenScore || require('./score.js'); }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function add(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function round(v, q) { return Math.round(v / q) * q; }

  /* How long falling asleep takes, from measured nights only.
     said: mornings of the last 14 that report trouble falling asleep. */
  function falling(days, today, said) {
    var L = [], list = [];
    for (var i = NIGHTS - 1; i >= 0; i--) list.push(add(today, -i));
    SC().alike(days, list.filter(function (d) { var x = (days || {})[d]; return x && Number.isFinite(x.latency); })).forEach(function (d) { var r = days[d]; if (r && Number.isFinite(r.latency) && r.latency >= 0 && !r.sleepEstimated && !r.windowEstimated) L.push(r.latency / 60); });
    var m = L.length >= MIN ? Math.round(median(L)) : null, slow = (said || 0) >= 3 || (m !== null && m > 20);
    return { min: m, n: L.length, said: said || 0, k: slow ? 'slow' : m !== null && m <= 10 ? 'fast' : m === null ? 'unknown' : 'usual' };
  }

  /* x: { bed: bedtime.js ideal() (its target is tonight's lights out), days, today, said, own }.
     own: minutes before bed the person chose for breathing themselves; the phone then goes away right after it.
     Returns the evening: warm, grey, breathe, away and bed as minutes, how long to breathe, and what it rests on. */
  function plan(x) {
    var bed = x.bed; if (!bed || !(bed.target > 0)) return null;
    var f = falling(x.days, x.today, x.said), out = round(bed.target, STEP), gap = { slow: 45, fast: 20 }[f.k] || 30, mins = f.k === 'slow' ? 10 : 5; if (x.own > mins) gap = x.own - mins;
    var away = out - gap, o = { bed: out, away: away, breathe: away - mins, mins: mins, grey: round(away - GREY, 15), warm: round(out - WARM, 15), gap: gap, own: x.own > mins, fall: f };
    o.from = bed.cbti ? 'window' : bed.road ? 'road' : bed.natural ? 'natural' : bed.from; o.short = !!bed.short; o.nights = bed.nights || 0; o.sure = o.from !== 'setup' && o.from !== 'need';
    return o;
  }

  /* The two times someone sets in the phone itself. They hold still: a new estimate replaces them only after a week and a
     quarter of an hour's difference, or at once when it is 45 minutes or more out. saved: { warm, grey, day, set } or null;
     set is what the person said the phone is set to. auto: the phone already does both at these times. */
  function phone(saved, p, today) {
    if (!p) return null;
    var o = { warm: p.warm, grey: p.grey, day: today };
    if (saved && saved.day) {
      var d = Math.max(Math.abs(saved.warm - p.warm), Math.abs(saved.grey - p.grey)), old = (Date.parse(today) - Date.parse(saved.day)) / 864e5;
      if (d < 15 || (d < 45 && old < 7)) o = { warm: saved.warm, grey: saved.grey, day: saved.day };
      if (saved.set) o.set = saved.set;
    }
    return o;
  }
  function auto(o) { return !!(o && o.set && o.set.warm === o.warm && o.set.grey === o.grey); }

  // The steps in words: what to do, the short reason, and the reminder's title.
  function steps(p) {
    var f = p.fall, why = p.own ? 'Right after the breathing time you chose.' : p.gap + ' minutes before lights out, ' + (f.min === null ? (f.k === 'slow' ? 'because falling asleep has been hard lately.' : 'until Lumen has timed ' + MIN + ' of your nights.') : f.k === 'slow' && f.min <= 20 ? 'because falling asleep has been hard lately.' : 'because you usually fall asleep in about ' + f.min + '.');
    return [
      { k: 'warm', at: p.warm, text: 'Warm and dim your screen', why: 'Turn the brightness down too. The warm tint alone did little in a home study.', nudge: 'Warm and dim your screen' },
      { k: 'grey', at: p.grey, text: 'Turn on grayscale', why: 'Scrolling gets less tempting, and your book looks the same.', nudge: 'Turn on grayscale' },
      { k: 'breathe', at: p.breathe, text: 'Breathe for ' + p.mins + ' minutes', why: 'Finish your page first. This is the last thing on your phone.', nudge: 'Time to breathe' },
      { k: 'away', at: p.away, text: 'Put your phone away', why: why, nudge: 'Put your phone away' },
      { k: 'bed', at: p.bed, text: 'Lights out', why: { nights: p.short ? 'The best bedtime that leaves time for enough sleep.' : 'The bedtime you sleep best after.', window: 'The start of your sleep window.', natural: 'Near the time sleep comes by itself.', road: 'Your roadmap’s bedtime this week.', need: 'Early enough for the sleep you need.' }[p.from] || 'From the times you gave in setup.' }
    ];
  }

  // What the evening asks for at a minute of the day. next is the coming step and left the minutes until it.
  // auto: the phone turns warm and gray by itself, so those two are left out.
  function now(p, minute, auto) {
    if (!p) return null; var t = minute < 720 ? minute + 1440 : minute;
    var L = [['warm', p.warm], ['grey', p.grey], ['breathe', p.breathe], ['away', p.away], ['bed', p.bed]].filter(function (s, i, a) { return i < 2 ? !auto && s[1] < p.breathe : true; });
    var at = null, next = null; L.forEach(function (s) { if (t >= s[1]) at = s[0]; else if (!next) next = s; });
    return { at: at, next: next ? next[0] : null, left: next ? next[1] - t : null };
  }

  /* Does breathing first help this person? Nights after an evening with a breathing session against the rest.
     Only said with 7 nights of each and a difference of at least 4 minutes. breathed(d): breathed on the evening of day d. */
  function helped(days, today, breathed) {
    var a = [], b = [], list = [];
    for (var i = 59; i >= 0; i--) list.push(add(today, -i));
    SC().alike(days, list).forEach(function (d) { var r = days[d]; if (!r || !Number.isFinite(r.latency) || r.latency < 0 || r.sleepEstimated || r.windowEstimated) return; (breathed(add(d, -1)) ? a : b).push(r.latency / 60); });
    if (a.length < 7 || b.length < 7) return null;
    var diff = Math.round(median(b) - median(a)); return Math.abs(diff) >= 4 ? { sooner: diff, n: a.length, rest: b.length } : null;
  }
  var api = { plan: plan, steps: steps, falling: falling, phone: phone, auto: auto, now: now, helped: helped };
  if (node) module.exports = api; else root.LumenEvening = api;
})(this);

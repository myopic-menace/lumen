/* Lumen long-term stress: how much strain the body has carried over the last 31 days, worked out once a week.
   Daily stress (daytime.js) is a day against the two weeks before it, so a hard month slowly becomes its own normal and
   stops showing. This looks slower: the middle of the last 31 days against the person's own months before them (up to
   180 days, ending where the 31 begin).

   Up to six signals, each a number a day, higher meaning more strain:
     night   lowest settled heart rate asleep           hrv    HRV asleep (log), turned around
     still   heart rate at rest while awake             tense  daytime stressed minutes
     broken  share of the night awake (nights with stages only)   temp   how far skin temperature sat from normal
   The shift is counted in day-to-day spreads of the earlier months, so an unsteady signal needs a bigger move.
   Nobody else's numbers come into it, and it feeds no score. It is not a diagnosis, and it can't tell a hard month at
   work from illness, hard training, alcohol or a hot bedroom: the words are "strain on your body".
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  var WIN = 31, BACK = 180, NEED = 21, REF = 30, MODERATE = 0.45, HIGH = 0.9;
  // w: how much it counts. floor: the least spread a signal is given, so a very steady one can't make a beat a big move.
  var SIGNALS = [
    { k: 'night', g: 'heart', w: 1.5, floor: 2, need: NEED },
    { k: 'hrv', g: 'heart', w: 1.5, floor: 0.1, need: NEED, flip: true },
    { k: 'still', w: 1, floor: 2, need: 14 },
    { k: 'tense', w: 1, floor: 15, need: 14 },
    { k: 'broken', w: 1, floor: 4, need: 14 },
    { k: 'temp', w: 0.5, floor: 0.1, need: 14 }
  ];
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(d, n) { if (root.LumenScore) return root.LumenScore.addDays(d, n); var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function spread(a) { var m = median(a); return 1.4826 * median(a.map(function (x) { return Math.abs(x - m); })); }
  // The newest Saturday the week of `today` has finished: weeks run Sunday to Saturday and are only read once over.
  function weekEnd(today) { return addDays(today, -(new Date(today + 'T12:00:00Z').getUTCDay() + 1)); }
  function collect(get, end, from, to) { var out = []; for (var i = to; i >= from; i--) { var v = get(addDays(end, -i)); if (v !== null && v !== undefined && isFinite(v)) out.push(+v); } return out; }

  /* read: { night(d), hrv(d), ... }, each a number or null, with days that say nothing (ill, a ring that stopped) left out
     by the caller. Returns { end, level: 0 low | 1 moderate | 2 high | null, value, parts: [{ k, now, usual, shift }],
     have, want } for the 31 days up to `end`. Without enough nights level is null and have/want say how far along it is. */
  function at(read, end) {
    var parts = [], sum = 0, w = 0, nights = 0, before = 0;
    SIGNALS.forEach(function (s) {
      if (!read[s.k]) return;
      var now = collect(read[s.k], end, 0, WIN - 1), ref = collect(read[s.k], end, WIN, WIN + BACK - 1);
      if (s.k === 'night') { nights = now.length; before = ref.length; }
      // The newest two weeks must be in it, or this is last month's strain.
      if (now.length < s.need || ref.length < REF || collect(read[s.k], end, 0, 13).length < 5) return;
      var a = median(now), b = median(ref), x = (a - b) / Math.max(s.floor, spread(ref)) * (s.flip ? -1 : 1);
      parts.push({ k: s.k, now: a, usual: b, shift: x, n: now.length, ref: ref.length });
      // A signal that is better than usual takes a little off, never more: calm days don't cancel a racing heart.
      sum += s.w * Math.max(-0.5, Math.min(2, x)); w += s.w;
    });
    var heart = parts.some(function (p) { return p.k === 'night' || p.k === 'hrv'; }), out = { end: end, level: null, value: null, parts: parts, nights: nights, need: NEED, before: before, ref: REF };
    if (!heart) return out;
    out.value = sum / w;
    var up = parts.filter(function (p) { return p.shift >= 0.5; }).length;
    // High takes two signals that agree: one sensor reading high for a month is not a strained body.
    out.level = out.value >= HIGH && up >= 2 ? 2 : out.value >= MODERATE ? 1 : 0;
    return out;
  }
  // The last n finished weeks, oldest first.
  function weeks(read, today, n) { var e = weekEnd(today), out = []; for (var i = n - 1; i >= 0; i--) out.push(at(read, addDays(e, -7 * i))); return out; }

  var api = { at: at, weeks: weeks, weekEnd: weekEnd, WORDS: ['Low', 'Moderate', 'High'], WIN: WIN, NEED: NEED, REF: REF, MODERATE: MODERATE, HIGH: HIGH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongStress = api;
})(this);

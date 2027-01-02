/* Lumen body clock: when sleep comes by itself, from the nights nobody has to get up after.

   The standard measure of it is mid-sleep on free days, corrected for the sleep caught up then (MSFsc, the Munich
   ChronoType Questionnaire, Roenneberg): the start of sleep on free days plus half the week's average sleep. People who
   don't sleep longer on free days need no correction. Free days are taken to be Saturday and Sunday mornings, the way
   the large US study of sleep diaries did (Fischer 2017, 53,689 people); half of them had their weekend mid-sleep
   between 2:24 and 4:15 AM, and those two times are the line between an early bird, in between and a night owl.

   90 days of nights. Left out by the caller: nights away, ill nights, a ring that stopped. Naps never count, nor a
   night under 3 hours or over 14. Times are wall-clock minutes. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var DAYS = 90, NEED = 30, FREE = 8, WORK = 12, EARLY = 144, LATE = 255, LEAST = 420, MOST = 540;
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(d, n) { if (root.LumenScore) return root.LumenScore.addDays(d, n); var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function srcs() { return root.LumenSources || (typeof require === 'function' ? require('./sources.js') : null); }
  function wrap(m) { return ((Math.round(m) % 1440) + 1440) % 1440; }

  // One kind of night in short: when it starts, its middle (minutes after the noon before) and how long it is.
  function kind(l) {
    var on = median(l.map(function (x) { return x.on; })), off = median(l.map(function (x) { return x.off; }));
    return { n: l.length, on: on, off: off, mid: median(l.map(function (x) { return (x.on + x.off) / 2; })), len: median(l.map(function (x) { return x.off - x.on; })) };
  }
  /* days: saved days; skip(d): true for a night to leave out; anchor: a fixed wake time in minutes, or null.
     Returns { ok: false, have, need } or { ok: true, start, end, mid (minutes of the day), len, type: -1 early | 0 | 1 late,
     work, free (start and end of each), jet: minutes the middle of sleep sits later on free days, plus: give or take,
     alarm: true when free mornings start at the fixed wake time too, so they can't show what the body would do }. */
  function read(days, today, skip, anchor) {
    var SR = srcs(), free = [], work = [];
    for (var i = DAYS - 1; i >= 0; i--) {
      var d = addDays(today, -i), r = days && days[d], s = r && !r.nightCut && !(skip && skip(d)) ? SR.sleepSpan(r) : null;
      if (!s || s.off - s.on < 180 || s.off - s.on > 840) continue;
      var noon = SR.wallMin(d + 'T12:00') - 1440, x = { on: s.on - noon, off: s.off - noon }, w = new Date(d + 'T12:00:00Z').getUTCDay();
      // A main sleep in the middle of the day belongs to shift work, and says nothing about a body clock.
      if ((x.on + x.off) / 2 > 1440 || (x.on + x.off) / 2 < 480) continue;
      (w === 0 || w === 6 ? free : work).push(x);
    }
    var have = free.length + work.length;
    if (have < NEED || free.length < FREE || work.length < WORK) return { ok: false, have: have, need: NEED, free: free.length, needFree: FREE };
    var F = kind(free), W = kind(work), week = (5 * W.len + 2 * F.len) / 7;
    var mid = F.len > W.len ? F.on + week / 2 : F.mid, len = Math.max(LEAST, Math.min(MOST, week));
    var gaps = free.map(function (x) { return Math.abs((x.on + x.off) / 2 - F.mid); }), se = 1.2533 * 1.4826 * median(gaps) / Math.sqrt(free.length);
    var start = Math.round((mid - len / 2) / 15) * 15, end = start + Math.round(len / 15) * 15, clock = wrap(F.mid + 720);
    // Sorted around 3:20 AM, so a mid-sleep just before midnight is early, not late.
    var rel = clock > 1100 ? clock - 1440 : clock;
    return { ok: true, start: wrap(start + 720), end: wrap(end + 720), mid: wrap(mid + 720), len: end - start, type: rel < EARLY ? -1 : rel > LATE ? 1 : 0, clock: clock,
      work: { start: wrap(W.on + 720), end: wrap(W.off + 720), n: W.n }, free: { start: wrap(F.on + 720), end: wrap(F.off + 720), n: F.n }, jet: Math.round(F.mid - W.mid), plus: Math.max(10, Math.round(2 * se / 5) * 5),
      alarm: anchor !== null && anchor !== undefined && Math.abs(wrap(F.off + 720) - anchor) < 15 };
  }
  var api = { read: read, WORDS: { '-1': 'Early bird', 0: 'In between', 1: 'Night owl' }, NEED: NEED, FREE: FREE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenBodyClock = api;
})(this);

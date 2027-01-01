/* Lumen Longevity roadmap, when life gets in the way (docs/LONGEVITY-ROADMAP.md, "When life gets in the way"). longplan.js
   knows what a good week is; this knows what kind of week it is: ill, away, busy, coming back, or ordinary. It works
   everything out from the log and the nights, so nobody has to tell Lumen, and it only ever makes a week smaller.
   What was missed is never added to what comes next. Plain JS, no DOM.

   Where the sizes come from:
   - The least that keeps fitness: endurance holds for 15 weeks on 2 sessions of 13 to 26 minutes, strength for months on
     1 session, when the effort stays the same (Spiering et al., 2021). Older adults may need 2 for strength. KEEP.
   - Coming back: half, then seven tenths after 2 weeks off or more, and two more steps after a long time off (the
     50/30/20/10 rule, CSCCa and NSCA, 2019). It was written for athletes; a plan for anyone can't be bolder. RAMP.
   - Up to 30 days off costs about 4% of VO2 max, longer about 9% (Zheng et al., 2022), so a goal is kept through a
     break and only the way back to it is stepped.
   - After a fever: very light first, and every other day for a week or so (Harvard Health).
   - A day or two of slack in a goal keeps people at it longer (Sharif and Shu, 2017). Hence SLACK. */
(function (root) {
  'use strict';
  var SLACK = 1, QUIET = 10, IDLE = 0.25;
  function minutes(t) { return t ? (t.mod || 0) + (t.vig || 0) + (t.str || 0) : 0; }

  /* ---------- a week with lost days ---------- */
  // The share of a week's goal that days ill or away leave room for. One lost day costs nothing.
  function share(free) { return free === undefined || free === null || free >= 7 - SLACK ? 1 : Math.max(0, free) / (7 - SLACK); }

  /* ---------- coming back ----------
     W: the weeks before this one, oldest first (longfeed.js). A week is idle when it was ill, away or empty, or when under
     a quarter of the usual training happened. Returns { i, n, f, off, sick } while the way back is still going: step i of
     n, f the share of the goal, off the weeks missed; or null. A week back that went nearly as well as the full goal
     skips a step. */
  var RAMP = { 0: [0.8], 1: [0.6, 0.8], 2: [0.5, 0.7], 4: [0.5, 0.7, 0.8, 0.9] };
  function usualWeek(W, end) { var a = []; for (var i = end - 1; i >= 0 && a.length < 4; i--) if (!W[i].sick && !W[i].away && W[i].any !== false && minutes(W[i]) >= 20) a.push(minutes(W[i])); return a.length ? a.reduce(function (t, v) { return t + v; }, 0) / a.length : 0; }
  // Each week held against what the weeks before it usually were.
  function idle(W) {
    var base = 0, n = 0; return W.map(function (w) {
      var v = minutes(w), low = base > 0 ? v < base * (w.sick || w.away || w.any === false ? 0.6 : IDLE) : !!(w.sick || w.any === false);
      if (!low) { base = n ? base * 0.7 + v * 0.3 : v; n++; }
      return low && n > 0;
    });
  }
  function back(W) {
    var I = idle(W), j = W.length - 1, done = 0; while (j >= 0 && !I[j]) { j--; done++; }
    if (j < 0 || done > 4) return null;
    var end = j, off = 0, sick = false; while (j >= 0 && I[j]) { off++; if (W[j].sick) sick = true; j--; }
    if (j < 0) return null;
    var R = RAMP[off >= 4 ? 4 : off >= 2 ? 2 : sick ? 1 : 0], use = usualWeek(W, j + 1), i = 0;
    for (var k = end + 1; k < W.length; k++) i += i < R.length && use > 0 && minutes(W[k]) >= use * 0.9 ? 2 : 1;
    return i < R.length ? { i: i, n: R.length, f: R[i], off: off, sick: sick } : null;
  }

  /* ---------- a busy stretch ----------
     past: [{ min, lost }] the days before today, newest first; now: today already has its session; n: sessions this week is
     made of; gone: planned days of this week that went by undone (undone()). Two of those make the rest of the week small
     (Everett, Jan 1 2027). A longer quiet run carries over into a new week until the first session, when it is longer
     than is normal for this person. run: how long that is, 3 days if not given (the gym plan rests two days by itself). Only after somebody has been training: starting out is not "busy". */
  function busy(past, now, n, gone, run) {
    var q = 0, i = 0; if (!(n > 0) || !past.slice(0, 28).some(function (p) { return p.min >= QUIET; })) return 0;
    for (; i < past.length && !past[i].lost && past[i].min < QUIET; i++) q++;
    if (q > 14) return 0; // by now it is a break, and back() steps the way out of it
    if (gone >= MISS) return Math.max(q, 1);
    if (now || i >= past.length || past[i].lost || q < (run || 3)) return 0;
    var runs = [], r = 0; past.slice(i, 28).forEach(function (p) { if (!p.lost && p.min < QUIET) r++; else { if (r) runs.push(r); r = 0; } });
    runs.sort(function (a, b) { return b - a; }); return q > (runs[1] || 0) ? q : 0;
  }
  /* This week's planned days that went by with nothing done. days: [{ min, lost, off }] from Monday to yesterday, off: not
     one of their days; n: sessions the week is made of; open: days that could be used from Monday on; before: trained on
     Sunday; packed: sessions come one a day until they are done (the gym plan). Two of them make a busy week. */
  function undone(days, n, open, before, packed) {
    var did = 0, left = open, miss = 0, was = !!before; days.forEach(function (p) {
      if (p.lost) { was = false; return; } var ok = p.min >= QUIET; if (!ok && !p.off && n - did > 0 && !resting(was, n - did, left, packed)) miss++; if (ok) did++; left--; was = ok;
    });
    return miss;
  }
  /* Every week keeps two spare days. Today is free when yesterday was not and both are still there; the last one is kept
     for whatever comes up. */
  var SPARE = 2, MISS = 2;
  function resting(was, need, left, packed) { return need <= 0 || !packed && was && left - need >= SPARE; }
  /* The week as seven marks from Monday: done, plan, spare, or '' for a day that is over, ill or away. x: { done: [7],
     lost: [7], dow, need: sessions still to do after today, today: 'plan' | 'done' | 'spare' | '', packed, off: [7] }. */
  function dots(x) {
    var out = [], need = x.need, left = 0, was = x.today === 'plan' || x.today === 'done', i; for (i = x.dow + 1; i < 7; i++) if (!x.lost[i] && !(x.off && x.off[i])) left++;
    for (i = 0; i < 7; i++) {
      if (i < x.dow) out.push(x.done[i] ? 'done' : ''); else if (i === x.dow) out.push(x.today);
      else if (x.lost[i]) { out.push(''); was = false; }
      else if (x.off && x.off[i]) { out.push('spare'); was = false; }
      else { var go = !resting(was, need, left, x.packed); out.push(go ? 'plan' : 'spare'); if (go) need--; left--; was = go; }
    }
    return out;
  }
  // What a busy week asks: the least that keeps what is there. each: [sessions, minutes each].
  var KEEP = { easy: [2, 15], strength: [2, 10] };
  function keep(steps) {
    return steps.filter(function (s) { return s.k !== 'hard'; }).map(function (s) { var k = KEEP[s.k]; return !k || s.ask <= k[0] * k[1] ? s : Object.assign({}, s, { ask: k[0] * k[1], each: k, full: s.ask }); });
  }

  // The days right after an illness of two days or more: short and easy for as many days as it lasted, a week at most.
  function soft(past) { var i = 0, n = 0; while (i < 7 && i < past.length && !past[i].ill) i++; while (i + n < past.length && past[i + n].ill) n++; return n >= 2 && i < Math.min(7, n); }

  /* ---------- the days someone trains ----------
     past: [{ dow, min, lost }] the days before today. Returns { on: [7 booleans], off: [7 booleans], n } when the last
     three weeks show somebody who trains on two or three set days, such as weekends only; else null. The week is then
     built from those days. Four days or more need no help: the plan's own two spare days fit around them. */
  function usualDays(past) {
    var n = [0, 0, 0, 0, 0, 0, 0], t = n.slice(); past.slice(0, 21).forEach(function (p) { if (p.lost) return; t[p.dow]++; if (p.min >= QUIET) n[p.dow]++; });
    if (t.some(function (v) { return v < 2; })) return null;
    var on = n.map(function (v, i) { return v >= 2 && v / t[i] > 0.6; }), off = n.map(function (v) { return v === 0; }), c = function (a) { return a.filter(Boolean).length; };
    return c(on) >= 2 && c(on) <= 3 && c(on) + c(off) >= 6 ? { on: on, off: off, n: c(on) } : null;
  }

  /* ---------- away without saying so ----------
     A night that ended two hours or more from the usual clock is a night in another time zone. One hour is left alone:
     it is what daylight saving does at home. zones: minutes from UTC, newest first, today's first. */
  function zoneOf(r) { var m = r && /([+-])(\d\d):(\d\d)$/.exec(r.bedEnd || r.bedStart || ''); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : null; }
  function abroad(z, before) {
    var b = before.filter(function (v) { return v !== null; }); if (z === null || z === undefined || b.length < 7) return false;
    var c = {}, top = b[0]; b.forEach(function (v) { c[v] = (c[v] || 0) + 1; if (c[v] > c[top]) top = v; });
    return c[top] * 2 > b.length && Math.abs(z - top) >= 120;
  }

  /* ---------- today's kind of life ----------
     x: { ill, away, busy (quiet days in a row), back (from back()), lost: days of this week ill or away }. The first that fits wins, and it has one line. */
  function now(x) {
    if (x.ill) return { k: 'sick', say: 'Rest. Nothing builds up.' };
    if (x.away) return { k: 'away', say: 'You’re away, so this is a bonus. Nothing counts as missed.' };
    if (x.busy) return { k: 'busy', say: 'Smaller this week. Short sessions keep what you have.' };
    if (x.back) return { k: 'back', say: x.back.f >= 0.8 ? 'A bit smaller while you get back into it.' : x.back.i ? 'Week ' + (x.back.i + 1) + ' of ' + x.back.n + ' back, so it’s still smaller.' : 'First week back, so it starts small.' };
    if (x.soft) return { k: 'lost', say: 'Short and easy for a few days after being ill.' };
    if (x.lost > SLACK) return { k: 'lost', say: 'Smaller this week, with ' + x.lost + ' days lost.' };
    return { k: '', say: '' };
  }
  var api = { share: share, idle: idle, back: back, busy: busy, undone: undone, resting: resting, dots: dots, SPARE: SPARE, MISS: MISS, keep: keep, soft: soft, usualDays: usualDays, zoneOf: zoneOf, abroad: abroad, now: now, minutes: minutes, KEEP: KEEP, RAMP: RAMP, QUIET: QUIET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongLife = api;
})(this);

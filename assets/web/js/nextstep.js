/* Lumen one-next-step engine. Each day it offers one step for the person's focus habit, sized full or small.
   Built on the habit-formation evidence in the research notes: habits take about two months (often longer), one
   missed day doesn't hurt but repeated misses do, morning habits tied to a stable cue form fastest, and a broken
   streak saps motivation. So:
     - the person picks one focus habit (S.focus.id), its cue ("after coffee") and, optionally, a small menu of up
       to three ways to do it (h.menu); Lumen rotates through the menu, one a day;
     - every habit has a small version (h.small, and h.smallGoal for amount and timer habits);
     - the step is small when the person missed the last scheduled day ("never miss twice"), when an illness flag
       or low readiness / low energy says so, or on a minimum viable or rest day; the person can always switch it;
     - doing the small version counts as a full day (h.minis, read by habits.js complete());
     - progress is shown as consistency (share of days done, days shown up this week), never as a streak.
   Plain JS, no DOM, so Node tests can run it. Uses LumenHabits for schedules and ticks. */
(function (root) {
  'use strict';
  var HB = root.LumenHabits || (typeof require === 'function' ? require('./habits.js') : null);
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var MENU_MAX = 3;

  function addDays(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function dayNum(d) { return Math.round(Date.parse(d + 'T12:00:00Z') / 864e5); }

  function state(S) { if (!S.focus || typeof S.focus !== 'object') S.focus = {}; if (!S.focus.size || typeof S.focus.size !== 'object') S.focus.size = {}; return S.focus; }
  function focus(S) {
    var F = S.focus, id = F && F.id;
    if (!id) return null;
    var h = LS.items(S, 'habit').filter(function (x) { return x.id === id && !x.archived; })[0];
    return h && !h.avoid ? HB.habit(h) : null;
  }
  function setFocus(S, id) { var F = state(S); F.id = id || null; F.since = id ? HB.today(S) : null; F.size = {}; }

  // The full and small versions of a habit, in words.
  function unitTxt(h, n) { return n + (h.kind === 'timer' ? ' min' : h.unit ? ' ' + h.unit : ''); }
  function fullText(h, day) {
    var menu = (h.menu || []).filter(Boolean).slice(0, MENU_MAX);
    if (menu.length) return menu[((dayNum(day) % menu.length) + menu.length) % menu.length];
    return h.kind === 'check' ? h.name : h.name + ': ' + unitTxt(h, h.goal);
  }
  function smallGoal(h) { return h.kind === 'check' ? 1 : Math.max(h.step || 1, Math.min(h.goal, h.smallGoal > 0 ? h.smallGoal : Math.max(1, Math.round(h.goal / 5)))); }
  function smallText(h) {
    if (h.small) return h.small;
    return h.kind === 'check' ? 'The two-minute version of ' + h.name.charAt(0).toLowerCase() + h.name.slice(1) : h.name + ': just ' + unitTxt(h, smallGoal(h));
  }

  // The last scheduled day before `day` that anyone can speak for: 'done', 'miss' or null. Blank days are passed over.
  function lastResult(S, h, day) {
    var v = HB.values(S, h.id), began = h.created || null;
    for (var i = 1; i <= 14; i++) {
      var d = addDays(day, -i);
      if (began && d < began) return null;
      if (!HB.scheduled(h, d) || HB.excused(S, h, d) || HB.unknown(h, v[d], d)) continue;
      return HB.complete(h, v[d], d) ? 'done' : (began || Object.keys(v).some(function (k) { return k < d; })) ? 'miss' : null;
    }
    return null;
  }

  /* How big today's step is. ctx: { illness, low (a reason, from movement.js mvdReason), mode ('mvd', 'rest'...) }.
     Returns { size: 'full' | 'small', why, chosen (the person switched it) }. */
  function size(S, h, day, ctx) {
    ctx = ctx || {};
    var o = (state(S).size || {})[day];
    if (o === 'full' || o === 'small') return { size: o, why: o === 'small' ? 'You picked the small version today.' : 'You picked the full version today.', chosen: true };
    if (lastResult(S, h, day) === 'miss') return { size: 'small', why: 'Missed last time. Never miss twice: the small version keeps it going.', key: 'miss' };
    if (ctx.illness) return { size: 'small', why: 'Your body may be fighting something. The small version still counts.', key: 'ill' };
    if (ctx.mode === 'mvd' || ctx.mode === 'rest') return { size: 'small', why: 'A minimum viable day. The small version counts in full.', key: 'mode' };
    if (ctx.low) return { size: 'small', why: ctx.low + ' The small version counts in full.', key: 'low' };
    return { size: 'full', why: '', key: 'full' };
  }
  function choose(S, day, which) { var F = state(S); if (which === 'full' || which === 'small') F.size[day] = which; else delete F.size[day];
    Object.keys(F.size).forEach(function (d) { if (d < addDays(day, -7)) delete F.size[d]; }); }

  /* Today's step for the focus habit, or null without one. done: today already counts. */
  function step(S, day, ctx) {
    var h = focus(S);
    if (!h) return null;
    var v = HB.values(S, h.id)[day] || 0, sz = size(S, h, day, ctx), small = sz.size === 'small';
    return { h: h, size: sz.size, why: sz.why, key: sz.key, chosen: !!sz.chosen, cue: h.cue || '', text: small ? smallText(h) : fullText(h, day), other: small ? fullText(h, day) : smallText(h),
      done: HB.complete(h, v, day), mini: (h.minis || []).indexOf(day) >= 0, scheduled: HB.scheduled(h, day) && !HB.excused(S, h, day) && !HB.saidNo(h, day) };
  }

  // Done: the full version ticks the habit to its target, the small one to its small goal and marks the day.
  function done(S, day, small, opts) {
    var h = focus(S);
    if (!h) return false;
    var cur = HB.values(S, h.id)[day] || 0, want = small ? smallGoal(h) : HB.dayTarget(h) || 1;
    if (h.sched === 'weekTotal') want = small ? smallGoal(h) : Math.max(h.step || 1, h.goal / 7);
    HB.setValue(S, h.id, day, Math.max(cur, want), opts);
    var minis = (h.minis || []).filter(function (d) { return d !== day && d >= addDays(day, -400); });
    if (small) minis.push(day);
    LS.saveItem(S, 'habit', { id: h.id, minis: minis.sort() }, opts);
    return true;
  }

  /* Consistency instead of a streak: the share of logged days done over the last n (small days count), and how
     many days this week the person showed up. */
  function consistency(S, h, day, n) {
    n = n || 28;
    var v = HB.values(S, h.id), ok = 0, cnt = 0, wk = 0, began = h.created || null, wkStart = HB.weekOf(day, (S.plan || {}).weekStart);
    for (var i = 0; i < n; i++) {
      var d = addDays(day, -i);
      if (began && d < began) break;
      if (!HB.scheduled(h, d) || HB.excused(S, h, d)) continue;
      var c = HB.complete(h, v[d], d);
      if (!c && (d === day || HB.unknown(h, v[d], d))) continue; // today isn't over, and a blank day is unknown
      cnt++; if (c) { ok++; if (d >= wkStart) wk++; }
    }
    return { pct: cnt ? Math.round(100 * ok / cnt) : null, n: cnt, week: wk };
  }

  var api = { MENU_MAX: MENU_MAX, focus: focus, setFocus: setFocus, step: step, size: size, choose: choose, done: done, consistency: consistency,
    smallText: smallText, fullText: fullText, smallGoal: smallGoal, lastResult: lastResult };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LumenNextStep = api;
})(this);

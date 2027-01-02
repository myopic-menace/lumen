/* Lumen Longevity roadmap, the weeks behind it (docs/LONGEVITY-ROADMAP.md): turns nights, steps and training into the
   Monday-to-Sunday weeks longplan.js reads, and moves the saved plan on by one week at a time. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var SC = node ? require('./score.js') : root.LumenScore, LP = node ? require('./longplan.js') : root.LumenPlan;
  var KEEP = 13;
  function add(d, n) { return SC.addDays(d, n); }
  function monday(d) { return add(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7)); }
  function mean(a) { return a.length ? a.reduce(function (t, v) { return t + v; }, 0) / a.length : null; }
  function sd(a) { var m = mean(a); return a.length < 2 ? 0 : Math.sqrt(a.reduce(function (t, v) { return t + (v - m) * (v - m); }, 0) / (a.length - 1)); }
  function r2(v) { return v === null ? null : Math.round(v * 100) / 100; }
  /* One week, the 7 days from `start`. x: { days, train(day), rest(day), ill(day), away(day), minimum(day), sore(day) }.
     free: days neither ill nor away, quiet: the longest run of days with hardly any training, off: days the ring sent nothing for, home: the nights slept at home
     when some were not, which is what the sleep goals are held against.
     Fewer than 3 nights say nothing about a week's sleep, so its night fields are null. */
  function week(x, start, len) {
    var h = [], half = [], mid = [], eff = [], bpm = [], steps = [], o = { start: start, mod: 0, vig: 0, str: 0, min: 0, sore: 0, off: 0 }, ill = 0, away = 0, any = false, part = null, lost = 0, run = 0, hh = [], hm = [], out = 0, m;
    o.quiet = 0;
    for (var i = 0; i < (len || 7); i++) {
      var d = add(start, i), r = x.days[d], t = x.train ? x.train(d) : null;
      m = null; if (d !== x.today && SC.ringGone(x.days, d)) o.off++;
      if (r && r.total > 0 && !r.sleepEstimated) {
        h.push(r.total / 3600); m = SC.midpoint(r); if (m !== null) { mid.push(m); half.push(r.total / 7200); }
        if (r.efficiency > 0 && r.efficiency <= 100) eff.push(r.efficiency);
      }
      var b = r && SC.signal(r, 'hrAvg'); if (b) bpm.push(b);
      if (r && typeof r.steps === 'number' && r.steps >= 0 && !(x.rest && x.rest(d)) && !(x.short && x.short(d))) { if (d === x.today) part = r.steps; else steps.push(r.steps); }
      if (t) { o.mod += t.mod || 0; o.vig += t.vig || 0; o.str += t.str || 0; if (t.mod || t.vig || t.str) any = true; }
      var isIll = !!(x.ill && x.ill(d)), isAway = !!(x.away && x.away(d)); if (isIll) ill++; if (isAway) away++; if (isIll || isAway || x.signs && x.signs(d)) lost++;
      if (!isIll && !isAway && (t ? (t.mod || 0) + (t.vig || 0) + (t.str || 0) : 0) < 10) { run++; o.quiet = Math.max(o.quiet, run); } else run = 0;
      // The night before a day away was at home; the one that ends on it, or on the day home, was not.
      if (isAway && x.away(add(d, -1))) out++; else if (r && r.total > 0 && !r.sleepEstimated) { hh.push(r.total / 3600); if (m !== null) hm.push(m); } if (x.minimum && x.minimum(d)) o.min++; if (x.sore && x.sore(d)) o.sore++;
    }
    // Today isn't over: its steps count once they lift the week, and never pull it down on a Sunday morning.
    if (part !== null && (!steps.length || part > mean(steps))) steps.push(part);
    var ok = h.length >= 3 && mid.length >= 3, on = SC.unwrap(mid).map(function (m, k) { return (m + 1080) / 60 - half[k]; });
    o.nights = h.length; o.h = ok ? r2(mean(h)) : null; o.sd = ok ? r2(SC.spread(mid)) : null; o.dsd = ok ? r2(sd(h) * 60) : null; o.on = ok ? r2(mean(on)) : null;
    o.eff = ok && eff.length ? r2(mean(eff)) : null; o.bpm = bpm.length >= 3 ? r2(mean(bpm)) : null; o.steps = steps.length ? Math.round(mean(steps)) : null;
    o.sick = ill >= 3; o.away = away >= 4; o.any = any || !!h.length || !!steps.length; o.free = (len || 7) - lost; o.ill = ill; if (out) o.home = hh.length >= 3 && hm.length >= 3 ? { h: r2(mean(hh)), sd: r2(SC.spread(hm)) } : null;
    return o;
  }
  // The full weeks before `mon`, oldest first, from the first one with anything in it. At most 13 (90 days and a day).
  function weeks(x, mon) {
    var W = []; for (var i = KEEP; i > 0; i--) W.push(week(x, add(mon, -7 * i)));
    while (W.length && !W[0].any) W.shift();
    return W;
  }
  function slim(p) {
    return { steps: p.steps.map(function (s) { return { k: s.k, to: s.to, ask: s.ask, goal: s.goal, hist: s.hist || [], state: s.state, eased: !!s.eased, run: s.run || 0, from: r2(s.from), gain: s.gain === null ? null : r2(s.gain), low: s.low || 0, area: s.area, way: s.way || '', wk: s.wk || 1, sw: s.sw || '', since: s.since || '' }; }), score: p.score.score, rest: p.rest || {} };
  }
  /* The plan for the week of `day`. saved: { week, prev, now, past } or null; make(monday) gives the plan input for a week,
     { who, weeks, sickNow }. Weeks when Lumen was not opened are worked through in order, so sizes move as they would have.
     Returns { plan, P, save } where save is what to keep. now is this week's plan, prev last week's (it decides sizes),
     past the one before (the look-back compares against it). */
  function step(saved, day, make, opt) {
    var mon = monday(day), prev = null, at = null;
    // Flying west over midnight on a Sunday puts the clock back in the week just finished: this week's plan carries on.
    if (saved && saved.week > mon && saved.week <= add(mon, 7)) mon = saved.week;
    if (saved && saved.week && saved.now) {
      if (saved.week === mon) { prev = saved.prev || null; at = mon; }
      else if (saved.week < mon) {
        var gap = Math.round((Date.parse(mon) - Date.parse(saved.week)) / 6048e5);
        if (gap <= 6) { prev = saved.now; at = add(saved.week, 7); }
      }
    }
    if (!at) at = mon;
    while (at < mon) { var g = LP.plan(make(at), Object.assign({}, opt, { light: false, size: '', full: false, res: {}, mon: at }), prev); prev = Object.assign(slim(g), { week: at }); at = add(at, 7); }
    var P = make(mon), plan = LP.plan(P, Object.assign({}, opt, { mon: mon }), prev), now = Object.assign(slim(plan), { week: mon });
    // A first plan made after Tuesday has only part of a week to be followed in, so that week can raise it but not lower it.
    if (saved && saved.week === mon && saved.now ? saved.now.part : !prev && day > add(mon, 1)) now.part = true;
    return { plan: plan, P: P, prev: prev, save: { week: mon, prev: prev, now: now } };
  }
  /* The look-back on a week that is over (or ends today): what was asked, how much of it happened, and what the next plan
     does about it. asked: slim plan for that week; w: that week; next: the plan after it. */
  function look(asked, w, next) {
    if (!asked || !asked.steps || !asked.steps.length || !w || !w.any) return null;
    var was = asked.steps.map(function (s) { return s.k; }), L = asked.steps.map(function (s) {
      var c = LP.credit(s.k, w, s.ask), n = next.steps.filter(function (x) { return x.k === s.k; })[0];
      return { k: s.k, ask: s.ask, did: w[LP.TRACKS[s.k].k], c: c, got: c === null ? 'none' : c >= 0.95 ? 'all' : c >= 0.85 ? 'close' : c >= 0.5 ? 'part' : 'far', next: n ? { state: n.state, ask: n.ask, why: n.why } : null };
    });
    return { steps: L, part: !!asked.part, sick: !!w.sick, away: !!w.away, off: w.off >= 4, active: w.mod + 2 * w.vig >= 150, added: next.steps.map(function (s) { return s.k; }).filter(function (k) { return was.indexOf(k) < 0; }),
      change: asked.score !== null && next.score.score !== null ? next.score.score - asked.score : null };
  }
  var api = { monday: monday, week: week, weeks: weeks, step: step, slim: slim, look: look };
  if (node) module.exports = api; else root.LumenLongFeed = api;
})(this);

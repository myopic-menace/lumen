/* Lumen movement: built-in strength workouts, an adaptive step goal, the weekly movement budget, the fitness
   trend and when to offer a minimum viable day.
   PROGRAMS: push, pull, legs and full body, each with a weights and a bodyweight version. nextSplit() says which
   of push, pull and legs is due from the last time each was done.
   stepGoal(): a step goal that starts a little above the person's own recent days and climbs 500 a week when it is
   met on 5 of 7 days, up to 10,000 (8,000 from age 60), where the benefit levels off. It eases back only when the
   goal is far out of reach. Days with no step reading are unknown, never zero.
   budget(): the week's cardio minutes (Monday to Sunday) against the weekly target: on track, behind, met, and
   what a day it would take to catch up by Sunday.
   trend(): the last two weeks against two weeks about two months ago, for cardio fitness and resting heart rate.
   mvdReason(): a rough night or a strained body: offer a minimum viable day, never switch on its own.
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  function ex(exercise, reps, mode, sets) { return { exercise: exercise, reps: reps, sets: sets || 3, mode: mode || 'total' }; }
  var B = 'bodyweight', H = 'perHand';
  var PROGRAMS = {
    weights: {
      push: [ex('Bench press', 8), ex('Overhead press', 8), ex('Incline dumbbell press', 10, H), ex('Lateral raise', 12, H), ex('Triceps pushdown', 12)],
      pull: [ex('Bent-over row', 8), ex('Lat pulldown', 10), ex('Seated cable row', 10), ex('Face pull', 15), ex('Dumbbell curl', 12, H)],
      legs: [ex('Back squat', 8), ex('Romanian deadlift', 8), ex('Leg press', 10), ex('Walking lunge', 10, H), ex('Calf raise', 12)],
      full: [ex('Goblet squat', 10), ex('Dumbbell bench press', 10, H), ex('One-arm dumbbell row', 10, H), ex('Romanian deadlift', 8), ex('Overhead press', 8)]
    },
    bodyweight: {
      push: [ex('Push-up', 10, B), ex('Pike push-up', 8, B), ex('Chair dip', 10, B), ex('Diamond push-up', 8, B)],
      pull: [ex('Inverted row', 10, B), ex('Pull-up', 5, B), ex('Superman', 12, B), ex('Reverse snow angel', 12, B)],
      legs: [ex('Bodyweight squat', 15, B), ex('Reverse lunge', 10, B), ex('Glute bridge', 15, B), ex('Step-up', 10, B), ex('Single-leg calf raise', 12, B)],
      full: [ex('Bodyweight squat', 15, B), ex('Push-up', 10, B), ex('Inverted row', 10, B), ex('Reverse lunge', 10, B), ex('Glute bridge', 15, B)]
    }
  };
  var NAMES = { push: 'Push', pull: 'Pull', legs: 'Legs', full: 'Full body' };
  var WHAT = { push: 'Chest, shoulders and triceps', pull: 'Back and biceps', legs: 'Legs and glutes', full: 'A bit of everything' };
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  // Which split a strength entry belongs to, by its exercise name. Full body exercises count toward their own split.
  var SPLIT_OF = {};
  ['weights', 'bodyweight'].forEach(function (eq) { ['push', 'pull', 'legs'].forEach(function (k) { PROGRAMS[eq][k].forEach(function (x) { SPLIT_OF[norm(x.exercise)] = k; }); }); });
  SPLIT_OF['goblet squat'] = 'legs'; SPLIT_OF['dumbbell bench press'] = 'push'; SPLIT_OF['one-arm dumbbell row'] = 'pull';
  /* The places a workout works hard, of the three the morning check-in asks about: back, legs, arms. By words in its
     name, so exercises the person typed count too. A walk is left out: an easy one is fine on sore legs. */
  var SPLIT_USES = { push: ['arms'], pull: ['back', 'arms'], legs: ['legs', 'back'] };
  function uses(e) {
    var n = norm(e.exercise || e.activity), out = [];
    if (!e.exercise) {
      if (/\b(row|rowing|rower|swim|swimming)\b/.test(n)) out.push('back', 'arms');
      if (/\b(run|running|jog|jogging|hike|hiking|ruck|rucking|bike|biking|cycle|cycling|ride|stairs?|elliptical|spin|row|rowing|rower|ski|skiing)\b/.test(n)) out.push('legs');
      return out;
    }
    var legs = /squat|lunge|\bleg\b|calf|step-?up|glute|hip thrust|deadlift/.test(n);
    if (legs) out.push('legs');
    if (/deadlift|good morning|back squat|\brows?\b|pull-?ups?|chin-?ups?|pulldown|superman|back extension|snow angel/.test(n)) out.push('back');
    if (!legs && n !== 'superman' && /press|push|pull|curl|dip|raise|fly|triceps?|biceps?|\brows?\b|chin-?up|snow angel/.test(n)) out.push('arms');
    return out;
  }
  // The sore places (from the check-in's soreAt) that a workout would use.
  function soreHits(e, soreAt) {
    var at = (soreAt || []).map(norm);
    return uses(e).filter(function (k) { return at.indexOf(k) >= 0; });
  }
  // strength: strength entries (any order). The split done longest ago (or never) is next; ties go push, pull, legs.
  // A split that works a sore place waits, unless all three do.
  function nextSplit(strength, soreAt) {
    var last = { push: '', pull: '', legs: '' }, at = (soreAt || []).map(norm);
    var hit = function (k) { return SPLIT_USES[k].some(function (x) { return at.indexOf(x) >= 0; }); };
    (strength || []).forEach(function (e) { var k = SPLIT_OF[norm(e.exercise)]; if (k && e.day > last[k]) last[k] = e.day; });
    return ['push', 'pull', 'legs'].sort(function (a, b) { return hit(a) - hit(b) || (last[a] < last[b] ? -1 : last[a] > last[b] ? 1 : 0); })[0];
  }
  function lastDone(strength, split) {
    var d = ''; (strength || []).forEach(function (e) { if (SPLIT_OF[norm(e.exercise)] === split && e.day > d) d = e.day; }); return d || null;
  }

  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(d, n) { if (root.LumenScore) return root.LumenScore.addDays(d, n); var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function between(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function r500(v) { return Math.round(v / 500) * 500; }

  /* steps(d): the day's steps or null. prev: { goal, at } from last time, or null. age: years or null. */
  var MIN_GOAL = 4000;
  function stepCap(age) { return age >= 60 ? 8000 : 10000; }
  function stepGoal(steps, today, prev, age) {
    var cap = stepCap(age), past = [];
    for (var i = 1; i <= 14; i++) { var d = addDays(today, -i), v = steps(d); if (v !== null && v !== undefined && isFinite(v)) past.push({ d: d, v: v }); }
    if (past.length < 7) return prev && prev.goal ? { goal: prev.goal, at: prev.at, why: 'wait', n: past.length } : { goal: null, why: 'wait', n: past.length };
    var med = median(past.map(function (p) { return p.v; })), clamp = function (g) { return Math.max(MIN_GOAL, Math.min(cap, g)); };
    if (!prev || !prev.goal) return { goal: clamp(r500(med + 1000)), at: today, why: 'start', med: Math.round(med) };
    if (between(prev.at, today) < 7) return { goal: Math.min(prev.goal, cap), at: prev.at, why: 'hold', med: Math.round(med) };
    var week = past.filter(function (p) { return between(p.d, today) <= 7; }), hits = week.filter(function (p) { return p.v >= prev.goal; }).length;
    if (prev.goal >= cap) return { goal: cap, at: today, why: 'cap', hits: hits, of: week.length, med: Math.round(med) };
    if (hits >= 5) return { goal: clamp(prev.goal + 500), at: today, why: 'up', hits: hits, of: week.length, med: Math.round(med) };
    if (hits <= 1 && med < prev.goal - 2000) return { goal: clamp(r500(med + 1000)), at: today, why: 'ease', hits: hits, of: week.length, med: Math.round(med) };
    return { goal: prev.goal, at: today, why: 'hold', hits: hits, of: week.length, med: Math.round(med) };
  }

  /* mins: cardio minutes for each day Monday..today (index 0 = Monday); today's minutes so far are the last one.
     goal: weekly minutes. */
  function budget(mins, goal) {
    var idx = mins.length - 1, done = mins.reduce(function (a, b) { return a + (b || 0); }, 0), before = done - (mins[idx] || 0);
    var out = { done: Math.round(done), goal: goal, left: Math.max(0, Math.round(goal - done)), daysLeft: 7 - idx, dayIdx: idx };
    out.expected = Math.round(goal * idx / 7); // by the end of yesterday
    if (done >= goal) { out.status = 'met'; return out; }
    out.perDay = Math.ceil(out.left / out.daysLeft / 5) * 5;
    // Behind: more than a day's share short of where yesterday should have ended.
    out.status = idx >= 1 && before < out.expected - goal / 7 ? 'behind' : 'on';
    out.short = Math.max(0, Math.round(out.expected - before));
    out.realistic = out.perDay <= 60;
    return out;
  }

  // series: [{d, v}] oldest first, up to about 100 days. better: 1 if higher is better, -1 if lower.
  function trend(series, today, better) {
    var now = series.filter(function (p) { return between(p.d, today) < 14; }).map(function (p) { return p.v; });
    var then = series.filter(function (p) { var g = between(p.d, today); return g >= 56 && g < 84; }).map(function (p) { return p.v; });
    if (now.length < 5 || then.length < 5) return null;
    var a = median(now), b = median(then), x = a - b;
    return { now: a, then: b, change: x, dir: Math.abs(x) < Math.abs(b) * 0.015 ? 'flat' : (x > 0) === (better > 0) ? 'better' : 'worse' };
  }

  /* x: { readiness, sleepSec, illness (bool), energy (1-5 morning answer) }. A reason to offer a minimum viable day, or null. */
  // 40 is SC.READY.low (score.js), the line under which the night was clearly a rough one.
  function mvdReason(x) {
    if (x.illness) return { k: 'ill', text: 'Signs your body is fighting something', sub: 'A minimum viable day keeps you moving forward without adding strain.' };
    if (x.readiness !== null && x.readiness !== undefined && x.readiness < 40) return { k: 'ready', text: 'Readiness ' + x.readiness + ' this morning', sub: 'A minimum viable day keeps you going and lets you recover.' };
    if (x.sleepSec > 0 && x.sleepSec < 5.5 * 3600) { var m = Math.round(x.sleepSec / 60); return { k: 'sleep', text: 'Short night: ' + Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + m % 60 + 'm asleep', sub: 'A minimum viable day keeps you going without the strain.' }; }
    if (x.stress === 5) return { k: 'stress', text: 'Overwhelmed this morning', sub: 'A minimum viable day still counts, and it leaves you some room.' };
    if (x.energy === 1) return { k: 'energy', text: 'Running on empty this morning', sub: 'A minimum viable day still counts.' };
    return null;
  }

  var api = { PROGRAMS: PROGRAMS, NAMES: NAMES, WHAT: WHAT, nextSplit: nextSplit, uses: uses, soreHits: soreHits, lastDone: lastDone, stepGoal: stepGoal, stepCap: stepCap, budget: budget, trend: trend, mvdReason: mvdReason };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenMove = api;
})(this);

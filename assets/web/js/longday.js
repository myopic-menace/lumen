/* Lumen Longevity roadmap, one day at a time (docs/LONGEVITY-ROADMAP.md). The week's steps say how much; this says what
   today's share is, for the kind of day picked in the morning: Push, Normal or a minimum viable day.
   A Push day makes the session bigger or brings in the step that helps most, inside a limit for the week. Its reward is
   the work itself: the minutes score like any others, and a week that reaches the next size moves up early. Nothing is
   ever added for only picking Push. Low readings, illness and soreness come before the kind of day. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var LL = typeof module !== 'undefined' && module.exports ? require('./longlife.js') : root.LumenLongLife;
  var FIELD = { easy: 'mod', hard: 'vig', strength: 'str' }, WALK_PER_MIN = 110;
  function round5(v) { return Math.round(v / 5) * 5; }
  // How a week's minutes split into sessions: [how many, how long each]. Hard sessions also say how they are built.
  function sessions(k, ask) {
    var n;
    if (k === 'easy') { n = ask <= 105 ? 3 : ask <= 180 ? 4 : 5; return [n, Math.max(5, round5(ask / n))]; }
    if (k === 'strength') { n = ask > 60 ? 3 : 2; return [n, Math.max(5, round5(ask / n))]; }
    if (k === 'hard') { var h = rounds(ask); return [h[0], h[1] * h[2]]; }
    return [7, 0];
  }
  /* The same, for a whole week at once: five sessions at most (or as many as someone has set days), so two days stay spare. Sessions are joined where that
     makes the shortest one, and only when they can't grow any more do easy minutes go on after the others (plus). */
  var LONGEST = { easy: 75, strength: 45 };
  function split(steps, most) {
    most = most || 7 - LL.SPARE;
    var L = steps.filter(function (s) { return FIELD[s.k] && !s.paused; }).map(function (s) { var n = s.each || sessions(s.k, s.ask); return { k: s.k, ask: s.ask, n: n[0], len: n[1], plus: 0 }; }), sum = function () { return L.reduce(function (t, s) { return t + s.n; }, 0); };
    // Nothing under ten minutes, and never so rounded down that the week falls short.
    L.forEach(function (s) { if (!LONGEST[s.k] || s.ask < 10) return; var was = s.n; while (s.n > 1 && s.ask / s.n < 10) s.n--; if (was !== s.n || s.n * s.len < s.ask * 0.93) s.len = Math.ceil(s.ask / s.n / 5) * 5; });
    while (sum() > most) {
      var c = L.filter(function (s) { return LONGEST[s.k] && s.n > 1 && s.ask / (s.n - 1) <= LONGEST[s.k] + 2; }).sort(function (a, b) { return a.ask / (a.n - 1) - b.ask / (b.n - 1); })[0];
      if (!c) { c = L.filter(function (s) { return s.k === 'easy' && s.n > 1; })[0]; if (!c) break; c.n--; c.len = LONGEST.easy; var o = sum() - c.n; if (o > 0) c.plus = Math.min(30, round5((c.ask - c.n * c.len) / o)); continue; }
      c.n--; c.len = Math.min(Math.ceil(c.ask / c.n / 5) * 5, Math.max(LONGEST[c.k], round5(c.ask / c.n)));
    }
    return L;
  }
  // [times a week, rounds, minutes a round]
  function rounds(m) { return m < 12 ? [1, 2, 4] : m < 20 ? [1, 4, 4] : m < 28 ? [2, 3, 4] : m < 40 ? [2, 4, 4] : m < 54 ? [3, 4, 4] : m < 68 ? [3, 5, 4] : [3, 5, 5]; }

  /* x: { steps: this week's plan steps, later: steps waiting (plan.later), keep: { mod, str } what is already kept a week,
          done: { mod, vig, str } this week before today, today: { mod, vig, str, steps }, dow: 0 Monday to 6 Sunday,
          mode: 'push' | 'focus' | 'mvd' | 'rest' | null, base: { mod, vig, str } an average recent week,
          ill, care: '' or why (easing back from an injury or illness), low: '' or why, legs: sore legs, back: sore back, liftedYesterday, hardYesterday, trainedYesterday, pushes: Push days so far this week }
     Returns { k, min, kind, extra, second, add, why, room, pick } or null when no training step is left for today.
     kind: rest, small, normal, push, free (on pace, nothing needed today), done. */
  function today(x) {
    var o = share(x); if (o && picked && o.k === picked.k) o.pick = picked.why; picked = null; return o;
  }
  /* Which open session goes first. The plan's order, except that lifting wants a day off between: not the day after
     lifting while something else fits, and first when its days would otherwise run out and the week still fits everything. picked.why: space (lifting goes
     first to keep that room), apart (lifting waits a day), tight (two lifting days in a row, there is no other way). */
  var picked = null;
  /* Sessions spread over the days there are: the step that is furthest behind its own share of the week goes next. Before
     0.148 the first step always went first, so the second one was left for the weekend, where one missed day took all of it. */
  function due(o, left) { return (8 - left) / 7 - o.sofar / o.ask; }
  function order(open, x, left) {
    var s = open.filter(function (o) { return o.k === 'strength'; })[0], other = open.filter(function (o) { return o.k !== 'strength' && o.k !== 'hard'; })[0]; picked = null;
    if (!s) return open;
    if (x.liftedYesterday) { if (!other) { if (open.length === 1) picked = { k: 'strength', why: 'tight' }; return open; } picked = { k: other.k, why: 'apart' }; return [other].concat(open.filter(function (o) { return o !== other; })); }
    if (open[0] !== s && 2 * s.togo - 1 >= left && open.reduce(function (t, o) { return t + o.togo; }, 0) <= left && open[0].k !== 'hard') { picked = { k: 'strength', why: 'space' }; return [s].concat(open.filter(function (o) { return o !== s; })); }
    if (open[0] !== s && open[0].k !== 'hard' && s.togo > 0 && due(s, left) > due(open[0], left) + 1e-9) return [s].concat(open.filter(function (o) { return o !== s; }));
    return open;
  }
  function share(x) {
    var T = x.today || {}, D = x.done || {}, mode = x.mode || 'focus';
    if (x.ill || mode === 'rest') return { kind: 'rest', why: x.ill ? 'ill' : 'rest' };
    // open: days left this week that are not away, today included. life: what kind of week it is (longlife.js).
    var left = Math.max(1, x.open === undefined ? 7 - x.dow : x.open), held = x.care || x.low || '', life = x.life || '';
    var plans = split(x.steps || [], x.usual && x.usual.n), L = (x.steps || []).filter(function (s) { return FIELD[s.k] && !s.paused; }).map(function (s) {
      var f = FIELD[s.k], sp = plans.filter(function (y) { return y.k === s.k; })[0], ss = [sp.n, sp.len], sofar = (D[f] || 0) + (T[f] || 0), rest = Math.max(0, s.ask - sofar), did = (T[f] || 0) >= Math.min(10, ss[1] * 0.5);
      return { k: s.k, full: s.full ? sessions(s.k, s.full)[1] : undefined, ask: s.ask, len: ss[1], base: ss[1], rest: rest, togo: Math.ceil(rest / ss[1] - 0.2), did: did, plus: sp.plus, met: rest <= Math.max(s.ask * 0.05, Math.min(7, s.ask * 0.1)), sofar: sofar };
    });
    // A missed day is spread over the days that are left, never more than a quarter on top of a usual session. What still
    // does not fit is let go: reach says what the week can come to.
    var five = 7 - LL.SPARE - (x.days || 0), fit = Math.max(1, Math.min(five, x.usual && x.usual.today ? x.usual.left : left));
    L.forEach(function (s) { var most = Math.max(s.len, Math.min(s.len * 1.25, LONGEST[s.k] || s.len)); if (s.k !== 'hard' && s.togo > fit) { s.len = Math.max(5, s.len, Math.floor(Math.min(most, s.rest / fit) / 5) * 5); s.more = true; } s.reach = Math.min(s.ask, s.sofar + left * (s.k === 'hard' ? s.len : most)); });
    // Short and easy for a few days after an illness.
    if (x.soft) L.forEach(function (s) { s.len = Math.min(s.len, Math.max(10, round5(s.len * 0.65))); });
    var trained = L.some(function (s) { return s.did; }) || (T.mod || 0) + (T.vig || 0) + (T.str || 0) >= 20;
    // What the week may still hold: a fifth past the plan (or past an average recent week, when that is more).
    var ask = function (k, b) { var s = (x.steps || []).filter(function (y) { return y.k === k && !y.paused; })[0]; return Math.max(s ? s.ask : 0, (x.base || {})[b] || 0); };
    var planned = ask('easy', 'mod') + 2 * ask('hard', 'vig') + ask('strength', 'str'), sofar = function (o) { return (o.mod || 0) + 2 * (o.vig || 0) + (o.str || 0); };
    var due = L.reduce(function (t, s) { return t + (s.k === 'hard' ? 2 : 1) * s.rest; }, 0), cap = planned + Math.max(20, Math.min(75, planned * 0.2)), room = Math.max(0, cap - sofar(D) - sofar(T) - due);
    var open = L.filter(function (s) { return !s.met && !s.did; });
    // Hard work waits out a hard day before it, low readings, sore legs and a minimum day. An easy session stands in.
    var hard = open.filter(function (s) { return s.k === 'hard'; })[0], noHard = x.hardYesterday || x.soft || held || x.legs || mode === 'mvd' || life === 'away' || life === 'busy';
    if (noHard) open = open.filter(function (s) { return s !== hard; });
    // A sore back leaves lifting for another day.
    if (x.back) open = open.filter(function (s) { return s.k !== 'strength'; });
    // Coming back from an injury or illness: easy movement only, whatever the plan holds.
    if (x.care) open = open.filter(function (s) { return s.k === 'easy'; });
    open = order(open, x, left);
    // Away, the plan is a short session that needs no machines, and only if it suits the day.
    if (life === 'away') {
      if (trained) return { kind: 'done', life: life }; var a = x.room && !x.back && !(held && x.care) ? 'strength' : 'easy';
      return { k: a, min: a === 'easy' && !held ? 15 : 10, kind: 'small', why: held || 'away', life: life, optional: true };
    }
    if (mode === 'mvd' || held) {
      if (trained) return { kind: 'done', why: held }; if (five <= 0) return { kind: 'free', why: 'five' };
      var s0 = open[0] || (hard || x.care && L.some(function (s) { return !s.met; }) ? { k: 'easy', len: 20 } : null); if (!s0) return L.length && L.every(function (s) { return s.met; }) ? { kind: 'done' } : null;
      return { k: s0.k, min: Math.min(10, s0.len), kind: 'small', why: held || 'mvd', wanted: mode === 'push' ? 'push' : '', full: s0.len };
    }
    if (mode === 'push' && x.dow >= 0) {
      var full = (x.pushes || 0) >= 3 ? 'week' : room < 5 ? 'room' : '', plain = full && normal(); if (full) return plain && Object.assign(plain, { wanted: 'push', why: full });
      // The day a hard session belongs on. Its size stays what was earned.
      var p = hard && !noHard && !trained ? hard : open[0], o;
      if (p && !trained) {
        o = { k: p.k, min: p.len, kind: 'push' };
        if (p.k === 'hard') { var e = Math.min(15, round5(room)); if (e >= 5) o.add = { k: 'easy', min: e }; return o; }
        o.extra = Math.max(5, Math.min(20, round5(p.len * 0.5), Math.floor(room / 5) * 5)); o.min += o.extra;
        return o;
      }
      // Already trained, or nothing in the plan is left: one more useful thing, short.
      var q = open.filter(function (s) { return s.k !== 'hard'; })[0], k = q ? q.k : T.str > 0 || x.back ? 'easy' : 'strength';
      if (k === 'easy' && !q && x.legs) return { kind: 'done', wanted: 'push', why: 'legs' };
      return { k: k, min: Math.max(10, Math.min(q ? q.len : 20, 20, Math.floor(room / 5) * 5 || 10)), kind: 'push', second: true, extra: 0 };
    }
    return normal();
    function normal() {
      if (L.length && L.every(function (s) { return s.met; })) return { kind: 'done' };
      if (trained) return { kind: 'done' };
      // Someone who trains on certain days is left alone on the others, as long as the week still fits. When it doesn't, a short one is offered.
      if (x.usual && !x.usual.today && open.length) { var n = open.reduce(function (t, s) { return t + s.togo; }, 0); if (n <= x.usual.left) return { kind: 'free', why: 'usual', togo: n }; return { k: open[0].k, min: Math.min(10, open[0].len), kind: 'small', why: 'usual', full: open[0].len }; }
      // Five days of the week have been used: the other two stay spare, even when some of the five were short.
      if (five <= 0) return { kind: 'free', why: 'five' };
      if (!open.length) return hard ? { kind: 'free', why: x.hardYesterday ? 'hard' : 'sore' } : null;
      var sum = open.reduce(function (t, s) { return t + s.togo; }, 0);
      // Fewer sessions than days left, and a session yesterday: today can be free.
      if (LL.resting(x.trainedYesterday, sum, left)) return { kind: 'free', why: 'pace', togo: sum };
      var s = open[0]; // A last few minutes belong to this session, not to one of their own.
      var len = s.rest - s.len > 0 && s.rest - s.len < 10 && s.rest <= s.base * 1.25 ? round5(s.rest) : s.len;
      return { k: s.k, min: Math.max(Math.min(10, s.ask), Math.min(len, round5(s.rest) || 5)), kind: life === 'busy' ? 'small' : 'normal', why: life === 'busy' ? 'busy' : undefined, full: life === 'busy' ? s.full : undefined, spread: !!s.more, reach: s.reach < s.ask * 0.95 ? Math.floor(s.reach / 5) * 5 : null, ask: s.ask, add: plus(s) };
    }
    // In a week too full for five sessions, some easy minutes go on after the others.
    function plus(s) { var e = s.k === 'easy' || life === 'busy' ? null : L.filter(function (o) { return o.k === 'easy' && o.plus && !o.met; })[0]; return e ? { k: 'easy', min: e.plus } : undefined; }
  }
  /* Today's steps, so the week still averages its goal: a little more after short days, a little less after long ones, and
     never outside 90 to 115% of the goal. sum and n: steps on the days of this week before today that have a count,
     days spent unwell left out: being ill is not a debt to walk off. ill: today is one, so it never asks for more. */
  function stepsToday(ask, sum, n, dow, ill) {
    if (!(ask > 0)) return null; if (!n) return ask;
    var want = (7 * ask - sum / n * dow) / (7 - dow); return Math.round(Math.max(ask * 0.9, Math.min(ask * (ill ? 1 : 1.15), want)) / 100) * 100;
  }
  // Steps still to walk, in minutes of walking. Null when nothing counts them or the day is met.
  function walkLeft(ask, have) { return ask > 0 && have != null && have < ask * 0.97 ? Math.max(5, round5((ask - have) / WALK_PER_MIN)) : null; }
  var api = { today: today, split: split, sessions: sessions, rounds: rounds, walkLeft: walkLeft, stepsToday: stepsToday, FIELD: FIELD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongDay = api;
})(this);

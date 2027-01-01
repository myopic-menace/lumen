/* Lumen Longevity roadmap, goals as results (docs/LONGEVITY-ROADMAP.md; Everett's picks, Jan 1 2027). The step says what to
   do this week; the goal above it says what it is for, as a number the body shows: push-ups in one set, heart rate
   asleep, cardio fitness, hours asleep. A goal has two or three ways to get there, and the person picks the way.
   This file works out the goals, whether a result has moved, and the one short check worth doing next. Nothing here
   changes a score or reads the log. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var SC = node ? require('./score.js') : root.LumenScore, LG = node ? require('./longevity.js') : root.LumenLongevity, LP = node ? require('./longplan.js') : root.LumenPlan;
  function add(d, n) { return SC.addDays(d, n); }
  function gap(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function mean(a) { return a.length ? a.reduce(function (t, v) { return t + v; }, 0) / a.length : null; }
  function hm(h) { var m = Math.round(h * 12) * 5; return Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : ''); }
  function r1(v) { return Math.round(v * 10) / 10; }

  /* ---------- has a result moved ----------
     'up' is better, 'down' is worse, 'held' is neither, null is not enough to tell. Two checks at least 6 weeks apart, past
     their usual wobble: 2 push-ups or 8%, 1.5 mL/kg/min. */
  function tests(L, day, wob) {
    L = (L || []).filter(function (t) { return t.day <= day; }); var b = L[L.length - 1]; if (!b || gap(b.day, day) > 91) return null;
    var a = L.filter(function (t) { return gap(t.day, b.day) >= 42; }).pop(); if (!a || gap(a.day, b.day) > 183) return null;
    var d = b.v - a.v, w = wob(a.v); return d >= w ? 'up' : d <= -w ? 'down' : 'held';
  }
  /* The heart rate asleep over the last 4 weeks against 4 weeks two months earlier. Weeks of illness or travel, and the week
     after one, say nothing about training, so they are left out and never add up to "8 weeks without change". */
  function pulse(weeks) {
    var W = weeks.filter(function (w, i) { var p = weeks[i - 1]; return w.bpm !== null && w.bpm !== undefined && !w.sick && !w.away && !(p && (p.sick || p.away)); }); if (W.length < 11) return null;
    var f = function (w) { return w.bpm; }, now = mean(W.slice(-4).map(f)), was = mean(W.slice(-12, -8).map(f)), d = now - was;
    return d <= -1.5 ? 'up' : d >= 1.5 ? 'down' : 'held';
  }
  /* x: { weeks, push: [{ v, day }], vo2: [{ v, day }] measured tests, day }. A fitness test speaks for cardio when there are two. */
  function moved(x) { return { strength: tests(x.push, x.day, function (v) { return Math.max(2, v * 0.08); }), cardio: tests(x.vo2, x.day, function () { return 1.5; }) || pulse(x.weeks) }; }

  /* ---------- the goals ---------- */
  var NAME = { push: 'Push-ups in one set', bpm: 'Heart rate asleep', vo2: 'Cardio fitness', h: 'Sleep a night', sd: 'Steady bedtime' }, UNIT = { push: 'push-ups', bpm: 'bpm', vo2: 'mL/kg/min', h: 'hours', sd: 'minutes' }, LESS = { bpm: 1, sd: 1 };
  /* Where an area's number is now, and which number that is. x: { who, r: an average recent week, step }.
     Cardio goes by the heart rate asleep, which every night measures, until it is close to its best; then by the fitness test. */
  function current(area, x) {
    var w = x.who, r = x.r || {};
    if (area === 'strength') return typeof w.push === 'number' ? { m: 'push', v: w.push } : { m: 'push', v: null };
    if (area === 'sleep') return x.step && x.step.k === 'regular' ? { m: 'sd', v: r.sd } : { m: 'h', v: r.h };
    var v = w.vo2 || null; if (r.bpm && (SC.curve(r.bpm, SC.CURVES.hr) < 80 || !v)) return { m: 'bpm', v: r.bpm };
    return { m: 'vo2', v: v };
  }
  /* A goal small enough to reach and big enough to notice: about an eighth more push-ups in 4 weeks, 1 or 2 beats in 8,
     1 mL/kg/min in 13. Trials average about 3 beats and 5 mL/kg/min in 3 months, with more training than a first step asks. */
  function aim(c, mon, x) {
    var o = { m: c.m, from: null, to: null, start: mon, by: add(mon, 28) }; if (c.v === null || c.v === undefined) return o;
    var v = o.from = c.m === 'h' ? Math.round(c.v * 12) / 12 : c.m === 'sd' ? 5 * Math.round(c.v / 5) : c.m === 'vo2' ? r1(c.v) : Math.round(c.v), top;
    if (c.m === 'push') { top = LG.pushFor(100, x.who.age, x.who.sex) || v + 2; o.to = v >= top ? v : Math.min(top, v + Math.max(2, Math.min(5, Math.round(v * 0.125)))); }
    else if (c.m === 'bpm') { o.to = Math.max(47, v - (v >= 56 ? 2 : 1)); if (v <= 47) o.to = v; o.by = add(mon, 56); }
    else if (c.m === 'vo2') { o.to = r1(v + 1); o.by = add(mon, 91); }
    else { var g = x.step ? LP.goalIn(x.step, x.who, 4) : v; o.to = c.m === 'h' ? Math.max(v, Math.round(g * 12) / 12) : Math.min(v, 5 * Math.round(g / 5)); }
    return o;
  }
  function reached(a, v) { return a.to !== null && v !== null && v !== undefined && (a.m === 'bpm' ? Math.round(v) <= a.to : a.m === 'sd' ? v <= a.to * 1.05 : a.m === 'h' ? v >= a.to - 0.05 : v >= a.to - 1e-6); }
  /* The goals for the week starting `mon`. was: last time's, by area. A goal stays put until its day comes, it is reached and
     a new week starts, or the number it is about changes. last says how the one before it ended. */
  function aims(was, areas, x, mon) {
    var o = {}; areas.forEach(function (s) {
      var y = { who: x.who, r: x.r, step: s }, c = current(s.area, y), a = (was || {})[s.area], known = c.v !== null && c.v !== undefined;
      if (a && a.m === c.m && (a.from !== null || !known) && (a.start >= mon || mon < a.by && !reached(a, c.v))) { o[s.area] = a; return; }
      var n = aim(c, mon, y); if (a && a.m === c.m && a.from !== null && known) n.last = reached(a, c.v) ? 'won' : Math.abs(a.to - a.from) > 0 && (c.v - a.from) / (a.to - a.from) < 0.25 ? 'flat' : 'part';
      o[s.area] = n;
    });
    return o;
  }
  function say(a) {
    if (a.from === null) return a.m === 'push' ? 'Find your number: push-ups in one set' : a.m === 'vo2' ? 'Find your number: a fitness test' : 'Your number comes from your ring';
    var f = a.m === 'h' ? hm(a.from) : String(a.from), t = a.m === 'h' ? hm(a.to) : String(a.to);
    if (a.from === a.to) return a.m === 'push' ? 'Keep ' + f + ' push-ups' : a.m === 'bpm' ? 'Keep your heart rate asleep at ' + f : a.m === 'h' ? 'Keep sleeping ' + f : a.m === 'sd' ? 'Keep bedtime within ' + f + ' minutes' : 'Keep your fitness at ' + f;
    return a.m === 'push' ? 'Push-ups from ' + f + ' to ' + t : a.m === 'bpm' ? 'Heart rate asleep from ' + f + ' to ' + t : a.m === 'vo2' ? 'Cardio fitness from ' + f + ' to ' + t : a.m === 'h' ? 'Sleep from ' + f + ' to ' + t : 'Bedtime within ' + t + ' minutes, from ' + f;
  }
  var WAYS = { gym: 'Weights', home: 'Push-ups and squats at home', work: 'Heavy work: digging, hauling, carrying', easy: 'Easy cardio', hard: 'Hard minutes', steps: 'More steps', longer: 'A little more sleep', regular: 'A steadier bedtime' };
  /* What the page shows, in the plan's order. aims: from aims(); x as above. One line of note at most. */
  function goals(steps, A, x) {
    return steps.filter(function (s) { return A[s.area]; }).map(function (s) {
      var a = A[s.area], c = current(s.area, { who: x.who, r: x.r, step: s }), ok = c.m === a.m && c.v !== null && c.v !== undefined, v = !ok ? null : a.m === 'h' ? Math.round(c.v * 12) / 12 : a.m === 'vo2' ? r1(c.v) : Math.round(c.v), won = ok && a.from !== a.to && reached(a, c.v), way = s.way || s.k;
      return { area: s.area, name: NAME[a.m], words: say(a), m: a.m, from: a.from, to: a.to, now: v, unit: UNIT[a.m], less: !!LESS[a.m], by: a.by, state: a.from === null ? 'unknown' : won ? 'reached' : a.last === 'flat' ? 'flat' : a.start === x.mon ? 'new' : 'going',
        note: won ? 'Reached. The next one comes on Monday.' : a.last === 'won' ? 'You reached the last one.' : s.sw ? 'The number had not moved in 8 weeks, so this is a different way.' : '',
        way: way, ways: (s.ways || [way]).map(function (k) { return { k: k, name: WAYS[k], on: k === way }; }), step: s.k };
    });
  }

  /* ---------- one short check at a time ----------
     x: { today, size: what the size still misses, about: age or sex missing, mile: the last timed mile or fitness test day,
          canMile, push: last day, bp: days with a reading in the last 30, needBp, needWaist, safe: the two questions are due,
          done: the last day any of these was done, off: sick, hurt or a rest day }
     Missing numbers come first, the one that says most first, then the ones due again: push-ups after 4 weeks, the mile after
     13. Never two in a day, and nothing that takes effort while sick, hurt or resting. Returns { k, title, say, time, act, id }. */
  var MILE = 91, PUSH = 28;
  function check(x) {
    var old = function (d, n) { return d && gap(d, x.today) >= n; }, L = [], mile = { k: 'mile', title: 'Walk a timed mile', time: '20 minutes', act: 'bmile', id: '', hard: 1 }, push = { k: 'push', title: 'Push-ups in one set', time: '2 minutes', act: 'mroadfit', id: 'push', hard: 1 };
    if (x.about) L.push({ k: 'about', title: 'Add your age and sex', say: 'Fitness and strength are judged against people like you.', time: '1 minute', act: 'mroadabout', id: '' });
    else if (x.size) L.push({ k: 'size', title: 'Add your ' + x.size, say: 'Lumen needs it to estimate your cardio fitness.', time: '1 minute', act: x.size === 'weight' ? 'mwhgo' : 'mwhopen', id: x.size === 'weight' ? 'kg' : 'weight' });
    if (x.safe) L.push({ k: 'safe', title: 'Two questions before hard training', say: 'About your heart and any symptoms. Yes to either means a doctor first.', time: '1 minute', act: 'mroadset', id: '' });
    if (!x.mile && x.canMile) L.push(Object.assign({ say: 'It replaces a guess at your cardio fitness, the biggest part of your score.' }, mile));
    if (!x.push) L.push(Object.assign({ say: 'Your strength counts once it has a number.' }, push));
    if (x.needBp) L.push({ k: 'bp', title: x.bp ? 'Blood pressure on ' + (x.bp >= 2 ? 'one more day' : 'two more days') : 'Measure your blood pressure', say: x.bp ? 'It counts after 3 days of readings.' : 'It counts after 3 days of readings. A pharmacy cuff works too.', time: '5 minutes', act: 'mwhgo', id: 'bp' });
    if (x.needWaist) L.push({ k: 'waist', title: 'Measure your waist', say: 'Halfway between your lowest rib and the top of your hip.', time: '1 minute', act: 'mwhopen', id: 'weight' });
    if (old(x.mile, MILE) && x.canMile) L.push(Object.assign({ say: 'Your last one is 3 months old. See what changed.' }, mile));
    if (old(x.push, PUSH)) L.push(Object.assign({ say: 'A month has passed. See what changed.' }, push));
    var c = L.filter(function (c) { return !(c.hard && x.off) && !(x.done === x.today && !/^(about|size|safe)$/.test(c.k)); })[0]; if (!c) return null;
    c = Object.assign({}, c); delete c.hard; return c;
  }
  var api = { moved: moved, pulse: pulse, current: current, aims: aims, goals: goals, say: say, check: check, WAYS: WAYS, NAME: NAME };
  if (node) module.exports = api; else root.LumenLongGoal = api;
})(this);

/* Lumen gym plan (docs/PROGRESSION.md): which workout each weekday holds, where the weights start, and how sets, reps and
   weights change from what was lifted and how it felt. It works everything out from the log each time, so an edit, a
   deletion or an Undo in the log is an edit to the plan. Weights are in kg. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var MV = node ? require('./movement.js') : root.LumenMove, LB = 0.45359237;
  var LOW = 8, START = 10, TOP = 12;       // reps a set: start in the middle, add up to the top, then add weight
  var SEED = 0.85;                          // of a best weight for 8 reps: leaves about 4 reps in reserve at 10
  var GAP = 14, LONG = 28, KEEP = 84;       // days off before the weight eases back, and how far back sessions count
  var FEEL = { easy: 6, ok: 8, hard: 9 };   // a set's answer on the 1 to 10 effort scale the log already has

  // jump: the usual step on that machine in lb. light: where the first tap on + starts when it is new, in lb. mark: the benchmark that sets its first weight.
  var MACHINES = {
    leg: { exercise: 'Leg press', jump: 10, light: 90, mark: 'Leg press · 8 reps' },
    chest: { exercise: 'Chest press', jump: 5, light: 40, mark: 'Chest press · 8 reps' },
    lat: { exercise: 'Lat pulldown', jump: 5, light: 50, mark: 'Lat pulldown · 8 reps' },
    row: { exercise: 'Seated row', jump: 5, light: 40, mark: 'Seated row · 8 reps' }, shoulder: { exercise: 'Shoulder press', jump: 5, light: 20 },
    curl: { exercise: 'Seated leg curl', jump: 5, light: 40 }, ext: { exercise: 'Leg extension', jump: 5, light: 40 }
  };
  // Two full body sessions in turn. The three benchmark lifts carry the plan; the other two change.
  var LIFTS = { A: ['leg', 'chest', 'lat', 'shoulder', 'curl'], B: ['leg', 'chest', 'row', 'ext', 'lat'] };
  var TELL = { A: ['shoulder', 'curl'], B: ['row', 'ext'] };

  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function days(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function dow(d) { return (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7; }
  function machine(name) { var k = Object.keys(MACHINES).filter(function (x) { return norm(MACHINES[x].exercise) === norm(name); })[0]; return k ? MACHINES[k] : null; }
  // What the stack can really be set to, near a weight, counting in steps from zero.
  function snap(kg, step) { return Math.max(step, Math.round(kg / step + 1e-6) * step); }
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function stepFor(name, us) { var m = machine(name); return us === false ? (m && m.jump > 5 ? 5 : 2.5) : (m ? m.jump : 5) * LB; }

  /* ---------- the week ---------- */
  // Monday, Wednesday and Friday lift; Tuesday and Thursday are easy cardio; the weekend is free.
  function kind(d) { return ['lift', 'easy', 'lift', 'easy', 'lift', 'free', 'free'][dow(d)]; }
  // Which session some logged lifts were, by the lifts only it has, or null.
  function told(entries) {
    var hit = function (s) { return (entries || []).some(function (e) { return !e.del && TELL[s].some(function (k) { return norm(MACHINES[k].exercise) === norm(e.exercise); }); }); };
    return hit('A') ? 'A' : hit('B') ? 'B' : null;
  }
  // The session done longest ago comes next, so a missed day never skips one.
  function which(strength, before) {
    var last = { A: '', B: '' };
    var by = {}; (strength || []).forEach(function (e) { if (!(before && e.day >= before)) (by[e.day] = by[e.day] || []).push(e); });
    Object.keys(by).forEach(function (d) { var s = told(by[d]); if (s && d > last[s]) last[s] = d; });
    return last.B < last.A ? 'B' : 'A';
  }
  // row: the seated row stands in for the lat pulldown, for someone who does that one instead.
  function list(s, row) { return LIFTS[s].map(function (k) { return row && k === 'lat' ? 'row' : k; }).filter(function (k, i, a) { return a.indexOf(k) === i; }).map(function (k) { return Object.assign({ k: k, mode: 'total', variant: '' }, MACHINES[k]); }); }
  /* The week that starts `mon`: three times lifting and two easy days, in turn, Monday to Friday. A day that goes by moves
     its session to the next day, the weekend included, and what no longer fits by Sunday is let go. Lifting never
     follows lifting. Saturday and Sunday are only listed when they hold a session. done(day): { str, mod } minutes in
     the log; open(day): false when that day can't be used (away, or put off); since: the day the plan was
     turned on, so nothing from before it was missed. */
  function week(mon, strength, today, done, open, since) {
    var out = [], next = which(strength, today), left = ['lift', 'easy', 'lift', 'easy', 'lift'], add = function (n) { var t = new Date(mon + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
    var did = function (d) { var g = done(d) || {}; return g.str >= 6 ? 'lift' : (g.mod || 0) + (g.vig || 0) >= 10 ? 'easy' : ''; }, was = did(add(-1)) === 'lift';
    for (var i = 0; i < 7; i++) {
      var d = add(i), got = d <= today ? did(d) : '', k = got, held = left.length > 0, early = since && d < since;
      // More left than days: an easy day is let go before a lifting one.
      while (d >= today && left.length > 7 - i && left.indexOf('easy') >= 0) left.splice(left.indexOf('easy'), 1);
      var due = d >= today && (!open || open(d)) ? left[0] === 'lift' && was ? left.indexOf('easy') > 0 ? 'easy' : '' : left[0] || '' : '';
      // A walk on a lifting day is this week's easy one. Today's lifting still stands until the day is over.
      if (got === 'easy' && due === 'lift') { got = ''; if (left.indexOf('easy') >= 0) left.splice(left.indexOf('easy'), 1); }
      if (!got && d >= today) k = due;
      if (early && !got) { left.shift(); if (i < 5) out.push({ d: d, kind: 'free', done: false, today: false, past: true }); was = false; continue; }
      if (left.indexOf(k) >= 0) left.splice(left.indexOf(k), 1); was = k === 'lift';
      if (i > 4 && (!k || !held)) continue;
      var o = { d: d, kind: k || (d < today ? kind(d) : 'free'), done: !!got, today: d === today, past: d < today }; if (d < today && !got) o.moved = true;
      if (o.kind === 'lift') {
        o.s = told((strength || []).filter(function (e) { return e.day === d; })) || (d < today ? null : next);
        if (d >= today) next = o.s === 'A' ? 'B' : 'A';
      }
      out.push(o);
    }
    return out;
  }

  /* ---------- one exercise, next time ---------- */
  function goalOf(s) { return s.goal > 0 ? s.goal : null; }
  function missed(s) { return goalOf(s) !== null && s.reps < s.goal; }
  // The weight a session really settled on: the heaviest set that was finished and not a struggle, else the lightest set.
  function worked(sets) {
    var good = sets.filter(function (s) { return s.feel !== 'hard' && !missed(s) && s.kg !== undefined; }), all = sets.filter(function (s) { return s.kg !== undefined; });
    if (good.length) return Math.max.apply(null, good.map(function (s) { return s.kg; }));
    return all.length ? Math.min.apply(null, all.map(function (s) { return s.kg; })) : undefined;
  }
  // How a session went, from its sets: easy, ok, hard or short (reps missed). Whole-workout effort fills in for sets nobody rated.
  function verdict(e) {
    var S = e.sets, n = S.length, by = function (f) { return S.filter(function (s) { return s.feel === f; }).length; }, rated = S.some(function (s) { return s.feel; });
    if (S.filter(missed).length * 2 >= n) return 'short';
    if (!rated) return e.effort >= 9 ? 'hard' : e.effort > 0 && e.effort <= 6 ? 'easy' : 'ok';
    if (S[n - 1].feel === 'hard' || by('hard') * 2 >= n) return 'hard';
    return S.some(missed) ? 'ok' : by('easy') * 2 >= n ? 'easy' : 'ok';
  }
  /* past: earlier sessions of this exercise, oldest first. o: { day, step (kg), sets (how many when it is new), best (kg for 8
     reps, from the fitness check), bestDay, calm: why to hold back today ('' | 'sore' | 'tired' | 'light'), reps (start) }.
     Returns { sets: [{ reps, kg? }], say, why }: say is new, up, reps, same, down or back. */
  function next(past, o) {
    var L = (past || []).filter(function (e) { return e.sets && e.sets.length && e.day <= o.day && days(e.day, o.day) <= KEEP; }), last = L[L.length - 1], step = o.step, body = o.body;
    var make = function (n, reps, kg, say, why) { return { sets: Array.apply(null, Array(n)).map(function () { var s = { reps: reps }; if (kg !== undefined && !body) s.kg = r3(kg); return s; }), say: say, why: why }; };
    if (!last) {
      var b = o.best > 0, seed = b ? snap(o.best * SEED, step) : undefined;
      return make(Math.max(1, (o.sets || 2) - (o.calm && o.sets !== 1 ? 1 : 0)), o.reps || START, b ? Math.min(seed, Math.max(step, o.best)) : undefined, 'new', b ? 'bench' : body ? 'first' : 'find');
    }
    var v = verdict(last), prev = L[L.length - 2], pv = prev ? verdict(prev) : '', kg = worked(last.sets), was = Math.round(last.sets.reduce(function (t, s) { return t + (goalOf(s) || s.reps); }, 0) / last.sets.length);
    var n = Math.max.apply(null, L.slice(-3).map(function (e) { return e.sets.length; })), off = days(last.day, o.day), lighter = function (share) { return kg === undefined ? undefined : Math.max(step, Math.min(kg - step, snap(kg * share, step))); };
    // Sets come from the last three sessions, so one short day does not shrink the plan for good.
    // The first four sessions stay at two sets; then a third is added when the last one was not a struggle.
    var room = o.grow && n < 3 && L.length >= 4 && v !== 'hard' && v !== 'short' && !o.calm && off <= GAP, res;
    if (last.hurt) res = make(Math.min(n, 2), body ? Math.max(3, Math.round(was * 0.7)) : START, lighter(0.7), 'back', 'hurt');
    else if (off > GAP) res = make(Math.max(1, n - (n > 2 ? 1 : 0)), body ? Math.max(3, Math.round(was * 0.75)) : START, lighter(off > LONG ? 0.8 : 0.9), 'back', 'gap');
    else if (off === 0) res = make(n, was, kg, 'same', 'today');
    else if (o.calm) res = make(n > 1 ? n - 1 : 1, was, kg, 'same', o.calm);
    else if (v === 'short') res = pv === 'short' || pv === 'hard' ? make(n, body ? Math.max(3, was - 2) : was, lighter(0.9), 'down', 'short2') : make(n, was, kg, 'same', 'short');
    else if (v === 'hard') res = pv === 'hard' || pv === 'short' ? make(n, body ? Math.max(3, was - 2) : was, lighter(0.9), 'down', 'hard2') : make(n, was, kg, 'same', 'hard');
    else if (body) res = room ? make(3, was, undefined, 'reps', 'set') : make(n, was + (v === 'easy' ? 2 : 1), undefined, 'reps', v);
    else if (kg === undefined) res = make(n, was, undefined, 'same', 'find');
    else if (v === 'easy') { var big = last.sets.every(function (s) { return s.feel === 'easy'; }) && kg >= step * 10 ? 2 : 1; res = make(n, Math.max(LOW, Math.min(was, TOP)), kg + step * big, 'up', 'easy'); }
    else if (room) res = make(3, was, kg, 'reps', 'set');
    else if (was >= TOP) res = make(n, LOW, kg + step, 'up', 'top');
    else res = make(n, Math.max(LOW, was + 1), kg, 'reps', 'ok');
    // Sets someone set up themselves, such as a lighter one to warm up, keep their shape: each moves by the same amount.
    var own = !last.sets.some(goalOf) && last.sets.some(function (s) { return s.reps !== last.sets[0].reps || s.kg !== last.sets[0].kg; });
    if (own) {
      var up = res.sets[0].kg === undefined || kg === undefined ? 0 : res.sets[0].kg - kg, more = res.say === 'up' ? 0 : res.sets[0].reps - was;
      res.sets = res.sets.map(function (x, i) { var s = last.sets[Math.min(i, last.sets.length - 1)]; var q = { reps: Math.max(1, s.reps + more) }; if (s.kg !== undefined && !body) q.kg = r3(Math.max(Math.min(step, s.kg), s.kg + up)); return q; });
    }
    return res;
  }

  /* ---------- inside a session ----------
     After a set is rated, what the next set of the same exercise should be. set: the one just done, cur: the next as planned. */
  function adjust(set, cur, step, fresh) {
    var o = { reps: cur.reps }; if (cur.kg !== undefined) o.kg = cur.kg;
    if (set.kg === undefined) { if (set.feel === 'easy') o.reps = cur.reps + 2; else if (set.feel === 'hard' || missed(set)) o.reps = Math.max(3, Math.min(cur.reps, set.reps) - 2); return o; }
    if (set.feel === 'easy') o.kg = r3(set.kg + step * (fresh && set.kg >= step * 5 ? 2 : 1));
    else if (set.feel === 'hard' || missed(set)) o.kg = r3(Math.max(step, set.kg - step));
    else o.kg = set.kg;
    return o;
  }
  // A session's sets on the log's 1 to 10 effort scale, or undefined when none was rated. An unrated set beside a rated one was fine.
  function effort(sets) { return sets.some(function (s) { return FEEL[s.feel]; }) ? Math.round(sets.reduce(function (t, s) { return t + (FEEL[s.feel] || FEEL.ok); }, 0) / sets.length) : undefined; }

  /* ---------- the easy days ----------
     past: earlier cardio on the plan's easy days, { min, effort }, oldest first. Two fine ones in a row add 5 minutes. One
     short day, such as a busy week's ten minutes, does not take the minutes before it away; two in a row do. */
  function easyMin(past, calm) {
    var last = past[past.length - 1], prev = past[past.length - 2]; if (!last) return calm ? 15 : 20;
    var had = prev && !(last.effort >= 7) && !(prev.effort >= 7) ? Math.max(last.min, prev.min) : last.min, m = Math.round(Math.max(15, Math.min(45, had)) / 5) * 5;
    if (calm) m = Math.min(m, 20);
    else if (last.effort >= 7) m -= 5;
    else if (last.effort > 0 && last.effort <= 3 || prev && !(prev.effort >= 7) && prev.min >= m - 2 && last.min >= m - 2) m += 5;
    return Math.max(15, Math.min(45, m));
  }

  var api = { MACHINES: MACHINES, LIFTS: LIFTS, FEEL: FEEL, kind: kind, which: which, told: told, list: list, week: week, next: next, adjust: adjust, effort: effort, easyMin: easyMin, verdict: verdict, stepFor: stepFor, snap: snap, machine: machine, dow: dow };
  if (node) module.exports = api; else root.LumenGym = api;
})(this);

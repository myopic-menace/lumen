/* Lumen Longevity roadmap, the planning rules (docs/LONGEVITY-ROADMAP.md). Works out, from where a person is now, which few
   steps would raise the Longevity score most for the effort, how big each one should be this week, and what following
   them is likely to do. It reads the score's own curves (score.js CURVES, longevity.js percentile), so it can never
   promise points the score would not give.

   A person is a list of weeks, newest last. A week:
     { sd, h, dsd, eff, on, bpm, mod, vig, str, steps, sick, away }
     sd: spread of the middle of the night, minutes; h: hours asleep; dsd: spread of length, minutes; eff: percent;
     on: hour asleep (24.5 is 12:30 AM); bpm: average heart rate asleep; mod, vig, str: minutes in the week;
     steps: a day, or null when nothing counts them; sick, away: the week does not count for or against;
     min: days picked as a minimum viable day; sore: days with real soreness. Night fields are null in a week with too few nights.
   P.free: days of this week not ill, away or planned away. free, quiet and home are explained in longfeed.js.
   who: { age, sex, push (the newest push-ups in one set, null when never counted), vo2 (measured, mL/kg/min) , vo2wk (weeks since that test), guess (Lumen's
   estimate at sea level when there is no test; without either, fitness is left out), timed (the estimate comes from a timed mile), risk (the factor from risks.js), noSize: 'height', 'weight' or both when the estimate only
   waits for those, okHard: true | false | null, labFx (longlabs.js) }.
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var SC = node ? require('./score.js') : root.LumenScore, LG = node ? require('./longevity.js') : root.LumenLongevity, PK = node ? require('./longpick.js') : root.LumenLongPick, LL = node ? require('./longlife.js') : root.LumenLongLife;
  var C = SC.CURVES, cv = SC.curve, FIT = LG.FIT, LW = LG.W, SPAN = 13;
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function avg(a) { return a.length ? a.reduce(function (t, v) { return t + v; }, 0) / a.length : null; }
  function known(a) { return a.filter(function (v) { return v !== null && v !== undefined; }); }

  /* ---------- the score, from weeks instead of days (checked against LG.score in the tests) ---------- */
  function sleepPts(W) {
    W = W.filter(function (w) { return w.h !== null && w.h !== undefined; }); if (W.length < 4) return null;
    var f = function (k) { return avg(W.map(function (w) { return w[k]; })); }, h = f('h'), mid = SC.unwrap(W.map(function (w) { return (w.on + w.h / 2) * 60; })).map(function (m) { return m / 60; }), mm = avg(mid);
    // Spread inside each week plus the spread between weeks.
    var pool = function (k, m, c, u) { return Math.sqrt(avg(W.map(function (w, i) { var d = (m[i] - c) * u; return w[k] * w[k] + d * d; }))); };
    var sd = pool('sd', mid, mm, 60), dsd = pool('dsd', W.map(function (w) { return w.h; }), h, 60);
    var p = [cv(sd, C.spread), cv(h, C.dur), cv(dsd, C.steady), cv(f('eff'), C.eff)], w = SC.SPANW;
    return Math.min(Math.round((w[0] * p[0] + w[1] * p[1] + w[2] * p[2] + w[3] * p[3]) / 100), Math.round(Math.min(p[0], p[1]) + 25));
  }
  // Blank, like the app, when a week has neither steps nor training.
  function movePts(w, age) {
    if (w.steps == null && !(w.mod + w.vig + w.str > 0)) return null;
    var p = [[40, cv(w.mod + 2 * w.vig, C.aerobic)], [25, cv(w.str, C.strength)], [20, w.steps == null ? null : cv(w.steps * (age >= 60 ? 1.25 : 1), C.steps)], [15, cv(w.vig, C.hard)]].filter(function (x) { return x[1] !== null; });
    return Math.round(p.reduce(function (t, x) { return t + x[0] * x[1]; }, 0) / p.reduce(function (t, x) { return t + x[0]; }, 0));
  }
  function score(P) {
    var W = P.weeks.slice(-SPAN), who = P.who, bs = known(W.map(function (w) { return w.bpm; })).sort(function (a, b) { return a - b; });
    var bpm = bs.length >= 4 ? (bs[(bs.length - 1) >> 1] + bs[bs.length >> 1]) / 2 : null;
    var tested = who.vo2 > 0 && (who.vo2wk || 0) <= 52, v = tested ? who.vo2 : who.guess || null, pct = v ? LG.percentile(v, who.age, who.sex) : null;
    var mp = known(W.map(function (w) { return movePts(w, who.age); })), mv = mp.length >= 6 ? avg(mp) : null, sl = sleepPts(W);
    var push = typeof who.push === 'number' ? who.push : null;
    var parts = { fit: { w: !v || tested || who.timed ? LW.fit : LW.guess, s: pct === null ? null : cv(pct, FIT), v: v, pct: pct, tested: tested }, sleep: { w: LW.sleep, s: sl }, strength: { w: LW.strength, s: push === null ? null : LG.strength(push, who.age, who.sex), v: push }, move: { w: LW.move, s: mv }, bpm: { w: LW.hr, s: bpm === null ? null : cv(bpm, C.hr), v: bpm } };
    if (sl === null || mv === null || bpm === null) return { score: null, raw: null, parts: parts };
    var s = LG.blend(Object.keys(parts).map(function (k) { var p = parts[k]; return { w: p.w, score: k === 'move' ? Math.max(LG.MOVE_MIN, p.s) : p.s }; })) * (who.risk || 1), cap = '';
    if (['fit', 'sleep', 'strength'].some(function (k) { return parts[k].s !== null && parts[k].s < 50; }) && s > 80) { s = 80; cap = 'weak'; }
    if (!(tested && parts.fit.s !== null) && s > 90) { s = 90; cap = 'test'; }
    if (parts.strength.s === null && s > 95) { s = 95; cap = 'strength'; }
    return { score: Math.floor(s + 1e-6), raw: s, cap: cap, parts: parts };
  }

  /* ---------- how a body tends to answer training (for projections only, never for scoring) ----------
     A year of 450 minutes with hard work adds about 8 mL/kg/min to someone starting from nothing, most of it in the
     first months; trials average about 5 in 3 months (Milanovic et al., 2015). Each mL/kg/min goes with about 0.65
     beats less at rest (trials average 3.3 beats, Reimers et al., 2018). resp: 0.5 slow, 1 average, 1.3 quick.
     Daily steps build fitness too, more slowly: a quarter of their walking time counts like easy minutes (a judgment).
     Muscle work adds push-ups: up to about 10 in one set from nothing, most of it from the first hour a week, which is
     the low end of what beginners gain in 8 to 12 weeks (a judgment, kept low on purpose). */
  function capacity(w) { var walk = w.steps > 0 ? w.steps * 7 / 110 * 0.25 : 0; return 5.5 * (1 - Math.exp(-(w.mod + 2 * w.vig + walk) / 180)) + 4 * (1 - Math.exp(-w.vig / 40)); }
  function muscle(w) { return 10 * (1 - Math.exp(-w.str / 50)); }

  /* ---------- the ladders ---------- */
  // A step at its smallest size, still under half done this many weeks in a row, does not fit this life now: another way gets its place for REST weeks.
  var HARD_GATE = 120, GATE_WEEKS = 4, MISFIT = 4, REST = 8;
  function next(list, v) { for (var i = 0; i < list.length; i++) if (list[i] > v * 1.05 + 1) return list[i]; return null; }
  var AREA = { regular: 'sleep', longer: 'sleep', easy: 'cardio', hard: 'cardio', strength: 'strength', steps: 'cardio' };
  var TRACKS = {
    regular: { cost: 2, k: 'sd', now: function (r) { return r.sd; }, done: function (r) { return r.sd <= 20; }, to: function (r) { var L = [60, 45, 30, 20]; for (var i = 0; i < 4; i++) if (r.sd > L[i] * 1.12) return L[i]; return 20; }, hit: function (w, t) { return w.sd <= t * 1.12; } },
    longer: { cost: 3, k: 'h', now: function (r) { return r.h; }, done: function (r) { return r.h >= 7.2; }, to: function (r) { return Math.min(7.5, Math.round((r.h + 0.25) * 4) / 4); }, hit: function (w, t) { return w.h >= t - 0.09; } },
    easy: { cost: 0, k: 'mod', now: function (r) { return r.mod; }, done: function (r) { return r.mod + 2 * r.vig >= 440 || r.mod >= 295; }, to: function (r) { return Math.min(next([30, 60, 90, 120, 150, 180, 210, 240, 270, 300], r.mod) || 300, Math.max(30, Math.floor((r.mod + 32) / 10) * 10)); }, hit: function (w, t) { return w.mod >= t * 0.95; } },
    hard: { cost: 1.5, k: 'vig', now: function (r) { return r.vig; }, done: function (r) { return r.vig >= 72; }, to: function (r) { return next([8, 16, 24, 32, 48, 60, 75], r.vig) || 75; }, hit: function (w, t) { return w.vig >= t * 0.95; } },
    strength: { cost: 0.5, k: 'str', now: function (r) { return r.str; }, done: function (r) { return r.str >= 86; }, to: function (r) { return next([20, 40, 60, 75, 90], r.str) || 90; }, hit: function (w, t) { return w.str >= t * 0.95; } },
    steps: { cost: 0.5, k: 'steps', now: function (r) { return r.steps; }, done: function (r, who) { return r.steps == null || r.steps >= (who.age >= 60 ? 7700 : 9700); }, to: function (r, who) { return Math.min(who.age >= 60 ? 8000 : 10000, Math.ceil((r.steps + 400) / 1000) * 1000); }, hit: function (w, t) { return w.steps >= t * 0.97; } }
  };
  // Where a track could be in 12 weeks at its safe pace: used only to compare tracks fairly.
  var REACH = { regular: function (r) { return { sd: Math.max(20, Math.min(r.sd, r.sd > 60 ? 40 : 25)), dsd: Math.min(r.dsd, 35) }; }, longer: function (r) { return { h: Math.min(7.4, r.h + 0.75), on: r.on - Math.min(0.75, Math.max(0, 7.4 - r.h)) }; },
    easy: function (r) { return { mod: Math.min(300, r.mod + 150) }; }, hard: function (r) { return { vig: Math.min(75, r.vig + 40) }; }, strength: function (r) { return { str: Math.min(90, r.str + 60) }; }, steps: function (r, who) { return { steps: Math.min(who.age >= 60 ? 8000 : 10000, r.steps + 3000) }; } };

  function good(w) { return !w.sick && !w.away && w.any !== false; }
  // What the person does now: the last 4 weeks that count. After a long illness none do, and then the newest weeks with
  // any readings stand in, so the plan starts from where they are instead of stopping.
  function recent(P) {
    var W = P.weeks.filter(good).slice(-4), o = {}; if (!W.length) W = P.weeks.filter(function (w) { return w.any !== false; }).slice(-4); if (!W.length) return null;
    ['sd', 'h', 'dsd', 'eff', 'on', 'bpm', 'mod', 'vig', 'str', 'steps'].forEach(function (k) { o[k] = avg(known(W.map(function (w) { return w[k]; }))); });
    return o.h === null && o.steps === null && !(o.mod + o.vig + o.str > 0) ? null : o;
  }
  // The score in `wks` weeks if every week from here looked like r changed by ch, with the body answering at `resp`.
  function ahead(P, ch, wks, resp) {
    var r = recent(P), t = Object.assign({}, r, ch), gain = capacity(t) - capacity(r), lift = muscle(t) - muscle(r), W = P.weeks.slice(), who = Object.assign({}, P.who);
    for (var i = 1; i <= wks; i++) {
      var g = gain * resp * (1 - Math.exp(-i / 8)); W.push(Object.assign({}, t, { bpm: r.bpm === null ? null : Math.max(40, r.bpm - 0.65 * g) }));
      if (typeof who.push === 'number' && (i === wks || i % 4 === 0)) who.push = Math.max(0, P.who.push + lift * resp * (1 - Math.exp(-i / 8)));
      // Between tests the test result stands; the projection counts a retest at the end.
      if (P.who.vo2 && i === wks) { who.vo2 = P.who.vo2 + g; who.vo2wk = 0; }
      else if (P.who.guess) who.guess = P.who.guess + g;
    }
    return score({ who: who, weeks: W }).raw;
  }
  // A step under way has to be clearly done, not just touching the line, before it makes room for another.
  function soft(r, k) { var o = Object.assign({}, r), key = TRACKS[k].k; o[key] *= key === 'sd' ? 1.1 : 0.97; return o; }
  // Without a strength check the strength step is weighed as if they were average for their age; plan() shows no points for it.
  function gains(P, wks) {
    if (typeof P.who.push !== 'number' && LG.pushFor(40, P.who.age, P.who.sex) !== null) P = Object.assign({}, P, { who: Object.assign({}, P.who, { push: LG.pushFor(40, P.who.age, P.who.sex) }) });
    var r = recent(P), base = ahead(P, {}, wks, 1), out = {};
    Object.keys(TRACKS).forEach(function (k) { if (TRACKS[k].now(r) == null || TRACKS[k].done(soft(r, k), P.who)) return; var v = ahead(P, REACH[k](r, P.who), wks, 1); out[k] = v === null ? null : Math.max(0, v - base); });
    return out;
  }

  /* ---------- gates ---------- */
  function hardGate(P) {
    var W = P.weeks.slice(-GATE_WEEKS), n = W.filter(function (w) { return good(w) && w.mod + w.vig >= HARD_GATE * 0.95; }).length;
    var lab = !!(P.who.labFx && P.who.labFx.noHard);
    return { lab: lab, why: lab ? P.who.labFx.noHardWhy || 'hemoglobin' : '', ok: n >= GATE_WEEKS && P.who.okHard === true && !lab, weeks: n, need: GATE_WEEKS, ask: n >= GATE_WEEKS && P.who.okHard == null, no: P.who.okHard === false };
  }
  /* Which stage the numbers say, never the calendar. Each has a short list that has to be true to move on. */
  function stage(P) {
    var r = recent(P), s = score(P), g = hardGate(P); if (!r) return { i: 0, checks: [] };
    var a = P.who.age >= 60 ? 0.8 : 1;
    var S = [
      { name: 'Steady', sub: 'Habits that hold', checks: [['Bedtime within 45 minutes', r.sd <= 50], ['6h 30m asleep or more', r.h >= 6.45], ['90 easy minutes a week', r.mod + 2 * r.vig >= 86], ['Two short strength days', r.str >= 38]] },
      { name: 'Build', sub: 'A bigger engine', checks: [['Bedtime within 30 minutes', r.sd <= 33.6], ['7 hours asleep', r.h >= 6.95], ['200 easy minutes a week', r.mod + 2 * r.vig >= 195], ['60 minutes of strength', r.str >= 57]] },
      { name: 'Push', sub: 'Fitness near its best', checks: [['A fitness test in the last year', s.parts.fit.tested], ['60 hard minutes a week', r.vig >= 57 || g.no], ['90 minutes of strength', r.str >= 85], [P.who.age >= 60 ? '8,000 steps a day' : '10,000 steps a day', r.steps == null || r.steps >= 9500 * a]] },
      { name: 'Hold', sub: 'Keep it for years', checks: [] }];
    var i = 0; while (i < 3 && S[i].checks.filter(function (c) { return !c[1]; }).length === 0) i++;
    return { i: i, all: S, checks: S[i].checks };
  }

  /* ---------- the plan for this week ----------
     opt.slots: steps at once (1 to 3). noMoreBed: falling or staying asleep is the trouble, so more time in bed is held
     back. res: which way each area's result has moved (longgoal.js moved). way: the way picked for an area, { k, on: the day it was picked },
     strength ones being gym, home or work. gym: they lift already. mon: the week's Monday. light: the person asked for a lighter week, sized like the first one after an illness. size: less, same or more, chosen on Sunday. noSleep: the sleep program is running and sets the nights itself. prev: last week's plan, so steps stay put until they are done.
     Returns { mode, stage, steps, keep, once, later, ... }. */
  function plan(P, opt, prev) {
    opt = opt || {}; var slots = clamp(opt.slots || 2, 1, 3), who = P.who, n = P.weeks.length, last = P.weeks[n - 1], sc = score(P), r = recent(P), once = [];
    // Things to do once. They unlock parts of the score and never use up a step.
    if (!(who.age >= 18) || !who.sex) once.push({ k: 'about', why: 'fit' });
    else if (who.noSize) once.push({ k: 'size', what: who.noSize, why: 'fit' });
    var nights = known(P.weeks.slice(-SPAN).map(function (w) { return w.h; })).length, wks = n;
    if (nights < 4) once.push({ k: 'nights', have: nights * 7, need: 28 });
    if (wks < 6) once.push({ k: 'weeks', have: wks, need: 6 });
    var tested = who.vo2 > 0 && (who.vo2wk || 0) <= 52;
    if (!tested && who.okHard !== false && r && who.age) once.push({ k: 'test', how: r.mod + 2 * r.vig >= 120 && who.okHard === true ? 'run' : 'walk', redo: who.vo2 > 0 });
    if (!r) return { mode: 'wait', score: sc, once: once, steps: [], keep: [], later: [], stage: { i: 0, checks: [] } };
    var g = hardGate(P), st = stage(P);
    if (g.ask) once.push({ k: 'safe' });
    var sick = !!P.sickNow, ramp = LL.back(P.weeks) || (!!last && !!(last.sick || last.away) && !LL.minutes(last) ? { i: 0, n: 1, f: 0.6, off: 1, sick: !!last.sick } : null), back = sick ? null : ramp;
    var gn = gains(P, SPAN) , cands = [];
    Object.keys(TRACKS).forEach(function (k) {
      var T = TRACKS[k]; var under = !!(prev && prev.steps && prev.steps.some(function (s) { return s.k === k; }));
      if (T.now(r) == null || (T.done(r, who) && !(under && !T.done(soft(r, k), who))) || !(k in gn)) return;
      if (k === 'hard' && !g.ok) return;
      // More time in bed does not help someone who lies awake in it: the sleep program comes first.
      if (k === 'longer' && (r.eff !== null && r.eff < 80 || opt.noMoreBed)) return;
      if (opt.noSleep && AREA[k] === 'sleep') return;
      var to = T.to(r, who), mins = k === 'easy' ? to - r.mod : k === 'hard' ? (to - r.vig) * 2 : k === 'strength' ? to - r.str : k === 'steps' ? (to - r.steps) / 110 * 7 * 0.35 : 0;
      cands.push({ k: k, area: AREA[k], to: to, from: T.now(r), value: gn[k], gain: k === 'strength' && typeof who.push !== 'number' ? null : gn[k], cost: T.cost + mins / 30, rank: (gn[k] === null ? 1 : gn[k]) / Math.sqrt(1 + T.cost + mins / 30) });
    });
    // Which comes first: longpick.js weighs what each one is worth for health; the score only settles near ties. Steps
    // already under way keep their place unless something else is worth twice as much.
    var was = prev && prev.steps ? prev.steps : [], rest = {}, cap = capacity(r), str = typeof who.push === 'number' ? LG.strength(who.push, who.age, who.sex) : null;
    Object.keys(prev && prev.rest || {}).forEach(function (k) { if (prev.rest[k] > 1) rest[k] = prev.rest[k] - 1; });
    was.forEach(function (s) { if (s.low >= MISFIT) rest[s.k] = REST; });
    // No week for anything new: ill, just back, or after a busy one.
    var full = sick || !!back || !!last && last.quiet >= 4 && last.free >= 5;
    PK.habits({ who: { age: who.age, sex: who.sex, strong: str === null || (opt.res || {}).strength === 'down' ? 0 : clamp((str - 40) / 50, 0, 1), pct: sc.parts.fit.pct }, now: r, lean: (who.labFx && who.labFx.lean) || {}, by: (who.labFx && who.labFx.by) || {}, rest: rest, hold: was.length > 0 && full,
      was: was.map(function (s) { return s.k; }).filter(function (k) { return rest[k] !== REST; }),
      tracks: cands.map(function (c) { var to = Object.assign({}, r, REACH[c.k](r, who)); return { k: c.k, area: c.area, cost: c.cost, to: to, met: Math.max(0, capacity(to) - cap), gain: c.value }; })
    }).forEach(function (o) { var c = cands.filter(function (y) { return y.k === o.k; })[0]; ['rank', 'worth', 'tiny', 'kept', 'wait', 'rest', 'lab', 'say'].forEach(function (f) { c[f] = o[f]; }); });
    // Enough minutes with a weak result is not enough: strength under average for the age stays a step until the number says so.
    cands.forEach(function (c) { if (c.k === 'strength' && str !== null && str < 58 && c.tiny) { c.tiny = false; c.rank = Math.max(c.rank, c.kept ? 0.02 : 0.01); } });
    cands.sort(function (a, b) { return b.rank - a.rank; });
    var steps = [], areas = {}, res = opt.res || {}, enough = {};
    // Results decide (Everett, Jan 1 2027). Strength that is good for the age, or that holds at
    // a level above average, or grows with no training logged, asks for nothing more than what already keeps it.
    var sp = typeof who.push === 'number' ? LG.strength(who.push, who.age, who.sex) : null;
    if (sp !== null && res.strength !== 'down' && (sp >= 80 || sp >= 58 && res.strength || res.strength === 'up' && r.str < 10)) enough.strength = true;
    cands.forEach(function (c) { if (steps.length < slots && !areas[c.area] && !enough[c.area] && c.rank > 0 && !c.tiny && !c.wait) { areas[c.area] = 1; steps.push(way(c, cands, prev, opt, res, full)); } });
    // A way set aside comes back early only when there is nothing else to do.
    if (!steps.length && !(sick || back)) cands.forEach(function (c) { if (!steps.length && c.rest && !c.tiny && c.rank > 0) steps.push(way(c, cands, prev, opt, res, full)); });
    // Steps and easy cardio are mostly the same walking: both at once only when cardio is a habit already and nothing else is worth the place.
    cands.forEach(function (c) { if (steps.length && steps.length < slots && c.k === 'steps' && !(opt.way || {}).cardio && steps.every(function (s) { return s.k !== 'steps'; }) && r.mod + 2 * r.vig >= 90 && !c.tiny && !c.wait) { c.extra = areas.cardio; steps.push(c); } });
    steps.forEach(function (s) { size(P, s, prev, sick, back, sick || back ? 0 : opt.light ? 0.6 : opt.size === 'less' ? LESS : 0, sick || back ? '' : opt.size); settle(s, r, res, prev); if (!s.paused && s.share < 1 && s.ask === s.to) s.ask = fitted(s, s.share); });
    var on = steps.map(function (s) { return s.k; });
    // Good already: hold them, with the least that keeps them. Nothing here is new work.
    var keep = Object.keys(TRACKS).filter(function (k) { return on.indexOf(k) < 0 && (TRACKS[k].done(r, who) || TRACKS[k].now(r) > 0) && TRACKS[k].now(r) != null && !(k === 'hard' && r.vig < 4); }).map(function (k) { return { k: k, now: TRACKS[k].now(r), full: TRACKS[k].done(r, who) || !!enough[k], enough: !!enough[k] }; });
    // What comes after, in the order it would come. What barely matters is left out.
    var later = cands.filter(function (c) { return on.indexOf(c.k) < 0 && !enough[c.k] && !c.tiny && c.rank > 0; }).map(function (c) { return { k: c.k, to: c.to, gain: c.gain, say: c.say }; });
    if (!g.ok && !TRACKS.hard.done(r, who) && !g.no) later.push({ k: 'hard', locked: true, gate: g, gain: gn.hard });
    return { back: back, mode: sick ? 'rest' : back ? 'return' : (opt.light || opt.size === 'less') && steps.length ? 'light' : steps.length ? 'go' : 'hold', score: sc, now: r, stage: st, gate: g, steps: sick ? steps.map(function (s) { return Object.assign(s, s.area === 'sleep' ? {} : { paused: true }); }) : steps, keep: keep, once: once, later: later, rest: rest };
  }
  function prevStep(prev, k) { return prev && prev.steps && prev.steps.filter(function (x) { return x.k === k; })[0] || null; }
  /* ---------- which way to the same result ----------
     An area's best step is its usual way. The person can pick another (opt.way), and a result that has not moved after 8 weeks
     of the same way gets a different one instead of more minutes, but never in a week of illness, the one after, or after a busy one (hold), and never one set aside. sw: the Monday Lumen switched it; a pick made since then wins. */
  var STUCK = 8, LIFT = ['gym', 'home', 'work'];
  function way(best, cands, prev, opt, res, hold) {
    var area = best.area, old = prev && prev.steps && prev.steps.filter(function (x) { return (x.area || AREA[x.k]) === area; })[0] || null, pick = (opt.way || {})[area] || null, flat = res[area] === 'held' || res[area] === 'down';
    if (pick && old && old.sw && pick.on < old.sw) pick = null;
    var tired = !hold && old && (old.wk || 1) >= STUCK && flat && !(pick && old.since && pick.on > old.since), s = best, L = area === 'strength' ? LIFT : cands.filter(function (c) { return c.area === area && c.rank > 0; }).map(function (c) { return c.k; }).sort(function (a, b) { return Object.keys(TRACKS).indexOf(a) - Object.keys(TRACKS).indexOf(b); });
    var is = old && (old.way || old.k), want = pick && L.indexOf(pick.k) >= 0 ? pick.k : old && old.sw && L.indexOf(is) >= 0 ? is : null;
    if (area === 'strength') want = want || is || (opt.gym === false ? 'home' : 'gym');
    if (tired && area !== 'sleep') { var o = L.filter(function (k) { return k !== is && !cands.some(function (c) { return c.k === k && (c.wait || c.tiny); }); }); if (o.length) { want = o[area === 'strength' ? L.indexOf(is) % o.length : 0]; s.turn = true; } }
    if (area !== 'strength' && want) { var c = cands.filter(function (y) { return y.k === want; })[0]; if (c !== best) { c.turn = best.turn; s = c; } }
    if (area === 'strength') s.way = want;
    var same = old && (s.way || s.k) === is;
    s.ways = L; s.wk = same ? (old.wk || 1) : 0; s.sw = s.turn ? opt.mon || 'now' : same && old.sw || ''; s.since = same && old.since || opt.mon || '';
    return s;
  }
  // After its size is worked out: weeks that count are counted, and results can hold it where it is.
  function settle(s, r, res, prev) {
    if (!s.off && !/^(rest|return|light|resume)$/.test(s.state) && !(s.c !== null && s.c < 0.5)) s.wk++; // a way hardly done says nothing about whether it works
    if (s.paused || s.eased) return;
    var old = prevStep(prev, s.k), more = old && s.to > old.to;
    if (s.k === 'strength' && res.strength === 'up' && r.str >= 10) { var t = Math.max(15, Math.round(r.str / 5) * 5); if (t < s.to) { s.goal = s.ask = s.to = t; s.state = 'works'; } }
    else if (s.turn) { if (more) s.goal = s.ask = s.to = old.to; s.state = 'turn'; }
    else if (more && (s.wk > STUCK && (res[s.area] === 'held' || res[s.area] === 'down')) && s.area !== 'sleep') { s.goal = s.ask = s.to = old.to; s.state = 'flat'; }
  }

  /* ---------- how big a step is this week ----------
     Never met or missed: each week earns a credit, how much of its goal really happened, and the next goal follows the
     credit, the weeks before it and why a week fell short.
       95% or more      grow a little; more after a week well past the goal; every fourth week in a row stays put to settle
       85 to 95%        close: stay, or grow by half when the real number is rising; three in a row add the smallest amount
       50 to 85%        part way: one slip after good weeks changes nothing; otherwise move half way to what really happened
       under 50%        far: move most of the way there, less after good weeks, so the next goal can be met
     A week with a reason (small days, soreness, a short week of sleep) keeps its goal once. A week with illness, travel or no
     readings does not count, and training restarts at about 60% after one. Growth is capped by the person's own last four
     weeks. Hard minutes only move between fixed sizes, and need two full weeks in a row to grow. */
  var HARD = [8, 16, 24, 32, 48, 60, 75];
  var GROW = {
    easy: { q: 5, min: 20, inc: function (v) { return clamp(v * 0.12, 10, 20); }, jump: 32, body: 1, over: 1.08 },
    strength: { q: 5, min: 15, inc: function () { return 10; }, jump: 22, body: 1, over: 1.08 },
    steps: { q: 250, min: 2000, inc: function (v) { return v < 5000 ? 500 : 400; }, jump: 1500, over: 1.04 },
    regular: { q: 5, down: 1, max: 90, inc: function (v) { return v > 45 ? 10 : 5; }, over: 0.95 },
    longer: { q: 1 / 12, min: 5.5, inc: function () { return 1 / 6; }, jump: 0.42, plus: 0.1 },
    hard: { ladder: HARD, body: 1 }
  };
  // How much of a goal happened: 1 is all of it. Sleep loses a tenth for each 6 minutes short; bedtime by how much wider it was.
  function credit(k, w, to) {
    // Nights away say nothing about the bedtime at home, and days ill or away make a training week smaller.
    var v = AREA[k] !== 'sleep' ? w[TRACKS[k].k] : w.home === undefined ? w[TRACKS[k].k] : w.home ? w.home[TRACKS[k].k] : null; if (GROW[k].body) to *= LL.share(w.free);
    if (v === null || v === undefined || !(to > 0)) return null;
    return clamp(k === 'regular' ? 1 - (v - to) / to : k === 'longer' ? 1 - (to - v) : v / to, 0, 1.5);
  }
  // Why a training week fell short, when the week itself says so.
  function reason(k, w, r) { return GROW[k].body && w.ill >= 2 ? 'ill' : w.min >= 2 ? 'small' : GROW[k].body && w.quiet >= 4 && w.free >= 5 ? w.off >= 4 ? 'off' : 'busy' : GROW[k].body && w.sore >= 2 ? 'sore' : AREA[k] !== 'sleep' && w.h !== null && w.h !== undefined && r.h !== null && r.h - w.h > 0.6 ? 'sleep' : ''; }
  function top(k, who) { var o = who.age >= 60; return { easy: 300, strength: 90, steps: o ? 8000 : 10000, regular: 20, longer: 7.5, hard: 75 }[k]; }
  function snap(k, v, who) {
    var G = GROW[k], t = top(k, who); v = Math.round(v / G.q) * G.q;
    return G.down ? clamp(v, t, G.max) : clamp(v, G.min, t);
  }
  function grown(k, from, r, who, by) {
    var G = GROW[k], v = G.down ? from - by : from + by, now = TRACKS[k].now(r);
    // Never far past what the last four weeks really were, and never below the goal just met.
    if (!G.down && now !== null) v = Math.max(from, Math.min(v, now + G.jump));
    return snap(k, v, who);
  }
  // A share of the goal in sizes that make sense, for a week that can't hold all of it.
  function fitted(s, f) { var L = GROW[s.k].ladder; return f === 1 ? s.to : s.k === 'steps' ? Math.round(s.to * f / 500) * 500 : L ? L.filter(function (v, j) { return !j || v <= s.to * f; }).pop() : Math.max(Math.min(s.to, 10), Math.round(s.to * f / 5) * 5); }
  function size(P, s, prev, sick, back, light, pick) {
    var k = s.k, T = TRACKS[k], G = GROW[k], old = prev && prev.steps && prev.steps.filter(function (x) { return x.k === k; })[0], W = P.weeks.filter(good), w = P.weeks[P.weeks.length - 1], who = P.who, r = recent(P);
    s.off = !!old && !good(w); // last week was spent ill or away
    s.state = 'new'; s.run = 0; s.hist = []; s.c = null; s.why = ''; s.low = old ? old.low || 0 : 0;
    if (old) {
      s.to = old.to; s.hist = (old.hist || []).slice(-3); s.run = old.run || 0; s.state = 'hold';
      var c = !good(w) || old.eased ? null : credit(k, w, old.to);
      // A break of a week or two says nothing about the right size: the goal waits, and LL.back steps the way back to it.
      if (c !== null && c < 0.5 && GROW[k].body && back && back.i === 0 && back.off <= 2) { c = null; s.state = 'hold'; } if (prev.part && c < 0.95) c = null;
      var was = s.hist[s.hist.length - 1];
      if (old.eased) s.state = 'resume';
      if (c !== null) {
        var did = w[T.k], p = W[W.length - 2], before = p ? p[T.k] : null; s.c = c; s.did = did; s.was = old.to;
        var better = before !== null && before !== undefined && (G.down ? did < before * 0.97 : k === 'longer' ? did > before + 0.05 : did > before * 1.03);
        // What really happens lately, for goals that have to come back to it.
        var L3 = known(W.slice(-3).map(function (x) { return x[T.k]; })).reverse(), wt = [0.5, 0.3, 0.2], real = L3.reduce(function (t, x, j) { return t + x * wt[j]; }, 0) / L3.reduce(function (t, x, j) { return t + wt[j]; }, 0), fit = G.plus ? real + G.plus : real * (G.over || 1), n = s.hist.length;
        s.hist.push(Math.round(c * 100) / 100); s.hist = s.hist.slice(-3);
        if (G.ladder) {
          var i = G.ladder.indexOf(old.to); if (i < 0) i = 0; s.why = c < 0.85 ? reason(k, w, r) : '';
          if (c >= 0.95 && was >= 0.95 && i < G.ladder.length - 1) { s.to = G.ladder[i + 1]; s.state = 'up'; s.hist = []; }
          else if (c >= 0.95) s.state = i === G.ladder.length - 1 ? 'top' : 'met';
          else if (c >= 0.85) s.state = 'close';
          else if (s.why && old.state !== 'spared') s.state = 'spared';
          else if ((was >= 0.95 || was === undefined && old.state === 'up') && c >= 0.5) s.state = 'slip';
          else if (i > 0) { s.to = G.ladder[i - 1]; s.state = 'easier'; s.hist = []; } else s.state = 'floor';
        } else if (c >= FULL && w.h !== null && w.h !== undefined && w.h < 6 && G.body) { s.state = 'settle'; s.why = 'sleep'; s.run = 0; }
        else if (c >= FULL) {
          var fast = c >= 1.1 && FAST[k] && old.state !== 'fast', nx = grown(k, old.to, r, who, G.inc(old.to) * (fast ? 1.75 : 1));
          if (old.to === top(k, who)) { s.state = 'top'; }
          else if (G.body && s.run >= 3) { s.state = 'settle'; s.run = 0; }
          else if (nx === old.to) s.state = 'met';
          else { s.to = nx; s.state = fast ? 'fast' : 'up'; s.run++; }
        } else if (c >= 0.85) {
          s.run = 0; s.state = 'close';
          // Three close weeks in a row are a steady level: the goal goes up by the smallest amount to keep it moving.
          var steady = n >= 2 && s.hist.every(function (x) { return x >= 0.85 && x < FULL; });
          if (steady || better && was >= 0.85) { nx = grown(k, old.to, r, who, steady && !better ? G.q : Math.max(G.q, G.inc(old.to) / 2)); if (nx !== old.to) { s.to = nx; s.state = 'nudge'; } if (steady) s.hist = []; }
        } else {
          s.run = 0; s.why = reason(k, w, r);
          if (s.why && old.state !== 'spared') s.state = 'spared';
          else if (was >= 0.95 && c >= 0.5) s.state = 'slip';
          else {
            var v = snap(k, old.to + (fit - old.to) * (was >= 0.85 ? 0.4 : c >= 0.5 ? 0.5 : 0.85), who);
            if (k === 'longer') v = Math.max(v, Math.min(old.to, 6));
            if (G.down ? v > old.to : v < old.to) { s.to = v; s.state = 'easier'; s.hist = []; } else s.state = 'floor';
          }
        }
      }
    }
    // What was chosen on Sunday. Same holds last week's goal either way; a bit more adds one step to a goal that stayed
    // put, or makes a growing one grow as fast as it safely can. Short sleep and hard minutes never get more.
    if (old && pick === 'same' && !old.eased && s.to !== old.to) { s.to = old.to; s.state = 'same'; }
    if (old && pick === 'more' && !G.ladder && AREA[k] !== 'sleep' && !(w.h !== null && w.h !== undefined && w.h < 6) && s.to !== top(k, who)) {
      var more = grown(k, old.to, r, who, G.inc(old.to) * (/^(up|fast|nudge)$/.test(s.state) ? 1.75 : 1)); if (more > s.to) { s.to = more; s.state = 'more'; }
    }
    if (s.c !== null) s.low = s.c < 0.5 && s.state === 'floor' ? s.low + (s.why ? 0 : 1) : 0;
    s.goal = s.to; s.eased = !!((back || light) && s.area !== 'sleep');
    // Days ill or away this week, and the ones already planned, leave room for only part of it.
    var f = s.eased ? light || back.f : 1, part = G.body ? LL.share(P.free) : 1; if (k === 'steps') f = s.eased && !light && !back.sick && back.off < 4 ? 1 : Math.max(f, 0.7);
    f = Math.min(f, part); s.share = f;
    s.ask = fitted(s, f);
    if (s.eased) s.state = light ? 'light' : 'return';
    // Hard minutes wait out the first week back.
    if (G.ladder && s.eased && back && back.i === 0) { s.paused = true; s.why = 'back'; }
  }
  var LESS = 0.8;
  var FULL = 0.93; // a few minutes short, often only because the days were planned in fives, is not a shortfall
  var FAST = { easy: 1, strength: 1, steps: 1 };
  /* Where a step should be in some weeks if most of them go well: the month's goal, from the same rules as the week's, so
     the two can never disagree. Three weeks in four grow, which is what settling and a normal slip leave. */
  function goalIn(s, who, wks) {
    var G = GROW[s.k], v = s.goal; if (G.ladder) { var i = Math.max(0, G.ladder.indexOf(v)); return G.ladder[Math.min(G.ladder.length - 1, i + Math.floor(wks / 2.5))]; }
    for (var j = 1; j <= wks; j++) if (j % 4) v = snap(s.k, G.down ? v - G.inc(v) : v + G.inc(v), who);
    return v;
  }

  /* ---------- following the plan ----------
     Plays weeks forward. o: { keepTo: share of weeks a step is met, resp, slots, retest: weeks between tests, sickAt: [..] }.
     Everything not being worked on stays as it is. Returns { P, track: [{ week, score, plan }] }. */
  function follow(P, weeks, o) {
    o = Object.assign({ keepTo: 0.8, resp: 1, slots: 2, retest: 13 }, o); P = { who: Object.assign({}, P.who), weeks: P.weeks.slice() };
    var r0 = recent(P), cap0 = capacity(r0), g = 0, body = r0.bpm, prev = o.prev || null, out = [], owe = 0, W = Object.assign({}, r0), trueV = P.who.vo2 || null, guess0 = P.who.guess || 0, push0 = P.who.push, lift0 = muscle(r0), lift = 0;
    for (var i = 0; i < weeks; i++) {
      var sick = (o.sickAt || []).indexOf(i) >= 0; P.sickNow = sick;
      var p = plan(P, o, prev); out.push({ week: i, score: p.score.score, raw: p.score.raw, plan: p }); prev = p;
      var w = Object.assign({}, W);
      owe += o.keepTo; var met = owe >= 1 - 1e-9; if (met) owe -= 1;
      if (!sick) p.steps.forEach(function (s) {
        var k = TRACKS[s.k].k, to = s.ask, was = W[k]; if (s.paused) return;
        w[k] = met ? to : s.k === 'regular' ? was + (to - was) * 0.4 : was + (to - was) * 0.4;
        if (k === 'h') w.on = W.on - (w.h - W.h);
        if (k === 'sd') w.dsd = Math.min(W.dsd, Math.max(20, W.dsd + (w.sd - W.sd)));
      });
      // A week that slips does not slip in one place only: training drops by a third and nights get shorter and looser.
      var full = Object.assign({}, w);
      if (!met && !sick) { w.mod *= 0.65; w.vig *= 0.5; w.str *= 0.6; if (w.steps != null) w.steps *= 0.88; w.h -= 0.2; w.sd = Math.min(90, w.sd * 1.25); }
      if (sick) { w.mod = w.vig = w.str = 0; w.steps = w.steps == null ? null : 2500; w.sick = true; }
      else W = full;
      g += ((capacity(w) - cap0) * o.resp - g) * (1 - Math.exp(-1 / 8)); w.bpm = body === null ? null : Math.max(40, body - 0.65 * g + (sick ? 5 : 0)); W.bpm = w.bpm;
      lift += ((muscle(w) - lift0) * o.resp - lift) * (1 - Math.exp(-1 / 8)); if (typeof push0 === 'number' && i % 4 === 3) P.who.push = Math.max(0, push0 + lift);
      if (P.who.vo2wk !== undefined) P.who.vo2wk++;
      if (guess0) P.who.guess = guess0 + g;
      if (P.who.vo2 && P.who.vo2wk >= o.retest) { P.who.vo2 = trueV + g; P.who.vo2wk = 0; }
      if (!P.who.vo2 && o.testAt === i && o.trueVo2) { trueV = o.trueVo2; P.who.vo2 = o.trueVo2 + g; P.who.vo2wk = 0; }
      P.weeks.push(w);
    }
    P.sickNow = false; var e = plan(P, o, prev); out.push({ week: weeks, score: e.score.score, raw: e.score.raw, plan: e });
    return { P: P, track: out };
  }
  /* A range, never one number: the low end is a body that answers slowly and 6 weeks in 10 met, the high end a quick
     one and 19 in 20. drift: the score if nothing changes, which still moves as old weeks leave the 90 days. */
  function range(P, weeks, o) {
    o = o || {}; var f = function (k, r) { return follow(P, weeks, Object.assign({}, o, { keepTo: k, resp: r })).track.map(function (t) { return t.raw; }); };
    var a = f(0.6, 0.5), b = f(0.8, 1), c = f(0.95, 1.3), d = [score(P).raw]; for (var i = 1; i <= weeks; i++) d.push(ahead(P, {}, i, 1));
    return { low: a, mid: b, high: c, drift: d };
  }
  var api = { score: score, plan: plan, follow: follow, range: range, recent: recent, stage: stage, gains: gains, ahead: ahead, hardGate: hardGate, credit: credit, goalIn: goalIn, top: top, TRACKS: TRACKS, AREA: AREA, movePts: movePts, sleepPts: sleepPts };
  if (node) module.exports = api; else root.LumenPlan = api;
})(this);

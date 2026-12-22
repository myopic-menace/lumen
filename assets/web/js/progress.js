/* Lumen next-session suggestions for strength and cardio. One clear proposal, always one of:
   repeat, progress, ease back, or hold (repeat while there isn't enough to go on). The person
   can pick any of them; nothing changes on its own. Rules, sources and limits: docs/PROGRESSION.md.
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var MV = root.LumenMove || (typeof require === 'function' ? require('./movement.js') : null);

  var WINDOW_DAYS = 42;      // comparable sessions older than six weeks don't count
  var EASY = 7;              // effort 7 or less of 10: about three reps left in reserve
  var HARD = 9;              // effort 9 or more: close to failure, don't add

  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function keyOf(e) {
    return e.type === 'strength' ? 's|' + norm(e.exercise) + '|' + norm(e.variant) + '|' + (e.mode || 'total') : 'c|' + norm(e.activity);
  }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5); }

  // Earlier sessions of the same exercise, variant and way of counting load (or the same cardio activity).
  function comparable(S, key, day) {
    return LS.ofType(S, key[0] === 's' ? 'strength' : 'cardio').filter(function (e) {
      return keyOf(e) === key && e.day <= day && daysBetween(e.day, day) <= WINDOW_DAYS;
    });
  }
  function totalReps(e) { return (e.sets || []).reduce(function (a, x) { return a + x.reps; }, 0); }
  function copySets(e) { return (e.sets || []).map(function (x) { var o = { reps: x.reps }; if (x.kg !== undefined) o.kg = x.kg; if (x.side) o.side = x.side; return o; }); }

  // The check-in for that day, if any. A blank day means "not told", never "fine" or "bad".
  function checkin(S, day) {
    return LS.checkin(S, day);
  }

  /* opts: { day, loadStepKg (the smallest load jump the person set for this exercise), cardioStepMin } */
  function suggest(S, key, opts) {
    opts = opts || {};
    var day = opts.day, list = comparable(S, key, day), last = list[list.length - 1], prev = list[list.length - 2];
    var strength = key[0] === 's', ci = checkin(S, day), why = [];
    var sore = list.length ? MV.soreHits(last, ci && ci.soreAt) : [];
    if (!last) return null;
    var out = { key: key, last: last, basedOn: list.length, options: {} };
    out.options.repeat = plan(last, 'repeat');
    out.options.ease = ease(last, strength);
    var prog = progress(last, strength, opts);
    if (prog) out.options.progress = prog;

    // Order matters: what the person says comes first, then missing or thin evidence.
    if (ci && ci.issue) { delete out.options.progress; out.action = 'ease'; why.push('You noted ' + ci.issue + ' today. Lumen never suggests more through ' + ci.issue + '.'); }
    else if (sore.length) { out.action = 'ease'; out.sore = sore; why.push('You said your ' + sore.join(' and ') + (sore.length === 1 && sore[0] === 'back' ? ' is' : ' are') + ' sore today, and this works ' + (sore.length === 1 && sore[0] === 'back' ? 'it' : 'them') + '.'); }
    else if (daysBetween(last.day, day) > 14) { out.action = 'ease'; why.push('It has been ' + daysBetween(last.day, day) + ' days since the last ' + label(last) + '.'); }
    else if (list.length < 2) { out.action = 'hold'; why.push('Only one recent session to compare. Repeat it to set a baseline.'); }
    else if (prev.day === last.day || (strength && (prev.sets.length !== last.sets.length ||
      last.sets.some((x,i) => x.kg !== prev.sets[i].kg || x.side !== prev.sets[i].side)))) {
      out.action = 'hold'; why.push('Compare separate days with the same set structure and load before progressing.');
    }
    else if (last.effort === undefined) { out.action = 'hold'; why.push('The last session has no effort rating, so Lumen can\'t tell how hard it was.'); }
    else if (last.effort >= HARD) { out.action = 'repeat'; why.push('The last session was effort ' + last.effort + ' of 10. Repeat it until it feels easier.'); }
    else if (strength && prev && totalReps(last) < totalReps(prev)) { out.action = 'repeat'; why.push('Fewer reps than the session before. Repeat before adding.'); }
    else if (ci && ci.energy !== undefined && ci.energy <= 2) { out.action = 'repeat'; why.push('You rated your energy ' + ci.energy + ' of 5 today.'); }
    else if (ci && ci.sore !== undefined && ci.sore >= 4) { out.action = 'repeat'; why.push('You rated soreness ' + ci.sore + ' of 5 today.'); }
    else if (prog && last.effort <= EASY && prev && prev.effort !== undefined && prev.effort <= EASY) {
      out.action = 'progress'; why.push('The last two sessions felt manageable (effort ' + prev.effort + ' and ' + last.effort + ' of 10).');
    } else { out.action = 'repeat'; why.push(prog ? 'Not two easy sessions in a row yet.' : 'Set a step for this exercise to get progress suggestions.'); }
    if (!ci) why.push('No check-in today: Lumen goes by your sessions only. The ring\'s scores never raise a plan.');
    out.why = why;
    out.plan = out.action === 'hold' ? out.options.repeat : out.options[out.action] || out.options.repeat;
    return out;
  }

  function label(e) { return e.type === 'strength' ? e.exercise : e.activity; }
  function plan(e, how) {
    return e.type === 'strength' ? { how: how, exercise: e.exercise, variant: e.variant, mode: e.mode || 'total', sets: copySets(e) }
      : { how: how, activity: e.activity, min: e.min, km: e.km };
  }
  // Ease back: one set fewer (or the single set with fewer reps); cardio a shorter session.
  function ease(e, strength) {
    var p = plan(e, 'ease');
    if (strength) {
      if (p.sets.length > 1) p.sets.pop();
      else p.sets[0].reps = Math.max(1, Math.round(p.sets[0].reps * 0.75));
    } else p.min = Math.max(5, Math.round(e.min * 0.75));
    return p;
  }
  // Progress by the smallest change: the person's own load step on every set, or one more rep on
  // the set with the fewest reps. Cardio only with a step the person set.
  function progress(e, strength, opts) {
    var p = plan(e, 'progress');
    if (strength) {
      if (opts.loadStepKg > 0 && p.mode !== 'bodyweight' && p.sets.every(function (x) { return x.kg !== undefined; })) p.sets.forEach(function (x) { x.kg = Math.round((x.kg + opts.loadStepKg) * 100) / 100; });
      else { var lo = 0; p.sets.forEach(function (x, i) { if (x.reps < p.sets[lo].reps) lo = i; }); p.sets[lo].reps += 1; }
      return p;
    }
    if (!(opts.cardioStepMin > 0)) return null;
    p.min = e.min + opts.cardioStepMin;
    return p;
  }

  // Every exercise or activity done in the window, newest first, with its suggestion.
  function overview(S, day, steps) {
    steps = steps || {};
    var seen = {}, out = [];
    LS.ofType(S, 'strength').concat(LS.ofType(S, 'cardio')).sort(function (a, b) { return a.at < b.at ? 1 : -1; }).forEach(function (e) {
      var k = keyOf(e);
      if (seen[k] || daysBetween(e.day, day) > WINDOW_DAYS) return;
      seen[k] = 1;
      var st = steps[k] || {};
      out.push(suggest(S, k, { day: day, loadStepKg: st.loadStepKg, cardioStepMin: st.cardioStepMin }));
    });
    return out.filter(Boolean);
  }

  var api = { keyOf: keyOf, comparable: comparable, suggest: suggest, overview: overview, checkin: checkin, WINDOW_DAYS: WINDOW_DAYS, EASY: EASY, HARD: HARD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenProgress = api;
})(this);

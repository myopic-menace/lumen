/* Lumen walks that log themselves. The ring reports stretches of steady movement (daytime.js moves()), with how hard
   they were but not what they were. A stretch at walking effort is written to the log as a Walk, with no question.
   Anything harder keeps its "Workout noticed" card, because a wrong guess there would be a wrong workout.

   - A walk that is already in the log is left alone, whoever logged it: the person, Lumen's own timer or Health
     Connect. When one of those arrives after the automatic one, the automatic one steps aside.
   - A walk still going at one sync is longer at the next, so its minutes follow the ring until the person edits them.
   - A deleted walk stays deleted.
   - A stretch that outgrew walking by the next sync (a walk that became a run) gives its entry back and is offered as a
     workout instead.
   - A workout whose start and end are known (Lumen's timer, Health Connect) takes only its own minutes: what is left of
     the stretch is still a walk when it lasts 15 minutes or more.
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  var RUN = 6;            // average MET from which a stretch is more than a walk (brisk walking is 4 to 5)
  var BACK = 13;          // days looked back: all the ring keeps, so two weeks without opening Lumen lose nothing
  var EDGE = 15 * 60000;  // slack around an entry someone typed: its time may be the start or the end
  var NOTE = 'Noticed by your ring';

  function isWalk(m) { return !!m && m.met < RUN; }
  function idOf(m) { return 'ring-mv-' + m.start; }
  function ms(at) { return Date.parse(String(at).slice(0, 16) + ':00Z'); }
  function auto(e) { return e.src === 'ring' && e.auto > 0; }
  // Nothing on it was changed or added by hand.
  function untouched(e) { return auto(e) && e.min === e.auto && e.activity === 'Walk' && e.note === NOTE && !e.effort && !e.km; }

  // How long a lifting session probably ran: every set logged at the same start, at about 3 minutes with its rest.
  function lifted(log, at) {
    return log.reduce(function (n, x) { return n + (!x.del && x.type === 'strength' && x.at === at ? (x.sets || []).length || 1 : 0); }, 0) * 3 * 60000;
  }
  var REST = 15 * 60000; // what has to be left of a stretch beside a workout with a known start and end
  /* Whether the entry says when it started and ended: [from, to], or null. timed: the minutes from the start to the end of
     Lumen's own timer, pauses included. A typed time can be the start or the end. */
  function exact(e) {
    var t = ms(e.at); if (e.del || e.type !== 'cardio' && e.type !== 'workout' || !(e.min > 0) || !(t >= 0)) return null;
    return e.src === 'hc' ? [t, t + e.min * 60000] : e.timed > 0 ? [t, t + Math.max(e.timed, e.min) * 60000] : null;
  }
  function shared(a, b, c, d) { return Math.max(0, Math.min(b, d) - Math.max(a, c)); }
  // The part of a stretch that no workout with a known start and end accounts for, in milliseconds.
  function spare(m, log) {
    var s = ms(m.start), end = ms(m.end), at = s, left = 0;
    log.map(exact).filter(function (x) { return x && x[0] < end && x[1] > s; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (x) { left += Math.max(0, x[0] - at); at = Math.max(at, x[1]); });
    return left + Math.max(0, end - at);
  }
  // Whether this log entry already accounts for the movement m.
  function covers(e, m, log, moves) {
    if (e.id === idOf(m)) { // logged, moved to another time or deleted: once is enough
      if (!e.del || !e.by) return !e.redo;
      var by = log.filter(function (x) { return x.id === e.by && !x.del; })[0]; // it stepped aside for this one; is that still the same walk?
      return !by || covers(by, m, log, moves);
    }
    var t = ms(e.at), s = ms(m.start), end = ms(m.end);
    if (!(t >= 0)) return false;
    var ring = String(e.id).indexOf('ring-mv-') === 0;
    // A deleted ring entry keeps only its time. Other deleted entries say nothing about this movement.
    if (e.del) return ring && t >= s - EDGE && t < end;
    // Lifting is this movement when it fills half of it. A walk to or from the weights is still a walk.
    if (e.type === 'strength') return Math.min(end, t + lifted(log, e.at)) - Math.max(s, t) >= (end - s) / 2;
    if (e.type !== 'cardio' && e.type !== 'workout') return false;
    var len = (e.min > 0 ? e.min : 15) * 60000;
    // Two ring stretches are measured by the same clock, so only a real overlap is the same walk. Around a flight
    // west the clock on the wall comes by twice, so there the real moments are compared (u, daytime.js).
    if (ring) return m.u > 0 && e.u > 0 ? e.u < m.u + (end - s) / 1000 && e.u + len / 1000 > m.u : t < end && t + len > s;
    var x = exact(e); if (x) return shared(x[0], x[1], s, end) > 0 && end - s - shared(x[0], x[1], s, end) < REST;
    len = Math.max(EDGE, len);
    /* A typed time can be the start or the end. With the other stretches of the day at hand, the reading the ring saw more
       of counts, and then only what it really overlaps: a walk typed at 9:12 left no room for the one that ended at 7:54. */
    var seen = function (a, b) { return (moves || []).reduce(function (n, x) { return n + shared(a, b, ms(x.start), ms(x.end)); }, 0); };
    var near = function (k) { return (moves || []).some(function (x) { return Math.abs(ms(x[k]) - t) <= EDGE / 3; }); }, began = near('start'), ended = near('end');
    var after = seen(t, t + len), before = seen(t - len, t);
    if (began && !ended) before = 0; else if (ended && !began) after = 0; // a stretch that starts, or ends, at the typed time settles it
    var from = after > before ? t : t - len, to = from + len;
    if (after !== before && (began !== ended || Math.max(after, before) >= len / 2)) return shared(from, to, s, end) > 0;
    return t - len <= end + EDGE && t + len >= s - EDGE;
  }
  /* How many of a workout's minutes were at a brisk pace, whatever the heart rate did: all of them when the distance says
     3 mph or more on foot, else the ones inside a stretch the ring read at 3.5 MET or more (S.days[].moves). A typed time
     can be the start or the end, so the reading in which the ring saw more counts. 0 with nothing to show it. */
  var FOOT = /walk|hik|ruck|treadmill|stroll|march/i, BRISK = 1.34; // meters a second
  function brisk(S, e) {
    var len = (+e.min || 0) * 60000, t = ms(e.at), mps = +e.mps || (e.km > 0 && len ? e.km * 1e6 / len : 0); if (!len) return 0;
    if (auto(e) || FOOT.test(e.activity || e.name || '') && mps >= BRISK) return +e.min;
    if (!(t >= 0)) return 0;
    var c = String(e.at).slice(0, 10), M = []; [-1, 0, 1].forEach(function (n) { M = M.concat((S.days[addDays(c, n)] || {}).moves || []); });
    var over = function (a, b) { return M.reduce(function (n, m) { return n + Math.max(0, Math.min(b, ms(m.end)) - Math.max(a, ms(m.start))); }, 0); };
    return Math.min(+e.min, Math.max(over(t, t + len), over(t - len, t)) / 60000);
  }
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(day, n) { if (root.LumenScore) return root.LumenScore.addDays(day, n); var t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }

  /* Bring the log in line with the walks in S.days. Returns the new entries. today: the calendar day.
     S.walkFrom is the first day walks are logged for: the day before this first ran, so old days stay as they were. */
  function run(S, LS, today) {
    var added = [];
    if (S.sample) return added;
    if (!S.walkFrom) S.walkFrom = addDays(today, -1);
    var live = S.workout && !S.workout.endAt, all = [];
    for (var j = BACK + 1; j >= 0; j--) { var w = S.days[addDays(today, -j)]; if (w && Array.isArray(w.moves)) all = all.concat(w.moves); }
    for (var i = BACK; i >= 0; i--) {
      var d = addDays(today, -i), r = S.days[d];
      if (d < S.walkFrom || !r || !Array.isArray(r.moves)) continue;
      r.moves.forEach(function (m) {
        if (isWalk(m)) return;
        var was = S.log.filter(function (e) { return e.id === idOf(m) && !e.del && untouched(e); })[0];
        if (was) { LS.remove(S, was.id); was.redo = 1; }
      });
      r.moves.filter(isWalk).forEach(function (m) {
        var free = Math.round(spare(m, S.log) / 60000), part = free < Math.round((ms(m.end) - ms(m.start)) / 60000), min = part ? Math.min(m.min, free) : m.min;
        var hits = S.log.filter(function (e) { return covers(e, m, S.log, all); });
        var mine = hits.filter(function (e) { return !e.del && untouched(e); })[0];
        var other = hits.filter(function (e) { return e !== mine && !e.del && !auto(e) && e.type !== 'strength'; })[0];
        if (mine) {
          if (other) { LS.remove(S, mine.id); mine.by = other.id; }
          else if (part && free * 60000 < REST) LS.remove(S, mine.id);
          else if (min > mine.min || part && min < mine.min) LS.update(S, mine.id, { min: min }).auto = min;
          return;
        }
        if (hits.length || part && free * 60000 < REST || (S.moveSeen || {})[idOf(m)]) return;
        if (live && ms(LS.localStamp(new Date(S.workout.t0))) < ms(m.end)) return; // its own entry is on the way
        var e = LS.add(S, 'cardio', { activity: 'Walk', min: min, source: 'device', note: NOTE }, { at: m.start, id: idOf(m), src: 'ring' });
        e.auto = min;
        if (m.u > 0) e.u = m.u;
        added.push(e);
      });
    }
    return added;
  }

  /* A workout typed or timed here after another app's copy of it came in: the copy steps aside, as an automatic walk does,
     so its minutes never count twice. Only entries of the last two weeks. Returns how many went. */
  function settle(S, LS, today) {
    var from = addDays(today, -BACK), n = 0, L = (S.log || []).filter(function (e) { return e && !e.del && e.day >= from && (e.type === 'cardio' || e.type === 'workout') && e.min > 0; });
    var own = L.filter(function (e) { return e.src !== 'hc' && !auto(e); }); if (!own.length) return 0;
    L.forEach(function (h) { if (h.src === 'hc' && own.some(function (e) { return sameAs(e, h.at, h.min, S.days); })) { LS.remove(S, h.id); n++; } });
    return n;
  }
  /* Whether a workout in the log is the session that ran from `at` for `min` minutes: they share half of it.
     A typed time can also be the end, and then two thirds of it have to agree. */
  function sameAs(e, at, min, days) {
    var t = ms(e.at), s = ms(at), len = (e.min > 0 ? e.min : 30) * 60000, own = min * 60000, x = exact(e), over;
    if (!(t >= 0) || !(s >= 0)) return false;
    over = x ? shared(x[0], x[1], s, s + own) : shared(t, t + len, s, s + own);
    if (over >= own / 2) return true;
    var r = (days || {})[String(e.at).slice(0, 10)], began = ((r && r.moves) || []).some(function (m) { return Math.abs(ms(m.start) - t) <= EDGE / 3; }); // the ring saw it start then
    return !x && !began && own >= len / 2 && shared(t - len, t, s, s + own) >= own * 2 / 3; // a short one that fits before a long one is another session
  }

  /* Steps come from the phone, which counts nothing on a walk it was not taken on. walked: the minutes the ring or the log
     says were spent on foot. A walk takes about 100 steps a minute; under half of that over all of them, and the day's
     count is missing some. Then it is a count of part of the day, never the day's steps. */
  function stepsShort(S, day, list) { // list: that day's live entries, when the caller has them ready; the whole log otherwise
    var r = (S.days || {})[day]; if (!r || !(r.steps >= 0)) return false;
    var ring = (Array.isArray(r.moves) ? r.moves : []).filter(isWalk).reduce(function (n, m) { return n + m.min; }, 0), log = 0;
    (list || S.log || []).forEach(function (e) { if (!e.del && e.day === day && e.type === 'cardio' && e.min > 0 && FOOT.test(e.activity || '')) log += +e.min; });
    return Math.max(ring, log) >= 10 && r.steps < 50 * Math.max(ring, log);
  }

  var api = { run: run, settle: settle, sameAs: sameAs, stepsShort: stepsShort, brisk: brisk, isWalk: isWalk, covers: covers, untouched: untouched, idOf: idOf, NOTE: NOTE, RUN: RUN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenWalks = api;
})(this);

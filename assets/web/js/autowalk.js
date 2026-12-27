/* Lumen walks that log themselves. The ring reports stretches of steady movement (daytime.js moves()), with how hard
   they were but not what they were. A stretch at walking effort is written to the log as a Walk, with no question.
   Anything harder keeps its "Workout noticed" card, because a wrong guess there would be a wrong workout.

   - A walk that is already in the log is left alone, whoever logged it: the person, Lumen's own timer or Health
     Connect. When one of those arrives after the automatic one, the automatic one steps aside.
   - A walk still going at one sync is longer at the next, so its minutes follow the ring until the person edits them.
   - A deleted walk stays deleted.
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
  // Whether this log entry already accounts for the movement m.
  function covers(e, m, log) {
    if (e.id === idOf(m)) return true; // logged, moved to another time or deleted: once is enough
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
    len = Math.max(EDGE, len);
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
  function addDays(day, n) { var t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }

  /* Bring the log in line with the walks in S.days. Returns the new entries. today: the calendar day.
     S.walkFrom is the first day walks are logged for: the day before this first ran, so old days stay as they were. */
  function run(S, LS, today) {
    var added = [];
    if (S.sample) return added;
    if (!S.walkFrom) S.walkFrom = addDays(today, -1);
    var live = S.workout && !S.workout.endAt;
    for (var i = BACK; i >= 0; i--) {
      var d = addDays(today, -i), r = S.days[d];
      if (d < S.walkFrom || !r || !Array.isArray(r.moves)) continue;
      r.moves.filter(isWalk).forEach(function (m) {
        var hits = S.log.filter(function (e) { return covers(e, m, S.log); });
        var mine = hits.filter(function (e) { return !e.del && untouched(e); })[0];
        var other = hits.some(function (e) { return e !== mine && !e.del && !auto(e) && e.type !== 'strength'; });
        if (mine) {
          if (other) LS.remove(S, mine.id);
          else if (m.min > mine.min) LS.update(S, mine.id, { min: m.min }).auto = m.min;
          return;
        }
        if (hits.length || (S.moveSeen || {})[idOf(m)]) return;
        if (live && ms(LS.localStamp(new Date(S.workout.t0))) < ms(m.end)) return; // its own entry is on the way
        var e = LS.add(S, 'cardio', { activity: 'Walk', min: m.min, source: 'device', note: NOTE }, { at: m.start, id: idOf(m), src: 'ring' });
        e.auto = m.min;
        if (m.u > 0) e.u = m.u;
        added.push(e);
      });
    }
    return added;
  }

  var api = { run: run, brisk: brisk, isWalk: isWalk, covers: covers, idOf: idOf, NOTE: NOTE, RUN: RUN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenWalks = api;
})(this);

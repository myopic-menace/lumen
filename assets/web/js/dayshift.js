/* A late start (0.117): when you wake well after your usual time, the rest of that day moves with you. Everything here
   is worked out from the night the ring recorded, so saved times never change and any past day gives the same answer.
   Food at set times uses its own rule on top (foodday.js dayTimes). To-dos, medication and the evening stay put. */
(function (root) {
  'use strict';
  var LATE = 45, MOST = 480, LAST_WAKE = 900, EVENING = 1020, STEP = 15;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function add(day, n) { var p = day.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  // The minute a day's night ended, or null. The night must end on that day.
  function wokeAt(S, day) {
    var r = S.days && S.days[day], m = r && r.bedEnd && /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(r.bedEnd);
    return m && m[1] === day ? +m[2] * 60 + +m[3] : null;
  }
  // The usual wake-up as of that day: the wake anchor, else the middle of the two weeks before it, else the setup time.
  function usualWake(S, day) {
    if (S.wakeAnchor > 0) return S.wakeAnchor;
    var l = [];
    for (var i = 1; i <= 14; i++) { var w = wokeAt(S, add(day, -i)); if (w !== null) l.push(w); }
    if (l.length >= 5) { l.sort(function (a, b) { return a - b; }); var h = l.length >> 1; return l.length % 2 ? l[h] : Math.round((l[h - 1] + l[h]) / 2); }
    var m = /^(\d\d):(\d\d)$/.exec(S.profile && S.profile.setupAt && S.profile.wake || '');
    return m ? +m[1] * 60 + +m[2] : null;
  }
  // How late the day started, as { min, wake }, whether or not you asked for your usual times back.
  function late(S, day) {
    var wake = S.sample ? null : wokeAt(S, day); if (wake === null || wake > LAST_WAKE) return null;
    var usual = usualWake(S, day); if (usual === null || wake - usual < LATE) return null;
    return { min: Math.min(MOST, Math.round((wake - usual) / STEP) * STEP), wake: wake };
  }
  function off(S, day) { return (S.lateOff || []).indexOf(day) >= 0; }
  function setOff(S, day, on) {
    S.lateOff = (S.lateOff || []).filter(function (d) { return d !== day; });
    if (on) S.lateOff = S.lateOff.concat(day).sort().slice(-60);
  }
  // Minutes the day moved: 0 on a normal day, on a day still to come, and once you asked for your usual times.
  function shiftOn(S, day) { var l = off(S, day) ? null : late(S, day); return l ? l.min : 0; }
  // A time of day (minutes from midnight) on that day. Nothing is pushed past 5 PM, and the evening and small hours stay.
  function move(S, day, m) {
    var by = m < EVENING && m >= 180 ? shiftOn(S, day) : 0;
    return by ? Math.min(m + by, EVENING) : m;
  }
  var api = { shiftOn: shiftOn, late: late, off: off, setOff: setOff, move: move, wokeAt: wokeAt, usualWake: usualWake };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenDay = api;
})(this);

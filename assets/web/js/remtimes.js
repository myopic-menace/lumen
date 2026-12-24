/* Better reminder times (0.118, Dec 22 2026). Everett sometimes logs things later than he did them, so Lumen learns only
   from times that are clearly real, suggests a new time, and changes nothing until he says yes. docs/REMINDER-TIMES.md.
   A log entry carries e.did (the real moment, a wall-clock stamp) only when one of these made it:
     - a single tap on its own day: Had It, a habit's Done (in the app, on the widget or on the reminder)
     - a time the person typed (e.typed) or a timer they ran
   Everything else (evening check-in answers, filled-in times, past days, imports) carries nothing and teaches nothing.
   Pure logic: app.js marks the entries, and shows what propose() finds. */
(function (root) {
  'use strict';
  var need = typeof require === 'function', LS = root.LumenStore || (need ? require('./store.js') : null), HB = root.LumenHabits || (need ? require('./habits.js') : null),
    FY = root.LumenFoodDay || (need ? require('./foodday.js') : null), CR = root.LumenCare || (need ? require('./care.js') : null);
  var LOOK = 28,    // days looked back
    DAYS = 8,       // real times needed
    SPAN = 14,      // first to last of them, in days
    NEAR = 20,      // minutes from the middle that count as the same time
    SHARE = 0.75,   // of the days that must be that close
    LEAST = 20,     // minutes: anything closer to the reminder is fine as it is
    MOST = 120,     // farther off is more likely late logging than a better time
    BATCH = 5,      // minutes: logged this close together is catching up
    REST = 60;      // days before asking about the same one again
  var MEDS = /\b(meds?|medicines?|medications?|pills?|tablets?|capsules?|dose|doses|injections?|shots?|inhaler|insulin|prescriptions?|rx)\b/i;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hm(m) { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function mark(e, stamp, typed) { e.did = stamp; if (typed) e.typed = true; else delete e.typed; return e; }
  function gap(a, b) { return Math.abs(Date.parse(a + ':00Z') - Date.parse(b + ':00Z')) / 6e4; }

  /* ---------- marking ---------- */
  // An entry just logged. at within ten minutes of now is a tap; own: the person could pick the time, and did.
  function saw(S, e, own, now) {
    if (!e || e.del) return e;
    var n = LS.localStamp(new Date(now || Date.now()));
    if (LS.dayOf(S, n) === e.day && gap(e.at, n) < 10) return mark(e, n, false);
    if (own && e.at < n) return mark(e, e.at, true);
    delete e.did; delete e.typed; return e;
  }
  // An edit teaches only when it changed the time.
  function edited(S, e, was, now) { return !e || e.at === was ? e : saw(S, e, true, now); }
  // A habit ticked just now, for today. start: when its timer began.
  function ticked(S, id, day, now, start) {
    now = now || Date.now();
    var n = LS.localStamp(new Date(now)); if (LS.dayOf(S, n) !== day) return null;
    var e = LS.forDay(S, day).filter(function (x) { return x.type === 'habit' && x.item === id && !x.del; })[0];
    if (!e || Math.abs(e.mod - now) > 5000) return null;
    return start ? mark(e, LS.localStamp(new Date(start)), true) : mark(e, n, false);
  }

  /* ---------- reading ---------- */
  // Entry ids start with the moment they were made.
  function made(e) { var t = parseInt(String(e.id).slice(0, 8), 36); return t > 1.6e12 && t < 2.8e12 ? t : 0; }
  // Two things logged within minutes of each other is catching up, not doing.
  function batches(S, from) {
    var auto = {}, l = [];
    ((S.items && S.items.habit) || []).forEach(function (h) { if (h.auto) auto[h.id] = 1; });
    (S.log || []).forEach(function (e) {
      if (e.del || e.day < from || e.src === 'ring' || e.src === 'hc' || (e.type === 'caffeine' || e.type === 'alcohol') && e.food || e.type === 'habit' && auto[e.item]) return;
      var t = made(e); if (t) l.push([t, e.id]);
    });
    l.sort(function (a, b) { return a[0] - b[0]; });
    var out = {};
    for (var i = 1; i < l.length; i++) if (l[i][0] - l[i - 1][0] <= BATCH * 6e4) out[l[i][1]] = out[l[i - 1][1]] = 1;
    return out;
  }
  function minute(S, m) { return m < LS.dayStartOf(S) ? m + 1440 : m; }
  function isMed(S, name) {
    var n = ' ' + String(name).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    return MEDS.test(name) || ((S.items && S.items.supplement) || []).some(function (x) { var w = String(x.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); return x.med && !x.del && w && n.indexOf(' ' + w + ' ') >= 0; });
  }
  /* The reminders a time can be learned for: a habit done once a day with one reminder, each set food time, each care
     routine. Medication never, whether it is on the medication list or kept as a habit. Supplements follow parts of the
     day and check-ins follow sleep, so neither has a time of its own to move. */
  function targets(S) {
    var out = [];
    LS.items(S, 'habit').forEach(function (x) {
      var h = HB.habit(x), r = h.remind || [];
      if (h.archived || h.auto || h.avoid || r.length !== 1 || h.kind === 'amount' || h.kind === 'check' && HB.dayTarget(h) > 1 || isMed(S, h.name)) return;
      out.push({ key: 'h:' + h.id, kind: 'habit', id: h.id, name: h.name, cur: minute(S, r[0]), timer: h.kind === 'timer' });
    });
    var fd = FY.settings(S);
    if (fd.mode === 'times') fd.routines.forEach(function (r) {
      if (r.remind && !isMed(S, r.name)) (r.times || []).filter(FY.okTime).forEach(function (t) { out.push({ key: 'f:' + FY.key(r, t), kind: 'food', id: r.id, time: t, name: FY.slotName(r, t), cur: FY.dayMinute(S, t) }); });
    });
    var rt = CR.remindTimes(S);
    CR.REMIND.forEach(function (R) { if (rt[R[0]] >= 0) out.push({ key: 'c:' + R[0], kind: 'care', id: R[0], name: R[1], cur: minute(S, rt[R[0]]) }); });
    return out;
  }
  // The entry that answers this reminder on a day, or null when there is none or no telling which.
  function entryFor(S, t, day) {
    var es = LS.forDay(S, day), l;
    if (t.kind === 'food') { l = FY.slots(S, day, es, null); var s = l.filter(function (x) { return 'f:' + x.key === t.key; })[0]; return s && s.entry && s.time === t.time ? s.entry : null; } // a slot moved for the day says nothing about its usual time
    if (t.kind === 'habit') l = es.filter(function (e) { return e.type === 'habit' && e.item === t.id; });
    else l = es.filter(function (e) { return t.id === 'oral' ? e.type === 'oral' : e.type === 'skin' && e.routine === t.id; });
    return l.length === 1 ? l[0] : null;
  }
  // The real times for one reminder, one per day. off(day): a day that doesn't count (away, unwell, a late start).
  function times(S, t, today, off, batch, since) {
    var out = [], d = HB.addDays(today, 1 - LOOK), next = null;
    if (since > d) d = since;
    if (t.kind === 'food') targets(S).forEach(function (x) { if (x.kind === 'food' && x.cur > t.cur && (next === null || x.cur < next)) next = x.cur; });
    for (; d <= today; d = HB.addDays(d, 1)) {
      var e = entryFor(S, t, d);
      if (!e || !e.did || off(d) || LS.dayOf(S, e.did) !== d) continue;
      if (t.kind !== 'habit' && gap(e.did, e.at) >= 10) continue; // its time was changed since
      if (!e.typed && (batch[e.id] || t.timer)) continue; // a timed habit ticked by hand doesn't say when it began
      var m = minute(S, +e.did.slice(11, 13) * 60 + +e.did.slice(14, 16));
      if (next !== null && !e.typed && m >= next) continue; // ticked once the next one was due: catching up
      out.push({ day: d, min: m });
    }
    return out;
  }
  function middle(l) { var s = l.slice().sort(function (a, b) { return a - b; }), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  // A better time from those days, or null. Everything has to agree: enough days, over weeks, close together, still true.
  function judge(cur, l) {
    if (l.length < DAYS || HB.addDays(l[0].day, SPAN - 1) > l[l.length - 1].day) return null;
    var mid = middle(l.map(function (x) { return x.min; })), near = function (x) { return Math.abs(x.min - mid) <= NEAR; }, close = l.filter(near);
    if (close.length < DAYS || close.length < l.length * SHARE || l.slice(-4).filter(near).length < 3) return null;
    var to = Math.floor(mid / 5) * 5, by = Math.abs(to - cur);
    return by < LEAST || by > MOST || to >= 1440 && cur < 1440 ? null : { to: to, near: close.length, of: l.length, days: l };
  }
  // Set food times keep their order and half an hour between them, and the last one never moves later.
  function fits(S, t, to) {
    if (t.kind !== 'food') return true;
    var o = []; FY.settings(S).routines.forEach(function (r) { (r.times || []).filter(FY.okTime).forEach(function (x) { if (FY.key(r, x) !== t.key.slice(2)) o.push(FY.dayMinute(S, x)); }); });
    if (to > t.cur && !o.some(function (m) { return m > t.cur; })) return false;
    return o.every(function (m) { return m < t.cur ? to - m >= 30 : m - to >= 30; });
  }

  /* ---------- what is remembered: S.remLearn = { seen: { key: { cur, since, until } }, last } ---------- */
  function mem(S) { var r = S.remLearn; if (!r || typeof r !== 'object') r = S.remLearn = {}; if (!r.seen || typeof r.seen !== 'object') r.seen = {}; return r; }
  // A reminder whose time was changed starts over: what was learned was about the old time.
  function note(S, today) {
    var T = targets(S); if (!T.length && !S.remLearn) return false;
    var r = mem(S), was = JSON.stringify(r), have = {};
    T.forEach(function (t) { have[t.key] = 1; var s = r.seen[t.key]; if (!s) r.seen[t.key] = { cur: t.cur, since: today }; else if (s.cur !== t.cur) { s.cur = t.cur; s.since = today; delete s.until; } });
    Object.keys(r.seen).forEach(function (k) { if (!have[k]) delete r.seen[k]; });
    return JSON.stringify(r) !== was;
  }
  // The one suggestion worth making today, or null. Never a second one on the same day.
  function propose(S, today, off) {
    if (S.sample || !S.remLearn) return null;
    var r = mem(S), best = null, batch = null;
    if (r.last >= today) return null;
    targets(S).forEach(function (t) {
      var s = r.seen[t.key]; if (!s || s.cur !== t.cur || s.until && s.until > today) return;
      var j = judge(t.cur, times(S, t, today, off || function () { return false; }, batch = batch || batches(S, HB.addDays(today, -LOOK)), s.since));
      if (j && fits(S, t, j.to) && (!best || j.near > best.near)) best = Object.assign({ key: t.key, kind: t.kind, id: t.id, name: t.name, cur: t.cur }, j);
    });
    return best;
  }
  // A food time takes today's log and skips along.
  function moveFood(S, id, a, b, today) {
    var R = S.foodDay.routines.filter(function (x) { return x.id === id && !x.del; })[0], ka = id + '@' + a, kb = id + '@' + b; if (!R) return;
    R.times = FY.cleanTimes(R.times.filter(function (x) { return x !== a; }).concat(b));
    LS.forDay(S, today).forEach(function (e) { if (e.slot === ka) e.slot = kb; });
    if (FY.skips(S, today).indexOf(ka) >= 0) { FY.setSkip(S, today, ka, false); FY.setSkip(S, today, kb, true); }
  }
  function put(S, u, from, to) {
    if (u.kind === 'habit') { if (HB.findItem(S, 'habit', u.id)) LS.saveItem(S, 'habit', { id: u.id, remind: [to % 1440] }); }
    else if (u.kind === 'care') CR.setRemind(S, u.id, to % 1440);
    else moveFood(S, u.id, hm(from), hm(to), u.day);
  }
  /* The answer, 'move' or 'keep'. Gives back plain data that undo() takes (the review keeps it in its draft), or null
     when that reminder is gone. Either way the same one is not asked about again for two months. */
  function answer(S, p, move, today) {
    var t = targets(S).filter(function (x) { return x.key === p.key; })[0]; if (!t) return null;
    var r = mem(S), u = { kind: t.kind, id: t.id, day: today, from: t.cur, to: move ? p.to : t.cur, was: JSON.stringify(r) };
    if (move) put(S, u, u.from, u.to);
    if (move && t.kind === 'food') delete r.seen[t.key];
    r.seen[move && t.kind === 'food' ? 'f:' + t.id + '@' + hm(p.to) : t.key] = { cur: u.to, since: today, until: HB.addDays(today, REST) };
    r.last = today;
    return u;
  }
  function undo(S, u) { if (u.to !== u.from) put(S, u, u.to, u.from); S.remLearn = JSON.parse(u.was); }

  var api = { saw: saw, edited: edited, ticked: ticked, targets: targets, batches: batches, times: times, judge: judge, note: note, propose: propose, answer: answer, undo: undo, isMed: isMed };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenRemTimes = api;
})(this);

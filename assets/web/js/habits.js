/* Lumen habits and to-dos: schedules, goals, streaks, repeating to-dos, side quests, lists,
   reminders, and a one-time import of the Habits app's full history. Builds on LumenStore
   (items live in S.items.habit / todo / list, ticks are 'habit' and 'todo' log entries).
   Plain JS, no DOM, so Node tests can run it. Days are "YYYY-MM-DD"; weekday masks use bit 0
   for Monday through bit 6 for Sunday, the same as the Habits app. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var EPS = 1e-6;

  /* ---------- dates ---------- */
  function addDays(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dow(day) { return (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7; } // Monday 0
  function bit(day) { return 1 << dow(day); }
  function weekOf(day, start) { var s = start === 'sunday' ? 6 : 0; return addDays(day, -((dow(day) - s + 7) % 7)); }
  function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); } // m 1-12
  function parts(day) { return [+day.slice(0, 4), +day.slice(5, 7), +day.slice(8, 10)]; }
  function fmt(y, m, d) { return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d; }
  function addMonths(day, n) {
    var p = parts(day), t = p[0] * 12 + (p[1] - 1) + n, y = Math.floor(t / 12), m = t % 12 + 1;
    return fmt(y, m, Math.min(p[2], daysIn(y, m)));
  }
  // The person's day starts at S.settings.dayStart minutes after midnight (3 AM by default),
  // so ticking a habit at 1 AM still counts for the evening before.
  function today(S, now) {
    var ds = settings(S).dayStart, d = new Date(now === undefined ? Date.now() : now);
    var day = fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());
    return d.getHours() * 60 + d.getMinutes() < ds ? addDays(day, -1) : day;
  }
  function settings(S) {
    if (!S.plan || typeof S.plan !== 'object') S.plan = {};
    var P = S.plan;
    if (typeof P.dayStart !== 'number') P.dayStart = 180;
    if (P.weekStart !== 'sunday') P.weekStart = 'monday';
    if (!Array.isArray(P.away)) P.away = [];       // [{from, to}] days off: habits don't break streaks
    if (!Array.isArray(P.lowDays)) P.lowDays = []; // gentle days: only essential habits count
    if ([0, 15, 30, 60].indexOf(P.diceNudge) < 0) P.diceNudge = 0; // minutes until Lumen nudges to roll the dice again; 0 is off
    return P;
  }

  /* ---------- habits ----------
     kind: check (tap, perDay taps a day), amount (goal + unit, step per tap), timer (goal in minutes)
     sched: daily, days (weekday mask), perWeek (n days a week), weekTotal (goal summed over the week)
     avoid: a habit to avoid; limit = how many slips a day still count as fine. */
  var HABIT_DEFAULTS = { kind: 'check', sched: 'daily', days: 127, perWeek: 3, perDay: 1, goal: 1, unit: '', step: 1, avoid: false, limit: 0, tod: 'anytime', remind: [], skips: [], essential: false };
  function habit(h) { var o = {}; Object.keys(HABIT_DEFAULTS).forEach(function (k) { o[k] = h[k] === undefined ? HABIT_DEFAULTS[k] : h[k]; }); Object.keys(h).forEach(function (k) { if (!(k in o)) o[k] = h[k]; }); return o; }
  function weekly(h) { return !h.avoid && (h.sched === 'perWeek' || h.sched === 'weekTotal'); }
  function dayTarget(h) {
    if (h.avoid) return 0;
    if (h.kind === 'check') return h.sched === 'perWeek' ? 1 : Math.max(1, h.perDay);
    return h.sched === 'weekTotal' ? 0 : Math.max(EPS, h.goal);
  }
  function scheduled(h, day) { return h.avoid || h.sched !== 'days' || ((h.days || 127) & bit(day)) !== 0; }
  function excused(S, h, day) {
    var P = settings(S);
    if ((h.skips || []).indexOf(day) >= 0) return true;
    if (h.auto && (h.nodata || []).indexOf(day) >= 0) return true; // a self-checking habit with no data that day
    for (var i = 0; i < P.away.length; i++) if (day >= P.away[i].from && (!P.away[i].to || day <= P.away[i].to)) return true;
    return !h.essential && P.lowDays.indexOf(day) >= 0;
  }

  // Values per day for one habit, from the log (one 'habit' entry per habit per day).
  // Read-only: this is the store's own index, shared by every caller until the log changes.
  function values(S, id) { return LS.habitValues(S, id); }
  // day: when given, a day the person did the habit's small version (h.minis, from the one-next-step engine) counts
  // in full: a minimum viable day keeps consistency, so one hard day never reads as a miss.
  function complete(h, v, day) {
    v = v || 0;
    if (h.avoid) return v <= h.limit + EPS;
    if (day && v > EPS && (h.minis || []).indexOf(day) >= 0) return true;
    if (h.sched === 'weekTotal') return v > EPS;
    return v >= dayTarget(h) - EPS;
  }
  function setValue(S, id, day, value, opts) {
    var h = findItem(S, 'habit', id);
    if (!h) throw new Error('That habit is gone');
    h = habit(h);
    if (!h.avoid && h.kind === 'check') value = Math.min(Math.round(value), dayTarget(h));
    if (h.avoid) value = Math.min(Math.round(value), 99);
    LS.checkHabit(S, id, day, value > EPS ? Math.round(value * 1000) / 1000 : 0, opts);
    if (value > EPS && !h.avoid && (h.skips || []).indexOf(day) >= 0) LS.saveItem(S, 'habit', { id: id, skips: h.skips.filter(function (d) { return d !== day; }) }, opts);
  }
  // One tap: a check habit gets one more tick (back to zero once full), an amount habit one more step.
  function tap(S, id, day, opts) {
    var x = findItem(S, 'habit', id);
    if (!x) throw new Error('That habit is gone');
    var h = habit(x), v = values(S, id)[day] || 0;
    if (h.auto) return v; // self-checking: Lumen ticks it from the data, a tap changes nothing
    var next = h.avoid ? v + 1 : h.kind === 'check' ? (v >= dayTarget(h) ? 0 : v + 1) : v + (h.step || 1);
    setValue(S, id, day, next, opts);
    return next;
  }
  function skip(S, id, day, on, opts) {
    var x = findItem(S, 'habit', id);
    if (!x) throw new Error('That habit is gone');
    var h = habit(x), sk = (h.skips || []).filter(function (d) { return d !== day; });
    if (on) sk.push(day);
    LS.saveItem(S, 'habit', { id: id, skips: sk.sort() }, opts);
  }

  function weekSum(v, wk) { var s = 0; for (var i = 0; i < 7; i++) s += v[addDays(wk, i)] || 0; return s; }
  function doneInWeek(h, v, wk) { var n = 0; for (var i = 0; i < 7; i++) { var d = addDays(wk, i); if (complete(h, v[d], d)) n++; } return n; }
  function weekProgress(S, h, day) {
    h = habit(h);
    var v = values(S, h.id), wk = weekOf(day, settings(S).weekStart);
    return h.sched === 'weekTotal' ? Math.min(1, weekSum(v, wk) / Math.max(EPS, h.goal)) : Math.min(1, doneInWeek(h, v, wk) / Math.max(1, h.perWeek));
  }
  function floorDay(h, v, day) {
    var f = h.created || day;
    Object.keys(v).forEach(function (d) { if (d < f) f = d; });
    // A fresh start (set when the Habits backup came over): streaks count from that day, older days stay as history.
    if (h.fresh && h.fresh > f) f = h.fresh;
    return f > day ? day : f;
  }

  // Streak in days (or weeks for weekly habits). Today not done yet doesn't break it; excused
  // and unscheduled days are passed over.
  function streak(S, h, day) {
    h = habit(h);
    var v = values(S, h.id), floor = floorDay(h, v, day), n = 0;
    if (weekly(h)) {
      var cur = weekOf(day, settings(S).weekStart);
      for (var wk = cur; addDays(wk, 6) >= floor; wk = addDays(wk, -7)) {
        var r = weekResult(S, h, v, wk, floor);
        if (r > 0) n++; else if (r < 0 && wk !== cur) break;
      }
      return n;
    }
    for (var d = day; d >= floor; d = addDays(d, -1)) {
      if (!scheduled(h, d) || excused(S, h, d)) continue;
      if (complete(h, v[d], d)) n++;
      else if (d === day && !h.avoid) continue;
      else break;
    }
    return n;
  }
  function weekResult(S, h, v, wk, floor) {
    var off = 0;
    for (var i = 0; i < 7; i++) { var d = addDays(wk, i); if (d < floor || excused(S, h, d)) off++; }
    if (h.sched === 'weekTotal') { var need = h.goal * (7 - off) / 7, sum = weekSum(v, wk); return need <= EPS ? (sum > EPS ? 1 : 0) : sum < need - EPS ? -1 : 1; }
    var want = Math.max(0, Math.min(h.perWeek, 7) - off), done = doneInWeek(h, v, wk);
    return want === 0 ? (done > 0 ? 1 : 0) : done < want ? -1 : 1;
  }

  // What one day looked like for a habit: done, part (some, not enough), miss, open (today, not done yet),
  // skip (excused), off (not scheduled, or before the habit began), future.
  function dayState(S, h, v, d, now, floor) {
    if (d > now) return 'future';
    if (d < floor || !scheduled(h, d)) return 'off';
    if (excused(S, h, d)) return 'skip';
    if (complete(h, v[d], d)) return 'done';
    if (h.avoid) return 'miss';
    if ((v[d] || 0) > EPS) return d === now ? 'open' : 'part';
    return d === now ? 'open' : 'miss';
  }
  // For a habit's own page: the days from..to with their state, the streak now, the best one, and the share of
  // counted days done in the last 30 (null for weekly habits, which are judged by the week).
  function habitStats(S, x, day, from, to) {
    var h = habit(x), v = values(S, h.id), floor = floorDay(h, v, day), days = [], best = 0, run = 0, d, st;
    for (d = from; d <= to; d = addDays(d, 1)) days.push({ day: d, state: dayState(S, h, v, d, day, floor), value: v[d] || 0 });
    if (weekly(h)) {
      var cur = weekOf(day, settings(S).weekStart);
      for (var wk = weekOf(floor, settings(S).weekStart); wk <= cur; wk = addDays(wk, 7)) {
        var r = weekResult(S, h, v, wk, floor);
        if (r > 0) { run++; if (run > best) best = run; } else if (r < 0 && wk !== cur) run = 0;
      }
    } else {
      for (d = floor; d <= day; d = addDays(d, 1)) {
        st = dayState(S, h, v, d, day, floor);
        if (st === 'done') { run++; if (run > best) best = run; } else if (st === 'miss' || st === 'part') run = 0;
      }
    }
    var n = 0, ok = 0;
    for (var i = 0; i < 30; i++) { st = dayState(S, h, v, addDays(day, -i), day, floor); if (st === 'done') { n++; ok++; } else if (st === 'miss' || st === 'part') n++; }
    return { days: days, streak: streak(S, h, day), best: best, rate: weekly(h) || !n ? null : Math.round(100 * ok / n), weekly: weekly(h) };
  }

  // Habits for a day, in order, with what the screen needs. lite leaves out the streak, which walks back through the
  // habit's whole history: reminders, the dice, and the per-day figures in Trends don't show it.
  function habitsFor(S, day, lite) {
    var order = { morning: 0, anytime: 1, afternoon: 2, evening: 3 };
    return LS.items(S, 'habit').filter(function (h) { return !h.archived; }).map(function (x) {
      var h = habit(x), v = values(S, h.id)[day] || 0, f0 = LS.habitFirst(S, h.id), began = h.created && (!f0 || h.created < f0) ? h.created : f0;
      // began: false on days before the habit existed, so a look back doesn't count them as missed.
      return { h: h, value: v, began: !began || day >= began, target: dayTarget(h), done: complete(h, v, day), scheduled: scheduled(h, day), skipped: (h.skips || []).indexOf(day) >= 0,
        excused: excused(S, h, day), week: weekly(h) ? weekProgress(S, h, day) : null, streak: lite ? 0 : streak(S, h, day) };
    }).sort(function (a, b) { return (order[a.h.tod] || 1) - (order[b.h.tod] || 1) || (a.h.order || 0) - (b.h.order || 0) || String(a.h.name).localeCompare(String(b.h.name)); });
  }

  /* ---------- to-dos ----------
     repeat: none, days, weeks, months, years (every N, from the due date or from completion),
     weekdays (mask), monthDays (list of days, 0 = last day), quarter, year.
     quest: a side quest, no due date, can be done any number of times. Lists of type
     "checklist" (shopping-style) keep checked items until unchecked. */
  function matches(t, day) {
    var p = parts(day);
    switch (t.repeat) {
      case 'weekdays': return ((t.days || 127) & bit(day)) !== 0;
      case 'monthDays': {
        var md = t.monthDays && t.monthDays.length ? t.monthDays : [1], last = daysIn(p[0], p[1]);
        if (md.indexOf(p[2]) >= 0) return true;
        if (p[2] === last) { if (md.indexOf(0) >= 0) return true; for (var i = last + 1; i <= 31; i++) if (md.indexOf(i) >= 0) return true; }
        return false;
      }
      case 'quarter': return p[2] === 1 && (p[1] - 1) % 3 === 0;
      case 'year': return p[1] === 1 && p[2] === 1;
      default: return true;
    }
  }
  function interval(t) { return ['days', 'weeks', 'months', 'years'].indexOf(t.repeat) >= 0; }
  function step(t, day, k) {
    var n = Math.max(1, t.every || 1) * k;
    if (t.repeat === 'weeks') return addDays(day, 7 * n);
    if (t.repeat === 'months') return addMonths(day, n);
    if (t.repeat === 'years') return addMonths(day, 12 * n);
    return addDays(day, n);
  }
  function nextDue(t, done) {
    if (!t.repeat || t.repeat === 'none') return null;
    var from = !t.due || t.due < done ? done : t.due;
    if (interval(t)) {
      if (t.fromCompletion || !t.due) return step(t, done, 1);
      for (var k = 1; k < 5000; k++) { var s = step(t, t.due, k); if (s > from) return s; }
      return step(t, done, 1);
    }
    for (var i = 1; i < 800; i++) { var d = addDays(from, i); if (matches(t, d)) return d; }
    return addDays(from, 1);
  }
  // The chore's first date on or after day, keeping its own rhythm.
  function rollTo(t, day) {
    if (interval(t)) { for (var k = 0; k < 5000; k++) { var s = step(t, t.due, k); if (s >= day) return s; } return day; }
    for (var i = 0; i < 800; i++) { var d = addDays(day, i); if (matches(t, d)) return d; }
    return day;
  }
  function listOf(S, t) { return findItem(S, 'list', t.list) || { id: '', name: 'To-do', type: 'tasks' }; }

  // Finish a to-do: a side quest counts once more, a checklist item stays ticked, a repeating
  // to-do moves to its next due date, anything else is done. Each finish is logged.
  function finish(S, id, opts) {
    opts = opts || {};
    var t = findItem(S, 'todo', id);
    if (!t) throw new Error('That to-do is gone');
    var now = opts.now || Date.now(), day = opts.day || today(S, now), stamp = LS.localStamp(new Date(now));
    // Finished after midnight but before the day rolls over: it belongs to that day, at its very end, not at 1 AM that morning.
    var at = opts.at || (stamp.slice(0, 10) === day ? stamp : stamp.slice(0, 10) > day ? day + 'T23:59' : day + stamp.slice(10));
    var L = listOf(S, t), subs = (t.subtasks || []).map(function (x) { return { text: x.text, done: false }; });
    var f = { id: id, lastDone: day, doneCount: (t.doneCount || 0) + 1 };
    if (t.quest) { f.todayCount = t.lastDone === day ? (t.todayCount || 0) + 1 : 1; f.subtasks = subs; }
    else if (L.type === 'checklist') { f.done = true; f.doneAt = at; }
    else {
      var nd = nextDue(t, day);
      if (nd) { f.prevDue = t.due || 'none'; f.due = nd; f.subtasks = subs; f.snooze = ''; }
      else { f.done = true; f.doneAt = at; }
    }
    LS.saveItem(S, 'todo', f, { now: now });
    if (L.type !== 'checklist') LS.add(S, 'todo', { item: id, name: t.name }, { now: now, at: at });
    return findItem(S, 'todo', id);
  }
  // Undo today's finish: take back one side-quest count, untick, or move a repeat back.
  function unfinish(S, id, opts) {
    opts = opts || {};
    var t = findItem(S, 'todo', id), now = opts.now || Date.now(), day = opts.day || today(S, now);
    if (!t) return null;
    var f = { id: id };
    if (t.quest) { if (t.lastDone !== day || !t.todayCount) return t; f.todayCount = t.todayCount - 1; f.doneCount = Math.max(0, (t.doneCount || 1) - 1); }
    else if (t.done) { f.done = false; f.doneAt = ''; f.doneCount = Math.max(0, (t.doneCount || 1) - 1); }
    else if (t.prevDue && t.lastDone === day) { f.due = t.prevDue === 'none' ? undefined : t.prevDue; f.prevDue = undefined; f.doneCount = Math.max(0, (t.doneCount || 1) - 1); }
    else return t;
    LS.saveItem(S, 'todo', f, { now: now });
    var mine = S.log.filter(function (e) { return e.type === 'todo' && e.item === id && e.day === day && !e.del; });
    if (mine.length) LS.remove(S, mine[mine.length - 1].id, { now: now });
    return findItem(S, 'todo', id);
  }

  // What the To-do part of the screen shows for a day: overdue, today, upcoming, anytime
  // (no due date, side quests), done today. Snoozed to-dos stay out until their time.
  function todosFor(S, day, now) {
    var out = { overdue: [], today: [], upcoming: [], anytime: [], done: [] };
    LS.items(S, 'todo').forEach(function (t) {
      var L = listOf(S, t);
      if (t.done) { if ((t.doneAt || '').slice(0, 10) === day || L.type === 'checklist') out.done.push(t); return; }
      if (t.snooze && t.snooze > LS.localStamp(new Date(now || Date.now()))) return;
      if (t.quest || !t.due) out.anytime.push(t);
      else if (t.due < day) out.overdue.push(t);
      else if (t.due === day) out.today.push(t);
      else out.upcoming.push(t);
    });
    function byDue(a, b) { return (a.flagged ? 0 : 1) - (b.flagged ? 0 : 1) || String(a.due || '').localeCompare(String(b.due || '')) || (a.time || 0) - (b.time || 0) || (a.order || 0) - (b.order || 0); }
    Object.keys(out).forEach(function (k) { out[k].sort(byDue); });
    return out;
  }

  /* ---------- gentle days ----------
     A gentle day: only habits marked Essential count, the rest rest without breaking a streak. */
  function gentle(S, day) { return settings(S).lowDays.indexOf(day) >= 0; }
  function setGentle(S, day, on) {
    var P = settings(S), l = P.lowDays.filter(function (d) { return d !== day; });
    if (on) l.push(day);
    P.lowDays = l.sort();
  }

  /* ---------- notes on a habit ----------
     A short note on a habit's day ("knee felt fine", "only 10 min, busy"). It is a Journal note in the log with
     habit set, so it shows in the log and the export too. Notes from the Habits app's habit journal count as well. */
  function habitNotes(S, id) {
    var pre = id + '-j-';
    return S.log.filter(function (e) { return e && !e.del && e.type === 'note' && (e.habit === id || String(e.id).indexOf(pre) === 0); })
      .sort(function (a, b) { return a.day < b.day ? 1 : a.day > b.day ? -1 : String(b.at).localeCompare(String(a.at)); });
  }
  function addHabitNote(S, id, day, text, opts) {
    opts = opts || {};
    var h = findItem(S, 'habit', id);
    if (!h) throw new Error('That habit is gone');
    text = String(text || '').trim().slice(0, 2000);
    if (!text) throw new Error('Write the note first');
    var now = opts.now || Date.now(), stamp = LS.localStamp(new Date(now));
    // On today the note gets the real time; on an earlier day, the evening of that day.
    var at = LS.dayOf(S, stamp) === day ? stamp : day + 'T21:00';
    return LS.add(S, 'note', { kind: 'note', text: text, habit: id }, { now: now, at: at });
  }

  /* ---------- quick add: "Call Sam tomorrow 5pm" ----------
     Reads a date and a time off the end of what was typed, the way people write them, and leaves the rest as the
     to-do. Only the end is read, so a word like "sun" or "may" in the middle of a to-do stays put. Returns
     { name, due ('' when none), time (-1 when none) }. */
  var WDN = [['monday', 'mon'], ['tuesday', 'tue', 'tues'], ['wednesday', 'wed'], ['thursday', 'thu', 'thur', 'thurs'], ['friday', 'fri'], ['saturday', 'sat'], ['sunday', 'sun']];
  var MONS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function wdIndex(w) { for (var i = 0; i < 7; i++) if (WDN[i].indexOf(w) >= 0) return i; return -1; }
  function monIndex(w) { w = w.replace(/\.$/, ''); if (w === 'sept') return 8; var i = MONS.indexOf(w.slice(0, 3)); return i >= 0 && (w.length === 3 || 'january february march april may june july august september october november december'.split(' ')[i] === w) ? i : -1; }
  function parseQuick(text, day) {
    var s = String(text || '').replace(/\s+/g, ' ').trim(), due = '', time = -1, m, guard = 0;
    function cut(re) { var r = re.exec(s); if (!r) return null; var rest = s.slice(0, r.index).replace(/[\s,;:-]+$/, ''); if (!rest) return null; s = rest; return r; }
    while (guard++ < 3) {
      var hit = false;
      if (time < 0) {
        // 5pm, 5 pm, 5:30 p.m., 5p (a lone letter only right after the number)
        if ((m = cut(/(?:^|\s)(?:at\s+|@\s*)?(1[0-2]|0?[1-9])(?::([0-5]\d))?(?:\s*([ap])\.?m\.?|([ap]))$/i))) {
          time = (+m[1] % 12 + ((m[3] || m[4]).toLowerCase() === 'p' ? 12 : 0)) * 60 + (+m[2] || 0); hit = true;
        } else if ((m = cut(/(?:^|\s)(?:at\s+|@\s*)?([01]?\d|2[0-3]):([0-5]\d)$/i))) { time = +m[1] * 60 + +m[2]; hit = true; }
        else if ((m = cut(/(?:^|\s)(?:at\s+)?(noon|midday)$/i))) { time = 720; hit = true; }
      }
      if (!due && !hit) {
        if ((m = cut(/(?:^|\s)(today|tonight|tod|tomorrow|tmrw|tmr)$/i))) { due = /^to(day|night|d)$/i.test(m[1]) ? day : addDays(day, 1); hit = true; }
        else if ((m = cut(/(?:^|\s)in\s+(\d{1,3})\s+(day|days|week|weeks)$/i))) { due = addDays(day, +m[1] * (/week/i.test(m[2]) ? 7 : 1)); hit = true; }
        else if ((m = cut(/(?:^|\s)next\s+week$/i))) { due = addDays(weekOf(day, 'monday'), 7); hit = true; }
        else if ((m = /(?:^|\s)(?:(on|next|this|by)\s+)?([a-z]+)\.?$/i.exec(s)) && wdIndex(m[2].toLowerCase()) >= 0 && (m[1] || m[2].length > 4 || ['mon', 'tue', 'tues', 'wed', 'thu', 'thur', 'thurs', 'fri'].indexOf(m[2].toLowerCase()) >= 0)) {
          var wi = wdIndex(m[2].toLowerCase());
          if (cut(new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'))) { var ahead = (wi - dow(day) + 7) % 7 || 7; due = addDays(day, ahead); hit = true; }
        }
        else if ((m = /(?:^|\s)(?:on\s+)?([a-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?$/i.exec(s)) && monIndex(m[1].toLowerCase()) >= 0) {
          var mi = monIndex(m[1].toLowerCase()), dd = +m[2], p = parts(day);
          if (dd >= 1 && dd <= daysIn(p[0], mi + 1) && cut(new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'))) { due = fmt(p[0], mi + 1, dd); if (due < day) due = fmt(p[0] + 1, mi + 1, Math.min(dd, daysIn(p[0] + 1, mi + 1))); hit = true; }
        }
        else if ((m = /(?:^|\s)(?:on\s+)?(\d{1,2})\/(\d{1,2})$/.exec(s))) {
          var q = parts(day), mo = +m[1], da = +m[2];
          if (mo >= 1 && mo <= 12 && da >= 1 && da <= daysIn(q[0], mo) && cut(new RegExp(m[0].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '$'))) { due = fmt(q[0], mo, da); if (due < day) due = fmt(q[0] + 1, mo, Math.min(da, daysIn(q[0] + 1, mo))); hit = true; }
        }
      }
      if (!hit) break;
    }
    if (time >= 0 && !due) due = day;
    return { name: s, due: due, time: time };
  }

  /* ---------- "Pick one for me": the dice ----------
     What the dice can land on today: habits still open (never ones to avoid, done, excused or off-schedule ones)
     and to-dos that are late, due today or have no date. dice: 'in' or 'out' is the person's choice for that
     item; unset, a timer habit or anything with a reminder time stays out, as it did in the Habits app. */
  function inDice(x, timed) { return x.dice === 'in' || (x.dice !== 'out' && !timed); }
  function dicePool(S, day, now) {
    var out = [], low = settings(S).lowDays.indexOf(day) >= 0;
    habitsFor(S, day, true).forEach(function (x) {
      var h = x.h;
      if (h.avoid || !x.scheduled || x.excused || x.done || (x.week !== null && x.week >= 1)) return;
      if (!inDice(h, h.kind === 'timer' || (h.remind || []).length > 0)) return;
      out.push({ kind: 'habit', id: h.id, name: h.name, emoji: h.emoji || '', hkind: h.kind, value: x.value, goal: h.kind === 'check' ? x.target : h.goal, unit: h.unit || '' });
    });
    var T = todosFor(S, day, now);
    T.overdue.concat(T.today, T.anytime).forEach(function (t) {
      if (listOf(S, t).type === 'checklist' || !inDice(t, t.time >= 0) || (low && !t.flagged)) return;
      out.push({ kind: t.quest ? 'quest' : 'todo', id: t.id, name: t.name, late: !!(t.due && t.due < day), due: t.due || '', list: t.list || '', flagged: !!t.flagged });
    });
    return out;
  }
  // One from the pool. kind narrows it ('todo', 'habit', 'quest'); skip is the one just shown, so Roll again changes it
  // whenever there is another choice. rnd is Math.random unless a test passes its own.
  function rollDice(pool, kind, skip, rnd) {
    var l = pool.filter(function (p) { return !kind || p.kind === kind; });
    if (l.length > 1 && skip) l = l.filter(function (p) { return !(p.id === skip.id && (p.kind === 'habit') === (skip.kind === 'habit')); });
    if (!l.length) return null;
    return l[Math.min(l.length - 1, Math.floor((rnd || Math.random)() * l.length))];
  }

  /* ---------- reminders ----------
     Upcoming notifications for the next `days` days, soonest first. The phone schedules them;
     the app recomputes them after every change, so a habit already done doesn't nag. */
  // Away (Settings > Away): the habits and supplements picked there stay quiet on those days.
  function awayMuted(S, day, id) {
    var a = S.away;
    return !!(a && a.from && day >= a.from && (!a.to || day <= a.to) && (a.mute || []).indexOf(id) >= 0);
  }
  function reminders(S, now, days) {
    now = now || Date.now(); days = days || 7;
    var out = [], start = today(S, now);
    function when(day, min) {
      var p = parts(min < settings(S).dayStart ? addDays(day, 1) : day);
      return new Date(p[0], p[1] - 1, p[2], Math.floor(min / 60), min % 60).getTime();
    }
    for (var i = 0; i < days; i++) {
      var day = addDays(start, i);
      habitsFor(S, day, true).forEach(function (x) {
        if (x.h.avoid || x.done || !x.scheduled || x.excused || (x.week !== null && x.week >= 1) || awayMuted(S, day, x.h.id)) return;
        (x.h.remind || []).forEach(function (m) { var at = when(day, m); if (at > now) out.push({ at: at, key: 'h:' + x.h.id + ':' + day + ':' + m, title: x.h.name, text: x.h.kind === 'check' ? 'Habit' : 'Habit · ' + x.value + ' of ' + x.h.goal + (x.h.unit ? ' ' + x.h.unit : '') }); });
      });
    }
    LS.items(S, 'todo').forEach(function (t) {
      if (t.done || t.quest || !t.due || !(t.time >= 0) || !t.remind) return;
      var at = when(t.due, t.time);
      if (t.snooze) { var sn = new Date(t.snooze).getTime(); if (sn > at) at = sn; }
      if (at > now && at < now + days * 864e5) out.push({ at: at, key: 't:' + t.id + ':' + t.due, title: t.name, text: 'To-do' });
    });
    return out.sort(function (a, b) { return a.at - b.at; }).slice(0, 1000);
  }

  /* ---------- the home-screen widget ----------
     Rows for today and tomorrow, so the widget can roll over to a new day on its own. */
  function widgetData(S, now) {
    now = now || Date.now();
    var d0 = today(S, now), out = { dayStart: settings(S).dayStart, made: now, days: {} };
    [d0, addDays(d0, 1)].forEach(function (d) {
      var habits = habitsFor(S, d).filter(function (x) { return x.scheduled && !x.excused && !(x.week !== null && x.week >= 1 && !x.value); }).map(function (x) {
        var H = x.h, sub = [];
        if (x.week !== null) sub.push(H.sched === 'weekTotal' ? Math.round(x.week * 100) + '% of the week' : Math.round(x.week * H.perWeek) + ' of ' + H.perWeek + ' this week');
        else if (H.kind !== 'check') sub.push(H.goal + (H.unit ? ' ' + H.unit : ''));
        if (x.streak > 1) sub.push(x.streak + (x.week !== null ? ' weeks' : ' days'));
        return { id: H.id, name: (H.emoji ? H.emoji + ' ' : '') + H.name, sub: sub.join(' · '), kind: H.kind, value: x.value, target: x.target || 1, step: H.step || 1, avoid: !!H.avoid, limit: H.limit || 0, done: x.done && (!!x.value || H.avoid) };
      });
      var T = todosFor(S, d, now), todos = T.overdue.concat(T.today).map(function (t) {
        return { id: t.id, name: (t.flagged ? '⚑ ' : '') + t.name, sub: (t.due < d ? 'late' : '') + (t.time >= 0 ? (t.due < d ? ' · ' : '') + Math.floor(t.time / 60) + ':' + (t.time % 60 < 10 ? '0' : '') + t.time % 60 : ''), due: t.due || '', nextDue: nextDue(t, d) || '', timeLabel: t.time >= 0 ? Math.floor(t.time / 60) + ':' + (t.time % 60 < 10 ? '0' : '') + t.time % 60 : '', done: false };
      }).concat(T.done.filter(function (t) { return (t.doneAt || '').slice(0, 10) === d; }).map(function (t) { return { id: t.id, name: t.name, sub: '', done: true }; })).slice(0, 25);
      out.days[d] = { habits: habits, todos: todos };
    });
    return out;
  }

  // Taps from the widget or a reminder's Done button, made while the app was closed.
  function applyActions(S, actions) {
    var n = 0;
    if (!Array.isArray(S.widgetApplied)) S.widgetApplied = [];
    var seen = new Set(S.widgetApplied);
    (actions || []).forEach(function (a) {
      if (!a || (a.actionId && seen.has(a.actionId))) return;
      try {
        if (!a.id || !/^\d{4}-\d\d-\d\d$/.test(a.day)) return;
        if (a.type === 'habitTap') tap(S, a.id, a.day, { now: a.ts });
        else if (a.type === 'todoFinish') {
          var t = findItem(S, 'todo', a.id);
          if (t && !t.done && (!t.due || t.due <= a.day) &&
              (a.occurrence === undefined || a.occurrence === (t.due || ''))) {
            finish(S, a.id, { day: a.day, now: a.ts });
          }
        }
        else if (a.type === 'todoUnfinish') {
          var t = findItem(S, 'todo', a.id);
          if (t && (a.occurrence === undefined || a.occurrence === (t.prevDue === 'none' ? '' : t.prevDue || t.due || ''))) {
            unfinish(S, a.id, { day: a.day, now: a.ts });
          }
        }
        else return;
        n++;
      } catch (e) { /* the habit or to-do was deleted meanwhile */ }
      finally {
        // Persist the receipt with the log, even if the item was deleted or the action became stale.
        if (typeof a.actionId === 'string' && a.actionId) {
          S.widgetApplied.push(a.actionId); seen.add(a.actionId);
        }
      }
    });
    return n;
  }

  /* ---------- the Habits app's backup, all of it, once ----------
     Ids are derived from the Habits ids, and imported things carry an old change time, so
     importing a newer backup again only adds what's new and never undoes changes made in Lumen. */
  var REPEAT = { NONE: 'none', DAYS: 'days', WEEKS: 'weeks', MONTHS: 'months', YEARS: 'years', WEEKDAYS: 'weekdays', MONTH_DAYS: 'monthDays', QUARTER: 'quarter', YEAR: 'year' };
  var TOD = ['anytime', 'morning', 'afternoon', 'evening'];
  var JOURNAL_TEXT = [['pleasure', 'Enjoyed'], ['laughed', 'Laughed at'], ['kindTo', 'Kind to'], ['kindBy', 'Kindness from'], ['goodTalk', 'Good talk'], ['wife', 'Partner'], ['learnNote', 'Learned'], ['notes', 'Notes']];

  function importHabits(S, o, opts) {
    opts = opts || {};
    if (!LS.isHabitsBackup(o)) throw new Error('That is not a Habits backup');
    var OLD = 1, D = /^\d{4}-\d\d-\d\d$/, n = { habits: 0, todos: 0, lists: 0, entries: 0, moved: 0 };
    // opts.fresh (a day): habits start new streaks that day, and repeating chores that were past due move to their
    // next date on or after it, keeping their done count and last-done day. Nothing is marked done that wasn't.
    var fresh = D.test(opts.fresh || '') ? opts.fresh : '';
    var frag = LS.migrate({ days: {} }), seen = {}, people = [];
    function txt(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 2000) : ''; }
    function entry(id, type, day, f, time) {
      if (!D.test(day) || seen[id]) return;
      seen[id] = 1;
      var e = { id: id, type: type, at: day + 'T' + (time || '12:00'), day: day, mod: OLD, src: 'habits' };
      Object.keys(f).forEach(function (k) { if (f[k] !== undefined && f[k] !== '' && !(Array.isArray(f[k]) && !f[k].length)) e[k] = f[k]; });
      frag.log.push(e); n.entries++;
    }
    var P = settings(S), st = o.settings || {};
    if (st.weekStart === 'SUNDAY') P.weekStart = 'sunday';
    if (typeof st.dayStart === 'number' && st.dayStart >= 0 && st.dayStart < 720) P.dayStart = st.dayStart;
    (Array.isArray(st.vacations) ? st.vacations : []).forEach(function (v) { if (v && D.test(v.from) && !P.away.some(function (a) { return a.from === v.from; })) P.away.push({ from: v.from, to: D.test(v.to) ? v.to : '' }); });
    (Array.isArray(o.lowDays) ? o.lowDays : []).forEach(function (d) { if (D.test(d) && P.lowDays.indexOf(d) < 0) P.lowDays.push(d); });

    (Array.isArray(o.lists) ? o.lists : []).forEach(function (l, i) {
      if (!l || !l.id) return;
      frag.items.list.push({ id: 'hb-' + l.id, name: txt(l.name, 80) || 'List', type: l.type === 1 || l.type === 'checklist' ? 'checklist' : 'tasks', color: l.color, order: typeof l.sort === 'number' ? l.sort : i, mod: OLD }); n.lists++;
    });
    o.habits.forEach(function (h, i) {
      if (!h || !h.id) return;
      var id = 'hb-' + h.id, kind = ['check', 'amount', 'timer'][h.kind] || 'check';
      frag.items.habit.push({ id: id, name: txt(h.name, 120) || 'Habit', emoji: txt(h.emoji, 16), icon: txt(h.icon, 40), kind: kind,
        sched: ['daily', 'days', 'perWeek', 'weekTotal'][h.sched] || 'daily', days: h.dayMask || 127, perWeek: h.perWeek || 3, perDay: h.perDay || 1,
        goal: isFinite(+h.goal) && +h.goal > 0 ? +h.goal : 1, unit: kind === 'timer' ? 'min' : txt(h.unit, 30), step: +h.step > 0 ? +h.step : 1,
        avoid: !!h.avoid, limit: h.limit || 0, tod: TOD[h.tod] || 'anytime', essential: !!h.essential, remind: (h.reminders || []).filter(function (m) { return m >= 0 && m < 1440; }),
        dice: h.dice === 1 ? 'in' : h.dice === 2 ? 'out' : undefined, skips: (h.skips || []).filter(function (d) { return D.test(d); }), created: D.test(h.created) ? h.created : undefined, fresh: fresh || undefined, order: i, mod: OLD });
      n.habits++;
      var vals = h.values || h.counts || {};
      Object.keys(vals).forEach(function (d) { var v = +vals[d]; if (v > 0) entry(id + '-' + d, 'habit', d, { item: id, name: txt(h.name, 120), value: kind === 'timer' ? Math.round(v / 60 * 10) / 10 : v }); });
      var je = h.entries || {};
      Object.keys(je).forEach(function (d) { var x = je[d] || {}, lines = (x.lines || []).map(function (s) { return txt(s); }).filter(Boolean); if (lines.length) entry(id + '-j-' + d, 'note', d, { kind: 'note', habit: id, text: (x.prompt ? txt(x.prompt) + '\n' : '') + lines.join('\n') }, '21:00'); });
    });
    o.todos.forEach(function (t, i) {
      if (!t || !t.id) return;
      var mdays = []; var m = +t.monthDays || 0; for (var b = 0; b <= 31; b++) if (Math.floor(m / Math.pow(2, b)) % 2) mdays.push(b);
      frag.items.todo.push({ id: 'hb-' + t.id, name: txt(t.title, 300) || 'To-do', notes: txt(t.notes), list: t.listId ? 'hb-' + t.listId : '',
        repeat: REPEAT[t.repeat] || 'none', every: t.every || 1, days: t.dayMask || 127, monthDays: mdays, fromCompletion: !!t.fromCompletion,
        due: D.test(t.due) ? t.due : '', time: t.time >= 0 ? t.time : -1, remind: t.time >= 0, flagged: !!t.flagged, quest: !!t.quest,
        dice: t.dice === 1 ? 'in' : t.dice === 2 ? 'out' : undefined, subtasks: (t.subtasks || []).map(function (x) { return { text: txt(x.text, 300), done: !!x.done }; }), done: !!t.checked,
        lastDone: D.test(t.lastDone) ? t.lastDone : '', doneCount: t.doneCount || 0, todayCount: t.todayCount || 0, order: typeof t.order === 'number' ? t.order : i, mod: OLD });
      n.todos++;
      var td = frag.items.todo[frag.items.todo.length - 1];
      if (fresh && !td.done && td.repeat !== 'none' && td.due && td.due < fresh) { td.wasDue = td.due; td.due = rollTo(td, fresh); n.moved++; }
    });
    (Array.isArray(o.log) ? o.log : []).forEach(function (l, i) { if (l && D.test(l.d)) entry('hb-done-' + l.d + '-' + i, 'todo', l.d, { item: '', name: txt(l.t, 300), list: txt(l.l, 80) }, '18:00'); });
    Object.keys(o.moods || {}).forEach(function (d) {
      var x = o.moods[d]; if (!x || !(x.score >= 1)) return;
      entry('hb-mood-' + d, 'mood', d, { score: Math.min(5, Math.max(1, Math.round(x.score))), tags: (x.tags || []).map(function (s) { return txt(s, 40); }).filter(Boolean), note: txt(x.note) }, '20:00');
    });
    (Array.isArray(o.wins) ? o.wins : []).forEach(function (w, i) { if (w && txt(w.text)) entry('hb-win-' + (w.id || i), 'note', w.date, { kind: 'win', text: txt(w.text) }, '20:30'); });
    Object.keys(o.journal || {}).forEach(function (d) {
      var j = o.journal[d] || {};
      var g = j.gratitude && Array.isArray(j.gratitude.lines) ? j.gratitude.lines.map(function (s) { return txt(s); }).filter(Boolean) : [];
      if (g.length) entry('hb-grat-' + d, 'note', d, { kind: 'gratitude', text: g.join('\n') }, '08:00');
      [['breakfast', '08:30'], ['lunch', '12:30'], ['dinner', '18:30'], ['snacks', '15:30']].forEach(function (m) {
        if (txt(j[m[0]])) entry('hb-' + m[0] + '-' + d, 'food', d, { name: txt(j[m[0]], 200), meal: m[0] === 'snacks' ? 'snack' : m[0] }, m[1]);
      });
      if (txt(j.drinks)) entry('hb-drinks-' + d, 'food', d, { name: txt(j.drinks, 200), meal: 'snack' }, '16:00');
      if (j.caffeine >= 0) entry('hb-caff-' + d, 'metric', d, { name: 'Caffeinated drinks', value: j.caffeine, unit: 'drinks' }, '16:30');
      (Array.isArray(j.meds) ? j.meds : []).forEach(function (s, k) { if (txt(s)) entry('hb-med-' + d + '-' + k, 'supplement', d, { name: txt(s, 200) }, '09:00'); });
      if (txt(j.workout)) entry('hb-wk-' + d, 'workout', d, { name: txt(j.workout, 200) }, '17:00');
      var lines = [];
      if (j.sleep > 0) lines.push('Sleep: ' + j.sleep + '/5');
      if (j.outside >= 0) lines.push('Outside: ' + j.outside + ' min');
      (Array.isArray(j.moves) ? j.moves : []).forEach(function (s) { if (txt(s)) lines.push('Moved: ' + txt(s)); });
      (Array.isArray(j.wins) ? j.wins : []).forEach(function (s) { if (txt(s)) lines.push('Win: ' + txt(s)); });
      (Array.isArray(j.people) ? j.people : []).forEach(function (s) { if (txt(s)) lines.push('Saw: ' + txt(s)); });
      (Array.isArray(j.learning) ? j.learning : []).forEach(function (s) { if (txt(s)) lines.push('Learning: ' + txt(s)); });
      if (j.learnMin > 0) lines.push('Learning time: ' + j.learnMin + ' min');
      if (j.cooked > 0) lines.push('Meals cooked: ' + j.cooked);
      if (j.caffeineLast >= 0 && j.caffeineLast < 1440) lines.push('Last caffeine: ' + Math.floor(j.caffeineLast / 60) + ':' + (j.caffeineLast % 60 < 10 ? '0' : '') + j.caffeineLast % 60);
      if (txt(j.favMeal)) lines.push('Favorite meal: ' + txt(j.favMeal, 200));
      if (txt(j.veganNote)) lines.push('Vegan note: ' + txt(j.veganNote));
      (Array.isArray(j.people) ? j.people : []).forEach(function (s) { if (txt(s, 60)) people.push(txt(s, 60)); });
      JOURNAL_TEXT.forEach(function (f) { if (txt(j[f[0]])) lines.push(f[1] + ': ' + txt(j[f[0]])); });
      if (lines.length) entry('hb-eve-' + d, 'note', d, { kind: 'evening', text: lines.join('\n') }, '21:30');
    });
    // The people he picks from in the Habits app become the evening quiz's quick picks (most used first).
    var chips = o.chips && Array.isArray(o.chips.people) ? o.chips.people : [];
    chips.forEach(function (s) { if (txt(s, 60)) people.push(txt(s, 60)); });
    if (people.length) {
      if (!S.profile || typeof S.profile !== 'object') S.profile = {};
      var cnt = {}, low = function (x) { return x.toLowerCase(); };
      people.forEach(function (x) { cnt[low(x)] = (cnt[low(x)] || 0) + 1; });
      var have = (S.profile.people || []).slice(), hl = have.map(low);
      Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).forEach(function (k) {
        if (hl.indexOf(k) < 0) { have.push(people.filter(function (x) { return low(x) === k; })[0]); hl.push(k); }
      });
      S.profile.people = have.slice(0, 30);
    }
    var changed = LS.merge(S, frag);
    S.habitsApp = null; // the full copy replaces the old read-only mirror
    S.habitsImported = { file: String(opts.file || '').slice(0, 80), at: opts.now || Date.now(), habits: n.habits, todos: n.todos, entries: n.entries };
    n.changed = changed;
    return n;
  }

  /* What an import would do, without writing anything: counts of new and already-present things. */
  function previewHabits(S, o, opts) {
    var copy = LS.migrate(JSON.parse(JSON.stringify(S)));
    var before = { habits: (copy.items.habit || []).length, todos: (copy.items.todo || []).length, lists: (copy.items.list || []).length, log: copy.log.length };
    var r = importHabits(copy, o, opts || {});
    return { habits: r.habits, todos: r.todos, lists: r.lists, entries: r.entries, moved: r.moved,
      newHabits: copy.items.habit.length - before.habits, newTodos: copy.items.todo.length - before.todos, newLists: copy.items.list.length - before.lists,
      newEntries: copy.log.length - before.log, changed: r.changed,
      first: Object.keys(o.habits.reduce(function (m, h) { Object.keys(h.values || {}).forEach(function (d) { m[d] = 1; }); return m; }, {})).sort()[0] || null };
  }

  function findItem(S, kind, id) {
    if (!id) return null;
    var l = (S.items && S.items[kind]) || [];
    for (var i = 0; i < l.length; i++) if (l[i].id === id && !l[i].del) return l[i];
    return null;
  }

  var api = {
    addDays: addDays, dow: dow, weekOf: weekOf, addMonths: addMonths, today: today, settings: settings,
    habit: habit, dayTarget: dayTarget, scheduled: scheduled, excused: excused, values: values, complete: complete,
    setValue: setValue, tap: tap, skip: skip, weekProgress: weekProgress, streak: streak, habitsFor: habitsFor,
    matches: matches, nextDue: nextDue, finish: finish, unfinish: unfinish, todosFor: todosFor, listOf: listOf,
    habitStats: habitStats, gentle: gentle, setGentle: setGentle, habitNotes: habitNotes, addHabitNote: addHabitNote, parseQuick: parseQuick, inDice: inDice, dicePool: dicePool, rollDice: rollDice, previewHabits: previewHabits, reminders: reminders, awayMuted: awayMuted, widgetData: widgetData, applyActions: applyActions, importHabits: importHabits, findItem: findItem
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHabits = api;
})(this);

/* Lumen habits and to-dos: schedules, goals, streaks, repeating to-dos, side quests, lists,
   reminders. Builds on LumenStore
   (items live in S.items.habit / todo / list, ticks are 'habit' and 'todo' log entries).
   Plain JS, no DOM, so Node tests can run it. Days are "YYYY-MM-DD"; weekday masks use bit 0
   for Monday through bit 6 for Sunday, the same as the Habits app. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var LD = root.LumenDay || (typeof require === 'function' ? require('./dayshift.js') : null);
  var EPS = 1e-6;

  /* ---------- dates ---------- */
  // Stepping a date through Date and back was most of what a streak, a save or the health watch spent: score.js steps a
  // plain calendar date with arithmetic and gives exactly the same answer (it takes this route for anything else).
  var SC = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null);
  var addDays = SC && SC.addDays || function (day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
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
  var HABIT_DEFAULTS = { kind: 'check', sched: 'daily', days: 127, perWeek: 3, perDay: 1, goal: 1, unit: '', step: 1, avoid: false, limit: 0, tod: 'anytime', remind: [], skips: [], noes: [], essential: false };
  function habit(h) { var o = {}; Object.keys(HABIT_DEFAULTS).forEach(function (k) { o[k] = h[k] === undefined ? HABIT_DEFAULTS[k] : h[k]; }); Object.keys(h).forEach(function (k) { if (!(k in o)) o[k] = h[k]; }); return o; }
  function weekly(h) { return !h.avoid && (h.sched === 'perWeek' || h.sched === 'weekTotal'); }
  function dayTarget(h) {
    if (h.avoid) return 0;
    if (h.kind === 'check') return h.sched === 'perWeek' ? 1 : Math.max(1, h.perDay);
    return h.sched === 'weekTotal' ? 0 : Math.max(EPS, h.goal);
  }
  function scheduled(h, day) { return h.avoid || h.sched !== 'days' || ((h.days || 127) & bit(day)) !== 0; }
  // P: the settings, when the caller already has them (a streak asks this for every day of a habit's history).
  function excused(S, h, day, P) {
    P = P || settings(S);
    if ((h.skips || []).indexOf(day) >= 0) return true;
    if (h.auto && (h.nodata || []).indexOf(day) >= 0) return true; // a self-checking habit with no data that day
    for (var i = 0; i < P.away.length; i++) if (day >= P.away[i].from && (!P.away[i].to || day <= P.away[i].to)) return true;
    return !h.essential && P.lowDays.indexOf(day) >= 0;
  }

  /* A day only counts against a habit when the person said it didn't happen (noes), or when Lumen checked the data itself.
     A blank day is unknown: maybe it just wasn't logged. It pauses a streak, adds nothing, and stays out of percentages. */
  function saidNo(h, day) { return !h.avoid && (h.noes || []).indexOf(day) >= 0; }
  function unknown(h, v, day) { return !h.avoid && !h.auto && !((v || 0) > EPS) && !saidNo(h, day); }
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
    if (value > EPS && !h.avoid) ['skips', 'noes'].forEach(function (k) { if ((h[k] || []).indexOf(day) >= 0) mark(S, id, k, day, false, opts); });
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
  // Puts a day in one of a habit's day lists (skips or noes) or takes it out. A day is skipped or a no, never both.
  function mark(S, id, key, day, on, opts) {
    var x = findItem(S, 'habit', id);
    if (!x) throw new Error('That habit is gone');
    var h = habit(x), out = { id: id }, without = function (k) { return (h[k] || []).filter(function (d) { return d !== day; }); };
    out[key] = without(key);
    if (on) { out[key].push(day); out[key].sort(); var other = key === 'skips' ? 'noes' : 'skips'; if ((h[other] || []).indexOf(day) >= 0) out[other] = without(other); }
    LS.saveItem(S, 'habit', out, opts);
  }
  function skip(S, id, day, on, opts) { mark(S, id, 'skips', day, on, opts); }
  // "No, I didn't do it": the only thing that breaks the streak of a habit the person ticks.
  function setNo(S, id, day, on, opts) { mark(S, id, 'noes', day, on, opts); }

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

  // Streak in days (or weeks for weekly habits). Today not done yet doesn't break it; excused,
  // unscheduled and blank days are passed over: they add nothing and break nothing. So is a day with some logged but
  // not enough. A no breaks it, and so does a miss that Lumen checked itself.
  function streak(S, h, day) {
    h = habit(h);
    var v = values(S, h.id), floor = floorDay(h, v, day), n = 0, P = settings(S);
    if (weekly(h)) {
      var cur = weekOf(day, P.weekStart);
      for (var wk = cur; addDays(wk, 6) >= floor; wk = addDays(wk, -7)) {
        var r = weekResult(S, h, v, wk, floor);
        if (r > 0) n++; else if (r < 0 && wk !== cur) break;
      }
      return n;
    }
    for (var d = day; d >= floor; d = addDays(d, -1)) {
      if (!scheduled(h, d) || excused(S, h, d, P)) continue;
      if (complete(h, v[d], d)) n++;
      else if (!h.avoid && !saidNo(h, d) && (!h.auto || d === day)) continue;
      else break;
    }
    return n;
  }
  // 1 the week's goal was met, -1 it wasn't, 0 nobody can say. A short week only counts as not met when the noes in it
  // left too few days to reach the goal (or, for a weekly total, when there is a no and no blank day).
  function weekResult(S, h, v, wk, floor) {
    var off = 0, maybe = 0, noes = 0;
    for (var i = 0; i < 7; i++) {
      var d = addDays(wk, i);
      if (d < floor || excused(S, h, d)) off++;
      else if (saidNo(h, d)) noes++;
      else if (!h.auto && !complete(h, v[d], d)) maybe++;
    }
    if (h.sched === 'weekTotal') { var need = h.goal * (7 - off) / 7, sum = weekSum(v, wk); return need <= EPS ? (sum > EPS ? 1 : 0) : sum >= need - EPS ? 1 : h.auto || (noes && !maybe) ? -1 : 0; }
    var want = Math.max(0, Math.min(h.perWeek, 7) - off), done = doneInWeek(h, v, wk);
    return want === 0 ? (done > 0 ? 1 : 0) : done >= want ? 1 : done + maybe < want ? -1 : 0;
  }

  // What one day looked like for a habit: done, part (some, not enough), miss (a no, or checked by
  // Lumen), blank (nothing logged, so unknown), open (today, not done yet),
  // skip (excused), off (not scheduled, or before the habit began), future.
  function dayState(S, h, v, d, now, floor) {
    if (d > now) return 'future';
    if (d < floor || !scheduled(h, d)) return 'off';
    if (excused(S, h, d)) return 'skip';
    if (complete(h, v[d], d)) return 'done';
    if (h.avoid || saidNo(h, d)) return 'miss';
    if ((v[d] || 0) > EPS) return d === now ? 'open' : 'part';
    return d === now ? 'open' : unknown(h, v[d], d) ? 'blank' : 'miss';
  }
  // For a habit's own page: the days from..to with their state, the streak now, the best one, and the share of
  // the last 30 days done, blank days left out (null for weekly habits, which are judged by the week).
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
        if (st === 'done') { run++; if (run > best) best = run; } else if (st === 'miss') run = 0;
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
      return { h: h, value: v, began: !began || day >= began, target: dayTarget(h), done: complete(h, v, day), scheduled: scheduled(h, day), skipped: (h.skips || []).indexOf(day) >= 0, no: saidNo(h, day), unknown: unknown(h, v, day),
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
  /* The day of the month a monthly or yearly repeat is tied to. A due date is kept as it lands, so the 31st becomes
     the 28th in February, and counting on from the 28th it stayed the 28th for good. finish() now keeps the day it
     began on (dom). It is trusted only while the due date is still the one Lumen set then (domDue): a date changed by
     hand starts from its own day. 0 for every other repeat. */
  function anchor(t) {
    if (t.repeat !== 'months' && t.repeat !== 'years' || !t.due) return 0;
    return t.dom >= 1 && t.dom <= 31 && t.domDue === t.due ? t.dom : parts(t.due)[2];
  }
  function step(t, day, k, dom) {
    var n = Math.max(1, t.every || 1) * k;
    if (t.repeat === 'weeks') return addDays(day, 7 * n);
    if (t.repeat === 'months' || t.repeat === 'years') {
      var s = addMonths(day, t.repeat === 'years' ? 12 * n : n), p = parts(s);
      return dom ? fmt(p[0], p[1], Math.min(dom, daysIn(p[0], p[1]))) : s;
    }
    return addDays(day, n);
  }
  function nextDue(t, done) {
    if (!t.repeat || t.repeat === 'none') return null;
    var from = !t.due || t.due < done ? done : t.due;
    if (interval(t)) {
      if (t.fromCompletion || !t.due) return step(t, done, 1);
      for (var k = 1, dom = anchor(t); k < 5000; k++) { var s = step(t, t.due, k, dom); if (s > from) return s; }
      return step(t, done, 1);
    }
    for (var i = 1; i < 800; i++) { var d = addDays(from, i); if (matches(t, d)) return d; }
    return addDays(from, 1);
  }
  // When a repeat with no date of its own starts: its first weekday or day of the month on or after `from`.
  function firstDue(t, from) {
    if (!t.repeat || t.repeat === 'none' || interval(t)) return from;
    for (var i = 0; i < 800; i++) { var d = addDays(from, i); if (matches(t, d)) return d; }
    return from;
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
      if (nd) { f.prevDue = t.due || 'none'; f.due = nd; f.subtasks = subs; f.snooze = ''; var dom = t.fromCompletion ? 0 : anchor(t); if (dom > 28) { f.dom = dom; f.domDue = nd; } else if (t.dom !== undefined) f.dom = f.domDue = undefined; }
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
    else if (t.prevDue && t.lastDone === day) { f.due = t.prevDue === 'none' ? undefined : t.prevDue; f.prevDue = undefined; f.doneCount = Math.max(0, (t.doneCount || 1) - 1); if (t.dom !== undefined) f.domDue = f.due; }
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
    // Coming up is a calendar: by date first, a flag only leads within its day.
    out.upcoming.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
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
     to-do. Only the end is read, so a word like "sun" or "may" in the middle of a to-do stays put. "every friday",
     "every mon wed fri", "every weekday" and "every day" make it repeat. Returns
     { name, due ('' when none), time (-1 when none) }, plus repeat, every and days when it repeats.
     gone(time), when given, says whether that time has passed today: "call mom 8am" typed at 9 PM is for tomorrow,
     and "water plants 8am every day" starts tomorrow. A day that was typed is kept. */
  var WDN = [['monday', 'mon'], ['tuesday', 'tue', 'tues'], ['wednesday', 'wed'], ['thursday', 'thu', 'thur', 'thurs'], ['friday', 'fri'], ['saturday', 'sat'], ['sunday', 'sun']];
  var MONS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function wdIndex(w) { for (var i = 0; i < 7; i++) if (WDN[i].indexOf(w) >= 0) return i; return -1; }
  function monIndex(w) { w = w.replace(/\.$/, ''); if (w === 'sept') return 8; var i = MONS.indexOf(w.slice(0, 3)); return i >= 0 && (w.length === 3 || 'january february march april may june july august september october november december'.split(' ')[i] === w) ? i : -1; }
  // The weekday mask for "friday", "mon wed fri", "mon, wed and fri", "weekday" or "day"; 0 when any word is something else.
  function wdMask(words) {
    var w = words.toLowerCase().replace(/\band\b|&|,/g, ' ').trim().split(/\s+/), mask = 0;
    if (w.length === 1 && /^(day|weekday)$/.test(w[0])) return w[0] === 'day' ? 127 : 31;
    for (var i = 0; i < w.length; i++) { var k = wdIndex(w[i]); if (k < 0) return 0; mask |= 1 << k; }
    return mask;
  }
  function parseQuick(text, day, gone) {
    var s = String(text || '').replace(/\s+/g, ' ').trim(), due = '', time = -1, m, guard = 0, rep = null;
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
        if ((m = /(?:^|\s)every\s+([a-z][a-z,& ]*)$/i.exec(s)) && wdMask(m[1])) {
          var mask = wdMask(m[1]);
          if (cut(/(?:^|\s)every\s+[a-z][a-z,& ]*$/i)) { rep = mask === 127 ? { repeat: 'days', every: 1 } : { repeat: 'weekdays', days: mask }; due = firstDue(rep, day); hit = true; }
        }
        // Several days with no "every" could mean this week or every week: left as typed.
        else if (/(?:^|\s)([a-z]+),?\s+(?:and\s+|&\s*)?([a-z]+)$/i.test(s) && wdIndex(RegExp.$1.toLowerCase()) >= 0 && wdIndex(RegExp.$2.toLowerCase()) >= 0) break;
        else if ((m = cut(/(?:^|\s)(today|tonight|tod|tomorrow|tmrw|tmr)$/i))) { due = /^to(day|night|d)$/i.test(m[1]) ? day : addDays(day, 1); hit = true; }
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
      s = s.replace(/\s(?:by|before)$/i, ''); // "report by 5pm" is due then, so the word goes with the time
    }
    var next = time >= 0 && gone && gone(time);
    if (time >= 0 && !due) due = next ? addDays(day, 1) : day;
    else if (next && rep && due === day) due = firstDue(rep, addDays(day, 1));
    return Object.assign({ name: s, due: due, time: time }, rep || {});
  }

  /* ---------- a habit in one line: "Read 20 pages every evening" ----------
     Reads how often, the part of the day and a clock time off the end, and leaves the rest as the name. A time becomes a
     reminder and, when no part of the day was given, sets that too. Returns { name, tod, sched, remind } plus days,
     perWeek or perDay when they apply. */
  function parseHabit(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim(), o = { name: '', tod: '', sched: 'daily', remind: [] }, m, guard = 0;
    var PART = { morning: 'morning', afternoon: 'afternoon', evening: 'evening', night: 'evening', day: '' }, NUM = { once: 1, twice: 2 };
    function cut(re) { var x = re.exec(s); if (!x || !s.slice(0, x.index).trim()) return null; s = s.slice(0, x.index).replace(/[\s,;:-]+$/, ''); return x; }
    function week(mask) { if (mask === 127) return; o.sched = 'days'; o.days = mask; }
    while (guard++ < 4) {
      // "Sleep by 10pm": the time is part of what the habit is, so it stays in the name.
      if (/\s(?:by|before|after|until|till|past|to)\s+(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*[ap]\.?m\.?$/i.test(s)) break;
      if (!o.remind.length && (m = cut(/\s(?:at\s+)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?$/i))) o.remind = [(+m[1] % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + (+m[2] || 0)];
      else if ((m = cut(/\s(?:every|each|in the)\s(morning|afternoon|evening|night|day)$/i))) o.tod = o.tod || PART[m[1].toLowerCase()];
      else if ((m = /\severy\s([a-z][a-z,& ]*?)(?:\s(morning|afternoon|evening|night))?$/i.exec(s)) && wdMask(m[1])) { if (!cut(/\severy\s[a-z][a-z,& ]*$/i)) break; week(wdMask(m[1])); if (m[2]) o.tod = PART[m[2].toLowerCase()]; }
      else if ((m = cut(/\s(?:on\s)?weekdays$/i))) week(31);
      else if ((m = cut(/\s(?:([1-7])\s(?:days|times|x)|(once|twice))\s(?:a|per)\sweek$/i))) { var w = +m[1] || NUM[m[2].toLowerCase()]; if (w < 7) { o.sched = 'perWeek'; o.perWeek = w; } }
      else if ((m = cut(/\s(?:([1-9]|1\d|20)\stimes|(once|twice))\s(?:a|per)\sday$/i))) o.perDay = +m[1] || NUM[m[2].toLowerCase()];
      else break;
    }
    if (!o.tod) { var t = o.remind[0]; o.tod = t === undefined ? 'anytime' : t < 180 ? 'evening' : t < 720 ? 'morning' : t < 1020 ? 'afternoon' : 'evening'; }
    o.name = s;
    return o;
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
      if (h.avoid || !x.scheduled || x.excused || x.done || x.no || (x.week !== null && x.week >= 1)) return;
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
    return !!a && (a.mute || []).indexOf(id) >= 0 && LS.awayOn(S, day);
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
        if (x.h.avoid || x.done || x.no || !x.scheduled || x.excused || (x.week !== null && x.week >= 1) || awayMuted(S, day, x.h.id)) return;
        (x.h.remind || []).forEach(function (m) { var at = when(day, LD.move(S, day, m)); if (at > now) out.push({ at: at, key: 'h:' + x.h.id + ':' + day + ':' + m, title: x.h.name, text: x.h.kind === 'check' ? 'Habit' : 'Habit · ' + x.value + ' of ' + x.h.goal + (x.h.unit ? ' ' + x.h.unit : '') }); });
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
  function clock12(min) { var h = Math.floor(min / 60); return (h % 12 || 12) + ':' + (min % 60 < 10 ? '0' : '') + min % 60 + (h < 12 ? ' AM' : ' PM'); }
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
        return { id: t.id, name: (t.flagged ? '⚑ ' : '') + t.name, sub: (t.due < d ? 'late' : '') + (t.time >= 0 ? (t.due < d ? ' · ' : '') + clock12(t.time) : ''), due: t.due || '', nextDue: nextDue(t, d) || '', timeLabel: t.time >= 0 ? clock12(t.time) : '', done: false };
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
    matches: matches, nextDue: nextDue, firstDue: firstDue, finish: finish, unfinish: unfinish, todosFor: todosFor, listOf: listOf,
    setNo: setNo, saidNo: saidNo, unknown: unknown, habitStats: habitStats, gentle: gentle, setGentle: setGentle, habitNotes: habitNotes, addHabitNote: addHabitNote, parseQuick: parseQuick, parseHabit: parseHabit, inDice: inDice, dicePool: dicePool, rollDice: rollDice, reminders: reminders, awayMuted: awayMuted, widgetData: widgetData, applyActions: applyActions, findItem: findItem
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHabits = api;
})(this);

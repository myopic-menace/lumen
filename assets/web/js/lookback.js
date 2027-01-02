/* Lumen monthly look-back: one month against the month before, in plain numbers.
   A number shows only when the month has at least MIN_DAYS days of it; the month before shows a
   dash when it doesn't. Counts that depend on how long the month is (workouts, drinks) are per week,
   so a month still under way compares fairly. Nothing here is advice: it says what changed, not why.
   Plain JS, no DOM: the app passes in how to read the sleep and readiness scores. */
(function (root) {
  'use strict';
  // Thousands separators from score.js when it is loaded (the app), or the plain call it stands for (a Node test).
  var fmtNum = (root.LumenScore && root.LumenScore.fmtNum) || function (v) { return v.toLocaleString('en-US'); };
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var SC = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null);
  var MIN_DAYS = 3;
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(day, n) { if (root.LumenScore) return root.LumenScore.addDays(day, n); var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function monthOf(day) { return day.slice(0, 7); }
  function shift(mon, n) { var y = +mon.slice(0, 4), m = +mon.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + pad(m + 1); }
  function name(mon) { return MON[+mon.slice(5, 7) - 1]; }
  // The month's days, up to today for the month under way.
  function daysOf(mon, today) {
    var out = [], d = mon + '-01';
    while (monthOf(d) === mon && (!today || d <= today)) { out.push(d); d = addDays(d, 1); }
    return out;
  }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function bedMins(iso) {
    var m = /T(\d\d):(\d\d)/.exec(iso || ''); if (!m) return null;
    var t = +m[1] * 60 + +m[2]; return t < 720 ? t + 1440 : t; // after midnight counts as late, not early
  }
  function clock(m) { m = Math.round(m) % 1440; var h = Math.floor(m / 60), mm = m % 60, ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + pad(mm) + ' ' + ap; }
  function hm(sec) { var m = Math.round(sec / 60); return Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm'; }

  /* Each measure: how to read one day (null = nothing that day), how to roll the days up,
     which way is better (1 up, -1 down, 0 neither), and how to show it. */
  function measures(S, read) {
    var D = S.days || {};
    function day(k) { return function (d) { return D[d] && D[d][k] !== undefined && D[d][k] !== null ? D[d][k] : null; }; }
    function logged(d) { return LS.forDay(S, d); }
    // Where a day's reading came from: an average, and the change between two of them, uses one source at a time.
    function how(d) { return SC.sleepHow(D[d]); }
    function heart(k) { return function (d) { return SC.source(D[d], k); }; }
    function steps(d) { return D[d].stepsSource || D[d].stepsSrc || D[d].src || 'legacy'; }
    var M = [
      { k: 'readiness', label: 'Readiness', get: function (d) { return D[d] ? read.readiness(d) : null; }, better: 1, fmt: function (v) { return String(Math.round(v)); }, unit: ' points', abs: true },
      { k: 'sleep', label: 'Sleep score', src: how, get: function (d) { return D[d] ? read.sleep(d) : null; }, better: 1, fmt: function (v) { return String(Math.round(v)); }, unit: ' points', abs: true },
      { k: 'total', label: 'Sleep a night', src: how, get: function (d) { return D[d] && D[d].sleepEstimated ? null : day('total')(d); }, better: 0, fmt: hm, diff: function (x) { return Math.round(Math.abs(x) / 60) + ' min'; } },
      { k: 'bed', label: 'Usual bedtime', get: function (d) { return D[d] ? bedMins(D[d].bedStart) : null; }, roll: median, better: 0, fmt: clock, diff: function (x) { return Math.round(Math.abs(x)) + ' min ' + (x > 0 ? 'later' : 'earlier'); } },
      { k: 'hrv', label: 'HRV', src: heart('hrv'), get: d=>SC.signal(D[d],'hrv'), better: 0, fmt: function (v) { return Math.round(v) + ' ms'; } },
      { k: 'hrLow', label: 'Lowest heart rate', src: heart('hrAvg'), get: d=>D[d]?SC.val(D[d],'hrLow'):null, better: 0, fmt: function (v) { return Math.round(v) + ' bpm'; }, diff: function (x) { return Math.abs(Math.round(x * 10) / 10) + ' bpm'; } },
      { k: 'steps', label: 'Steps a day', src: steps, running: true, get: day('steps'), better: 0, fmt: function (v) { return fmtNum(Math.round(v)); } },
      { k: 'active', label: 'Logged workout days a week', week: true, count: function (d) { return logged(d).some(function (e) { return e.type === 'cardio' || e.type === 'workout' || e.type === 'strength'; }) ? 1 : 0; }, better: 0, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, abs: true, unit: '' },
      { k: 'exMin', label: 'Recorded minutes a week', week: true, count: function (d) { return LS.summary(S, d).workoutMin || 0; }, better: 0, fmt: function (v) { return String(Math.round(v)); } },
      { k: 'drinks', label: 'Drinks a week', week: true, need: 'alcohol', count: function (d) { return LS.summary(S, d).alcohol || 0; }, better: -1, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, abs: true, unit: '' },
      { k: 'mood', label: 'Mood (1 to 5)', get: function (d) { return LS.summary(S, d).mood; }, better: 1, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, abs: true, unit: '' }
    ];
    return M;
  }

  // A value as precisely as its row shows it: whole points, bpm, ms, steps and minutes, or tenths where fmt has them.
  function shown(m, v) { return m.k === 'total' ? Math.round(v / 60) * 60 : m.k === 'active' || m.k === 'drinks' || m.k === 'mood' ? Math.round(v * 10) / 10 : Math.round(v); }
  // The source most of these days have (the newest of them in a tie), or null for a measure that has only one.
  function mainSource(m, days) {
    if (!m.src) return null;
    var n = {}, best = null;
    days.forEach(function (d) { var v = m.get(d); if (v === null || v === undefined || !isFinite(v)) return; var s = m.src(d); n[s] = (n[s] || 0) + 1; });
    days.forEach(function (d) { var v = m.get(d); if (v === null || v === undefined || !isFinite(v)) return; var s = m.src(d); if (best === null || n[s] >= n[best]) best = s; });
    return best;
  }
  function roll(m, S, days, from) {
    if (m.week) {
      if (!m.need && !days.some(d => m.count(d) > 0)) return { v:null, n:0 };
      if (m.need && !days.some(function (d) { return LS.forDay(S, d).some(function (e) { return e.type === m.need; }); })) return { v: null, n: 0 };
      // Per week over the days the month has had; a month that's barely begun isn't compared yet.
      if (days.length < 7) return { v: null, n: days.length };
      // A month Lumen wasn't used in isn't a month of zero workouts.
      if (days.filter(function (d) { return LS.forDay(S, d).length > 0; }).length < MIN_DAYS) return { v: null, n: 0 };
      var tot = 0; days.forEach(function (d) { tot += m.count(d); });
      return { v: tot / (days.length / 7), n: days.filter(d => m.need ? LS.forDay(S,d).some(e=>e.type===m.need) : m.count(d)>0).length };
    }
    var vals = [];
    days.forEach(function (d) { var v = m.get(d); if (v !== null && v !== undefined && isFinite(v) && (!m.src || m.src(d) === from)) vals.push(+v); });
    var u = mean(vals), se2 = vals.length > 1 ? vals.reduce(function (t, v) { return t + (v - u) * (v - u); }, 0) / (vals.length - 1) / vals.length : 0; // how far days alone move the average
    return { v: vals.length >= MIN_DAYS ? (m.roll || mean)(vals) : null, n: vals.length, se2: m.roll ? se2 * 1.57 : se2 };
  }

  // Any reading at all in these days, whatever its source: tells "nothing recorded" from "measured differently".
  function any(m, days) { return !!m.src && days.filter(function (d) { var v = m.get(d); return v !== null && v !== undefined && isFinite(v); }).length >= MIN_DAYS; }

  /* mon: 'YYYY-MM'. today: 'YYYY-MM-DD' (the month under way stops there).
     read: { sleep(d), readiness(d) } giving a score or null. */
  function month(S, mon, today, read) {
    var prevMon = shift(mon, -1), days = daysOf(mon, today), prevDays = daysOf(prevMon, today);
    var C = compare(S, days, prevDays, read, today);
    var ringDays = days.filter(function (d) { return S.days && S.days[d] && S.days[d].total !== undefined; }).length;
    return {
      mon: mon, name: name(mon), prevName: name(prevMon), soFar: !!today && monthOf(today) === mon, days: days.length, ringDays: ringDays,
      rows: C.rows, lines: C.lines, best: C.best
    };
  }
  // Two runs of days, the second the one before: rows of what changed, the top lines and the best night.
  // today: the day still under way, left out of steps and of the per-week counts, which grow until it is over.
  function compare(S, days, prevDays, read, today) {
    var rows = [], over = days.filter(function (d) { return d !== today; });
    measures(S, read).forEach(function (m) {
      var on = m.week || m.running ? over : days, from = mainSource(m, on), a = roll(m, S, on, from), b = roll(m, S, prevDays, from);
      if (a.v === null) return;
      var r = { k: m.k, label: m.label, now: m.fmt(a.v), before: b.v === null ? null : m.fmt(b.v), n: a.n, change: null, tone: 'same' };
      if (b.v === null && any(m, prevDays)) r.apart = true; // the time before was measured another way, so the two aren't compared
      if (b.v !== null) {
        // The change is between the two numbers on the page, so 47 after 67 is down 20 and never 21.
        var av = shown(m, a.v), bv = shown(m, b.v), x = av - bv, rel = bv ? Math.abs(x / bv) : 0;
        var small = m.k === 'bed' ? Math.abs(x) < 10 : m.abs ? Math.abs(x) < (m.k === 'active' || m.k === 'drinks' || m.k === 'mood' ? 0.25 : 1.5) : b.v === 0 ? x === 0 : rel < (m.k === 'hrv' || m.k === 'exMin' ? 0.1 : 0.03); // a week's HRV swings this much by itself
        // Days go up and down by themselves, and so do their averages. Within one and a half standard errors nothing is said to have moved.
        var swing = !small && !m.week && Math.abs(a.v - b.v) < 1.5 * Math.sqrt(a.se2 + b.se2);
        if (swing) r.change = 'a usual swing';
        else if (!small) {
          r.change = m.diff ? (m.k === 'bed' ? m.diff(x) : (x > 0 ? 'up ' : 'down ') + m.diff(x))
            : m.abs ? (x > 0 ? 'up ' : 'down ') + m.fmt(Math.abs(x)) + (m.unit === ' points' && Math.abs(x) === 1 ? ' point' : m.unit || '')
            : b.v === 0 ? (x > 0 ? 'up ' : 'down ') + m.fmt(Math.abs(x))
            : (x > 0 ? 'up ' : 'down ') + Math.round(rel * 100) + '%';
          r.tone = !m.better ? 'neutral' : (x > 0) === (m.better > 0) ? 'better' : 'worse';
          r.size = m.k === 'bed' ? Math.abs(x) / 60 : m.abs ? Math.abs(x) / 5 : b.v === 0 ? 1 : rel;
        } else r.change = 'about the same';
      }
      rows.push(r);
    });
    // A short top line: the two clearest gains and the clearest slip.
    var up = rows.filter(function (r) { return r.tone === 'better'; }).sort(function (a, b) { return b.size - a.size; }).slice(0, 2);
    var down = rows.filter(function (r) { return r.tone === 'worse'; }).sort(function (a, b) { return b.size - a.size; }).slice(0, 1);
    var lines = up.concat(down, rows.filter(r => r.tone === 'neutral').sort((a, b) => b.size - a.size)).slice(0,3).map(function (r) { return r.label + ' ' + r.change; });
    // Best night by sleep score, if there is one.
    var best = null;
    days.forEach(function (d) { var s = S.days && S.days[d] ? read.sleep(d) : null; if (s !== null && s !== undefined && (!best || s > best.v)) best = { d: d, v: s }; });
    return { rows: rows, lines: lines, best: best };
  }

  /* The weekly review: the last full week, Monday to Sunday, against the week before. end: that Sunday. */
  function lastSunday(today) { var d = new Date(today + 'T12:00:00Z'), back = d.getUTCDay() || 7; return addDays(today, -back); }
  function weekDays(end) { var out = []; for (var i = 6; i >= 0; i--) out.push(addDays(end, -i)); return out; }
  function week(S, end, read) {
    var days = weekDays(end), prev = weekDays(addDays(end, -7)), C = compare(S, days, prev, read);
    return { end: end, start: days[0], rows: C.rows, lines: C.lines, best: C.best, changes: changes(S, days, prev),
      ringDays: days.filter(function (d) { return S.days && S.days[d] && S.days[d].total !== undefined; }).length, logDays: days.filter(function (d) { return LS.forDay(S, d).length > 0; }).length };
  }
  // What changed in the log: supplements started or stopped, new tags and symptoms, the ones that came up most.
  function changes(S, days, prev) {
    var from = days[0], to = days[days.length - 1];
    function names(type, a, b, pick) {
      var m = {}; LS.ofType(S, type).forEach(function (e) { if (e.day < a || e.day > b) return; var k = pick(e); if (!k) return; k = String(k); var key = k.toLowerCase(); m[key] = m[key] || { name: k, days: {} }; m[key].days[e.day] = 1; });
      Object.keys(m).forEach(function (k) { m[k].n = Object.keys(m[k].days).length; }); return m;
    }
    var dose = function (e) { return e.skipped ? null : e.name; }; // a dose skipped on purpose was not taken
    var supNow = names('supplement', from, to, dose), supPrev = names('supplement', prev[0], prev[prev.length - 1], dose);
    var tag = function (e) { return e.status === 'yes' ? LS.tagName(e.name) : null; };
    var tagNow = names('dailyTag', from, to, tag), tagOld = names('dailyTag', '', addDays(from, -1), tag);
    var symNow = names('symptom', from, to, function (e) { return e.name; }), symOld = names('symptom', '', addDays(from, -1), function (e) { return e.name; });
    // First time in the log, ever: it says nothing about when someone began taking it.
    var supEver = names('supplement', '', addDays(from, -1), dose);
    var started = Object.keys(supNow).filter(function (k) { return !supEver[k]; }).map(function (k) { return supNow[k].name; });
    var stopped = Object.keys(supPrev).filter(function (k) { return supPrev[k].n >= 3 && !supNow[k]; }).map(function (k) { return supPrev[k].name; });
    var fresh = Object.keys(tagNow).filter(function (k) { return !tagOld[k]; }).map(function (k) { return tagNow[k].name; })
      .concat(Object.keys(symNow).filter(function (k) { return !symOld[k] && !tagNow[k]; }).map(function (k) { return symNow[k].name; }));
    var top = Object.keys(tagNow).map(function (k) { return tagNow[k]; }).concat(Object.keys(symNow).filter(function (k) { return !tagNow[k]; }).map(function (k) { return symNow[k]; }))
      .filter(function (t) { return t.n >= 3; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 3).map(function (t) { return t.name + ' on ' + t.n + ' days' + (fresh.indexOf(t.name) >= 0 ? ', new' : ''); });
    // Each name once: one that came up most says there that it is new.
    fresh = fresh.filter(function (n) { return !top.some(function (x) { return x.indexOf(n + ' on ') === 0; }); });
    return { started: started, stopped: stopped, fresh: fresh.slice(0, 6), top: top };
  }

  // The month a look-back should open on: the one that just ended, for the first week of a month.
  function defaultMonth(today) { var m = monthOf(today); return +today.slice(8, 10) <= 7 ? shift(m, -1) : m; }

  var api = { week: week, lastSunday: lastSunday, changes: changes, compare: compare, month: month, defaultMonth: defaultMonth, shift: shift, name: name, MIN_DAYS: MIN_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLookback = api;
})(this);

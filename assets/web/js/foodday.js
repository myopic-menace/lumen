/* Food by your own day (0.89, Dec 20 2026). Ev drinks a Huel shake at 7, 9, 11, 1 and 1:50 and doesn't think in
   breakfast, lunch and dinner; his wife does. So each phone picks how its Food page is laid out:
     timeline  just what you ate, in time order (the default since 0.92: Ev wants meals and set times opt-in)
     meals     Breakfast, Lunch, Dinner and Snacks (how Lumen worked before 0.92)
     times     your own routines: a food at set times, each one a tap ("11:00 Shake")
   A routine is { id, food (saved food id), name, label, times: ['07:00', ...], remind }. A logged entry belongs to a
   slot through e.slot = '<routine id>@HH:MM'. Skipping a slot (or a meal) is S.foodSkip[day] = [keys]; skipped is
   never shown as missed, and nothing here ever counts against you. Pure logic only: app.js draws it. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  // Keep late-night slots after the evening, even on a daylight-saving transition.
  function dayMinute(S, t) {
    var m = mins(t);
    return m < LS.dayStartOf(S) ? m + 1440 : m;
  }
  var MODES = ['meals', 'times', 'timeline'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function mins(t) { var p = String(t).split(':'); return +p[0] * 60 + +p[1]; }
  function okTime(t) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t)); }
  function settings(S) {
    var f = S.foodDay || {};
    return { mode: MODES.indexOf(f.mode) >= 0 ? f.mode : 'timeline', routines: Array.isArray(f.routines) ? f.routines.filter(function (r) { return r && r.id && !r.del; }) : [] };
  }
  // "Huel Shake" -> "Shake"; the label a slot is called by ("11:00 Shake").
  function labelOf(r) {
    var l = String(r.label || '').trim();
    if (l) return l;
    var w = String(r.name || 'Food').trim().split(/\s+/);
    return w[w.length - 1].charAt(0).toUpperCase() + w[w.length - 1].slice(1);
  }
  // 13:50 -> "1:50", the way the times are said aloud.
  function short(t) { var m = mins(t), h = Math.floor(m / 60) % 12 || 12; return h + ':' + pad(m % 60); }
  function clock(t) { var m = mins(t); return short(t) + (m < 720 ? ' AM' : ' PM'); }
  function slotName(r, t) { return short(t) + ' ' + labelOf(r); }
  function key(r, t) { return r.id + '@' + t; }
  function skips(S, day) { return (S.foodSkip && S.foodSkip[day]) || []; }
  function setSkip(S, day, k, on) {
    S.foodSkip = S.foodSkip || {};
    var l = (S.foodSkip[day] || []).filter(function (x) { return x !== k; });
    if (on) l.push(k);
    if (l.length) S.foodSkip[day] = l; else delete S.foodSkip[day];
    // Keep two weeks; older skips mean nothing to anyone.
    var keys = Object.keys(S.foodSkip).sort();
    while (keys.length > 14) delete S.foodSkip[keys.shift()];
  }
  // How long a slot nobody touched stays asked for. After that it was not eaten, and the next one gets its turn.
  var WAIT = 120;
  /* The slots of one day, in time order across routines.
     state: done (an entry has this slot), skipped, due (the latest open slot that has come, or comes within 15
     minutes, for up to two hours and only while nothing after it is ticked or skipped), open (one that went by without
     being logged; it can still be ticked on the Food page), later (still to come). On a past day nothing is due or later. */
  function slots(S, day, entries, nowStamp) {
    var st = settings(S), sk = skips(S, day), current = nowStamp && LS.dayOf(S, nowStamp);
    var isToday = current === day, past = current && day < current;
    var nowM = isToday ? dayMinute(S, nowStamp.slice(11, 16)) : past ? 1e9 : -1;
    var byKey = {};
    (entries || []).forEach(function (e) { if (e && e.type === 'food' && !e.del && e.slot && !byKey[e.slot]) byKey[e.slot] = e; });
    var out = [];
    st.routines.forEach(function (r) {
      (r.times || []).filter(okTime).forEach(function (t) {
        var k = key(r, t), e = byKey[k], minute = dayMinute(S, t);
        out.push({ key: k, routine: r, time: t, min: minute, name: slotName(r, t), entry: e || null, state: e ? 'done' : sk.indexOf(k) >= 0 ? 'skipped' : minute <= nowM + 15 ? 'open' : 'later' });
      });
    });
    out.sort(function (a, b) { return a.min - b.min || String(a.key).localeCompare(String(b.key)); });
    if (isToday) {
      var open = out.filter(function (s) { return s.state === 'open'; });
      var last = open[open.length - 1], after = last && out.some(function (s) { return s.min > last.min && (s.state === 'done' || s.state === 'skipped'); });
      if (last && !after && nowM - last.min <= WAIT) last.state = 'due';
    }
    return out;
  }
  // For the Today card: the slot that is due, or the next one within the hour. Null when there is nothing to do.
  function next(list, nowStamp, S) {
    var nowM = dayMinute(S, nowStamp.slice(11, 16));
    var due = list.filter(function (s) { return s.state === 'due'; })[0];
    if (due) return due;
    return list.filter(function (s) { return s.state === 'later' && s.min - nowM <= 60; })[0] || null;
  }
  function count(list) { return { done: list.filter(function (s) { return s.state === 'done'; }).length, all: list.length }; }
  /* Notifications for the next `days` days: one per slot of a routine with reminders on, not for a slot already
     done or skipped. Key f:<routine id>:<day>:<HHMM>, so the phone can give it a Had It button. */
  function reminders(S, now, days, forDay, today) {
    var st = settings(S), out = [];
    if (st.mode !== 'times') return out;
    for (var i = 0; i < days; i++) {
      var p = today.split('-'), d0 = new Date(+p[0], +p[1] - 1, +p[2] + i), day = d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-' + pad(d0.getDate());
      var list = i === 0 ? slots(S, day, forDay(day), null) : null;
      st.routines.forEach(function (r) {
        if (!r.remind) return;
        (r.times || []).filter(okTime).forEach(function (t) {
          if (list && list.some(function (s) { return s.key === key(r, t) && (s.state === 'done' || s.state === 'skipped'); })) return;
          var at = new Date(LS.stampFor(S, day, t)).getTime();
          if (at > now) out.push({ at: at, key: 'f:' + r.id + ':' + day + ':' + t.replace(':', ''), title: slotName(r, t), text: r.name, taken: true });
        });
      });
    }
    return out;
  }
  function find(S, id) { return settings(S).routines.filter(function (r) { return r.id === id; })[0] || null; }
  function cleanTimes(list) {
    var seen = {};
    return (list || []).filter(function (t) { if (!okTime(t) || seen[t]) return false; seen[t] = 1; return true; }).sort();
  }
  var api = { MODES: MODES, settings: settings, slots: slots, next: next, count: count, reminders: reminders, find: find, labelOf: labelOf,
    short: short, clock: clock, slotName: slotName, key: key, skips: skips, setSkip: setSkip, okTime: okTime, cleanTimes: cleanTimes, mins: mins, dayMinute: dayMinute };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenFoodDay = api;
})(this);

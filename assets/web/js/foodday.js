/* Food by your own day (0.89, Dec 20 2026). Ev drinks a Huel shake at 7, 9, 11, 1 and 1:50 and doesn't think in
   breakfast, lunch and dinner; his wife does. So each phone picks how its Food page is laid out:
     timeline  just what you ate, in time order (the default since 0.92: Ev wants meals and set times opt-in)
     meals     Breakfast, Lunch, Dinner and Snacks (how Lumen worked before 0.92)
     times     your own routines: a food at set times, each one a tap ("11:00 Shake")
   A routine is { id, food (saved food id), name, label, times: ['07:00', ...], remind }. A logged entry belongs to a
   slot through e.slot = '<routine id>@HH:MM', or, since 0.113.1, because it is the routine's food logged any other way
   (search, scan, voice, a favorite) near that time: see fill(). That match is worked out each time, never saved. Skipping a slot (or a meal) is S.foodSkip[day] = [keys]; skipped is
   never shown as missed, and nothing here ever counts against you. Pure logic only: app.js draws it. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var LD = root.LumenDay || (typeof require === 'function' ? require('./dayshift.js') : null);
  var MP = root.LumenMealPlan || (typeof require === 'function' ? require('./mealplan.js') : null);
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
  function words(name) { return String(name || '').toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean); }
  // Any Huel you drink is the same bottle, whatever flavor or edition was picked; Huel's bars, pots and greens are not.
  function huelDrink(w) { return w.indexOf('huel') >= 0 && (/\b(?:drink|shake|bottled?|rtd|powder|edition)\b/.test(w.join(' ')) && !/\bbars?\b/.test(w.join(' ')) || !/\b(bars?|hot|savou?ry|pasta|noodles?|mac|granola|cookies?|snacks?|greens|gummies|vitamins?)\b/.test(w.join(' '))); }
  // Words that change the flavor or the package, not the food.
  var LOOSE = /^(chocolate|vanilla|strawberry|banana|berry|coffee|caramel|salted|mocha|flavou?r|flavou?red|bottle|bottled|shake|drink|ready|to|powder|edition)$/;
  function sameFood(a, b) {
    var x = words(a), y = words(b), core = function (w) { return w.filter(function (t) { return !LOOSE.test(t); }).sort().join(' '); };
    if (!x.length || !y.length) return false;
    return x.join(' ') === y.join(' ') || huelDrink(x) && huelDrink(y) || !!core(x) && core(x) === core(y);
  }
  // "Huel Shake" -> "Shake"; the label a slot is called by ("11:00 Shake"). "Huel Black Edition" is a Huel, not an Edition.
  function labelOf(r) {
    var l = String(r.label || '').trim();
    if (l) return l;
    var n = words(r.name);
    if (huelDrink(n) && n[n.length - 1] !== 'shake') return 'Huel';
    var w = String(r.name || 'Food').trim().split(/\s+/);
    // "Oat Drink - Black Edition" ends in the package, not the food, and so does "Soylent 2.0": the first word says more.
    if (w.length > 1 && (/^(?:edition|powder|drink|bottle|pack|flavou?r(?:ed)?|ready-to-drink|rtd|mix|blend|original|\W.*|.*\d.*)$/i.test(w[w.length - 1]))) w = w.slice(0, 1);
    return w[w.length - 1].charAt(0).toUpperCase() + w[w.length - 1].slice(1);
  }
  // 13:50 -> "1:50", the way the times are said aloud.
  function short(t) { var m = mins(t), h = Math.floor(m / 60) % 12 || 12; return h + ':' + pad(m % 60); }
  function clock(t) { var m = mins(t); return short(t) + (m < 720 ? ' AM' : ' PM'); }
  function slotName(r, t) { return short(t) + ' ' + labelOf(r); }
  function key(r, t) { return r.id + '@' + t; }
  function hhmm(m) { m = (m % 1440 + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  /* A routine's times on one day: [{ t, min, time, drop }]. t is the saved time and names the slot; time is when it falls
     that day. After a late start (0.117) each moves by as much as the day did, and none goes past the usual last time.
     That last time itself stays if the one before it leaves the routine's own smallest gap; the rest drop, never stacked.
     A food with one time a day only moves when you slept through it. */
  function dayTimes(S, r, day) {
    var by = LD.shiftOn(S, day), l = (r.times || []).filter(okTime).map(function (t) { return { t: t, min: dayMinute(S, t), time: t }; }).sort(function (a, b) { return a.min - b.min; });
    if (!by || !l.length) return l;
    var last = l[l.length - 1], end = last.min, gap = 1440, kept = null;
    if (l.length === 1) { if (end < LD.wokeAt(S, day)) { last.min += by; last.time = hhmm(last.min); } return l; }
    l.forEach(function (x, i) { if (i) gap = Math.min(gap, x.min - l[i - 1].min); });
    l.forEach(function (x) {
      if (x.min + by <= end) { x.min += by; x.time = hhmm(x.min); kept = x; }
      else if (x !== last || end < LD.wokeAt(S, day) || kept && end - kept.min < Math.max(30, gap)) x.drop = true;
    });
    return l;
  }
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
  // How far from a slot's time (early or late, in minutes) the food can be logged and still count as that slot.
  var NEAR = 120;
  /* Entries of the routine's food that nobody tied to a slot fill its empty ones, each entry one slot, in order: as many
     as fit within NEAR, then the closest times. A skipped slot can fill too, since having it after all beats the skip. */
  function fill(S, r, open, free) {
    var saved = ((S.items && S.items.food) || []).filter(function (i) { return i && i.id === r.food; })[0], names = [r.name, saved && saved.name].concat(saved && Array.isArray(saved.was) ? saved.was : []);
    var es = free.filter(function (e) { return names.some(function (n) { return sameFood(n, e.name); }); })
      .map(function (e) { return { e: e, min: dayMinute(S, String(e.at).slice(11, 16)) }; }).sort(function (a, b) { return a.min - b.min; });
    var n = es.length, m = open.length, best = [], i, j;
    for (i = 0; i <= n; i++) { best.push([]); for (j = 0; j <= m; j++) best[i].push(0); }
    function gain(i, j) { var d = Math.abs(es[i].min - open[j].min); return d <= NEAR ? 1e5 - d : -1; }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) {
      var g = gain(i, j);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], g < 0 ? 0 : g + best[i + 1][j + 1]);
    }
    for (i = 0, j = 0; i < n && j < m;) {
      var w = gain(i, j);
      if (w >= 0 && best[i][j] === w + best[i + 1][j + 1]) { open[j].entry = es[i].e; open[j].state = 'done'; free.splice(free.indexOf(es[i].e), 1); i++; j++; }
      else if (best[i][j] === best[i][j + 1]) j++;
      else i++;
    }
  }
  /* Other food fits into the plan (0.115.1), when the routines are how you eat (MAIN kcal or more planned a day).
     First by time: a sitting of a third of a serving or more closes the empty slot nearest to it, if that is within the
     hour after or was still being asked for, and any other slot still being asked for. A meal at 12:30 means no 1:00 one.
     Then by calories: what you ate beyond the plan closes more empty slots, the earliest first, each once more than half
     of it is covered, so the later ones carry the rest of your usual day. Food with no calories saved counts only by its time
     (0.134: a lunch typed by name still stands in for the 1:00 one), and not at all when it is a drink. A skip lowers what was eaten, and nothing is ever added.
     Worked out from the entries each time, so an edit or a delete puts it right by itself. */
  var DRINK = /\b(water|coffee|tea|latte|espresso|soda|seltzer|gum|creatine|electrolytes?|vitamins?|supplements?)\b/i;
  var MAIN = 1200, SERVING = 150, REST = 60, SITTING = 30;
  // Food outside the slots, joined into sittings: things eaten within half an hour of each other are one meal.
  function sittings(S, out, entries) {
    var used = {}, known = {}, list = [];
    out.forEach(function (s) { known[s.key] = 1; if (s.entry) used[s.entry.id] = 1; });
    (entries || []).filter(function (e) { return e && e.type === 'food' && !e.del && e.at && (e.kcal > 0 || !Number.isFinite(e.kcal) && !DRINK.test(e.name || '')) && !used[e.id] && !(e.slot && known[e.slot]); })
      .map(function (e) { return { min: dayMinute(S, String(e.at).slice(11, 16)), kcal: +e.kcal || 0, unknown: !Number.isFinite(e.kcal) }; })
      .sort(function (a, b) { return a.min - b.min; })
      .forEach(function (e) { var l = list[list.length - 1]; if (l && e.min - l.min <= SITTING) { l.min = e.min; l.kcal += e.kcal; l.unknown = l.unknown || e.unknown; } else list.push(e); });
    return list;
  }
  /* A planned meal (0.117, mealplan.js) saves its calories ahead: as many slots close as it covers, rounded to whole
     servings. Ones that already went by come first, then whichever leaves the shortest wait between what is left, so the
     rest stay spread out up to the meal. What a late start or a skip already freed is used before any slot closes. */
  function hold(S, out, plans, kcal, freed) {
    var closed = 0;
    plans.forEach(function (p) {
      var rem = p.kcal - freed; freed = Math.max(0, -rem);
      while (rem > 0) {
        var live = out.filter(function (s) { return s.state !== 'covered' && s.state !== 'skipped'; });
        if (!live.length) return;
        var pts = live.map(function (s) { return s.min; }).concat(plans.map(function (x) { return dayMinute(S, x.at); }), out[0].min - 300); // the first of the day is the last to go
        var end = out[out.length - 1].min; if (!pts.some(function (m) { return m > end; })) pts.push(end + 120);
        var best = live.filter(function (s) { var k = kcal[s.routine.id]; return s.state !== 'done' && k >= SERVING && rem > k / 2; }).map(function (s) {
          var before = -1e9, after = 1e9;
          pts.forEach(function (m) { if (m < s.min) before = Math.max(before, m); else if (m > s.min) after = Math.min(after, m); });
          return { s: s, wait: s.stale ? -1 : after - before };
        }).sort(function (a, b) { return a.wait - b.wait || (a.wait < 0 ? a.s.min - b.s.min : b.s.min - a.s.min); })[0];
        if (!best) return;
        best.s.state = 'covered'; best.s.plan = p.name; closed += kcal[best.s.routine.id]; rem -= kcal[best.s.routine.id];
      }
    });
    return closed;
  }
  /* What was eaten for each planned meal: the food logged from it, or other food within an hour and a half before its
     time and three hours after. Returns [{ plan, entries }]. */
  function planned(S, day, entries) {
    var st = settings(S), taken = {}, plans = MP.list(S, day);
    var foods = (entries || []).filter(function (e) { return e && e.type === 'food' && !e.del && e.at; });
    return plans.map(function (p) {
      var m = dayMinute(S, p.at), tied = foods.some(function (e) { return e.plan === p.id; });
      var l = foods.filter(function (e) {
        if (taken[e.id] || e.plan && e.plan !== p.id) return false;
        var d = dayMinute(S, String(e.at).slice(11, 16)) - m;
        if (e.plan !== p.id && (d < -90 || d > 180 || e.slot || !tied && Number.isFinite(e.kcal) && e.kcal < 100 || st.routines.some(function (r) { return sameFood(r.name, e.name); }))) return false;
        return taken[e.id] = true;
      });
      return { plan: p, entries: l };
    });
  }
  function cover(S, day, out, entries, dropped) {
    var kcal = {}, plan = 0, extra = 0, freed = 0;
    settings(S).routines.forEach(function (r) {
      var it = ((S.items && S.items.food) || []).filter(function (i) { return i && i.id === r.food && !i.del; })[0];
      kcal[r.id] = it && it.kcal > 0 ? +it.kcal : 0;
    });
    out.concat(dropped).forEach(function (s) { plan += kcal[s.routine.id]; });
    if (plan < MAIN) return;
    (entries || []).forEach(function (e) { if (e && e.type === 'food' && !e.del && e.kcal > 0) extra += +e.kcal; });
    out.forEach(function (s) {
      var k = kcal[s.routine.id];
      if (s.state === 'done') extra -= k && Number.isFinite(s.entry.kcal) ? k : s.entry.kcal > 0 ? s.entry.kcal : 0;
      else if (s.state === 'skipped') { extra -= k; freed += k; }
    });
    dropped.forEach(function (s) { extra -= kcal[s.routine.id]; freed += kcal[s.routine.id]; });
    var meals = planned(S, day, entries), ate = {};
    if (meals.length && out.length) {
      meals.forEach(function (m) {
        extra += Math.max(0, m.plan.kcal - m.entries.reduce(function (n, e) { return n + (e.kcal > 0 ? +e.kcal : 0); }, 0));
        m.entries.forEach(function (e) { ate[e.id] = 1; });
      });
      var closed = hold(S, out, meals.map(function (m) { return m.plan; }), kcal, freed);
      extra -= closed;
      // A planned meal that already made its room doesn't close the slot beside it as well.
      if (closed) entries = entries.filter(function (e) { return !ate[e.id]; });
    }
    sittings(S, out, entries).forEach(function (m) {
      var near = out.filter(function (s) {
        var k = kcal[s.routine.id];
        return (s.state === 'open' || s.state === 'later') && k >= SERVING && (m.unknown || m.kcal >= k / 3) && s.min < m.min + REST && s.min >= m.min - WAIT;
      }).sort(function (a, b) { return Math.abs(a.min - m.min) - Math.abs(b.min - m.min) || a.min - b.min; });
      near.forEach(function (s, i) { if (!i || s.min <= m.min) { s.state = 'covered'; if (!m.unknown) extra -= kcal[s.routine.id]; } });
    });
    out.forEach(function (s) {
      var k = kcal[s.routine.id];
      if (s.state !== 'done' && s.state !== 'covered' && s.state !== 'skipped' && k >= SERVING && extra > k / 2) { s.state = 'covered'; extra -= k; }
    });
  }
  /* The slots of one day, in time order across routines.
     state: done (an entry has this slot), skipped, covered (other food stands in for it), due (the latest open slot whose time has come, for up to two hours and
     only while nothing after it is ticked or skipped), open (one that went by without being logged; it can still be
     ticked on the Food page), later (still to come, never asked about early). On a past day nothing is due or later. */
  function slots(S, day, entries, nowStamp) {
    var st = settings(S), sk = skips(S, day), current = nowStamp && LS.dayOf(S, nowStamp);
    var isToday = current === day, past = current && day < current;
    var nowM = isToday ? dayMinute(S, nowStamp.slice(11, 16)) : past ? 1e9 : -1;
    var byKey = {};
    (entries || []).forEach(function (e) { if (e && e.type === 'food' && !e.del && e.slot && !byKey[e.slot]) byKey[e.slot] = e; });
    var out = [], dropped = [];
    st.routines.forEach(function (r) {
      dayTimes(S, r, day).forEach(function (x) {
        var k = key(r, x.t), e = byKey[k], minute = x.min;
        if (x.drop && !e) { dropped.push({ routine: r }); return; }
        out.push({ key: k, routine: r, time: x.time, min: minute, stale: nowM - minute > WAIT, name: slotName(r, x.time), entry: e || null, state: e ? 'done' : sk.indexOf(k) >= 0 ? 'skipped' : minute <= nowM ? 'open' : 'later' });
      });
    });
    out.sort(function (a, b) { return a.min - b.min || String(a.key).localeCompare(String(b.key)); });
    var known = {}; out.forEach(function (s) { known[s.key] = 1; });
    var free = (entries || []).filter(function (e) { return e && e.type === 'food' && !e.del && e.at && !(e.slot && known[e.slot]); });
    if (free.length) st.routines.forEach(function (r) { fill(S, r, out.filter(function (s) { return s.routine === r && !s.entry; }), free); });
    cover(S, day, out, entries, dropped);
    if (isToday) {
      var open = out.filter(function (s) { return s.state === 'open'; });
      var last = open[open.length - 1], after = last && out.some(function (s) { return s.min > last.min && (s.state === 'done' || s.state === 'skipped'); });
      if (last && !after && nowM - last.min <= WAIT) last.state = 'due';
    }
    return out;
  }
  // For the Today card: the slot that is due. Null between times: Today never asks ahead (Ev, Dec 22 2026).
  function next(list) { return list.filter(function (s) { return s.state === 'due'; })[0] || null; }
  function count(list) { return { done: list.filter(function (s) { return s.state === 'done'; }).length, all: list.filter(function (s) { return s.state !== 'covered'; }).length }; }
  /* Notifications for the next `days` days: one per slot of a routine with reminders on, not for a slot already
     done, skipped or covered by other food. Key f:<routine id>:<day>:<HHMM>, so the phone can give it a Had It button. */
  function reminders(S, now, days, forDay, today) {
    var st = settings(S), out = [];
    if (st.mode !== 'times') return out;
    for (var i = 0; i < days; i++) {
      var p = today.split('-'), d0 = new Date(+p[0], +p[1] - 1, +p[2] + i), day = d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-' + pad(d0.getDate());
      var list = i === 0 || MP.list(S, day).length ? slots(S, day, forDay(day), i === 0 ? LS.localStamp(new Date(now)) : null) : null;
      st.routines.forEach(function (r) {
        if (!r.remind) return;
        dayTimes(S, r, day).forEach(function (x) {
          var t = x.t;
          if (x.drop || list && list.some(function (s) { return s.key === key(r, t) && (s.state === 'done' || s.state === 'skipped' || s.state === 'covered'); })) return;
          var at = new Date(LS.stampFor(S, day, x.time)).getTime();
          if (at > now) out.push({ at: at, key: 'f:' + r.id + ':' + day + ':' + t.replace(':', ''), title: slotName(r, x.time), text: r.name, taken: true, act: 'log' });
        });
      });
    }
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  function find(S, id) { return settings(S).routines.filter(function (r) { return r.id === id; })[0] || null; }
  function cleanTimes(list) {
    var seen = {};
    return (list || []).filter(function (t) { if (!okTime(t) || seen[t]) return false; seen[t] = 1; return true; }).sort();
  }
  var api = { huelDrink: huelDrink, words: words, MODES: MODES, settings: settings, slots: slots, next: next, count: count, reminders: reminders, planned: planned, find: find, labelOf: labelOf, sameFood: sameFood,
    short: short, clock: clock, slotName: slotName, key: key, skips: skips, setSkip: setSkip, okTime: okTime, cleanTimes: cleanTimes, mins: mins, dayMinute: dayMinute };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenFoodDay = api;
})(this);

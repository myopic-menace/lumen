/* Lumen self-checking habits. A habit can carry a rule (h.auto) that Lumen checks against data it already has,
   so it ticks itself: steps, active calories, hours asleep, in bed by a time, last meal some hours before bed,
   a workout of some minutes, or every supplement dose taken.
   Each day comes out as met, miss, open (today, not there yet) or unknown. A day with no data is unknown, never a
   miss: it goes into h.nodata, which counts like a skipped day, so a missing sync never breaks a streak.
   Plain JS, no DOM. The app passes in what only it knows (supplement doses for a day). */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var MP = root.LumenMealPlan || (typeof require === 'function' ? require('./mealplan.js') : null);
  var HB = root.LumenHabits || (typeof require === 'function' ? require('./habits.js') : null);
  var LOOK = 14; // days checked back from today: late syncs and edits land within this

  // kind -> what it reads, how it is said, and its number's unit.
  var RULES = {
    steps: { label: 'Steps reach', unit: 'steps', def: 8000, min: 100, max: 100000 },
    activeCal: { label: 'Active calories reach', unit: 'kcal', def: 400, min: 10, max: 10000 },
    sleep: { label: 'Asleep at least', unit: 'hours', def: 7, min: 1, max: 14 },
    bed: { label: 'In bed by', unit: 'time', def: 1350 },
    meal: { label: 'Last meal before bed, at least', unit: 'hours', def: 3, min: 0.5, max: 12 },
    workout: { label: 'Workout of at least', unit: 'minutes', def: 20, min: 1, max: 600 },
    supps: { label: 'Every supplement dose taken', unit: '' }
  };

  function addDays(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  // Clock minutes of a stamp, with times before noon counted past midnight so a late bedtime sorts as late.
  function bedMin(iso) { var m = /T(\d\d):(\d\d)/.exec(iso || ''); if (!m) return null; var t = +m[1] * 60 + +m[2]; return t < 720 ? t + 1440 : t; }
  function at(iso) { var m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(iso || ''); return m ? Date.UTC(+m[1].slice(0, 4), +m[1].slice(5, 7) - 1, +m[1].slice(8, 10), +m[2], +m[3]) : null; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  function valid(rule) {
    if (!rule || !RULES[rule.k]) return null;
    var R = RULES[rule.k], o = { k: rule.k };
    if (rule.k === 'supps') return o;
    if (rule.k === 'bed') { var t = Math.round(+rule.t); if (!(t >= 0 && t < 1440)) return null; o.t = t; return o; }
    var n = +rule.n; if (!(n >= R.min && n <= R.max)) return null; o.n = Math.round(n * 100) / 100;
    // of: only easy (mod), hard (vig) or strength (str) minutes count, for habits that follow a roadmap step.
    if (rule.k === 'workout' && /^(mod|vig|str)$/.test(rule.of)) o.of = rule.of;
    return o;
  }
  function hm(m) { m = ((m % 1440) + 1440) % 1440; var h = Math.floor(m / 60), mm = m % 60, ap = h < 12 ? 'AM' : 'PM'; return (h % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + ' ' + ap; }
  function describe(rule) {
    var r = valid(rule); if (!r) return '';
    if (r.k === 'bed') return 'In bed by ' + hm(r.t);
    if (r.k === 'supps') return 'Every supplement dose taken';
    var n = r.n >= 1000 ? String(r.n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : String(r.n);
    return { steps: n + ' steps', activeCal: n + ' active kcal', sleep: 'Asleep ' + n + '+ hours', meal: 'Last meal ' + n + '+ hours before bed', workout: n + '+ min ' + ({ mod: 'of easy cardio', vig: 'at a hard pace', str: 'of strength' }[r.of] || 'workout') }[r.k];
  }

  // One day for one rule. ctx: { today, supps(day) -> { due, taken, skipped } or null, train(day) -> { mod, vig, str } or null }.
  // Returns 'met' | 'miss' | 'open' | 'unknown'.
  function check(S, rule, day, ctx) {
    var r = valid(rule); if (!r) return 'unknown';
    var isToday = day === ctx.today, days = S.days || {}, D = days[day] || {};
    function reach(v, goal) { if (v === null) return isToday ? 'open' : 'unknown'; return v >= goal ? 'met' : isToday ? 'open' : 'miss'; }
    if (r.k === 'steps') return reach(num(D.steps), r.n);
    if (r.k === 'activeCal') return reach(num(D.activeCal), r.n);
    if (r.k === 'sleep') {
      // Last night is filed under the day you woke up.
      var tot = num(D.total); if (!(tot > 0)) return isToday ? 'open' : 'unknown';
      return tot >= r.n * 3600 ? 'met' : 'miss';
    }
    if (r.k === 'bed' || r.k === 'meal') {
      // Tonight's bedtime is on tomorrow's night.
      var N = days[addDays(day, 1)] || {}, b = bedMin(N.bedStart);
      if (b === null) return isToday ? 'open' : 'unknown';
      if (r.k === 'bed') { var t = r.t < 720 ? r.t + 1440 : r.t; return b <= t ? 'met' : 'miss'; }
      var food = LS.forDay(S, day).filter(function (e) { return e.type === 'food' && e.at; });
      if (!food.length || MP.list(S, day).length) return 'unknown'; // a meal planned ahead is never held against you
      var last = Math.max.apply(null, food.map(function (e) { return at(e.at); })), bed = at(N.bedStart);
      if (last === null || bed === null) return 'unknown';
      return bed - last >= r.n * 3600000 ? 'met' : 'miss';
    }
    if (r.k === 'workout') {
      if (r.of && ctx.train) {
        var tr = ctx.train(day); if (tr && (tr[r.of] || 0) >= r.n) return 'met';
        return isToday ? 'open' : num(D.steps) > 0 || num(D.activeCal) > 0 ? 'miss' : 'unknown';
      }
      var mins = 0, lift = false;
      LS.forDay(S, day).forEach(function (e) { if ((e.type === 'cardio' || e.type === 'workout') && e.min > 0) mins += e.min; if (e.type === 'strength') { lift = true; if (e.min > 0) mins += e.min; } });
      if (mins >= r.n || (lift && !(mins > 0))) return 'met';
      if (isToday) return 'open';
      // No workout logged is only a miss on a day the phone or ring was recording movement; otherwise nobody knows.
      return num(D.steps) > 0 || num(D.activeCal) > 0 ? 'miss' : 'unknown';
    }
    if (r.k === 'supps') {
      var s = ctx.supps ? ctx.supps(day) : null;
      if (!s || !s.due) return 'unknown';
      if (s.taken >= s.due) return 'met';
      if (s.skipped > 0) return 'miss';
      return isToday ? 'open' : 'unknown';
    }
    return 'unknown';
  }

  // Bring every self-checking habit's ticks in line with the data for the last LOOK days. Writes only what changed
  // and says whether anything did, so the caller saves once.
  function sync(S, ctx, opts) {
    var changed = false, from = addDays(ctx.today, -(LOOK - 1));
    LS.items(S, 'habit').forEach(function (x) {
      if (x.archived || !valid(x.auto)) return;
      var start = x.created && x.created > from ? x.created : from, vals = HB.values(S, x.id), nodata = (x.nodata || []).filter(function (d) { return d >= addDays(ctx.today, -400); }), nd0 = JSON.stringify(x.nodata || []);
      var want = {};
      for (var d = start; d <= ctx.today; d = addDays(d, 1)) want[d] = check(S, x.auto, d, ctx);
      Object.keys(want).forEach(function (d) {
        var st = want[d], has = (vals[d] || 0) > 0, i = nodata.indexOf(d);
        if (st === 'met' && !has) { HB.setValue(S, x.id, d, 1, opts); changed = true; }
        if (st !== 'met' && has) { HB.setValue(S, x.id, d, 0, opts); changed = true; }
        if (st === 'unknown' && i < 0) nodata.push(d);
        if (st !== 'unknown' && i >= 0) nodata.splice(i, 1);
      });
      nodata.sort();
      if (JSON.stringify(nodata) !== nd0) { LS.saveItem(S, 'habit', { id: x.id, nodata: nodata }, opts); changed = true; }
    });
    return changed;
  }

  var api = { RULES: RULES, LOOK: LOOK, valid: valid, describe: describe, check: check, sync: sync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenAutoHabit = api;
})(this);

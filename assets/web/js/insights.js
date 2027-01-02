/* Lumen personal comparisons: "on days I did A, how did B look, compared with days I did not?"
   Transparent on purpose: every result shows the period, the size of each group, how many days
   had both things logged, and a reminder that a difference is a hypothesis, not a cause.
   Days where the thing wasn't logged are left out: not logged is never read as "no" (a day with
   no meals logged isn't a fast). Groups smaller than MIN_N are not compared.
   Sleep is assigned to the day you wake up, as the ring data already is.
   Plain JS, no DOM: the app passes in how to read sleep from its ring data. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var MIN_N = 7;

  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(day, n) { if (root.LumenScore) return root.LumenScore.addDays(day, n); var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function mins(at) { return at ? +at.slice(11, 13) * 60 + +at.slice(14, 16) : null; }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function hm(m) { m = Math.round(m); return (m < 600 ? '0' : '') + Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + m % 60; }

  /* Each question: which group a day is in (or null: not logged), and the outcome to compare
     (or null: not measured). Late-evening times past midnight count toward the day before. */
  function questions(S, read, start, end) {
    function inWindow(d) { return d >= start && d <= end; }
    var lastMeal = {}, lastCaff = {}, drinks = {}, energy = {}, mood = {};
    LS.ofType(S, 'food').forEach(function (e) {
      var m = mins(e.at), d = e.at.slice(0, 10); // the calendar date: e.day already moves entries before the day start
      if (m < 240) { m += 1440; d = addDays(d, -1); } // a 1 AM snack belongs to the evening before
      if (!inWindow(d)) return;
      if (lastMeal[d] === undefined || m > lastMeal[d]) lastMeal[d] = m;
    });
    LS.ofType(S, 'caffeine').forEach(function (e) { if (!inWindow(e.day)) return; var m = mins(e.at); if (lastCaff[e.day] === undefined || m > lastCaff[e.day]) lastCaff[e.day] = m; });
    LS.ofType(S, 'alcohol').forEach(function (e) { drinks[e.day] = (drinks[e.day] || 0) + e.drinks; });
    LS.ofType(S, 'mood').forEach(function (e) { if (e.energy !== undefined) energy[e.day] = e.energy; if (e.score !== undefined) mood[e.day] = e.score; });
    var mealCut = median(Object.keys(lastMeal).map(function (d) { return lastMeal[d]; }));
    var caffCut = median(Object.keys(lastCaff).map(function (d) { return lastCaff[d]; }));
    function sleepAfter(d) { return read.sleep(addDays(d, 1)); }   // the night after day d ends on d + 1
    function hrvAfter(d) { return read.hrv(addDays(d, 1)); }
    var Q = [];
    if (mealCut !== null) Q.push({ id: 'lateMeal', question: 'Last meal later than usual: the night\'s sleep score after it',
      a: 'Last meal after ' + hm(mealCut % 1440), b: 'At or before ' + hm(mealCut % 1440), unit: '',
      group: function (d) { return lastMeal[d] === undefined ? null : lastMeal[d] > mealCut ? 'a' : 'b'; }, outcome: sleepAfter });
    if (mealCut !== null) Q.push({ id: 'lateMealEnergy', question: 'Last meal later than usual: your energy the next day',
      a: 'Last meal after ' + hm(mealCut % 1440), b: 'At or before ' + hm(mealCut % 1440), unit: ' of 5',
      group: function (d) { return lastMeal[d] === undefined ? null : lastMeal[d] > mealCut ? 'a' : 'b'; }, outcome: function (d) { var v = energy[addDays(d, 1)]; return v === undefined ? null : v; } });
    if (caffCut !== null) Q.push({ id: 'lateCaffeine', question: 'Caffeine later than usual: the night\'s sleep score after it',
      a: 'Last caffeine after ' + hm(caffCut), b: 'At or before ' + hm(caffCut), unit: '',
      group: function (d) { return lastCaff[d] === undefined ? null : lastCaff[d] > caffCut ? 'a' : 'b'; }, outcome: sleepAfter });
    Q.push({ id: 'alcohol', question: 'Alcohol: the night\'s HRV after it',
      a: 'Any alcohol logged', b: 'Logged none (0 drinks)', unit: ' ms',
      group: function (d) { return drinks[d] === undefined ? null : drinks[d] > 0 ? 'a' : 'b'; }, outcome: hrvAfter });
    var factors = Object.create(null);
    LS.ofType(S, 'dailyTag').forEach(function (e) {
      if (!inWindow(e.day) || (e.status !== 'yes' && e.status !== 'no')) return;
      var k = LS.tagName(e.name).toLowerCase();
      if (!k) return;
      if (!factors[k]) factors[k] = { name: e.name, days: Object.create(null) };
      var prior = factors[k].days[e.day];
      if (!prior || (e.mod || 0) >= (prior.mod || 0)) factors[k].days[e.day] = e;
    });
    for (let day=start; day<=end; day=addDays(day,1)) {
      for (const [key,rule] of LS.tagRules(S,day)) {
        if (!factors[key]) factors[key]={name:rule.name,days:Object.create(null)};
        if (!factors[key].days[day]) factors[key].days[day]={status:rule.mode==='recurring'?'yes':'no',assumed:true};
      }
    }
    Object.keys(factors).forEach(function (k) {
      var t = factors[k];
      const assumed=d=>!!t.days[d]?.assumed;
      function group(d) { var e = t.days[d]; return e ? (e.status === 'yes' ? 'a' : 'b') : null; }
      Q.push({ id: 'tagHrv:' + k, question: t.name + ': Overnight HRV', a: 'Happened', b: 'Didn’t happen', unit: ' ms', group: group, outcome: hrvAfter, assumed, observational: true });
      Q.push({ id: 'tagSleep:' + k, question: t.name + ': Sleep score', a: 'Happened', b: 'Didn’t happen', unit: '', group: group, outcome: sleepAfter, assumed, observational: true });
    });
    var sleepDays = [];
    Object.keys(S.days || {}).forEach(function (d) { if (!inWindow(d)) return; var v = read.sleep(d); if (v !== null && v !== undefined) sleepDays.push(v); });
    var sleepCut = median(sleepDays);
    if (sleepCut !== null) Q.push({ id: 'sleepMood', question: 'Sleep score above your usual: how you felt that day',
      a: 'Sleep score above ' + Math.round(sleepCut), b: 'At or below ' + Math.round(sleepCut), unit: ' of 5',
      group: function (d) { var v = read.sleep(d); return v === null || v === undefined ? null : v > sleepCut ? 'a' : 'b'; }, outcome: function (d) { return mood[d] === undefined ? null : mood[d]; } });
    return Q;
  }

  /* read: { sleep(day) -> score or null, hrv(day) -> ms or null }. period: days back from `end`. */
  function spare(list) { var m = mean(list); return list.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / (list.length - 1); } // sample variance
  function compare(S, read, end, period) {
    period = period || 90;
    var start = addDays(end, -(period - 1)), out = [];
    questions(S, read, start, end).forEach(function (q) {
      var A = [], B = [], logged = 0, inferred=0;
      for (var d = start; d <= end; d = addDays(d, 1)) {
        var g = q.group(d);
        if (!g) continue;
        logged++;
        var v = q.outcome(d);
        if (v === null || v === undefined || !isFinite(v)) continue;
        if (q.assumed && q.assumed(d)) inferred++;
        (g === 'a' ? A : B).push(v);
      }
      var r = { id: q.id, question: q.question, period: { from: start, to: end, days: period },
        groups: [{ label: q.a, n: A.length, mean: mean(A) }, { label: q.b, n: B.length, mean: mean(B) }],
        logged: logged, used: A.length + B.length, unit: q.unit };
      if (q.observational) { r.observational = true; r.assumed=inferred; }
      if (A.length < MIN_N || B.length < MIN_N) r.suppressed = 'Not enough yet: each side needs ' + MIN_N + ' days with both things logged (now ' + A.length + ' and ' + B.length + ').';
      else {
        r.diff = r.groups[0].mean - r.groups[1].mean;
        // The difference's standard error and how many free values it rests on (Welch), for telling it from chance.
        var va = spare(A) / A.length, vb = spare(B) / B.length;
        r.se = Math.sqrt(va + vb);
        r.df = va + vb > 0 ? (va + vb) * (va + vb) / (va * va / (A.length - 1) + vb * vb / (B.length - 1)) : A.length + B.length - 2;
        r.note = 'A pattern to test, not a cause. Other things can differ on these days.';
      }
      out.push(r);
    });
    return out;
  }

  var api = { compare: compare, MIN_N: MIN_N };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenInsights = api;
})(this);

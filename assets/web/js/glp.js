/* Lumen GLP-1 log (0.87): the doses you take and how you feel, nothing more. Off unless turned on (S.glp.on).

   S.glp = { on, name ('GLP-1' unless renamed), dose (text as typed, e.g. '5 mg'), every (days between doses, 7) }.
   Entries are type 'glp': a dose { dose, site, note } or a day's symptoms { symptoms: [..] }.
   Lumen never suggests a dose, a change or a skip: it records what you enter and shows when you said the next one is. */
(function (root) {
  'use strict';

  var SITES = [['belly-left', 'Left belly'], ['belly-right', 'Right belly'], ['thigh-left', 'Left thigh'], ['thigh-right', 'Right thigh'], ['arm-left', 'Left arm'], ['arm-right', 'Right arm']];
  var SYMPTOMS = ['Nausea', 'Less appetite', 'Constipation', 'Diarrhea', 'Reflux', 'Fatigue', 'Headache', 'Injection site'];

  function dnum(d) { return Math.floor(Date.parse(d + 'T12:00:00Z') / 864e5); }
  function dstr(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
  function siteName(k) { var s = SITES.filter(function (x) { return x[0] === k; })[0]; return s ? s[1] : ''; }

  function settings(S) { var g = (S && S.glp) || {}; return { on: !!g.on, name: g.name || 'GLP-1', dose: g.dose || '', every: g.every > 0 ? g.every : 7 }; }
  /* The dose in use: the last one logged, unless the schedule was saved after it. A dose stepped up on the log is the dose
     from then on, so the next form never offers the old one. g.at: when the schedule was last saved. */
  function current(S, log, today) {
    var g = (S && S.glp) || {}, d = doses(log, today)[0];
    return d && d.at > (g.at || '') ? d.dose : g.dose || '';
  }
  function all(log, upTo) { return (log || []).filter(function (e) { return e && !e.del && e.type === 'glp' && (!upTo || e.day <= upTo); }); }
  // Doses, newest first.
  function doses(log, upTo) { return all(log, upTo).filter(function (e) { return e.dose; }).sort(function (a, b) { return b.at < a.at ? -1 : b.at > a.at ? 1 : 0; }); }
  // The day's symptom entry, if any.
  function symptomsOn(log, day) { return all(log).filter(function (e) { return !e.dose && e.day === day && e.symptoms; }).pop() || null; }

  /* When the next dose is, from the last one and how often you said you take it: { day, inDays, last } or null.
     inDays below 0 means that day has passed with no dose logged; the app says when it was, never that it was missed. */
  function next(S, log, today) {
    var d = doses(log, today)[0];
    if (!d) return null;
    var n = dnum(d.day) + settings(S).every;
    return { day: dstr(n), inDays: n - dnum(today), last: d };
  }
  /* Dose days still to come, for the phone's reminders: the next one and every one after it, each at S.glp.remindAt
     (9 AM unless changed). Off until turned on. A dose logged late or early moves them all, because they count from it. */
  function dueDays(S, log, today, n) {
    var g = (S && S.glp) || {}, x = g.on && g.remind === true ? next(S, log, today) : null, out = []; if (!x) return out;
    var ev = settings(S).every, d = dnum(x.day), t = dnum(today); if (d < t) d += Math.ceil((t - d) / ev) * ev;
    for (; d < t + n; d += ev) out.push(dstr(d));
    return out;
  }
  function remindAt(S) { var a = (S && S.glp && S.glp.remindAt) || ''; return /^([01]\d|2[0-3]):[0-5]\d$/.test(a) ? a : '09:00'; }
  /* Since the dose in use started: the oldest dose in the current unbroken run of the same dose text. */
  function doseSince(log, today) {
    var list = doses(log, today); if (!list.length) return null;
    var cur = list[0].dose, since = list[0];
    for (var i = 1; i < list.length && list[i].dose === cur; i++) since = list[i];
    return { dose: cur, since: since.day };
  }
  /* Which days after a dose each symptom gets logged, over the last `weeks`: the top 4 symptoms, each with counts for
     the dose day and the 6 days after ([0..6]), and `peak`: the day after a dose a symptom shows up most, once a
     symptom has been logged on that same day after at least 2 doses. */
  function afterDose(log, today, weeks) {
    var from = dnum(today) - 7 * (weeks || 8), ds = doses(log, today).filter(function (d) { return dnum(d.day) >= from; }).map(function (d) { return dnum(d.day); }).sort(function (a, b) { return a - b; });
    if (!ds.length) return null;
    var c = {};
    all(log, today).forEach(function (e) {
      if (e.dose || !e.symptoms || !e.symptoms.length) return;
      var n = dnum(e.day), base = null;
      ds.forEach(function (x) { if (x <= n) base = x; });
      if (base === null || n - base > 6) return;
      e.symptoms.forEach(function (s) { var a = c[s] = c[s] || [0, 0, 0, 0, 0, 0, 0]; a[n - base]++; });
    });
    var rows = Object.keys(c).map(function (k) { return { name: k, counts: c[k], total: c[k].reduce(function (s, x) { return s + x; }, 0) }; })
      .sort(function (a, b) { return b.total - a.total || a.name.localeCompare(b.name); }).slice(0, 4);
    if (!rows.length) return { rows: [], peak: null, doses: ds.length };
    var top = rows[0], best = 0;
    top.counts.forEach(function (v, i) { if (v > top.counts[best]) best = i; });
    return { rows: rows, doses: ds.length, peak: top.counts[best] >= 2 ? { name: top.name, day: best } : null };
  }

  var api = { dueDays: dueDays, remindAt: remindAt, current: current, SITES: SITES, SYMPTOMS: SYMPTOMS, siteName: siteName, settings: settings, all: all, doses: doses, symptomsOn: symptomsOn, next: next, doseSince: doseSince, afterDose: afterDose };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenGLP = api;
})(this);

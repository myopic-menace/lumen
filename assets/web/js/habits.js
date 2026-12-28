/* Lumen's day and settings helpers: which day it is (a Lumen day starts at S.plan.dayStart, 3 AM unless changed), the
   settings kept in S.plan, and which reminders stay quiet while away. Until 0.146 this file also held habits and
   to-dos; past.js reads what is left of those. Plain JS, no DOM, so Node tests can run it. */
(function (root) {
  'use strict';
  var need = typeof require === 'function', LS = root.LumenStore || (need ? require('./store.js') : null), SC = root.LumenScore || (need ? require('./score.js') : null);
  var addDays = SC.addDays;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // The day of a moment. 1 AM still belongs to the evening before.
  function today(S, now) {
    var ds = settings(S).dayStart, d = new Date(now === undefined ? Date.now() : now);
    var day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    return d.getHours() * 60 + d.getMinutes() < ds ? addDays(day, -1) : day;
  }
  function settings(S) {
    if (!S.plan || typeof S.plan !== 'object') S.plan = {};
    var P = S.plan;
    if (typeof P.dayStart !== 'number') P.dayStart = 180;
    if (P.weekStart !== 'sunday') P.weekStart = 'monday';
    return P;
  }
  // Reminders marked "Quiet while away" (Settings, Away) are left out on days away; the rest go off as usual.
  function awayMuted(S, day, id) {
    var a = S.away;
    return !!a && (a.mute || []).indexOf(id) >= 0 && LS.awayOn(S, day);
  }
  /* What the widget or a reminder did while Lumen was closed is applied once each. The receipts are saved with the log,
     so the same tap can't count twice. */
  function receipts(S, actions) {
    if (!Array.isArray(S.widgetApplied)) S.widgetApplied = [];
    var seen = new Set(S.widgetApplied), n = 0;
    (actions || []).forEach(function (a) {
      if (!a || typeof a.actionId !== 'string' || !a.actionId || seen.has(a.actionId)) return;
      S.widgetApplied.push(a.actionId); seen.add(a.actionId); n++;
    });
    return n;
  }
  var api = { addDays: addDays, today: today, settings: settings, awayMuted: awayMuted, receipts: receipts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHabits = api;
})(this);

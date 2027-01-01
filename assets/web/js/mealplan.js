/* A meal you know is coming (0.117), such as "dinner out at 6". Kept in S.mealPlan[day] = [{ id, name, at, kcal }].
   Food at set times makes room for it (foodday.js cover), and that day's last meal is never held against you. */
(function (root) {
  'use strict';
  var KCAL = 700, KEEP = 14;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function list(S, day) { var l = S.mealPlan && S.mealPlan[day]; return Array.isArray(l) ? l.filter(function (p) { return p && p.id && p.kcal > 0 && /^\d\d:\d\d$/.test(p.at); }) : []; }
  function save(S, day, l) {
    S.mealPlan = S.mealPlan || {};
    if (l.length) S.mealPlan[day] = l.sort(function (a, b) { return a.at.localeCompare(b.at); }); else delete S.mealPlan[day];
    var keys = Object.keys(S.mealPlan).sort();
    while (keys.length > KEEP) delete S.mealPlan[keys.shift()];
  }
  function put(S, day, p) { save(S, day, list(S, day).filter(function (x) { return x.id !== p.id; }).concat(p)); return p; }
  function drop(S, day, id) { save(S, day, list(S, day).filter(function (x) { return x.id !== id; })); }
  /* "dinner out at 6", "7:30 pm sushi, 900 calories", "lunch with Sam tomorrow at noon". now = minutes into today.
     Returns { name, at: 'HH:MM', add: 0 or 1 day ahead, kcal or null, meal: a meal was named }, or null when the words
     are not about something still to come. */
  function parse(text, now) {
    var s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ', kcal = null, add = 0;
    if (/\b(had|ate|eaten|drank|just|earlier|yesterday|this morning)\b/i.test(s)) return null;
    s = s.replace(/[\s,(]+(?:for |about |around |~)*(\d{1,2},?\d{3}|\d{2,3})\s*(?:k?cals?|kcal|calories)\b\)?/i, function (m, n) { kcal = +n.replace(',', ''); return ' '; });
    s = s.replace(/\btomorrow\b/i, function () { add = 1; return ' '; });
    var pm = /\b(dinner|supper|tonight|this evening)\b/i.test(s), am = /\bbreakfast\b/i.test(s), meal = /\b(breakfast|brunch|lunch|dinner|supper)\b/i.test(s);
    s = s.replace(/\b(tonight|this evening|this afternoon|today)\b/ig, ' ');
    var h, m = 0, ap = '', x = /\s(?:(?:at|around|by) )?noon\b/i.exec(s);
    if (x) h = 12, ap = 'p';
    else {
      x = /\s(?:at|around|@)\s*(\d{1,2})(?::([0-5]\d))?\s*(?:([ap])\.?m\b\.?|(?=[\s,.;!?]))/i.exec(s) || /\s(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\b\.?/i.exec(s);
      if (!x) return null;
      h = +x[1]; m = +(x[2] || 0); ap = (x[3] || '').toLowerCase();
    }
    if (h > 23 || ap && (h > 12 || h < 1)) return null;
    var t;
    if (ap) t = (h % 12 + (ap === 'p' ? 12 : 0)) * 60 + m;
    else if (h > 12 || h === 0) t = h * 60 + m;
    else {
      var a = h % 12 * 60 + m, p = a + 720;
      t = pm ? p : am ? a : add ? (h >= 7 && h < 12 ? a : p) : a > now ? a : p;
    }
    if (!add && t <= now) return null;
    // "Burrito at 11" at half past noon was this morning: nobody plans a meal for 11 at night without saying so.
    if (!add && !ap && !pm && h <= 12 && t >= 1320 && t - 720 <= now) return null;
    var name = (s.slice(0, x.index) + ' ' + s.slice(x.index + x[0].length)).replace(/\s+/g, ' ').replace(/^[\s,.;!?-]+|[\s,.;!?-]+$/g, '')
      .replace(/^(?:(?:i'?m|i am|we'?re|we are|i'?ll|i will|we'?ll|plan|planning|going|having|have|getting|get|eating|eat|be|to|for|on|out to|a|an)\s+)+/i, '').trim();
    if (name.replace(/[^a-z]/ig, '').length < 2) return null;
    return { name: (name.charAt(0).toUpperCase() + name.slice(1)).slice(0, 60), at: pad(Math.floor(t / 60)) + ':' + pad(t % 60), add: add, kcal: kcal >= 50 && kcal <= 5000 ? kcal : null, meal: meal };
  }
  /* Calories to save when none are given: the middle of the meals you logged around that time of day in the last four
     months, three at least, else 700. meals: [{ min, kcal }]. */
  function usual(meals, at) {
    var min = +at.slice(0, 2) * 60 + +at.slice(3), l = (meals || []).filter(function (x) { return x.kcal >= 300 && Math.abs(x.min - min) <= 120; }).map(function (x) { return x.kcal; }).sort(function (a, b) { return a - b; });
    return l.length < 3 ? KCAL : Math.max(300, Math.round((l[l.length >> 1] + l[l.length - 1 >> 1]) / 2 / 50) * 50);
  }
  var api = { list: list, put: put, drop: drop, parse: parse, usual: usual, KCAL: KCAL };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenMealPlan = api;
})(this);

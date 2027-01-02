/* Lumen ideal bedtime and supplement timing.
   ideal(): a bedtime window from the person's own nights. Nights are grouped by when they went to bed (half-hour
   groups); the group with the best average sleep score wins, as long as it has enough nights and sits within an
   hour of the usual bedtime and leaves time for the sleep goal: a good score never argues for a short night. With too few nights it falls back to the wind-down target (sleep need and wake time).
   suggest(): a common time of day for a supplement by its name. Medications are never touched.
   plan(): tonight's evening, in order: last caffeine, last big meal, bedtime doses, wind-down, lights out.
   Plain JS, no DOM: the app passes in the score reader and the wind-down result. Times are minutes from midnight,
   and a bedtime after midnight is counted past 1440 so it sorts as late, not early. */
(function (root) {
  'use strict';
  var SLACK = 15, ENOUGH = 7.25 * 3600; // minutes a bedtime may fall short of the goal; without a goal, this much sleep will do
  var BUCKET = 30, MIN_NIGHTS = 10, MIN_IN = 3, LOOK = 60;

  function clockMin(iso) {
    var m = /T(\d\d):(\d\d)/.exec(iso || ''); if (!m) return null;
    var t = +m[1] * 60 + +m[2]; return t < 720 ? t + 1440 : t;
  }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }

  function SC() { return root.LumenScore || require('./score.js'); }
  /* Is one half hour's average really higher than the others'? The best of several always looks a little better, so it has to
     clear about 2.7 standard errors (more with few nights), from how much scores differ within each half hour. */
  function stands(best, others, groups) {
    var all = [best].concat(others), ss = 0, n = 0, rest = [];
    all.forEach(function (b) { var v = groups[b.t].map(function (x) { return x.score; }), m = mean(v); v.forEach(function (x) { ss += (x - m) * (x - m); n++; }); if (b !== best) rest = rest.concat(v); });
    var df = n - all.length, z = 2.7 + (2.7 * 2.7 * 2.7 + 2.7) / (4 * Math.max(1, df)), top = groups[best.t].map(function (x) { return x.score; });
    return mean(top) - mean(rest) > z * Math.sqrt(ss / Math.max(1, df) * (1 / top.length + 1 / rest.length));
  }

  // days: S.days; today: 'YYYY-MM-DD'; score(d): the sleep score for a ring day or null; wind: QZ.windDown's result.
  function ideal(days, today, score, wind) {
    var keys = Object.keys(days || {}).filter(function (d) { return /^\d{4}-\d\d-\d\d$/.test(d) && d <= today; }).sort().slice(-LOOK);
    keys = SC().rhythm(days, keys);
    keys = SC().alike(days, keys); // one way of reading sleep at a time: see sleepHow in score.js
    var nights = [];
    keys.forEach(function (d) {
      var r = days[d], b = clockMin(r && r.bedStart), s = r ? score(d) : null;
      if (b === null || !(r.total > 3 * 3600) || s === null || s === undefined || r.sleepEstimated) return;
      nights.push({ d: d, bed: b, score: s, hrv: r.hrv > 0 ? r.hrv : null });
    });
    var usual = nights.length ? Math.round(median(nights.map(function (n) { return n.bed; }))) : wind ? wind.bed : 1350;
    var groups = {};
    nights.forEach(function (n) { var g = Math.floor(n.bed / BUCKET) * BUCKET; (groups[g] = groups[g] || []).push(n); });
    var buckets = Object.keys(groups).map(Number).sort(function (a, b) { return a - b; }).map(function (g) {
      var L = groups[g], hv = L.map(function (n) { return n.hrv; }).filter(function (v) { return v !== null; });
      return { t: g, n: L.length, score: Math.round(mean(L.map(function (n) { return n.score; }))), hrv: hv.length ? Math.round(mean(hv)) : null };
    });
    var near = buckets.filter(function (b) { return b.n >= MIN_IN && Math.abs(b.t + BUCKET / 2 - usual) <= 60; });
    var wake = wind ? (wind.early || wind.wake) : 420, enough = wind ? (wind.goal || Math.min(wind.need, ENOUGH)) : 0;
    var asleepFrom = function (t) { return (wake + 1440 - t) * 60 * wind.eff; };
    var fit = wind ? near.filter(function (b) { return asleepFrom(b.t + BUCKET / 2) >= enough - SLACK * 60; }) : near;
    var top = function (l) { return l.slice().sort(function (a, b) { return b.score - a.score || Math.abs(a.t - usual) - Math.abs(b.t - usual); })[0]; };
    var out = { goal: wind && wind.goal || 0, nights: nights.length, usual: usual, buckets: buckets, wake: wind ? wind.wake : 420, need: wind ? wind.need : 8 * 3600, eff: wind ? wind.eff : 0.9 };
    var some = nights.length >= MIN_NIGHTS && near.length >= 2, best = some && fit.length ? top(fit) : null, first = some ? top(near) : null;
    // No half hour stands clear of the others that leave enough time: the goal decides, and the page says they score alike.
    if (best && (fit.length > 1 || first === best)) out.even = !stands(best, (fit.length > 1 ? fit : near).filter(function (b) { return b !== best; }), groups);
    if (best && !out.even) {
      // A later bedtime scored better but is too short for the goal: kept for the page to say why it lost.
      if (first !== best && first.score > best.score) out.short = first;
      out.from = 'nights'; out.best = best;
      out.start = best.t; out.end = best.t + BUCKET; out.target = best.t + BUCKET / 2;
      // Nights well after the window, for the "why": how much lower they scored.
      var late = nights.filter(function (n) { return n.bed >= out.end + 45; });
      if (late.length >= MIN_IN) {
        var lh = late.map(function (n) { return n.hrv; }).filter(function (v) { return v !== null; });
        out.late = { after: out.end + 45, n: late.length, score: Math.round(best.score - mean(late.map(function (n) { return n.score; }))),
          hrv: best.hrv !== null && lh.length ? Math.round(best.hrv - mean(lh)) : null };
      }
    } else {
      out.from = wind && wind.fromRing ? 'need' : 'setup';
      out.target = wind ? wind.target : 1350;
      // Enough nights, but every usual bedtime is too short: aim for the goal, at most an hour earlier than now.
      if (wind && some) { out.from = 'need'; out.target = Math.max(usual - 60, Math.min(usual, wake + 1440 - Math.round(enough / wind.eff / 60))); if (!out.even) out.short = first; }
      out.target = Math.round(out.target / 5) * 5; // the plan, the nudge and the page then name the same minute
      out.start = out.target - 15; out.end = out.target + 15;
    }
    out.asleep = Math.round(((out.wake + 1440) - out.target) * 60 * out.eff);
    return out;
  }

  /* 0.167: tonight's bedtime nearer the body clock's own (bodyclock.js), where the mornings leave room for it. Later only as
     far as still gives enough sleep before the earliest usual wake time, earlier freely, and within an hour of the usual
     bedtime either way, so timing stays regular. More than 3 hours apart is another life (night work): left alone. */
  function natural(b, clock, wind) {
    if (!clock || !clock.ok || clock.alarm || !wind || !wind.fromRing || b.from === 'setup') return b;
    var at = clock.start < 720 ? clock.start + 1440 : clock.start, far = at - b.target; if (Math.abs(far) < 15 || Math.abs(far) > 180) return b;
    var enough = wind.goal || Math.min(wind.need, ENOUGH), latest = (wind.early || wind.wake) + 1440 - Math.round(enough / wind.eff / 60);
    var to = far > 0 ? Math.min(at, Math.max(b.target, latest), Math.max(b.target, b.usual + 60)) : Math.max(at, Math.min(b.target, b.usual - 60));
    to = Math.round(to / 5) * 5; if (Math.abs(to - b.target) < 5) return b;
    return Object.assign({}, b, { target: to, start: to - 15, end: to + 15, asleep: Math.round((b.wake + 1440 - to) * 60 * b.eff), natural: true });
  }

  // Common timings by name. lead: minutes before bed for bedtime doses. why: one plain sentence, no promises.
  var RULES = [
    [/melatonin/, 'bedtime', 30, '30 min before bed', 'Works best taken shortly before your target bedtime, at about the same time each night.'],
    [/magnes/, 'bedtime', 60, '1 h before bed', 'Often taken in the evening for sleep. Many people take it about an hour before bed.'],
    [/glycine|theanine|apigenin|valerian/, 'bedtime', 45, '45 min before bed', 'Usually taken in the evening, a little before bed.'],
    [/iron|ferrous/, 'morning', 0, 'Morning', 'Absorbed best on an empty stomach, apart from coffee, tea and calcium.'],
    [/vitamin d|\bd3\b|\bk2\b|omega|fish oil|krill|coq10|ubiquinol|multi|vitamin a\b|vitamin e\b/, 'morning', 0, 'With breakfast', 'Fat-soluble, so it is absorbed better with a meal.'],
    [/\bb12\b|b-complex|b complex|vitamin b|caffeine|pre-?workout|rhodiola|tyrosine/, 'morning', 0, 'Morning', 'Can feel energizing, so it fits earlier in the day.'],
    [/vitamin c|probiotic|electrolyte/, 'morning', 0, 'Morning', 'Easy to remember with breakfast.'],
    [/zinc|calcium/, 'evening', 0, 'With dinner', 'Easier on the stomach with food, and kept apart from iron.'],
    [/creatine/, 'anytime', 0, 'Any time', 'Timing matters less than taking it every day.']
  ];
  function suggest(item) {
    if (!item || item.med) return null;
    var n = String(item.name || '').toLowerCase();
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(n)) return { tod: RULES[i][1], lead: RULES[i][2], label: RULES[i][3], why: RULES[i][4] };
    return null;
  }
  // Does the item already follow the suggestion?
  function follows(item, s) {
    var doses = Array.isArray(item.doses) && item.doses.length ? item.doses : [item.tod];
    return doses.length === 1 && doses[0] === s.tod && (s.tod !== 'bedtime' || (item.lead || 30) === s.lead);
  }

  // A bedtime dose's clock time: the target less the item's lead (30 minutes when unset).
  function doseAt(target, item) { return target - (item && item.lead > 0 ? item.lead : 30); }

  // Tonight, in order. items: active supplements with a bedtime dose; steps: evening.js steps(), or the wind-down's lead
  // in minutes while there is no evening plan.
  function plan(b, items, steps) {
    var t = b.target, rows = [
      { at: Math.floor((t - 530) / 5) * 5, kind: 'caffeine', text: 'Last caffeine', sub: '9 h before bed' } /* 8.8 hours: the same study and time as helps.js */,
      { at: t - 180, kind: 'meal', text: 'Last big meal', sub: '3 h before bed' }
    ];
    (items || []).forEach(function (x) { var lead = x.lead > 0 ? x.lead : 30; rows.push({ at: t - lead, kind: 'supp', id: x.id, text: x.name, sub: (lead >= 60 && lead % 60 === 0 ? lead / 60 + ' h' : lead + ' min') + ' before bed' }); });
    if (Array.isArray(steps)) steps.forEach(function (s) { rows.push({ at: s.at, kind: s.k === 'breathe' ? 'wind' : s.k, text: s.text, sub: s.why }); });
    else {
      rows.push({ at: t - (steps || 45), kind: 'wind', text: 'Wind down', sub: 'Breathe for a few minutes' });
      rows.push({ at: t, kind: 'bed', text: 'Lights out', sub: '' });
    }
    return rows.sort(function (a, b) { return a.at - b.at; });
  }

  var api = { ideal: ideal, natural: natural, suggest: suggest, follows: follows, doseAt: doseAt, plan: plan, clockMin: clockMin, BUCKET: BUCKET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenBed = api;
})(this);

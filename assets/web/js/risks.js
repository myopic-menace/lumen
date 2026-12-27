/* Lumen Longevity: blood pressure, smoking, cholesterol, blood sugar and waist (docs/TRENDS.md, Scoring).
   In 2 million adults, having none of high blood pressure, high cholesterol, smoking, diabetes and an unhealthy weight at
   age 50 went with more than 10 more years of life than having all five (Global Cardiovascular Risk Consortium, NEJM
   2025). So each one that is off multiplies the Longevity score by something under 1, smoothly from where the usual
   guidelines draw their first line. The sizes are Lumen's own judgment. A reading nobody has costs nothing, but 100
   needs them all. Plain JS, no DOM.
   look({ log, day, heightCm, smoke: 'y' | 'n' | null }) -> { f, rows: [{ k, name, v, f }], missing: [k] }
     f: the factor for all of them together; a row's f is its own, or null without a reading from the last year. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var SC = node ? require('./score.js') : root.LumenScore, WA = node ? require('./watch.js') : root.LumenWatch, BW = node ? require('./longlabs.js') : root.LumenLongLabs;
  var YEAR = 365, FLOOR = 0.5, BP_DAYS = 3;
  var C = {
    sys: [[120, 1], [130, 0.96], [140, 0.9], [160, 0.8]], dia: [[80, 1], [90, 0.93], [100, 0.84]],
    apob: [[80, 1], [100, 0.97], [130, 0.91], [160, 0.83]], ldl: [[100, 1], [130, 0.97], [160, 0.92], [190, 0.85]],
    a1c: [[5.6, 1], [6, 0.97], [6.5, 0.91], [8, 0.8]], glucose: [[99, 1], [110, 0.97], [126, 0.91], [180, 0.8]],
    waist: [[0.5, 1], [0.55, 0.97], [0.6, 0.92], [0.7, 0.83]], smoke: 0.7
  };
  var NAMES = { bp: 'Blood pressure', smoke: 'Smoking', fat: 'Cholesterol', sugar: 'Blood sugar', waist: 'Waist' };
  // The average of the last days with a reading, up to 7 of them within 30 days of the newest. One reading says too little.
  function pressure(log, day, from) {
    var L = log.filter(function (e) { return e.type === 'metric' && e.src !== 'review' && e.src !== 'habits' && e.day <= day; }), P = WA.pressure(L, from), last = P.days[P.days.length - 1];
    if (!last) return null;
    P = WA.pressure(L, [from, SC.addDays(last, -29)].sort()[1]);
    return P.days.length >= BP_DAYS && P.s && P.d ? P : null;
  }
  function look(x) {
    var log = (x.log || []).filter(function (e) { return e && !e.del && e.day <= x.day; }), from = SC.addDays(x.day, -YEAR), rows = [];
    var add = function (k, f, v) { rows.push({ k: k, name: NAMES[k], f: f, v: v || '' }); };
    var P = pressure(log, x.day, from); add('bp', P ? Math.min(SC.curve(P.s, C.sys), SC.curve(P.d, C.dia)) : null, P ? P.s + ' over ' + P.d : '');
    add('smoke', x.smoke === 'y' ? C.smoke : x.smoke === 'n' ? 1 : null, x.smoke === 'y' ? 'Yes' : x.smoke === 'n' ? 'No' : '');
    var by = {}; BW.fromLog(log.filter(function (e) { return e.type === 'metric' && e.day >= from; }), x.day).forEach(function (r) { if (!by[r.name] || r.day >= by[r.name].day) by[r.name] = r; });
    // ApoB counts every harmful particle, so it speaks for cholesterol when both were measured.
    var a = by.ApoB, l = by['LDL-C']; add('fat', a ? SC.curve(a.value, C.apob) : l ? SC.curve(l.value, C.ldl) : null, a ? 'ApoB ' + a.value : l ? 'LDL ' + l.value : '');
    var h = by.HbA1c, g = by['Fasting glucose'], fh = h ? SC.curve(h.value, C.a1c) : null, fg = g ? SC.curve(g.value, C.glucose) : null, useG = fg !== null && (fh === null || fg < fh);
    add('sugar', useG ? fg : fh, useG ? 'Fasting ' + g.value : h ? 'A1c ' + h.value + '%' : '');
    var w = log.filter(function (e) { return e.type === 'measure' && e.site === 'waist' && e.cm > 0 && e.day >= from; }).sort(function (p, q) { return p.at < q.at ? -1 : 1; }).pop(), t = w && x.heightCm > 0 ? w.cm / x.heightCm : null;
    add('waist', t === null ? null : SC.curve(t, C.waist), t === null ? '' : Math.round(t * 100) + '% of your height');
    return { f: Math.max(FLOOR, rows.reduce(function (p, r) { return p * (r.f === null ? 1 : r.f); }, 1)), rows: rows, missing: rows.filter(function (r) { return r.f === null; }).map(function (r) { return r.k; }) };
  }
  var api = { look: look, NAMES: NAMES };
  if (node) module.exports = api; else root.LumenRisks = api;
})(this);

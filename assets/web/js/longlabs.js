/* Blood work in the Longevity roadmap (docs/LONGEVITY-ROADMAP.md). Cholesterol and blood sugar count in the score through risks.js, not here. This file does four things:
   1. leans the order toward steps that help a result that is off (it breaks near ties, it does not overrule a big gain)
   2. offers at most one small food or walking step beside the plan
   3. hands anything outside the lab's own range to the doctor, and holds hard minutes back for low hemoglobin
   4. on a new result, says whether it moved more than the usual wobble between two tests
   Input: results [{ name, value, week, lo, hi, target }], oldest first; lo and hi are the range printed by the lab,
   target is one the doctor set. No medicine, dose or supplement is ever suggested. */
(function (root) {
  'use strict';
  /* doc: past this a result goes to the doctor when no lab range was typed with it: LDL 190 and ApoB 130 (severe or high in
     the 2018 and 2026 US cholesterol guidelines), triglycerides 500, HbA1c 6.5 and fasting glucose 126 or under 70 (ADA
     2026), blood pressure 140 over 90 (stage 2, AHA 2025), and the usual lower limit for hemoglobin, raised for the home
     altitude (WHO, 2024). Fasting glucose from 70 to 100 carried the same risk throughout in 102 studies (Emerging Risk
     Factors Collaboration, 2010), so nothing under 100 is something to work on. re: other
     usual names for the same test. week: home readings swing, so a day counts as the
     average of the newest 7 days with readings in the month up to it, and under 3 days of them is too few to judge. */
  // aim: only a direction, used when the doctor has set no target. wobble: share (or points, when pts) two tests can differ by chance.
  var M = {
    'LDL-C': { unit: 'mg/dL', aim: 100, down: 1, wobble: 0.2, helps: ['easy'], food: 'fiber', doc: { hi: 189 }, re: /^ldl([- ]?c| cholesterol)?$/ },
    'ApoB': { unit: 'mg/dL', aim: 80, down: 1, wobble: 0.2, helps: ['easy'], food: 'fiber', doc: { hi: 129 }, re: /^apo ?b$|^apolipoprotein b$/ },
    'Triglycerides': { unit: 'mg/dL', aim: 100, down: 1, wobble: 0.5, helps: ['easy', 'hard'], doc: { hi: 499 }, re: /^triglycerides?$|^tg$/ },
    'HbA1c': { unit: '%', aim: 5.4, down: 1, wobble: 0.4, pts: 1, helps: ['strength', 'easy'], food: 'walk', doc: { hi: 6.4 }, re: /^(hb|ha?emoglobin )?a1c$/ },
    'Fasting glucose': { unit: 'mg/dL', aim: 99, down: 1, wobble: 0.15, helps: ['strength', 'easy'], food: 'walk', doc: { lo: 70, hi: 125 }, re: /^(fasting (blood )?(glucose|sugar)|glucose,? \(?fasting\)?|fbs|fpg)$/ },
    'Systolic BP': { unit: 'mmHg', aim: 120, down: 1, wobble: 0.08, helps: ['easy', 'regular'], doc: { hi: 139 }, re: /^systolic( bp| blood pressure| pressure)?$|^sbp$/, week: 1 },
    'Diastolic BP': { unit: 'mmHg', aim: 80, down: 1, wobble: 0.08, helps: ['easy', 'regular'], doc: { hi: 89 }, re: /^diastolic( bp| blood pressure| pressure)?$|^dbp$/, week: 1 },
    'hs-CRP': { unit: 'mg/L', aim: 2, down: 1, wobble: 1, helps: [], re: /^(hs|high[- ]sensitivity)[- ]?(crp|c-reactive protein)$/ },
    'Hemoglobin': { unit: 'g/dL', wobble: 0.08, helps: [], doc: { lo: 12, loM: 13 }, re: /^(ha?emoglobin|hgb|hb)$/ }
  };
  var LEAN = 1.25, STALE = 52;
  // The name used here for a test typed under another usual one, or ''. A plain "Glucose" is not taken for a fasting one.
  function nameOf(n) { if (M[n]) return n; n = String(n || '').toLowerCase().trim(); return Object.keys(M).filter(function (k) { return M[k].re.test(n); })[0] || ''; }
  function sameUnit(a, b) { var f = function (u) { return String(u || '').toLowerCase().replace(/\s/g, ''); }; return f(a) === f(b); }
  // What thinner air adds to the lower limit for hemoglobin, in g/dL (WHO, 2024). Blood carries more of it higher up.
  function hbUp(ft) { var m = (+ft || 0) * 0.3048, T = [[4500, 3.3], [4000, 2.9], [3500, 2.5], [3000, 2.1], [2500, 1.8], [2000, 1.4], [1500, 1.1], [1000, 0.8], [500, 0.4]]; for (var i = 0; i < T.length; i++) if (m >= T[i][0]) return T[i][1]; return 0; }
  function read(list, week, sex, altFt) {
    var by = {}, rows = [], fx = { lean: {}, by: {}, noHard: false }, food = null;
    (list || []).forEach(function (x) { if (M[x.name] && x.value > 0 && x.week <= week) (by[x.name] = by[x.name] || []).push(x); });
    Object.keys(M).forEach(function (n) {
      var L = by[n]; if (!L) return; L.sort(function (a, b) { return a.week - b.week || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0); });
      var m = M[n], x = L[L.length - 1], p = L.filter(function (y) { return !x.day || !y.day ? y !== x : y.day < (x.from || x.day); }).pop(), few = m.week && x.days < 3, aim = x.target || m.aim, age = week - x.week, r = { name: n, day: x.day, unit: m.unit, value: x.value, age: age, was: p ? p.value : null, helps: m.helps, moved: null, ranged: !!(x.lo || x.hi) }, dc = !r.ranged && m.doc || {}, base = x.lo || sex === 'm' && dc.loM || dc.lo, lo = !x.lo && n === 'Hemoglobin' && base ? Math.round((base + hbUp(altFt)) * 10) / 10 : base, hi = x.hi || dc.hi;
      var out = (hi && x.value > hi) || (lo && x.value < lo), off = aim && x.value > aim;
      if (p) { var d = x.value - p.value, big = m.pts ? Math.abs(d) >= m.wobble : Math.abs(d) >= p.value * m.wobble; r.moved = !big ? 'same' : m.down && d < 0 ? 'better' : m.down ? 'worse' : d < 0 ? 'down' : 'up'; }
      r.few = few && (out || off) ? x.days : 0; if (few) r.moved = null;
      r.state = age > STALE ? 'old' : r.few ? 'repeat' : n === 'hs-CRP' && x.value > 10 ? 'repeat' : out ? 'doctor' : off ? 'watch' : 'fine';
      // Low only for the altitude: worth showing a doctor, not a reason to hold training back.
      r.high = r.state === 'doctor' && lo !== base && x.value < lo && x.value >= base;
      // A result a year old is shown, and asks for a new one, but no longer steers anything.
      if (r.state === 'doctor' && n === 'Hemoglobin' && base && x.value < base) { fx.noHard = true; fx.noHardWhy = 'hemoglobin'; }
      if (r.state === 'watch' || (r.state === 'doctor' && off)) { m.helps.forEach(function (k) { var b = m.week ? 'blood pressure' : 'blood work'; fx.lean[k] = LEAN; fx.by[k] = !fx.by[k] || fx.by[k] === b ? b : 'blood pressure and blood work'; }); if (m.food && !food) food = { k: m.food, name: n }; }
      r.again = r.state === 'old' || r.state === 'repeat' ? 0 : Math.max(0, (r.state === 'fine' ? 52 : 13) - age);
      rows.push(r);
    });
    return { rows: rows, fx: fx, food: food };
  }
  /* The person's own results, from the log. The lab's range is read from the text they typed with it ("0 - 99", "<100",
     "13.0 to 17.0"); a target is one they saved as their doctor's. Results in other units are left out, not converted. */
  function bounds(t) {
    /* A lab often prints several bands ("<5.7 normal, 5.7-6.4 prediabetes, >6.4 diabetes"). The one named normal wins, else
       the first; a band named as the bad one gives the other side. */
    var L = String(t || '').replace(/(\d),(\d{3})\b/g, '$1$2').replace(/[–—]/g, '-').split(/[;,|\n]|\.\s/).filter(function (s) { return /\d/.test(s); });
    var good = /\b(?:normal|optimal|desirable|negative|reference|sufficient|healthy|ideal)\b/i, bad = /\b(?:high|elevated|abnormal|diabet\w*|prediabet\w*|borderline|low|deficien\w*|insufficien\w*|risk|critical)\b/i;
    var near = function (s) { return good.test(s) && !/\b(?:near|above|below|ab)[- ]?(?:normal|optimal)/i.test(s); };
    var s = L.filter(near)[0] || L.filter(function (x) { return !bad.test(x); })[0], flip = !s; if (flip) s = L[0]; if (!s) return {};
    var m = /(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)/i.exec(s); if (m && +m[2] > +m[1]) return flip ? {} : { lo: +m[1], hi: +m[2] };
    m = /(?:<|≤|under|below|less than|up to)\s*=?\s*(\d+(?:\.\d+)?)/i.exec(s); if (m) return flip ? { lo: +m[1] } : { hi: +m[1] };
    m = /(?:>|≥|over|above|more than|at least)\s*=?\s*(\d+(?:\.\d+)?)/i.exec(s); return m ? flip ? { hi: +m[1] } : { lo: +m[1] } : {};
  }
  function fromLog(entries, day) {
    var t0 = Date.parse(day + 'T00:00:00Z');
    var out = (entries || []).filter(function (e) { var k = e && !e.del && nameOf(e.name); return k && sameUnit(e.unit, M[k].unit) && +e.value > 0 && e.day <= day && !/^[<>≤≥]/.test(String(e.entered || '')); }).map(function (e) {
      var b = bounds(e.reference), n = /\d+(?:\.\d+)?/.exec(String(e.target || ''));
      return { name: nameOf(e.name), value: +e.value, week: -Math.round((t0 - Date.parse(e.day + 'T00:00:00Z')) / 6048e5), day: e.day, lo: b.lo, hi: b.hi, target: n ? +n[0] : undefined };
    });
    return weekly(out);
  }
  // Blood pressure: one result a day, the average of the newest 7 days with readings in the 30 up to it (as in watch.js).
  function weekly(L) {
    var by = {}, avg = function (a) { return a.reduce(function (t, v) { return t + v; }, 0) / a.length; };
    L.forEach(function (x) { if (M[x.name].week) { var o = by[x.name] = by[x.name] || {}; (o[x.day] = o[x.day] || []).push(x); } });
    var rest = L.filter(function (x) { return !M[x.name].week; });
    Object.keys(by).forEach(function (n) {
      Object.keys(by[n]).sort().forEach(function (d, i, D) {
        var near = D.filter(function (o) { return o <= d && Date.parse(d) - Date.parse(o) < 30 * 864e5; }).slice(-7), L = by[n][d];
        rest.push(Object.assign({}, L[L.length - 1], { days: near.length, from: near[0], value: Math.round(avg(near.map(function (o) { return avg(by[n][o].map(function (x) { return x.value; })); }))) }));
      });
    });
    return rest;
  }
  // The newest result of a test that could not be read: in another unit, or written only as a limit. Never compared.
  function skipped(entries, day) {
    var by = {}; (entries || []).forEach(function (e) { var k = e && !e.del && e.day <= day && nameOf(e.name); if (k && (!by[k] || e.at >= by[k].at)) by[k] = e; });
    return Object.keys(M).filter(function (n) { return by[n] && !fromLog([by[n]], day).length; }).map(function (n) { return { name: n, entered: String(by[n].entered || by[n].value) + ' ' + (by[n].unit || ''), day: by[n].day }; });
  }
  var api = { read: read, skipped: skipped, fromLog: fromLog, bounds: bounds, nameOf: nameOf, MARKERS: M };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongLabs = api;
})(this);

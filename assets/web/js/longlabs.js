/* Blood work in the Longevity roadmap (docs/LONGEVITY-ROADMAP.md). It never changes the score. It does four things:
   1. leans the order toward steps that help a result that is off (it breaks near ties, it does not overrule a big gain)
   2. offers at most one small food or walking step beside the plan
   3. hands anything outside the lab's own range to the doctor, and holds hard minutes back for low hemoglobin
   4. on a new result, says whether it moved more than the usual wobble between two tests
   Input: results [{ name, value, week, lo, hi, target }], oldest first; lo and hi are the range printed by the lab,
   target is one the doctor set. No medicine, dose or supplement is ever suggested. */
(function (root) {
  'use strict';
  // aim: only a direction, used when the doctor has set no target. wobble: share (or points, when pts) two tests can differ by chance.
  var M = {
    'LDL-C': { unit: 'mg/dL', aim: 100, down: 1, wobble: 0.2, helps: ['easy'], food: 'fiber' },
    'ApoB': { unit: 'mg/dL', aim: 80, down: 1, wobble: 0.2, helps: ['easy'], food: 'fiber' },
    'Triglycerides': { unit: 'mg/dL', aim: 100, down: 1, wobble: 0.5, helps: ['easy', 'hard'] },
    'HbA1c': { unit: '%', aim: 5.4, down: 1, wobble: 0.4, pts: 1, helps: ['strength', 'easy'], food: 'walk' },
    'Fasting glucose': { unit: 'mg/dL', aim: 90, down: 1, wobble: 0.15, helps: ['strength', 'easy'], food: 'walk' },
    'Systolic BP': { unit: 'mmHg', aim: 120, down: 1, wobble: 0.08, helps: ['easy', 'regular'] },
    'hs-CRP': { unit: 'mg/L', aim: 2, down: 1, wobble: 1, helps: [] },
    'Hemoglobin': { unit: 'g/dL', wobble: 0.08, helps: [] }
  };
  var LEAN = 1.25, STALE = 52;
  function read(list, week) {
    var by = {}, rows = [], fx = { lean: {}, noHard: false }, food = null;
    (list || []).forEach(function (x) { if (M[x.name] && x.value > 0 && x.week <= week) (by[x.name] = by[x.name] || []).push(x); });
    Object.keys(M).forEach(function (n) {
      var L = by[n]; if (!L) return; L.sort(function (a, b) { return a.week - b.week || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0); });
      var m = M[n], x = L[L.length - 1], p = L[L.length - 2], aim = x.target || m.aim, age = week - x.week, r = { name: n, unit: m.unit, value: x.value, age: age, was: p ? p.value : null, helps: m.helps, moved: null, ranged: !!(x.lo || x.hi) };
      var out = (x.hi && x.value > x.hi) || (x.lo && x.value < x.lo), off = aim && x.value > aim;
      if (p) { var d = x.value - p.value, big = m.pts ? Math.abs(d) >= m.wobble : Math.abs(d) >= p.value * m.wobble; r.moved = !big ? 'same' : m.down && d < 0 ? 'better' : m.down ? 'worse' : d < 0 ? 'down' : 'up'; }
      r.state = age > STALE ? 'old' : n === 'hs-CRP' && x.value > 10 ? 'repeat' : out ? 'doctor' : off ? 'watch' : 'fine';
      // A result a year old is shown, and asks for a new one, but no longer steers anything.
      if (r.state === 'doctor' && n === 'Hemoglobin' && x.lo && x.value < x.lo) fx.noHard = true;
      if (r.state === 'watch' || (r.state === 'doctor' && off)) { m.helps.forEach(function (k) { fx.lean[k] = LEAN; }); if (m.food && !food) food = { k: m.food, name: n }; }
      r.again = r.state === 'old' || r.state === 'repeat' ? 0 : Math.max(0, (r.state === 'fine' ? 52 : 13) - age);
      rows.push(r);
    });
    return { rows: rows, fx: fx, food: food };
  }
  /* The person's own results, from the log. The lab's range is read from the text they typed with it ("0 - 99", "<100",
     "13.0 to 17.0"); a target is one they saved as their doctor's. Results in other units are left out, not converted. */
  function bounds(t) {
    t = String(t || '').replace(/,/g, '').replace(/[–—]/g, '-'); var m = /(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)/i.exec(t); if (m && +m[2] > +m[1]) return { lo: +m[1], hi: +m[2] };
    m = /(?:<|≤|under|below|less than|up to)\s*=?\s*(\d+(?:\.\d+)?)/i.exec(t); if (m) return { hi: +m[1] };
    m = /(?:>|≥|over|above|more than|at least)\s*=?\s*(\d+(?:\.\d+)?)/i.exec(t); return m ? { lo: +m[1] } : {};
  }
  function fromLog(entries, day) {
    var t0 = Date.parse(day + 'T00:00:00Z');
    return (entries || []).filter(function (e) { return e && !e.del && M[e.name] && e.unit === M[e.name].unit && +e.value > 0 && e.day <= day && !/^[<>≤≥]/.test(String(e.entered || '')); }).map(function (e) {
      var b = bounds(e.reference), n = /\d+(?:\.\d+)?/.exec(String(e.target || ''));
      return { name: e.name, value: +e.value, week: -Math.round((t0 - Date.parse(e.day + 'T00:00:00Z')) / 6048e5), day: e.day, lo: b.lo, hi: b.hi, target: n ? +n[0] : undefined };
    });
  }
  // The newest result of a test that could not be read: in another unit, or written only as a limit. Never compared.
  function skipped(entries, day) {
    var by = {}; (entries || []).forEach(function (e) { if (e && !e.del && M[e.name] && e.day <= day && (!by[e.name] || e.at >= by[e.name].at)) by[e.name] = e; });
    return Object.keys(M).filter(function (n) { return by[n] && !fromLog([by[n]], day).length; }).map(function (n) { return { name: n, entered: String(by[n].entered || by[n].value) + ' ' + (by[n].unit || ''), day: by[n].day }; });
  }
  var api = { read: read, skipped: skipped, fromLog: fromLog, bounds: bounds, MARKERS: M };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongLabs = api;
})(this);

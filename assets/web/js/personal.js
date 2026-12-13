/* Lumen personal: what has gone with this person's better days, from their own records. Plain JS, no DOM, so Node
   tests can run it. See docs/PATTERNS.md ("Personal ranges, best days and sleep shortfall").

   Works on the rows OP.collect makes ({ d, data: { name: { v, unit, source } }, factors, g, issue }), oldest first.

   The rules. Everything is an observation, never a cause or a medical target. One outcome, one unit and one source
   at a time: readings from another source are left out and counted. A range is only named when the same range came
   out best in both the earlier and the later half of the days, and stood clear of the rest by 2.58 standard errors (95% for five comparisons);
   otherwise there is no range. Best days are compared with typical days of the same kind (weekday or weekend), so
   a weekend habit can't pass for an effect. A night with no reading is missing, never a shortfall of zero. */
(function (root) {
  'use strict';

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MIN_PAIRS = 21;   // days with both readings before a range is looked for
  var MIN_BIN = 3;      // days each third needs in each half
  var MIN_BEST = 3;     // best days needed

  // Outcomes are things the person feels or the ring measures in the morning. Higher is better for each.
  var OUTCOMES = [
    { k: 'energy', name: 'Morning energy', say: 'morning energy', key: 'Morning energy', dec: 1, unit: '/5' },
    { k: 'hrv', name: 'Overnight HRV', say: 'overnight HRV', key: 'HRV', dec: 0, unit: 'ms' },
    { k: 'readiness', name: 'Readiness', say: 'readiness', key: 'Readiness', dec: 0, unit: '' }
  ];
  // Exposures: lag 0 = the night before that morning (same row), lag 1 = the day before (previous row).
  // circular: skipped for Readiness, whose own formula already uses it.
  var EXPOSURES = [
    { k: 'sleep', name: 'Sleep', key: 'Sleep', lag: 0, fmt: 'hm', circular: true },
    { k: 'mid', name: 'Sleep midpoint', key: 'Sleep midpoint', lag: 0, fmt: 'mid', circular: true },
    { k: 'steps', name: 'Steps the day before', key: 'Steps', lag: 1, fmt: 'int' },
    { k: 'active', name: 'Active calories the day before', key: 'Active energy', lag: 1, fmt: 'kcal' },
    { k: 'move', name: 'Workout minutes the day before', key: 'Movement', lag: 1, fmt: 'min' }
  ];
  // Things compared on best vs typical days. lag as above.
  var INPUTS = [
    { name: 'Sleep', key: 'Sleep', lag: 0, fmt: 'hm' },
    { name: 'Sleep midpoint', key: 'Sleep midpoint', lag: 0, fmt: 'mid' },
    { name: 'Steps the day before', key: 'Steps', lag: 1, fmt: 'int' },
    { name: 'Workout minutes the day before', key: 'Movement', lag: 1, fmt: 'min' },
    { name: 'Caffeine the day before', key: 'Caffeine', lag: 1, fmt: 'mg' }
  ];

  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : null; }
  function sd(a) { if (a.length < 2) return 0; var m = mean(a), s = 0; a.forEach(function (x) { s += (x - m) * (x - m); }); return Math.sqrt(s / (a.length - 1)); }
  function niceDay(d) { return MONTHS[+d.slice(5, 7) - 1] + ' ' + +d.slice(8, 10); }
  function weekend(d) { var w = new Date(d + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6; }
  function round(v, dec) { var p = Math.pow(10, dec || 0); return Math.round(v * p) / p; }
  function fmt(v, how) {
    if (v === null || v === undefined || !isFinite(v)) return '–';
    if (how === 'hm') { var m = Math.round(v); return Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + m % 60 + 'm'; }
    if (how === 'mid') { var t = ((Math.round(v) + 18 * 60) % 1440 + 1440) % 1440, h = Math.floor(t / 60), mm = t % 60; return (h % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + (h < 12 ? ' AM' : ' PM'); }
    if (how === 'int') return Math.round(v).toLocaleString('en-US');
    if (how === 'kcal') return Math.round(v) + ' kcal';
    if (how === 'min') return Math.round(v) + ' min';
    if (how === 'mg') return Math.round(v) + ' mg';
    return String(round(v, 1));
  }
  function outcomeOf(k) { for (var i = 0; i < OUTCOMES.length; i++) if (OUTCOMES[i].k === k) return OUTCOMES[i]; return OUTCOMES[0]; }

  // Pairs of (exposure, outcome) by morning, keeping only the outcome's most common source.
  function pairs(rows, O, E) {
    var by = {}, out = [], counts = {};
    rows.forEach(function (r) { by[r.d] = r; });
    rows.forEach(function (r, i) {
      var y = r.data[O.key]; if (!y || r.issue) return;
      var src = rows[i - E.lag], x = E.lag ? (src && addOk(src.d, r.d) ? src.data[E.key] : null) : r.data[E.key];
      if (!x) return;
      counts[y.source] = (counts[y.source] || 0) + 1;
      out.push({ d: r.d, x: x.v, y: y.v, src: y.source });
    });
    var main = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    var kept = out.filter(function (p) { return p.src === main; });
    return { list: kept, excluded: out.length - kept.length, source: main };
  }
  function addOk(prev, d) { var t = new Date(prev + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10) === d; }

  function thirds(xs) {
    var s = xs.slice().sort(function (a, b) { return a - b; });
    return [s[Math.floor(s.length / 3)], s[Math.floor(2 * s.length / 3)]];
  }
  function binOf(x, cut) { return x < cut[0] ? 0 : x < cut[1] ? 1 : 2; }
  function bins(list, cut) {
    var b = [[], [], []];
    list.forEach(function (p) { b[binOf(p.x, cut)].push(p); });
    return b.map(function (g) {
      var ys = g.map(function (p) { return p.y; }), xs = g.map(function (p) { return p.x; });
      return { n: g.length, mean: mean(ys), sd: sd(ys), lo: xs.length ? Math.min.apply(null, xs) : null, hi: xs.length ? Math.max.apply(null, xs) : null };
    });
  }
  function bestIdx(b) { var k = -1; b.forEach(function (x, i) { if (x.n && (k < 0 || x.mean > b[k].mean)) k = i; }); return k; }

  /* 35.1 A personal range: the third of the exposure's range that went with the best outcome, if it held up. */
  function range(rows, outcomeK, E) {
    var O = outcomeOf(outcomeK);
    if (O.k === 'readiness' && E.circular) return null;
    var P = pairs(rows, O, E), L = P.list, res = { outcome: O, exposure: E, n: L.length, excluded: P.excluded, source: P.source, status: 'few' };
    if (L.length) { res.from = L[0].d; res.to = L[L.length - 1].d; }
    if (L.length < MIN_PAIRS) { res.reason = 'Needs ' + MIN_PAIRS + ' mornings with both; has ' + L.length + '.'; return res; }
    var cut = thirds(L.map(function (p) { return p.x; }));
    if (!(cut[0] < cut[1])) { res.status = 'flat'; res.reason = 'The values barely vary, so there is nothing to split.'; return res; }
    var all = bins(L, cut), half = L.length >> 1, early = bins(L.slice(0, half), cut), late = bins(L.slice(half), cut);
    res.bins = all; res.cut = cut;
    var b = bestIdx(all), be = bestIdx(early), bl = bestIdx(late);
    if ([early, late].some(function (h) { return h.some(function (x) { return x.n < MIN_BIN; }); })) { res.status = 'unstable'; res.reason = 'Some ranges have too few days in one half of the period.'; return res; }
    if (be !== b || bl !== b) { res.status = 'unstable'; res.reason = 'The earlier and later halves point to different ranges.'; return res; }
    var other = all.filter(function (x, i) { return i !== b; }).sort(function (x, y) { return y.mean - x.mean; })[0];
    var se = Math.sqrt(all[b].sd * all[b].sd / all[b].n + other.sd * other.sd / other.n);
    // 2.58 standard errors: the 95% bar raised for the five exposures looked at (Bonferroni).
    if (!(all[b].mean - other.mean > 2.58 * se)) { res.status = 'unstable'; res.reason = 'The difference is within the day-to-day spread.'; return res; }
    res.status = 'range'; res.best = b; res.gap = all[b].mean - other.mean; res.se = se;
    res.rest = mean(L.filter(function (p) { return binOf(p.x, cut) !== b; }).map(function (p) { return p.y; }));
    return res;
  }
  function ranges(rows, outcomeK) {
    return EXPOSURES.map(function (E) { return range(rows, outcomeK, E); }).filter(Boolean);
  }
  // "7h 10m to 7h 50m", "under 6,000", "over 9,500"
  function rangeText(r) {
    var B = r.bins[r.best], f = r.exposure.fmt;
    if (r.best === 0) return 'under ' + fmt(r.cut[0], f);
    if (r.best === 2) return fmt(r.cut[1], f) + ' or more';
    return fmt(r.cut[0], f) + ' to ' + fmt(B.hi, f);
  }

  /* 35.2 Best days: the top tenth of mornings by a self-rating, against typical days of the same kind. */
  function bestDays(rows, outcomeK) {
    var O = outcomeOf(outcomeK || 'energy'), list = [], idx = {};
    rows.forEach(function (r, i) { idx[r.d] = i; var y = r.data[O.key]; if (y && !r.issue) list.push({ d: r.d, y: y.v, i: i }); });
    var res = { outcome: O, n: list.length, status: 'few' };
    if (list.length < 20) { res.reason = 'Needs 20 mornings with ' + O.name.toLowerCase() + '; has ' + list.length + '.'; return res; }
    var ys = list.map(function (p) { return p.y; }).sort(function (a, b) { return b - a; }), k = Math.max(MIN_BEST, Math.ceil(list.length / 10));
    var cut = ys[k - 1], best = list.filter(function (p) { return p.y >= cut; }), typical = list.filter(function (p) { return p.y < cut; });
    res.cut = cut; res.best = best.length; res.typical = typical.length; res.from = list[0].d; res.to = list[list.length - 1].d;
    if (best.length > list.length / 4) { res.status = 'ties'; res.reason = best.length + ' of ' + list.length + ' mornings tie at the top rating, so no best tenth stands out.'; return res; }
    if (!typical.length) { res.status = 'ties'; res.reason = 'Every morning has the same rating.'; return res; }
    var wb = best.filter(function (p) { return weekend(p.d); }).length, wt = typical.filter(function (p) { return weekend(p.d); }).length;
    res.weekendBest = wb; res.weekendTypical = wt;
    res.inputs = INPUTS.map(function (I) {
      function get(p) { var r = rows[p.i - I.lag]; if (I.lag && (!r || !addOk(r.d, p.d))) return null; var v = r && r.data[I.key]; return v ? v.v : null; }
      var diffs = [], bv = [], tv = [];
      best.forEach(function (p) {
        var x = get(p); if (x === null) return;
        var same = typical.filter(function (q) { return weekend(q.d) === weekend(p.d); }).map(get).filter(function (v) { return v !== null; });
        if (same.length < 3) return;
        diffs.push(x - mean(same)); bv.push(x); tv = tv.concat(same);
      });
      if (diffs.length < MIN_BEST) return { name: I.name, fmt: I.fmt, n: diffs.length, status: 'few' };
      var m = mean(diffs), se = sd(diffs) / Math.sqrt(diffs.length);
      return { name: I.name, fmt: I.fmt, n: diffs.length, diff: m, se: se, best: mean(bv), status: Math.abs(m) > 2 * se && se >= 0 ? 'clear' : 'unclear' };
    });
    res.status = 'ok';
    return res;
  }

  /* 35.4 Sleep shortfall: measured nights against the person's own sleep plan, missing nights counted apart. */
  function shortfall(rows, days) {
    days = days || 14;
    var L = rows.slice(-days), measured = L.filter(function (r) { return r.data.Sleep; });
    var res = { days: L.length, measured: measured.length, missing: L.length - measured.length, status: 'few' };
    if (L.length) { res.from = L[0].d; res.to = L[L.length - 1].d; }
    if (measured.length < 5) { res.reason = 'Needs 5 measured nights in the last ' + days + '; has ' + measured.length + '.'; return res; }
    var short = 0, over = 0, nShort = 0, rest = 0;
    measured.forEach(function (r) {
      var plan = (r.g && r.g.sleep || 8) * 60, gap = plan - r.data.Sleep.v;
      if (r.g && r.g.rest) rest++;
      if (gap > 0) { short += gap; nShort++; } else over -= gap;
    });
    var plans = measured.map(function (r) { return (r.g && r.g.sleep || 8) * 60; });
    res.plan = mean(plans); res.short = short; res.over = over; res.nShort = nShort; res.rest = rest;
    res.avg = mean(measured.map(function (r) { return r.data.Sleep.v; }));
    var half = Math.floor(L.length / 2), a = L.slice(0, half).filter(function (r) { return r.data.Sleep; }), b = L.slice(half).filter(function (r) { return r.data.Sleep; });
    if (a.length >= 3 && b.length >= 3) { res.earlier = mean(a.map(function (r) { return r.data.Sleep.v; })); res.later = mean(b.map(function (r) { return r.data.Sleep.v; })); }
    res.status = 'ok';
    return res;
  }

  var api = { OUTCOMES: OUTCOMES, EXPOSURES: EXPOSURES, INPUTS: INPUTS, range: range, ranges: ranges, rangeText: rangeText, bestDays: bestDays,
    shortfall: shortfall, fmt: fmt, niceDay: niceDay, round: round, MIN_PAIRS: MIN_PAIRS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenPersonal = api;
})(this);

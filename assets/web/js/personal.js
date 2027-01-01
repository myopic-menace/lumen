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
  // Thousands separators from score.js when it is loaded (the app), or the plain call it stands for (a Node test).
  var fmtNum = (root.LumenScore && root.LumenScore.fmtNum) || function (v) { return v.toLocaleString('en-US'); };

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
    if (how === 'int') return fmtNum(Math.round(v));
    if (how === 'kcal') return Math.round(v) + ' kcal';
    if (how === 'min') return Math.round(v) + ' min';
    if (how === 'mg') return Math.round(v) + ' mg';
    return String(round(v, 1));
  }
  function outcomeOf(k) { for (var i = 0; i < OUTCOMES.length; i++) if (OUTCOMES[i].k === k) return OUTCOMES[i]; return OUTCOMES[0]; }

  // The source most of a list has, the later one in a tie.
  function mostly(list) {
    var n = {}, best; list.forEach(function (s) { n[s] = (n[s] || 0) + 1; }); list.forEach(function (s) { if (best === undefined || n[s] >= n[best]) best = s; }); return best;
  }
  /* How many standard errors a difference has to clear, by how many days it rests on: the 95% bar shared over five
     comparisons, from Student's t, because three best days say far less than thirty. */
  var TB = [0, 63.7, 9.92, 5.84, 4.6, 4.03, 3.71, 3.5, 3.36, 3.25, 3.17, 3.11, 3.05, 3.01, 2.98, 2.95, 2.92, 2.9, 2.88, 2.86, 2.85];
  function tbar(n) { return n - 1 < TB.length ? TB[Math.max(1, n - 1)] : 2.8; }
  // Pairs of (exposure, outcome) by morning, keeping only the outcome's most common source.
  function pairs(rows, O, E) {
    var by = {}, out = [], counts = {};
    rows.forEach(function (r) { by[r.d] = r; });
    rows.forEach(function (r, i) {
      var y = r.data[O.key]; if (!y || r.issue) return;
      var src = rows[i - E.lag], x = E.lag ? (src && addOk(src.d, r.d) ? src.data[E.key] : null) : r.data[E.key];
      if (!x) return;
      counts[y.source] = (counts[y.source] || 0) + 1;
      out.push({ d: r.d, x: x.v, y: y.v, src: y.source, xs: x.source });
    });
    var main = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    var kept = out.filter(function (p) { return p.src === main; }), from = mostly(kept.map(function (p) { return p.xs; }));
    kept = kept.filter(function (p) { return p.xs === from; });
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
  function clearly(a, b) { var se = Math.sqrt(a.sd * a.sd / a.n + b.sd * b.sd / b.n); return a.mean - b.mean > 2.58 * se; }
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
    // 35.3 Diminishing returns: the lowest third is clearly worse than both others (overall, and lower in each
    // half), while the middle and top thirds don't clearly differ. Then more than the middle range didn't add more.
    if (b > 0 && clearly(all[1], all[0]) && clearly(all[2], all[0]) && !clearly(all[1], all[2]) && !clearly(all[2], all[1]) &&
        [early, late].every(function (h) { return h[0].mean < h[1].mean && h[0].mean < h[2].mean; })) {
      res.status = 'plateau'; res.rest = all[0].mean; res.top = mean(L.filter(function (p) { return binOf(p.x, cut) > 0; }).map(function (p) { return p.y; }));
      return res;
    }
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
  function plateauText(r) { return fmt(r.cut[0], r.exposure.fmt); }
  // "7h 10m to 7h 50m", "under 6,000", "over 9,500"
  function rangeText(r) {
    var B = r.bins[r.best], f = r.exposure.fmt;
    if (r.best === 0) return 'under ' + fmt(r.cut[0], f);
    if (r.best === 2) return fmt(r.cut[1], f) + ' or more';
    return fmt(r.cut[0], f) + ' to ' + fmt(B.hi, f);
  }

  /* 35.3 One thing that looks like it is holding the chosen outcome back. Only exposures whose range or plateau
     already held up (above) are candidates. Each is scored by four things, all between 0 and 1 and multiplied:
       room        share of the last 14 days outside the range that went with better mornings
       evidence    how far the difference stood clear of the spread, and how many mornings it rests on
       feasibility how close a typical miss is to the range, in the person's own day-to-day spread
       relevance   the size of the difference against the outcome's own spread
     One is returned, never a list of things to raise. Nothing is returned when progression is paused, when no
     comparison held up, or when recent days already sit in range on most days. opts.never: { exposureKey: 1 }, opts.today: the day still under way. */
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; }
  function bottleneck(rows, outcomeK, opts) {
    opts = opts || {};
    var O = outcomeOf(outcomeK), res = { outcome: O, status: 'none', checked: 0, held: 0, days: opts.days || 14 };
    if (opts.paused) { res.reason = 'paused'; return res; }
    var cands = [];
    ranges(rows, outcomeK).forEach(function (r) {
      res.checked++;
      if (r.status !== 'range' && r.status !== 'plateau') return;
      res.held++;
      var E = r.exposure, plateau = r.status === 'plateau';
      var lo = plateau ? r.cut[0] : r.best === 0 ? -Infinity : r.cut[r.best - 1], hi = plateau || r.best === 2 ? Infinity : r.cut[r.best];
      // Today is still under way: its steps so far are not a low day. Last night is over, so night measures keep it.
      var recent = rows.filter(function (x) { return !(E.lag && x.d === opts.today); }).slice(-res.days).map(function (x) { return x.data[E.key]; }).filter(Boolean).map(function (v) { return v.v; });
      if (recent.length < 5) return;
      var below = recent.filter(function (v) { return v < lo; }), above = recent.filter(function (v) { return v >= hi; }), out = below.length + above.length;
      var L = pairs(rows, O, E).list, sx = sd(L.map(function (q) { return q.x; })) || 1, sy = sd(L.map(function (q) { return q.y; })) || 1;
      var good = plateau ? r.top : r.bins[r.best].mean, gap = good - r.rest;
      var z = plateau ? (r.bins[1].mean - r.bins[0].mean) / (Math.sqrt(r.bins[1].sd * r.bins[1].sd / r.bins[1].n + r.bins[0].sd * r.bins[0].sd / r.bins[0].n) || 1) : r.gap / (r.se || 1);
      var miss = below.map(function (v) { return lo - v; }).concat(above.map(function (v) { return v - hi; })), far = miss.length ? median(miss) : 0;
      var c = { range: r, lo: lo, hi: hi, good: good, gap: gap, recent: { n: recent.length, inRange: recent.length - out, below: below.length, above: above.length, typical: median(recent) }, far: far,
        room: out / recent.length, evidence: Math.min(1, z / 5) * Math.min(1, r.n / 42), feasibility: 1 / (1 + far / sx), relevance: Math.min(1, Math.max(0, gap) / sy) };
      c.score = c.room * c.evidence * c.feasibility * c.relevance;
      cands.push(c);
    });
    if (!cands.length) { res.reason = res.held ? 'recent' : 'weak'; return res; }
    var open = cands.filter(function (c) { return c.room >= 0.3 && c.score > 0; });
    if (!open.length) { res.reason = 'inrange'; return res; }
    var shown = open.filter(function (c) { return !(opts.never && opts.never[c.range.exposure.k]); });
    if (!shown.length) { res.reason = 'hidden'; return res; }
    shown.sort(function (a, b) { return b.score - a.score || (a.range.exposure.k < b.range.exposure.k ? -1 : 1); });
    res.status = 'one'; res.pick = shown[0]; res.lower = shown.length - 1;
    return res;
  }
  // The words for it: what was seen lately, what went with better mornings, and how it was chosen.
  function bottleneckText(res) {
    var c = res.pick, r = c.range, E = r.exposure, O = res.outcome, unit = O.unit || '', f = function (v) { return fmt(v, E.fmt); }, y = function (v) { return round(v, O.dec) + unit; };
    var night = E.lag === 0, when = night ? 'nights' : 'days', low = c.recent.below >= c.recent.above;
    var where = low ? (E.fmt === 'mid' ? 'earlier than ' : 'under ') + f(c.lo) : (E.fmt === 'mid' ? 'later than ' : 'at or over ') + f(c.hi);
    var n = low ? c.recent.below : c.recent.above, name = E.name.replace(' the day before', '');
    var want = r.status === 'plateau' ? f(c.lo) + ' or more' : rangeText(r);
    return {
      title: name,
      text: 'On ' + n + ' of your last ' + c.recent.n + ' recorded ' + when + ', ' + name.toLowerCase() + ' was ' + where + '. Mornings after ' + want + ' averaged ' + y(c.good) + ' ' + O.say + '; the rest averaged ' + y(r.rest) + '.' +
        (r.status === 'plateau' ? ' Going further past that added nothing clear.' : ''),
      why: [
        'Observed: ' + round(c.gap, O.dec) + (O.unit && O.unit !== '/5' ? ' ' + O.unit : c.gap === 1 ? ' point' : ' points') + ' higher ' + O.say + ' in that range, over ' + r.n + ' mornings, ' + niceDay(r.from) + ' to ' + niceDay(r.to) + (r.source ? ', one source (' + r.source + ')' : '') + (r.excluded ? '; ' + r.excluded + ' from another source left out' : '') + '.',
        'Why this one: ' + (c.recent.n - c.recent.inRange) + ' of ' + c.recent.n + ' recent ' + when + ' were outside the range, the difference showed in both halves of the period, and a typical miss was ' + fmt(c.far, E.fmt === 'mid' || E.fmt === 'hm' ? 'min' : E.fmt) + ' away.',
        res.checked + ' things were compared for ' + O.say + '; ' + res.held + ' held up' + (res.lower ? ', and ' + res.lower + ' other ranked lower and ' + (res.lower === 1 ? 'is' : 'are') + ' not shown as advice' : '') + '.',
        'Other explanations: weekends, travel, illness, a busy stretch or a new device can move both numbers. This is what went together in your records, not proof of what led to it.'
      ]
    };
  }

  /* 35.2 Best days: the top tenth of mornings by a self-rating, against typical days of the same kind. */
  function bestDays(rows, outcomeK) {
    var O = outcomeOf(outcomeK || 'energy'), list = [], idx = {};
    rows.forEach(function (r, i) { idx[r.d] = i; var y = r.data[O.key]; if (y && !r.issue) list.push({ d: r.d, y: y.v, i: i, src: y.source }); });
    var main = mostly(list.map(function (p) { return p.src; })); list = list.filter(function (p) { return p.src === main; });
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
      var from = mostly(rows.map(function (r) { return r.data[I.key]; }).filter(Boolean).map(function (v) { return v.source; }));
      function get(p) { var r = rows[p.i - I.lag]; if (I.lag && (!r || !addOk(r.d, p.d))) return null; var v = r && r.data[I.key]; return v && v.source === from ? v.v : null; }
      var diffs = [], bv = [], tv = [];
      best.forEach(function (p) {
        var x = get(p); if (x === null) return;
        var same = typical.filter(function (q) { return weekend(q.d) === weekend(p.d); }).map(get).filter(function (v) { return v !== null; });
        if (same.length < 3) return;
        diffs.push(x - mean(same)); bv.push(x); tv = tv.concat(same);
      });
      if (diffs.length < MIN_BEST) return { name: I.name, fmt: I.fmt, n: diffs.length, status: 'few' };
      var m = mean(diffs), se = sd(diffs) / Math.sqrt(diffs.length);
      return { name: I.name, fmt: I.fmt, n: diffs.length, diff: m, se: se, best: mean(bv), status: Math.abs(m) > tbar(diffs.length) * se ? 'clear' : 'unclear' };
    });
    res.status = 'ok';
    return res;
  }

  /* 38.3 Delayed effects: does a day's activity, caffeine or alcohol go with the outcome 1, 2 or 3 days later?
     Lags are fixed in advance. Each is looked for in the earlier half of the days (above vs at or below the median,
     or yes vs no) and only reported when the later half, which it was not picked from, shows the same direction past
     a bar raised for the number of candidates carried over (Bonferroni). Everything else is inconclusive. */
  var LAGGED = [
    { name: 'Steps', key: 'Steps', fmt: 'int' }, { name: 'Active calories', key: 'Active energy', fmt: 'kcal' },
    { name: 'Workout minutes', key: 'Movement', fmt: 'min' }, { name: 'Caffeine', key: 'Caffeine', fmt: 'mg' },
    { name: 'Alcohol', key: 'Alcohol', factor: true }
  ];
  var ZB = [1.96, 2.24, 2.39, 2.5, 2.58, 2.64, 2.69, 2.73, 2.77, 2.81, 2.84, 2.87, 2.89, 2.91, 2.94];
  function dayN(d) { return Math.round(Date.parse(d + 'T12:00:00Z') / 864e5); }
  function split(list, cut, binary) {
    var hi = [], lo = [];
    list.forEach(function (p) { (binary ? p.x > 0 : p.x > cut) ? hi.push(p.y) : lo.push(p.y); });
    if (hi.length < 6 || lo.length < 6) return null;
    var diff = mean(hi) - mean(lo), se = Math.sqrt(sd(hi) * sd(hi) / hi.length + sd(lo) * sd(lo) / lo.length);
    return { diff: diff, z: se > 0 ? diff / se : 0, nHi: hi.length, nLo: lo.length, hi: mean(hi), lo: mean(lo) };
  }
  function delayed(rows, outcomeK) {
    var O = outcomeOf(outcomeK || 'energy'), byN = {}, cands = [], tried = 0;
    rows.forEach(function (r) { byN[dayN(r.d)] = r; });
    // Daily tags join as yes/no inputs: only days answered count (happened against didn't happen; a day with no
    // answer is unknown and left out). At most the five most-answered tags, so the bar doesn't climb for nothing.
    var tagN = {};
    rows.forEach(function (r) { Object.keys(r.factors || {}).forEach(function (k) { if (k.indexOf('Tag · ') === 0) { var t = tagN[k] = tagN[k] || { yes: 0, no: 0 }; if (r.factors[k]) t.yes++; else t.no++; } }); });
    var tags = Object.keys(tagN).filter(function (k) { return tagN[k].yes >= 8 && tagN[k].no >= 8; })
      .sort(function (x, y) { return tagN[y].yes + tagN[y].no - tagN[x].yes - tagN[x].no || (x < y ? -1 : 1); }).slice(0, 5)
      .map(function (k) { return { name: 'the tag “' + k.slice(6) + '”', key: k, factor: true, tag: k.slice(6) }; });
    LAGGED.concat(tags).forEach(function (I) {
      [1, 2, 3].forEach(function (lag) {
        var list = [];
        rows.forEach(function (r) {
          var y = r.data[O.key], src = byN[dayN(r.d) - lag]; if (!y || r.issue || !src) return;
          var x = I.factor ? src.factors && src.factors[I.key] : src.data[I.key] && src.data[I.key].v;
          if (x === undefined || x === null || !isFinite(x)) return;
          list.push({ d: r.d, x: +x, y: y.v });
        });
        if (list.length < 24) return;
        tried++;
        var half = list.length >> 1, xs = list.slice(0, half).map(function (p) { return p.x; }).sort(function (a, b) { return a - b; }), cut = xs[xs.length >> 1];
        var a = split(list.slice(0, half), cut, I.factor), b = split(list.slice(half), cut, I.factor);
        if (a && Math.abs(a.z) >= 1.96) cands.push({ input: I, lag: lag, early: a, late: b, n: list.length, cut: cut, from: list[0].d, to: list[list.length - 1].d });
      });
    });
    var bar = ZB[Math.min(ZB.length - 1, Math.max(0, cands.length - 1))];
    var held = cands.filter(function (c) { return c.late && Math.sign(c.late.z) === Math.sign(c.early.z) && Math.abs(c.late.z) >= bar; });
    return { outcome: O, tried: tried, candidates: cands.length, held: held, bar: bar, tags: tags.length, status: tried ? 'ok' : 'few' };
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

  var api = { OUTCOMES: OUTCOMES, EXPOSURES: EXPOSURES, INPUTS: INPUTS, range: range, ranges: ranges, rangeText: rangeText, plateauText: plateauText, bestDays: bestDays,
    shortfall: shortfall, delayed: delayed, bottleneck: bottleneck, bottleneckText: bottleneckText, LAGGED: LAGGED, fmt: fmt, niceDay: niceDay, round: round, MIN_PAIRS: MIN_PAIRS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenPersonal = api;
})(this);

/* Lumen whole health (docs/WHOLE-HEALTH.md): twelve areas, each rated from the person's own readings, or not at all.
   There is no overall number, and nothing here touches the Longevity score. Plain JS, no DOM, so Node tests can run it.

   rate(x, end) -> { key: { pts, state, day, say, rows, so, cap } } for the 28 days ending on `end`.
     pts: 0 to 100, or null while there is too little to go on. An area is only as good as its weakest part, so one good
          number never hides a poor one. state: 0 needs work (under 33.3), 1 getting there, 2 good (66.7 and up), null.
     day: the newest reading used. say: the main reading in words. rows: [name, value] pairs. so: progress to a rating.
     cap: the health watch item that holds the area down, when there is one.
   page(x) -> the same for today, with move: 1 better, -1 worse than four weeks ago, 0 no clear change or not known.

   Where the cut-offs come from is in docs/WHOLE-HEALTH.md, with Lumen's own guesses marked as such.
   x: { today, days, log, sex, age, heightCm, watch: watch.look() items for today, train(d), bed(d), pulse(d), fit(d), pct(v),
        food(d), plan(d), checkin(d), no(d), labs(d), due(d), labsDue: how many, len(cm), nice(d) } */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var SC = node ? require('./score.js') : root.LumenScore, WA = node ? require('./watch.js') : root.LumenWatch, CR = node ? require('./care.js') : root.LumenCare;
  var LOW = 33.4, GOOD = 66.7, SPAN = 28;
  // [key, name, short name for the wheel, what it is rated on, what a first rating needs]
  var AREAS = [
    ['sleep', 'Sleep', 'Sleep', 'How long you sleep, how steady your bedtime is and how restful the nights are, over 4 weeks', '14 nights with the ring'],
    ['fit', 'Heart and fitness', 'Fitness', 'A fitness test from the last year against people your age and sex, and your lowest pulse asleep over 4 weeks', 'a fitness test, and your age and sex'],
    ['move', 'Daily movement', 'Moving', 'Your steps and your active minutes over 4 weeks', '14 days with steps'],
    ['str', 'Strength', 'Strength', 'Strength minutes and strength days a week, over 4 weeks', '2 weeks of logged workouts, with strength in them'],
    ['bp', 'Blood pressure', 'Pressure', 'The average of your last week of home readings, from the last 30 days', '3 days of readings from this month, top and bottom number'],
    ['blood', 'Blood work', 'Blood work', 'Your newest cholesterol, blood sugar and other results from the last year', 'a cholesterol and a blood sugar result from the last year'],
    ['food', 'Food', 'Food', 'Protein, fiber, salt and saturated fat, only on days you marked as fully logged', '7 fully logged days in 4 weeks'],
    ['weight', 'Weight', 'Weight', 'Your waist against your height, which says more about health than weight alone', '2 weigh-ins this month, your height, and your waist from the last 3 months'],
    ['mood', 'Mood and stress', 'Mood', 'How you said you felt, and your stress, over 4 weeks', '10 days with your mood in 4 weeks'],
    ['gut', 'Digestion', 'Digestion', 'How often stools are a normal type, and how often something was off, over 4 weeks', '7 days with a stool type in 4 weeks'],
    ['teeth', 'Teeth and skin', 'Teeth', 'Brushing and flossing over 4 weeks. Skincare is shown but not rated', '7 days in 4 weeks with both morning and night brushing answered'],
    ['check', 'Checkups', 'Checkups', 'Visits on file, and whether any is past its date', 'your last visits']
  ];
  var KEYS = AREAS.map(function (a) { return a[0]; });
  // Which area each health watch item belongs to. "Take it again" items are not here: one reading is not a rating.
  var CAP = { 'bp-avg': 'bp', labs: 'blood', mood: 'mood', blood: 'gut', loose: 'gut', stool: 'gut', weight: 'weight', 'night-oxygen': 'sleep' };

  // The last answer is kept: a rating asks for the same first day again for every line in the log.
  var addD, addN, addV;
  function add(d, n) { if (d !== addD || n !== addN) { addV = SC.addDays(d, n); addD = d; addN = n; } return addV; }
  function gap(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function mean(a) { return a.length ? a.reduce(function (t, v) { return t + v; }, 0) / a.length : null; }
  function span(end, n) { var o = []; for (var i = n - 1; i >= 0; i--) o.push(add(end, -i)); return o; }
  function is(v) { return typeof v === 'number' && isFinite(v); }
  // Points between the given pairs, flat past either end. Pairs run up in the first number.
  function pt(v, K) { return v <= K[0][0] ? K[0][1] : SC.curve(v, K); }
  function worst(a) { a = a.filter(is); return a.length ? Math.min.apply(null, a) : null; }
  function stateOf(p) { return p === null ? null : p < 33.3 ? 0 : p < 66.65 ? 1 : 2; }
  function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ','); }
  function hm(h) { var m = Math.round(h * 60); return Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; }
  function pc(v) { return Math.round(v * 100) + '%'; }
  // The same with a decimal beside the line at 50%, so 49.6% never reads as the 50% it is under.
  function pcw(v) { return Math.abs(v - .5) < .01 && Math.abs(v - .5) >= .0005 ? (Math.round(v * 1000) / 10).toFixed(1) + '%' : pc(v); }
  // Weeks of the last four there has been anything to count: two weeks of records aren't divided by four.
  function weeksOf(first, end) { return Math.max(2, Math.min(SPAN, gap(first, end) + 1) / 7); }
  function count(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  var RATE = {
    sleep: function (x, end) {
      var N = span(end, SPAN).filter(function (d) { var r = x.days[d]; return r && r.total > 0 && !r.sleepEstimated; }), n = N.length;
      if (n < 14) return { so: n + ' of 14 nights', rows: [['Nights so far', n + ' of 14']] };
      var h = mean(N.map(function (d) { return x.days[d].total / 3600; })), B = N.filter(function (d) { return !x.days[d].windowEstimated; }).map(x.bed).filter(is), E = N.map(function (d) { return x.days[d].efficiency; }).filter(function (v) { return v > 0 && v <= 100; });
      var s = B.length >= 10 ? SC.spread(B) : null, e = E.length >= 10 ? mean(E) : null;
      return { day: N[n - 1], say: hm(h) + ' a night', rows: [['Asleep', hm(h) + ' a night']].concat(s === null ? [] : [['Bedtime moves by', Math.round(s) + ' minutes']], e === null ? [] : [['Asleep while in bed', Math.round(e) + '%']], [['Nights counted', String(n)]]),
        pts: worst([pt(h, [[4, 0], [6, LOW], [7, GOOD], [7.5, 100], [9, 100], [10, 60]]), s === null ? null : pt(s, [[20, 100], [40, GOOD], [80, LOW], [120, 0]]), e === null ? null : pt(e, [[65, 0], [78, LOW], [85, GOOD], [92, 100]])]) };
    },
    fit: function (x, end) {
      var t = x.fit(end), P = span(end, SPAN).map(function (d) { return x.pulse(d); }).filter(is), rest = P.length >= 14 ? mean(P) : null, rows = rest === null ? [] : [['Lowest pulse asleep', String(Math.round(rest))]];
      var p = t ? x.pct(t.sea || t.v) : null;
      if (!t) return { so: 'no test from the last year', rows: [['Fitness test', 'None yet']].concat(rows) };
      if (p === null) return { so: 'your age and sex are missing', rows: [['Fitness test', t.v.toFixed(1)]].concat(rows) };
      return { day: t.day, say: 'Fitter than ' + Math.round(Math.min(99, p)) + '% of people like you', rows: [['Fitness test (VO₂ max)', t.v.toFixed(1)], ['Fitter than', Math.round(Math.min(99, p)) + '% of people like you']].concat(rows),
        pts: worst([pt(p, [[0, 0], [25, LOW], [75, GOOD], [95, 100]]), rest === null ? null : pt(rest, [[46, 100], [58, GOOD], [70, LOW], [82, 0]])]) };
    },
    move: function (x, end) {
      // Today is still going, so its steps are left out.
      var N = span(add(end, -1), SPAN).filter(function (d) { return x.days[d] && is(x.days[d].steps); }), n = N.length;
      if (n < 14) return { so: n + ' of 14 days', rows: [['Days so far', n + ' of 14']] };
      var s = mean(N.map(function (d) { return x.days[d].steps; })), a = 0; span(add(end, -1), SPAN).forEach(function (d) { var t = x.train(d); if (t) a += (t.mod || 0) + 2 * (t.vig || 0); }); a /= weeksOf(N[0], add(end, -1));
      return { day: N[n - 1], say: num(Math.round(s / 100) * 100) + ' steps a day', rows: [['Steps', num(Math.round(s / 100) * 100) + ' a day'], ['Active minutes', Math.round(a) + ' a week'], ['Days counted', String(n)]],
        // Past 60, studies stop finding more benefit at fewer steps.
        pts: worst([pt(s * (x.age >= 60 ? 1.25 : 1), [[0, 0], [4000, LOW], [8000, GOOD], [10000, 100]]), pt(a, [[0, 0], [60, LOW], [150, GOOD], [300, 100]])]) };
    },
    str: function (x, end) {
      var D = span(end, 90).map(function (d) { var t = x.train(d); return { d: d, s: t && t.str || 0, any: !!t && (t.str || t.mod || t.vig) > 0 }; }), M = D.slice(-SPAN), all = D.filter(function (o) { return o.any; }), S = D.filter(function (o) { return o.s > 0; }), wk = [0, 1, 2, 3].filter(function (i) { return M.slice(i * 7, i * 7 + 7).some(function (o) { return o.any; }); }).length;
      // No strength logged at all could mean it is simply not written down, so that is unknown, not zero.
      if (!S.length) return { so: 'no strength logged', rows: [['Strength workouts', 'None logged']] };
      if (gap(all[0].d, end) < 13 || wk < 2 && gap(S[S.length - 1].d, end) >= SPAN) return { so: 'not enough weeks yet', rows: [['Last strength workout', x.nice(S[S.length - 1].d)]] };
      var ws = weeksOf(all[0].d, end), m = M.reduce(function (t, o) { return t + o.s; }, 0) / ws, n = M.filter(function (o) { return o.s > 0; }).length / ws;
      return { day: S[S.length - 1].d, say: Math.round(m) + ' minutes over ' + (Math.round(n * 10) / 10) + (Math.round(n * 10) === 10 ? ' day a week' : ' days a week'), rows: [['Strength', Math.round(m) + ' minutes a week'], ['Strength days', (Math.round(n * 10) / 10) + ' a week']],
        pts: worst([pt(m, [[0, 0], [15, LOW], [40, GOOD], [60, 100]]), pt(n, [[0, 0], [0.7, LOW], [1.75, GOOD], [2, 100]])]) };
    },
    bp: function (x, end) {
      var P = WA.pressure(x.log.filter(function (e) { return !e.del && e.day <= end; }), add(end, -29)), n = P.days.length;
      if (n < 3 || !P.s || !P.d) return { so: n + ' of 3 days', rows: [['Days measured', n + ' of 3']] };
      return { day: P.days[n - 1], say: P.s + ' over ' + P.d, rows: [['Average', P.s + ' over ' + P.d], ['Days counted', String(n)]],
        // Under 120 over 80 is normal, 120 to 129 is raised, and 130 or 80 is where high blood pressure starts.
        pts: worst([pt(P.s, [[110, 100], [119, GOOD], [120, 66], [129, LOW], [130, 33], [160, 0]]), pt(P.d, [[70, 100], [79, GOOD], [80, 33], [100, 0]])]) };
    },
    blood: function (x, end) {
      var R = x.labs(end).filter(function (r) { return !/ BP$/.test(r.name) && r.state !== 'old'; }), has = function (re) { return R.some(function (r) { return re.test(r.name); }); }, fat = has(/^(LDL-C|ApoB)$/), sugar = has(/^(HbA1c|Fasting glucose)$/);
      var W = { fine: 'Fine', watch: 'Could be better', doctor: 'Show your doctor', repeat: 'Test it again' }, rows = R.map(function (r) { return [r.name, r.value + (r.unit === '%' ? '%' : ' ' + r.unit) + ' · ' + W[r.state]]; }), day = R.map(function (r) { return r.day || add(end, -7 * r.age); }).sort().pop();
      if (!fat || !sugar) return { so: !R.length ? 'no results from the last year' : 'no ' + (!fat && !sugar ? 'cholesterol or blood sugar' : fat ? 'blood sugar' : 'cholesterol') + ' result', rows: rows.length ? rows : [['Results', 'None from the last year']] };
      var off = R.filter(function (r) { return r.state !== 'fine'; }), doc = R.filter(function (r) { return r.state === 'doctor'; }), big = R.filter(function (r) { return r.age <= 4 && /^(better|worse)$/.test(r.moved || ''); }).map(function (r) { return r.moved; });
      return { day: day, say: !off.length ? 'All ' + R.length + ' results look fine' : off.length + ' of ' + R.length + ' could be better', rows: rows, pts: doc.length ? 15 : off.length ? 50 : 100,
        // Two tests always differ a little. Only a change past that wobble counts, and only when they all point one way.
        moved: big.length && big.every(function (m) { return m === big[0]; }) ? (big[0] === 'better' ? 1 : -1) : 0 };
    },
    food: function (x, end) {
      var F = span(end, SPAN).map(function (d) { var f = x.food(d); return f ? { d: d, f: f, g: x.plan(d) } : null; }).filter(Boolean), of = function (k) { return F.filter(function (o) { return is(o.f[k]); }); };
      var P = of('protein'), B = of('fiber'), n = Math.min(P.length, B.length);
      if (n < 7) return { so: n + ' of 7 full days', rows: [['Full days so far', n + ' of 7']] };
      var share = function (L, k) { return mean(L.map(function (o) { return o.f[k] / o.g[k]; })); }, p = share(P, 'protein'), b = share(B, 'fiber'), K = [[0, 0], [0.6, LOW], [0.9, GOOD], [1, 100]];
      var over = [['sodium', 'Salt (sodium)', 2300, ' mg'], ['satFat', 'Saturated fat', 20, ' g']].map(function (l) { var L = of(l[0]); return L.length < 7 ? null : { row: [l[1], num(mean(L.map(function (o) { return o.f[l[0]]; }))) + l[3] + ' a day'], hi: mean(L.map(function (o) { return o.f[l[0]]; })) > l[2] }; }).filter(Boolean);
      return { day: F[F.length - 1].d, say: 'Protein ' + pc(p) + ', fiber ' + pc(b) + ' of target', rows: [['Protein', num(mean(P.map(function (o) { return o.f.protein; }))) + ' g, ' + pc(p) + ' of target'], ['Fiber', num(mean(B.map(function (o) { return o.f.fiber; }))) + ' g, ' + pc(b) + ' of target']].concat(over.map(function (o) { return [o.row[0], o.row[1] + (o.hi ? ', over the limit' : '')]; }), [['Full days counted', String(n)]]),
        pts: worst([pt(p, K), pt(b, K), over.some(function (o) { return o.hi; }) ? 60 : null]) };
    },
    weight: function (x, end) {
      var L = x.log.filter(function (e) { return !e.del && e.day <= end; }), W = L.filter(function (e) { return e.type === 'weight' && e.kg > 0 && e.day > add(end, -SPAN); }), w = L.filter(function (e) { return e.type === 'measure' && e.site === 'waist' && e.cm > 0 && e.day > add(end, -91); }).sort(function (a, b) { return a.at < b.at ? -1 : 1; }).pop(), h = x.heightCm;
      var miss = [W.length < 2 ? count(2 - W.length, 'more weigh-in') : '', h > 0 ? '' : 'your height', w ? '' : 'your waist'].filter(Boolean), rows = [['Weigh-ins this month', String(W.length)], ['Height', h > 0 ? x.len(h) : 'Not added'], ['Waist', w ? x.len(w.cm) : 'Not measured']];
      if (miss.length) return { so: 'missing ' + miss.join(' and ').replace(/ and (?=.* and )/, ', '), rows: rows, miss: miss };
      var r = w.cm / h, bmi = mean(W.map(function (e) { return e.kg; })) / (h * h / 1e4);
      return { day: [w.day, W[W.length - 1].day].sort()[0], say: 'Waist is ' + pcw(r) + ' of your height', rows: [['Waist against height', pcw(r) + ', aim under 50%']].concat(rows), pts: worst([pt(r, [[0.44, 100], [0.4999, GOOD], [0.5, 66], [0.5999, LOW], [0.6, 33], [0.7, 0]]), bmi < 18.5 ? 30 : null]), thin: bmi < 18.5 };
    },
    mood: function (x, end) {
      var C = span(end, SPAN).map(function (d) { var c = x.checkin(d); return c && c.score >= 1 ? { d: d, m: +c.score, s: c.stress >= 1 ? +c.stress : null } : null; }).filter(Boolean), n = C.length;
      if (n < 10) return { so: n + ' of 10 days', rows: [['Days so far', n + ' of 10']] };
      var low = C.filter(function (c) { return c.m <= 2; }).length / n, m = mean(C.map(function (c) { return c.m; })), S = C.filter(function (c) { return c.s !== null; }), hi = S.length >= 10 ? S.filter(function (c) { return c.s >= 4; }).length / S.length : null;
      return { day: C[n - 1].d, say: 'Mood ' + (Math.round(m * 10) / 10) + ' of 5', rows: [['Mood', (Math.round(m * 10) / 10) + ' of 5'], ['Low days', Math.round(low * n) + ' of ' + n]].concat(hi === null ? [] : [['High-stress days', Math.round(hi * S.length) + ' of ' + S.length]]),
        pts: worst([pt(low, [[0, 100], [0.15, GOOD], [0.4, LOW], [0.7, 0]]), pt(m, [[1.8, 0], [2.5, LOW], [3.4, GOOD], [4.3, 100]]), hi === null ? null : pt(hi, [[0.1, 100], [0.3, GOOD], [0.8, LOW]])]) };
    },
    gut: function (x, end) {
      var by = {}, off = {}; x.log.forEach(function (e) { if (e.del || e.type !== 'stool' || !(e.bristol > 0) || e.day > end || e.day <= add(end, -SPAN)) return; (by[e.day] = by[e.day] || []).push(+e.bristol); if ((e.flags || []).some(function (f) { return f !== 'Saw blood'; })) off[e.day] = 1; });
      var D = Object.keys(by).sort(), n = D.length; if (n < 7) return { so: n + ' of 7 days', rows: [['Days so far', n + ' of 7']] };
      var ok = D.filter(function (d) { return by[d].every(function (b) { return b >= 3 && b <= 5; }); }).length / n, f = D.filter(function (d) { return off[d]; }).length / n;
      return { day: D[n - 1], say: 'Normal on ' + Math.round(ok * n) + ' of ' + n + ' days', rows: [['Normal type', Math.round(ok * n) + ' of ' + n + ' days'], ['Urgent, strained or not done', Math.round(f * n) + ' of ' + n + ' days']],
        pts: worst([pt(ok, [[0, 0], [0.4, LOW], [0.75, GOOD], [0.95, 100]]), pt(f, [[0.05, 100], [0.25, GOOD], [0.8, LOW]])]) };
    },
    teeth: function (x, end) {
      var by = {}, skin = {}; x.log.forEach(function (e) { if (e.del || e.day > end || e.day <= add(end, -SPAN)) return; if (e.type === 'skin') skin[e.day] = 1; if (e.type !== 'oral') return; var o = by[e.day] = by[e.day] || { floss: 0 }, s = e.steps || []; if (s.indexOf('brush') >= 0) o[CR.slotOf(e, e.day)] = 1; if (s.indexOf('floss') >= 0 || s.indexOf('waterfloss') >= 0) o.floss = 1; });
      // Only a day with both ends answered counts: a night nobody wrote down is unknown, not a miss.
      var D = span(end, SPAN).map(function (d) { var o = by[d] || { floss: 0 }, no = x.no(d), a = o.morning ? 1 : no.indexOf('morning') >= 0 ? 0 : null, b = o.evening ? 1 : no.indexOf('evening') >= 0 ? 0 : null; return a === null || b === null ? null : { d: d, n: a + b, f: o.floss }; }).filter(Boolean), n = D.length;
      if (n < 7) return { so: n + ' of 7 days', rows: [['Days so far', n + ' of 7']] };
      var b = mean(D.map(function (o) { return o.n; })), f = mean(D.map(function (o) { return o.f; })) * 7, sk = Object.keys(skin).length;
      return { day: D[n - 1].d, say: 'Brushing ' + (Math.round(b * 10) / 10) + ' times a day', rows: [['Brushing', (Math.round(b * 10) / 10) + ' times a day'], ['Flossing', Math.round(f) + ' days a week']].concat(sk ? [['Skincare, not rated', sk + ' of 28 days']] : []),
        pts: worst([pt(b, [[0, 0], [1, LOW], [1.7, GOOD], [2, 100]]), pt(f, [[0, 40], [4, GOOD], [7, 100]])]) };
    },
    check: function (x, end) {
      var V = x.log.filter(function (e) { return !e.del && e.type === 'exam' && e.day <= end; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; }), last = function (k) { return V.filter(function (e) { return e.kind === k; }).pop(); }, Q = x.due(end), late = Q.filter(function (q) { return q.late; });
      /* With the checkups page answered, its list decides: one that is due needs work, and nothing due is only "good"
         when at least half of them are known. */
      var L = x.checks ? x.checks(end) : null;
      if (L && L.length) {
        var D = L.filter(function (i) { return i.state === 'due'; }), known = L.filter(function (i) { return i.state !== 'unsure'; }).length;
        if (!D.length && !late.length && known * 2 < L.length) return { so: 'too many not sure yet', rows: [['Known', known + ' of ' + L.length]] };
        return { day: end, say: late.length ? late[0].name + ' is past its date' : D.length ? D[0].name + (D.length > 1 ? ' and ' + (D.length - 1) + ' more due' : ' is due') : x.labsDue && end === x.today ? 'Blood work is due again' : 'Nothing due that Lumen knows of',
          rows: D.slice(0, 5).map(function (i) { return [i.name, 'Due']; }).concat([['Known', known + ' of ' + L.length]]), pts: late.length ? 15 : D.length || x.labsDue && end === x.today ? 50 : 100 };
      }
      if (!V.length) return { so: 'no visits on file', rows: [['Visits on file', 'None']] };
      var d = last('dental'), c = last('checkup'), fresh = function (e, n) { return !!e && gap(e.day, end) <= n; }, all = fresh(d, 365) && fresh(c, 730);
      if (!d && !c && !Q.length) return { so: 'no checkup or dental visit on file', rows: [['Last checkup', 'Not on file'], ['Last dental visit', 'Not on file']] };
      return { day: V[V.length - 1].day, say: late.length ? late[0].name + ' is past its date' : all && !x.labsDue ? 'Nothing overdue' : !fresh(d, 365) ? 'No dental visit in the last year' : !fresh(c, 730) ? 'No checkup in the last 2 years' : 'Blood work is due again',
        rows: [['Last checkup', c ? x.nice(c.day) : 'Not on file'], ['Last dental visit', d ? x.nice(d.day) : 'Not on file']].concat(Q.slice(0, 4).map(function (q) { return [q.name, (q.late ? 'Was due ' : 'Due ') + x.nice(q.day)]; })), pts: late.length ? 15 : all && !(x.labsDue && end === x.today) ? 100 : 50 };
    }
  };

  function rate(x, end) {
    var out = {};
    KEYS.forEach(function (k) { var r = RATE[k](x, end); if (r.pts === undefined) r.pts = null; r.state = stateOf(r.pts); if (r.pts === null) r.day = ''; out[k] = r; });
    return out;
  }
  // A rating has to move this far in four weeks to be called better or worse, so a normal wobble says nothing.
  var MOVED = { weight: 8 }, STEP = 12;
  function page(x) {
    var now = rate(x, x.today), was = rate(x, add(x.today, -SPAN));
    KEYS.forEach(function (k) {
      var a = now[k], b = was[k], d = a.pts === null || b.pts === null ? 0 : a.pts - b.pts;
      a.move = k === 'blood' ? a.moved || 0 : Math.abs(d) >= (MOVED[k] || STEP) ? (d > 0 ? 1 : -1) : 0;
      // What it was four weeks ago, where that line holds everything the rating looks at.
      a.was = a.move && (k === 'str' || k === 'bp') && b.say !== a.say ? b.say : '';
    });
    // Something the health watch wants seen always counts as needing work, even where there is too little to rate.
    (x.watch || []).forEach(function (w) { var a = now[CAP[w.id]]; if (!a || a.cap) return; a.cap = w; a.state = 0; if (a.pts === null) { a.say = w.title; a.day = /^\d{4}-\d\d-\d\d$/.test(w.key) ? w.key : ''; } });
    return now;
  }
  function tally(P) {
    var o = { known: 0, work: 0, good: 0, better: [], worse: [] };
    KEYS.forEach(function (k) { var a = P[k]; if (a.state === null) return; o.known++; if (a.state === 0) o.work++; if (a.state === 2) o.good++; if (a.move > 0) o.better.push(k); if (a.move < 0) o.worse.push(k); });
    return o;
  }
  /* The one next step, as { k: area or '', why }. Safety first, then a visit that is overdue, then the roadmap (which
     already picks what helps most in sleep, fitness, movement and strength), then the other areas that need work. With
     little known, the easiest missing reading. o: { now: the most pressing watch item, rest, step: the roadmap's step,
     noBp: a cuff is needed and none was ever used }. */
  var OWN = { regular: 'sleep', longer: 'sleep', easy: 'fit', hard: 'fit', steps: 'move', strength: 'str' };
  var REST = ['food', 'mood', 'weight', 'teeth', 'gut', 'bp', 'blood'], ASK = ['sleep', 'bp', 'mood', 'move', 'fit', 'str', 'blood', 'weight', 'check', 'food', 'teeth'];
  function next(P, o) {
    var t = tally(P), work = function (k) { return P[k].state === 0; };
    if (o.now) return { k: CAP[o.now.id] || (o.now.id.indexOf('bp') === 0 ? 'bp' : ''), why: 'watch' };
    if (work('check')) return { k: 'check', why: 'late' };
    if (o.rest) return { k: '', why: 'rest' };
    if (o.front) return { k: '', why: 'road' }; // what tops the roadmap is said here too, word for word
    var body = ['sleep', 'fit', 'move', 'str'].filter(work);
    if (body.length && o.step) return { k: OWN[o.step] || body[0], why: 'road' };
    var w = REST.filter(work)[0]; if (w) return { k: w, why: 'work' };
    if (body.length) return { k: body[0], why: 'work' };
    var ask = ASK.filter(function (k) { return P[k].state === null; })[0];
    if (t.known < 6 && ask && !(o.lead && o.step)) return { k: ask, why: 'ask' };
    if (o.step) return { k: OWN[o.step] || '', why: 'road' };
    if (ask) return { k: ask, why: 'ask' };
    return { k: '', why: 'keep' };
  }
  var api = { AREAS: AREAS, KEYS: KEYS, CAP: CAP, rate: rate, page: page, tally: tally, next: next, stateOf: stateOf };
  if (node) module.exports = api; else root.LumenWhole = api;
})(this);

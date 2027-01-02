/* Lumen sleep coach: a wake-time anchor and a six-week CBT-I program.
   Anchor: one wake time kept every day. suggest() picks it from the person's own weekday wake-ups (rounded to 15
   minutes); stats() says how the last two weeks went against it (on time within 30 minutes, the weekend gap);
   tip() gives one next step. The wind-down nudge and Tonight follow the anchor once it is set (quiz.js windDown).
   CBT-I: week 1 is a diary on the usual routine; then a sleep window from the time actually asleep, never under
   5.5 hours, that ends at the anchor. Each week the window grows 15 minutes when sleep fills 90% of it, stays
   at 85-90% and shrinks 15 minutes under 85% (never when the person says they are dangerously sleepy). Diary
   answers (minutes to fall asleep, minutes awake in the night) beat the ring's guess when both exist.
   Regularity: sri() is the Sleep Regularity Index over 28 days, midSpread() how much the middle of sleep moves, and
   lightsOut() the latest lights-out that still allows 7 hours asleep before the anchor.
   Plain JS, no DOM. Times are minutes from midnight; a bedtime after midnight counts past 1440 so it sorts late. */
(function (root) {
  'use strict';
  var HIT = 30, FLOOR = 330, CEIL = 510, STEP = 15, WEEKS_N = 6;

  function clockMin(iso) { var m = /T(\d\d):(\d\d)/.exec(iso || ''); return m ? +m[1] * 60 + +m[2] : null; }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(d, n) { if (root.LumenScore) return root.LumenScore.addDays(d, n); var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function between(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function weekday(d) { return new Date(d + 'T12:00:00Z').getUTCDay(); }
  function round15(m) { return Math.round(m / STEP) * STEP; }

  // The last n nights up to today with bed and wake times. A night belongs to the day it ends on.
  function nights(days, today, n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = addDays(today, -i), r = days && days[d];
      if (!r || !r.bedStart || !r.bedEnd || r.nightCut) continue; // a ring that stopped in the night says nothing about the wake-up
      var b = clockMin(r.bedStart), w = clockMin(r.bedEnd);
      if (b === null || w === null) continue;
      out.push({ d: d, bed: b < 720 ? b + 1440 : b, wake: w, tib: r.timeInBed > 0 ? r.timeInBed : null, total: r.total > 0 ? r.total : null, weekend: weekday(d) === 0 || weekday(d) === 6 });
    }
    return out;
  }

  // A wake time to anchor on: the usual weekday wake-up of the last four weeks, else the setup wake time.
  function suggest(days, today, setupWake) {
    var N = nights(days, today, 28), wd = N.filter(function (x) { return !x.weekend; }).map(function (x) { return x.wake; });
    if (wd.length >= 5) return round15(median(wd));
    var all = N.map(function (x) { return x.wake; });
    if (all.length >= 5) return round15(median(all));
    return setupWake > 0 ? round15(setupWake) : 420;
  }

  // How the last 14 nights went against the anchor.
  function stats(days, today, anchor) {
    var N = nights(days, today, 14), out = { n: N.length, hit: 0, late: 0, early: 0, drift: null, gap: null, last7: 0, hit7: 0, sri: null, sriDays: 0, mid: null };
    if (!N.length || anchor === null || anchor === undefined) return out;
    var diffs = N.map(function (x) { return x.wake - anchor; });
    diffs.forEach(function (x, i) {
      if (Math.abs(x) <= HIT) out.hit++; else if (x > 0) out.late++; else out.early++;
      if (between(N[i].d, today) < 7) { out.last7++; if (Math.abs(x) <= HIT) out.hit7++; }
    });
    out.drift = Math.round(median(diffs));
    var R = sri(days, today, SRI_DAYS); out.sri = R.sri; out.sriDays = R.days; out.mid = midSpread(days, today, 14);
    var we = N.filter(function (x) { return x.weekend; }).map(function (x) { return x.wake; }), wk = N.filter(function (x) { return !x.weekend; }).map(function (x) { return x.wake; });
    if (we.length >= 2 && wk.length >= 3) out.gap = Math.round(median(we) - median(wk));
    return out;
  }

  /* ---------- regularity ----------
     Sleep Regularity Index (Phillips et al.; used in the UK Biobank mortality papers): the chance that any two
     minutes 24 hours apart are in the same state, asleep or awake, scaled so 100 is perfectly regular and 0 is
     random. SRI = 200 * (P(same) - 0.5). Each night is its minute-level span from sources.js (onset to final
     wake-up, awake bouts cut out). Between two recorded nights in a row the person counts as awake; a day with no
     night on either side is missing, never guessed, so an unworn ring can't make sleep look regular or not. */
  var SRI_GOAL = 83, SRI_TOP = 87, SRI_DAYS = 28;
  function srcs() { return root.LumenSources || (typeof require === 'function' ? require('./sources.js') : null); }
  function spans(days, today, n) {
    var SR = srcs(), out = [];
    for (var i = n - 1; i >= 0; i--) { var d = addDays(today, -i), sp = SR && days && days[d] && !days[d].nightCut ? SR.sleepSpan(days[d]) : null; if (sp) { sp.d = d; out.push(sp); } }
    return out;
  }
  function sri(days, today, n) {
    var N = spans(days, today, n || SRI_DAYS);
    if (N.length < 3) return { sri: null, n: N.length, days: 0 };
    var t0 = N[0].on, t1 = N[N.length - 1].off, len = t1 - t0 + 1, st = new Int8Array(len).fill(-1), k;
    function mark(a, b, v) { for (var m = Math.max(a, t0); m < Math.min(b, t1 + 1); m++) st[m - t0] = v; }
    N.forEach(function (x, i) {
      var prev = N[i - 1];
      if (prev && between(prev.d, x.d) === 1 && x.on > prev.off) mark(prev.off, x.on, 0);
      mark(x.on, x.off, 1);
      x.gaps.forEach(function (g) { mark(g[0], g[1], 0); });
    });
    var same = 0, pairs = 0;
    for (k = 0; k + 1440 < len; k++) { var a = st[k], b = st[k + 1440]; if (a < 0 || b < 0) continue; pairs++; if (a === b) same++; }
    if (pairs < 3 * 1440) return { sri: null, n: N.length, days: Math.round(pairs / 1440) };
    return { sri: Math.round(200 * (same / pairs - 0.5)), n: N.length, days: Math.round(pairs / 1440) };
  }
  // How much the middle of sleep moves night to night: the standard deviation of the sleep midpoint, in minutes.
  function midSpread(days, today, n) {
    var N = spans(days, today, n || 14);
    if (N.length < 5) return null;
    var mids = N.map(function (x) { return ((Math.round((x.on + x.off) / 2) - 720) % 1440 + 1440) % 1440; }), mu = mean(mids);
    return Math.round(Math.sqrt(mean(mids.map(function (m) { return (m - mu) * (m - mu); })) * N.length / (N.length - 1)));
  }
  /* Lights-out for at least 7 hours asleep before the anchor (the sleep-medicine consensus floor), allowing the
     person's own usual time to fall asleep. latest: the last minute that still allows 7 hours; target: half an hour
     earlier, because more is better up to about 8. Minutes from midnight, past 1440 when after midnight. */
  function lightsOut(days, today, anchor) {
    if (anchor === null || anchor === undefined) return null;
    var lat = [], list = [], SC = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null);
    for (var i = 27; i >= 0; i--) { var r = days && days[addDays(today, -i)]; if (r && r.latency > 0) list.push(addDays(today, -i)); }
    SC.alike(days, list).forEach(function (d) { lat.push(days[d].latency / 60); });
    var L = lat.length >= 5 ? Math.max(5, Math.min(30, Math.round(median(lat)))) : 15, latest = anchor + 1440 - 420 - L;
    return { latest: latest, target: latest - 30, latency: L, fromRing: lat.length >= 5 };
  }

  // One next step, plain words.
  function tip(st) {
    if (st.n < 3) return { k: 'start', title: 'Same wake time, every day', text: 'Get up at your anchor time every day, weekends too, even after a short night. Your body clock sets itself from it, and the right bedtime follows.' };
    if (st.gap !== null && st.gap >= 60) return { k: 'weekend', title: 'Weekends ran ' + Math.round(st.gap) + ' min later', text: 'Sleeping in shifts your body clock like a small time-zone change, which makes Sunday night harder. Keep the anchor and, if you need it, nap 20 minutes in the early afternoon instead.' };
    if (st.late >= 4 && st.late > st.early) return { k: 'late', title: 'Most misses were sleeping in', text: 'Put the alarm across the room and get daylight in the first 30 minutes: outside if you can, it works even when cloudy. Go to bed a little earlier only once getting up feels easier.' };
    if (st.sri !== null && st.sri !== undefined && st.sri < SRI_GOAL && st.n >= 7) return { k: 'regular', title: 'Regularity ' + st.sri + ', aim for ' + SRI_GOAL + '+', text: 'Sleep that starts and ends at the same times every day, weekends included, is linked to longer life even more strongly than sleep length. Keep the anchor and go to bed within the same half hour each night.' };
    if (st.early >= 4) return { k: 'early', title: 'Waking before the anchor', text: 'If you wake early and can\'t get back to sleep, get up rather than lie there. Bright light in the evening and dimmer mornings can nudge the clock later.' };
    if (st.last7 && st.hit7 >= st.last7 - 1) return { k: 'steady', title: 'Steady', text: 'You kept the anchor on ' + st.hit7 + ' of the last ' + st.last7 + ' mornings. Keep it; this is the habit that holds everything else in place.' };
    return { k: 'light', title: 'Light in the first half hour', text: 'Morning daylight is the strongest signal for your body clock. Step outside soon after your anchor time, even for 10 minutes.' };
  }

  /* ---------- CBT-I ---------- */
  var SCREEN = [
    'Bipolar disorder or a seizure disorder',
    'Sleep apnea that isn\'t treated, or loud snoring with pauses in breathing',
    'Pregnancy',
    'Work or driving where drowsiness is dangerous',
    'Shift work, or sleep hours that keep changing',
    'A health condition or medicine that strongly affects sleep'
  ];
  var WEEKS = [
    { t: 'How sleep works', p: [
      'Two things make you sleepy at night: sleep drive, which builds the longer you are awake, and your body clock, which is set by when you get up and by morning light.',
      'Insomnia often keeps going because of things meant to help: going to bed early, lying in, napping, or staying in bed awake. Each one weakens sleep drive or blurs the clock.',
      'This week, keep your usual routine and answer two questions each morning. That diary sets your sleep window next week.'],
      todo: ['Keep your wake time every day', 'Answer the diary each morning', 'Daylight within 30 minutes of waking'] },
    { t: 'Your sleep window', p: [
      'From your diary, Lumen sets a window about as long as the time you actually sleep. Less time in bed builds sleep drive, so sleep comes faster and holds better. As it firms up, the window grows.',
      'Expect to feel more tired for a week or two. That is the method working. Don\'t drive or do anything risky while drowsy, and tell Lumen if the sleepiness is dangerous: the window then never shrinks.'],
      todo: ['In bed no earlier than the window starts', 'Up at your anchor time, every day', 'No naps, or one under 20 minutes before 3 PM if you must'] },
    { t: 'Bed is for sleep', p: [
      'Your brain learns what bed is for. After many nights awake in it, bed itself can start to feel alert.',
      'Go to bed when sleepy, not just tired. If you are awake and not drifting off after what feels like about 20 minutes, get up, do something calm in dim light, and come back when sleepy. Repeat as often as needed. Don\'t watch the clock.'],
      todo: ['Bed only for sleep and sex', 'Up after about 20 minutes awake', 'Turn the clock away'] },
    { t: 'Quieting a busy mind', p: [
      'In the early evening, take 15 minutes of worry time: write down what is on your mind and one next step for each. When it comes back in bed, it is already on paper.',
      'Watch for sleep thoughts like "if I don\'t get 8 hours, tomorrow is ruined". Check them against your own log: days after short nights usually go better than the thought predicts.',
      'Trying hard to sleep backfires. Aim to rest and let sleep come.'],
      todo: ['15 minutes of worry time before dinner', 'Test one sleep worry against your log'] },
    { t: 'Wind-down and the room', p: [
      'Give yourself 30 to 60 minutes between the day and bed: dim lights, screens down, something calm.',
      'A cool, dark, quiet room helps. Caffeine can still be working 8 hours later, and alcohol makes the second half of the night lighter and more broken.'],
      todo: ['A wind-down every night', 'Caffeine cut-off 9 hours before the window', 'Room cool and dark'] },
    { t: 'Keeping it', p: [
      'Notice what made the biggest difference for you. That is your plan if a rough patch comes back.',
      'If poor sleep returns for more than a few nights: keep the anchor, don\'t go to bed early or sleep in, and run a sleep window again for a week or two.',
      'If sleep is still poor after this program, or you snore loudly, stop breathing in your sleep or have restless legs, talk to a clinician.'],
      todo: ['Keep the anchor', 'Write your own rough-patch plan'] }
  ];

  function active(C) { return !!(C && C.start && !C.done && !C.stopped); }
  // Week of the program, 1-based; WEEKS_N + 1 once the six weeks are over.
  function week(C, today) { return C && C.start ? Math.min(WEEKS_N + 1, Math.floor(between(C.start, today) / 7) + 1) : 0; }

  // One night's minutes asleep and in bed, from the diary first, then the ring. win: the window in minutes, for diary nights without ring bed times.
  function night(days, diary, d, win) {
    var r = (days && days[d]) || {}, q = diary && diary[d], tib = r.timeInBed > 0 && !r.nightCut ? r.timeInBed / 60 : null;
    if (q && (q.sol !== undefined || q.waso !== undefined)) {
      var bed = tib || win || null;
      if (!bed) return null;
      var asleep = Math.max(0, bed - (q.sol || 0) - (q.waso || 0));
      return { d: d, bed: bed, asleep: asleep, eff: asleep / bed, from: 'diary' };
    }
    // A night Lumen estimated can't tell lying awake from sleep, and that is the one thing the window turns on.
    if (tib && r.total > 0 && !r.sleepEstimated && !r.sleepFrom) return { d: d, bed: tib, asleep: r.total / 60, eff: Math.min(1, r.total / 60 / tib), from: 'ring' };
    return null;
  }
  function span(days, diary, from, to, win) {
    var out = [];
    for (var d = from; d <= to; d = addDays(d, 1)) { var n = night(days, diary, d, win); if (n) out.push(n); }
    return out;
  }

  // The first window, from the diary week: the average time asleep, rounded up to 15 minutes, 5.5 to 8.5 hours.
  function firstWindow(days, diary, from, to) {
    var N = span(days, diary, from, to);
    if (N.length < 4) return null;
    var avg = mean(N.map(function (x) { return x.asleep; }));
    return { win: Math.max(FLOOR, Math.min(CEIL, Math.ceil(avg / STEP) * STEP)), n: N.length, asleep: Math.round(avg), eff: Math.round(mean(N.map(function (x) { return x.eff; })) * 100) };
  }

  // A weekly review of the nights since the last change.
  function review(C, days, diary, today) {
    var last = C.hist && C.hist.length ? C.hist[C.hist.length - 1].day : C.start;
    var N = span(days, diary, addDays(last, 1), today, C.win);
    if (N.length < 4) return { ready: false, n: N.length, need: 4 };
    var eff = Math.round(mean(N.map(function (x) { return x.eff; })) * 100), ch = eff >= 90 ? STEP : eff >= 85 ? 0 : -STEP;
    if (ch < 0 && C.sleepy) ch = 0;
    var next = Math.max(FLOOR, Math.min(CEIL, C.win + ch));
    return { ready: true, n: N.length, eff: eff, change: next - C.win, win: next, held: ch < 0 && next === C.win };
  }
  // What the program asks for now: 'diary' (week 1), 'set' (window can be set), 'review' (a week since the last change), 'finish', or null.
  function due(C, days, diary, today) {
    if (!active(C)) return null;
    var w = week(C, today);
    if (!C.win) return w >= 2 ? 'set' : 'diary';
    var last = C.hist && C.hist.length ? C.hist[C.hist.length - 1].day : C.start;
    if (w > WEEKS_N) return 'finish';
    return between(last, today) >= 7 ? 'review' : null;
  }
  function windowOf(C, anchor) { return C && C.win && anchor !== null && anchor !== undefined ? { start: anchor + 1440 - C.win, end: anchor + 1440, len: C.win } : null; }

  var api = { HIT: HIT, FLOOR: FLOOR, CEIL: CEIL, SCREEN: SCREEN, WEEKS: WEEKS, WEEKS_N: WEEKS_N, SRI_GOAL: SRI_GOAL, SRI_TOP: SRI_TOP, nights: nights, suggest: suggest, stats: stats, tip: tip,
    sri: sri, midSpread: midSpread, lightsOut: lightsOut,
    active: active, week: week, night: night, span: span, firstWindow: firstWindow, review: review, due: due, windowOf: windowOf, between: between, addDays: addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenCoach = api;
})(this);

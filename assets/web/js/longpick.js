/* Lumen Longevity roadmap: which step comes first, and why (docs/LONGEVITY-ROADMAP.md, Choosing steps).
   longplan.js knows what each step would add to the score. This file asks the other question: how much would it matter for
   a long, healthy life, from where this person is now? It reads published curves, each discounted by how far the kind of
   study behind it can be trusted, and divides by effort. The score only settles near ties.
   It also picks the one short check worth asking for, and notices a body that has been sliding for months.
   Never shown to anyone as a number: these are for ordering only. Plain JS, no DOM. */
(function (root) {
  'use strict';
  function curve(v, P) { if (v <= P[0][0]) return P[0][1]; for (var i = 1; i < P.length; i++) if (v <= P[i][0]) return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (v - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[P.length - 1][1]; }

  /* ---------- curves: natural log of the risk of dying against the worst end, so lower is better ----------
     aerobic: weekly minutes, hard ones twice (Arem et al., 2015, 661,137 adults: 0.80, 0.69, 0.63, 0.61).
     steps: Paluch et al., 2022 (0.60, 0.55, 0.47 at 5,800, 7,800 and 10,900 against 3,550) and Ding et al., 2025 (0.53 at
       7,000 against 2,000). From age 60 the gain is complete by 8,000.
     strength: Momma et al., 2022: lowest, 0.83, at about 40 minutes a week. More is held level here: the rise past 140
       minutes in that review rests on few people.
     spread: minutes around the usual middle of the night. Windred et al., 2024 give 0.80, 0.75, 0.72, 0.70 by fifths of a
       regularity index; which spread goes with which fifth is Lumen's judgment.
     short: hours asleep under 7, about 6% an hour (Yin et al., 2017), a little steeper under 6. Long sleep has no step:
       it goes with illness more than it causes it.
     fit: each 3.5 mL/kg/min, 11 to 17% (Lang et al., 2024), half of that from the 75th percentile up (judgment). */
  var C = {
    aerobic: [[0, 0], [20, -0.12], [45, -0.22], [150, -0.33], [225, -0.37], [375, -0.46], [600, -0.49]],
    steps: [[2000, 0], [4000, -0.28], [5800, -0.52], [7000, -0.63], [8000, -0.67], [10000, -0.72]], steps60: [[2000, 0], [4000, -0.3], [5800, -0.55], [7000, -0.66], [8000, -0.7]],
    strength: [[0, 0], [20, -0.12], [40, -0.186]],
    spread: [[20, -0.357], [30, -0.33], [45, -0.29], [60, -0.22], [90, 0], [120, 0.1]],
    short: [[4, 0.28], [5, 0.16], [6, 0.06], [7, 0]], fit: 0.14
  };
  // How much of each link is likely to be cause and not just healthier people doing it. Judgment; the tests shake them.
  var TRUST = { aerobic: 0.65, steps: 0.5, strength: 0.6, spread: 0.45, short: 0.6, fit: 0.6, smoke: 1, drink: 0.7 };
  /* Steps and training are mostly the same movement counted twice, so the smaller one adds only a third. A strong result on
     the strength check means most of what strength training gives is there already, however it was built. */
  function hazard(s, who, T) {
    T = T || TRUST; var a = T.aerobic * curve((s.mod || 0) + 2 * (s.vig || 0), C.aerobic), st = s.steps == null ? 0 : T.steps * curve(s.steps, who.age >= 60 ? C.steps60 : C.steps);
    var h = Math.min(a, st) + 0.35 * Math.max(a, st) + T.strength * curve(s.str || 0, C.strength) * (1 - 0.7 * (who.strong || 0));
    if (s.sd != null) h += T.spread * curve(s.sd, C.spread);
    if (s.h != null) h += T.short * curve(s.h, C.short);
    return h;
  }
  /* ---------- the habit steps ----------
     x: { who: { age, sex, strong: 0 to 1 how strong for their age or 0 when unchecked, pct: fitness percentile or null }, now: an average recent week,
          tracks: [{ k, area, cost, to: that week 12 weeks on at a safe pace, met: fitness it adds then in mL/kg/min, gain: score points or null }],
          was: [k] steps under way, rest: { k: weeks } ways set aside because they kept not fitting, lean: { k: times } from blood work,
          hold: true while life is not normal (illness, a trip, a comeback): steps under way stay and nothing new comes in }
     -> [{ k, area, worth, rank, kept, tiny, say }], best first. worth: drop in log risk. say: why, in a line. tiny: too little to be worth a step. */
  function near(v, by) { return String(Math.round(v / by) * by).replace(/\B(?=(\d{3})+$)/g, ','); }
  // One line from the person's own numbers, ten words or so.
  function say(k, n, who) {
    var eq = (n.mod || 0) + 2 * (n.vig || 0), m = Math.round((n.h || 0) * 12) * 5, hm = Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : '');
    return k === 'easy' ? (eq < 15 ? 'Almost no cardio yet. The first minutes count most.' : 'About ' + near(eq, 5) + ' cardio minutes a week now. ' + (eq < 150 ? 'The next ones count most.' : 'A few more still help.')) :
      k === 'hard' ? 'Your easy base is holding. This lifts fitness faster.' :
      k === 'steps' ? 'About ' + near(n.steps, 100) + ' steps a day now. Short walks add up.' :
      k === 'strength' ? (n.str < 8 ? 'No strength work yet. The first half hour counts most.' : 'About ' + near(n.str, 5) + ' minutes a week now. Most of the good comes by 40.') :
      k === 'regular' ? 'Your nights shift by about ' + near(n.sd, 5) + ' minutes. Steady nights matter most.' :
      n.h < 6 ? 'You average ' + hm + '. Everything else gets easier with more.' : 'You average ' + hm + '. Seven is a safer mark.';
  }
  var TINY = 0.012, STAY = 2;
  function habits(x, T) {
    T = T || TRUST; var n = x.now, who = x.who || {}, base = hazard(n, who, T), best = Math.max.apply(null, [1].concat(x.tracks.map(function (t) { return t.gain || 0; }))), short = n.h != null && n.h < 6, was = x.was || [];
    return x.tracks.map(function (t) {
      // A walk or a run is steps too: about 110 a minute, and half of it would not have been walked otherwise.
      var to = Object.assign({}, n, t.to); if (n.steps != null && (t.k === 'easy' || t.k === 'hard')) to.steps = n.steps + Math.max(0, to.mod + to.vig - n.mod - n.vig) * 110 / 7 * 0.5;
      var worth = base - hazard(to, who, T) + 0.5 * T.fit * C.fit * (who.pct >= 75 ? 0.5 : 1) * (t.met || 0) / 3.5;
      var o = { k: t.k, area: t.area, worth: worth, gain: t.gain, kept: was.indexOf(t.k) >= 0, say: say(t.k, n, who) }, rank = worth / Math.sqrt(1 + t.cost);
      // Under 6 hours asleep, sleep goes first: a tired body trains worse and quits sooner. Judgment.
      if (short && t.k === 'longer') rank *= 2;
      if (short && t.k === 'hard') rank = 0;
      // Nobody is asked for intervals before the strength that protects joints and balance has begun.
      if (t.k === 'hard' && !(n.str >= 15) && !(who.strong >= 0.5)) rank *= 0.5;
      if (x.lean && x.lean[t.k]) { rank *= x.lean[t.k]; o.lab = (x.by || {})[t.k] || 'blood work'; }
      if (x.rest && x.rest[t.k] && !o.kept) { o.rest = true; o.wait = true; }
      rank *= 1 + 0.15 * (t.gain || 0) / best;
      if (o.kept) rank *= x.hold ? 100 : STAY; else if (x.hold) o.wait = true;
      o.rank = rank; o.tiny = worth < (o.kept ? TINY / 2 : TINY);
      return o;
    }).sort(function (a, b) { return b.rank - a.rank; });
  }
  /* ---------- one short check ----------
     A number nobody has can matter more than another habit, when it is quick and could change the plan. value: how often it
     turns up something, times what acting on it is worth; then over the time it takes.
     bp: 23% of men and 11% of women under 40 have high blood pressure and don't know it, 25 and 20% at 40 to 59, and about
     20% after (NCHS Data Brief 511, 2024, prevalence times unaware).
     x: { age, sex, size: '' or what is missing, guess: an estimate exists, vo2wk, pushwk, bp: { days: in the last 30, wk: since the last, high } , waistwk, smoke: 'y' | 'n' | null,
          str: minutes a week, strong, slide: a body that is sliding, safe: true | false | null, off: sick, hurt or easing back }
       weeks since each was done, null for never.
     -> [{ k, v, min, again, more: days of a started one }], most useful first. Empty while unwell. */
  var EVERY = { test: 13, push: 4, waist: 13, bp: 26 };
  function checks(x) {
    if (x.off) return []; var L = [], m = x.sex === 'm', b = x.bp || { days: 0, wk: null }, P = x.age >= 60 ? 0.19 : x.age >= 40 ? (m ? 0.25 : 0.2) : m ? 0.23 : 0.11;
    var add = function (k, v, min, again, more) { L.push({ k: k, v: v * (again ? 0.5 : 1) / Math.sqrt(1 + min / 10), min: min, again: !!again, more: more || 0 }); };
    var due = function (w, k) { return w == null || w >= EVERY[k]; };
    if (x.size) add('size', x.vo2wk == null ? 0.1 : 0.03, 1);
    if (x.smoke == null) add('smoke', 0.11 * 0.5, 0);
    if (b.wk == null || b.days < 3 && b.wk <= 4 || b.wk >= (b.high ? 4 : EVERY.bp)) add('bp', P * 0.2 * (x.slide ? 1.6 : 1) * (b.high ? 2.5 : 1), 2 * Math.max(1, 3 - (b.wk <= 4 ? b.days : 0)), b.wk != null && b.days >= 3 && !b.high, b.wk <= 1 && b.wk != null && b.days < 3 ? b.days : 0);
    if (due(x.pushwk, 'push')) add('push', x.pushwk == null ? 0.05 : 0.04, 2, x.pushwk != null);
    // A hard walk or run waits for a blood pressure when the heart has been speeding up or the last pressure was high.
    if (due(x.vo2wk, 'test') && x.safe !== false && !x.size && !((x.slide || b.high) && b.days < 3)) add('test', 0.06, 20, x.vo2wk != null);
    if (due(x.waistwk, 'waist')) add('waist', 0.02, 2, x.waistwk != null);
    return L.sort(function (p, q) { return q.v - p.v; });
  }
  /* ---------- a body sliding for months ----------
     Average heart rate asleep, the last 5 weeks against 5 weeks about two months earlier (5 beats up or more) or four
     months earlier (7 or more, for a slow climb). A rise over years went with a higher risk (Nauman et al., 2011); these
     sizes are judgment, past what weeks swing by.
     Two rings or apps can read one heart differently, so a rise only counts inside one of them (src). After a change, the
     old one's weeks can still show it for 6 weeks, unless the new readings are back near where it started.
     weeks: [{ bpm, src, sick, away }], oldest first, ideally 26 -> null or { k: 'bpm', from, to, by, months } */
  function median(L) { var v = L.map(function (w) { return w.bpm; }).sort(function (p, q) { return p - q; }), i = v.length >> 1; return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2; }
  function slide(weeks) {
    var ok = function (w) { return w && !w.sick && !w.away && w.bpm > 0; }, all = weeks.filter(ok), now = all[all.length - 1]; if (!now) return null;
    var find = function (src, end) {
      var W = weeks.slice(0, end), a = W.slice(-5).filter(ok), out = null;
      [[9, 5, 2], [17, 7, 4]].forEach(function (g) {
        var b = W.slice(0, Math.max(0, W.length - g[0])).slice(-5).filter(ok); if (out || a.length < 3 || b.length < 3 || a.concat(b).some(function (w) { return w.src !== src; })) return;
        var f = median(b), t = median(a); if (t - f >= g[1] && Math.min.apply(null, a.map(function (w) { return w.bpm; })) > f) out = { k: 'bpm', from: f, to: t, by: t - f, months: g[2] };
      });
      return out;
    };
    var cut = weeks.length; while (cut > 0 && !(ok(weeks[cut - 1]) && weeks[cut - 1].src !== now.src)) cut--;
    var late = weeks.slice(cut).filter(ok), o = find(now.src, weeks.length);
    // The two newest weeks back near where it began: it has come down, so it is no longer climbing.
    if (o && all.length > 1 && Math.max(now.bpm, all[all.length - 2].bpm) < o.from + 3) return null;
    if (o || !cut || weeks.length - cut > 6) return o;
    o = find(weeks[cut - 1].src, cut); return o && median(late) >= o.from + 4 ? o : null;
  }

  /* ---------- past sleep and exercise (Everett's pick, Jan 1 2027) ----------
     smoke: smokers die at nearly three times the rate of people who never did, and half of what quitting gives back comes
       within 3 years (Cho et al., 2024).
     press: wall sits lowered blood pressure by 8 over 4, most of any exercise (Edwards et al., 2023). Not at 160 over 100
       or more, nor after a yes to the safety questions: that is for the doctor.
     drink: risk climbs from about 3 drinks a day in men and 2 in women (Zhao et al., 2023). Drinking a lot every day can
       make stopping fast dangerous, so then it is a question for the doctor.
     waist: each tenth more of height goes with 24% more risk (Jayedi et al., 2020).
     x: { sex, smoke, bp: { s, d, days } averages or null, drinks: a week over the last 4, waist: share of height, okHard }
     -> [{ k, worth, rank, step, why, note, btn }], best first. note: the line for the doctor notes, when that is the ask. */
  var DRINK = { m: [[14, 0], [22, 0.14], [32, 0.29]], f: [[7, 0], [12, 0.12], [18, 0.19], [28, 0.29], [35, 0.48]] };
  function extras(x) {
    var L = [], T = TRUST, add = function (k, worth, cost, o) { if (worth >= TINY) L.push(Object.assign({ k: k, worth: worth, rank: worth / Math.sqrt(1 + cost) }, o)); };
    if (x.smoke === 'y') add('smoke', T.smoke * 0.5, 6, { step: 'Pick a day to stop smoking', why: 'Nothing else helps as much. Free help: 1-800-QUIT-NOW.', note: 'I want help to stop smoking.' });
    var b = x.bp, c = DRINK[x.sex === 'f' ? 'f' : 'm'], n = x.drinks || 0;
    if (b && b.days >= 3 && (b.s >= 130 || b.d >= 80) && b.s < 160 && b.d < 100 && x.okHard !== false) add('press', T.strength * 8 * 0.014, 1, { step: 'Wall sits on 3 days this week, 4 rounds of up to 2 minutes', why: 'Your blood pressure averages ' + Math.round(b.s) + ' over ' + Math.round(b.d) + '. These lower it.' });
    if (n > 35) add('drink', T.drink * curve(n, c), 3, { step: 'Ask a doctor about drinking less', why: 'Stopping fast can be unsafe at ' + Math.round(n) + ' drinks a week.', note: 'I drink about ' + Math.round(n) + ' drinks a week. How do I cut down safely?' });
    else if (n > c[0][0]) { var to = Math.max(c[0][0], Math.floor(n * 0.75)); add('drink', T.drink * curve(n, c), 3, { step: 'Keep it to ' + to + ' drinks this week', why: 'You average ' + Math.round(n) + ' a week. Fewer is safer.' }); }
    if (x.waist >= 0.55) add('waist', T.fit * 0.215 * 0.3, 2, { step: 'Vegetables on half your dinner plate, 4 nights', why: 'Your waist is ' + Math.round(x.waist * 100) + '% of your height. Under half is safer.' });
    return L.sort(function (p, q) { return q.rank - p.rank; });
  }

  /* ---------- the one thing on top ----------
     A body sliding for months, then one short check, then whatever is worth most: something past exercise, or the week's
     first step. The first three hold the top only until they are done or put off, so the day's step is never hidden long.
     x: { slide, checks, extras, steps: plan.steps, today, off: { k: day it may come back }, lastCheck: days since any check, or null; typing in a size or answering a question never waits for it }
     -> { kind, k, step, why, note, btn, item } or null. For 'step', the day's size is someone else's to say. */
  var ASK = {
    size: ['Add your height and weight', 'Your fitness number needs both. One minute.', 'Add them'], smoke: ['Do you smoke?', 'One tap, and it can change this plan.', 'No'],
    bp: ['Check your blood pressure on 3 days', 'It has no symptoms, and it could change this plan.', 'Add a reading'], push: ['Count your push-ups in one set', 'It shows if your strength needs work. Two minutes.', 'Add the number'],
    test: ['Time one brisk mile', 'It gives your fitness a real number.', 'Start'], waist: ['Measure your waist', 'It says more than weight does. Two minutes.', 'Add it'] };
  function front(x) {
    var open = function (k) { return !(x.off && x.off[k] > x.today); }, s = x.slide, c, e, st = (x.steps || [])[0];
    if (s && open('slide')) return { kind: 'slide', k: 'slide', step: 'Ask a doctor about your heart rate', why: 'Asleep, it went from ' + Math.round(s.from) + ' to ' + Math.round(s.to) + ' in ' + s.months + ' months.', note: 'My average heart rate asleep rose from about ' + Math.round(s.from) + ' to ' + Math.round(s.to) + ' over about ' + s.months + ' months. Could something be causing it?', btn: 'Add to doctor notes', item: s };
    c = (x.checks || []).filter(function (o) { return open('check:' + o.k) && (o.more || !x.rested && ( o.k === 'size' || o.k === 'smoke' || x.lastCheck == null || x.lastCheck >= 7)); })[0];
    if (c) return { kind: 'check', k: c.k, step: c.more ? 'Check your blood pressure again' : ASK[c.k][0], why: c.more ? c.more + (c.more > 1 ? ' days' : ' day') + ' done. Three give a fair average.' : c.again ? 'It has been a while. See what changed.' : ASK[c.k][1], btn: ASK[c.k][2], item: c };
    // rested: one of these was put off, or left unanswered, in the last week. The next one waits, so putting one off gives the top back to the day.
    e = x.rested ? null : (x.extras || []).filter(function (o) { return open(o.k); })[0];
    // It takes the top only until it is answered, so half of the step's worth is enough.
    if (e && !(st && st.rank > 2 * e.rank)) return { kind: 'extra', k: e.k, step: e.step, why: e.why, note: e.note || '', btn: e.note ? 'Add to doctor notes' : 'I’ll try it', item: e };
    return st ? { kind: 'step', k: st.k, step: '', why: st.say || '', btn: '', item: st } : null;
  }
  var api = { habits: habits, checks: checks, slide: slide, extras: extras, front: front, say: say, hazard: hazard, CURVES: C, TRUST: TRUST, TINY: TINY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenLongPick = api;
})(this);

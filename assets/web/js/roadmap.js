/* Lumen roadmap: from where the person is now to their own peak, in four six-week phases.
   The baseline is frozen when the roadmap is built (from history already on the phone, so there is no waiting
   period). Each measure moves a quarter of the way from the baseline to its peak target each phase; a measure
   already at its peak is held there. The peak targets are ambitious, commonly cited optimal values, kept
   personal where a population number means little (HRV is compared only with the person's own baseline).
   Nothing here diagnoses anything; lab ranges are shown next to the reminder that a doctor sets the target.
   Plain JS, no DOM: the app passes in the numbers. */
(function (root) {
  'use strict';
  var PHASE_DAYS = 42;
  var PHASES = [
    { key: 'foundation', name: 'Foundation', short: 'Foundation', focus: ['Same bedtime every night, within half an hour', 'Walk every day and reach the step target', 'Two strength sessions a week', 'Protein with every meal'] },
    { key: 'engine', name: 'Build the engine', short: 'Build', focus: ['Zone 2 cardio: easy pace you can talk at, most days', 'Three strength sessions a week', 'Fiber from plants at every meal', 'Keep the bedtime window'] },
    { key: 'ceiling', name: 'Raise the ceiling', short: 'Raise', focus: ['One hard interval session a week for VO2 max', 'Keep zone 2 and strength steady', 'Retest labs', 'Protect sleep before hard days'] },
    { key: 'peak', name: 'Peak and hold', short: 'Hold', focus: ['Hold every target with fewer misses', 'Fine-tune with labs and what moves your numbers', 'Keep the minimum viable day for rough days'] }
  ];
  // k: measure; better 1 up, -1 down; ideal: peak target (a number or a function of the baseline); poor: the low end of the scale.
  // near: a gap this small is the ordinary wobble of a two-week average, so it reads Close and never Behind.
  var M = [
    { k: 'sleep', near: 0.25, name: 'Sleep', unit: 'h', better: 1, ideal: function (b, x) { return Math.max(8, x.need || 8); }, poor: 6, dec: 1, pillar: 'Sleep' },
    { k: 'reg', near: 5, name: 'Bedtime consistency', unit: 'min ±', better: -1, ideal: 20, poor: 75, pillar: 'Sleep' },
    { k: 'rhr', near: 2, name: 'Resting heart rate', unit: 'bpm', better: -1, ideal: function (b) { return Math.max(45, Math.min(52, b - 6)); }, poor: 75, pillar: 'Heart' },
    { k: 'hrv', near: 3, name: 'HRV', unit: 'ms', better: 1, ideal: function (b) { return Math.round(b * 1.2); }, poor: function (b) { return Math.round(b * 0.7); }, pillar: 'Heart' },
    { k: 'vo2', near: 1, name: 'VO2 max', unit: 'mL/kg/min', better: 1, ideal: function (b) { return Math.max(50, b + 5); }, poor: 30, dec: 1, pillar: 'Fitness' },
    { k: 'steps', near: 500, name: 'Steps a day', unit: '', better: 1, ideal: 12000, poor: 3000, round: 500, pillar: 'Fitness' },
    { k: 'cardio', near: 20, name: 'Cardio a week', unit: 'min', better: 1, ideal: 300, poor: 0, round: 10, pillar: 'Fitness' },
    { k: 'strength', name: 'Strength days a week', unit: '', better: 1, ideal: 3, poor: 0, round: 1, pillar: 'Fitness' },
    { k: 'protein', near: 5, name: 'Protein a day', unit: 'g', better: 1, ideal: function (b, x) { return x.weightKg ? Math.round(x.weightKg * 1.6) : 140; }, poor: 40, round: 5, pillar: 'Food' },
    { k: 'fiber', near: 2, name: 'Fiber a day', unit: 'g', better: 1, ideal: 35, poor: 10, round: 1, pillar: 'Food' }
  ];
  var LABS = [
    { name: 'ApoB', unit: 'mg/dL', hi: 80, note: 'under 80; some aim under 60' },
    { name: 'HbA1c', unit: '%', hi: 5.4, note: 'under 5.4' },
    { name: 'Fasting glucose', unit: 'mg/dL', lo: 70, hi: 99, note: '70 to 99' },
    { name: 'Triglycerides', unit: 'mg/dL', hi: 100, note: 'under 100' },
    { name: 'HDL-C', unit: 'mg/dL', lo: 50, note: 'over 50' },
    { name: 'LDL-C', unit: 'mg/dL', hi: 100, note: 'under 100' },
    { name: 'Systolic BP', unit: 'mmHg', hi: 120, note: 'under 120' },
    { name: 'Diastolic BP', unit: 'mmHg', hi: 80, note: 'under 80' }
  ];
  function val(f, b, x) { return typeof f === 'function' ? f(b, x) : f; }
  function rnd(m, v) { var r = m.round || (m.dec ? 0.1 : 1); return Math.round(v / r) * r; }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(d, k) { if (root.LumenScore) return root.LumenScore.addDays(d, k); var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); }

  // rm: { start, base: { k: value } }; now: { k: value } (recent averages); x: { today, need, weightKg, labs: { name: { value, day } } }.
  // Align weekdays and omit a pair whenever either reading is missing.
  function compareWeeks(a, b, key) {
    const ids = a.map((v,i) => i).filter(i => Number.isFinite(a[i]) && Number.isFinite(b[i]));
    function summary(values) {
      const xs = ids.map(i => values[i]);
      if (xs.length < (['protein','fiber'].includes(key) ? 3 : 5)) return null;
      return key === 'reg' ? spread(xs) : xs.reduce((s,v) => s + v, 0) / xs.length;
    }
    return { n: ids.length, now: summary(a), prior: summary(b) };
  }

  /* 38.2 A trial's last 7 days against the week before it began, weekday by weekday. a: the follow-up values, b: the
     baseline values for the same weekdays (null where there is no reading). A day missing on either side is left out,
     never counted as zero or as a miss. better: 1 when higher is better, -1 when lower.
     verdict: 'few' (too few matched days), 'within' (inside the day-to-day spread), 'better' or 'worse'. */
  function trialCompare(a, b, key, better) {
    var r = compareWeeks(a, b, key), out = { n: r.n, now: r.now, prior: r.prior, omitted: a.length - r.n, verdict: 'few' };
    if (r.now == null || r.prior == null) return out;
    var diffs = []; a.forEach(function (v, i) { if (Number.isFinite(v) && Number.isFinite(b[i])) diffs.push(v - b[i]); });
    var mean = diffs.reduce(function (t, v) { return t + v; }, 0) / diffs.length;
    var sd = Math.sqrt(diffs.reduce(function (t, v) { return t + (v - mean) * (v - mean); }, 0) / Math.max(1, diffs.length - 1));
    // Bedtime consistency is one spread per week, so there is no day-by-day difference: 10 minutes is the smallest change worth a word.
    out.diff = key === 'reg' ? r.now - r.prior : mean;
    out.se = key === 'reg' ? null : sd / Math.sqrt(diffs.length);
    var clear = key === 'reg' ? Math.abs(out.diff) >= 10 : Math.abs(mean) > 1e-9 && Math.abs(mean) > 2 * out.se;
    out.verdict = !clear ? 'within' : (out.diff > 0) === (better > 0) ? 'better' : 'worse';
    return out;
  }

  function advance(old, review, wi, total, m, b, ideal) {
    let level = old ? old.level : Math.min(total, wi + 1);
    const at = i => rnd(m, b + (ideal - b) * Math.min(1, i / total));
    let target = old ? old.target : at(level);
    const meets = v => !review.paused && Number.isFinite(v) && (v - target) * m.better >= -1e-8;
    // since: the roadmap week in which the target last moved (older saved plans: the week its level was due).
    let since = old ? (Number.isFinite(old.since) ? old.since : Math.min(wi, Math.max(0, level - 1))) : wi;
    if (old && wi > old.week && level < total && meets(review.closed[m.k])) { target = at(++level); since = wi; }
    const v = review.recent[m.k], ready = meets(v);
    return { level, since, week: Math.max(wi, old ? old.week : wi), target,
      next: ready && level < total ? at(level + 1) : target,
      reason: review.paused ? 'Progression paused' : !Number.isFinite(v) ? 'Waiting for more readings' :
        !ready ? 'Hold until the target is met' : 'Recheck at the end of the week' };
  }

  function build(rm, now, x) {
    var since = Math.max(0, daysBetween(rm.start, x.today)), pi = Math.min(PHASES.length - 1, Math.floor(since / PHASE_DAYS));
    var week = Math.floor((since - pi * PHASE_DAYS) / 7) + 1, frac = (pi + 1) / PHASES.length;
    // Targets rise a little every week, so day one asks for one week's step, not the whole phase.
    var total = PHASES.length * PHASE_DAYS / 7, wi = Math.floor(since / 7), ramp = Math.min(1, (wi + 1) / total);
    // Next week's step of the same ramp. It is a planned target, not a forecast of what the person will do.
    var rampNext = Math.min(1, (wi + 2) / total);
    var metrics = [], score = [], daily = {}, progress = {};
    M.forEach(function (m) {
      var b = rm.base[m.k], n = now[m.k];
      if (b === undefined || b === null) return;
      var ideal = rnd(m, val(m.ideal, b, x)), poor = val(m.poor, b, x);
      var behindIdeal = m.better > 0 ? b < ideal : b > ideal;
      var target = behindIdeal ? rnd(m, b + (ideal - b) * ramp) : rnd(m, b);
      var next = behindIdeal ? rnd(m, b + (ideal - b) * rampNext) : rnd(m, b);
      var earned = null;
      if (x.review && behindIdeal) {
        earned = advance(rm.progress?.[m.k], x.review, wi, total, m, b, ideal);
        target = earned.target;
        next = earned.next;
        progress[m.k] = { level: earned.level, week: earned.week, target, since: earned.since };
      }
      var phaseEnd = behindIdeal ? rnd(m, b + (ideal - b) * frac) : rnd(m, b);
      var status = null, pct = null;
      if (n !== undefined && n !== null) {
        // 0.78: Close is within a week and a half of the ramp, or within the measure's own wobble when that is bigger.
        // Near the peak one week's step is tiny, so a resting heart rate 1 bpm over its target used to read Behind;
        // and a measure already at its peak had a step of "1" in its own unit, so sleep 90 minutes down read Close.
        var step = Math.abs(ideal - b) / total, gap = m.better > 0 ? target - n : n - target;
        var tol = Math.max(step * 1.5, m.near !== undefined ? m.near : step ? 0 : 1.5);
        status = gap <= 0 ? 'on' : gap <= tol + 1e-9 ? 'close' : 'behind';
        pct = Math.max(0, Math.min(100, Math.round(100 * (n - poor) / (ideal - poor))));
        score.push(pct);
      }
      // 38.4 How many weeks this target has stayed where it is since it last moved (0 in the week it was set).
      var held = earned ? Math.max(0, wi - earned.since) : 0;
      metrics.push({ reason: earned?.reason, held: held, k: m.k, name: m.name, unit: m.unit, pillar: m.pillar, better: m.better, base: b, now: n, target: target, next: next, phaseEnd: phaseEnd, ideal: ideal, poor: poor, status: status, pct: pct, dec: m.dec });
      if (['steps', 'cardio', 'strength', 'protein', 'fiber'].indexOf(m.k) >= 0) daily[m.k === 'cardio' ? 'aerobic' : m.k] = target;
      if (m.k === 'sleep') daily.sleep = Math.min(9, target);
    });
    var labs = LABS.map(function (l) {
      var r = x.labs && x.labs[l.name], v = r ? r.value : null;
      var ok = v === null ? null : (l.hi === undefined || v < l.hi + 1e-9) && (l.lo === undefined || v >= l.lo);
      return { name: l.name, unit: l.unit, note: l.note, value: v, day: r ? r.day : null, ok: ok, due: !r || daysBetween(r.day, x.today) > 120 };
    });
    var on = metrics.filter(function (m) { return m.status === 'on'; }).length, rated = metrics.filter(function (m) { return m.status; }).length;
    // The roadmap's own week: seven days counted from the day it was built, so it can end on any weekday.
    var done = wi + 1 >= total && Object.values(progress).every(p => p.level >= total), lastOfPhase = week >= PHASE_DAYS / 7 && pi < PHASES.length - 1;
    return { progress, phase: pi, phases: PHASES.map(function (p, i) { return { name: p.name, short: p.short, focus: p.focus, from: addDays(rm.start, i * PHASE_DAYS), to: addDays(rm.start, (i + 1) * PHASE_DAYS - 1) }; }),
      weekStart: addDays(rm.start, wi * 7), weekEnd: addDays(rm.start, wi * 7 + 6), done: done,
      nextPhase: lastOfPhase ? { name: PHASES[pi + 1].name, from: addDays(rm.start, (pi + 1) * PHASE_DAYS) } : null,
      week: week, weeks: PHASE_DAYS / 7, metrics: metrics, labs: labs, daily: daily, on: on, rated: rated,
      peak: score.length ? Math.round(score.reduce(function (a, b) { return a + b; }, 0) / score.length) : null };
  }
  // The measures worth a week's focus: furthest behind first.
  function behind(R) {
    return R.metrics.filter(function (m) { return m.status === 'behind' || m.status === 'close'; })
      .sort(function (a, b) { return (a.status === 'behind' ? 0 : 1) - (b.status === 'behind' ? 0 : 1) || (a.pct || 0) - (b.pct || 0); });
  }
  // What a week's focus is called, in plain words. The measure is chosen by focus().
  var FOCUS = { sleep: 'Give sleep its full window', reg: 'Keep a steady bedtime', rhr: 'Bring your resting heart rate down', hrv: 'Support your recovery',
    vo2: 'Raise your aerobic ceiling', steps: 'Build a daily walking base', cardio: 'Build easy cardio minutes', strength: 'Keep strength in the week',
    protein: 'Get protein into every meal', fiber: 'Add fiber from plants' };
  // The one measure this week is about: the one picked in the weekly review, else the one furthest behind,
  // else the first with a recent measurement. null when nothing has been measured lately.
  function focus(R, key) {
    var m = key ? R.metrics.filter(function (x) { return x.k === key; })[0] : null;
    if (!m) m = behind(R)[0] || R.metrics.filter(function (x) { return x.status; })[0] || null;
    return m ? { m: m, title: FOCUS[m.k] || m.name, picked: !!key && m.k === key } : null;
  }
  // The targets that move next week: [{ k, name, from, to }]. Empty when every target holds.
  function changes(R) {
    return R.metrics.filter(function (m) { return m.next !== m.target; }).map(function (m) { return { m: m, k: m.k, name: m.name, from: m.target, to: m.next }; });
  }
  // Standard deviation of bedtimes in minutes (after midnight counts as late), from a list of minute values.
  function spread(mins) {
    if (mins.length < 5) return null;
    var mu = mins.reduce(function (a, b) { return a + b; }, 0) / mins.length;
    return Math.round(Math.sqrt(mins.reduce(function (s, v) { return s + (v - mu) * (v - mu); }, 0) / (mins.length - 1)));
  }
  // Monday of the week a day falls in: the weekly review's key.
  function weekOf(d) { var t = new Date(d + 'T12:00:00Z'), w = (t.getUTCDay() + 6) % 7; return addDays(d, -w); }

  // Everyday actions use calendar weeks. The long-term plan still advances on
  // its own anniversary. A small day and a full day each count once.
  // when: the part of the day the action belongs to as Today's one next step (see fitsNow).
  const actions = {
    walk: { title:'Walk after lunch', icon:'walk', days:3, full:10, small:5, when:'lunch',
      why:'Lunch is a reminder. A walk or treadmill session at any time counts.' },
    quiet: { title:'Wind down before bed', icon:'moon', days:3, full:5, small:1, when:'evening',
      why:'Try a quiet break before bed. A breathing session in Lumen counts automatically.' },
    protein: { title:'Add protein at breakfast', icon:'food', days:3, when:'breakfast',
      full:'Include a familiar protein source', small:'Start with a few bites',
      why:'Breakfast entries with protein count automatically. You can also check it off without logging food.' },
    fiber: { title:'Add fiber at breakfast', icon:'food', days:3, when:'breakfast',
      full:'Include fruit or whole grains', small:'Try a few bites of fruit',
      why:'Breakfast entries with fiber count automatically. You can also check it off without logging food.' },
    // For someone already doing regular cardio: keep it going rather than restart at a 10-minute walk.
    cardio: { title:'Keep your cardio going', icon:'walk', days:3, full:30, small:15,
      why:'You already do regular cardio, so this keeps it steady. Any logged cardio session of this length counts: walk, treadmill, stairs, bike.' },
    strength: { title:'Make time for strength', icon:'lift', days:2,
      full:'Do a familiar routine', small:'One set is enough today',
      why:'A saved strength session counts once, however many exercises you log.' }
  };

  // active: the person already logs regular cardio (see isActive), so a walking start would be a step backwards.
  function actionFor(metric, active) {
    if (['protein','fiber','strength'].includes(metric)) return metric;
    return ['sleep','reg','hrv','rhr'].includes(metric) ? 'quiet' : active ? 'cardio' : 'walk';
  }
  // Regular cardio: 6 or more sessions of 20 minutes or longer across the last 28 days (about 1.5 a week).
  function isActive(entries) {
    return entries.filter(e => !e.del && ['cardio','workout'].includes(e.type) && e.min >= 20).length >= 6;
  }

  /* 0.75.1: whether an action fits as Today's one next step at this minute of the day (minutes after midnight).
     "Wind down before bed" used to be offered from 6 AM to 9 PM like every other action, so it showed in the
     morning. Now each action keeps to its own part of the day:
       - a breakfast action from 6 to 11 AM;
       - the wind-down from two hours before it starts until half an hour past bedtime (it may run past midnight);
       - the lunch walk from 11 AM, cardio and strength from 6 AM, all three until 90 minutes before the
         wind-down starts and never past 9 PM.
     night: { wind, bed } in minutes from the bedtime plan (after midnight counts past 1440); without one, a
     9:00 PM wind-down and 9:45 PM bedtime stand in. The goal's own page is open at any hour. */
  function fitsNow(key, min, night) {
    const a = actions[key];
    if (!a || !(min >= 0)) return false;
    const wind = night && night.wind > 0 ? night.wind : 1260, bed = night && night.bed >= wind ? night.bed : wind + 45;
    if (a.when === 'evening') { const m = min < 720 ? min + 1440 : min; return m >= wind - 120 && m <= bed + 30; }
    if (a.when === 'breakfast') return min >= 360 && min < 660;
    return min >= (a.when === 'lunch' ? 660 : 360) && min < Math.min(1260, wind - 90);
  }

  // A lighter week (chosen in the Sunday review) makes the small version the default every day; a full day still counts.
  function sizeFor(plan, day, low) {
    const choice = plan.size?.[plan.key]?.[day];
    return choice === 'small' || (choice !== 'full' && (!!low || !!plan.light)) ? 'small' : 'full';
  }

  // Re-read live entries so a correction, deletion or Undo updates the count.
  // Manual checkmarks belong to the goal, never to food or workout history.
  function progress(plan, start, until, entriesForDay) {
    const key = plan.key, goal = actions[key], days = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(start,i);
      if (d > until) break;
      const required = goal[sizeFor(plan,d)];
      const logged = entriesForDay(d).some(e => {
        if (e.del) return false;
        if (key === 'walk') return ['cardio','workout'].includes(e.type) &&
          /\b(walk|walking|treadmill)\b/i.test(e.activity || e.name) && e.min >= required;
        if (key === 'cardio') return ['cardio','workout'].includes(e.type) && e.min >= required;
        if (key === 'quiet') return e.type === 'breath' && e.min >= required;
        if (key === 'strength') return e.type === 'strength' && e.sets?.length > 0;
        return e.type === 'food' && e.meal === 'breakfast' && e[key] > 0;
      });
      const manual = !!plan.done?.[key]?.[d];
      days.push({ day:d, logged, manual, done:logged || manual });
    }
    return { days, count:days.filter(x=>x.done).length, target:goal.days };
  }

  // Sunday plans the upcoming week. Monday can catch up on the same review.
  function reviewDates(day) {
    const start = weekOf(day), wd = daysBetween(start,day);
    const end = wd === 6 ? day : addDays(start,-1);
    return { start:addDays(end,-6), end, next:addDays(end,1), due:wd===6 || wd===0 };
  }

  var api = { actions, actionFor, isActive, fitsNow, sizeFor, progress, reviewDates, compareWeeks, trialCompare: trialCompare, build: build, behind: behind, focus: focus, changes: changes, FOCUS: FOCUS, spread: spread, weekOf: weekOf, PHASES: PHASES, METRICS: M, LABS: LABS, PHASE_DAYS: PHASE_DAYS, addDays: addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenRoadmap = api;
})(this);

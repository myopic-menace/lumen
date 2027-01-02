/* Lumen Share with AI (docs/SHARE-WITH-AI.md): everything Lumen knows as one plain-text file for an AI chat.

   build(x) -> { text, days, from, summed }. The file has to make sense to a reader that has never seen Lumen, so it
   starts with what it is, how fresh it is and what every number means, then goes from the overview to the detail:
   recent days in full, older ones as weekly and monthly averages.

   An AI chat only holds so much, so the file has a budget (BUDGET characters). LEVELS is tried from the most detail to
   the least and the first that fits is used; the file says what was summarized. Nothing is dropped without saying so.

   Only the parts of the saved state named here are read. App keys, tokens and passwords are never in that state
   (App.java keeps them apart), and nothing here copies the state as a whole, so one could not slip in later.
   Plain JS, no DOM, so Node tests can run it. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  function need(name, file) { return node ? require(file) : root[name]; }
  var LS = need('LumenStore', './store.js'), SC = need('LumenScore', './score.js'), DT = need('LumenDaytime', './daytime.js'), CR = need('LumenCare', './care.js'),
    GL = need('LumenGLP', './glp.js'), ZN = need('LumenZones', './zones.js'), CY = need('LumenCycle', './cycle.js');

  var BUDGET = 240000;
  // log: days of log entries in full. daily: days with a row each. old: older one-off records and workouts in full.
  // clip: the longest note, in characters. hours: days of hour-by-hour heart rate.
  var LEVELS = [
    { log: 90, daily: 180, hours: 14, clip: 20000 }, { log: 60, daily: 120, hours: 14, clip: 20000 }, { log: 45, daily: 90, hours: 7, clip: 20000 }, { log: 30, daily: 90, hours: 7, clip: 4000 },
    { log: 21, daily: 60, hours: 7, clip: 2000 }, { log: 14, daily: 45, hours: 3, clip: 1000 }, { log: 7, daily: 30, hours: 3, clip: 500 }
  ];
  // Rare or one-off records: listed whatever their age. Everything else that is old is counted by month.
  var KEEP = ['metric', 'measure', 'exam', 'glp', 'cycle', 'symptom', 'libido', 'note', 'cardio', 'workout', 'strength'];
  // Ticks from when Lumen still had habits and to-dos (out since 0.146) say little about health and fill the file.
  var GONE = ['habit', 'todo'];
  var WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function rnd(v, p) { var f = Math.pow(10, p || 0); return Math.round(v * f) / f; }
  function wd(d) { return WD[(new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7]; }
  function monday(d) { return SC.addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7)); }
  function mask(m) { return WD.filter(function (_, i) { return m & (1 << i); }).join(', '); }
  function clockOf(s) { var m = /[T ](\d\d:\d\d)/.exec(String(s || '')); return m ? m[1] : ''; }
  function minClock(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return (m < 600 ? '0' : '') + Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + m % 60; }
  function one(s) { return String(s === null || s === undefined ? '' : s).replace(/\s*[\r\n]+\s*/g, ' / ').trim(); }
  function cut(s, n) { s = one(s); return s.length > n ? s.slice(0, n) + '… [shortened]' : s; }
  function cell(v) { if (v === null || v === undefined || v === '') return ''; v = one(v); return /[",]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  /* ---------- one row a day ----------
     [column, value(record, summary, day), decimals, how it averages]: 'clock' columns average around midnight, 'text'
     columns only show on daily rows. A blank is "not measured" or "not logged", never zero. */
  function columns(x) {
    var us = x.S.units === 'us', kg = us ? 'lb' : 'kg', S = x.S;
    function r(k) { return function (o) { return o[k]; }; }
    function min(k) { return function (o) { return num(o[k]) ? o[k] / 60 : undefined; }; }
    function est(k) { return function (o) { return o.stagesMissing && o.sleepSource === 'ring' && o.stageEst && num(o.stageEst[k]) ? o.stageEst[k] / 60 : undefined; }; } // Lumen's own (stages.js)
    function s(k) { return function (o, m) { return m[k]; }; }
    function seen(k) { return function (o) { return DT && !DT.enough(o) ? undefined : o[k]; }; } // a day the ring hardly saw
    function sc(k) { return function (o, m, d) { return S.days[d] ? (x.scores(d)[k] || {}).score : undefined; }; }
    return [
      ['readiness_score', sc('readiness')], ['sleep_score', sc('sleep')], ['movement_score', sc('activity')],
      ['asleep_min', function (o) { return num(o.total) && !(o.stagesMissing && o.sleepEstimated && !o.nightCut) ? o.total / 60 : undefined; }], ['in_bed_min', min('timeInBed')], ['deep_min', min('deep')], ['rem_min', min('rem')], ['light_min', min('light')], ['awake_min', min('awake')],
      ['deep_estimate_min', est('deep')], ['rem_estimate_min', est('rem')], ['light_estimate_min', est('light')], ['awake_estimate_min', est('awake')],
      ['efficiency_pct', r('efficiency')], ['fell_asleep_after_min', min('latency')], ['wakeups', function (o) { return Array.isArray(o.wakes) ? o.wakes.length : o.wakes; }],
      ['bed_time', function (o) { return clockOf(o.bedStart); }, 0, 'clock'], ['up_time', function (o) { return clockOf(o.bedEnd); }, 0, 'clock'], ['nap_min', r('napMin')],
      ['hrv_night_ms', function (o) { return SC.signal(o, 'hrv'); }], ['heart_rate_asleep_avg_bpm', function (o) { return SC.signal(o, 'hrAvg'); }], ['heart_rate_asleep_lowest_bpm', r('hrLow')], ['resting_heart_rate_bpm', function (o) { return x.resting ? x.resting(o) : o.hrRest; }],
      ['heart_rate_day_avg_bpm', r('hrDayAvg')], ['hrv_day_ms', r('hrvDay')], ['breaths_per_min', r('resp'), 1], ['blood_oxygen_pct', r('spo2'), 1], ['breathing_disturbances_per_hour', function (o) { return SC.dips(o); }, 1],
      ['skin_temp_c', r('tempC'), 2], ['skin_temp_change_c', r('tempDev'), 2],
      ['steps', r('steps')], ['steps_by_ring_estimate', r('stepsRing')], ['active_kcal', function (o) { return SC.val(o, 'activeCal'); }], ['total_kcal_burned', r('totalCal')], ['daytime_stress_min', function (o, m, d) { return DT && S.days[d] === o ? DT.enough(o) ? DT.stressed(S.days, d) : undefined : o.stressMin; }], ['daytime_recovery_min', seen('restoreMin')], ['heart_rate_still_awake_bpm', r('hrStill')],
      ['workout_min', s('workoutMin')], ['kcal_eaten', s('kcal')], ['protein_g', s('protein')], ['carbs_g', s('carbs')], ['fat_g', s('fat')], ['fiber_g', s('fiber')],
      ['food_log_complete', function (o, m, d) { return S.foodComplete && S.foodComplete[d] ? 'yes' : ''; }, 0, 'text'],
      ['water_' + (us ? 'floz' : 'ml'), function (o, m) { return num(m.waterMl) ? shownIn(m.waterMl, 'ml', us) : undefined; }], ['caffeine_mg', s('caffeineMg')],
      ['last_caffeine', function (o, m) { return clockOf(m.lastCaffeine); }, 0, 'text'], ['last_meal', function (o, m) { return clockOf(m.lastMeal); }, 0, 'text'], ['alcohol_drinks', s('alcohol'), 1],
      ['weight_' + kg, function (o, m) { return num(m.weightKg) ? shownIn(m.weightKg, 'kg', us) : undefined; }, 1], ['body_fat_pct', s('fatPct'), 1],
      ['mood_1to5', s('mood'), 1], ['energy_1to5', s('energy'), 1], ['stress_1to5', s('stress'), 1], ['soreness_1to5', s('sore'), 1], ['slept_1to5', s('sleepFeel'), 1],
      ['day_mode', function (o, m, d) { return S.restDays && S.restDays[d] ? 'rest' : ({ push: 'push', mvd: 'minimum', focus: 'normal' })[(S.gearHistory || {})[d]] || ''; }, 0, 'text'],
      ['night_note', function (o) { return !o.total && !o.timeInBed ? '' : o.nightCut ? 'ring stopped in the night, so the sleep may be longer' : o.stagesMissing && !o.sleepFrom ? 'time in bed only' : o.sleepEstimated || o.sleepFrom ? 'sleep time estimated' : ''; }, 0, 'text']
    ].concat(extras(S));
  }
  function shownIn(v, unit, us) { return us ? LS.toUS(v, unit) : v; }
  /* Any other number a day holds gets a column under its own name, so a reading added to Lumen later is never silently
     missing here. Bookkeeping (counts, sources, when it arrived) is not a reading. */
  var KNOWN = ['total', 'timeInBed', 'deep', 'rem', 'light', 'awake', 'efficiency', 'latency', 'wakes', 'napMin', 'hrv', 'hrAvg', 'hrLow', 'hrRest', 'hrDayAvg', 'hrvDay', 'resp', 'spo2', 'bdi', 'ringDips', 'tempC', 'tempDev',
    'steps', 'stepsRing', 'activeCal', 'totalCal', 'stressMin', 'restoreMin', 'stressSeen', 'hrStill', 'unclassified', 'activityHours', 'activityWeightKg', 'exMin', 'activeCalRing', 'activeCalLogged'];
  function extras(S) {
    var seen = {};
    Object.keys(S.days || {}).forEach(function (d) { var o = S.days[d]; Object.keys(o || {}).forEach(function (k) { if (num(o[k]) && KNOWN.indexOf(k) < 0 && !/(Count|Source|Src|How|At|Hours)$/.test(k)) seen[k] = 1; }); });
    return Object.keys(seen).sort().map(function (k) { return ['other_' + k.replace(/([A-Z])/g, '_$1').toLowerCase(), function (o) { return o[k]; }, 2]; });
  }
  function shown(c, v) { return v === null || v === undefined ? '' : num(v) ? String(rnd(v, c[2])) : v; }
  function row(x, C, d) { var o = x.S.days[d] || {}, m = x.sum(d); return C.map(function (c) { return c[1](o, m, d); }); }
  // Columns nothing was ever recorded in are left out of a table.
  function table(first, C, rows) {
    var on = C.map(function (c, i) { return i; }).filter(function (i) { return rows.some(function (r) { return r.v[i] !== undefined && r.v[i] !== null && r.v[i] !== ''; }); });
    return first.concat(on.map(function (i) { return C[i][0]; })).join(',') + '\n' + rows.map(function (r) { return r.k.concat(on.map(function (i) { return cell(shown(C[i], r.v[i])); })).join(','); }).join('\n');
  }
  function average(C, list) {
    return C.map(function (c, i) {
      if (c[3] === 'text') return '';
      var v = list.map(function (r) { return r[i]; }).filter(function (y) { return c[3] === 'clock' ? !!y : num(y); });
      if (!v.length) return '';
      // Clock times are averaged from noon to noon, so 11:30 PM and 12:30 AM meet at midnight.
      if (c[3] === 'clock') { var night = c[0] === 'bed_time'; v = v.map(function (t) { var m = +t.slice(0, 2) * 60 + +t.slice(3); return night && m < 720 ? m + 1440 : m; }); }
      var a = v.reduce(function (t, y) { return t + y; }, 0) / v.length;
      return c[3] === 'clock' ? minClock(a) : a;
    });
  }
  function grouped(x, C, days, key, head) {
    var G = {}, order = [];
    days.forEach(function (d) { var k = key(d); if (!G[k]) { G[k] = []; order.push(k); } G[k].push(row(x, C, d)); });
    return table([head, 'days_with_data'], C, order.map(function (k) { return { k: [k, G[k].length], v: average(C, G[k]) }; }));
  }

  /* ---------- one log entry in words ---------- */
  var HIDE = ['barcode', 'db', 'food', 'item', 'habit', 'via', 'ings'];
  function sets(e, us) {
    return (e.sets || []).map(function (s) {
      return (s.secs ? s.secs + ' sec' : s.reps) + (num(s.kg) ? ' x ' + rnd(shownIn(s.kg, 'kg', us), 1) + ' ' + (us ? 'lb' : 'kg') : '') + (s.side ? ' ' + s.side : '') + (s.feel ? ' (' + s.feel + ')' : '');
    }).join('; ');
  }
  function entry(x, e, clip) {
    var T = LS.TYPES[e.type], us = x.S.units === 'us', title = T && T.title, out = [];
    if (!T) return '';
    T.fields.forEach(function (f) {
      var v = e[f.k];
      if (v === undefined || v === null || v === '' || HIDE.indexOf(f.k) >= 0 || f.k === title || (e.type === 'dailyTag' && f.k === 'timed')) return;
      if (e.type === 'supplement' && (f.k === 'dose' || f.k === 'unit' || f.k === 'slot' || f.k === 'skipped')) return;
      if (f.k === 'sets') { out.push('sets ' + sets(e, us)); return; }
      if (f.k === 'min') { out.push(rnd(v, 1) + ' min'); return; }
      if (f.k === 'mode' && v === 'total') return;
      if (f.k === 'rx') { v = CR.rxText(v).join('; '); if (v) out.push('prescription ' + v); return; }
      if (f.kind === 'j') v = JSON.stringify(v);
      if (f.kind === 'b') { if (v) out.push(f.label.toLowerCase()); return; }
      if (Array.isArray(v)) v = v.join(', ');
      if (f.kind === 'n' && f.unit) { var u = LS.shownUnit(f.unit, x.S.units); v = rnd(us ? LS.toUS(v, f.unit) : v, 1) + ' ' + u; }
      if ((e.type === 'food' && f.k === 'unit') || (e.type === 'metric' && f.k === 'unit')) return;
      if (e.type === 'food' && f.k === 'qty') { out.push(v + (e.unit ? ' ' + e.unit : '')); return; }
      if (e.type === 'metric' && f.k === 'value') { out.push((e.entered || v) + (e.unit ? ' ' + e.unit : '')); return; }
      if (e.type === 'metric' && (f.k === 'entered' || f.k === 'pair')) return; // the pair ties the two blood pressure numbers together, inside Lumen only
      if (e.type === 'note' && f.k === 'text') { out.push(cut(v, clip)); return; }
      if (e.type === 'note' && f.k === 'kind') { if (v !== 'note') out.push('[' + v + ']'); return; }
      out.push(f.label.replace(/\s*\(.*\)$/, '').toLowerCase() + ' ' + (f.kind === 'x' || f.k === 'note' ? cut(v, clip) : one(v)));
    });
    if (e.type === 'supplement') out.unshift((e.dose !== undefined ? LS.doseWords(e.dose, e.unit) : '') + (e.skipped ? ' SKIPPED ON PURPOSE' : ''));
    if (e.type === 'cardio' || e.type === 'workout') {
      var z = null; try { z = ZN.forEntry(x.S, e); } catch (err) { z = null; }
      if (z) out.push('minutes in heart rate zones 1 to 5: ' + z.slice(1).map(function (m) { return Math.round(m); }).join('/') + (z[0] >= 1 ? ', below zone 1: ' + Math.round(z[0]) : ''));
    }
    var name = title && e[title] ? one(e[title]) : '', said = out.map(function (s) { return s.trim(); }).filter(Boolean).join(', ');
    return T.label + (name ? ': ' + name : '') + (said ? (name ? ' (' + said + ')' : ': ' + said) : '');
  }
  // A day's entries: yes or no tags as one list each the rest a line each with its time.
  function dayLog(x, d, clip) {
    var L = LS.forDay(x.S, d), out = [], yes = [], no = [], sup = {}, order = [];
    L.forEach(function (e) {
      var t = e.at.slice(11, 16);
      if (GONE.indexOf(e.type) >= 0) return;
      if (e.type === 'dailyTag') { (e.status === 'yes' ? yes : no).push(one(LS.tagName(e.name)) + (e.timed ? ' at ' + t : '') + (e.min ? ' for ' + e.min + ' min' : '')); return; }
      if (e.type === 'supplement') { if (!sup[t]) { sup[t] = []; order.push(t); } var w = e.dose !== undefined ? LS.doseWords(e.dose, e.unit) : ''; sup[t].push(one(e.name) + (w ? ' ' + w : '') + (e.skipped ? ' SKIPPED ON PURPOSE' : '')); return; }
      var s = entry(x, e, clip); if (s) out.push([t, s]);
    });
    order.forEach(function (t) { out.push([t, 'Supplements and meds: ' + sup[t].join('; ')]); });
    out.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    // The small hours belong to the evening before, so they come last.
    var cutAt = minClock(LS.dayStartOf(x.S)); out = out.filter(function (o) { return o[0] >= cutAt; }).concat(out.filter(function (o) { return o[0] < cutAt; }));
    var lines = out.map(function (o) { return '- ' + o[0] + ' ' + o[1]; });
    ((x.S.days[d] || {}).naps || []).forEach(function (n) { lines.push('- Nap: ' + clockOf(n.start) + ' to ' + clockOf(n.end) + (n.min ? ', ' + n.min + ' min' : '')); });
    if (!L.some(function (e) { return e.type === 'cardio' || e.type === 'workout'; })) ((x.S.days[d] || {}).hcWorkouts || []).forEach(function (w) { lines.push('- Workout from another app: ' + one(w.name) + ', ' + w.min + ' min'); });
    if (yes.length) lines.push('- Tags, happened: ' + yes.join('; '));
    if (no.length) lines.push('- Tags, answered no: ' + no.join('; '));
    return lines.length ? '### ' + d + ' ' + wd(d) + '\n' + lines.join('\n') : '';
  }
  // Older entries that come up often, counted: "Magnesium ×28" is 28 entries that month.
  function monthly(x, before) {
    var M = {};
    LS.days(x.S).filter(function (d) { return d < before; }).forEach(function (d) {
      var m = M[d.slice(0, 7)] = M[d.slice(0, 7)] || {};
      LS.forDay(x.S, d).forEach(function (e) {
        var T = LS.TYPES[e.type]; if (!T || KEEP.indexOf(e.type) >= 0 || GONE.indexOf(e.type) >= 0) return;
        var g = T.label + (e.type === 'dailyTag' && e.status === 'no' ? ', answered no' : e.skipped === true ? ', skipped' : ''), n = one(e.type === 'dailyTag' ? LS.tagName(e.name) : e[T.title] || e.name || '') || 'entries';
        (m[g] = m[g] || {})[n] = (m[g][n] || 0) + 1;
      });
    });
    return Object.keys(M).sort().reverse().map(function (k) {
      return '### ' + k + '\n' + Object.keys(M[k]).sort().map(function (g) {
        var o = M[k][g], names = Object.keys(o).sort(function (a, b) { return o[b] - o[a]; });
        return '- ' + g + ': ' + names.slice(0, 25).map(function (n) { return n + ' ×' + o[n]; }).join('; ') + (names.length > 25 ? '; and ' + (names.length - 25) + ' more names' : '');
      }).join('\n');
    }).filter(function (t) { return t.indexOf('\n- ') > 0; });
  }

  /* ---------- the sections ---------- */
  function sec(t, body) { return body ? '\n## ' + t + '\n' + body + '\n' : ''; }
  function lines(a) { return a.filter(Boolean).map(function (l) { return '- ' + l; }).join('\n'); }

  function about(x) {
    var S = x.S, us = S.units === 'us', p = S.profile || {}, fresh = x.fresh || {};
    return lines([
      'Made: ' + x.now + (x.zone ? ' (' + x.zone + ')' : '') + '. Today is ' + wd(x.today) + ' ' + x.today + ' and is still going, so today\'s totals are partial.',
      fresh.ring && 'Ring: ' + fresh.ring, fresh.hc && 'Health Connect: ' + fresh.hc,
      'Times are this person\'s local time, 24-hour. A day runs from ' + minClock(LS.dayStartOf(S)) + ' to the same time the next day, so a 1 AM snack counts for the evening before. A night\'s sleep is listed under the day it ended.',
      'Units: ' + (us ? 'US (lb, in, fl oz, mi)' : 'metric (kg, cm, ml, km)') + ', except where a column or line names another. Skin temperature is in °C.',
      'A blank means not measured or not logged. It never means zero or "did not happen". Food totals only cover what was logged; food_log_complete says yes when the person confirmed the day\'s food log.',
      'The person logged most entries by hand. Sleep, heart and movement readings come from a ring and other apps. They are consumer estimates, not medical measurements.',
      'This is personal tracking data, not a medical record. App keys, tokens and passwords are never included.'
    ]) + (Array.isArray(p.goals) && p.goals.length ? '\n- What they want from Lumen: ' + p.goals.join(', ') + '.' : '');
  }
  function meaning(maker) {
    return 'Every score is 0 to 100, higher is better, and is Lumen\'s own formula. 100 takes truly excellent readings. For sleep, movement and longevity 70 and up is good, for readiness 60 and up is. Scores are worked out again from the readings, so past days all use today\'s formula.\n' + lines([
      'readiness_score: how recovered the body looked that morning. Heart rate asleep 46%, HRV last night 27%, HRV over 7 days 27%, each against this person\'s own normal, where a normal night earns 78 of 100 and a past illness is left out of the normal. So 100 means a great day for this person, not ideal health. Warmer skin and faster breathing only take points off, up to 12.5 each. Under 6.5 h of sleep it stops at a limit, and at 40 when two signs point to illness and one of them is temperature or breathing. With too few nights for a normal, last night\'s sleep stands in and it is an early estimate.',
      'sleep_score: the night. Length 50%, closeness to the usual time 30%, efficiency 20%, and at most 25 points above what its length earned. A night the ring sent without sleep stages is estimated by Lumen and stops at 90. No clock time earns points.',
      'movement_score: the last 7 days, not one day. Aerobic minutes 40% (hard minutes count twice), strength 25% (lifting, and anything else that works the muscles: hard work in full, lighter work half), steps 20%, hard minutes 15%. Minutes come from heart rate where there is any, and brisk walks always count.',
      'Longevity: about the last 90 days, how closely they match what large studies link to a long life. Cardio fitness 35 (20 when it is only an estimate), sleep 25, strength 15 (push-ups in one set, for the age and sex), resting heart rate 15, where 47 bpm asleep or lower is best for everyone, movement 10. The parts are multiplied, so a weak one pulls it down, and blood pressure, smoking, cholesterol, blood sugar and waist can each take more off. Without a measured VO2 max it stops at 90, without a strength check at 95. Not a prediction.',
      'HRV is RMSSD in milliseconds during sleep. Compare it with this person\'s own usual, not with other people.',
      'heart_rate_asleep_avg_bpm is the average of the whole night. resting_heart_rate_bpm is its lowest 5 minutes, usually 5 to 10 lower. heart_rate_asleep_lowest_bpm is the lowest single reading, or the lowest 5 minutes on nights from another app. Compare each only with itself.',
      'skin_temp_change_c: skin temperature at night against this person\'s own normal.',
      'daytime_stress_min and daytime_recovery_min: minutes sitting still that looked like stress (heart rate up for that hour of the day, HRV down) or recovery. The body\'s signs, not a feeling. Blank when the ring read under 3 hours of the day.',
      'heart_rate_still_awake_bpm: the usual heart rate that day while awake and still, 15 minutes or more after moving.',
      'mood, energy and slept: 1 is worst, 5 is best. stress and soreness: 1 is none, 5 is a lot.',
      'Most reliable: heart rate and HRV asleep. Good as trends: sleep length and timing, temperature, steps. Rough: deep, REM and light sleep, blood oxygen, breathing rate (from January 2027 estimated from the heartbeats, blank when unclear), calories.',
      'deep_estimate, rem_estimate, light_estimate and awake_estimate: worked out by Lumen from heartbeats and movement. On about half of nights deep or light is off by 40 minutes or more, so read them as trends. They are not in any score, and asleep_min does not use them.',
      maker && 'columns starting with other_maker: scores the ring maker\'s own app gave, kept from an import. They are not Lumen\'s scores.'
    ]);
  }
  function parts(s) { return (s.parts || []).filter(function (p) { return num(p.score); }).map(function (p) { return p.k + ' ' + one(p.v) + ' = ' + Math.round(p.score); }).join('; '); }
  function overview(x, C) {
    var S = x.S, d = x.today, out = [], w = LS.ofType(S, 'weight').pop(), us = S.units === 'us', L = x.longevity ? x.longevity(d) : null, who = [];
    if (+S.hrAge) who.push('age ' + +S.hrAge); if (S.sex) who.push(S.sex === 'm' ? 'male' : S.sex === 'f' ? 'female' : one(S.sex));
    if (w) who.push('weight ' + rnd(shownIn(w.kg, 'kg', us), 1) + (us ? ' lb' : ' kg') + ' on ' + w.day);
    if (S.altFt) who.push('lives at ' + S.altFt + ' ft'); if (x.maxHr) who.push('maximum heart rate ' + x.maxHr + ' bpm');
    if (who.length) out.push('Person: ' + who.join(', ') + '.');
    if (S.days[d]) [['readiness', 'Readiness'], ['sleep', 'Sleep'], ['activity', 'Movement so far']].forEach(function (k) { var s = x.scores(d)[k[0]]; if (s && num(s.score)) out.push(k[1] + ' today: ' + s.score + '. ' + parts(s) + '.' + (s.early ? ' Early estimate, the personal baseline is still being built.' : '')); });
    if (L) out.push(num(L.score) ? 'Longevity: ' + L.score + '. ' + parts(L) + '.' : 'Longevity: not enough data yet.');
    if (x.vo2) out.push('Cardio fitness (VO2 max): ' + rnd(x.vo2.v, 1) + ' mL/kg/min, ' + (x.vo2.measured ? 'measured' : 'estimated') + (x.vo2.day ? ', ' + x.vo2.day : '') + (x.vo2.sea && Math.abs(x.vo2.sea - x.vo2.v) >= 0.1 ? '. About ' + rnd(x.vo2.sea, 1) + ' at sea level' : '') + '.');
    var g = x.targets || {}, t = [];
    if (num(g.sleep)) t.push('sleep ' + g.sleep + ' h'); if (g.steps) t.push(g.steps + ' steps'); if (g.cal) t.push(g.cal + ' active kcal'); if (g.kcal) t.push(g.kcal + ' kcal eaten'); if (g.protein) t.push(rnd(g.protein) + ' g protein'); if (g.fiber) t.push(rnd(g.fiber) + ' g fiber'); if (g.aerobic) t.push(g.aerobic + ' aerobic min a week'); if (g.strength) t.push(g.strength + ' strength days a week');
    if (t.length) out.push('Targets now: ' + t.join(', ') + '.');
    // Yesterday and back: today is still going, so it would pull the averages down.
    var seen = {}; x.all.forEach(function (k) { seen[k] = 1; });
    var spans = [['last 7 days', 1, 7], ['last 30 days', 1, 30], ['30 days before that', 31, 60], ['last 90 days', 1, 90], ['last 365 days', 1, 365]].map(function (p) {
      var R = []; for (var i = p[1]; i <= p[2]; i++) { var k = SC.addDays(d, -i); if (seen[k]) R.push(row(x, C, k)); }
      return { k: [p[0], R.length], v: average(C, R) };
    }).filter(function (r) { return r.k[1]; });
    return lines(out) + (spans.length ? '\n\nDaily averages, today left out. Each number averages only the days that have one:\n' + table(['period', 'days_with_data'], C, spans) : '');
  }
  function supplements(x) {
    var since = SC.addDays(x.today, -29), by = {}, first = {};
    LS.ofType(x.S, 'supplement').forEach(function (e) { var k = String(e.name).toLowerCase(); if (!first[k] || e.day < first[k]) first[k] = e.day; if (e.day < since || e.skipped) return; (by[k] = by[k] || {})[e.day] = 1; });
    var list = LS.items(x.S, 'supplement'), days = function (a) { return Math.round((Date.parse(x.today) - Date.parse(a)) / 864e5) + 1; };
    return (list.length ? 'Days without an entry are days nothing was logged. They don\'t show that a dose was missed.\n' : '') + lines(list.map(function (i) {
      var n = Object.keys(by[String(i.name).toLowerCase()] || {}).length, dose = i.dose !== undefined ? LS.doseWords(i.dose, i.unit) : i.unit ? '1 ' + one(i.unit) : '';
      var when = Array.isArray(i.doses) && i.doses.length ? i.doses : i.tod ? [i.tod] : [];
      var ings = (Array.isArray(i.ings) ? i.ings : []).map(function (g) { return one(g.n) + (g.a !== undefined && g.a !== null ? ' ' + g.a + (g.u ? ' ' + g.u : '') : ''); }).join(', ');
      return one(i.name) + (i.brand ? ' (' + one(i.brand) + ')' : '') + (i.med ? ', MEDICATION' : '') + (dose ? ', ' + dose : '') + (when.length ? ', ' + when.join(' and ') : '') + (i.daily === false ? ', not daily' : '') +
        '. ' + (i.paused ? 'PAUSED, not taken now. ' : '') + (!first[String(i.name).toLowerCase()] ? 'Never logged.' : first[String(i.name).toLowerCase()] > since ? 'First logged ' + first[String(i.name).toLowerCase()] + ', on ' + n + ' of the ' + plural(days(first[String(i.name).toLowerCase()]), 'day') + ' since.' : 'Logged on ' + n + ' of the last 30 days.') + (ings ? ' One ' + one(i.form || i.unit || 'unit') + ' holds: ' + ings + '.' : '') + (i.note ? ' Note: ' + one(i.note) + '.' : '') + (i.doc ? ' For the doctor: ' + one(i.doc) + '.' : '');
    }));
  }
  function plans(x) {
    var S = x.S, out = (x.plans || []).slice(), g = GL.settings(S), T = S.tryout || {};
    if (S.visit && one(S.visit.note)) out.push('Questions and notes for the doctor: ' + one(S.visit.note));
    if (g.on) { var nx = GL.next(S, S.log, x.today); out.push(g.name + ': ' + (g.dose ? 'dose ' + one(g.dose) + ', ' : '') + 'every ' + plural(g.every, 'day') + (nx ? '. Last dose ' + nx.last.day + ', next one due ' + nx.day : '') + '.'); }
    if (S.cycle && S.cycle.on) { var c = CY.status(S.log, x.today); out.push('Cycle tracking is on' + (S.cycle.stage ? ', stage: ' + one(S.cycle.stage) : '') + (c.periods ? '. Cycle day ' + c.day + ', phase ' + c.phase + ', usual length ' + c.avgLen + ' days' : '') + '.'); }
    if (S.cbti && S.cbti.start) out.push('CBT-I sleep program: started ' + S.cbti.start + (S.cbti.done ? ', finished ' + S.cbti.done : '') + '.');
    var away = LS.nightsAway(S), trip = function (a) { return a.from === a.to ? a.from : a.from + ' to ' + a.to; };
    [['Nights away from home: ', away.filter(function (a) { return a.from <= x.today; })], ['Nights away still to come: ', away.filter(function (a) { return a.from > x.today; })]].forEach(function (k) { if (k[1].length) out.push(k[0] + k[1].map(trip).join(', ') + '.'); });
    if (S.away && S.away.from) out.push('Away: from ' + S.away.from + (S.away.to ? ' to ' + S.away.to : '') + '.');
    // One line for each thing, with the stretches it was true for in order.
    var every = {}, names = [];
    (Array.isArray(S.tagRules) ? S.tagRules : []).forEach(function (r) { if (r && r.name && r.mode === 'recurring') { var n = one(LS.tagName(r.name)), k = n.toLowerCase(); if (!every[k]) { every[k] = { n: n, l: [] }; names.push(k); } every[k].l.push(r); } });
    if (names.length) out.push('Assumed every night, so not repeated in the daily log: ' + names.map(function (k) {
      return every[k].n + ' (' + every[k].l.sort(function (a, b) { return a.from < b.from ? -1 : 1; }).map(function (r) { return (r.to ? r.from + ' to ' + r.to : 'since ' + r.from) + (r.home ? ', only at home' : '') + (r.min ? ', ' + r.min + ' min' : '') + (Array.isArray(r.off) && r.off.length ? ', not on ' + r.off.join(', ') : '') + (r.est ? ', estimated' : ''); }).join('; ') + ')';
    }).join('. ') + '.');
    if (T.now) out.push('Experiment running: ' + one(T.now.id) + ', since ' + T.now.start + '.');
    (T.past || []).forEach(function (t) { out.push('Past experiment: ' + one(t.id) + ', ' + t.start + ' to ' + t.end + ', result ' + one(t.verdict) + (num(t.diff) ? ', difference ' + t.diff : '') + '.'); });
    var W = S.weekFocus && S.weekFocus.trial; if (W) out.push('Weekly change being tried: ' + one(W.text || W.k) + ', since ' + W.start + '.');
    (Array.isArray(S.trials) ? S.trials : []).forEach(function (t) { out.push('Past weekly change: ' + one(t.text || t.k) + ', ' + t.start + ' to ' + t.end + ', ' + one(t.status) + (t.result ? ': ' + one(t.result) : '') + '.'); });
    ['morning', 'evening'].forEach(function (w) {
      var r = CR.rotation(S, w), s = CR.routine(S, w);
      if (r) out.push('Skincare, ' + w + ': ' + r.map(function (n) { return one(n.name) + (n.days ? ' (' + mask(n.days) + ')' : '') + ': ' + n.steps.map(one).join(', '); }).join('. Then ') + '.');
      else if (s) out.push('Skincare, ' + w + ': ' + s.map(one).join(', ') + '.');
    });
    LS.items(S, 'skincare').forEach(function (i) { out.push('Skincare product: ' + one(i.name) + (i.brand ? ' (' + one(i.brand) + ')' : '') + (i.kind ? ', ' + i.kind : '') + (i.spf ? ', SPF ' + i.spf : '') + ((i.actives || []).length ? ', with ' + i.actives.map(function (a) { return one(a.n) + (a.a ? ' ' + a.a + (a.u || '') : ''); }).join(', ') : '') + (i.note ? '. ' + one(i.note) : '') + '.'); });
    LS.combos(S).forEach(function (c) { out.push('Usual meal: ' + one(c.name) + ' (' + (c.foods || []).map(function (f) { return one(f.name); }).join(', ') + ').'); });
    return lines(out);
  }
  // The ring's 5-minute readings as one average an hour, and a night's curve as eight steps from bedtime to waking.
  function hours(x, n) {
    var rows = [], nights = [], i, d;
    for (i = 0; i < n; i++) {
      d = SC.addDays(x.today, -i); var o = x.S.days[d] || {};
      if (Array.isArray(o.hrDay) && o.hrDay.length) {
        var H = []; o.hrDay.forEach(function (b) { var h = Math.floor(b[0] / 60); (H[h] = H[h] || []).push(b[1]); });
        var line = [d]; for (var h = 0; h < 24; h++) line.push(H[h] ? Math.round(H[h].reduce(function (a, v) { return a + v; }, 0) / H[h].length) : '');
        rows.push(line.join(','));
      }
      if (Array.isArray(o.hrNight) && o.hrNight.length) {
        var N = []; o.hrNight.forEach(function (p) { var k = Math.min(7, Math.floor(p[0] / 125)); (N[k] = N[k] || []).push(p[1]); });
        var nl = [d]; for (var k = 0; k < 8; k++) nl.push(N[k] ? Math.round(N[k].reduce(function (a, v) { return a + v; }, 0) / N[k].length) : '');
        nights.push(nl.join(','));
      }
    }
    var head = ['date']; for (i = 0; i < 24; i++) head.push((i < 10 ? '0' : '') + i);
    return (rows.length ? 'Awake, average bpm for each hour of the day:\n' + head.join(',') + '\n' + rows.join('\n') : '') + (rows.length && nights.length ? '\n\n' : '') +
      (nights.length ? 'Asleep, average bpm for each eighth of the night, from bedtime to waking:\ndate,1,2,3,4,5,6,7,8\n' + nights.join('\n') : '');
  }

  function clean(x) {
    // One day's summary is asked for by several tables.
    var memo = {}, seen = {}, y = {}; Object.keys(x).forEach(function (k) { y[k] = x[k]; });
    y.sum = function (d) { return memo[d] || (memo[d] = LS.summary(x.S, d)); };
    Object.keys(x.S.days || {}).concat(LS.days(x.S)).forEach(function (d) { if (/^\d{4}-\d\d-\d\d$/.test(d) && d <= x.today) seen[d] = 1; });
    y.all = Object.keys(seen).sort();
    return y;
  }
  // As many whole blocks as fit, in the order given: [text, how many were left out].
  function fit(blocks, room) {
    var out = [], used = 0;
    for (var i = 0; i < blocks.length; i++) { used += blocks[i].length + 1; if (used > room) break; out.push(blocks[i]); }
    return [out.join('\n'), blocks.length - out.length];
  }

  function draft(x, v, head, C, hard) {
    var from = SC.addDays(x.today, 1 - v.log), dfrom = SC.addDays(x.today, 1 - v.daily), year = SC.addDays(x.today, -364), desc = x.all.slice().reverse(), left = [];
    var weekEnd = monday(dfrom), recent = desc.filter(function (d) { return d >= dfrom; }), mid = desc.filter(function (d) { return d < dfrom && d >= year; }), old = desc.filter(function (d) { return d < dfrom && d < year; });
    var logs = desc.filter(function (d) { return d >= from; }).map(function (d) { return dayLog(x, d, v.clip); }).filter(Boolean);
    var rare = x.S.log.filter(function (e) { return e && !e.del && e.day < from && KEEP.indexOf(e.type) >= 0; }).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; })
      .map(function (e) { return '- ' + e.day + ' ' + entry(x, e, v.clip); });
    var tables = sec('Every day, last ' + v.daily + ' days, newest first', recent.length ? table(['date', 'weekday'], C, recent.map(function (d) { return { k: [d, wd(d)], v: row(x, C, d) }; })) : '') +
      sec('Older days as weekly averages, newest first', mid.length ? 'Each number averages the days of that week that have one. The week of ' + weekEnd + ' only covers its days before ' + dfrom + '.\n' + grouped(x, C, mid, monday, 'week_starting') : '') +
      sec('More than a year ago as monthly averages, newest first', old.length ? grouped(x, C, old, function (d) { return d.slice(0, 7); }, 'month') : '') +
      sec('Heart rate through the day, last ' + v.hours + ' days', hours(x, v.hours));
    var months = monthly(x, from), room = Infinity;
    if (hard) {
      // The last resort: newest first, and what no longer fits is counted.
      room = Math.max(0, x.budget - head.length - tables.length - 3000);
      var a = fit(logs, room * 0.6), b = fit(rare, (room - a[0].length) * 0.75), c = fit(months, room - a[0].length - b[0].length);
      if (a[1]) left.push('the log of ' + plural(a[1], 'day') + ' in the last ' + v.log); if (b[1]) left.push(plural(b[1], 'older one-off record')); if (c[1]) left.push('counts for ' + plural(c[1], 'month'));
      logs = [a[0]]; rare = [b[0]]; months = [c[0]];
    }
    var detail = sec('Everything logged, last ' + v.log + ' days, newest first', logs.join('\n')) + sec('Older one-off records, newest first', rare.join('\n')) +
      sec('Older routine entries, counted by month', months.length && months[0] ? '×3 means three entries that month.\n' + months.join('\n') : '');
    var first = x.all[0] || x.today, how = [
      'Records go back to ' + first + '.',
      x.all.length && first < dfrom ? 'Every day has its own row for the last ' + v.daily + ' days. Before that, days are weekly averages, and monthly averages more than a year ago.' : 'Every day has its own row.',
      first < from ? 'Log entries are word for word for the last ' + v.log + ' days. Before that, lab results, measurements, doses, symptoms, workouts and journal notes are still listed one by one, and routine entries (food, supplements, drinks, tags, check-ins, bathroom) are counted by month.' : 'Every log entry is included.',
      'The ring\'s 5-minute heart rate readings are hourly averages for the last ' + v.hours + ' days. Nights are eight steps.',
      v.clip < 20000 ? 'Notes longer than ' + v.clip + ' characters are cut and marked [shortened].' : '',
      x.S.log.some(function (e) { return e && !e.del && GONE.indexOf(e.type) >= 0; }) ? 'Ticked habits and to-dos from older versions of Lumen are left out.' : '',
      left.length ? 'Left out because the file was too long for an AI chat: ' + left.join(', ') + '.' : '',
      'Saved foods, saved workout routines and app settings are not listed. The full records are in Lumen, under Settings, Export and backup.'
    ];
    return { text: head + sec('What was summarized', lines(how)) + tables + detail + '\nEnd of file.\n', from: first, days: x.all.length, summed: first < from || !!left.length, left: left };
  }
  /* x: { S, today, now, zone, scores(d), longevity(d), resting(rec), vo2, maxHr, targets, plans: [text], fresh: { ring, hc }, budget } */
  function build(x) {
    x = clean(x); x.budget = x.budget || BUDGET;
    var C = columns(x), out = null, maker = C.some(function (c) { return /^other_maker/.test(c[0]); });
    var head = '# Health data from the Lumen app\nThis file was shared by the person it describes so that you can answer their questions about their health, sleep, training and food. It has everything they track in Lumen, a private health app on their phone.\n' +
      sec('Read this first', about(x)) + sec('What the numbers mean', meaning(maker)) + sec('Overview', overview(x, C)) + sec('Medications and supplements on their list', supplements(x)) + sec('Plans, routines and notes', plans(x));
    for (var i = 0; i < LEVELS.length; i++) { out = draft(x, LEVELS[i], head, C, false); if (out.text.length <= x.budget) return out; }
    return draft(x, LEVELS[LEVELS.length - 1], head, C, true);
  }
  function fileName(day) { return 'lumen-health-' + day + '.txt'; }

  var api = { build: build, fileName: fileName, BUDGET: BUDGET, LEVELS: LEVELS };
  if (node) module.exports = api; else root.LumenAIShare = api;
})(this);

/* Lumen care log: oral-care sessions, quick eye care, symptoms, skincare routines, lab results and a dated
   care history (exams, prescriptions, visits). Plain JS, no DOM, so Node tests can run it.

   Three rules live here. An entry records what was logged: a day with no entry is unknown, never "did not
   happen" and never "symptom-free". A value is kept exactly as it was entered, with its unit, date, reference
   range and source; nothing is converted. And two results are only compared when they are the same test in the
   same unit. Nothing here scores, diagnoses or recommends treatment. */
(function (root) {
  'use strict';
  var LD = root.LumenDay || (typeof require === 'function' ? require('./dayshift.js') : null);
  var commas = (root.LumenParse || require('./parse.js')).commas; // "1,250" is 1250, "1,5" is 1.5

  var ORAL = [['brush', 'Brushing'], ['floss', 'String floss'], ['waterfloss', 'Water flosser'], ['mouthwash', 'Mouthwash'], ['tongue', 'Tongue scraper']];
  var EYE = [['drops', 'Eye drops'], ['compress', 'Warm compress']];
  var SIDES = [['both', 'Both eyes'], ['left', 'Left'], ['right', 'Right']];
  var EYE_SYMPTOMS = ['Dryness', 'Eye strain', 'Blurry vision'];
  var SYMPTOMS = ['Headache', 'Sore throat', 'Congestion', 'Cough', 'Nausea', 'Heartburn', 'Dizziness', 'Fatigue', 'Joint pain', 'Skin irritation'];
  var SEVERITY = ['Mild', 'Moderate', 'Strong'];
  var SKIN_DEFAULT = { morning: ['Cleanser', 'Moisturizer', 'Sunscreen'], evening: ['Cleanser', 'Treatment', 'Moisturizer'] };
  var EXAMS = [['eye exam', 'Eye exam'], ['prescription', 'Glasses or contacts prescription'], ['dental', 'Dental visit'], ['checkup', 'Checkup'],
    ['vaccination', 'Vaccination'], ['screening', 'Screening'], ['other', 'Other']];
  var RX_FIELDS = [['sph', 'Sphere'], ['cyl', 'Cylinder'], ['axis', 'Axis'], ['add', 'Add']];
  var TYPES = ['oral', 'eye', 'skin', 'symptom', 'exam'];

  function word(list, k) { for (var i = 0; i < list.length; i++) if (list[i][0] === k) return list[i][1]; return k || ''; }
  function isCare(e) { return !!e && TYPES.indexOf(e.type) >= 0; }
  // History records (exams, prescriptions, visits) are kept apart from routine logging.
  function isHistory(e) { return !!e && e.type === 'exam'; }
  function lc(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }
  function trimList(a, max) {
    var out = [];
    (a || []).forEach(function (s) { s = String(s || '').trim().slice(0, 40); if (s && out.map(function (x) { return x.toLowerCase(); }).indexOf(s.toLowerCase()) < 0) out.push(s); });
    return out.slice(0, max || 12);
  }

  /* ---------- oral care ---------- */
  // The steps of a session in the order they are listed, whatever order they were tapped in.
  function oralSteps(keys) { return ORAL.map(function (x) { return x[0]; }).filter(function (k) { return (keys || []).indexOf(k) >= 0; }); }
  function oralText(e) { return oralSteps(e.steps).map(function (k) { return word(ORAL, k); }).join(', '); }
  // The newest session before (or on) a time: what "same as last time" offers. null when there is none.
  function lastOf(log, type, at) {
    var best = null;
    (log || []).forEach(function (e) { if (!e.del && e.type === type && (!at || e.at <= at) && (!best || e.at > best.at)) best = e; });
    return best;
  }

  /* ---------- eyes ---------- */
  function symptomText(e) {
    return [e.side && e.side !== 'both' ? word(SIDES, e.side) + ' eye' : '', e.severity ? SEVERITY[e.severity - 1] : ''].filter(Boolean).join(' · ');
  }

  /* ---------- skincare: a reusable routine, with exceptions on the day ---------- */
  // The saved routine for a time of day. null until the person has saved one; SKIN_DEFAULT is only a starting point to edit.
  function routine(S, when) { var c = S.care && S.care.skin; return c && Array.isArray(c[when]) && c[when].length ? c[when].slice() : null; }
  function setRoutine(S, when, steps) {
    steps = trimList(steps, 12);
    S.care = S.care || {}; S.care.skin = S.care.skin || {};
    if (steps.length) S.care.skin[when] = steps; else delete S.care.skin[when];
    return steps;
  }
  /* Rotating routines (skin cycling): S.care.skin.rot[when] = [{ name, steps }], 2 to 8 nights that take turns.
     Tonight is the night logged today, else the one after the last night logged in the past three weeks (so a
     skipped night doesn't skip a step of the cycle), else the first. S.care.skin.pick = { day, when, i } swaps
     tonight for another night of the cycle. Entries keep the night's name in `night`.
     A night can have its own weekdays: days is a mask, bit 0 for Monday, the same as habits. On those days it is that
     night. The nights without weekdays take turns on the days that are left; with none of them, those days have no
     night (null) and the saved routine is used. */
  function rotation(S, when) { var r = S.care && S.care.skin && S.care.skin.rot && S.care.skin.rot[when]; return Array.isArray(r) && r.length >= 2 ? r : null; }
  function setRotation(S, when, nights) {
    var clean = (nights || []).map(function (n, i) { return { name: String(n && n.name || '').trim().slice(0, 30) || 'Night ' + (i + 1), steps: trimList(n && n.steps, 12), days: dayMask(n && n.days) }; })
      .map(function (n) { if (!n.days) delete n.days; return n; })
      .filter(function (n) { return n.steps.length; }).slice(0, 8);
    S.care = S.care || {}; S.care.skin = S.care.skin || {}; S.care.skin.rot = S.care.skin.rot || {};
    if (clean.length >= 2) S.care.skin.rot[when] = clean; else delete S.care.skin.rot[when];
    if (S.care.skin.pick && S.care.skin.pick.when === when) delete S.care.skin.pick;
    return clean.length >= 2 ? clean : null;
  }
  function dayMask(d) { d = Math.round(+d); return d > 0 && d <= 127 ? d : 0; }
  function dayBit(day) { return 1 << (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7; } // Monday first
  // The nights that can be up on a day: the first one set for that weekday, else those with no weekdays.
  function rotUp(R, day) {
    var b = dayBit(day), all = R.map(function (n, i) { return i; }), own = all.filter(function (i) { return dayMask(R[i].days) & b; });
    return own.length ? own.slice(0, 1) : all.filter(function (i) { return !dayMask(R[i].days); });
  }
  function rotIndex(R, name) { var k = String(name || '').toLowerCase(); for (var i = 0; i < R.length; i++) if (R[i].name.toLowerCase() === k) return i; return -1; }
  function rotNight(S, when, day, log) {
    var R = rotation(S, when); if (!R) return null;
    var pk = S.care.skin.pick;
    if (pk && pk.day === day && pk.when === when && R[pk.i]) return { i: pk.i, night: R[pk.i], of: R.length, picked: true };
    var from = addDay(day, -21), last = null, up = rotUp(R, day);
    (log || []).forEach(function (e) {
      if (e.del || e.type !== 'skin' || e.routine !== when || !e.night || e.day > day || e.day < from) return;
      var k = rotIndex(R, e.night);
      if (e.day !== day && k >= 0 && up.indexOf(k) < 0) return; // a night with its own weekday doesn't move the others on
      if (!last || e.at > last.at) last = e;
    });
    var li = last ? rotIndex(R, last.night) : -1, i = up[0];
    if (li >= 0) i = last.day === day ? li : up[(up.indexOf(li) + 1) % up.length];
    if (i === undefined) return null;
    return { i: i, night: R[i], of: R.length, logged: !!(last && last.day === day) };
  }
  // What a session records: the steps done, and the steps of the routine that were left out this time.
  function skinEntry(steps, off) {
    var skipped = trimList(off), done = trimList(steps).filter(function (s) { return skipped.indexOf(s) < 0; });
    return { steps: done, skipped: skipped.length ? skipped : undefined };
  }
  function skinText(e) {
    var n = (e.steps || []).length, sk = e.skipped || [];
    return cap(e.routine || 'routine') + ' routine' + (e.night ? ' · ' + e.night : '') + (n ? ' · ' + n + (n === 1 ? ' step' : ' steps') : '') + (sk.length ? ' · left out: ' + sk.join(', ').toLowerCase() : '');
  }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ---------- one line for a log row ---------- */
  function title(e) {
    if (e.type === 'oral') return 'Oral care';
    if (e.type === 'eye') return word(EYE, e.care);
    if (e.type === 'skin') return 'Skincare';
    if (e.type === 'symptom') return e.name || 'Symptom';
    if (e.type === 'exam') return e.title || word(EXAMS, e.kind);
    return '';
  }
  function detail(e) {
    if (e.type === 'oral') return oralText(e);
    if (e.type === 'eye') return e.side && e.side !== 'both' ? word(SIDES, e.side) + ' eye' : 'Both eyes';
    if (e.type === 'skin') return skinText(e);
    if (e.type === 'symptom') return symptomText(e);
    if (e.type === 'exam') return [word(EXAMS, e.kind), e.provider].filter(Boolean).join(' · ');
    return '';
  }
  // What was logged on a day, for the Care screen. Only what is there: nothing is said about what is not.
  function daySummary(entries) {
    var o = { oral: [], eye: [], skin: [], symptom: [] };
    (entries || []).forEach(function (e) { if (o[e.type]) o[e.type].push(e); });
    return o;
  }

  /* ---------- routine reminders ----------
     S.care.remind = { morning, evening, oral }: minutes after midnight, or absent for off. A reminder for a day
     is left out once that routine is logged for the day, so a done routine doesn't nag. */
  var REMIND = [['morning', 'Morning skincare', 'skin'], ['evening', 'Evening skincare', 'skin'], ['oral', 'Oral care', 'oral']];
  function remindTimes(S) { var r = S.care && S.care.remind; return r && typeof r === 'object' ? r : {}; }
  function setRemind(S, k, min) {
    S.care = S.care || {}; S.care.remind = S.care.remind || {};
    if (min === null || min === undefined || !(min >= 0 && min < 1440)) delete S.care.remind[k]; else S.care.remind[k] = Math.round(min);
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function addDay(day, n) { var p = day.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
  // dayEntries(day) gives that calendar day's entries; the app passes its own index.
  function reminders(S, now, days, dayEntries) {
    var r = remindTimes(S), out = [], t = new Date(now), d0 = t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
    REMIND.forEach(function (R) {
      var min = r[R[0]]; if (!(min >= 0 && min < 1440)) return;
      for (var i = 0; i < days; i++) {
        var day = addDay(d0, i), p = day.split('-'), mm = LD.move(S, day, min), at = new Date(+p[0], +p[1] - 1, +p[2], Math.floor(mm / 60), mm % 60).getTime();
        if (at <= now) continue;
        if (i === 0 && (dayEntries(day) || []).some(function (e) { return !e.del && e.type === R[2] && (R[2] === 'oral' || e.routine === R[0]); })) continue;
        out.push({ at: at, key: 'c:' + R[0] + ':' + day, act: R[0] === 'oral' ? 'careoral' : R[0] === 'morning' ? 'caream' : 'carepm', title: R[1], text: R[2] === 'oral' ? 'Tap to log a session' : (function () { var rn = rotNight(S, R[0], day, S.log); return rn ? 'Tonight: ' + rn.night.name : 'Tap to log your routine'; })() });
      }
    });
    return out;
  }

  /* ---------- the evening review's care questions ----------
     Teeth and skincare that are not logged for the day, morning and evening apart, one question each. What is logged is
     never asked about. "No" is kept in S.careNo[day] = { oral: ['evening'], skin: [...] }; a question left alone keeps
     nothing, so that day stays unknown. Neither changes a score, a streak or a comparison.
     S.care.ask = { oral, skin }: false turns that question off. Morning skincare is only asked about once there is a
     morning routine. A habit for the same thing already asks, so its question stays away. */
  var ASK = [['oral', 'Teeth', /\bbrush(ing)?\b.*\bteeth\b|\bteeth\b|\boral care\b/i], ['skin', 'Skincare', /\bskin ?care\b/i]];
  function asks(S, k) { return !(S.care && S.care.ask && S.care.ask[k] === false); }
  function setAsk(S, k, on) { S.care = S.care || {}; S.care.ask = S.care.ask || {}; if (on) delete S.care.ask[k]; else S.care.ask[k] = false; }
  function slotOf(e, day) { return e.type === 'skin' ? e.routine : e.day === day && e.at.slice(0, 10) === day && +e.at.slice(11, 13) < 15 ? 'morning' : 'evening'; }
  function saidNo(S, day, k) { var n = S.careNo && S.careNo[day] && S.careNo[day][k]; return Array.isArray(n) ? n : []; }
  function setNo(S, day, k, slots) {
    S.careNo = S.careNo || {};
    var d = S.careNo[day] || (S.careNo[day] = {});
    if (slots && slots.length) d[k] = slots.slice(); else delete d[k];
    if (!Object.keys(d).length) delete S.careNo[day];
  }
  // [{ k, name, miss, logged, no, night }]: miss = the parts of the day with no entry and no answer.
  function askList(S, day, entries, habitNames) {
    return ASK.filter(function (A) { return asks(S, A[0]) && !(habitNames || []).some(function (n) { return A[2].test(n || ''); }); }).map(function (A) {
      var k = A[0], logged = (entries || []).filter(function (e) { return !e.del && e.type === k; }).map(function (e) { return slotOf(e, day); });
      var slots = k === 'oral' || routine(S, 'morning') || rotation(S, 'morning') ? ['morning', 'evening'] : ['evening'];
      var no = saidNo(S, day, k).filter(function (s) { return logged.indexOf(s) < 0; }), rn = k === 'skin' ? rotNight(S, 'evening', day, S.log) : null;
      return { k: k, name: A[1], logged: logged, no: no, night: rn && rn.night.name, miss: slots.filter(function (s) { return logged.indexOf(s) < 0 && no.indexOf(s) < 0; }) };
    });
  }
  // What a one-tap yes records. Brushing only: floss and the rest are never assumed. Skincare: the saved steps.
  function askEntry(S, k, slot, day) {
    if (k === 'oral') return { steps: ['brush'] };
    var rn = rotNight(S, slot, day, S.log), f = { routine: slot, steps: rn ? rn.night.steps.slice() : routine(S, slot) || undefined };
    if (rn) f.night = rn.night.name;
    if (!f.steps) delete f.steps;
    return f;
  }

  // Counts for Trends. A kind with no entry that day stays null (unknown), never 0.
  function dayStats(entries) {
    var o = { oral: null, eye: null, skin: null, symptom: null, sev: null };
    (entries || []).forEach(function (e) {
      if (!e || e.del || !Object.prototype.hasOwnProperty.call(o, e.type) || e.type === 'sev') return;
      o[e.type] = (o[e.type] || 0) + 1;
      if (e.type === 'symptom' && +e.severity >= 1) o.sev = Math.max(o.sev || 0, +e.severity);
    });
    return o;
  }

  /* ---------- prescriptions: kept as written ---------- */
  // rx: { right: { sph, cyl, axis, add }, left: {...}, pd }. Every value is the text from the prescription.
  function cleanRx(rx) {
    var out = {};
    ['right', 'left'].forEach(function (side) {
      var eye = {};
      RX_FIELDS.forEach(function (f) { var v = String(((rx || {})[side] || {})[f[0]] || '').trim().slice(0, 12); if (v) eye[f[0]] = v; });
      if (Object.keys(eye).length) out[side] = eye;
    });
    var pd = String((rx || {}).pd || '').trim().slice(0, 12); if (pd) out.pd = pd;
    return Object.keys(out).length ? out : null;
  }
  function rxLine(eye) { return RX_FIELDS.filter(function (f) { return eye && eye[f[0]]; }).map(function (f) { return f[1].toLowerCase() + ' ' + eye[f[0]]; }).join(', '); }
  function rxText(rx) {
    if (!rx) return [];
    var out = [];
    if (rx.right) out.push('Right: ' + rxLine(rx.right));
    if (rx.left) out.push('Left: ' + rxLine(rx.left));
    if (rx.pd) out.push('PD ' + rx.pd);
    return out;
  }
  // Newest first, by the date of the record (not when it was typed in).
  function history(log, kind) {
    return (log || []).filter(function (e) { return !e.del && e.type === 'exam' && (!kind || e.kind === kind); })
      .sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
  }

  /* ---------- labs: the same test in the same unit, or no comparison ---------- */
  function unitKey(u) { return String(u || '').toLowerCase().replace(/\s+/g, '').replace(/µ|μ/g, 'u'); }
  function sameUnit(a, b) { return unitKey(a) === unitKey(b); }
  /* Every result for each name, newest first, exactly as entered. For each name:
     { name, list: [entry], latest, prev (the newest earlier result in the same unit, or null), change (latest - prev,
     only when prev exists), units: the distinct units seen, mixed: true when they differ, otherSource: true when
     latest and prev name different sources or conditions }. */
  // A result the person entered as a measurement. Day ratings written by the evening review and numbers carried over
  // from the old Habits app are metric entries too, but they are not lab or clinic results.
  function isResult(e) { return !!e && !e.del && e.type === 'metric' && !!e.name && e.src !== 'review' && e.src !== 'habits'; }
  // The value as it was written, with its unit.
  function asEntered(e) { return (e.entered || String(e.value)) + (e.unit ? ' ' + e.unit : ''); }
  // What to store for a typed value: the number, plus the text itself when the number alone would lose something
  // ("5.40", "<0.3", "1,2"). null when there is no number in it.
  function readValue(text) {
    var raw = String(text === undefined || text === null ? '' : text).trim(), m = commas(raw).match(/^[<>≤≥~]?\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    var n = Math.round(parseFloat(m[1]) * 1000) / 1000;
    return { value: n, entered: String(n) === raw ? undefined : raw.slice(0, 40) };
  }
  function bounded(e) { return /^[<>≤≥~]/.test(String(e && e.entered || '')); }
  function labs(log) {
    var by = {}, order = [];
    (log || []).forEach(function (e) {
      if (!isResult(e)) return;
      var k = String(e.name).trim().toLowerCase();
      if (!by[k]) { by[k] = { name: String(e.name).trim(), list: [] }; order.push(k); }
      by[k].list.push(e);
    });
    return order.map(function (k) {
      var g = by[k];
      g.list.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
      g.latest = g.list[0]; g.prev = null;
      for (var i = 1; i < g.list.length && !g.prev; i++) if (sameUnit(g.list[i].unit, g.latest.unit)) g.prev = g.list[i];
      // "<0.3" is a limit, not a measured value: it is shown as written and never subtracted.
      g.change = g.prev && !bounded(g.latest) && !bounded(g.prev) ? Math.round((g.latest.value - g.prev.value) * 1000) / 1000 : null;
      g.units = []; g.list.forEach(function (e) { if (!g.units.some(function (u) { return sameUnit(u, e.unit); })) g.units.push(e.unit || ''); });
      g.mixed = g.units.length > 1;
      g.otherSource = !!(g.prev && (g.prev.method || '') !== (g.latest.method || ''));
      return g;
    }).sort(function (a, b) { return a.latest.at < b.latest.at ? 1 : a.latest.at > b.latest.at ? -1 : a.name.localeCompare(b.name); });
  }
  // The newest result of each name that is in the unit a range is written in: { name: { value, day, unit } }.
  // A result in another unit is reported in skipped: { name: unit } and never judged against the range.
  /* 0.78: a result counts for a range under any of the test's usual names ("LDL cholesterol", "LDL", "Blood pressure
     systolic"), the same names the key-marker list accepts; before, only the exact spelling did, so the roadmap said
     "not logged yet" about a result that was on file. Glucose is the exception: only a result named as fasting is held
     against the fasting range. The exact name wins when both are on file under different spellings on the same day. */
  var RANGE_ALIAS = { 'Fasting glucose': /^fasting (blood |plasma )?glucose$|^glucose,? ?\(?fasting\)?$|^f[bp]g$/ };
  function rangeFor(ranges, name) {
    var low = String(name).toLowerCase().trim(), hit = null;
    (ranges || []).forEach(function (x) { if (x.name === name) hit = x; });
    (ranges || []).forEach(function (x) {
      if (hit) return;
      var m = MARKERS.filter(function (k) { return k.name === x.name; })[0], re = RANGE_ALIAS[x.name] || (m && m.re);
      if (re && re.test(low)) hit = x;
    });
    return hit;
  }
  function forRanges(log, ranges, upTo) {
    var out = {}, skipped = {}, spelled = {};
    (log || []).forEach(function (e) {
      if (e.del || e.type !== 'metric' || !e.name || (upTo && e.day > upTo)) return;
      var r = rangeFor(ranges, e.name), key = r ? r.name : e.name, exact = !r || r.name === e.name;
      if (r && (!sameUnit(r.unit, e.unit) || bounded(e))) { if (!skipped[key] || skipped[key].day <= e.day) skipped[key] = { unit: e.unit || '', day: e.day, entered: asEntered(e) }; return; }
      if (!out[key] || out[key].day < e.day || (out[key].day === e.day && (exact || !spelled[key]))) { out[key] = { value: +e.value, day: e.day, unit: e.unit || '' }; spelled[key] = exact; }
    });
    Object.keys(skipped).forEach(function (n) { if (out[n] && out[n].day >= skipped[n].day) delete skipped[n]; });
    return { labs: out, skipped: skipped };
  }

  /* ---------- key markers: which common tests are on file, and which have gone a while ----------
     A checklist, not a judgment: the newest result of each (by any of its usual names), shown as entered, and
     "due" once it is older than a common recheck interval. every: months (0 = once is usually enough). */
  var MARKERS = [
    { name: 'Systolic BP', unit: 'mmHg', every: 6, group: 'Heart', re: /systolic|^sbp$/ },
    { name: 'Diastolic BP', unit: 'mmHg', every: 6, group: 'Heart', re: /diastolic|^dbp$/ },
    { name: 'ApoB', unit: 'mg/dL', every: 12, group: 'Heart', re: /^apo ?b\b|apolipoprotein b/ },
    { name: 'Lp(a)', unit: 'nmol/L', every: 0, group: 'Heart', re: /lp\s*\(a\)|lipoprotein\s*\(?a\)?$|^lpa$/ },
    { name: 'LDL-C', unit: 'mg/dL', every: 12, group: 'Heart', re: /^ldl(-?c| cholesterol)?$/ },
    { name: 'HDL-C', unit: 'mg/dL', every: 12, group: 'Heart', re: /^hdl(-?c| cholesterol)?$/ },
    { name: 'Triglycerides', unit: 'mg/dL', every: 12, group: 'Heart', re: /triglycer|^tg$/ },
    { name: 'HbA1c', unit: '%', every: 12, group: 'Metabolic', re: /a1c/ },
    { name: 'Fasting glucose', unit: 'mg/dL', every: 12, group: 'Metabolic', re: /^(?!.*(non-?fasting|estimated|average|\beag\b|urine))(?=.*fasting|(?!.*(\bafter\b|\bpost|random|tolerance|\bogtt|\bhours?\b|\bhr\b))).*glucose/ },
    { name: 'Fasting insulin', unit: 'uIU/mL', every: 12, group: 'Metabolic', re: /insulin/ },
    { name: 'hs-CRP', unit: 'mg/L', every: 12, group: 'Metabolic', re: /crp|c-reactive/ },
    { name: 'eGFR', unit: 'mL/min/1.73m²', every: 12, group: 'Kidney and liver', re: /egfr|glomerular/ },
    { name: 'ALT', unit: 'U/L', every: 12, group: 'Kidney and liver', re: /^alt\b|alanine/ },
    { name: 'TSH', unit: 'mIU/L', every: 24, group: 'Other', re: /^tsh\b|thyroid.stimulating/ },
    { name: 'Vitamin D (25-OH)', unit: 'ng/mL', every: 12, group: 'Other', re: /vitamin d|25.?oh|25.?hydroxy/ },
    { name: 'Ferritin', unit: 'ng/mL', every: 12, group: 'Other', re: /ferritin/ },
    { name: 'Hemoglobin', unit: 'g/dL', every: 12, group: 'Other', re: /^(ha?emoglobin|hgb|hb)$/ },
    { name: 'Vitamin B12', unit: 'pg/mL', every: 24, group: 'Other', re: /b12|cobalamin/ }
  ];
  function monthsBetween(a, b) { return (Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / (864e5 * 30.44); }
  // [{ m, latest (entry or null), status: 'none'|'due'|'ok', ago (months) }], plus counts.
  function markers(log, today) {
    var G = labs((log || []).filter(function (e) { return !today || e.day <= today; })), used = {};
    var rows = MARKERS.map(function (m) {
      var best = null;
      G.forEach(function (g, i) { if (!used[i] && m.re.test(g.name.toLowerCase().trim()) && (!best || g.latest.at > best.g.latest.at)) best = { g: g, i: i }; });
      if (best) used[best.i] = 1;
      var e = best && best.g.latest, ago = e && today ? monthsBetween(e.day, today) : null;
      return { m: m, latest: e || null, name: best ? best.g.name : m.name, ago: ago, status: !e ? 'none' : m.every && ago > m.every ? 'due' : 'ok' };
    });
    var c = { none: 0, due: 0, ok: 0 }; rows.forEach(function (r) { c[r.status]++; });
    return { rows: rows, onFile: c.ok + c.due, due: c.due, none: c.none, total: rows.length };
  }

  /* ---------- export: one row an entry, values as entered ---------- */
  function exportRows(log) {
    return (log || []).filter(function (e) { return !e.del && isCare(e); }).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; }).map(function (e) {
      var what = e.type === 'oral' ? oralSteps(e.steps).join('; ') : e.type === 'eye' ? e.care : e.type === 'skin' ? (e.steps || []).join('; ') : e.type === 'symptom' ? e.name : e.title || e.kind;
      var extra = e.type === 'skin' ? (e.skipped || []).join('; ') : e.type === 'exam' ? rxText(e.rx).join(' | ') : '';
      return [e.day, e.at.slice(11), e.type, e.type === 'skin' ? e.routine : e.type === 'exam' ? e.kind : e.area || '', what, e.side || '', e.severity || '', extra, e.provider || '', e.result || '', e.note || '', e.id];
    });
  }
  var EXPORT_HEAD = ['date', 'time', 'type', 'kind', 'what', 'side', 'severity', 'left_out_or_prescription', 'provider', 'result_as_reported', 'note', 'id'];
  function labRows(log) {
    return (log || []).filter(isResult).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; })
      .map(function (e) { return [e.day, e.at.slice(11), e.name, e.value, e.entered || String(e.value), e.unit || '', e.reference || '', e.method || '', e.target || '', e.id]; });
  }
  var LAB_HEAD = ['date', 'time', 'name', 'value', 'value_as_entered', 'unit_as_entered', 'reference_interval', 'source_or_conditions', 'target', 'id'];

  var api = { dayMask: dayMask, ORAL: ORAL, EYE: EYE, SIDES: SIDES, EYE_SYMPTOMS: EYE_SYMPTOMS, SYMPTOMS: SYMPTOMS, SEVERITY: SEVERITY, SKIN_DEFAULT: SKIN_DEFAULT, EXAMS: EXAMS, RX_FIELDS: RX_FIELDS, TYPES: TYPES,
    word: word, isCare: isCare, isHistory: isHistory, trimList: trimList, oralSteps: oralSteps, oralText: oralText, lastOf: lastOf, symptomText: symptomText,
    rotation: rotation, setRotation: setRotation, rotNight: rotNight, routine: routine, setRoutine: setRoutine, skinEntry: skinEntry, skinText: skinText, title: title, detail: detail, daySummary: daySummary, dayStats: dayStats, REMIND: REMIND, remindTimes: remindTimes, setRemind: setRemind, ASK: ASK, asks: asks, setAsk: setAsk, setNo: setNo, askList: askList, slotOf: slotOf, askEntry: askEntry, reminders: reminders,
    cleanRx: cleanRx, rxText: rxText, history: history, sameUnit: sameUnit, isResult: isResult, bounded: bounded, asEntered: asEntered, readValue: readValue, labs: labs, forRanges: forRanges,
    exportRows: exportRows, EXPORT_HEAD: EXPORT_HEAD, labRows: labRows, LAB_HEAD: LAB_HEAD, MARKERS: MARKERS, markers: markers };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenCare = api;
})(this);

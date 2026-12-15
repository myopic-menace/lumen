/* Lumen: the rest of the ring maker's data export. parse.js reads the daily summaries (sleep, readiness, activity,
   heart rate); this reads everything else worth keeping, so nothing is lost when the maker's account goes:

   - tags (enhancedtag / tag)    -> Tag entries on the log (timed when the export has a start and end), comments as notes
   - workouts (workout)          -> Workout entries
   - sessions (session)          -> Breathing entries, or Meditation / Relaxation tags
   - daily SpO2 (dailyspo2)      -> day.spo2 and day.bdi (breathing disturbance index)
   - daily stress (dailystress)  -> day.stressMin, day.restoreMin, day.stressDay
   - resilience (dailyresilience)-> day.resilience (limited ... exceptional)
   - VO2 max, cardiovascular age -> day.vo2maker, day.cvAge

   Naps are read by parse.js with the sleep periods. Files come as the current export (one CSV per model, ';' between
   columns, nested values as JSON in a cell), older CSVs, or the JSON the maker's API returns ({ data: [...] }).
   Every entry gets an id built from the export's own id, so importing the same file twice adds nothing, and an entry
   you deleted is not brought back. Ring readings always win over imported day values.
   Plain JS, no DOM, so Node tests can run it. */
(function (root) {
  'use strict';
  var P = root.LumenParse || (typeof require === 'function' ? require('./parse.js') : null);

  function jv(v) {
    if (v && typeof v === 'object') return v;
    var s = String(v === undefined || v === null ? '' : v).trim();
    if (s[0] === '{' || s[0] === '[') { try { return JSON.parse(s); } catch (e) { } }
    return v;
  }
  function num(v) { v = jv(v); if (v && typeof v === 'object') v = v.average; return P.num(v); }
  function has(r, k) { return r[k] !== undefined && r[k] !== null && r[k] !== ''; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* What a file holds, from its name, else from its columns. */
  function kind(name, r) {
    var n = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    r = r || {};
    if (/resilience/.test(n) || has(r, 'level') && /sleep_recovery/.test(JSON.stringify(jv(r.contributors) || ''))) return 'resilience';
    if (/enhancedtag|(^|[^a-z])tags?(json|csv)?$/.test(n) || has(r, 'tag_type_code')) return 'tag';
    if (/workout/.test(n) || has(r, 'activity') && has(r, 'start_datetime') && has(r, 'intensity')) return 'workout';
    if (/session/.test(n) || has(r, 'start_datetime') && /^(breathing|meditation|nap|relaxation|rest|body_status)$/.test(String(r.type || ''))) return 'session';
    if (/spo2/.test(n) || has(r, 'spo2_percentage')) return 'spo2';
    if (/stress/.test(n) || has(r, 'stress_high')) return 'stress';
    if (/vo2/.test(n) || has(r, 'vo2_max')) return 'vo2';
    if (/cardiovascularage|vascular/.test(n) || has(r, 'vascular_age')) return 'cva';
    if (/tag/.test(n) && has(r, 'tags')) return 'tag';
    return '';
  }

  /* 'YYYY-MM-DDTHH:MM' as written in the export (its own local time), or null. */
  function stamp(v) {
    var m = String(v || '').match(/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)/);
    return m ? m[1] + 'T' + m[2] : null;
  }
  function minutesBetween(a, b) {
    var x = Date.parse(a), y = Date.parse(b);
    return isFinite(x) && isFinite(y) && y > x ? Math.round((y - x) / 60000) : null;
  }
  function addDays(day, n) {
    var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  /* Tag codes to Lumen's own tag names where they mean the same thing, so old and new tags line up in Patterns. */
  var TAG_NAMES = {
    alcohol: 'Alcohol', caffeine: 'Caffeine', late_meal: 'Ate late', late_dinner: 'Ate late', big_meal: 'Big dinner', sauna: 'Sauna',
    meditation: 'Meditation', breathwork: 'Breathwork', sick: 'Sick', illness: 'Sick', cold: 'Cold or flu', flu: 'Cold or flu', travel: 'Travel', jet_lag: 'Jet lag',
    stress: 'Stressful day', stressful_day: 'Stressful day', nap: 'Nap', late_workout: 'Late workout', headache: 'Headache', hangover: 'Hangover',
    massage: 'Massage', cold_plunge: 'Cold plunge', ice_bath: 'Cold plunge', yoga: 'Yoga', stretching: 'Stretching', hike: 'Hike', sunlight: 'Morning sunlight',
    morning_sunlight: 'Morning sunlight', reading: 'Reading before bed', screen_time: 'Late screen time', late_screen_time: 'Late screen time',
    blue_light_glasses: 'Blue-light glasses', ear_plugs: 'Earplugs', earplugs: 'Earplugs', sleep_mask: 'Sleep mask', mouth_tape: 'Mouth tape',
    weighted_blanket: 'Weighted blanket', white_noise: 'White noise', fever: 'Fever', allergies: 'Allergies', cramps: 'Cramps', anxiety: 'Anxious',
    period: 'Period', sleep_aid: 'Sleep aid', melatonin: 'Melatonin', cannabis: 'Cannabis', sex: 'Sex', vacation: 'Vacation', work: 'Busy day',
    hot_shower: 'Hot shower before bed', bath: 'Bath before bed', therapy: 'Therapy', journaling: 'Journaling', fasting: 'Fasting day'
  };
  function tagName(code, custom) {
    if (custom && String(custom).trim()) return String(custom).trim().slice(0, 40);
    var c = String(code || '').trim().toLowerCase().replace(/^tag_/, '').replace(/^(generic|custom|user)_/, '');
    if (!c) return '';
    if (TAG_NAMES[c]) return TAG_NAMES[c];
    var s = c.replace(/_/g, ' ');
    return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 40);
  }
  function pretty(s) { s = String(s || '').replace(/_/g, ' ').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

  function idOf(prefix, r, extra) {
    var base = has(r, 'id') ? String(r.id) : extra;
    return 'oura-' + prefix + '-' + String(base).replace(/[^A-Za-z0-9:_-]/g, '').slice(0, 80);
  }

  /* ---------- one row of each kind ---------- */
  function addEntry(S, LS, type, fields, at, id, res) {
    if (LS.find(S, id)) { res.seen++; return null; } // already imported, or deleted by you: leave it be
    try { var e = LS.add(S, type, fields, { at: at, id: id, src: 'oura' }); res.entries++; return e; }
    catch (err) { res.skipped++; return null; }
  }

  function tagRow(S, LS, r, res) {
    var list = [];
    if (has(r, 'tag_type_code') || has(r, 'custom_name')) {
      list.push({ name: tagName(r.tag_type_code, r.custom_name), start: r.start_time || r.start_day, end: r.end_time || r.end_day,
        startDay: r.start_day || P.dayOf(r.start_time), endDay: r.end_day || P.dayOf(r.end_time), comment: r.comment, key: r.tag_type_code + '|' + (r.start_time || r.start_day) });
    } else if (has(r, 'tags')) {
      // The older format: one row per day or moment with a list of tag names.
      var t = jv(r.tags); if (!Array.isArray(t)) t = String(r.tags).split(/[,|]/);
      t.forEach(function (x) {
        var nm = tagName(x);
        if (nm) list.push({ name: nm, start: r.timestamp || r.day, startDay: P.dayOf(r.day || r.timestamp), comment: r.text, key: x + '|' + (r.timestamp || r.day) });
      });
    }
    list.forEach(function (x, i) {
      if (!x.name || !x.startDay) { res.skipped++; return; }
      var at = stamp(x.start), timed = !!(at && x.end && stamp(x.end)), min = timed ? minutesBetween(x.start, x.end) : null;
      if (min !== null && !(min >= 1 && min <= 1440)) { timed = !!at; min = null; }
      var days = [x.startDay];
      // A tag kept over several days (sick from Monday to Wednesday) is a tag on each of them, up to a month.
      if (!at && x.endDay && x.endDay > x.startDay) { for (var d = addDays(x.startDay, 1), n = 0; d <= x.endDay && n < 31; d = addDays(d, 1), n++) days.push(d); }
      var base = idOf('tag', has(r, 'id') ? r : {}, x.key + '|' + i);
      days.forEach(function (day, k) {
        var when = k === 0 && at ? at : day + 'T12:00';
        var f = { name: x.name, status: 'yes' };
        if (k === 0 && at && timed) { f.timed = true; if (min) f.min = min; }
        addEntry(S, LS, 'dailyTag', f, when, base + (k ? '-' + k : ''), res);
      });
      var note = String(x.comment || '').trim();
      if (note) addEntry(S, LS, 'note', { kind: 'note', text: (x.name + ': ' + note).slice(0, 4000) }, at || x.startDay + 'T12:00', base + '-note', res);
      res.tags++;
    });
  }

  function workoutRow(S, LS, r, res) {
    var at = stamp(r.start_datetime) || (has(r, 'day') ? P.dayOf(r.day) + 'T12:00' : null);
    if (!at) { res.skipped++; return; }
    var min = minutesBetween(r.start_datetime, r.end_datetime);
    if (!(min >= 1 && min <= 1440)) { res.skipped++; return; }
    var day = LS.dayOf(S, at), id = idOf('wo', r, at + '|' + r.activity);
    if (LS.find(S, id)) { res.seen++; return; }
    // The same workout logged in Lumen or brought in from Health Connect (which the maker's app also writes to).
    var t = Date.parse(at + ':00Z');
    var dup = LS.forDay(S, day).some(function (e) {
      return !e.del && (e.type === 'workout' || e.type === 'cardio') && Math.abs(Date.parse(e.at + ':00Z') - t) <= 15 * 60000;
    });
    if (dup) { res.seen++; return; }
    var name = pretty(r.label) || pretty(r.activity) || 'Workout', kcal = num(r.calories), f = { name: name.slice(0, 200), min: min };
    if (kcal !== null && kcal >= 0 && kcal <= 10000) f.kcal = Math.round(kcal);
    if (addEntry(S, LS, 'workout', f, at, id, res)) res.workouts++;
  }

  function sessionRow(S, LS, r, res) {
    var type = String(r.type || '').toLowerCase(), at = stamp(r.start_datetime), min = minutesBetween(r.start_datetime, r.end_datetime);
    if (!at || !(min > 0)) { res.skipped++; return; }
    var id = idOf('ses', r, at + '|' + type);
    if (type === 'breathing') { if (addEntry(S, LS, 'breath', { pattern: 'slow', min: Math.min(120, min) }, at, id, res)) res.sessions++; return; }
    var name = { meditation: 'Meditation', relaxation: 'Relaxation', body_status: 'Body scan' }[type];
    if (!name) { res.skipped++; return; } // naps come with the sleep periods; rest periods are not sessions you did
    if (addEntry(S, LS, 'dailyTag', { name: name, status: 'yes', timed: true, min: Math.min(1440, min) }, at, id, res)) res.sessions++;
  }

  function dayRec(days, r) { var d = P.dayOf(r.day || r.timestamp); return d ? (days[d] = days[d] || {}) : null; }
  function dayVal(rec, k, v, srcKey, touched, d) {
    if (v === null || v === undefined) return;
    if (srcKey && rec[srcKey] && rec[srcKey] !== 'export') return; // a ring reading is already there
    rec[k] = v; if (srcKey) rec[srcKey] = 'export'; touched[d] = 1;
  }

  function dailyRow(S, k, r, res, touched) {
    var rec = dayRec(S.days, r); if (!rec) { res.skipped++; return; }
    var d = P.dayOf(r.day || r.timestamp);
    if (k === 'spo2') {
      var sp = num(r.spo2_percentage);
      if (sp !== null && sp >= 70 && sp <= 100) dayVal(rec, 'spo2', Math.round(sp * 10) / 10, 'spo2Source', touched, d);
      var bdi = num(r.breathing_disturbance_index);
      if (bdi !== null && bdi >= 0 && bdi <= 150) dayVal(rec, 'bdi', bdi, 'bdiSource', touched, d);
    } else if (k === 'stress') {
      var hi = num(r.stress_high), rc = num(r.recovery_high);
      if (hi !== null && hi >= 0 && hi <= 86400) dayVal(rec, 'stressMin', Math.round(hi / 60), 'stressSource', touched, d);
      if (rc !== null && rc >= 0 && rc <= 86400) { if (!rec.stressSource || rec.stressSource === 'export') { rec.restoreMin = Math.round(rc / 60); touched[d] = 1; } }
      var sum = String(r.day_summary || '').toLowerCase();
      if (/^(restored|normal|stressful)$/.test(sum) && (!rec.stressSource || rec.stressSource === 'export')) { rec.stressDay = sum; touched[d] = 1; }
    } else if (k === 'resilience') {
      var lv = String(r.level || '').toLowerCase();
      if (/^(limited|adequate|solid|strong|exceptional)$/.test(lv)) dayVal(rec, 'resilience', lv, 'resSource', touched, d);
    } else if (k === 'vo2') {
      var v = num(r.vo2_max);
      if (v !== null && v >= 10 && v <= 90) { rec.vo2maker = Math.round(v * 10) / 10; touched[d] = 1; }
    } else if (k === 'cva') {
      var a = num(r.vascular_age);
      if (a !== null && a >= 15 && a <= 110) { rec.cvAge = Math.round(a); touched[d] = 1; }
    }
    res.days++;
  }

  function rowsOf(name, text) {
    var t = String(text || '').trim();
    if (!t) return [];
    if (t[0] === '{' || t[0] === '[') {
      try {
        var o = JSON.parse(t);
        if (Array.isArray(o)) return o;
        if (o && Array.isArray(o.data)) return o.data;
        // { enhanced_tag: [...], workout: [...] } in one file: each list keeps its own name.
        var out = [];
        if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { if (Array.isArray(o[k])) o[k].forEach(function (x) { if (x && typeof x === 'object') { x.__kind = kind(k, x); out.push(x); } }); });
        return out;
      } catch (e) { return []; }
    }
    return P.parseCSV(t);
  }

  /* files: [{ name, text }]. Writes into S (S.log through LS, S.days directly). Returns counts and the days touched. */
  function ingest(S, LS, files) {
    var res = { tags: 0, workouts: 0, sessions: 0, days: 0, entries: 0, seen: 0, skipped: 0, touched: [] }, touched = {};
    (files || []).forEach(function (f) {
      var rows = rowsOf(f.name, f.text);
      rows.forEach(function (r) {
        if (!r || typeof r !== 'object') return;
        var k = r.__kind || kind(f.name, r);
        if (k === 'tag') tagRow(S, LS, r, res);
        else if (k === 'workout') workoutRow(S, LS, r, res);
        else if (k === 'session') sessionRow(S, LS, r, res);
        else if (k) dailyRow(S, k, r, res, touched);
      });
    });
    res.touched = Object.keys(touched).sort();
    return res;
  }

  /* Tags from the maker's app only say when something happened, never that it didn't. Within the span you used a tag
     (its first to last day), a day with ring data and no such tag counts as "didn't happen" for Patterns, the way the
     maker's own Discoveries read them. Returns { 'tag · name': { from, to } } for tags that came from the export. */
  function presence(S) {
    var out = {};
    (S.log || []).forEach(function (e) {
      if (e.del || e.type !== 'dailyTag' || e.src !== 'oura' || e.status !== 'yes') return;
      var k = 'Tag · ' + String(e.name).trim().toLowerCase(), o = out[k];
      if (!o) out[k] = { from: e.day, to: e.day };
      else { if (e.day < o.from) o.from = e.day; if (e.day > o.to) o.to = e.day; }
    });
    return out;
  }

  var api = { ingest: ingest, kind: kind, tagName: tagName, presence: presence, rowsOf: rowsOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenOura = api;
})(this);

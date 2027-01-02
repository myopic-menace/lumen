/* Lumen: reads the ring maker's data export (CSV or JSON, old and new field names) into one record per day.
   Plain JS, no DOM, so Node tests can run it. */
(function (root) {
  'use strict';

  // canonical field -> accepted column names (lowercased, letters and digits only)
  var ALIASES = {
    day: ['day', 'date', 'summarydate', 'summary_date'],
    total: ['totalsleepduration', 'totalsleeptime', 'total', 'totalsleep', 'sleepduration', 'asleep'],
    timeInBed: ['timeinbed', 'totalbedtime', 'duration', 'bedtimeduration'],
    deep: ['deepsleepduration', 'deepsleeptime', 'deep', 'deepsleep'],
    rem: ['remsleepduration', 'remsleeptime', 'rem', 'remsleep'],
    light: ['lightsleepduration', 'lightsleeptime', 'light', 'lightsleep'],
    awake: ['awaketime', 'awake', 'awakeduration'],
    efficiency: ['efficiency', 'sleepefficiency'],
    latency: ['latency', 'sleeplatency', 'onsetlatency'],
    bedStart: ['bedtimestart', 'bedtime_start'],
    bedEnd: ['bedtimeend', 'bedtime_end'],
    hrv: ['averagehrv', 'rmssd', 'hrvaverage', 'averagehrvms'],
    hrAvg: ['averageheartrate', 'hraverage', 'averagerestingheartrate'],
    hrLow: ['lowestheartrate', 'hrlowest', 'lowestrestingheartrate', 'restingheartrate'],
    tempDev: ['temperaturedeviation', 'temperaturedelta', 'temperaturedeviationc', 'tempdeviation'],
    resp: ['averagebreath', 'breathaverage', 'respiratoryrate', 'averagebreathingrate'],
    steps: ['steps', 'stepcount', 'totalsteps'],
    activeCal: ['activecalories', 'calactive', 'activeenergy'],
    totalCal: ['totalcalories', 'caltotal'],
    sleepType: ['type', 'sleeptype'],
    makerSleep: ['sleepscore'],
    makerReadiness: ['readinessscore'],
    makerActivity: ['activityscore'],
    bpm: ['bpm'],
    hrSource: ['source'],
    timestamp: ['timestamp', 'time']
  };
  var LOOKUP = {};
  Object.keys(ALIASES).forEach(function (k) { ALIASES[k].forEach(function (a) { LOOKUP[norm(a)] = k; }); });
  var DUR = ['total', 'timeInBed', 'deep', 'rem', 'light', 'awake', 'latency'];

  function norm(s) { return String(s).toLowerCase().replace(/\(.*?\)/g, function (m) { return m.replace(/[^a-z]/g, '') === 'c' ? 'c' : ''; }).replace(/[^a-z0-9]/g, ''); }

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    text = String(text).replace(/^﻿/, '');
    var first = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n'));
    var delim = ',';
    [';', '\t'].forEach(function (d) { if (count(first, d) > count(first, delim)) delim = d; });
    var rows = [], row = [], cell = '', q = false, i, c;
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    if (!rows.length) return [];
    var head = rows[0], out = [];
    for (i = 1; i < rows.length; i++) {
      var o = {};
      for (var j = 0; j < head.length; j++) o[head[j]] = rows[i][j];
      out.push(o);
    }
    return out;
  }
  function count(s, ch) { return s.split(ch).length - 1; }

  /* ---------- values ---------- */
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim();
    if (/^-?\d+:\d{2}(:\d{2})?$/.test(s)) { // h:mm(:ss) -> seconds
      var p = s.split(':').map(Number);
      return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 3600 + p[1] * 60;
    }
    var n = parseFloat(commas(s));
    return isFinite(n) ? n : null;
  }
  /* A typed number's commas: "1,250" and "12,500.5" are thousands, "1,5" is a decimal comma. Returns text with neither. */
  function commas(v) {
    var s = String(v);
    return /(^|[^\d.,])[1-9]\d{0,2}(,\d{3})+(\.\d+)?(?![\d,])/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  }
  function dayOf(v) {
    if (!v) return null;
    var m = String(v).match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); // US m/d/yyyy
    if (m) return m[3] + '-' + pad(m[1]) + '-' + pad(m[2]);
    return null;
  }
  function pad(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

  /* flatten one level of nested objects: {readiness:{score:1}} -> {readiness_score:1} plus the inner keys */
  function flat(o) {
    var r = {};
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (k === 'contributors') return; // 0-100 sub-scores, not raw values (deep_sleep here is not minutes)
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        // A nested score belongs to its parent (a sleep period carries { readiness: { score } }): it keeps the
        // parent's name only, or the night's readiness would be read as the sleep score of a file named "sleep".
        Object.keys(v).forEach(function (k2) { if (typeof v[k2] !== 'object') { r[k + '_' + k2] = v[k2]; if (!(k2 in o) && k2 !== 'score') r[k2] = v[k2]; } });
      } else if (!Array.isArray(v)) r[k] = v;
    });
    return r;
  }

  /* map one row to canonical fields */
  function mapRow(raw, hint) {
    var o = {}, r = flat(raw);
    Object.keys(r).forEach(function (k) {
      var key = LOOKUP[norm(k)];
      if (!key && norm(k) === 'score') key = hint === 'sleep' ? 'makerSleep' : hint === 'readiness' ? 'makerReadiness' : hint === 'activity' ? 'makerActivity' : null;
      if (!key && hint === 'readiness' && norm(k) === 'readinesstemperaturedeviation') key = 'tempDev';
      if (key && o[key] === undefined) o[key] = r[k];
    });
    return o;
  }

  /* hint from file or array name */
  function hintOf(name) {
    var n = String(name || '').toLowerCase();
    if (/readiness/.test(n)) return 'readiness';
    if (/activity/.test(n)) return 'activity';
    if (/heart|hr/.test(n) && !/hrv/.test(n)) return 'heartrate';
    if (/sleep/.test(n)) return 'sleep';
    return '';
  }

  /* ---------- import into the day store ---------- */
  // days: { 'YYYY-MM-DD': { total, deep, ..., src } }, returns a summary
  function ingestRows(days, rows, name, opts) {
    var open = opts && opts.today ? String(opts.today) : null;
    var hint = hintOf(name);
    var mapped = rows.map(function (r) { return mapRow(r, hint); });
    // duration unit for this file, judged from the typical total sleep value
    var totals = mapped.map(function (m) { return num(m.total); }).filter(function (v) { return v !== null && v > 0; });
    var unit = 1, med = median(totals);
    if (med !== null) unit = med <= 24 ? 3600 : med <= 1440 ? 60 : 1;
    var touched = {}, hr = {}, n = 0, group = {}, notNights = {};
    mapped.forEach(function (m) {
      var day = dayOf(m.day);
      if (!day && m.bpm !== undefined && m.timestamp) day = dayOf(m.timestamp);
      if (!day) return;
      // heart-rate time series: keep the lowest resting reading per day
      if (m.bpm !== undefined && m.total === undefined && m.hrv === undefined) {
        var src = String(m.hrSource || '').toLowerCase(), b = num(m.bpm);
        if (b !== null && b > 25 && (src === '' || src === 'rest' || src === 'sleep')) {
          if (!hr[day] || b < hr[day]) hr[day] = b;
        }
        return;
      }
      var rec = {};
      DUR.forEach(function (f) { var v = num(m[f]); if (v !== null) rec[f] = Math.round(v * unit); });
      if (rec.latency !== undefined && unit === 1 && rec.latency > 0 && rec.latency < 3 && med === null) rec.latency = rec.latency * 60;
      ['hrv', 'hrAvg', 'hrLow', 'tempDev', 'resp', 'steps', 'activeCal', 'totalCal', 'makerSleep', 'makerReadiness', 'makerActivity'].forEach(function (f) {
        var v = num(m[f]); if (v !== null) rec[f] = v;
      });
      var eff = num(m.efficiency);
      if (eff !== null) rec.efficiency = eff <= 1 ? eff * 100 : eff;
      if (m.bedStart) rec.bedStart = String(m.bedStart);
      if (m.bedEnd) rec.bedEnd = String(m.bedEnd);
      if (!rec.total && rec.deep !== undefined && rec.rem !== undefined && rec.light !== undefined) rec.total = rec.deep + rec.rem + rec.light;
      if (rec.efficiency === undefined && rec.total && rec.timeInBed) rec.efficiency = 100 * rec.total / rec.timeInBed;
      if (!Object.keys(rec).length) return;
      /* A period the person deleted in the maker's app, or one the maker marked as rest (lying still, not asleep), is
         not sleep. It is never the night, not even on a day with nothing else, and its times and heart numbers are
         not the day's. Before 0.84 a 25-minute rest on a day the ring was off at night came in as a 25-minute night,
         and a deleted period could push the real one aside. Its start is remembered (notNights), so a night that an
         earlier version made of it can be taken back out below. */
      var type = String(m.sleepType || '').toLowerCase(), notSleep = /^(deleted|rest)$/.test(type), slp = null;
      if (rec.total !== undefined || notSleep) {
        slp = {}; DUR.concat(['efficiency', 'bedStart', 'bedEnd', 'hrv', 'hrAvg', 'hrLow', 'resp']).forEach(function (k) { if (rec[k] !== undefined) { slp[k] = rec[k]; delete rec[k]; } });
        if (notSleep) { if (slp.bedStart) (notNights[day] = notNights[day] || []).push(slp.bedStart); slp = null; }
      }
      if (!slp && !Object.keys(rec).length) return;
      var g = group[day] || (group[day] = { other: {}, sleep: null });
      if (slp) {
        (g.periods = g.periods || []).push({ type: type, slp: slp });
        var better = !g.sleep || (type === 'long_sleep' && g.type !== 'long_sleep') || (g.type !== 'long_sleep' || type === 'long_sleep') && slp.total > g.sleep.total;
        if (better) { g.sleep = slp; g.type = type; }
      }
      Object.keys(rec).forEach(function (k) { g.other[k] = rec[k]; });
    });
    Object.keys(group).forEach(function (d) {
      var g = group[d], cur = days[d] || (days[d] = {});
      var naps = napsOf(g);
      // A file of sleep periods (its rows carry a type) holds every period of the days it covers, so its naps replace
      // the export's naps saved before, also when there are none now. A file with one total a day says nothing of naps.
      if (naps.length || (g.periods || []).some(function (p) { return p.type; })) { mergeNaps(cur, naps, 'export'); touched[d] = 1; }
      if (g.sleep) { stripSleep(cur); cur.sleepSource = 'export'; Object.keys(g.sleep).forEach(function (k) { cur[k] = g.sleep[k];
        if (k === 'hrv') cur.hrvSource='export';
        if (k === 'hrAvg') cur.hrSource='export';
        if (k === 'resp') cur.respSource='export'; }); }
      // A day still under way (opts.today and later) has only part of its running totals in the export: it fills a total
      // that is missing and leaves a newer one (Health Connect, the ring) alone, and Health Connect may replace it later
      // (exportOpen, hc.js). Without this, an export taken at noon kept today's steps and calories at noon's numbers.
      var live = open && d >= open;
      if (!live) delete cur.exportOpen;
      Object.keys(g.other).forEach(function (k) {
        if (live && TOTALS.indexOf(k) >= 0) {
          if (cur[k] !== undefined && cur[k + 'Source'] !== 'export') return;
          cur.exportOpen = 1;
        }
        cur[k] = g.other[k];
        if (['steps','tempDev','resp','activeCal','totalCal'].includes(k)) cur[k+'Source']='export';
        if (k === 'steps') delete cur.stepsSrc;
        if (k === 'hrv') { cur.hrvSource = 'export'; delete cur.hrvCount; }
        if (k === 'hrAvg') { cur.hrSource = 'export'; delete cur.hrCount; }
        if (k === 'activeCal') { delete cur.activityHours; delete cur.activityWeightKg; } });
      touched[d] = 1; n++;
    });
    // A night on file that is exactly one of this export's rest or deleted periods was put there by an earlier version:
    // it comes back out, and what other sources gave the day stays.
    Object.keys(notNights).forEach(function (d) {
      var cur = days[d];
      // (A rest row with no sleep total left only its times behind, with no source and no total.)
      var theirs = cur && (cur.sleepSource === 'export' || (cur.sleepSource === undefined && cur.total === undefined));
      if (!theirs || (group[d] && group[d].sleep) || notNights[d].indexOf(String(cur.bedStart)) < 0) return;
      dropNight(cur);
      if (!Object.keys(cur).length) delete days[d];
      touched[d] = 1; n++;
    });
    Object.keys(hr).forEach(function (d) {
      var cur = days[d] || (days[d] = {});
      cur.hrLowSeries = hr[d];
      touched[d] = 1; n++;
    });
    var td = Object.keys(touched).filter(function (k) { return k.length === 10; });
    return { rows: n, days: td.length, touched: td };
  }
  /* Naps: every sleep period of the day besides the main one, from 10 minutes to 4 hours. The maker marks them
     'sleep' or 'late_nap'; 'rest' (lying still awake) and 'deleted' periods are not sleep. */
  function napsOf(g) {
    return (g.periods || []).filter(function (p) {
      return p.slp !== g.sleep && !/^(deleted|rest|long_sleep)$/.test(p.type) && p.slp.total >= 600 && p.slp.total <= 4 * 3600 && p.slp.bedStart;
    }).map(function (p) {
      return { start: String(p.slp.bedStart).slice(0, 16), end: p.slp.bedEnd ? String(p.slp.bedEnd).slice(0, 16) : null, min: Math.round(p.slp.total / 60) };
    });
  }
  /* day.naps = [{ start, end, min, src }] ('YYYY-MM-DDTHH:MM' wall times). Naps from one source replace that source's
     naps for the day; a nap from another source that overlaps one already there is the same nap and is left out. */
  function mergeNaps(rec, list, src) {
    var keep = (rec.naps || []).filter(function (n) { return n.src !== src; });
    list.forEach(function (n) {
      var s = Date.parse(n.start + ':00Z'), e = n.end ? Date.parse(n.end + ':00Z') : s + n.min * 60000;
      var dup = keep.some(function (k) { var ks = Date.parse(k.start + ':00Z'), ke = k.end ? Date.parse(k.end + ':00Z') : ks + k.min * 60000; return s < ke && e > ks; });
      if (!dup) keep.push({ start: n.start, end: n.end, min: n.min, src: src });
    });
    keep.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    if (keep.length) rec.naps = keep; else delete rec.naps;
    rec.napMin = keep.reduce(function (t, n) { return t + n.min; }, 0) || undefined;
    if (!rec.napMin) delete rec.napMin;
  }
  // Take an imported night out of a day: its times and stages, and the heart and breathing numbers that came with it.
  function dropNight(rec) {
    DUR.concat(['efficiency', 'bedStart', 'bedEnd', 'sleepSource']).forEach(function (k) { delete rec[k]; });
    if (rec.hrvSource === 'export') { delete rec.hrv; delete rec.hrvSource; delete rec.hrvCount; }
    if (rec.hrSource === 'export') { delete rec.hrAvg; delete rec.hrLow; delete rec.hrSource; delete rec.hrCount; }
    else if (rec.hrSource === undefined && rec.hrAvg === undefined) delete rec.hrLow;   // a lowest rate with no average came with the period
    if (rec.respSource === 'export') { delete rec.resp; delete rec.respSource; }
  }
  // respSource goes with resp: left behind, it would label a breathing rate that Health Connect fills in later as the ring's.
  function stripSleep(rec) { DUR.concat(['wakes','hyp','stageEst','stagesMissing','windowEstimated','sleepFrom','sleepStill','ringSent','nightCut','nightFew','hrvHalf','hrvSource','hrSource','hrvCount','hrCount','unclassified','sleepEstimated','efficiency', 'bedStart', 'bedEnd', 'hrv', 'hrAvg', 'hrLow', 'resp', 'respSource', 'respHow']).forEach(function (k) { delete rec[k]; }); }

  var TOTALS = ['steps', 'activeCal', 'totalCal'];
  function ingestJSON(days, data, name, opts) {
    var res = { rows: 0, days: 0, touched: [] };
    function add(r) { res.rows += r.rows; res.days = Math.max(res.days, r.days); (r.touched || []).forEach(function (d) { if (res.touched.indexOf(d) < 0) res.touched.push(d); }); }
    // A Gadgetbridge database, copied out by the phone (gadgetbridge.js).
    var GB = root.LumenGadgetbridge || (typeof require === 'function' ? require('./gadgetbridge.js') : null);
    if (GB && GB.isDump(data)) return GB.ingest(days, data);
    if (Array.isArray(data)) { add(ingestRows(days, data.filter(isObj), name, opts)); return res; }
    if (!isObj(data)) return res;
    if (Array.isArray(data.data)) { add(ingestRows(days, data.data.filter(isObj), name, opts)); return res; }
    Object.keys(data).forEach(function (k) {
      var v = data[k];
      if (Array.isArray(v) && v.length && isObj(v[0])) add(ingestRows(days, v, k + ' ' + name, opts));
      else if (isObj(v) && Array.isArray(v.data)) add(ingestRows(days, v.data, k + ' ' + name, opts));
    });
    return res;
  }
  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

  /* one file: { name, text }. opts.today: the day still under way (see ingestRows). */
  function ingestFile(days, name, text, opts) {
    var t = String(text).trim();
    if (!t) return { rows: 0, days: 0 };
    if (t[0] === '{' || t[0] === '[') {
      try { return ingestJSON(days, JSON.parse(t), name, opts); } catch (e) { return { rows: 0, days: 0, error: 'not valid JSON' }; }
    }
    return ingestRows(days, parseCSV(t), name, opts);
  }

  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }

  var api = { mergeNaps: mergeNaps, parseCSV: parseCSV, ingestFile: ingestFile, ingestRows: ingestRows, num: num, commas: commas, dayOf: dayOf, norm: norm, median: median };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenParse = api;
})(this);

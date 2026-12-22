/* Lumen writing to Health Connect, so other apps can read what Lumen holds. Two kinds of record:
   - what is logged by hand, one entry at a time: weight, body fat, water, food, caffeine, workouts and their
     distance, blood pressure and VO2 max;
   - what a ring (or a file from one) measured, one day at a time: sleep, naps, heart rate, resting heart rate, HRV,
     breathing, blood oxygen, temperature change, steps and active calories.
   Nothing that came from Health Connect is written back to it, and a day or workout another app already has there is
   left to that app, so nothing is counted twice. Bathroom, cycle, GLP-1, supplements and care are never written;
   sexual activity has its own switch (hcSexSync in app.js). Each record carries a fixed id of Lumen's, so an edit
   replaces the record and a deleted entry is deleted there too.
   S.hcw: { on, v: 2, ask: 2 once the phone's prompt was shown, look: what access there was last time,
     done: { entryId: mod, or -mod when another app has that workout },
     days: { 'YYYY-MM-DD': tokens } }. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var TYPES = { weight: 1, water: 1, food: 1, caffeine: 1, cardio: 1, workout: 1, strength: 1, metric: 1 };
  var EXERCISE = { cardio: 1, workout: 1, strength: 1 };
  // Cardio names to Health Connect exercise types (android.health.connect ExerciseSessionType).
  var EX = { walk: 53, run: 33, cycle: 4, bike: 4, 'stationary bike': 5, hike: 21, row: 61, rowing: 61, elliptical: 60, 'stair climber': 59, stairs: 44, swim: 49, yoga: 57, hiit: 20 };
  var STRENGTH = 45, OTHER = 58;
  var NUTR = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'satFat', 'chol', 'potassium', 'calcium', 'iron', 'vitC', 'vitD', 'caffeine'];
  var OWN = 'com.ev.lumen';

  function state(S) {
    if (!S.hcw || typeof S.hcw !== 'object') S.hcw = { on: false, done: {} };
    if (!S.hcw.done || typeof S.hcw.done !== 'object') S.hcw.done = {};
    if (!S.hcw.days || typeof S.hcw.days !== 'object') S.hcw.days = {};
    return S.hcw;
  }
  function exType(e) {
    if (e.type === 'strength') return STRENGTH;
    var n = String(e.activity || e.name || '').toLowerCase().trim();
    if (EX[n] !== undefined) return EX[n];
    for (var k in EX) if (n.indexOf(k) >= 0) return EX[k];
    return OTHER;
  }
  // 0.120: everything Lumen holds goes out, not just the last 30 days, and entries that now carry more are sent again.
  function upgrade(S) {
    var W = state(S); if (W.v === 2) return false;
    W.v = 2; delete W.since;
    resend(S, function (e) { return e.km > 0 || (e.type === 'food' && e.caffeine > 0); });
    return true;
  }
  function resend(S, which) { var W = state(S); (S.log || []).forEach(function (e) { if (e && !e.del && which(e)) delete W.done[e.id]; }); }

  // Blood pressure is logged as two numbers. The top one carries the record; its partner is the nearest bottom one within 30 minutes.
  function isBp(e, top) { return e.type === 'metric' && !e.del && /mm\s*hg/i.test(e.unit || '') && (top ? /systolic|^sbp$/i : /diastolic|^dbp$/i).test(e.name || '') && !(top && /diastolic/i.test(e.name)); }
  function isVo2(e) { return e.type === 'metric' && /^VO[₂2] max/i.test(e.name || '') && /^mL\/kg\/min$/i.test(e.unit || ''); }
  function minOf(at) { return Date.parse(String(at).slice(0, 16) + ':00Z') / 60000; }
  function lower(e, lows) {
    var best = null, gap = 31;
    (lows || []).forEach(function (x) { var g = Math.abs(minOf(x.at) - minOf(e.at)); if (g < gap) { gap = g; best = x; } });
    return best;
  }
  // The records one entry becomes. Workouts without a length can't be a session and are left out.
  function records(e, lows) {
    var p = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(e.at || ''); if (!p) return [];
    var ms = new Date(+p[1], +p[2] - 1, +p[3], +p[4], +p[5]).getTime();
    var base = { id: e.id, ms: ms, off: -new Date(ms).getTimezoneOffset() * 60, ver: Date.now() };
    function rec(o) { var r = {}; Object.keys(base).forEach(function (k) { r[k] = base[k]; }); Object.keys(o).forEach(function (k) { r[k] = o[k]; }); return r; }
    if (e.type === 'weight') {
      var out = [rec({ kind: 'weight', kg: e.kg })];
      if (e.fatPct > 0) out.push(rec({ id: e.id + '-fat', kind: 'fat', pct: e.fatPct }));
      return out;
    }
    if (e.type === 'water') return e.ml > 0 ? [rec({ kind: 'water', ml: e.ml })] : [];
    if (e.type === 'food') {
      var n = {}, any = false;
      NUTR.forEach(function (k) { if (typeof e[k] === 'number' && e[k] >= 0) { n[k] = e[k]; any = true; } });
      return any ? [rec({ kind: 'food', name: String(e.name || '').slice(0, 100), meal: e.meal || '', n: n })] : [];
    }
    // Caffeine that came with a food is already in that food's record.
    if (e.type === 'caffeine') return e.mg > 0 && !e.food ? [rec({ kind: 'food', name: String(e.name || 'Caffeine').slice(0, 100), meal: '', n: { caffeine: e.mg } })] : [];
    if (e.type === 'metric') {
      if (isVo2(e)) return [rec({ kind: 'vo2', v: +e.value })];
      var low = isBp(e, true) ? lower(e, lows) : null;
      return low && +e.value > +low.value ? [rec({ kind: 'bp', sys: +e.value, dia: +low.value })] : [];
    }
    if (EXERCISE[e.type]) {
      if (!(e.min > 0)) return [];
      var ses = [rec({ kind: 'exercise', ex: exType(e), min: e.min, title: String(e.activity || e.name || e.exercise || '').slice(0, 60), })];
      if (e.km > 0) ses.push(rec({ id: e.id + '-km', kind: 'distance', min: e.min, km: e.km }));
      return ses;
    }
    return [];
  }
  function ids(e) { return e.type === 'weight' ? [e.id, e.id + '-fat'] : EXERCISE[e.type] ? [e.id, e.id + '-km'] : e.type === 'metric' ? [e.id, e.id] : [e.id]; }
  function kindsOf(e) { return e.type === 'weight' ? ['weight', 'fat'] : e.type === 'water' ? ['water'] : e.type === 'food' || e.type === 'caffeine' ? ['food'] : e.type === 'metric' ? ['bp', 'vo2'] : ['exercise', 'distance']; }

  /* ---------- what other apps already have ----------
     raw: an answer from HealthImport.read. Out: { after, floor, can: { kind: readable }, by: { kind: { day: samples } }, ex }.
     Days up to `after` were not (fully) looked at. Before `floor` the phone hides other apps' records from Lumen. */
  var READS = { sleep: 'READ_SLEEP', hr: 'READ_HEART_RATE', rhr: 'READ_RESTING_HEART_RATE', hrv: 'READ_HEART_RATE_VARIABILITY', resp: 'READ_RESPIRATORY_RATE',
    spo2: 'READ_OXYGEN_SATURATION', temp: 'READ_SKIN_TEMPERATURE', steps: 'READ_STEPS', active: 'READ_ACTIVE_CALORIES_BURNED', exercise: 'READ_EXERCISE' };
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayOf(ms) { var t = new Date(ms); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); }
  function addDays(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function seen(raw, today) {
    var st = raw.status || {}, g = st.granted || [], out = { after: Number.isFinite(raw.from) ? dayOf(raw.from + 864e5) : today, floor: st.history ? '' : addDays(today, -28), can: {}, by: {}, ex: [] };
    Object.keys(READS).forEach(function (k) { out.can[k] = g.indexOf(READS[k]) >= 0; out.by[k] = {}; });
    function put(kind, d, n) { out.by[kind][d] = Math.max(out.by[kind][d] || 0, n); }
    (raw.sleep || []).forEach(function (s) { if (s && s.o !== OWN) put('sleep', s.d, 1); });
    [['hr', 'hr'], ['rhr', 'rhr'], ['hrv', 'hrv'], ['hrvN', 'hrv'], ['resp', 'resp'], ['respN', 'resp'], ['spo2', 'spo2'], ['spo2N', 'spo2'], ['temp', 'temp'], ['steps', 'steps'], ['activeCal', 'active']].forEach(function (p) {
      var m = raw[p[0]] || {};
      Object.keys(m).forEach(function (d) { Object.keys(m[d]).forEach(function (app) { var v = m[d][app]; if (app !== OWN) put(p[1], d, Array.isArray(v) ? v[1] : 1); }); });
    });
    (raw.ex || []).forEach(function (x) { if (x && x.o !== OWN && Number.isFinite(x.s) && x.min > 0) out.ex.push([x.s, x.s + x.min * 60000]); });
    return out;
  }
  // Can other apps' records of this kind on this day be seen at all?
  function visible(K, kind, d) { return K.can[kind] && d >= K.floor; }
  // Does another app have this workout? The two overlap for at least half of the shorter one.
  function sameSession(K, e, r) {
    if (!visible(K, 'exercise', e.day)) return e.src === 'oura'; // a workout from a ring export may well be there already
    var a = r.ms, b = r.ms + r.min * 60000;
    return K.ex.some(function (x) { return Math.min(b, x[1]) - Math.max(a, x[0]) >= Math.min(b - a, x[1] - x[0]) / 2; });
  }

  /* ---------- one day's measurements ----------
     A letter for each part. Its token in S.hcw.days is the letter, how many records it became (0: another app has it)
     and a hash of what was sent, 6 characters in all. */
  var MINE = { ring: 1, export: 1, gadgetbridge: 1 };
  var PART = { s: 'sleep', n: 'sleep', h: 'hr', H: 'hr', r: 'rhr', v: 'hrv', b: 'resp', o: 'spo2', t: 'temp', p: 'steps', a: 'active', c: 'active' };
  var STAGE = { a: 1, l: 4, d: 5, r: 6 }; // hypnogram letters (ring.js) to Health Connect stage types
  function hash(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return ('000' + (h % 1679616).toString(36)).slice(-4); }
  function offOf(ms) { return -new Date(ms).getTimezoneOffset() * 60; }
  // An ISO time: the moment, and the offset it was written with (this phone's when it has none).
  function moment(iso) {
    var ms = Date.parse(iso || ''); if (!Number.isFinite(ms)) return null;
    var m = /([+-])(\d\d):?(\d\d)$/.exec(String(iso).slice(10)), off = m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 3600 + +m[3] * 60) : /Z$/.test(iso) ? 0 : offOf(ms);
    return { ms: ms, off: off };
  }
  function hm(sec) { var m = Math.round(sec / 60); return Math.floor(m / 60) + ' h ' + m % 60 + ' min'; }
  /* Stages with their times when the ring sent them. Otherwise only what is known: asleep, with the times awake cut
     out. Deep, REM and light totals with no times go in the notes, never placed at made-up times. */
  function stagesOf(r, a, b) {
    var out = [], t = a;
    if (r.hyp) {
      var runs = r.hyp.match(/[aldr]\d+/g) || [], total = runs.reduce(function (n, x) { return n + +x.slice(1); }, 0), seenEp = 0;
      runs.forEach(function (x) { seenEp += +x.slice(1); var e = Math.round(a + (b - a) * seenEp / total); if (e > t) out.push([t, e, STAGE[x[0]]]); t = e; });
      return out;
    }
    if (r.sleepEstimated) return out;
    var up = (Array.isArray(r.wakes) ? r.wakes : []).map(function (w) { var m = moment(w.at); return m ? [m.ms, m.ms + w.min * 60000] : null; }).filter(Boolean);
    if (r.latency > 0) up.push([a, a + r.latency * 1000]);
    up.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (w) {
      var s = Math.max(t, w[0]), e = Math.min(b, w[1]); if (e <= s) return;
      if (s > t) out.push([t, s, 2]);
      out.push([s, e, 1]); t = e;
    });
    if (t < b) out.push([t, b, 2]);
    return out;
  }
  function bundle(rec, d, today, now, burned) {
    var out = {}, r = rec || {}, a = moment(r.bedStart), b = moment(r.bedEnd), src = function (key) { return r[key] || r.src; };
    function part(l, from, list, extra) { if (list.length) out[l] = { src: from, recs: list, h: l + Math.min(list.length, 9) + hash(JSON.stringify(list) + (extra || '')) }; }
    function one(l, key, v, more) { // a night's average, dated to waking up
      if (!(typeof v === 'number' && isFinite(v)) || !MINE[src(key)]) return;
      var at = b || moment(d + 'T07:00:00'); if (at.ms > now) return;
      var o = { ms: at.ms, off: at.off, v: v }; if (more) Object.keys(more).forEach(function (k) { o[k] = more[k]; });
      part(l, src(key), [o]);
    }
    var night = a && b && b.ms > a.ms && b.ms - a.ms <= 20 * 36e5 && b.ms <= now;
    if (night && r.total > 0 && MINE[src('sleepSource')]) {
      var split = ['deep', 'rem', 'light'].filter(function (k) { return r[k] > 0; }).map(function (k) { return (k === 'rem' ? 'REM' : k) + ' ' + hm(r[k]); });
      part('s', src('sleepSource'), [{ ms: a.ms, off: a.off, end: b.ms, endOff: b.off, stages: stagesOf(r, a.ms, b.ms),
        notes: r.sleepEstimated ? 'Time in bed only' : 'Asleep ' + (r.sleepFrom ? 'about ' : '') + hm(r.total) + (split.length ? ', ' + split.join(', ') : '') }]);
    }
    var naps = [], nsrc = null;
    (Array.isArray(r.naps) ? r.naps : []).slice(0, 9).forEach(function (n) {
      var s = moment(n.start), e = n.end ? moment(n.end) : s && { ms: s.ms + n.min * 60000, off: s.off };
      if (!s || !e || e.ms <= s.ms || e.ms > now || !MINE[n.src]) return;
      nsrc = nsrc && nsrc !== n.src ? 'export' : n.src;
      naps.push({ ms: s.ms, off: s.off, end: e.ms, endOff: e.off, stages: [], title: 'Nap', notes: 'Asleep ' + hm(n.min * 60) });
    });
    part('n', nsrc, naps);
    var clean = function (l) { var last = 0; return l.filter(function (x) { var ok = x[0] > last && x[0] < now && x[1] >= 25 && x[1] <= 240; if (ok) last = x[0]; return ok; }); };
    if (night && Array.isArray(r.hrNight) && MINE[src('hrSource')]) {
      var c = clean(r.hrNight.map(function (p) { return [Math.round(a.ms + (b.ms - a.ms) * p[0] / 1000), p[1]]; }).sort(function (x, y) { return x[0] - y[0]; }));
      if (c.length) part('h', src('hrSource'), [{ ms: a.ms, off: a.off, end: b.ms + 1000, endOff: b.off, s: c }]);
    }
    // Daytime bins come only from the ring.
    var p = d.split('-').map(Number), start = new Date(p[0], p[1] - 1, p[2]).getTime(), next = new Date(p[0], p[1] - 1, p[2] + 1).getTime(), end = Math.min(next, now);
    if (Array.isArray(r.hrDay)) {
      var c2 = clean(r.hrDay.map(function (x) { return [new Date(p[0], p[1] - 1, p[2], 0, x[0]).getTime(), x[1]]; }).sort(function (x, y) { return x[0] - y[0]; }));
      if (c2.length) part('H', 'ring', [{ ms: c2[0][0], off: offOf(c2[0][0]), end: c2[c2.length - 1][0] + 1000, endOff: offOf(c2[c2.length - 1][0]), s: c2 }]);
    }
    if (typeof r.hrRest === 'number') one('r', 'hrRestSource', Math.round(r.hrRest));
    else one('r', 'hrSource', Array.isArray(r.hrNight) && r.hrNight.length >= 6 ? Math.min.apply(null, r.hrNight.map(function (x) { return x[1]; })) : typeof r.hrLow === 'number' ? Math.round(r.hrLow) : undefined);
    one('v', 'hrvSource', r.hrv); one('b', 'respSource', r.resp); one('o', 'spo2Source', r.spo2);
    one('t', 'tempDevSource', r.tempDev, typeof r.tempC === 'number' && typeof r.tempDev === 'number' ? { base: Math.round((r.tempC - r.tempDev) * 100) / 100 } : null);
    // Running totals: one record over the whole day so far. Its end moves with the clock, so only the value and "still today" are hashed.
    function total(l, from, v) {
      if (!(v > 0) || !MINE[from] || end <= start) return;
      var o = { ms: start, off: offOf(start), v: v, end: 0, endOff: 0 };
      part(l, from, [o], d === today ? 'open' : ''); o.end = end; o.endOff = offOf(end);
    }
    total('p', r.stepsSource || (r.stepsSrc === 'hc' ? 'hc' : r.src), r.steps);
    total('a', src('activeCalSource'), r.activeCal);
    // A workout's calories only when the day has no total of its own: that total already includes them.
    if (r.activeCal === undefined && burned) part('c', 'ring', burned.slice(0, 9));
    return out;
  }
  function tokens(t) { var o = {}; (String(t || '').match(/.{6}/g) || []).forEach(function (x) { o[x[0]] = x; }); return o; }
  function idOf(d, l, i) { return 'day-' + d + '-' + (l === 'H' ? 'hd' : l) + i; }
  // Calories of the workouts Lumen logged, by day.
  function burnedBy(S) {
    var o = {};
    (S.log || []).forEach(function (e) {
      if (!e || e.del || e.src === 'hc' || !EXERCISE[e.type] || !(e.kcal > 0) || !(e.min > 0)) return;
      var m = moment(String(e.at).slice(0, 16)); if (m) { var d = String(e.at).slice(0, 10); (o[d] = o[d] || []).push({ ms: m.ms, off: m.off, end: m.ms + e.min * 60000, endOff: m.off, v: e.kcal }); }
    });
    return o;
  }
  /* The days part of the plan. ctx: { today, now, kinds (what the phone lets Lumen write), seen, all: every day and not
     just the last 30, again: look once more at days left to another app }. Without `seen` it only reports the oldest
     day that has something to say (needs). */
  function dayPlan(S, ctx, room) {
    var W = state(S), out = { put: [], del: [], days: {}, needs: null, more: false }, K = ctx.seen, burned = burnedBy(S), from = ctx.all ? '' : addDays(ctx.today, -30);
    var list = Object.keys(S.days || {}).concat(Object.keys(burned).filter(function (d) { return !S.days || !S.days[d]; })).filter(function (d) { return d >= from && d <= ctx.today; }).sort().reverse();
    for (var i = 0; i < list.length; i++) {
      var d = list[i], want = bundle(S.days && S.days[d], d, ctx.today, ctx.now, burned[d]), had = tokens(W.days[d]), next = {}, put = [], del = [], looked = K && d > K.after, wait = false;
      Object.keys(PART).forEach(function (l) {
        var kind = PART[l], w = want[l], h = had[l], n = h ? +h[1] : 0, wipe = function (a) { for (var j = a; j < n; j++) del.push({ id: idOf(d, l, j), kind: kind, day: d }); };
        if (!w && !h) return;
        if (ctx.kinds.indexOf(kind) < 0) { if (h) next[l] = h; return; }
        if (!w) {
          // Daytime heart rate is only kept for three weeks here. What was sent stays there.
          if (l === 'H' && d < addDays(ctx.today, -14)) next[l] = h; else wipe(0);
          return;
        }
        if (!looked) {
          if (h) next[l] = h;
          if (h !== w.h && !(h && n === 0 && !ctx.again)) wait = true;
          return;
        }
        var cnt = K.by[kind][d] || 0, mine = w.recs[0].s ? w.recs[0].s.length : 1;
        var other = visible(K, kind, d) ? (kind === 'hr' ? cnt >= mine : cnt > 0) : w.src !== 'ring';
        if (other) { wipe(0); next[l] = l + '0----'; return; }
        next[l] = w.h;
        if (h === w.h) return;
        w.recs.forEach(function (x, j) { put.push(Object.assign({ kind: kind, id: idOf(d, l, j), ver: ctx.now, day: d }, w.src === 'ring' && l !== 'c' ? { ring: 1 } : null, x)); });
        wipe(w.recs.length);
      });
      if (wait) out.needs = d;
      var t = Object.keys(next).map(function (l) { return next[l]; }).join('');
      if (t === (W.days[d] || '')) continue;
      if (out.put.length + out.del.length + put.length + del.length > room) { out.more = true; break; }
      out.put.push.apply(out.put, put); out.del.push.apply(out.del, del); out.days[d] = t;
    }
    return out;
  }

  // What to send now: records to insert or replace, and records to delete. today: 'YYYY-MM-DD'. ctx: see dayPlan; the
  // measured days are left out without it. needs: the oldest day whose other apps have to be looked at first.
  function plan(S, today, limit = Infinity, skip = [], ctx = null) {
    var W = state(S), out = { put: [], del: [], mark: {}, days: {}, needs: null }, K = ctx && ctx.seen;
    if (!W.on) return out;
    var from = W.since || '', lows = (S.log || []).filter(function (e) { return e && isBp(e, false); });
    for (const e of S.log || []) {
      if (!e || !TYPES[e.type] || !e.day || e.day < from || e.src === 'hc') continue;
      const had = W.done[e.id], low = !e.del && isBp(e, true) ? lower(e, lows) : null, mod = low ? Math.max(e.mod, low.mod) : e.mod;
      let gone = !!e.del, put = null;
      if (ctx && EXERCISE[e.type] && !gone) {
        const day = String(e.at).slice(0, 10), looked = K && day > K.after;
        if (!looked) {
          if (Math.abs(had) === mod && !(had < 0 && ctx.again)) continue;
          if (records(e).length && !(out.needs < day && out.needs)) out.needs = day;
          if (had === undefined || records(e).length) continue;
        } else {
          put = records(e);
          if (put.length && sameSession(K, e, put[0])) {
            // Another app has this one. Take Lumen's copy back out if it was sent.
            if (had < 0) { if (had !== -mod) out.mark[e.id] = -mod; continue; }
            if (had === undefined) { out.mark[e.id] = -mod; continue; }
            gone = true;
          }
        }
      }
      if (gone ? had === undefined : had === mod) continue;
      if (e.del && had < 0) { out.mark[e.id] = null; continue; }
      put = gone ? [] : put || records(e, lows);
      const del = [];
      // Edits can drop a body-fat value or a workout length.
      if (had !== undefined) kindsOf(e).forEach((kind,i) => {
        const id = ids(e)[i];
        if (!put.some(r => r.id === id)) del.push({id, kind});
      });
      // Keep all operations for an entry together, including paired deletes. Distance alone may be left out.
      if (skip.includes('distance')) { put = put.filter(r => r.kind !== 'distance'); for (let i = del.length; i--;) if (del[i].kind === 'distance') del.splice(i, 1); }
      if (!put.length && !del.length) continue;
      if (skip.length && put.concat(del).some(r => skip.includes(r.kind))) continue;
      if (out.put.length + out.del.length + put.length + del.length > limit) {
        out.more = true;
        break;
      }
      out.put.push(...put);
      out.del.push(...del);
      out.mark[e.id] = e.del ? null : gone ? -mod : put.length ? mod : null;
    }
    if (ctx && !out.more) {
      const D = dayPlan(S, ctx, limit - out.put.length - out.del.length);
      out.put.push(...D.put); out.del.push(...D.del); out.days = D.days; out.more = D.more;
      if (D.needs && !(out.needs && out.needs < D.needs)) out.needs = D.needs;
    }
    return out;
  }
  // Android reports skipped record kinds, not entry types. Body fat has
  // its own permission and its own record ID, but shares the weight receipt. A workout without its distance still counts as sent.
  function confirmed(batch, skipped = []) {
    const mark = {...batch.mark};
    for (const op of batch.put.concat(batch.del)) {
      if (!op.day && op.kind !== 'distance' && skipped.includes(op.kind)) delete mark[op.kind === 'fat' ? op.id.slice(0,-4) : op.id];
    }
    return mark;
  }
  function confirmedDays(batch, skipped = []) {
    const days = {...batch.days};
    for (const op of batch.put.concat(batch.del)) if (op.day && skipped.includes(op.kind)) delete days[op.day];
    return days;
  }
  // After the phone confirms, remember what was written.
  function done(S, mark, days) {
    var W = state(S);
    Object.keys(mark || {}).forEach(function (id) { if (mark[id] === null) delete W.done[id]; else W.done[id] = mark[id]; });
    Object.keys(days || {}).forEach(function (d) { if (days[d]) W.days[d] = days[d]; else delete W.days[d]; });
  }

  var api = { OWN: OWN, seen: seen, upgrade: upgrade, resend: resend, plan: plan, confirmed: confirmed, confirmedDays: confirmedDays, done: done, records: records, exType: exType, state: state };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHCWrite = api;
})(this);

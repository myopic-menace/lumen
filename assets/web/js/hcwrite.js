/* Lumen writing to Health Connect (optional, off until turned on in Settings → Health Connect).
   What Lumen logs by hand goes out so other apps can see it: weight, body fat, water, food (calories and
   nutrients) and workouts. Nothing that came from Health Connect is written back to it. Bathroom and care are
   never written; sexual activity has its own switch (hcSexSync in app.js). Each record carries Lumen's entry id and its edit time, so an edit
   replaces the record and a deleted entry is deleted there too.
   S.hcw: { on, since: 'YYYY-MM-DD', done: { entryId: mod } }. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var TYPES = { weight: 1, water: 1, food: 1, cardio: 1, workout: 1, strength: 1 };
  // Cardio names to Health Connect exercise types (android.health.connect ExerciseSessionType).
  var EX = { walk: 53, run: 33, cycle: 4, bike: 4, 'stationary bike': 5, hike: 21, row: 61, rowing: 61, elliptical: 60, 'stair climber': 59, stairs: 44, swim: 49, yoga: 57, hiit: 20 };
  var STRENGTH = 45, OTHER = 58;
  var NUTR = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'satFat', 'chol', 'potassium', 'calcium', 'iron', 'vitC', 'vitD'];
  var KEEP = 120; // days back that edits and deletes still reach Health Connect

  function state(S) {
    if (!S.hcw || typeof S.hcw !== 'object') S.hcw = { on: false, done: {} };
    if (!S.hcw.done || typeof S.hcw.done !== 'object') S.hcw.done = {};
    return S.hcw;
  }
  function exType(e) {
    if (e.type === 'strength') return STRENGTH;
    var n = String(e.activity || e.name || '').toLowerCase().trim();
    if (EX[n] !== undefined) return EX[n];
    for (var k in EX) if (n.indexOf(k) >= 0) return EX[k];
    return OTHER;
  }
  // The records one entry becomes. Workouts without a length can't be a session and are left out.
  function records(e) {
    var p = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(e.at || ''); if (!p) return [];
    var ms = new Date(+p[1], +p[2] - 1, +p[3], +p[4], +p[5]).getTime();
    var base = { id: e.id, ms: ms, off: -new Date(ms).getTimezoneOffset() * 60, ver: e.mod || 1 };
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
    if (e.type === 'cardio' || e.type === 'workout' || e.type === 'strength') {
      if (!(e.min > 0)) return [];
      return [rec({ kind: 'exercise', ex: exType(e), min: e.min, title: String(e.activity || e.name || e.exercise || '').slice(0, 60), kcal: e.kcal > 0 ? e.kcal : undefined, km: e.km > 0 ? e.km : undefined })];
    }
    return [];
  }
  function ids(e) { return e.type === 'weight' ? [e.id, e.id + '-fat'] : [e.id]; }
  function kindsOf(e) { return e.type === 'weight' ? ['weight', 'fat'] : e.type === 'water' ? ['water'] : e.type === 'food' ? ['food'] : ['exercise']; }

  // What to send now: records to insert or replace, and records to delete. today: 'YYYY-MM-DD'.
  function plan(S, today, limit = Infinity, skip = []) {
    var W = state(S), out = { put: [], del: [], mark: {} };
    if (!W.on) return out;
    var from = W.since || today, cut = new Date(Date.parse(today + 'T12:00:00Z') - KEEP * 864e5).toISOString().slice(0, 10);
    if (cut > from) from = cut;
    for (const e of S.log || []) {
      if (!e || !TYPES[e.type] || !e.day || e.day < from || e.src === 'hc') continue;
      const had = W.done[e.id];
      if (e.del ? had === undefined : had === e.mod) continue;
      const put = e.del ? [] : records(e), del = [];
      // Edits can drop a body-fat value or a workout length.
      if (had !== undefined) kindsOf(e).forEach((kind,i) => {
        const id = ids(e)[i];
        if (!put.some(r => r.id === id)) del.push({id, kind});
      });
      // Keep all operations for an entry together, including paired deletes.
      if (!put.length && !del.length) continue;
      if (skip.length && put.concat(del).some(r => skip.includes(r.kind))) continue;
      if (out.put.length + out.del.length + put.length + del.length > limit) {
        out.more = true;
        break;
      }
      out.put.push(...put);
      out.del.push(...del);
      out.mark[e.id] = e.del ? null : e.mod;
    }
    return out;
  }
  // Android reports skipped record kinds, not entry types. Body fat has
  // its own permission and its own record ID, but shares the weight receipt.
  function confirmed(batch, skipped = []) {
    const mark = {...batch.mark};
    for (const op of batch.put.concat(batch.del)) {
      if (skipped.includes(op.kind)) delete mark[op.kind === 'fat' ? op.id.slice(0,-4) : op.id];
    }
    return mark;
  }
  // After the phone confirms, remember what was written.
  function done(S, mark) {
    var W = state(S);
    Object.keys(mark || {}).forEach(function (id) { if (mark[id] === null) delete W.done[id]; else W.done[id] = mark[id]; });
  }

  var api = { plan: plan, confirmed: confirmed, done: done, records: records, exType: exType, state: state, KEEP: KEEP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHCWrite = api;
})(this);

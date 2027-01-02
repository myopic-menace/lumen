// What Today, Roadmap and Trends say, away from the screen (Node). Run: TZ=America/Denver node test/clear.test.js
// Synthetic numbers only.
'use strict';
const assert = require('assert');
const CL = require('../assets/web/js/clear.js');
const RM = require('../assets/web/js/roadmap.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

/* ---------- Today: steps against the target ---------- */
t('steps done and left against the target', () => {
  const m = CL.movement(5420, 7000, false);
  assert.deepEqual([m.known, m.done, m.target, m.left, m.over, m.met, m.pct], [true, 5420, 7000, 1580, 0, false, 77]);
});
t('no step reading stays unknown: never zero, nothing worked out from it', () => {
  for (const v of [null, undefined, NaN]) {
    const m = CL.movement(v, 7000, false);
    assert.equal(m.known, false); assert.equal(m.done, null); assert.equal(m.left, null); assert.equal(m.pct, null); assert.equal(m.met, false);
  }
});
t('a real zero is a reading, not a missing one', () => {
  const m = CL.movement(0, 7000, false);
  assert.equal(m.known, true); assert.equal(m.done, 0); assert.equal(m.left, 7000); assert.equal(m.pct, 0);
});
t('target met, and by how much', () => {
  const m = CL.movement(7350, 7000, false);
  assert.deepEqual([m.met, m.left, m.over, m.pct], [true, 0, 350, 100]);
});
t('a rest day has no step target', () => {
  const m = CL.movement(2100, 7000, true);
  assert.deepEqual([m.rest, m.target, m.left, m.pct, m.done], [true, null, null, null, 2100]);
});

/* ---------- Today: how fresh the numbers are ---------- */
const at = (d, h, mi) => new Date(d + 'T' + h + ':' + mi + ':00').getTime();
const base = { today: '2026-12-13', paired: true, lastSync: at('2026-12-13', '10', '31'), battery: 64, cal: 260, calAt: '2026-12-13T10:40', clock: x => x, nice: x => 'on ' + x };
t('synced today: the time of the sync and of the last active-calorie reading', () => {
  const s = CL.syncLine(base);
  assert.deepEqual(s.parts, ['Ring synced at 10:31', 'calories updated at 10:40']); assert.equal(s.stale, false);
});
t('past midnight Lumen is still on the evening before: a sync a minute ago is not a past day', () => {
  const s = CL.syncLine(Object.assign({}, base, { lastSync: at('2026-12-14', '00', '40'), calAt: '2026-12-14T00:41' }));
  assert.deepEqual(s.parts, ['Ring synced at 00:40', 'calories updated at 00:41']); assert.equal(s.stale, false);
});
t('a sync from yesterday or before is called old', () => {
  let s = CL.syncLine(Object.assign({}, base, { lastSync: at('2026-12-12', '22', '05') }));
  assert.equal(s.parts[0], 'Ring last synced yesterday at 22:05'); assert.equal(s.stale, true);
  s = CL.syncLine(Object.assign({}, base, { lastSync: at('2026-12-09', '08', '00') }));
  assert.equal(s.parts[0], 'Ring last synced on 2026-12-09'); assert.equal(s.stale, true);
});
t('never synced, syncing, save pending, failed', () => {
  assert.deepEqual([CL.syncLine(Object.assign({}, base, { lastSync: 0 })).parts[0], CL.syncLine(Object.assign({}, base, { lastSync: 0 })).stale], ['Ring not synced yet', true]);
  assert.equal(CL.syncLine(Object.assign({}, base, { busy: true })).parts[0], 'Syncing the ring…');
  assert.equal(CL.syncLine(Object.assign({}, base, { pending: true })).parts[0], 'Ring readings received, save pending');
  assert.deepEqual(CL.syncLine(Object.assign({}, base, { error: 'Bluetooth is off' })).parts.slice(0, 2), ['Ring last synced at 10:31', 'Bluetooth is off']);
  assert.equal(CL.syncLine(Object.assign({}, base, { lastSync: 0, error: 'Bluetooth is off' })).parts[0], 'Bluetooth is off');
  const f = CL.syncLine(Object.assign({}, base, { error: true }));
  assert.deepEqual(f.parts.slice(0, 2), ['Ring last synced at 10:31', 'the last try did not finish']); assert.equal(f.stale, true);
});
t('a low ring battery is said, a fine one is not', () => {
  assert.ok(CL.syncLine(Object.assign({}, base, { battery: 12 })).parts.indexOf('ring battery 12%') >= 0);
  assert.ok(!CL.syncLine(base).parts.some(p => /battery/.test(p)));
});
t('calories from another day are not passed off as today\'s time', () => {
  const s = CL.syncLine(Object.assign({}, base, { calAt: '2026-12-12T21:00' }));
  assert.deepEqual(s.parts, ['Ring synced at 10:31']);
  assert.deepEqual(CL.syncLine(Object.assign({}, base, { cal: null })).parts, ['Ring synced at 10:31', 'no active calories yet today']);
});
t('no ring paired: says which night is the newest one', () => {
  let s = CL.syncLine({ today: '2026-12-13', paired: false, newest: '2026-12-13', steps: 100, nice: x => x });
  assert.equal(s.parts[0], 'Last night recorded'); assert.equal(s.stale, false);
  s = CL.syncLine({ today: '2026-12-13', paired: false, newest: '2026-12-03', steps: 100, nice: x => x });
  assert.equal(s.parts[0], 'Newest night on this phone: 2026-12-03'); assert.equal(s.stale, true);
  assert.equal(CL.syncLine({ today: '2026-12-13', paired: false, newest: null }).parts[0], 'No ring data yet');
});
t('sample data is labelled and nothing else is claimed', () => {
  assert.deepEqual(CL.syncLine(Object.assign({}, base, { sample: true })), { parts: ['Sample data, not your numbers'], stale: false });
});

/* ---------- Trends: this period against the one before, like with like ---------- */
const pts = (src, vals, from) => vals.map((v, i) => ({ d: 'd' + (from + i), i: from + i, v: v, src: src }));
t('averages leave missing days out instead of counting them as zero', () => {
  const C = CL.compare(pts('ring', [7, 8], 0).concat(pts('ring', [9], 5)), pts('ring', [6, 6, 6], 0));
  assert.equal(C.a.n, 3); assert.equal(C.a.avg, 8); assert.equal(C.b.avg, 6); assert.equal(C.src, 'ring');
  assert.deepEqual(C.out, { cur: 0, prev: 0, by: {} });
});
t('both periods keep only the source most of this period came from', () => {
  const cur = pts('ring', [7, 7, 7, 7], 0).concat(pts('phone', [3], 4)), prev = pts('phone', [4, 4, 4], 0).concat(pts('ring', [6, 6], 3));
  const C = CL.compare(cur, prev);
  assert.equal(C.src, 'ring'); assert.equal(C.a.n, 4); assert.equal(C.a.avg, 7); assert.equal(C.b.n, 2); assert.equal(C.b.avg, 6);
  assert.deepEqual(C.out, { cur: 1, prev: 3, by: { phone: 4 } });
});
t('a change of device does not read as a change in the person', () => {
  const C = CL.compare(pts('ring', [7.5, 7.4, 7.6], 0), pts('phone', [5, 5.1, 4.9], 0));
  assert.equal(C.b.n, 0); assert.equal(C.b.avg, null); assert.equal(C.out.prev, 3);
});
t('0.83: this period\'s readings from another source are handed back, so a page can still show them', () => {
  const cur = pts('export', [8, 8.2, 7.9, 8.1], 0).concat(pts('ring', [7.2, 7.4, 7.3], 4)), prev = pts('export', [8, 8, 8], 0);
  const C = CL.compare(cur, prev);
  assert.equal(C.src, 'export'); assert.equal(C.a.n, 4);
  assert.deepEqual(C.rest.map(p => [p.i, p.v, p.src]), [[4, 7.2, 'ring'], [5, 7.4, 'ring'], [6, 7.3, 'ring']]);
  assert.equal(C.out.cur, C.rest.length);
  assert.ok(!C.a.pts.some(p => C.rest.indexOf(p) >= 0), 'and they are never in the average');
  assert.deepEqual(CL.compare(pts('ring', [7, 8], 0), prev).rest, [], 'one source: nothing is left over');
  assert.deepEqual(CL.compare([], prev).rest, []);
});
t('a tie between sources goes to the newest reading', () => {
  assert.equal(CL.compare(pts('a', [1, 1], 0).concat(pts('b', [2, 2], 2)), []).src, 'b');
  assert.equal(CL.compare(pts('b', [2, 2], 0).concat(pts('a', [1, 1], 2)), []).src, 'a');
});
t('bedtime-like measures use the median', () => {
  assert.equal(CL.compare(pts('ring', [100, 110, 900], 0), [], { median: true }).a.avg, 110);
  assert.equal(CL.stat([], true).avg, null);
});
t('a chart line breaks at a missing day', () => {
  const runs = CL.segments([{ i: 0 }, { i: 1 }, { i: 2 }, { i: 4 }, { i: 7 }, { i: 8 }]);
  assert.deepEqual(runs.map(r => r.map(p => p.i)), [[0, 1, 2], [4], [7, 8]]);
  assert.deepEqual(CL.segments([]), []);
});

/* ---------- Roadmap: measured, this week, next week ---------- */
const rb = { sleep: 7, reg: 50, rhr: 58, hrv: 40, steps: 6000, cardio: 60, strength: 1 };
const x = d => ({ today: d, need: 8, weightKg: 80, labs: {} });
t('next week\'s target is the next step of the same ramp, and is never behind this week\'s', () => {
  const R = RM.build({ start: '2026-11-27', base: rb }, rb, x('2026-12-13'));
  assert.equal(R.week, 3); assert.equal(R.weekStart, '2026-12-11'); assert.equal(R.weekEnd, '2026-12-17');
  R.metrics.forEach(m => assert.ok(m.better > 0 ? m.next >= m.target : m.next <= m.target, m.k));
  const next = RM.build({ start: '2026-11-27', base: rb }, rb, x('2026-12-18'));
  R.metrics.forEach(m => assert.equal(m.next, next.metrics.find(q => q.k === m.k).target, m.k + ': next week is what next week will ask'));
});
t('what changes next lists only the targets that move', () => {
  const R = RM.build({ start: '2026-11-27', base: rb }, rb, x('2026-12-13')), ch = RM.changes(R);
  assert.ok(ch.length > 0);
  ch.forEach(c => assert.notEqual(c.from, c.to));
  assert.equal(ch.length, R.metrics.filter(m => m.next !== m.target).length);
});
t('the last week of a phase names the next phase; the last week of the plan holds', () => {
  let R = RM.build({ start: '2026-11-01', base: rb }, rb, x('2026-12-10'));
  assert.equal(R.week, 6); assert.deepEqual(R.nextPhase, { name: 'Build the engine', from: '2026-12-13' }); assert.equal(R.done, false);
  R = RM.build({ start: '2026-01-01', base: rb }, rb, x('2026-09-01'));
  assert.equal(R.done, true); assert.equal(R.nextPhase, null); assert.deepEqual(RM.changes(R), []);
});
t('the week\'s focus: the one picked, else the one furthest behind, else none', () => {
  const now = Object.assign({}, rb, { steps: 4000, sleep: 7.6 });
  const R = RM.build({ start: '2026-11-27', base: rb }, now, x('2026-12-13'));
  assert.equal(RM.focus(R, null).m.k, RM.behind(R)[0].k);
  assert.deepEqual([RM.focus(R, 'sleep').m.k, RM.focus(R, 'sleep').picked, RM.focus(R, 'sleep').title], ['sleep', true, 'Give sleep its full window']);
  assert.equal(RM.focus(R, 'nope').picked, false);
  assert.equal(RM.focus(RM.build({ start: '2026-11-27', base: rb }, {}, x('2026-12-13')), null), null, 'nothing measured lately: no focus is made up');
});
t('every measure has a plain focus title and every phase a short name', () => {
  RM.METRICS.forEach(m => assert.ok(RM.FOCUS[m.k], m.k));
  assert.deepEqual(RM.PHASES.map(p => p.short), ['Foundation', 'Build', 'Raise', 'Hold']);
});
t('active calories: done and left against the target, with a walk that would cover the rest', () => {
  const E = CL.energy(412, 500, false, 80);
  assert.deepEqual([E.known, E.done, E.left, E.pct, E.met], [true, 412, 88, 82, false]);
  assert.equal(E.walk, 20);
  assert.equal(CL.energy(412, 500, false).walk, 20, 'no weight: a plain adult rate');
  assert.deepEqual([CL.energy(520, 500).met, CL.energy(520, 500).over, CL.energy(520, 500).walk], [true, 20, 0]);
});
t('no active calories yet is unknown, never zero; a rest day asks for nothing', () => {
  const E = CL.energy(undefined, 500);
  assert.deepEqual([E.known, E.done, E.left, E.pct, E.walk], [false, null, null, null, 0]);
  const R = CL.energy(120, 500, true);
  assert.deepEqual([R.rest, R.target, R.left], [true, null, null]);
});
t('a weekly total stands against the days already over; an average against the target itself', () => {
  assert.equal(CL.standing(3600, 3500).state, 'met');
  assert.deepEqual([CL.standing(2870, 3500, { pace: 3000 }).state, CL.standing(2870, 3500, { pace: 3000 }).left], ['pace', 630]);
  assert.equal(CL.standing(1500, 3500, { pace: 3000 }).state, 'behind');
  assert.equal(CL.standing(100, 3500, { pace: 0 }).state, 'pace', 'the first day of the week is never behind');
  assert.deepEqual(['met', 'pace', 'behind'], [8.0, 7.4, 6.5].map(v => CL.standing(v, 8, { kind: 'avg' }).state));
  assert.equal(CL.standing(null, 8, { kind: 'avg' }).state, 'none', 'nothing recorded is not a miss');
});
t('a logged number goes to the subject it belongs to: a gym mark is never blood work', () => {
  const is = { fit: ['Leg press · 8 reps', 'Chest press · 8 reps', 'Lat pulldown · 8 reps', 'Seated row · 8 reps', 'Push-ups in one set', 'Plank hold', 'VO₂ max · measured', 'Grip strength', 'One-leg stand, left', 'Mile time', '1.5 mile run'],
    bp: ['Systolic BP', 'Diastolic BP', 'Blood pressure systolic'], mind: ['Day demand', 'Focus', 'Mood', 'Screen time'], food: ['Caffeinated drinks'], heart: ['Pulse at rest (manual)', 'Blood oxygen'],
    labs: ['ApoB', 'LDL-C', 'HbA1c', 'Fasting glucose', 'Vitamin D (25-OH)', 'Creatinine', 'Ferritin', 'Omega-3 index', 'Something a lab made up'] };
  for (const k in is) for (const n of is[k]) assert.equal(CL.measureOf(n), k, n);
  assert.ok(CL.labLike('ApoB')); assert.ok(!CL.labLike('Leg press · 8 reps')); assert.ok(!CL.labLike('Diastolic BP'));
  // Every blood test the log form knows is one here too.
  for (const m of require('../assets/web/js/optimize.js').measures) if (/blood work|Cholesterol|Blood sugar/.test(m[2])) assert.ok(CL.labLike(m[0]), m[0]);
});
console.log(n + ' clear console tests passed');

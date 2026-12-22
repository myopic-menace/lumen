// Writing to Health Connect: what goes out, edits, deletes, never back what came in (Node).
// Run: TZ=America/Denver node test/hcwrite.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const HW = require('../assets/web/js/hcwrite.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const TODAY = '2026-12-14';
function fresh() { const S = LS.migrate({ days: {} }); S.hcw = { on: true, since: '2026-12-01', done: {} }; return S; }

t('off means nothing is planned', () => {
  const S = fresh(); S.hcw.on = false;
  LS.add(S, 'water', { ml: 300 }, { at: '2026-12-13T09:00' });
  const p = HW.plan(S, TODAY); assert.strictEqual(p.put.length + p.del.length, 0);
});

t('weight with body fat, water, food and a walk become records with time and offset', () => {
  const S = fresh();
  LS.add(S, 'weight', { kg: 80, fatPct: 18 }, { at: '2026-12-13T07:00' });
  LS.add(S, 'water', { ml: 300 }, { at: '2026-12-13T09:00' });
  LS.add(S, 'food', { name: 'Oats', meal: 'breakfast', kcal: 380, protein: 24 }, { at: '2026-12-13T08:00' });
  LS.add(S, 'cardio', { activity: 'Walk', min: 30 }, { at: '2026-12-13T12:00' });
  LS.add(S, 'stool', { bristol: 4 }, { at: '2026-12-13T08:30' });
  const p = HW.plan(S, TODAY), kinds = p.put.map(r => r.kind).sort();
  assert.deepStrictEqual(kinds, ['exercise', 'fat', 'food', 'water', 'weight']);
  const w = p.put.find(r => r.kind === 'weight');
  assert.strictEqual(w.off, -7 * 3600);
  assert.strictEqual(new Date(w.ms).toISOString(), '2026-12-13T14:00:00.000Z');
  assert.strictEqual(p.put.find(r => r.kind === 'exercise').ex, 53);
  assert.deepStrictEqual(p.put.find(r => r.kind === 'food').n, { kcal: 380, protein: 24 });
});

t('written entries are not sent again; an edit is, and a delete removes both records', () => {
  const S = fresh();
  const e = LS.add(S, 'weight', { kg: 80, fatPct: 18 }, { at: '2026-12-13T07:00' });
  HW.done(S, HW.plan(S, TODAY).mark);
  assert.strictEqual(HW.plan(S, TODAY).put.length, 0);
  LS.update(S, e.id, { fatPct: undefined }, { now: e.mod + 1000 });
  let p = HW.plan(S, TODAY);
  assert.deepStrictEqual(p.put.map(r => r.kind), ['weight']);
  assert.deepStrictEqual(p.del, [{ id: e.id + '-fat', kind: 'fat' }]);
  HW.done(S, p.mark);
  LS.remove(S, e.id, { now: e.mod + 5000 });
  p = HW.plan(S, TODAY);
  assert.deepStrictEqual(p.del.map(x => x.kind).sort(), ['fat', 'weight']);
  HW.done(S, p.mark);
  assert.strictEqual(S.hcw.done[e.id], undefined);
});

t('what came from Health Connect, before the start date, or with no length is not written', () => {
  const S = fresh();
  LS.add(S, 'cardio', { activity: 'Run', min: 20 }, { at: '2026-12-13T07:00', src: 'hc' });
  LS.add(S, 'water', { ml: 300 }, { at: '2026-11-20T09:00' });
  LS.add(S, 'workout', { name: 'Yard work' }, { at: '2026-12-13T10:00' });
  assert.strictEqual(HW.plan(S, TODAY).put.length, 0);
});

t('exercise names map to Health Connect types', () => {
  assert.strictEqual(HW.exType({ type: 'cardio', activity: 'Stair climber' }), 59);
  assert.strictEqual(HW.exType({ type: 'strength', exercise: 'Squat' }), 45);
  assert.strictEqual(HW.exType({ type: 'cardio', activity: 'Morning run' }), 33);
  assert.strictEqual(HW.exType({ type: 'workout', name: 'Pickleball' }), 58);
});

t('the 300-record boundary never splits weight and fat', () => {
  const S=fresh(), at='2026-12-13T09:00';
  for(let i=0;i<299;i++) LS.add(S,'water',{ml:200},{at});
  const w=LS.add(S,'weight',{kg:70,fatPct:20},{at});
  const first=HW.plan(S,TODAY,300);
  assert.strictEqual(first.put.length,299);
  assert.ok(first.more && !(w.id in first.mark));
  HW.done(S,HW.confirmed(first));
  const second=HW.plan(S,TODAY,300);
  assert.deepStrictEqual(second.put.map(x=>x.kind),['weight','fat']);
  assert.deepStrictEqual(HW.confirmed(second,['fat']),{});
  HW.done(S,HW.confirmed(second));
  LS.remove(S,w.id);
  const deleted=HW.plan(S,TODAY,300);
  assert.strictEqual(deleted.del.length,2);
  assert.deepStrictEqual(HW.confirmed(deleted,['fat']),{});
  assert.strictEqual(HW.confirmed(deleted)[w.id],null);
});
t('denied writes do not block subsequent types or requeue completed deletes', () => {
  const S=fresh(), at='2026-12-13T09:00';
  const w=LS.add(S,'water',{ml:200},{at});
  const f=LS.add(S,'food',{name:'Pear',kcal:50},{at});
  const first=HW.plan(S,TODAY,1);
  assert.deepStrictEqual(HW.confirmed(first,['water']),{});
  assert.strictEqual(HW.plan(S,TODAY,1,['water']).put[0].id,f.id);
  HW.done(S,HW.plan(S,TODAY).mark);
  LS.update(S,f.id,{kcal:undefined},{now:f.mod+1});
  const edit=HW.plan(S,TODAY);
  assert.deepStrictEqual(edit.del,[{id:f.id,kind:'food'}]);
  HW.done(S,HW.confirmed(edit));
  assert.deepStrictEqual(HW.plan(S,TODAY).del,[]);
});

/* ---------- what the ring measured, day by day ---------- */
const HC = require('../assets/web/js/hc.js');
const RING = 'com.' + 'ouraring.' + 'oura', NOW = new Date(2026, 11, 14, 15, 0).getTime(), DAY = '2026-12-13';
const ALL = ['weight', 'fat', 'water', 'food', 'exercise', 'distance', 'sleep', 'hr', 'rhr', 'hrv', 'resp', 'spo2', 'temp', 'steps', 'active', 'bp', 'vo2'];
const READ = ['SLEEP', 'HEART_RATE', 'HEART_RATE_VARIABILITY', 'RESTING_HEART_RATE', 'STEPS', 'ACTIVE_CALORIES_BURNED', 'RESPIRATORY_RATE', 'OXYGEN_SATURATION', 'EXERCISE', 'SKIN_TEMPERATURE'].map(x => 'READ_' + x);
function raw(o = {}) { return { ok: true, from: NOW - 366 * 10 * 864e5, status: { granted: READ, history: true }, ...o }; }
function ctx(o = {}) { return { today: TODAY, now: NOW, kinds: ALL, seen: HW.seen(raw(), TODAY), all: true, ...o }; }
function night(o = {}) {
  return { src: 'ring', bedStart: '2026-12-12T22:30:00-07:00', bedEnd: '2026-12-13T06:30:00-07:00', timeInBed: 28800, total: 25200, deep: 3600, rem: 5400, light: 16200, sleepSource: 'ring',
    hrv: 48, hrvSource: 'ring', hrLow: 51, hrAvg: 57, hrSource: 'ring', hrNight: [[0, 60], [200, 58], [400, 52], [600, 53], [800, 55], [1000, 59]], resp: 14.2, respSource: 'ring',
    spo2: 95.5, spo2Source: 'ring', tempC: 35.6, tempDev: 0.2, tempDevSource: 'ring', activeCal: 412, activeCalSource: 'ring', steps: 8000, stepsSource: 'com.fit', stepsSrc: 'hc',
    hrDay: [[600, 72, 30, 12, 12], [605, 75, 0, 20, 12]], naps: [{ start: '2026-12-13T14:00', end: '2026-12-13T14:30', min: 30, src: 'ring' }], ...o };
}
function kindsOf(p) { return p.put.map(r => r.kind).sort(); }
function send(S, c) { const p = HW.plan(S, TODAY, Infinity, [], c); HW.done(S, HW.confirmed(p), HW.confirmedDays(p)); return p; }

t('a ring day goes out as sleep, nap, heart, HRV, breathing, oxygen, temperature and calories, but not steps from another app', () => {
  const S = fresh(); delete S.hcw.since; S.days[DAY] = night();
  const p = send(S, ctx());
  assert.deepStrictEqual(kindsOf(p), ['active', 'hr', 'hr', 'hrv', 'resp', 'rhr', 'sleep', 'sleep', 'spo2', 'temp']);
  const by = k => p.put.find(r => r.kind === k);
  assert.strictEqual(by('rhr').v, 52);
  assert.strictEqual(by('hrv').ms, Date.parse('2026-12-13T06:30:00-07:00'));
  assert.deepStrictEqual([by('active').ms, by('active').end], [new Date(2026, 11, 13).getTime(), new Date(2026, 11, 14).getTime()]);
  assert.ok(p.put.every(r => r.ring === 1 && r.ms <= (r.end || NOW) && (r.end || 0) <= NOW && r.id.startsWith('day-')));
  assert.strictEqual(new Set(p.put.map(r => r.id)).size, p.put.length);
  assert.strictEqual(HW.plan(S, TODAY, Infinity, [], ctx({ now: NOW + 5e6 })).put.length, 0);
});

t('stage times are used when the ring sent them, and never made up when it did not', () => {
  const S = fresh(); S.days[DAY] = night({ hyp: 'a10l40d50r60' });
  let s = send(S, ctx()).put.find(r => r.kind === 'sleep' && !r.title);
  assert.deepStrictEqual(s.stages.map(x => x[2]), [1, 4, 5, 6]);
  assert.strictEqual(s.stages[0][0], s.ms); assert.strictEqual(s.stages[3][1], s.end);
  const T = fresh(); T.days[DAY] = night({ latency: 600, wakes: [{ at: '2026-12-13T02:00', min: 10 }] });
  s = send(T, ctx()).put.find(r => r.kind === 'sleep' && !r.title);
  assert.deepStrictEqual(s.stages.map(x => x[2]), [1, 2, 1, 2]);
  assert.ok(/deep 1 h 0 min, REM 1 h 30 min/.test(s.notes));
  const U = fresh(); U.days[DAY] = night({ sleepEstimated: true });
  assert.deepStrictEqual(send(U, ctx()).put.find(r => r.kind === 'sleep' && !r.title).stages, []);
});

t('a part another app already has is left to it, and taken back out if it turns up later', () => {
  const S = fresh(); S.days[DAY] = night();
  const c = ctx({ seen: HW.seen(raw({ sleep: [{ d: DAY, o: RING }], activeCal: { [DAY]: { 'com.fit': [90, 3] } }, hr: { [DAY]: { 'com.fit': [140, 2] } } }), TODAY) });
  const p = send(S, c), k = kindsOf(p);
  assert.ok(!k.includes('sleep') && !k.includes('active') && k.includes('hrv'));
  assert.strictEqual(k.filter(x => x === 'hr').length, 1, 'more samples than the other app has still go');
  const T = fresh(); T.days[DAY] = night(); send(T, ctx());
  const q = send(T, c);
  assert.deepStrictEqual(q.del.map(x => x.id).sort(), ['day-' + DAY + '-a0', 'day-' + DAY + '-hd0', 'day-' + DAY + '-n0', 'day-' + DAY + '-s0']);
  assert.strictEqual(HW.plan(T, TODAY, Infinity, [], c).del.length, 0);
});

t('Lumen reading its own records changes nothing', () => {
  const own = { sleep: [{ d: DAY, s: 1e12, e: 1e12 + 3e7, off: 0, o: HW.OWN, stages: 0 }], hrvN: { [DAY]: { [HW.OWN]: [48, 1] } }, activeCal: { [DAY]: { [HW.OWN]: [412, 1] } }, steps: { [DAY]: { [HW.OWN]: [500, 1], 'com.fit': [700, 2] } },
    ex: [{ d: DAY, s: 1e12, min: 30, type: 53, o: HW.OWN }] };
  const b = HC.build(own);
  assert.deepStrictEqual(Object.keys(b.days), [DAY]); assert.strictEqual(b.days[DAY].steps, 700); assert.strictEqual(b.workouts, 0);
  assert.strictEqual(b.days[DAY].hrv, undefined); assert.strictEqual(b.days[DAY].activeCal, undefined);
  const seen = HW.seen(raw(own), TODAY);
  assert.deepStrictEqual([seen.by.sleep, seen.by.hrv, seen.by.active, seen.ex], [{}, {}, {}, []]);
});

t('nothing measured goes out before other apps were looked at, and values from Health Connect never do', () => {
  const S = fresh(); S.days[DAY] = night(); S.days['2025-01-05'] = night({ bedStart: '2025-01-04T22:30:00-07:00', bedEnd: '2025-01-05T06:30:00-07:00', naps: [] });
  let p = HW.plan(S, TODAY, Infinity, [], ctx({ seen: null }));
  assert.strictEqual(p.put.length, 0); assert.strictEqual(p.needs, '2025-01-05');
  p = HW.plan(S, TODAY, Infinity, [], ctx({ seen: HW.seen(raw({ from: NOW - 7 * 864e5 }), TODAY) }));
  assert.ok(p.put.length && p.put.every(r => r.day === DAY)); assert.strictEqual(p.needs, '2025-01-05');
  const T = fresh(), n = night(); Object.keys(n).forEach(k => { if (/Source$/.test(k)) n[k] = 'com.fit'; }); n.src = 'hc'; delete n.hrDay; delete n.naps; T.days[DAY] = n;
  assert.strictEqual(HW.plan(T, TODAY, Infinity, [], ctx()).put.length, 0);
});

t('where other apps can not be seen, only what the ring itself sent goes out', () => {
  const c = () => ctx({ seen: HW.seen(raw({ status: { granted: READ, history: false } }), TODAY) }), old = '2026-10-05', o = { bedStart: '2026-10-04T22:30:00-06:00', bedEnd: '2026-10-05T06:30:00-06:00', naps: [], hrDay: undefined, hrNight: undefined };
  const S = fresh(); S.days[old] = night({ ...o, sleepSource: 'export' });
  assert.ok(!kindsOf(send(S, c())).includes('sleep'));
  assert.strictEqual(HW.plan(S, TODAY, Infinity, [], ctx({ seen: null })).needs, null, 'and is not asked about again');
  assert.ok(kindsOf(send(S, ctx({ again: true }))).includes('sleep'), 'until access to past data comes');
});

t('today keeps up through the day, and daytime heart rate stays once Lumen drops its own copy', () => {
  const S = fresh(); S.days[TODAY] = { src: 'ring', activeCal: 100, activeCalSource: 'ring' }; S.days[DAY] = night();
  const a = send(S, ctx()).put.find(r => r.day === TODAY); assert.strictEqual(a.end, NOW);
  S.days[TODAY].activeCal = 180; assert.strictEqual(send(S, ctx()).put[0].v, 180);
  const later = '2027-01-10', c = ctx({ today: later, now: new Date(2027, 0, 10, 9).getTime() });
  delete S.days[DAY].hrDay;
  const p = HW.plan(S, later, Infinity, [], c);
  assert.strictEqual(p.del.length, 0); assert.strictEqual(p.put.length, 1); assert.strictEqual(p.put[0].end, new Date(2026, 11, 15).getTime());
});

t('a workout another app has is left to it; its calories go only when the day has no total', () => {
  const S = fresh(); delete S.hcw.since;
  const w = LS.add(S, 'workout', { name: 'Row', min: 40, kcal: 300 }, { at: DAY + 'T10:00' }), r = LS.add(S, 'cardio', { activity: 'Run', min: 30, km: 5 }, { at: DAY + 'T17:00' });
  const s = new Date(2026, 11, 13, 17, 3).getTime(), c = ctx({ seen: HW.seen(raw({ ex: [{ s, min: 29, o: 'com.garmin' }] }), TODAY) });
  let p = send(S, c);
  assert.deepStrictEqual(kindsOf(p), ['active', 'exercise']); assert.strictEqual(p.put[0].id, w.id);
  assert.strictEqual(HW.plan(S, TODAY, Infinity, [], c).put.length, 0);
  p = send(S, ctx()); assert.deepStrictEqual(kindsOf(p), ['distance', 'exercise'], 'the other copy is gone, so Lumen sends its own');
  p = send(S, c); assert.deepStrictEqual(p.del.map(x => x.id).sort(), [r.id, r.id + '-km']);
  S.days[DAY] = { src: 'ring', activeCal: 500, activeCalSource: 'ring' };
  p = send(S, c); assert.deepStrictEqual([p.put.map(x => x.v), p.del.map(x => x.id)], [[500], ['day-' + DAY + '-c0']]);
});

t('blood pressure pairs up, VO2 max and caffeine go out, other lab numbers do not', () => {
  const S = fresh(), at = DAY + 'T08:00';
  const hi = LS.add(S, 'metric', { name: 'Systolic BP', value: 118, unit: 'mmHg' }, { at }), lo = LS.add(S, 'metric', { name: 'Diastolic BP', value: 76, unit: 'mmHg' }, { at: DAY + 'T08:02' });
  LS.add(S, 'metric', { name: 'LDL cholesterol', value: 90, unit: 'mg/dL' }, { at }); LS.add(S, 'metric', { name: 'VO₂ max · measured', value: 47, unit: 'mL/kg/min' }, { at });
  LS.add(S, 'caffeine', { name: 'Coffee', mg: 95 }, { at }); LS.add(S, 'caffeine', { name: 'Cola', mg: 30, food: 'x' }, { at }); LS.add(S, 'supplement', { name: 'Zinc' }, { at });
  let p = send(S, ctx()); assert.deepStrictEqual(kindsOf(p), ['bp', 'food', 'vo2']);
  LS.update(S, lo.id, { value: 80 }, { now: lo.mod + 5000 }); p = send(S, ctx()); assert.strictEqual(p.put[0].dia, 80);
  LS.remove(S, lo.id); p = send(S, ctx()); assert.ok(p.del.length && p.del.every(x => x.id === hi.id));
});

t('an update sends the whole past once, and distance that is not allowed holds nothing up', () => {
  const S = fresh(), e = LS.add(S, 'cardio', { activity: 'Walk', min: 30, km: 2 }, { at: '2026-03-01T09:00' }); S.hcw.since = '2026-11-14'; S.hcw.done[e.id] = e.mod;
  assert.ok(HW.upgrade(S)); assert.ok(!HW.upgrade(S));
  const p = HW.plan(S, TODAY, Infinity, [], ctx()); assert.deepStrictEqual(kindsOf(p), ['distance', 'exercise']);
  assert.strictEqual(HW.confirmed(p, ['distance'])[e.id], e.mod);
});

t('a long history goes out in pieces and then settles', () => {
  const S = fresh(); delete S.hcw.since;
  for (let i = 1; i < 400; i++) { const d = new Date(Date.parse(TODAY) - i * 864e5).toISOString().slice(0, 10), y = new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10); S.days[d] = night({ bedStart: y + 'T22:30:00-07:00', bedEnd: d + 'T06:30:00-07:00', naps: [], hrDay: undefined }); }
  let n = 0, sent = 0, p; do { p = HW.plan(S, TODAY, 300, [], ctx()); assert.ok(p.put.length <= 300); sent += p.put.length; HW.done(S, p.mark, p.days); n++; } while (p.put.length && n < 50);
  assert.strictEqual(sent, 399 * 8); assert.ok(n < 15);
});
console.log(n + ' Health Connect write checks passed');

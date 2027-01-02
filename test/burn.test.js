/* Active calories for logged workouts the ring's motion misses (burn.js). */
'use strict';
const assert = require('assert');
const B = require('../assets/web/js/burn.js');
let n = 0; function t(name, f) { f(); n++; console.log('  ok ' + name); }
const D = '2026-12-11';
const base = { kg: 80, rest: 60, max: 180, vo2: 45, session: null };
const day = (burn5, ring) => ({ [D]: { activeCalRing: ring === undefined ? 300 : ring, activeCal: ring === undefined ? 300 : ring, activeCalSource: 'ring', burn5: burn5 || [] } });
const S = (log, days) => ({ log, days: days || day() });
const run = (s, ctx) => { B.run(s, Object.assign({}, base, ctx), D); return s.days[D]; };
const cardio = (activity, at, min, x) => Object.assign({ id: activity + at, type: 'cardio', at: D + 'T' + at, activity, min }, x);
// ring calories spread evenly over a stretch
const five = (from, min, kcal) => Array.from({ length: min / 5 }, (_, i) => [from + i * 5, kcal * 5 / min]);

t('stair machine with still hands: the workout is added', () => {
  const r = run(S([cardio('StairMaster', '18:00', 30, { effort: 6 })]));
  assert.strictEqual(r.activeCal, 300 + Math.round(7 * 80 * 0.5)); // 8 MET net of rest
  assert.strictEqual(r.activeCalLogged, 280);
});
t('what the ring already saw is not added again', () => {
  const r = run(S([cardio('Cycle', '18:00', 30, { effort: 6 })], day(five(1080, 30, 100))));
  assert.strictEqual(r.activeCalLogged, Math.round(5.8 * 80 * 0.5) - 100);
});
t('a time that was the end of the workout still finds what the ring saw', () => {
  const r = run(S([cardio('Cycle', '18:30', 30, { effort: 6 })], day(five(1080, 30, 100))));
  assert.strictEqual(r.activeCalLogged, Math.round(5.8 * 80 * 0.5) - 100);
});
t('a walk the ring saw keeps the ring\'s figure; hands on a treadmill rail do not', () => {
  assert.strictEqual(run(S([cardio('Walk', '18:00', 30)], day(five(1080, 30, 70)))).activeCalLogged, undefined);
  assert.ok(run(S([cardio('Treadmill', '18:00', 30)])).activeCalLogged > 80);
  assert.strictEqual(run(S([cardio('Walk', '18:00', 30, { src: 'ring' })])).activeCalLogged, undefined);
});
t('heart rate wins over the kind of workout, and needs half the session', () => {
  const rec = { at: D + 'T18:00', min: 30, bins: { 135: 1700 } }; // beats 135 to 139, so 137 bpm: 64.2% of reserve
  const want = Math.round((137 - 60) / 120 * 41.5 * 80 / 1000 * 5 * 30);
  assert.strictEqual(run(S([cardio('StairMaster', '18:00', 30)]), { session: () => ({ rec }) }).activeCalLogged, want);
  const thin = { at: D + 'T18:00', min: 30, bins: { 135: 600 } };
  assert.strictEqual(run(S([cardio('StairMaster', '18:00', 30)]), { session: () => ({ rec: thin }) }).activeCalLogged, 280);
  assert.strictEqual(run(S([cardio('StairMaster', '18:00', 30)]), { session: () => ({ rec }), vo2: null }).activeCalLogged, 280);
});
t('nobody is credited more than their own ceiling', () => {
  const r = run(S([cardio('Run', '18:00', 30, { effort: 10 })]), { vo2: 28 });
  assert.strictEqual(r.activeCalLogged, Math.round((28 / 3.5 * 0.85 - 1) * 80 * 0.5));
});
t('lifting: sets close together are one session at about 3 minutes a set', () => {
  const lift = (at, sets) => ({ id: at, type: 'strength', at: D + 'T' + at, sets: Array(sets).fill({ reps: 8 }), effort: 6 });
  assert.strictEqual(run(S([lift('18:00', 5), lift('18:15', 5)])).activeCalLogged, Math.round(2.5 * 80 * 0.5));
});
t('the same half hour logged twice counts once', () => {
  const r = run(S([cardio('StairMaster', '18:00', 30), { id: 'w', type: 'workout', at: D + 'T18:00', name: 'Gym', min: 30 }]));
  assert.strictEqual(r.activeCalLogged, 280);
});
t('deleting the workout takes its calories back out, and running twice changes nothing', () => {
  const s = S([cardio('StairMaster', '18:00', 30)]);
  run(s); assert.strictEqual(B.run(s, base, D), 0); assert.strictEqual(s.days[D].activeCal, 580);
  s.log[0].del = 1; assert.strictEqual(run(s).activeCal, 300); assert.strictEqual(s.days[D].activeCalLogged, undefined);
});
t('another app\'s day total is left alone, and old 5-minute calories are dropped', () => {
  const s = S([cardio('StairMaster', '18:00', 30)]); s.days[D].activeCalSource = 'com.app'; assert.strictEqual(run(s).activeCal, 300);
  const o = { log: [], days: { '2026-11-01': { activeCalRing: 9, activeCal: 9, activeCalSource: 'ring', burn5: [[0, 9]] } } };
  B.run(o, base, D); assert.strictEqual(o.days['2026-11-01'].burn5, undefined); assert.strictEqual(o.days['2026-11-01'].activeCal, 9);
});
t('a workout across midnight finds the ring\'s calories on both days', () => {
  const s = S([cardio('Cycle', '23:45', 30, { src: 'hc' })], Object.assign(day(five(1425, 15, 50)), { '2026-12-12': { burn5: five(0, 15, 50) } }));
  assert.strictEqual(run(s).activeCalLogged, 232 - 100);
});
t('only heart rate from the ring\'s exercise measurement is used (zones.js)', () => {
  const Z = require('../assets/web/js/zones.js'), s = S([cardio('StairMaster', '18:00', 30)]);
  s.hrz = { 'lumen-1': { at: D + 'T18:00', min: 30, bins: { 60: 1700 } } }; // single beats in motion: far too low
  const ctx = { session: e => Z.sessionFor(s, e) };
  assert.strictEqual(run(s, ctx).activeCalLogged, 280);
  s.hrz['lumen-1'] = { at: D + 'T18:00', min: 30, ex: 1, bins: { 135: 1700 } };
  assert.ok(run(s, ctx).activeCalLogged > 280);
});
t('a workout whose time was corrected is compared with the ring at the new time', () => {
  const Z = require('../assets/web/js/zones.js'), s = S([cardio('StairMaster', '09:00', 30, { hr: 'lumen-1', timed: 30 })], day(five(540, 30, 10)));
  s.hrz = { 'lumen-1': { at: D + 'T18:00', min: 30, ex: 1, bins: { 135: 1700 } } };
  const ctx = { session: e => Z.sessionFor(s, e) }, seen = run(s, ctx).activeCalLogged; s.days[D].burn5 = [];
  assert.strictEqual(run(s, ctx).activeCalLogged - seen, 10); // the 10 the ring saw at nine are not counted twice
});
console.log('burn: ' + n + ' tests passed');

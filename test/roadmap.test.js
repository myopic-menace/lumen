// Lumen roadmap tests (Node). Run: TZ=America/Denver node test/roadmap.test.js
'use strict';
const assert = require('assert');
const RM = require('../assets/web/js/roadmap.js');
const LS = require('../assets/web/js/store.js');
const OP = require('../assets/web/js/optimize.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const base = { sleep: 7, reg: 50, rhr: 58, hrv: 40, steps: 6000, cardio: 60, strength: 1 };
const x = d => ({ today: d, need: 8, weightKg: 80, labs: { ApoB: { value: 95, day: '2026-07-01' }, HbA1c: { value: 5.1, day: '2026-12-01' } } });

t('day one asks for one week\'s step, not the whole phase', () => {
  const R = RM.build({ start: '2026-12-13', base }, base, x('2026-12-13'));
  assert.equal(R.phase, 0); assert.equal(R.week, 1);
  const steps = R.metrics.find(m => m.k === 'steps');
  assert.equal(steps.ideal, 12000); assert.equal(steps.target, 6000 + Math.round(6000 / 24 / 500) * 500); assert.equal(steps.phaseEnd, 7500);
  assert.equal(R.metrics.find(m => m.k === 'rhr').ideal, 52);
  assert.equal(R.metrics.find(m => m.k === 'hrv').ideal, 48, 'HRV peak is personal: 20% over baseline');
  assert.ok(R.peak >= 0 && R.peak <= 100);
});
t('phases follow the calendar and targets reach the peak at the end', () => {
  const R = RM.build({ start: '2026-01-01', base }, base, x('2026-07-01'));
  assert.equal(R.phase, 3);
  assert.equal(R.metrics.find(m => m.k === 'steps').target, 12000);
  assert.equal(R.phases[1].from, '2026-02-12');
});
t('status compares with this week\'s target', () => {
  const R = RM.build({ start: '2026-12-13', base }, Object.assign({}, base, { steps: 9000, rhr: 62 }), x('2026-12-13'));
  assert.equal(R.metrics.find(m => m.k === 'steps').status, 'on');
  assert.equal(R.metrics.find(m => m.k === 'rhr').status, 'behind');
  assert.equal(RM.behind(R)[0].status, 'behind');
});
t('labs show optimal or outside, and when a test is due', () => {
  const R = RM.build({ start: '2026-12-13', base }, base, x('2026-12-13'));
  const apob = R.labs.find(l => l.name === 'ApoB'), a1c = R.labs.find(l => l.name === 'HbA1c'), glu = R.labs.find(l => l.name === 'Fasting glucose');
  assert.equal(apob.ok, false); assert.equal(apob.due, true); assert.equal(a1c.ok, true); assert.equal(a1c.due, false); assert.equal(glu.value, null);
});
t('a measure already at its peak is held, not lowered', () => {
  const R = RM.build({ start: '2026-12-13', base: Object.assign({}, base, { steps: 14000 }) }, base, x('2026-12-13'));
  assert.equal(R.metrics.find(m => m.k === 'steps').target, 14000);
});
t('the roadmap sets the daily targets, and the day mode still scales them', () => {
  const S = LS.migrate({ days: {}, log: [], goals: { steps: 8000, cal: 400 } });
  S.roadmap = { on: true, start: '2026-12-13', daily: { steps: 6500, aerobic: 70, strength: 1, sleep: 7.5 } };
  assert.equal(OP.plan(S, '2026-12-13').steps, 6500); assert.equal(OP.plan(S, '2026-12-13').sleep, 7.5);
  S.gear = { day: '2026-12-13', mode: 'push' }; assert.equal(OP.plan(S, '2026-12-13').steps, 8100);
  S.roadmap.on = false; S.gear = null; assert.equal(OP.plan(S, '2026-12-13').steps, 8000);
});
t('bedtime spread and week keys', () => {
  assert.equal(RM.spread([1320, 1320, 1320, 1320, 1320]), 0);
  assert.equal(RM.spread([1320, 1330]), null);
  assert.equal(RM.weekOf('2026-12-13'), '2026-12-07'); assert.equal(RM.weekOf('2026-12-14'), '2026-12-14');
});
console.log(n + ' roadmap tests passed');

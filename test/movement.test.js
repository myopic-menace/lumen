// Movement: built-in splits, adaptive step goal, weekly budget, fitness trend, minimum viable day offer.
const assert = require('assert');
const MV = require('../assets/web/js/movement.js');
let pass = 0; function t(name, fn) { fn(); pass++; }
function addDays(d, n) { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
const today = '2026-12-14';

t('programs have weights and bodyweight versions of every split', () => {
  ['weights', 'bodyweight'].forEach(eq => ['push', 'pull', 'legs', 'full'].forEach(k => assert.ok(MV.PROGRAMS[eq][k].length >= 4)));
  assert.ok(MV.PROGRAMS.bodyweight.push.every(x => x.mode === 'bodyweight'));
});
t('next split is the one done longest ago', () => {
  assert.strictEqual(MV.nextSplit([]), 'push');
  const s = [{ exercise: 'Bench press', day: '2026-12-10' }, { exercise: 'Lat pulldown', day: '2026-12-11' }, { exercise: 'Back squat', day: '2026-12-12' }];
  assert.strictEqual(MV.nextSplit(s), 'push');
  assert.strictEqual(MV.nextSplit(s.concat([{ exercise: 'Push-up', day: '2026-12-13' }])), 'pull');
  assert.strictEqual(MV.lastDone(s, 'legs'), '2026-12-12');
});
t('step goal starts above recent days, climbs when met, eases when far off, stops at the cap', () => {
  const steps = v => d => d < today ? v : null;
  const a = MV.stepGoal(steps(6200), today, null, 40);
  assert.strictEqual(a.goal, 7000); assert.strictEqual(a.why, 'start');
  assert.strictEqual(MV.stepGoal(steps(7400), today, { goal: 7000, at: addDays(today, -7) }, 40).goal, 7500);
  assert.strictEqual(MV.stepGoal(steps(7400), today, { goal: 7000, at: addDays(today, -3) }, 40).why, 'hold');
  const e = MV.stepGoal(steps(4000), today, { goal: 8000, at: addDays(today, -7) }, 40);
  assert.strictEqual(e.goal, 5000); assert.strictEqual(e.why, 'ease');
  assert.strictEqual(MV.stepGoal(steps(12000), today, { goal: 10000, at: addDays(today, -7) }, 40).goal, 10000);
  assert.strictEqual(MV.stepGoal(steps(12000), today, null, 65).goal, 8000);
  assert.strictEqual(MV.stepGoal(d => null, today, null, 40).goal, null);
});
t('budget: on track, behind, met', () => {
  // Wednesday (index 2): nothing Mon or Tue, 150 a week.
  const b = MV.budget([0, 0, 0], 150);
  assert.strictEqual(b.status, 'behind'); assert.strictEqual(b.daysLeft, 5); assert.strictEqual(b.perDay, 30); assert.ok(b.realistic);
  assert.strictEqual(MV.budget([30, 20, 0], 150).status, 'on');
  assert.strictEqual(MV.budget([30], 150).status, 'on');
  assert.strictEqual(MV.budget([60, 60, 40], 150).status, 'met');
  assert.strictEqual(MV.budget([0, 0, 0, 0, 0, 0, 0], 150).realistic, false);
});
t('trend compares two weeks now with two months ago', () => {
  const pts = []; for (let i = 0; i < 90; i++) pts.push({ d: addDays(today, -89 + i), v: 45 + i * 0.05 });
  const tr = MV.trend(pts, today, 1);
  assert.strictEqual(tr.dir, 'better'); assert.ok(tr.change > 3);
  assert.strictEqual(MV.trend(pts.slice(-10), today, 1), null);
  assert.strictEqual(MV.trend(pts.map(p => ({ d: p.d, v: 60 })), today, -1).dir, 'flat');
});
t('minimum viable day offer', () => {
  assert.strictEqual(MV.mvdReason({ readiness: 80, sleepSec: 7 * 3600 }), null);
  assert.strictEqual(MV.mvdReason({ readiness: 39 }).k, 'ready');
  assert.strictEqual(MV.mvdReason({ readiness: require('../assets/web/js/score.js').READY.low }), null);
  assert.strictEqual(MV.mvdReason({ readiness: 70, sleepSec: 5 * 3600 }).k, 'sleep');
  assert.strictEqual(MV.mvdReason({ readiness: 70, illness: true }).k, 'ill');
  assert.strictEqual(MV.mvdReason({ readiness: null, energy: 1 }).k, 'energy');
});
console.log('movement tests: ' + pass + ' passed');

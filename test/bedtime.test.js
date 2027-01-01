// Lumen ideal bedtime, supplement timing and day-mode targets (Node). Run: TZ=America/Denver node test/bedtime.test.js
'use strict';
const assert = require('assert');
const QZ = require('../assets/web/js/quiz.js');
const BD = require('../assets/web/js/bedtime.js');
const LS = require('../assets/web/js/store.js');
const OP = require('../assets/web/js/optimize.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function addDays(day, k) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); }
const wind = { bed: 1370, wake: 400, need: 8 * 3600, eff: 0.9, target: 1360, fromRing: true };

// 40 nights: bed between 10:00 and 10:30 PM scores 90, 11:00 to 11:30 scores 80, after midnight 70.
function nights() {
  const days = {}, score = {};
  for (let i = 0; i < 40; i++) {
    const d = addDays('2026-12-13', -i), prev = addDays(d, -1), slot = i % 3;
    const hh = slot === 0 ? '22:10' : slot === 1 ? '23:10' : '00:20', day = slot === 2 ? d : prev;
    days[d] = { bedStart: day + 'T' + hh + ':00-07:00', total: 7.5 * 3600, hrv: slot === 0 ? 50 : slot === 1 ? 45 : 38 };
    score[d] = slot === 0 ? 90 : slot === 1 ? 80 : 70;
  }
  return { days, score: d => score[d] ?? null };
}
t('the window is the half hour with the best nights, near the usual bedtime', () => {
  const { days, score } = nights(), b = BD.ideal(days, '2026-12-13', score, wind);
  assert.equal(b.from, 'nights'); assert.equal(b.start, 22 * 60); assert.equal(b.end, 22 * 60 + 30); assert.equal(b.target, 22 * 60 + 15);
  assert.ok(b.late && b.late.score > 0 && b.late.hrv > 0, 'later nights are reported as lower');
});
t('too few nights falls back to the wind-down target', () => {
  const { days, score } = nights(), few = {}; Object.keys(days).slice(0, 6).forEach(d => few[d] = days[d]);
  const b = BD.ideal(few, '2026-12-13', score, wind);
  assert.equal(b.from, 'need'); assert.equal(b.target, 1360);
});
t('a window more than an hour from the usual bedtime is never picked', () => {
  const days = {}, s = {};
  for (let i = 0; i < 30; i++) { const d = addDays('2026-12-13', -i), early = i < 4; days[d] = { bedStart: addDays(d, -1) + (early ? 'T20:00:00' : 'T23:00:00'), total: 7 * 3600 }; s[d] = early ? 99 : 80; }
  const b = BD.ideal(days, '2026-12-13', d => s[d], wind);
  assert.ok(b.target >= 22 * 60, 'stays near 11 PM, not 8 PM');
});
t('a bedtime that leaves too little for the sleep goal never wins, however well it scored', () => {
  const days = {}, s = {};
  for (let i = 0; i < 40; i++) { const d = addDays('2026-12-13', -i), late = i % 2; days[d] = { bedStart: addDays(d, -1) + (late ? 'T22:40:00' : 'T21:40:00'), total: 7.5 * 3600 }; s[d] = late ? 88 : 80; }
  const W = { bed: 1330, wake: 420, early: 400, need: 7.75 * 3600, goal: 7.75 * 3600, eff: 0.9, target: 1330, fromRing: true }, b = BD.ideal(days, '2026-12-13', d => s[d], W);
  assert.equal(b.from, 'nights'); assert.equal(b.start, 21 * 60 + 30, 'the earlier half hour'); assert.equal(b.short.t, 22 * 60 + 30, 'and the late one is kept for the why');
  assert.equal(BD.ideal(days, '2026-12-13', d => s[d], { ...W, goal: 0, need: 7 * 3600, early: 420 }).start, 22 * 60 + 30, 'without a goal it only has to be enough sleep');
  // Nothing he does now is early enough: aim for the goal, but never more than an hour earlier.
  const far = BD.ideal(days, '2026-12-13', d => s[d], { ...W, early: 330 });
  assert.equal(far.from, 'need'); assert.ok(far.short); assert.ok(far.target >= far.usual - 60 && far.target < far.usual);
});
t('the nudge counts back from the goal the rest of the app shows, and from the earlier of two wake times', () => {
  const S = { days: {}, log: [], goals: { sleep: 7.75 } };
  for (let i = 0; i < 28; i++) { const d = addDays('2026-12-13', -i), w = new Date(d + 'T12:00:00Z').getUTCDay(), off = w === 0 || w === 6; S.days[d] = { bedStart: addDays(d, -1) + 'T22:00:00', bedEnd: d + (off ? 'T08:30:00' : 'T06:30:00'), total: 8.5 * 3600, efficiency: 90 }; }
  const w = QZ.windDown(S, '2026-12-11', true); // Friday: tomorrow is a day off
  assert.equal(w.need, 7.75 * 3600); assert.equal(w.goal, 7.75 * 3600); assert.equal(w.wake, 510); assert.equal(w.early, 390);
  S.roadmap = { on: true, start: '2026-12-07', daily: { sleep: 8 } }; assert.equal(QZ.windDown(S, '2026-12-11', true).goal, 8 * 3600, 'this week\'s step on the roadmap comes first');
});
t('supplement suggestions by name, medications untouched', () => {
  assert.equal(BD.suggest({ name: 'Magnesium glycinate' }).tod, 'bedtime');
  assert.equal(BD.suggest({ name: 'Magnesium glycinate' }).lead, 60);
  assert.equal(BD.suggest({ name: 'Melatonin' }).lead, 30);
  assert.equal(BD.suggest({ name: 'Vitamin D3' }).tod, 'morning');
  assert.equal(BD.suggest({ name: 'Creatine' }).tod, 'anytime');
  assert.equal(BD.suggest({ name: 'Melatonin', med: true }), null);
  assert.equal(BD.suggest({ name: 'Something else' }), null);
  assert.ok(BD.follows({ tod: 'bedtime', lead: 60 }, BD.suggest({ name: 'magnesium' })));
  assert.ok(!BD.follows({ tod: 'bedtime' }, BD.suggest({ name: 'magnesium' })));
});
t('tonight\'s plan is in time order and doses follow the bedtime', () => {
  const rows = BD.plan({ target: 22 * 60 + 30 }, [{ id: 'm', name: 'Magnesium', lead: 60 }, { id: 'x', name: 'Melatonin' }], 45);
  assert.deepEqual(rows.map(r => r.kind), ['caffeine', 'meal', 'supp', 'wind', 'supp', 'bed']);
  assert.equal(rows[2].at, 21 * 60 + 30); assert.equal(rows[4].at, 22 * 60);
  assert.equal(BD.doseAt(1350, {}), 1320);
});
t('the day mode scales the movement target', () => {
  const S = LS.migrate({ days: {}, log: [], goals: { steps: 8000, cal: 400 } });
  assert.equal(OP.plan(S, '2026-12-13').steps, 8000);
  S.gear = { day: '2026-12-13', mode: 'push' }; assert.equal(OP.plan(S, '2026-12-13').steps, 10000); assert.equal(OP.plan(S, '2026-12-13').mode, 'push');
  S.gear = { day: '2026-12-13', mode: 'mvd' }; assert.equal(OP.plan(S, '2026-12-13').steps, 4800);
  assert.equal(OP.plan(S, '2026-12-14').steps, 8000, 'the mode lasts one day');
  S.restDays = { '2026-12-13': true }; assert.equal(OP.plan(S, '2026-12-13').mode, 'rest');
});
console.log(n + ' bedtime and day-mode tests passed');

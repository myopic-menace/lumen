// Jan 2027: the appointment summary as a doctor reads it, and the week's numbers agreeing on Movement.
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert'), P = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), BP = require('../assets/web/js/bp.js'), SC = require('../assets/web/js/score.js'), app = P.app || P, T = '2026-12-31';
const at = (d, t) => ({ clock: { now: new Date(d + 'T' + t + ':00').getTime() } });
const S = LS.migrate({ days: {} }), m = (name, value, unit, d) => LS.add(S, 'metric', { name, value, unit }, { at: d + 'T09:00' });
['ApoB', 'LDL-C', 'HDL-C', 'Triglycerides', 'HbA1c', 'Fasting glucose', 'TSH', 'Ferritin', 'Hemoglobin', 'ALT'].forEach((n, i) => m(n, 50 + i, 'mg/dL', '2026-12-03')); m('Leg press · 8 reps', 90, 'lb', '2026-12-20');
[[118, 76], [124, 80]].forEach((b, i) => BP.add(S, { sys: b[0], dia: b[1] }, { at: SC.addDays(T, -i) + 'T08:00' }));
const old = LS.saveItem(S, 'supplement', { name: 'Magnesium', dose: 1, unit: 'capsule' }), fresh = LS.saveItem(S, 'supplement', { name: 'Creatine', dose: 5, unit: 'g' });
for (let i = 0; i < 40; i += 2) LS.add(S, 'supplement', { name: 'Magnesium', item: old.id, dose: 1, unit: 'capsule' }, { at: SC.addDays(T, -i) + 'T21:00' });
for (let i = 0; i < 4; i++) LS.add(S, 'supplement', { name: 'Creatine', item: fresh.id, dose: 5, unit: 'g' }, { at: SC.addDays(T, -i) + 'T09:00' });
let a = app(S, at(T, '23:00')); a.tab('log'); a.click('fopen', 'care'); a.click('fkgo', 'visit'); const x = a.text();
assert.match(x, /Blood pressure at home: 121 over 78, average of 2 readings/); assert.match(x, /Magnesium[^.]*\. Logged on 15 of the last 30 days/); assert.match(x, /Creatine[^.]*\. Logged on 4 days since Dec 28/);
assert.doesNotMatch(x, /Taken \d|Leg press|Systolic/); for (const n of ['ApoB', 'ALT', 'TSH']) assert.ok(x.includes(n + ': '), 'the whole report: ' + n); assert.deepEqual(a.errors, []);

// "Cardio this week 150 of 200" and "add 60 minutes" can't stand side by side; on Sunday evening it is next week's.
const gym = (T2, t) => { const q = LS.migrate({ days: {} }); for (let i = 0; i < 20; i++) { const d = SC.addDays(T2, -i); q.days[d] = { src: 'ring', steps: 6000, stepsSource: 'phone', activeCal: 300, total: 27000, timeInBed: 28500, efficiency: 95, hrAvg: 54, hrv: 50 }; LS.add(q, 'cardio', { activity: 'Cycling', min: 20 }, { at: d + 'T08:00' }); LS.add(q, 'workout', { name: 'Strength training', min: 30 }, { at: d + 'T10:00' }); } const b = app(q, at(T2, t)); b.tab('trends'); b.click('vtab', 'help'); b.week = q; return b; };
a = gym(T, '12:00'); const said = +(/Add about (\d+) minutes of cardio this week/.exec(a.text()) || [])[1]; assert.ok(said, a.text()); a.click('vtab', 'targets'); const wk = /Cardio (\d+) of (\d+) min/.exec(a.text()); assert.ok(wk, a.text());
assert.equal(said, Math.min(60, Math.ceil((wk[2] - wk[1]) / 10) * 10)); a = gym('2026-12-27', '20:00'); assert.match(a.text(), /minutes of cardio next week/); assert.deepEqual(a.errors, []);
console.log('visitsum: ok');

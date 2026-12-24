/* GLP-1 log (glp.js, 0.87): doses as typed, the next dose from your own schedule, and which days after a dose symptoms
   come. Lumen never suggests a dose. Synthetic entries only. */
'use strict';
const assert = require('assert');
const GL = require('../assets/web/js/glp.js');
let n = 0, id = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function add(d, k) { return new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10); }
const dose = (d, v, site) => ({ id: 'g' + id++, type: 'glp', day: d, at: d + 'T09:00', dose: v, site });
const sym = (d, s) => ({ id: 'g' + id++, type: 'glp', day: d, at: d + 'T20:00', symptoms: s });

t('settings default to weekly and the name GLP-1', () => {
  assert.deepStrictEqual(GL.settings({}), { on: false, name: 'GLP-1', dose: '', every: 7 });
  assert.strictEqual(GL.settings({ glp: { on: true, every: 14, dose: '5 mg' } }).every, 14);
});
t('the next dose counts from the last one you logged', () => {
  const log = [dose('2026-12-10', '5 mg'), dose('2026-12-17', '5 mg', 'belly-left')];
  const nx = GL.next({ glp: { on: true } }, log, '2026-12-20');
  assert.strictEqual(nx.day, '2026-12-24'); assert.strictEqual(nx.inDays, 4); assert.strictEqual(nx.last.site, 'belly-left');
  assert.strictEqual(GL.next({}, [], '2026-12-20'), null);
  assert.strictEqual(GL.next({}, log, '2026-12-26').inDays, -2);
});
t('the dose in use and since when', () => {
  const log = [dose('2026-11-19', '2.5 mg'), dose('2026-11-26', '5 mg'), dose('2026-12-03', '5 mg'), dose('2026-12-10', '5 mg')];
  assert.deepStrictEqual(GL.doseSince(log, '2026-12-20'), { dose: '5 mg', since: '2026-11-26' });
});
t('symptoms by day after a dose, and the peak once it repeats', () => {
  const log = [];
  ['2026-11-26', '2026-12-03', '2026-12-10', '2026-12-17'].forEach(d => { log.push(dose(d, '5 mg')); log.push(sym(add(d, 1), ['Nausea'])); log.push(sym(add(d, 2), ['Less appetite'])); });
  log.push(sym('2026-12-19', ['Fatigue']));
  const a = GL.afterDose(log, '2026-12-20', 8);
  assert.strictEqual(a.rows[0].name, 'Less appetite'); assert.deepStrictEqual(a.rows.find(r => r.name === 'Nausea').counts, [0, 4, 0, 0, 0, 0, 0]);
  assert.strictEqual(a.peak.name, 'Less appetite'); assert.strictEqual(a.peak.day, 2);
  assert.strictEqual(GL.afterDose([], '2026-12-20'), null);
});
t('deleted entries do not count', () => {
  const log = [Object.assign(dose('2026-12-17', '5 mg'), { del: true })];
  assert.strictEqual(GL.doses(log).length, 0);
});
t('dose reminders: off until asked for, then every dose day, counted from the last dose', () => {
  const log = [dose('2026-12-17', '5 mg')], on = { glp: { on: true, remind: true } };
  assert.deepStrictEqual(GL.dueDays({ glp: { on: true } }, log, '2026-12-20', 28), []);
  assert.deepStrictEqual(GL.dueDays(on, log, '2026-12-20', 28), ['2026-12-24', '2026-12-31', '2027-01-07', '2027-01-14']);
  assert.deepStrictEqual(GL.dueDays(on, log.concat(dose('2026-12-23', '5 mg')), '2026-12-23', 28).slice(0, 2), ['2026-12-30', '2027-01-06']);
  assert.deepStrictEqual(GL.dueDays(on, log, '2026-12-26', 14), ['2026-12-31', '2027-01-07']); // a day that passed is not nagged about
  assert.deepStrictEqual(GL.dueDays(on, [], '2026-12-26', 14), []);
  assert.deepStrictEqual(GL.dueDays({ glp: { on: false, remind: true } }, log, '2026-12-20', 28), []);
  assert.strictEqual(GL.dueDays({ glp: { on: true, remind: true, every: 1 } }, log, '2026-12-20', 5).length, 5);
  assert.strictEqual(GL.remindAt({ glp: { remindAt: '18:30' } }), '18:30'); assert.strictEqual(GL.remindAt({ glp: { remindAt: 'x' } }), '09:00');
});
console.log(n + ' GLP-1 tests passed');

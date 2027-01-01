/* The part-by-part audit (0.133.5) on the real screens: goals, a renamed medication, the appointment summary, body sizes. */
'use strict';
require('./noon.js');
const assert = require('assert'), app = require('./page.fixture.js').app || require('./page.fixture.js');
const LS = require('../assets/web/js/store.js'), HB = require('../assets/web/js/habits.js');
const S0 = () => { const S = LS.migrate({ days: {} }); S.units = 'us'; return S; };
const d = HB.today(S0()), back = n => new Date(Date.parse(d + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
let n = 0; function t(name, f) { f(); n++; console.log('  ok ' + name); }
const goals = (A, o) => { Object.entries(Object.assign({ sleep: '8', cal: '400', steps: '8000' }, o)).forEach(([k, v]) => A.field('goal-' + k, v)); A.click('plan-save'); };

t('saving goals on a push day keeps the goal, and a goal left alone keeps the adaptive one on', () => {
  const S = S0(); S.goals = { sleep: 8, steps: 8000, cal: 400 }; S.gear = { day: d, mode: 'push' };
  S.roadmap = { on: true, start: back(10), daily: { steps: 9000 } }; S.stepAuto = { on: true, goal: 7500, week: back(1) };
  const A = app(S); goals(A, { steps: '9000' });
  assert.notStrictEqual(A.st().stepAuto.on, false);
  assert.strictEqual(A.st().plans[d].steps, 9000);
});

t('a renamed medication is still taken today, and its count on hand holds', () => {
  const S = S0(), it = LS.saveItem(S, 'supplement', { name: 'Metformin', med: true, tod: 'morning', stock: 30, stockAt: back(3) + 'T07:00' });
  LS.add(S, 'supplement', { name: 'Metformin' }, { at: back(1) + 'T08:00' }); LS.add(S, 'supplement', { name: 'Metformin' }, { at: d + 'T08:00' });
  const A = app(S); A.tab('log'); A.click('fopen', 'supp');
  const seen = A.text(); assert.ok(/8:00 AM/.test(seen) && /29|28/.test(seen), seen.slice(0, 400));
  A.click('fpedit', it.id); A.field('sf-name', 'Metformin ER'); A.field('sf-dose', ''); A.field('sf-unit', ''); A.field('sf-stock', '28'); A.click('fpsave');
  const now = A.st().items.supplement.find(x => x.id === it.id);
  assert.strictEqual(now.name, 'Metformin ER'); assert.deepStrictEqual(now.was, ['metformin']);
  assert.strictEqual(A.text().replace(/Metformin ER/g, 'Metformin'), seen);
  assert.ok(A.st().log.every(e => e.type !== 'supplement' || e.name === 'Metformin'), 'the log keeps its words');
  // Backup and restore keep it.
  assert.deepStrictEqual(LS.migrate(A.st()).items.supplement.find(x => x.id === it.id).was, ['metformin']);
});

t('the appointment summary counts doses taken, not doses skipped', () => {
  const S = S0(); LS.saveItem(S, 'supplement', { name: 'Metformin', med: true, tod: 'morning' });
  [1, 2, 3, 4, 5].forEach(k => LS.add(S, 'supplement', { name: 'Metformin', skipped: k > 2 }, { at: back(k) + 'T08:00' }));
  const A = app(S); A.tab('log'); A.click('fopen', 'care'); A.click('fkgo', 'visit');
  assert.ok(/Metformin/.test(A.text()), A.text().slice(0, 300));
  assert.ok(/Logged on 2 days since /.test(A.text()), A.text().slice(0, 600));
});

t('body sizes read in inches with US units and in cm without, under the same pin', () => {
  const one = us => { const S = S0(); S.units = us ? 'us' : 'metric'; S.trendPins = ['x_waist|cm'];
    [20, 15, 10, 5, 1].forEach((k, i) => LS.add(S, 'measure', { site: 'waist', cm: 101.6 - i }, { at: back(k) + 'T08:00' }));
    const A = app(S); A.tab('trends'); A.click('vbrowse'); A.range(30); return A.text(); };
  const us = one(true), cm = one(false);
  assert.ok(/Waist 39\.2 in/.test(us), 'inches'); assert.ok(/Waist 99\.6 cm/.test(cm), 'cm');
});

t('a recipe with an amount left blank says so instead of counting it as nothing', () => {
  const S = S0(), a = LS.saveItem(S, 'food', { name: 'Rice', qty: 1, unit: 'cup', kcal: 200 }), b = LS.saveItem(S, 'food', { name: 'Beans', qty: 1, unit: 'cup', kcal: 220 });
  const A = app(S); A.tab('log'); A.click('fopen', 'food'); A.click('fflist', 'recipes'); A.click('frlist'); A.click('frnew'); A.click('fradd', a.id); A.click('fradd', b.id);
  const fill = q => { A.field('rc-name', 'Bowl'); A.field('rc-yield', '2'); A.field('rc-q0', '1'); A.field('rc-q1', q); A.click('frsave'); };
  fill(''); assert.ok(!A.st().items.food.some(x => x.name === 'Bowl'), 'not saved');
  fill('1'); assert.strictEqual(A.st().items.food.find(x => x.name === 'Bowl').kcal, 210);
});
console.log('small parts on screen: ' + n + ' tests passed');

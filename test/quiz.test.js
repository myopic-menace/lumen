// Lumen quizzes, daily floor and breathing tests (Node). Run: node test/quiz.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const QZ = require('../assets/web/js/quiz.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh() { return LS.migrate({ days: {} }); }
const at = (h, m) => new Date(2026, 11, 12, h, m || 0).getTime();

t('setup is due first, then morning and evening by the clock', () => {
  const S = fresh();
  assert.strictEqual(QZ.due(S, '2026-12-12', at(9)), 'setup');
  QZ.saveSetup(S, { goals: ['sleep', 'bogus'], floor: ['meal', 'walk'], wake: '06:30', bed: '22:00', remindMorning: true, remindEvening: false }, at(9));
  assert.deepStrictEqual(S.profile.goals, ['sleep']);
  assert.deepStrictEqual(S.profile.remind, { morning: true, evening: false });
  assert.strictEqual(QZ.due(S, '2026-12-12', at(5)), null);      // before wake-up minus an hour
  assert.strictEqual(QZ.due(S, '2026-12-12', at(5, 30)), 'morning');
  assert.strictEqual(QZ.due(S, '2026-12-12', at(13)), null);
  assert.strictEqual(QZ.due(S, '2026-12-12', at(20)), 'evening'); // 2 h before 22:00
  assert.strictEqual(QZ.due(S, '2026-12-12', new Date(2026, 11, 13, 1).getTime()), 'evening'); // after midnight, same Lumen day
});

t('morning quiz saves a check-in, gratitude and the gear, once', () => {
  const S = fresh();
  QZ.saveSetup(S, { floor: ['gratitude', 'checkin'] });
  QZ.saveMorning(S, { slept: 4, mood: 3, energy: 2, good: ['Coffee', '', 'Sun'], gear: 'mvd' }, '2026-12-12', '2026-12-12T07:10');
  const es = LS.forDay(S, '2026-12-12');
  const m = es.find(e => e.type === 'mood'), g = es.find(e => e.type === 'note');
  assert.strictEqual(m.sleepFeel, 4); assert.strictEqual(m.energy, 2);
  assert.strictEqual(g.kind, 'gratitude'); assert.strictEqual(g.text, '1. Coffee\n2. Sun');
  assert.strictEqual(QZ.gear(S, '2026-12-12'), 'mvd');
  assert.strictEqual(QZ.gear(S, '2026-12-13'), null);
  assert.strictEqual(QZ.due(S, '2026-12-12', at(8)), null);
  assert.ok(QZ.floor(S, '2026-12-12', false).every(x => x.done));
});

t('evening quiz saves people and sleep factors and remembers names', () => {
  const S = fresh();
  QZ.saveSetup(S, {});
  QZ.saveEvening(S, { people: ['Megan', ' megan ', 'Angie, Todd'], tags: ['Alcohol', 'made up'], line: '' }, '2026-12-12', '2026-12-12T21:00');
  const e = LS.forDay(S, '2026-12-12').find(x => x.type === 'note');
  assert.strictEqual(e.kind, 'evening'); assert.strictEqual(e.text, 'Evening check-in');
  assert.deepStrictEqual(e.tags, ['Alcohol']);
  assert.ok(e.people.indexOf('Angie') >= 0 && e.people.indexOf('Todd') >= 0);
  assert.ok(S.profile.people.indexOf('Angie') >= 0);
  QZ.saveEvening(S, { people: ['Sam'] }, '2026-12-13', '2026-12-13T21:00');
  assert.strictEqual(S.profile.people[0], 'Sam');
});

t('daily floor follows the log', () => {
  const S = fresh();
  QZ.saveSetup(S, { floor: ['meal', 'walk', 'breathe', 'habit'] });
  const d = '2026-12-12';
  assert.strictEqual(QZ.floor(S, d, false).filter(x => x.done).length, 0);
  LS.add(S, 'food', { name: 'Eggs' }, { at: d + 'T08:00' });
  LS.add(S, 'cardio', { activity: 'Walk', min: 12 }, { at: d + 'T09:00' });
  LS.add(S, 'breath', { pattern: 'box', min: 3 }, { at: d + 'T10:00' });
  const f = QZ.floor(S, d, true);
  assert.deepStrictEqual(f.map(x => x.k), ['meal', 'walk', 'breathe', 'habit']);
  assert.ok(f.every(x => x.done));
});

t('breathing phases: timing and circle size', () => {
  let p = QZ.phaseAt('box', 0);
  assert.strictEqual(p.label, 'Breathe in'); assert.strictEqual(p.left, 4); assert.strictEqual(p.size, 0.55);
  p = QZ.phaseAt('box', 6);
  assert.strictEqual(p.label, 'Hold'); assert.strictEqual(p.size, 1);
  p = QZ.phaseAt('box', 16.5);
  assert.strictEqual(p.label, 'Breathe in'); assert.strictEqual(p.cycles, 1);
  p = QZ.phaseAt('4-7-8', 15);
  assert.strictEqual(p.label, 'Breathe out'); assert.ok(p.size < 1 && p.size > 0.55);
  assert.strictEqual(QZ.cycle(QZ.pattern('slow')), 10.9);
  assert.strictEqual(QZ.pattern('nope').k, 'slow');
});

t('breath entries validate', () => {
  const S = fresh();
  assert.throws(() => LS.add(S, 'breath', { pattern: 'fast', min: 2 }));
  assert.throws(() => LS.add(S, 'breath', { pattern: 'box' }));
});

t('quiz reminders: after setup, skipping days already done', () => {
  const S = fresh();
  assert.strictEqual(QZ.reminders(S, at(9), 2).length, 0);
  QZ.saveSetup(S, { wake: '07:00', bed: '22:30', remindMorning: true, remindEvening: true });
  const r = QZ.reminders(S, at(9), 2);
  assert.deepStrictEqual(r.map(x => x.key), ['q:e:2026-12-12', 'q:m:2026-12-13', 'q:e:2026-12-13']);
  assert.strictEqual(new Date(r[0].at).getHours(), 21);
  S.quizDone = { evening: '2026-12-12' };
  assert.strictEqual(QZ.reminders(S, at(9), 1).length, 0);
});

console.log('\n' + n + ' quiz tests passed');

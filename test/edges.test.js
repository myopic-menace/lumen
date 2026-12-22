/* Edge cases from the whole-app test sweep of Dec 22 2026: numbers with commas, bedtimes after midnight, planks, travel
   across midnight, and habits that name a time. */
'use strict';
const assert = require('node:assert/strict'), J = '../assets/web/js/';
const LS = require(J + 'store.js'); global.LumenStore = LS;
const P = require(J + 'parse.js'), CR = require(J + 'care.js'), IG = require(J + 'ingredients.js'), V = require(J + 'voice.js'), QZ = require(J + 'quiz.js'), HB = require(J + 'habits.js'), FT = require(J + 'fitness.js'), LF = require(J + 'longfeed.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };

t('1,250 is a thousand and more everywhere a number is typed; 1,5 is still one and a half', () => {
  [['1,250', 1250], ['12,500.5', 12500.5], ['1,234,567', 1234567], ['1,5', 1.5], ['1,25', 1.25], ['0,125', 0.125], ['5.5', 5.5], ['<1,000', 1000], ['-2,5', -2.5]].forEach(([s, v]) => {
    assert.equal(CR.readValue(s).value, v, s); if (s[0] !== '<') assert.equal(P.num(s), v, s);
  });
  assert.equal(CR.readValue('1,250').entered, '1,250'); assert.equal(CR.readValue('1,2,3'), null);
  const S = LS.migrate({ days: {} }); assert.equal(LS.add(S, 'food', { name: 'Feast', meal: 'dinner', kcal: '1,250' }, { at: '2026-12-20T18:00' }).kcal, 1250);
});
t('a label line reads its thousands', () => {
  const got = IG.parseLines('Omega 3 1,000 mg\nVitamin D 2,000 IU\nZinc 1,5 mg\nCoQ10: 100 mg', 1);
  assert.deepEqual(got.ings.map(x => [x.n, x.a]), [['Omega 3', 1000], ['Vitamin D', 2000], ['Zinc', 1.5], ['CoQ10', 100]]); assert.deepEqual(got.bad, []);
});
t('said or typed, 1,500 ml of water is one drink, and a list still splits at its commas', () => {
  const S = LS.migrate({ days: {} });
  assert.equal(V.parse('1,500 ml of water', S).items[0].fields.ml, 1500);
  assert.equal(V.parse('500 ml water, 2 coffees', S).items.length, 2);
});
t('a plank in seconds, minutes, or both', () => {
  [['1:15', 75], ['0:45', 45], ['2', 120], ['1.5', 90], ['45', 45], ['120', 120], ['11', 11], ['10', 10], ['', null], ['x', null]].forEach(([s, v]) => assert.equal(FT.hold(s), v, s));
});
t('an evening reminder due after midnight is still there when Lumen is opened after midnight', () => {
  const S = LS.migrate({ days: {} }); QZ.saveSetup(S, { goals: ['sleep'], floor: ['walk'], wake: '10:00', bed: '02:00', remind: { morning: true, evening: true } }, new Date(2026, 11, 1).getTime());
  const P0 = QZ.profile(S); P0.remind = { morning: true, evening: true }; P0.bed = '02:00'; P0.wake = '10:00';
  const at = new Date(2026, 11, 20, 0, 20).getTime(), list = QZ.reminders(S, at, 7), ev = list.filter(r => /^q:e:/.test(r.key));
  assert.equal(ev[0].key, 'q:e:2026-12-19'); assert.equal(ev[0].at, new Date(2026, 11, 20, 1, 0).getTime());
  assert.equal(new Set(list.map(r => r.key)).size, list.length); assert.ok(list.every(r => r.at > at));
});
t('a habit that names a time keeps it; a time at the end is still its reminder', () => {
  [['Sleep by 10pm', 'Sleep by 10pm', []], ['No phone after 9:30 pm', 'No phone after 9:30 pm', []], ['Walk before 9am on weekdays', 'Walk before 9am', []], ['Stretch 9pm', 'Stretch', [1260]], ['Read at 8:30pm', 'Read', [1230]]]
    .forEach(([s, name, remind]) => { const h = HB.parseHabit(s); assert.equal(h.name, name); assert.deepEqual(h.remind, remind); });
  assert.equal(HB.parseHabit('Walk before 9am on weekdays').days, 31);
});
t('a to-do due by a time or day does not keep a dangling "by"', () => {
  [['finish report by 5pm', 'finish report', '2026-12-22', 1020], ['pay rent before tomorrow', 'pay rent', '2026-12-23', -1], ['send card friday by 5pm', 'send card', '2026-12-25', 1020], ['send card by friday 5pm', 'send card', '2026-12-25', 1020], ['stop by', 'stop by', '', -1], ['call mom at 8am', 'call mom', '2026-12-22', 480]]
    .forEach(([s, name, due, time]) => { const q = HB.parseQuick(s, '2026-12-22'); assert.deepEqual([q.name, q.due, q.time], [name, due, time], s); });
});
t('a time already gone today means tomorrow, unless a day was typed', () => {
  const now = 21 * 60, gone = m => (m < 180 ? m + 1440 : m) < now, q = s => { const r = HB.parseQuick(s, '2026-12-22', gone); return [r.name, r.due, r.time]; }; // a Tuesday, 9 PM
  assert.deepEqual(q('call mom 8am'), ['call mom', '2026-12-23', 480]); assert.deepEqual(q('call mom 10pm'), ['call mom', '2026-12-22', 1320]); assert.deepEqual(q('call mom 9pm'), ['call mom', '2026-12-22', 1260]);
  assert.deepEqual(q('lock up 1am'), ['lock up', '2026-12-22', 60]);
  assert.deepEqual(q('call mom today 8am'), ['call mom', '2026-12-22', 480]); assert.deepEqual(q('call mom friday 8am'), ['call mom', '2026-12-25', 480]);
  assert.deepEqual(q('water plants 8am every day'), ['water plants', '2026-12-23', 480]); assert.deepEqual(q('bins 8am every tuesday'), ['bins', '2026-12-29', 480]); assert.deepEqual(q('bins 8am every friday'), ['bins', '2026-12-25', 480]);
  assert.deepEqual(q('call mom'), ['call mom', '', -1]);
});
t('flying west across a Sunday midnight keeps the roadmap week', () => {
  const W = [], who = { age: 40, sex: 'm', okHard: null };
  for (let i = 0; i < 10; i++) W.push({ any: true, sd: 60, h: 6.4, dsd: 50, eff: 88, on: 23.6, bpm: 60, mod: 60, vig: 0, str: 20, steps: 5000, min: 0, sore: 0 });
  const make = () => ({ who, weeks: W }), a = LF.step(null, '2026-12-14', make, {}).save, b = LF.step(a, '2026-12-21', make, {}).save;
  assert.ok(b.prev && b.now.steps.length); const c = LF.step(b, '2026-12-20', make, {});
  assert.equal(c.save.week, '2026-12-21'); assert.deepEqual(c.save.now.steps.map(s => [s.k, s.ask, s.state]), b.now.steps.map(s => [s.k, s.ask, s.state]));
  // A clock set far wrong and put right starts over rather than waiting for that week to come.
  assert.equal(LF.step(Object.assign({}, b, { week: '2027-06-07' }), '2026-12-20', make, {}).save.week, '2026-12-14');
});
console.log(n + ' edge case tests passed');

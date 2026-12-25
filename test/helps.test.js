// What helps (helps.js): order, honest labels, what is left out, when a doctor comes first. Made-up numbers only.
'use strict';
const assert = require('node:assert/strict'), HE = require('../assets/web/js/helps.js'), SC = require('../assets/web/js/score.js'); let n = 0; const t = (name, f) => { f(); n++; };
const X = o => Object.assign({ bed: 1350, away: 1320, loose: false, us: true, program: false, unwell: false, lastFood: null, lastCaf: null, drinks: 0, lateWork: 0, breathes: false, aerobic: 200, settle: null, own: {} }, o), HR = 'Heart rate asleep';
const ids = (k, o) => HE.tips(k, X(o)).map(x => x.id), PARTS = Object.keys(HE.PARTS);

t('every part of every score is known here, by the name the score uses', () => {
  const day = SC.day({ '2026-12-10': { total: 27000, bedStart: '2026-12-09T22:30', bedEnd: '2026-12-10T06:30', hrv: 40, hrAvg: 55, steps: 6000 } }, '2026-12-10', { train: () => ({ mod: 20, vig: 0, str: 0 }) }), all = ['sleep', 'readiness', 'activity'].flatMap(k => day[k].parts.map(p => p.k));
  assert.deepEqual(all.filter(k => !PARTS.includes(k)), []); assert.ok(all.length >= 13);
});
t('with nothing known, a part gets a studied idea and says so', () => { const a = HE.tips(HR, X())[0]; assert.deepEqual([a.id, a.say, a.tag, a.sure, a.at], ['meal', 'Last meal by 7:30 PM', 'Studied', false, 1140]); assert.ok(a.src[1].startsWith('https://')); });
t('no bedtime known: no clock time is made up, and no reminder', () => PARTS.forEach(k => HE.tips(k, X({ loose: true })).forEach(a => { assert.doesNotMatch(a.say, /\d:\d\d/); assert.equal(a.at, null); })));
t('their own test goes first, then their own nights, then what they are seen doing', () => {
  const own = { breathe: { v: 'helps', basis: 'test', text: 'T' }, steady: { v: 'helps', basis: 'nights', text: 'N' } }, L = HE.tips(HR, X({ own, drinks: 3 }));
  assert.deepEqual(L.slice(0, 3).map(a => [a.id, a.tag]), [['breathe', 'Worked for you'], ['steady', 'From your nights'], ['drink', 'Studied']]); assert.equal(L[0].why, 'T'); assert.equal(L[0].src, null);
});
t('an idea that did nothing for them, or made it worse, is gone', () => ['no', 'worse'].forEach(v => assert.ok(!ids(HR, { own: { meal: { v, basis: 'test', text: '' } } }).includes('meal'))));
t('what they already do, or never do, is not suggested', () => {
  assert.ok(!ids(HR, { lastFood: 1150 }).includes('meal')); assert.ok(ids(HR, { lastFood: 1290 })[0] === 'meal'); assert.ok(!ids(HR).includes('drink')); assert.ok(!ids(HR).includes('late')); assert.ok(!ids(HR, { breathes: true }).includes('breathe'));
  assert.ok(!ids('Efficiency').includes('coffee')); assert.ok(ids('Efficiency', { lastCaf: 960 })[0] === 'coffee'); assert.ok(!ids('Efficiency', { lastCaf: 700 }).includes('coffee'));
});
t('during a sleep program nothing else sets the bedtime', () => PARTS.forEach(k => assert.ok(!ids(k, { program: true }).some(i => i === 'steady' || i === 'early'), k)));
t('unwell: rest comes first for the heart, and training is not asked for', () => { const L = ids(HR, { unwell: true, drinks: 2 }); assert.equal(L[0], 'rest'); assert.ok(!L.includes('train')); assert.ok(!ids(HR).includes('rest')); });
t('asleep by 11:30 is never answered with a later bedtime', () => { const a = HE.tips('Fell asleep', X({ bed: 1500 })).filter(x => x.id === 'early')[0]; assert.equal(a.say, 'Lights out by 11:15 PM'); });
t('an idea found on their own nights shows even where it is not usual', () => assert.equal(HE.tips(HR, X({ own: { coffee: { v: 'helps', basis: 'nights', say: 'Have your last caffeine earlier', text: 'x', at: 720 } } }))[0].say, 'Have your last caffeine earlier'));
t('guesses are called guesses, and the short lines stay short', () => PARTS.forEach(k => HE.tips(k, X({ drinks: 2, lateWork: 3, lastFood: 1300, lastCaf: 1000 })).forEach(a => { assert.ok(a.say.length <= 31, a.say); assert.ok(a.why.length <= 85, a.why); if (a.tag === 'Studied') assert.ok(a.src, k + ' ' + a.id); })));
t('every idea has a symbol, and each symbol means one idea', () => { const by = {}; Object.entries(HE.IDEAS).forEach(([id, d]) => { assert.ok(d.ic, id); (by[d.ic] = by[d.ic] || []).push(id); }); assert.deepEqual(Object.values(by).filter(a => a.length > 1), [['steady', 'early']], 'both are the bedtime'); });
t('never a medicine or a supplement as advice', () => Object.values(HE.IDEAS).forEach(d => assert.doesNotMatch(d.say(X()) + d.why, /magnesium|melatonin|supplement|dose|pill/i)));
t('a doctor: only for readings that are unusual', () => {
  const flat = v => Array(7).fill(v), hr = (a, u) => HE.doctor(HR, { hr: a, hrUsual: u });
  assert.equal(hr(flat(62), 58), null); assert.equal(hr(flat(75), 72), null); assert.equal(hr([60, 60, 60, 60, 60, 60, 104], 60), null, 'one night is not enough');
  assert.match(hr(flat(92), 90).say, /doctor/); assert.match(hr([60, 60, 60, 60, 60, 101, 103], 60).say, /today/); assert.match(hr(flat(70), 58).say, /this week/); assert.match(hr(flat(70), 58).why, /911/);
  assert.equal(hr([null, null, null, null, 70, 71, 72], 58), null, 'three nights are too few'); assert.equal(hr(flat(null), null), null);
  assert.equal(HE.doctor('Breathing rate', { resp: flat(16), respUsual: 15 }), null); assert.match(HE.doctor('Breathing rate', { resp: flat(26), respUsual: 25 }).say, /today/); assert.equal(HE.doctor('Breathing rate', { resp: flat(26), respUsual: 25, age: 66 }), null);
  assert.equal(HE.doctor('Body temperature', { temp: flat(0.6) }), null); assert.match(HE.doctor('Body temperature', { temp: flat(1.2) }).say, /temperature/); assert.equal(HE.doctor('Steps', {}), null);
});
t('names that can raise heart rate, and only those', () => assert.deepEqual(HE.raises(['Vitamin D', 'Sudafed 12 hour', 'Caffeine 100 mg', 'Decaf coffee, caffeine-free', 'Caffeine 100 mg', 'Magnesium', '', null]), ['Sudafed 12 hour', 'Caffeine 100 mg']));
t('when the heart settles', () => { assert.equal(HE.settle([.8, .7, .9]), null); assert.equal(HE.settle([.8, .7, .9, .65]), 'late'); assert.equal(HE.settle([.2, .3, .1, .4]), 'early'); assert.equal(HE.settle([.5, .5, .5, .5]), null); assert.equal(ids(HR, { settle: 'early', breathes: true })[0], 'train'); });
console.log(n + ' what-helps checks passed');

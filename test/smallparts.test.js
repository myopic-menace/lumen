/* The part-by-part audit (0.133.5): one test for each thing it found wrong in the parts that need no screen. */
'use strict';
const assert = require('assert');
const J = '../assets/web/js/';
const LS = require(J + 'store.js'); global.LumenStore = LS;
const DT = require(J + 'daytime.js'), AH = require(J + 'autohabit.js'), OX = require(J + 'oura.js'), VO = require(J + 'voice.js'), FD = require(J + 'foods.js'),
  CR = require(J + 'care.js'), LB = require(J + 'lookback.js'), NT = require(J + 'notice.js'), QZ = require(J + 'quiz.js'), P = require(J + 'parse.js'), PE = require(J + 'personal.js'),
  SC = require(J + 'score.js'), OP = require(J + 'optimize.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const fresh = () => LS.migrate({ days: {} });
const day = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10);

t('a noticed workout counts the calories of its easy minutes as easy', () => {
  const base = Math.floor(Date.parse('2026-12-10T17:00:00Z') / 1000), to = ts => base + ts / 10;
  const run = mets => { const m = DT.moves([{ tag: 0x50, ts: 0, met: [1] }, { tag: 0x50, ts: 600 * mets.length, met: mets }], to, base - 7200, 60); return Object.values(m)[0][0]; };
  const steady = run(Array(20).fill(6)), mixed = run(Array.from({ length: 21 }, (_, i) => i % 3 ? 1 : 6));
  assert.strictEqual(steady.kcal, 100); // (6 - 1) x 60 kg x 1/3 hour
  assert.ok(mixed.min >= 19 && mixed.kcal > 25 && mixed.kcal < 45, 'got ' + mixed.kcal);
});

t('the daytime baseline is the days before, and the day itself only while they are few', () => {
  const bins = hr => Array.from({ length: 50 }, (_, i) => [i * 5, hr, 50, 10, 10]), d = '2026-12-10', days = {};
  days[d] = { hrDay: bins(90) };
  assert.strictEqual(DT.baseline(days, d).hr, 90);
  days[day(d, -1)] = { hrDay: bins(60) };
  assert.strictEqual(DT.baseline(days, d).hr, 60);
  assert.strictEqual(DT.baseline(days, d).n, 50);
});

t('a logged workout ticks a workout habit', () => {
  const S = fresh(), d = LS.localStamp(new Date()).slice(0, 10);
  LS.add(S, 'workout', { name: 'Workout', min: 30 }, { at: d + 'T12:00' });
  assert.strictEqual(AH.check(S, { k: 'workout', n: 20 }, d, { today: d }), 'met');
});

t('every tag on an older export row comes in, and once', () => {
  const S = fresh(), f = [{ name: 'tag.csv', text: 'id,day,text,timestamp,tags\nabc,2026-12-01,,2026-12-01T20:00:00-07:00,"[""tag_generic_alcohol"",""tag_generic_sauna"",""tag_generic_late_meal""]"\n' }];
  OX.ingest(S, LS, f);
  const names = LS.ofType(S, 'dailyTag').map(e => e.name);
  assert.strictEqual(new Set(names).size, 3, names.join());
  OX.ingest(S, LS, f);
  assert.strictEqual(LS.ofType(S, 'dailyTag').length, 3);
});

t('things that only sound like a drink are not logged as alcohol', () => {
  const kinds = s => VO.parse(s, fresh()).items.map(x => x.fields.drinks > 0 ? 'alcohol' : x.type);
  ['got a flu shot', 'an allergy shot', 'a b12 shot', 'a ginger shot', 'a root beer', 'a ginger beer', 'a soft drink', 'an electrolyte drink', 'a recovery drink', 'a non-alcoholic beer', 'an alcohol free beer', 'apple cider vinegar']
    .forEach(s => assert.ok(!kinds(s).includes('alcohol'), s));
  ['two beers', 'a glass of wine', 'a shot of tequila', 'three drinks', 'a mixed drink', 'a gin and tonic', 'a hard cider'].forEach(s => assert.ok(kinds(s).includes('alcohol'), s));
});

t('decaf and herbal tea bring no caffeine; coffee and tea still do', () => {
  const mg = s => VO.parse(s, fresh()).items.filter(x => x.type === 'caffeine').reduce((a, x) => a + x.fields.mg, 0);
  ['a decaf coffee', 'a decaf latte', 'chamomile tea', 'a cup of peppermint tea', 'herbal tea', 'rooibos tea'].forEach(s => assert.strictEqual(mg(s), 0, s));
  assert.strictEqual(mg('a coffee'), 95); assert.strictEqual(mg('a cup of tea'), 47); assert.strictEqual(mg('green tea'), 28);
});

t('no caffeine is guessed for creamer, coffee cake or ghost peppers', () => {
  ['French Vanilla Coffee Creamer', 'Coffee cake', 'Ghost pepper chips', 'Coffee-mate', 'Caffeine-free cola'].forEach(s => assert.ok(!((FD.cafGuess(s.replace('-mate', ' mate')) || {}).mg > 0), s));
  assert.strictEqual(FD.cafGuess('Iced coffee with creamer').mg, 95);
  assert.strictEqual(FD.cafGuess('Ghost energy').mg, 200);
});

t('only a fasting glucose, or a plain one, answers the fasting glucose check', () => {
  const st = name => CR.markers([{ id: 'a', type: 'metric', name, unit: 'mg/dL', value: 130, day: '2026-12-01', at: '2026-12-01T09:00' }], '2026-12-10').rows.find(r => r.m.name === 'Fasting glucose').status;
  ['Glucose after a meal', 'Random glucose', '2 hour glucose', 'Estimated average glucose', 'Urine glucose', 'Non-fasting glucose', 'Glucose tolerance test'].forEach(x => assert.strictEqual(st(x), 'none', x));
  ['Glucose', 'Fasting glucose', 'Glucose, fasting', 'Glucose (8 hour fasting)', 'Blood glucose'].forEach(x => assert.strictEqual(st(x), 'ok', x));
});

t('a supplement skipped on purpose is neither started nor still taken', () => {
  const S = fresh(), days = [0, 1, 2, 3, 4, 5, 6].map(k => day('2026-12-14', k)), prev = days.map(d => day(d, -7));
  prev.forEach(d => LS.add(S, 'supplement', { name: 'Zinc' }, { at: d + 'T08:00' }));
  days.forEach(d => { LS.add(S, 'supplement', { name: 'Zinc', skipped: true }, { at: d + 'T08:00' }); LS.add(S, 'supplement', { name: 'Iron', skipped: true }, { at: d + 'T08:00' }); });
  const c = LB.changes(S, days, prev);
  assert.deepStrictEqual([...c.started], []);
  assert.deepStrictEqual([...c.stopped], ['Zinc']);
});

t('a night that is only time in bed is not counted as time asleep', () => {
  const days = { '2026-12-10': { bedStart: '2026-12-09T23:00', bedEnd: '2026-12-10T08:00', total: 32400, sleepEstimated: true, sleepSource: 'ring' }, '2026-12-11': { bedStart: '2026-12-10T23:00', bedEnd: '2026-12-11T07:00', total: 25200, sleepSource: 'ring' } };
  const R = NT.rows(days, '2026-12-11', 2);
  assert.strictEqual(R[0].sleep, null); assert.ok(R[0].bed !== null); assert.strictEqual(R[1].sleep, 7);
  const S = fresh(); for (let i = 1; i <= 10; i++) S.days[day('2026-12-20', -i)] = { bedStart: day('2026-12-20', -i - 1) + 'T22:00', bedEnd: day('2026-12-20', -i) + 'T07:30', total: 34000, sleepEstimated: true };
  assert.strictEqual(QZ.windDown(S).need, 8 * 3600);
});

t('the good thing brought back changes from day to day, also with 7 or 14 of them', () => {
  [6, 7, 14, 15].forEach(k => {
    const S = fresh(); for (let i = 0; i < k; i++) LS.add(S, 'note', { kind: 'gratitude', text: 'thing ' + i }, { at: day('2026-10-01', i) + 'T21:00' });
    assert.ok(new Set([0, 1, 2, 3, 4].map(i => QZ.pastGood(S, day('2026-12-10', i)).text)).size >= 4, k + ' things');
  });
});

t('sleep efficiency is worked out when an import gives stages and no total', () => {
  const days = {}; P.ingestFile(days, 'sleep.csv', 'day,deep_sleep_duration,rem_sleep_duration,light_sleep_duration,time_in_bed\n2026-12-01,3600,5400,16200,28800\n');
  assert.strictEqual(days['2026-12-01'].total, 25200);
  assert.strictEqual(days['2026-12-01'].efficiency, 87.5);
});

t('today, still under way, is not a low day in "one thing to look at"', () => {
  const rows = []; let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 120; i++) { const st = 3000 + Math.round(rnd() * 9000), prev = rows[i - 1]; rows.push({ d: day('2026-08-13', i), data: { Steps: { v: st, source: 'ring' }, energy: { v: prev && prev.data.Steps.v > 8000 ? 4.5 + rnd() * .3 : 2 + rnd() * .3, source: 'log' } } }); }
  rows[105].data.Steps.v = 12000; // the oldest of the 14 whole days, so today's place in the window is what differs
  const E = PE.EXPOSURES.find(e => e.k === 'steps'); assert.strictEqual(E.lag, 1);
  rows.forEach(r => { r.data[E.key] = r.data.Steps; });
  const last = rows[119].d; rows[119].data[E.key] = { v: 40, source: 'ring' };
  const O = PE.OUTCOMES.find(o => o.k === 'energy'); rows.forEach(r => { r.data[O.key] = r.data.energy; });
  const a = PE.bottleneck(rows, 'energy'), b = PE.bottleneck(rows, 'energy', { today: last });
  assert.strictEqual(a.status, 'one'); assert.strictEqual(b.status, 'one');
  assert.strictEqual(a.pick.recent.n, 14); assert.strictEqual(b.pick.recent.n, 14);
  assert.strictEqual(a.pick.recent.below, b.pick.recent.below + 1);
  const inWindow = v => rows.slice(-15, -1).filter(r => r.data[E.key].v < v).length;
  assert.strictEqual(b.pick.recent.below, inWindow(b.pick.lo));
});

t('no temperature change is never "minus zero"', () => {
  assert.strictEqual(SC.tempDiff(-0.02, true), '+0.0 °F'); assert.strictEqual(SC.tempDiff(-0.3, false), '−0.3 °C');
});

t('filling in an earlier day does not make a food look last used then', () => {
  const S = fresh(), f = { name: 'Oats', meal: 'breakfast', qty: 1, unit: 'bowl', kcal: 150 };
  LS.add(S, 'food', f, { at: '2026-12-10T08:00' }); LS.add(S, 'food', f, { at: '2026-12-02T08:00' });
  const o = LS.items(S, 'food').find(x => x.name === 'Oats');
  assert.strictEqual(o.lastUsed, '2026-12-10T08:00'); assert.strictEqual(o.uses, 2);
});

t("a push day's larger targets are not the goals themselves", () => {
  const S = fresh(); S.goals = { steps: 8000, cal: 400 }; S.gear = { day: '2026-12-10', mode: 'push' };
  assert.strictEqual(OP.plan(S, '2026-12-10').steps, 10000); assert.strictEqual(OP.plan(S, '2026-12-10', true).steps, 8000);
});
console.log('small parts: ' + n + ' tests passed');

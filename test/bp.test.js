/* Blood pressure as one reading: pairing, older numbers, editing, and reading it from words. Made-up numbers.
   Run: TZ=America/Denver node test/bp.test.js */
'use strict';
const assert = require('assert'), LS = require('../assets/web/js/store.js'), BP = require('../assets/web/js/bp.js'), V = require('../assets/web/js/voice.js'), LR = require('../assets/web/js/logrows.js'), WA = require('../assets/web/js/watch.js');
let n = 0; const t = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL ' + name); throw e; } };
const DAY = '2026-03-18', fresh = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us' });
const old = (S, name, value, hm, unit = 'mmHg') => LS.add(S, 'metric', { name, value, unit }, { at: DAY + 'T' + hm });
const said = S => BP.pairs(S.log).map(BP.text), live = S => S.log.filter(e => !e.del);

t('a new reading is two linked numbers at one moment', () => {
  const S = fresh(), [a, b] = BP.add(S, { sys: '121', dia: '79', method: 'Home cuff' }, { at: DAY + 'T08:00' });
  assert.deepStrictEqual([a.name, a.value, b.name, b.value, a.at === b.at, a.pair === b.pair, b.method], ['Systolic BP', 121, 'Diastolic BP', 79, true, true, 'Home cuff']);
  assert.deepStrictEqual(said(S), ['121 over 79']);
});
t('half a reading or a swapped one is not saved', () => {
  [{ sys: 120, dia: '' }, { sys: '', dia: 80 }, { sys: 80, dia: 120 }, { sys: 1200, dia: 80 }, { sys: 120, dia: 8 }].forEach(f => { const S = fresh(); assert.throws(() => BP.add(S, f, { at: DAY + 'T08:00' })); assert.strictEqual(S.log.length, 0); });
});
t('older numbers pair by time and never swap halves', () => {
  let S = fresh(); old(S, 'Systolic BP', 130, '08:00'); old(S, 'Diastolic BP', 85, '08:02'); old(S, 'Systolic BP', 122, '08:03'); old(S, 'Diastolic BP', 78, '08:05');
  assert.deepStrictEqual(said(S), ['130 over 85', '122 over 78']);
  S = fresh(); old(S, 'Systolic BP', 130, '08:00'); old(S, 'Systolic BP', 122, '08:03'); old(S, 'Diastolic BP', 85, '08:05'); old(S, 'Diastolic BP', 78, '08:06');
  assert.deepStrictEqual(said(S), ['130 over 85', '122 over 78']);
  S = fresh(); old(S, 'Systolic BP', 130, '08:00'); old(S, 'Systolic BP', 122, '08:20'); old(S, 'Diastolic BP', 78, '08:21');
  assert.deepStrictEqual(said(S), ['122 over 78']);
  S = fresh(); old(S, 'Blood pressure diastolic', 78, '08:00', ''); old(S, 'SBP', 122, '08:01'); assert.deepStrictEqual(said(S), ['122 over 78']);
  S = fresh(); old(S, 'Systolic BP', 122, '08:00'); old(S, 'Diastolic BP', 78, '09:00'); assert.deepStrictEqual(said(S), []);
});
t('a linked reading keeps its halves next to an older one', () => {
  const S = fresh(); old(S, 'Systolic BP', 140, '08:00'); BP.add(S, { sys: 120, dia: 80 }, { at: DAY + 'T08:01' }); old(S, 'Diastolic BP', 90, '08:02');
  assert.deepStrictEqual(said(S), ['140 over 90', '120 over 80']);
});
t('an older single number can be completed, or edited as it is', () => {
  let S = fresh(), e = old(S, 'Systolic BP', 131, '08:00'); BP.save(S, BP.of(S, e), { sys: 131, dia: 84 }, e.at); assert.deepStrictEqual([said(S), live(S).length], [['131 over 84'], 2]);
  S = fresh(); e = old(S, 'Diastolic BP', 84, '08:00'); BP.save(S, BP.of(S, e), { sys: '', dia: 82 }, DAY + 'T09:00'); assert.deepStrictEqual([live(S).length, S.log[0].value, S.log[0].at], [1, 82, DAY + 'T09:00']);
});
t('editing an older pair links it, keeps its names, and moves both', () => {
  const S = fresh(), a = LS.add(S, 'metric', { name: 'Blood pressure systolic', value: 118, unit: 'mmHg', target: 'under 120' }, { at: DAY + 'T08:00' }), b = old(S, 'Blood pressure diastolic', 76, '08:02');
  BP.save(S, BP.of(S, b), { sys: 119, dia: 76 }, DAY + 'T07:30');
  assert.deepStrictEqual([a.name, a.value, a.target, a.at, b.at, a.pair, b.pair], ['Blood pressure systolic', 119, 'under 120', DAY + 'T07:30', DAY + 'T07:30', a.id, a.id]);
  assert.deepStrictEqual(BP.whole(S, [b.id]), [a.id, b.id]);
});
t('the log shows one row a reading', () => {
  const S = fresh(); LS.add(S, 'water', { ml: 300 }, { at: DAY + 'T07:00' }); BP.add(S, { sys: 120, dia: 80 }, { at: DAY + 'T08:00' }); old(S, 'Systolic BP', 125, '20:00');
  const r = LR.rows(S, LS.forDay(S, DAY)); assert.strictEqual(r.length, 3); assert.strictEqual(BP.text(r[1].bp), '120 over 80'); assert.strictEqual(r[2].e.value, 125);
});
t('the health watch reads a new reading as before', () => {
  const S = fresh(); BP.add(S, { sys: 188, dia: 122 }, { at: DAY + 'T08:00' }); assert.ok(WA.look({ today: DAY, log: S.log }).some(p => p.id === 'bp' && /188 over 122/.test(p.text)));
});
t('Health Connect, the health wheel, exports and the log all hold the same pairs', () => {
  const HW = require('../assets/web/js/hcwrite.js'), CR = require('../assets/web/js/care.js'), S = fresh(); S.hcw = { on: true, v: 2, done: {}, days: {} };
  old(S, 'Systolic BP', 130, '08:00'); old(S, 'Diastolic BP', 85, '08:02'); old(S, 'Systolic BP', 122, '08:03'); old(S, 'Diastolic BP', 78, '08:05'); BP.add(S, { sys: 119, dia: 77 }, { at: DAY + 'T20:00' }); old(S, 'Systolic BP', 150, '22:00');
  assert.deepStrictEqual(HW.plan(S, DAY).put.map(r => r.sys + '/' + r.dia), ['130/85', '122/78', '119/77']);
  assert.deepStrictEqual(LR.rows(S, LS.forDay(S, DAY)).filter(r => r.bp).map(r => BP.text(r.bp)), said(S));
  const csv = LS.files(S, { version: '0' }).filter(f => /lumen-log\.csv/.test(f.name))[0].text; [130, 85, 122, 78, 119, 77].forEach(v => assert.ok(csv.includes(',' + v + ',mmHg')));
  assert.strictEqual(CR.labs(S.log).filter(g => g.name === 'Diastolic BP')[0].latest.value, 77);
});
t('typed and said', () => {
  const N = { now: DAY + 'T10:00', day: DAY, hour: 10 }, S = fresh(), got = s => V.parse(s, S, N).items.map(i => i.type === 'bp' ? i.fields.sys + '/' + i.fields.dia + (i.at ? ' ' + i.at.slice(5) : '') : i.type);
  ['120/80', '120 over 80', '120 / 80', '120 80', '120-80', 'bp 120/80', 'bp 120 80', 'BP: 120/80 mmHg', 'my blood pressure was 120 over 80', 'blood pressure is 120 and 80', 'blood pressure one twenty over eighty', 'one hundred and twenty over eighty', 'systolic 120 diastolic 80', 'top number 120, bottom number 80', 'I had a blood pressure of 120 over 80', 'took my blood pressure 120/80', 'blood pressure reading 120/80'].forEach(s => assert.deepStrictEqual(got(s), ['120/80'], s));
  assert.deepStrictEqual(got('one eighteen over seventy six'), ['118/76']); assert.deepStrictEqual(got('one oh five over sixty five'), ['105/65']); assert.deepStrictEqual(got('ninety eight over sixty'), ['98/60']);
  assert.deepStrictEqual(got('bp 120/80 at 7am'), ['120/80 03-18T07:00']); assert.deepStrictEqual(got('120 over 80 yesterday at 9pm'), ['120/80 03-17T21:00']);
  assert.deepStrictEqual(got('bp 120/80 and 118/76'), ['120/80', '118/76']);
  assert.deepStrictEqual(got('bp 120/80 and a coffee').sort(), ['120/80', 'caffeine']); assert.deepStrictEqual(got('two eggs, bp 120/80, 16 oz water').sort(), ['120/80', 'food', 'water']);
  const half = V.parse('bp 118', S, N).items[0]; assert.ok(half && half.needs && half.fields.sys === 118 && half.fields.dia === undefined);
  ['bp 80/120', 'bp 1200', 'blood pressure', '12/24', '1/2', '90/10'].forEach(s => assert.ok(!got(s).some(x => /^\d/.test(x)), s + ' ' + got(s)));
  ['80/20 ground beef burger', '1130 huel', 'bench 135', 'huel 930', 'burger 560', '2 eggs and 3 bacon', 'ate 120 almonds'].forEach(s => assert.ok(!got(s).some(x => /^\d+\//.test(x)), s + ' ' + got(s)));
});
console.log(n + ' blood pressure checks passed');

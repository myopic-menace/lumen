/* Care log rules (care.js) and its entry types (store.js): sessions and routines, values kept as written,
   like compared with like, and no row for a day nothing was logged. Synthetic data only. */
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const CR = require('../assets/web/js/care.js');
const RM = require('../assets/web/js/roadmap.js');

let n = 0;
function test(name, f) { f(); n++; }
function fresh() { return LS.migrate({ days: {} }); }

test('an oral-care session is one entry with its steps in the listed order', () => {
  const S = fresh();
  const e = LS.add(S, 'oral', { steps: CR.oralSteps(['mouthwash', 'brush', 'tongue']) }, { at: '2026-12-01T07:10' });
  assert.deepStrictEqual(e.steps, ['brush', 'mouthwash', 'tongue']);
  assert.strictEqual(CR.oralText(e), 'Brushing, Mouthwash, Tongue scraper');
  assert.strictEqual(S.log.length, 1);
  assert.throws(() => LS.add(S, 'oral', { steps: [] }, { at: '2026-12-01T07:10' }), /Check Steps/);
  assert.deepStrictEqual(CR.ORAL.map(x => x[0]), ['brush', 'floss', 'waterfloss', 'mouthwash', 'tongue']);
});

test('the last session is the newest one up to a time, never a deleted one', () => {
  const S = fresh();
  LS.add(S, 'oral', { steps: ['brush'] }, { at: '2026-12-01T07:10' });
  const b = LS.add(S, 'oral', { steps: ['brush', 'floss'] }, { at: '2026-12-02T22:00' });
  LS.add(S, 'oral', { steps: ['tongue'] }, { at: '2026-12-05T08:00' });
  assert.deepStrictEqual(CR.lastOf(S.log, 'oral', '2026-12-03T00:00').steps, ['brush', 'floss']);
  LS.remove(S, b.id);
  assert.deepStrictEqual(CR.lastOf(S.log, 'oral', '2026-12-03T00:00').steps, ['brush']);
  assert.strictEqual(CR.lastOf(S.log, 'eye'), null);
});

test('eye care takes drops or a compress and an optional side, nothing else', () => {
  const S = fresh();
  const e = LS.add(S, 'eye', { care: 'drops', side: 'left' }, { at: '2026-12-01T09:00' });
  assert.strictEqual(CR.title(e), 'Eye drops'); assert.strictEqual(CR.detail(e), 'Left eye');
  assert.strictEqual(CR.detail(LS.add(S, 'eye', { care: 'compress' }, { at: '2026-12-01T09:05' })), 'Both eyes');
  assert.throws(() => LS.add(S, 'eye', { care: 'surgery' }, { at: '2026-12-01T09:00' }));
  assert.deepStrictEqual(CR.EYE_SYMPTOMS, ['Dryness', 'Eye strain', 'Blurry vision']);
});

test('a symptom needs only its name; strength is 1 to 3 when given', () => {
  const S = fresh();
  const a = LS.add(S, 'symptom', { name: 'Headache' }, { at: '2026-12-01T15:00' });
  assert.strictEqual(a.severity, undefined); assert.strictEqual(CR.detail(a), '');
  const b = LS.add(S, 'symptom', { name: 'Dryness', area: 'eye', side: 'right', severity: 3 }, { at: '2026-12-01T15:00' });
  assert.strictEqual(CR.detail(b), 'Right eye · Strong');
  assert.throws(() => LS.add(S, 'symptom', { name: 'Headache', severity: 7 }, { at: '2026-12-01T15:00' }));
  assert.throws(() => LS.add(S, 'symptom', {}, { at: '2026-12-01T15:00' }));
});

test('a skincare routine is saved once and a session records what was left out', () => {
  const S = fresh();
  assert.strictEqual(CR.routine(S, 'morning'), null);
  assert.deepStrictEqual(CR.setRoutine(S, 'morning', ['Cleanser', ' cleanser ', 'Vitamin C', '', 'Sunscreen']), ['Cleanser', 'Vitamin C', 'Sunscreen']);
  assert.deepStrictEqual(CR.routine(S, 'morning'), ['Cleanser', 'Vitamin C', 'Sunscreen']);
  assert.strictEqual(CR.routine(S, 'evening'), null);
  const f = CR.skinEntry(CR.routine(S, 'morning'), ['Vitamin C']);
  assert.deepStrictEqual(f, { steps: ['Cleanser', 'Sunscreen'], skipped: ['Vitamin C'] });
  const e = LS.add(S, 'skin', Object.assign({ routine: 'morning', note: 'A little dry' }, f), { at: '2026-12-01T07:30' });
  assert.strictEqual(CR.skinText(e), 'Morning routine · 2 steps · left out: vitamin c');
  // changing the routine later does not rewrite the session
  CR.setRoutine(S, 'morning', ['Cleanser']);
  assert.deepStrictEqual(e.steps, ['Cleanser', 'Sunscreen']);
  assert.strictEqual(CR.skinEntry(['Cleanser'], []).skipped, undefined);
  CR.setRoutine(S, 'morning', []);
  assert.strictEqual(CR.routine(S, 'morning'), null);
});

test('a prescription is kept as text, exactly as typed', () => {
  const rx = CR.cleanRx({ right: { sph: ' -1.25 ', cyl: '-0.50', axis: '090', add: '' }, left: { sph: '+0.00' }, pd: '63' });
  assert.deepStrictEqual(rx, { right: { sph: '-1.25', cyl: '-0.50', axis: '090' }, left: { sph: '+0.00' }, pd: '63' });
  assert.deepStrictEqual(CR.rxText(rx), ['Right: sphere -1.25, cylinder -0.50, axis 090', 'Left: sphere +0.00', 'PD 63']);
  assert.strictEqual(CR.cleanRx({ right: {}, left: { sph: ' ' } }), null);
  const S = fresh();
  const e = LS.add(S, 'exam', { kind: 'prescription', rx, provider: 'Example Eye Clinic' }, { at: '2026-11-03T12:00' });
  assert.strictEqual(e.rx.right.axis, '090');
  assert.strictEqual(CR.title(e), 'Glasses or contacts prescription');
  assert.throws(() => LS.add(S, 'exam', { title: 'No kind' }, { at: '2026-11-03T12:00' }));
});

test('care history is newest first by the date of the visit, and apart from the daily log', () => {
  const S = fresh();
  LS.add(S, 'exam', { kind: 'dental', title: 'Cleaning' }, { at: '2026-06-01T12:00' });
  LS.add(S, 'exam', { kind: 'eye exam' }, { at: '2026-11-03T12:00' });
  LS.add(S, 'exam', { kind: 'vaccination', title: 'Flu shot', next: '2027-10-01' }, { at: '2026-10-01T12:00' });
  LS.add(S, 'oral', { steps: ['brush'] }, { at: '2026-11-03T07:00' });
  assert.deepStrictEqual(CR.history(S.log).map(e => CR.title(e)), ['Eye exam', 'Flu shot', 'Cleaning']);
  assert.deepStrictEqual(CR.history(S.log, 'dental').map(e => e.title), ['Cleaning']);
  assert.ok(S.log.every(e => CR.isCare(e)) && S.log.filter(e => CR.isHistory(e)).length === 3);
});

test('a typed lab value keeps what the number alone would lose', () => {
  assert.deepStrictEqual(CR.readValue('92'), { value: 92, entered: undefined });
  assert.deepStrictEqual(CR.readValue(' 5.40 '), { value: 5.4, entered: '5.40' });
  assert.deepStrictEqual(CR.readValue('<0.3'), { value: 0.3, entered: '<0.3' });
  assert.deepStrictEqual(CR.readValue('1,2'), { value: 1.2, entered: '1,2' });
  assert.strictEqual(CR.readValue('low'), null); assert.strictEqual(CR.readValue(''), null); assert.strictEqual(CR.readValue('12 mg'), null);
  assert.strictEqual(CR.asEntered({ value: 5.4, entered: '5.40', unit: '%' }), '5.40 %');
  assert.strictEqual(CR.asEntered({ value: 92 }), '92');
});

function labs() {
  const S = fresh();
  const add = (name, value, unit, day, more) => LS.add(S, 'metric', Object.assign({ name, value, unit }, more), { at: day + 'T08:00' });
  add('ApoB', 91, 'mg/dL', '2026-06-01', { method: 'Lab A', reference: '<90' });
  add('ApoB', 82, 'mg/dL', '2026-12-01', { method: 'Lab A', reference: '<90' });
  add('LDL-C', 118, 'mg/dL', '2026-06-01', { method: 'Lab A' });
  add('LDL-C', 2.9, 'mmol/L', '2026-12-01', { method: 'Lab B' });
  add('hs-CRP', 0.8, 'mg/L', '2026-06-01', { method: 'Home kit' });
  add('hs-CRP', 0.3, 'mg/L', '2026-12-01', { method: 'Lab A', entered: '<0.3' });
  LS.add(S, 'metric', { name: 'Day demand', value: 4, unit: '/5' }, { at: '2026-12-01T21:00', src: 'review' });
  return S;
}

test('a lab is compared only with an earlier result of the same test in the same unit', () => {
  const G = CR.labs(labs().log), by = {}; G.forEach(g => { by[g.name] = g; });
  assert.deepStrictEqual(Object.keys(by).sort(), ['ApoB', 'LDL-C', 'hs-CRP']); // the evening review's day rating is not a lab
  assert.strictEqual(by.ApoB.change, -9); assert.strictEqual(by.ApoB.prev.value, 91); assert.strictEqual(by.ApoB.mixed, false); assert.strictEqual(by.ApoB.otherSource, false);
  assert.strictEqual(by['LDL-C'].latest.unit, 'mmol/L'); assert.strictEqual(by['LDL-C'].prev, null); assert.strictEqual(by['LDL-C'].change, null); assert.strictEqual(by['LDL-C'].mixed, true);
  assert.strictEqual(by['hs-CRP'].change, null); assert.strictEqual(by['hs-CRP'].prev.value, 0.8); assert.strictEqual(by['hs-CRP'].otherSource, true); // "<0.3" is a limit
  assert.ok(CR.sameUnit('mg/dL', ' MG/dl ') && CR.sameUnit('µmol/L', 'umol/l') && !CR.sameUnit('mg/dL', 'mmol/L'));
});

test('0.78: a result counts for a range under any of the test\'s usual names', () => {
  const m = (name, value, unit, day) => ({ type: 'metric', name, value, unit, day, at: day + 'T08:00' });
  const log = [m('LDL cholesterol', 96, 'mg/dL', '2026-11-01'), m('Blood pressure systolic', 118, 'mmHg', '2026-12-10'), m('Hemoglobin A1c', 5.2, '%', '2026-11-01'),
    m('apob', 74, 'mg/dL', '2026-11-01'), m('Glucose', 132, 'mg/dL', '2026-11-01'), m('HDL', 61, 'mg/dL', '2026-11-01'), m('TG', 80, 'mg/dL', '2026-11-01'), m('Weight', 80, 'kg', '2026-11-01')];
  const r = CR.forRanges(log, RM.LABS, '2026-12-13');
  assert.deepStrictEqual(r.labs['LDL-C'], { value: 96, day: '2026-11-01', unit: 'mg/dL' });
  assert.strictEqual(r.labs['Systolic BP'].value, 118);
  assert.strictEqual(r.labs.HbA1c.value, 5.2);
  assert.strictEqual(r.labs.ApoB.value, 74);
  assert.strictEqual(r.labs['HDL-C'].value, 61);
  assert.strictEqual(r.labs.Triglycerides.value, 80);
  // A glucose result that does not say it was fasting is never held against the fasting range.
  assert.strictEqual(r.labs['Fasting glucose'], undefined);
  assert.strictEqual(r.labs.Glucose.value, 132);
  assert.strictEqual(CR.forRanges([m('Fasting blood glucose', 84, 'mg/dL', '2026-11-01')], RM.LABS, '2026-12-13').labs['Fasting glucose'].value, 84);
  // The roadmap then shows them instead of "not logged yet".
  const R = RM.build({ on: true, start: '2026-12-01', base: {} }, {}, { today: '2026-12-13', labs: r.labs });
  assert.strictEqual(R.labs.find(l => l.name === 'LDL-C').ok, true);
  assert.strictEqual(R.labs.find(l => l.name === 'Systolic BP').value, 118);
  // The newest wins whatever it is called; on the same day the exact name does.
  const two = CR.forRanges([m('LDL', 130, 'mg/dL', '2026-06-01'), m('LDL-C', 99, 'mg/dL', '2026-09-01'), m('LDL', 101, 'mg/dL', '2026-09-01')], RM.LABS, '2026-12-13');
  assert.strictEqual(two.labs['LDL-C'].value, 99);
  // Another unit under another spelling is reported as skipped under the range's name, not judged.
  const mm = CR.forRanges([m('LDL cholesterol', 2.9, 'mmol/L', '2026-12-01')], RM.LABS, '2026-12-13');
  assert.strictEqual(mm.labs['LDL-C'], undefined); assert.strictEqual(mm.skipped['LDL-C'].unit, 'mmol/L');
});

test('a result is judged against a range only in the unit the range is written in', () => {
  const S = labs(), r = CR.forRanges(S.log, RM.LABS, '2026-12-13');
  assert.deepStrictEqual(r.labs.ApoB, { value: 82, day: '2026-12-01', unit: 'mg/dL' });
  assert.deepStrictEqual(r.labs['LDL-C'], { value: 118, day: '2026-06-01', unit: 'mg/dL' }); // the newer mmol/L result is not converted
  assert.deepStrictEqual(r.skipped['LDL-C'], { unit: 'mmol/L', day: '2026-12-01', entered: '2.9 mmol/L' });
  assert.strictEqual(r.skipped.ApoB, undefined);
  assert.strictEqual(CR.forRanges(S.log, RM.LABS, '2026-07-01').labs.ApoB.value, 91); // nothing from the future
  const R = RM.build({ on: true, start: '2026-12-01', base: {} }, {}, { today: '2026-12-13', labs: r.labs });
  assert.strictEqual(R.labs.find(l => l.name === 'LDL-C').value, 118);
});

test('the store keeps the written value beside the number, and drops it when the value is corrected to a plain one', () => {
  const S = fresh();
  const e = LS.add(S, 'metric', { name: 'HbA1c', value: 5.4, entered: '5.40', unit: '%', reference: '4.0-5.6', method: 'Lab A' }, { at: '2026-12-01T08:00' });
  assert.strictEqual(e.entered, '5.40'); assert.strictEqual(e.reference, '4.0-5.6');
  LS.update(S, e.id, { value: 5.5, entered: '' });
  assert.strictEqual(e.value, 5.5); assert.strictEqual(e.entered, undefined); assert.strictEqual(e.unit, '%');
});

test('exports list what was logged, as entered, and nothing for the days between', () => {
  const S = labs();
  LS.add(S, 'oral', { steps: ['brush', 'floss'] }, { at: '2026-12-01T07:00' });
  LS.add(S, 'oral', { steps: ['brush'] }, { at: '2026-12-09T07:00' });
  const gone = LS.add(S, 'eye', { care: 'drops' }, { at: '2026-12-05T10:00' }); LS.remove(S, gone.id);
  const F = {}; LS.files(S).forEach(f => { F[f.name] = f.text; });
  const care = F['lumen-care.csv'].trim().split('\n');
  assert.strictEqual(care[0], 'date,time,type,kind,what,side,severity,left_out_or_prescription,provider,result_as_reported,note,id');
  assert.strictEqual(care.length, 3); // two sessions: no row for the eight days between, none for the removed entry
  assert.ok(/^2026-12-01,07:00,oral,,"brush; floss",/.test(care[1]));
  const lab = F['lumen-labs.csv'].trim().split('\n');
  assert.strictEqual(lab.length, 7); // six results; the day rating stays in lumen-log.csv
  assert.ok(lab.some(l => /^2026-12-01,08:00,hs-CRP,0\.3,<0\.3,mg\/L,,Lab A,/.test(l)));
  assert.ok(lab.some(l => /^2026-12-01,08:00,LDL-C,2\.9,2\.9,mmol\/L,,Lab B,/.test(l)));
  assert.ok(/Day demand/.test(F['lumen-log.csv']) && !/Day demand/.test(F['lumen-labs.csv']));
});

test('a day summary holds only what is there, and care entries merge like any other', () => {
  const S = fresh();
  LS.add(S, 'oral', { steps: ['brush'] }, { at: '2026-12-01T07:00' });
  const o = CR.daySummary(LS.forDay(S, '2026-12-02'));
  assert.deepStrictEqual(o, { oral: [], eye: [], skin: [], symptom: [] });
  const T = fresh(); LS.add(T, 'skin', { routine: 'evening', steps: ['Cleanser'] }, { at: '2026-12-01T21:00' });
  LS.merge(S, T);
  assert.deepStrictEqual(S.log.map(e => e.type).sort(), ['oral', 'skin']);
  assert.deepStrictEqual(Object.keys(LS.summary(S, '2026-12-01')).includes('kcal'), true);
});

test('Trends counts care entries on days with any, and a day without stays unknown', () => {
  const S = fresh();
  LS.add(S, 'oral', { steps: ['brush'] }, { at: '2026-12-01T07:10' });
  LS.add(S, 'oral', { steps: ['brush', 'floss'] }, { at: '2026-12-01T21:10' });
  LS.add(S, 'symptom', { name: 'Headache', severity: 2 }, { at: '2026-12-01T12:00' });
  LS.add(S, 'symptom', { name: 'Cough', severity: 1 }, { at: '2026-12-01T13:00' });
  const o = CR.dayStats(LS.forDay(S, '2026-12-01'));
  assert.strictEqual(o.oral, 2); assert.strictEqual(o.symptom, 2); assert.strictEqual(o.sev, 2);
  assert.strictEqual(o.eye, null); assert.strictEqual(o.skin, null);
  const none = CR.dayStats(LS.forDay(S, '2026-12-02'));
  assert.ok(Object.values(none).every(v => v === null));
});

test('routine reminders: local times, off when empty, quiet once logged today', () => {
  const S = fresh();
  const now = new Date(2026, 11, 1, 6, 0).getTime();
  const days = d => LS.forDay(S, d);
  assert.strictEqual(CR.reminders(S, now, 3, days).length, 0);
  CR.setRemind(S, 'morning', 7 * 60 + 30); CR.setRemind(S, 'oral', 21 * 60);
  let R = CR.reminders(S, now, 3, days);
  assert.strictEqual(R.length, 6);
  assert.ok(R.some(r => r.key === 'c:morning:2026-12-01' && r.at === new Date(2026, 11, 1, 7, 30).getTime() && r.act === 'caream'));
  LS.add(S, 'skin', { routine: 'morning', steps: ['Cleanser'] }, { at: '2026-12-01T05:55' });
  LS.add(S, 'oral', { steps: ['brush'] }, { at: '2026-12-01T05:50' });
  R = CR.reminders(S, now, 3, days);
  assert.ok(!R.some(r => r.key === 'c:morning:2026-12-01'));
  assert.ok(R.some(r => r.key === 'c:morning:2026-12-02'));
  assert.ok(!R.some(r => r.key === 'c:oral:2026-12-01'));
  CR.setRemind(S, 'morning', null);
  assert.ok(!CR.reminders(S, now, 3, days).some(r => r.key.startsWith('c:morning')));
});

test('key markers find results by their usual names, and say which are missing or due', () => {
  const m = (name, value, unit, day) => ({ id: name + day, type: 'metric', name, value, unit, day, at: day + 'T08:00' });
  const log = [m('LDL', 95, 'mg/dL', '2025-01-10'), m('Hemoglobin A1c', 5.2, '%', '2026-06-10'), m('Hemoglobin', 15.1, 'g/dL', '2026-06-10'),
    m('Lp(a)', 40, 'nmol/L', '2019-03-01'), m('Vitamin D, 25-OH', 32, 'ng/mL', '2026-11-01'), { ...m('Mood', 4, '', '2026-11-01'), src: 'review' }];
  const K = CR.markers(log, '2026-12-14'), by = k => K.rows.find(r => r.m.name === k);
  assert.strictEqual(by('LDL-C').status, 'due');
  assert.strictEqual(by('HbA1c').status, 'ok');
  assert.strictEqual(by('HbA1c').latest.name, 'Hemoglobin A1c');
  assert.strictEqual(by('Hemoglobin').latest.value, 15.1);
  assert.strictEqual(by('Lp(a)').status, 'ok');          // once is usually enough
  assert.strictEqual(by('Vitamin D (25-OH)').status, 'ok');
  assert.strictEqual(by('ApoB').status, 'none');
  assert.deepStrictEqual([K.onFile, K.due, K.total], [5, 1, CR.MARKERS.length]);
  // A result dated after "today" is not counted yet.
  assert.strictEqual(CR.markers([m('ApoB', 70, 'mg/dL', '2027-01-01')], '2026-12-14').onFile, 0);
});

test('the evening asks about teeth and skincare only when they are not logged, and keeps a blank unknown', () => {
  const LS = require('../assets/web/js/store.js'), S = LS.migrate({ days: {} }), day = '2026-12-22', L = () => LS.forDay(S, day);
  const ask = names => Object.fromEntries(CR.askList(S, day, L(), names).map(x => [x.k, x]));
  assert.deepStrictEqual(ask().oral.miss, ['morning', 'evening']);
  assert.deepStrictEqual(ask().skin.miss, ['evening'], 'no morning routine, so only tonight');
  assert.strictEqual(S.careNo, undefined, 'asking writes nothing');
  LS.add(S, 'oral', { steps: ['brush'] }, { at: day + 'T07:10' });
  assert.deepStrictEqual(ask().oral.miss, ['evening']);
  CR.setNo(S, day, 'oral', ['evening']);
  assert.deepStrictEqual([ask().oral.miss, ask().oral.no], [[], ['evening']]);
  LS.add(S, 'oral', CR.askEntry(S, 'oral', 'evening', day), { at: day + 'T22:10' });
  assert.deepStrictEqual([ask().oral.no, ask().oral.logged], [[], ['morning', 'evening']], 'an entry wins over a no');
  assert.deepStrictEqual(L()[1].steps, ['brush'], 'floss is never assumed');
  CR.setNo(S, day, 'oral', []); assert.deepStrictEqual(S.careNo, {});
  CR.setRoutine(S, 'morning', ['Wash']); assert.deepStrictEqual(ask().skin.miss, ['morning', 'evening']);
  CR.setRotation(S, 'evening', [{ name: 'Night A', steps: ['One', 'Two'] }, { name: 'Night B', steps: ['Three'] }]);
  LS.add(S, 'skin', { routine: 'evening', night: 'Night A', steps: ['One'] }, { at: '2026-12-20T21:00' });
  assert.strictEqual(ask().skin.night, 'Night B');
  assert.deepStrictEqual(CR.askEntry(S, 'skin', 'evening', day), { routine: 'evening', steps: ['Three'], night: 'Night B' });
  assert.deepStrictEqual(CR.dayStats(LS.forDay(S, '2026-12-19')).oral, null, 'a blank day is unknown, not zero');
  assert.deepStrictEqual(Object.keys(ask(['Brush my teeth', 'Read'])), ['skin'], 'a habit that already asks is not asked twice');
  CR.setAsk(S, 'skin', false); assert.deepStrictEqual(Object.keys(ask()), ['oral']); CR.setAsk(S, 'skin', true); assert.strictEqual(CR.asks(S, 'skin'), true);
});

console.log(n + ' care tests passed');

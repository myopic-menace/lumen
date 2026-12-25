/* Rows on Log: supplements taken together, gratitude inside its check-in (logrows.js). Made-up data. */
'use strict';
const assert = require('assert'), LS = require('../assets/web/js/store.js'), LR = require('../assets/web/js/logrows.js'), QZ = require('../assets/web/js/quiz.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('  ok ' + name); };
const D = '2026-03-18', fresh = () => LS.migrate({ days: {}, units: 'us' });
const supp = (S, name, hm, x) => LS.add(S, 'supplement', Object.assign({ name, dose: 1, unit: 'capsule' }, x), { at: D + 'T' + hm });
const rows = S => LR.rows(S, LS.forDay(S, D)), shape = S => rows(S).map(r => r.group ? r.group.length : r.e.name || r.e.type);

t('supplements at the same minute share one row, and nothing saved changes', () => {
  const S = fresh(); ['A', 'B', 'C'].forEach(x => supp(S, x, '08:00')); const was = JSON.stringify(S);
  assert.deepStrictEqual(shape(S), [3]); assert.strictEqual(LR.names(rows(S)[0].group), 'A, B, C'); assert.strictEqual(JSON.stringify(S), was);
});
t('fifteen minutes from the first is together, later is not', () => {
  const S = fresh(); supp(S, 'A', '08:00'); supp(S, 'B', '08:15'); supp(S, 'C', '08:16'); assert.deepStrictEqual(shape(S), [2, 'C']);
});
t('a drink in between does not split them', () => {
  const S = fresh(); supp(S, 'A', '08:00'); LS.add(S, 'water', { ml: 300 }, { at: D + 'T08:01' }); supp(S, 'B', '08:02'); assert.deepStrictEqual(shape(S), [2, 'water']);
});
t('one supplement stays an ordinary row', () => { const S = fresh(); supp(S, 'A', '08:00'); supp(S, 'B', '20:00'); assert.deepStrictEqual(shape(S), ['A', 'B']); });
t('skipped doses are never counted as taken', () => {
  const S = fresh(); supp(S, 'A', '08:00'); supp(S, 'B', '08:00'); supp(S, 'C', '08:00', { skipped: true }); supp(S, 'D', '08:00', { skipped: true });
  assert.deepStrictEqual(rows(S).map(r => LR.title(S, r.group)), ['2 supplements', '2 supplements skipped']);
});
t('medications are named as such', () => {
  const S = fresh(); LS.saveItem(S, 'supplement', { name: 'Med one', dose: 1, unit: 'tablet', med: true }); LS.saveItem(S, 'supplement', { name: 'Med two', dose: 1, unit: 'tablet', med: true });
  const a = supp(S, 'Med one', '08:00'), b = supp(S, 'Med two', '08:00'), c = supp(S, 'A', '08:00');
  assert.strictEqual(LR.title(S, [a, b]), '2 medications'); assert.strictEqual(LR.title(S, [a, b, c]), '3 supplements and meds'); assert.strictEqual(LR.title(S, [c, c]), '2 supplements');
});
t('the morning\'s gratitude sits in its check-in, one added later does not', () => {
  const S = fresh(); QZ.saveMorning(S, { energy: 3, good: ['Sun', 'Tea'] }, D, D + 'T07:07'); LS.add(S, 'note', { kind: 'gratitude', text: 'A walk' }, { at: D + 'T12:00' });
  const r = rows(S); assert.strictEqual(r.length, 2); assert.strictEqual(r[0].e.type, 'mood'); assert.ok(/Sun/.test(r[0].note.text)); assert.strictEqual(r[1].e.text, 'A walk');
});
t('a morning with only gratitude still shows it, and so does a deleted check-in', () => {
  let S = fresh(); QZ.saveMorning(S, { good: ['Sun'] }, D, D + 'T07:07'); assert.deepStrictEqual(shape(S), ['note']);
  S = fresh(); QZ.saveMorning(S, { energy: 3, good: ['Sun'] }, D, D + 'T07:07'); LS.remove(S, S.log.find(e => e.type === 'mood').id); assert.deepStrictEqual(shape(S), ['note']);
});
t('how often and when, from the 28 days before, never from the day itself', () => {
  const S = fresh(), add = (d, hm) => LS.add(S, 'weight', { kg: 80 }, { at: d + 'T' + hm }); ['2026-03-04', '2026-03-08', '2026-03-12', '2026-03-16'].forEach((d, i) => add(d, '07:0' + i)); add('2026-02-01', '20:00'); add('2026-03-16', '21:00');
  const r = LR.rhythm(LS.ofType(S, 'weight'), D); assert.deepStrictEqual([r.n, r.gap, r.since], [4, 4, 2]); assert.strictEqual(LR.hm(r.min), '07:02');
  add(D, '23:00'); assert.deepStrictEqual(LR.rhythm(LS.ofType(S, 'weight'), D), r); assert.deepStrictEqual(LR.rhythm([], D), { n: 0, gap: 99, min: 720, since: 99 });
});
t('minutes of the day as a time', () => assert.deepStrictEqual([0, 425, 1439, 1500, -5].map(LR.hm), ['00:00', '07:05', '23:59', '23:59', '00:00']));
console.log('logrows.test.js: ' + n + ' tests passed');

// Rotating skincare routines: which night is up, skipped nights, swaps, entries keep the night, import is merge-only.
const assert = require('assert');
const CR = require('../assets/web/js/care.js');
const IG = require('../assets/web/js/ingredients.js');
let pass = 0; function t(name, fn) { fn(); pass++; }
const nights = [{ name: 'Retinol night', steps: ['Cleanser', 'Retinol', 'Moisturizer'] }, { name: 'Peptide night', steps: ['Cleanser', 'Peptide serum', 'Moisturizer'] }, { name: 'Recovery night', steps: ['Cleanser', 'Moisturizer'] }];
function S0() { const S = { care: {} }; CR.setRotation(S, 'evening', nights); return S; }
const e = (day, night, del) => ({ type: 'skin', routine: 'evening', day, at: day + 'T21:30', night, del });

t('a rotation needs two nights with steps', () => {
  const S = { care: {} };
  assert.strictEqual(CR.setRotation(S, 'evening', [{ name: 'Only', steps: ['A'] }, { name: 'Empty', steps: [] }]), null);
  assert.strictEqual(CR.rotation(S, 'evening'), null);
  assert.strictEqual(CR.rotation(S0(), 'evening').length, 3);
});
t('the first night first, then the one after the last logged, even after a skipped night', () => {
  const S = S0();
  assert.strictEqual(CR.rotNight(S, 'evening', '2026-12-14', []).night.name, 'Retinol night');
  assert.strictEqual(CR.rotNight(S, 'evening', '2026-12-14', [e('2026-12-13', 'Retinol night')]).night.name, 'Peptide night');
  // skipped the 14th: on the 15th it is still Peptide night
  assert.strictEqual(CR.rotNight(S, 'evening', '2026-12-15', [e('2026-12-13', 'Retinol night')]).night.name, 'Peptide night');
  assert.strictEqual(CR.rotNight(S, 'evening', '2026-12-15', [e('2026-12-13', 'Retinol night'), e('2026-12-14', 'Recovery night')]).night.name, 'Retinol night');
  // logged today: today stays that night
  const today = CR.rotNight(S, 'evening', '2026-12-14', [e('2026-12-14', 'Peptide night')]);
  assert.strictEqual(today.night.name, 'Peptide night'); assert.ok(today.logged);
  assert.strictEqual(CR.rotNight(S, 'evening', '2026-12-14', [e('2026-12-13', 'Retinol night', true)]).night.name, 'Retinol night');
});
t('swapping tonight lasts only tonight', () => {
  const S = S0(); S.care.skin.pick = { day: '2026-12-14', when: 'evening', i: 2 };
  assert.strictEqual(CR.rotNight(S, 'evening', '2026-12-14', []).night.name, 'Recovery night');
  assert.strictEqual(CR.rotNight(S, 'evening', '2026-12-15', []).night.name, 'Retinol night');
});
t('entries and reminders name the night', () => {
  assert.match(CR.skinText({ routine: 'evening', night: 'Retinol night', steps: ['A', 'B'] }), /Evening routine · Retinol night · 2 steps/);
  const S = S0(); S.log = [];
  CR.setRemind(S, 'evening', 21 * 60);
  const r = CR.reminders(S, new Date(2026, 11, 14, 9, 0).getTime(), 1, () => []);
  assert.ok(r.some(x => x.text === 'Tonight: Retinol night'));
});
t('the import file adds a rotation only when there is none', () => {
  const file = { lumenImport: 1, rotation: { evening: [{ name: 'Retinol night', steps: ['Cleanser', 'Retinol'] }, { name: 'Peptide night', steps: ['Cleanser', 'Peptide serum'] }], morning: [{ name: 'One', steps: ['SPF'] }] } };
  const D = IG.parse(file);
  assert.strictEqual(D.rotation.evening.length, 2); assert.ok(!D.rotation.morning); assert.ok(D.skipped.some(s => /morning rotation/.test(s)));
  const S = { items: { supplement: [], skincare: [] }, care: {} };
  const P = IG.plan(S, D); assert.strictEqual(P.adds, 1);
  IG.apply(S, P, { saveItem() {} });
  assert.strictEqual(CR.rotation(S, 'evening')[1].name, 'Peptide night');
  const S2 = S0(); S2.items = { supplement: [], skincare: [] };
  const P2 = IG.plan(S2, D); assert.strictEqual(P2.adds, 0); assert.strictEqual(P2.same, 1);
  IG.apply(S2, P2, { saveItem() {} });
  assert.strictEqual(CR.rotation(S2, 'evening').length, 3);
});
// 2026-12-14 is a Monday.
const week = [{ name: 'Clay night', days: 0b0010101, steps: ['Cleanser', 'Clay'] }, { name: 'Oat night', days: 0b0001010, steps: ['Cleanser', 'Oat serum'] }, { name: 'Plain night', steps: ['Cleanser'] }];
const on = (S, day, log) => { const r = CR.rotNight(S, 'evening', day, log || []); return r && r.night.name; };
t('nights with weekdays follow the week, whatever was logged or skipped', () => {
  const S = { care: {} }; CR.setRotation(S, 'evening', week);
  const days = [14, 15, 16, 17, 18, 19, 20].map(d => '2026-12-' + d), want = ['Clay night', 'Oat night', 'Clay night', 'Oat night', 'Clay night', 'Plain night', 'Plain night'];
  assert.deepStrictEqual(days.map(d => on(S, d)), want);
  const log = []; assert.deepStrictEqual(days.map(d => { const n = on(S, d, log); log.push(e(d, n)); return n; }), want);
  assert.strictEqual(on(S, '2026-12-16', [e('2026-12-14', 'Oat night')]), 'Clay night');
  assert.strictEqual(on(S, '2026-12-16', [e('2026-12-16', 'Plain night')]), 'Plain night'); // logged tonight wins
  S.care.skin.pick = { day: '2026-12-16', when: 'evening', i: 2 }; assert.strictEqual(on(S, '2026-12-16'), 'Plain night'); assert.strictEqual(on(S, '2026-12-18'), 'Clay night');
});
t('nights without weekdays take turns on the days left, and a day nobody has uses the saved routine', () => {
  const S = { care: {} }; CR.setRotation(S, 'evening', [week[0], { name: 'A', steps: ['a'] }, { name: 'B', steps: ['b'] }]);
  const log = []; assert.deepStrictEqual([14, 15, 16, 17, 18, 19].map(d => { d = '2026-12-' + d; const n = on(S, d, log); log.push(e(d, n)); return n; }), ['Clay night', 'A', 'Clay night', 'B', 'Clay night', 'A']);
  const T = { care: {} }; CR.setRotation(T, 'evening', week.slice(0, 2)); CR.setRoutine(T, 'evening', ['Only cream']);
  assert.strictEqual(on(T, '2026-12-19'), null);
  assert.deepStrictEqual(CR.askEntry(Object.assign(T, { log: [] }), 'skin', 'evening', '2026-12-19'), { routine: 'evening', steps: ['Only cream'] });
});
t('the import file can set the weekdays', () => {
  const D = IG.parse({ lumenImport: 1, rotation: { evening: [{ name: 'Clay night', days: ['mon', 'wed', 'fri'], steps: ['Clay'] }, { name: 'Plain night', steps: ['Cream'] }] } });
  const S = { items: { supplement: [], skincare: [] }, care: {} }, P = IG.plan(S, D);
  assert.deepStrictEqual(P.rows[0].what, ['Clay night (Mon, Wed, Fri), Plain night']);
  IG.apply(S, P, { saveItem() {} });
  assert.strictEqual(on(S, '2026-12-14'), 'Clay night'); assert.strictEqual(on(S, '2026-12-15'), 'Plain night');
});
console.log('rotation tests: ' + pass + ' passed');

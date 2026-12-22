/* Multi-ingredient supplements, the day's ingredient totals and the supplements/skincare import file (ingredients.js). */
'use strict';
const assert = require('assert');
const IG = require('../assets/web/js/ingredients.js');
const LS = require('../assets/web/js/store.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const FILE = {
  lumenImport: 1,
  supplements: [
    { name: 'Immune gummies', brand: 'Acme', form: 'gummy', serving: 3, when: ['morning'],
      ingredients: [{ name: 'Vitamin C', amount: 750, unit: 'mg' }, { name: 'Zinc', amount: 9, unit: 'mg' }, { name: 'Vitamin D3', amount: 1000, unit: 'IU' }] },
    { name: 'Hair capsule', form: 'capsule', when: ['evening'], med: true,
      ingredients: [{ name: 'Biotin', amount: 2500, unit: 'mcg' }, { name: 'Resveratrol', amount: 50, unit: 'mg' }] },
    { name: 'Magnesium', usual: 2, form: 'capsule' },
    { brand: 'no name here' }
  ],
  skincare: [
    { name: 'Gentle cleanser', kind: 'cleanser', when: ['morning', 'evening'], addToRoutine: true },
    { name: 'Retinol serum', kind: 'treatment', when: ['evening'], actives: [{ name: 'Retinol', amount: 0.3, unit: '%' }] },
    { name: 'Sunscreen', kind: 'sunscreen', spf: 50, when: ['morning'] }
  ]
};
const fresh = () => LS.migrate({ days: {} });

t('the file is read, amounts are kept per unit, and a nameless row is left out with a reason', () => {
  const d = IG.parse(JSON.stringify(FILE));
  assert.strictEqual(d.supplements.length, 3);
  assert.deepStrictEqual(d.supplements[0].ings[0], { n: 'Vitamin C', a: 250, u: 'mg' });
  assert.strictEqual(d.supplements[0].usual, 3);
  assert.strictEqual(d.supplements[2].usual, 2);
  assert.deepStrictEqual(d.skipped, ['Supplement 4: no name']);
  assert.strictEqual(d.skincare[1].actives[0].u, '%');
});

t('a file that is not an import file says why', () => {
  assert.throws(() => IG.parse('{nope'), /not valid JSON/);
  assert.throws(() => IG.parse('{"log":[]}'), /not a Lumen import file/);
  assert.throws(() => IG.parse('{"lumenImport":2}'), /newer Lumen/);
  assert.throws(() => IG.parse('{"lumenImport":1}'), /nothing in it that Lumen can add/);
});

t('import adds items with the usual count as the one-tap dose, and adds routine steps only when asked', () => {
  const S = fresh(), P = IG.plan(S, IG.parse(FILE));
  assert.strictEqual(P.adds, 6);
  const done = IG.apply(S, P, LS);
  assert.strictEqual(done.added, 6);
  const g = LS.items(S, 'supplement').find(x => x.name === 'Immune gummies');
  assert.strictEqual(g.dose, 3); assert.strictEqual(g.unit, 'gummies'); assert.strictEqual(g.serving, 3); assert.strictEqual(g.tod, 'morning');
  const m = LS.items(S, 'supplement').find(x => x.name === 'Magnesium');
  assert.strictEqual(m.dose, 2); assert.strictEqual(m.unit, 'capsules'); assert.strictEqual(m.tod, 'anytime');
  assert.strictEqual(LS.items(S, 'supplement').find(x => x.name === 'Hair capsule').med, true);
  assert.deepStrictEqual(S.care.skin, { morning: ['Gentle cleanser'], evening: ['Gentle cleanser'] });
  assert.strictEqual(LS.items(S, 'skincare').length, 3);
  assert.strictEqual(S.log.length, 0);
});

t('import never changes what is already set, only fills in what is missing, and a second run changes nothing', () => {
  const S = fresh();
  LS.saveItem(S, 'supplement', { name: 'immune GUMMIES', dose: 2, unit: 'gummies', tod: 'evening', remind: true, stock: 40 });
  S.care = { skin: { morning: ['Cleanser', 'Moisturizer'] } };
  LS.add(S, 'supplement', { name: 'immune GUMMIES', dose: 2, unit: 'gummies' }, { at: '2026-12-10T08:00' });
  const before = JSON.stringify(S.log);
  IG.apply(S, IG.plan(S, IG.parse(FILE)), LS);
  const g = LS.items(S, 'supplement').filter(x => /immune/i.test(x.name));
  assert.strictEqual(g.length, 1);
  assert.strictEqual(g[0].dose, 2); assert.strictEqual(g[0].tod, 'evening'); assert.strictEqual(g[0].remind, true); assert.strictEqual(g[0].stock, 40);
  assert.strictEqual(g[0].ings.length, 3); assert.strictEqual(g[0].brand, 'Acme');
  assert.deepStrictEqual(S.care.skin.morning, ['Cleanser', 'Moisturizer', 'Gentle cleanser']);
  assert.strictEqual(JSON.stringify(S.log), before);
  const again = IG.plan(S, IG.parse(FILE));
  assert.strictEqual(again.adds + again.fills, 0);
  assert.strictEqual(again.same, 6);
});

t('taking 3 gummies counts every ingredient three times, and a skipped dose counts nothing', () => {
  const S = fresh();
  IG.apply(S, IG.plan(S, IG.parse(FILE)), LS);
  const g = LS.items(S, 'supplement').find(x => x.name === 'Immune gummies');
  const e = LS.logSaved(S, 'supplement', g.id, { at: '2026-12-14T08:00' });
  assert.strictEqual(e.dose, 3); assert.strictEqual(e.ings.length, 3);
  LS.add(S, 'supplement', { name: 'Immune gummies', dose: 3, unit: 'gummies', ings: g.ings, skipped: true }, { at: '2026-12-14T20:00' });
  const s = LS.summary(S, '2026-12-14');
  const c = s.suppIngredients.find(x => x.name === 'Vitamin C');
  assert.strictEqual(c.total, 750); assert.deepStrictEqual(c.from, ['Immune gummies']);
  assert.strictEqual(s.nutrients.find(x => x.key === 'vitC').supp, 750);
  assert.strictEqual(s.nutrients.find(x => x.key === 'vitD').supp, 25);   // 1000 IU of D3 = 25 mcg
  assert.strictEqual(s.nutrients.find(x => x.key === 'vitC').n, 0);   // foods stay foods
  assert.strictEqual(s.nutrients.find(x => x.key === 'iron').supp, undefined);
});

t('the form text reads label lines, and writes them back per serving', () => {
  const p = IG.parseLines('Vitamin C 750 mg\nZinc: 9mg\nVitamin D 25 mcg\nLutein 6\nwhat is this', 3);
  assert.deepStrictEqual(p.bad, ['what is this']);
  assert.deepStrictEqual(p.ings.map(g => [g.n, g.a, g.u]), [['Vitamin C', 250, 'mg'], ['Zinc', 3, 'mg'], ['Vitamin D', 8.333, 'mcg'], ['Lutein', 2, 'mg']]);
  assert.strictEqual(IG.toLines(p.ings.slice(0, 2), 3), 'Vitamin C 750 mg\nZinc 9 mg');
});

t('nutrient names and units convert only where they safely can', () => {
  assert.deepStrictEqual(IG.asNutrient('Calcium (as carbonate)', 0.5, 'g'), { key: 'calcium', v: 500 });
  assert.strictEqual(IG.asNutrient('Calcium', 20, '%'), null);
  assert.strictEqual(IG.asNutrient('Sodium ascorbate', 100, 'mg').key, 'vitC');
  assert.strictEqual(IG.asNutrient('Zinc', 8, 'mg'), null);
  assert.strictEqual(IG.countText(1, 'gummy'), '1 gummy');
  assert.strictEqual(IG.countText(3, 'gummy'), '3 gummies');
});

t('habits come in with their days, and one already on the list is left alone', () => {
  const S = fresh(), D = IG.parse({ lumenImport: 1, habits: [
    { name: 'Stretch', when: 'morning', days: ['mon', 'Wednesday', 'fri'], cue: 'After coffee' }, { name: 'Read a page', when: 'bedtime' },
    { name: 'Tidy desk', perWeek: 3 }, { name: 'Late snacks', avoid: true }, { name: 'Evening stroll', same: ['Evening walk'] }, { name: 'Odd', days: ['noday'] }, { when: 'morning' }] });
  assert.deepStrictEqual(D.skipped, ['Odd: check the days', 'Habit 7: no name']);
  LS.saveItem(S, 'habit', { name: 'Evening walk', perDay: 2 });
  const kept = JSON.stringify(LS.items(S, 'habit')[0]), P = IG.plan(S, D);
  assert.deepStrictEqual(P.rows.map(r => r.act), ['add', 'add', 'add', 'add', 'same']);
  assert.deepStrictEqual(P.rows[0].what, ['Mon, Wed, Fri', 'morning']);
  assert.strictEqual(IG.apply(S, P, LS, { today: '2030-01-07' }).added, 4);
  const by = n => LS.items(S, 'habit').find(x => x.name === n);
  assert.strictEqual(by('Stretch').days, 21); assert.strictEqual(by('Stretch').sched, 'days'); assert.strictEqual(by('Stretch').created, '2030-01-07');
  assert.strictEqual(by('Read a page').tod, 'evening'); assert.strictEqual(by('Tidy desk').perWeek, 3); assert.strictEqual(by('Late snacks').avoid, true);
  assert.strictEqual(JSON.stringify(by('Evening walk')), kept); assert.ok(!by('Evening stroll'));
  assert.strictEqual(IG.plan(S, D).same, 5); assert.strictEqual(S.log.length, 0);
});

console.log(n + ' ingredients tests passed');

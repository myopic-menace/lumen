// Jan 2027: a whole lab report typed or said in one line, and Labs offering to add results once.
const assert = require('assert'), LS = require('../assets/web/js/store.js'), V = require('../assets/web/js/voice.js'), P = require('./page.fixture.js'), app = P.app || P;
const fresh = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us' }), N = { now: '2026-03-18T20:00', day: '2026-03-18', hour: 20, tags: [], doses: () => [] };
const say = s => V.parse(s, fresh(), N), got = s => { const r = say(s); assert.ok(!r.unknown.length && !r.left.length, s + ' ' + JSON.stringify(r.left)); return r.items.map(i => { assert.strictEqual(i.type, 'metric', s); LS.add(fresh(), 'metric', i.fields); return i.fields.name + ' ' + i.fields.value + (i.at ? ' @' + i.at.slice(0, 10) : ''); }).join(', '); };
[
  ['blood work dec 3: LDL 110, HDL 50, A1c 5.5', 'LDL-C 110 @2025-12-03, HDL-C 50 @2025-12-03, HbA1c 5.5 @2025-12-03'], // not December still to come
  ['ldl 110 hdl 50 trig 90 a1c 5.5', 'LDL-C 110, HDL-C 50, Triglycerides 90, HbA1c 5.5'],
  ['fasting labs 2/20/26: glucose 90, insulin 5, tsh 2, vitamin d 30, b12 500', 'Fasting glucose 90 @2026-02-20, Fasting insulin 5 @2026-02-20, TSH 2 @2026-02-20, Vitamin D (25-OH) 30 @2026-02-20, Vitamin B12 500 @2026-02-20'],
  ['total cholesterol 180, non-hdl 130, apob 80, lp(a) 20', 'Total cholesterol 180, Non-HDL cholesterol 130, ApoB 80, Lp(a) 20'],
  ['lipid panel yesterday ldl 100 hdl 50', 'LDL-C 100 @2026-03-17, HDL-C 50 @2026-03-17'], ['blood work: ferritin 80 ng/ml', 'Ferritin 80'], ['a1c 5.5 on march 3rd', 'HbA1c 5.5 @2026-03-03'], ['glucose 90 and a1c 5.2', 'Glucose 90, HbA1c 5.2']
].forEach(a => assert.strictEqual(got(a[0]), a[1], a[0]));
assert.strictEqual(say('blood work: ldl 2.6 mmol/L hdl 1.4 mmol/L').items[0].fields.unit, 'mmol/L');
// Anything not understood is read the usual way, never guessed.
['my labs came back', 'blood work at 9am', 'vitamin d 2000, magnesium 200', 'blood work: ldl 9000', 'blood work feb 31: ldl 100', 'blood work: ferritin 80 mg/dl'].forEach(s => assert.ok(!say(s).items.some(i => i.type === 'metric'), s));
assert.deepStrictEqual(say('ldl 110 and a banana').items.map(i => i.type), ['metric', 'food']); assert.strictEqual(say('chicken, 2 eggs').items.length, 2);

const a = app(fresh(), { clock: { now: new Date('2026-03-18T20:00:00').getTime() } }); a.tab('trends'); a.click('vtopic', 'labs'); assert.deepStrictEqual(a.errors, []);
assert.strictEqual(a.text().split(/Add results/i).length - 1, 1, 'offered once: ' + a.text());
a.click('fopen', 'events'); a.click('xhearlog', 'blood work mar 3: ldl 110, hdl 50'); a.flush(); assert.deepStrictEqual(a.st().log.filter(e => e.type === 'metric').map(e => e.at.slice(0, 10)), ['2026-03-03', '2026-03-03']); assert.deepStrictEqual(a.errors, []);
console.log('labline: ok');

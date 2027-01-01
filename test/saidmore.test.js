// Jan 2027: a run said in two parts, how the night was, stretching, one-off supplements, and sore places easing the plan.
const assert = require('assert'), LS = require('../assets/web/js/store.js'), V = require('../assets/web/js/voice.js'), P = require('./page.fixture.js'), app = P.app || P;
const N = { now: '2026-03-18T20:00', day: '2026-03-18', hour: 20, tags: [], doses: () => [] }, fresh = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us' });
const say = s => V.parse(s, fresh(), N), one = s => { const r = say(s); assert.strictEqual(r.items.length, 1, s); assert.ok(!r.unknown.length && !r.left.length, s); LS.add(fresh(), r.items[0].type, r.items[0].fields, { at: '2026-03-18T19:00', once: r.items[0].once }); return r.items[0]; };
[['went for a run, 3 miles in 28 minutes', 'Run', 28, 4.83], ['ran 3 miles, 28 minutes', 'Run', 28, 4.83], ['walked 30 minutes, 2 miles', 'Walk', 30, 3.22], ['ran 3 miles in 28 minutes', 'Run', 28, 4.83]].forEach(a => { const f = one(a[0]).fields; assert.deepStrictEqual([f.activity, f.min, f.km], a.slice(1), a[0]); });
[['slept badly', 2], ['slept great', 5], ['slept really well', 4], ['barely slept', 1], ['rough night', 2]].forEach(a => assert.deepStrictEqual(one(a[0]).fields, { sleepFeel: a[1] }, a[0]));
assert.strictEqual(one('stretched 10 minutes').fields.name, 'Stretching'); assert.strictEqual(one('cut the grass for 40 min').fields.name, 'Mowing'); assert.strictEqual(one('sore ribs').type, 'symptom'); assert.strictEqual(one('traveled today').fields.name, 'Travel');
[['took vitamin d', 'Vitamin D', undefined, undefined], ['vitamin d3 2000 iu', 'Vitamin D', 2000, 'IU'], ['took a multivitamin', 'Multivitamin', 1, 'capsule'], ['took creatine 5g', 'Creatine', 5, 'g'], ['2 magnesium', 'Magnesium', 2, 'capsule']].forEach(a => { const x = one(a[0]); assert.ok(x.type === 'supplement' && x.once, a[0]); assert.deepStrictEqual([x.fields.name, x.fields.dose, x.fields.unit], a.slice(1), a[0]); });
['vitamin d 2000', 'magnesium 400', 'quit caffeine', 'slept 6 hours'].forEach(s => assert.strictEqual(say(s).items.length, 0, s)); // no unit, or nothing to log
assert.strictEqual(say('walk 20 minutes and a coffee').items.length, 2); assert.strictEqual(say('chicken, 2 eggs').items.length, 2); assert.strictEqual(say('vitamin water').items[0].type, 'food');
// On Log: one tap, and a supplement typed once never joins the daily list.
const a = app(fresh(), { clock: { now: new Date('2026-03-18T20:00:00').getTime() } }); a.tab('log'); a.click('fopen', 'events'); a.click('xhearlog', 'took vitamin d'); a.flush();
assert.ok(a.st().log.some(e => e.type === 'supplement' && e.name === 'Vitamin D')); assert.ok(!LS.items(a.st(), 'supplement').length); assert.deepStrictEqual(a.errors, []);
console.log('saidmore: ok');

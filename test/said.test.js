/* Words for everything that isn't food. Made-up numbers. Run: TZ=America/Denver node test/said.test.js */
'use strict';
const assert = require('assert'), LS = require('../assets/web/js/store.js'), V = require('../assets/web/js/voice.js');
const N = { now: '2026-03-18T20:00', day: '2026-03-18', hour: 20, tags: ['Late screen'], doses: q => [{ type: 'supplement', fields: { name: q.kind + ':' + q.slot }, label: 'x', detail: '' }] }, fresh = (u = 'us') => LS.migrate({ days: {}, imports: [], sample: false, units: u });
let n = 0; const S = fresh(), say = (s, st = S) => V.parse(s, st, N), flat = x => { const f = x.fields; return x.type + ' ' + (f.name || f.site || f.exercise || f.text || f.care || (f.steps || []).join('+') || ''); };
const is = (s, want, st) => { const r = say(s, st).items.map(x => flat(x).trim() + (x.fields.value !== undefined ? ' ' + x.fields.value + ' ' + x.fields.unit : '')); assert.deepStrictEqual(r, [].concat(want), s); n++; };
[['glucose 95', 'metric Glucose 95 mg/dL'], ['fasting glucose 95', 'metric Fasting glucose 95 mg/dL'], ['blood sugar 95 fasting', 'metric Fasting glucose 95 mg/dL'], ['glucose 5.4', 'metric Glucose 5.4 mmol/L'], ['a1c 5.4', 'metric HbA1c 5.4 %'], ['ldl 96', 'metric LDL-C 96 mg/dL'],
  ['temp 101.2', 'metric Body temperature 101.2 °F'], ['my temperature is 99.1', 'metric Body temperature 99.1 °F'], ['temp 38.1', 'metric Body temperature 38.1 °C'], ['oxygen 97%', 'metric Blood oxygen 97 %'], ['pulse 62', 'metric Pulse at rest (manual) 62 bpm'], ['sauna 20 minutes', 'metric Sauna 20 min'],
  ['bp 120/80 pulse 65', ['bp', 'metric Pulse at rest (manual) 65 bpm']], ['waist 34', 'measure waist'], ['waist 34 hips 40', ['measure waist', 'measure hips']], ['weigh 184 and waist 34', ['weight', 'measure waist']],
  ['headache', 'symptom Headache'], ['bad headache and nausea', ['symptom Headache', 'symptom Nausea']], ['chest pain', 'symptom Chest pain'], ['eye drops', 'eye drops'], ['brushed teeth and flossed', 'oral brush+floss'], ['peed', 'urine'], ['pooped', 'stool'],
  ['grateful for a sunny walk, and tea', 'note A sunny walk, and tea'], ['Journal: Had a good day. Ate 2 eggs', 'note Had a good day. Ate 2 eggs'], ['yoga 30 min', 'workout Yoga'], ['late screen', 'dailyTag Late screen'], ['took my morning meds', 'supplement med:morning'], ['took all my supplements', 'supplement supp:'],
  // The unit said is the unit saved, or nothing is.
  ['temp 99 c', []], ['temp 36.6 f', []], ['hdl 5 mmol/l', []], ['a1c 48 mmol/mol', []], ['glucose 5.4 mg/dl', []], ['temp 37 c', 'metric Body temperature 37 °C'],
  // When it was isn't part of it, and none of these is ever a food.
  ['glucose 110 after lunch', 'metric Glucose 110 mg/dL'], ['glucose 140 2 hours after dinner', 'metric Glucose 140 mg/dL'], ['headache after coffee', 'symptom Headache'], ['headache since noon', 'symptom Headache'], ['knee pain 4', 'symptom Knee pain'], ['stomach ache 3/10', 'symptom Stomach ache'],
  ['elbow pain 4', []], ['pooped twice', []], ['brushed the dog', []],
  ['no headache', []], ['height 70', []], ['period started', []], ['temp 300', []], ['temp agency', []], ['bench 225', []]].forEach(a => is(a[0], a[1]));
['sugar cookie', 'leg of lamb', 'chicken breast', 'spinach dip', 'water chestnuts', 'cough drop', 'pound cake'].forEach(s => { assert.ok(say(s).items.every(x => x.type === 'food'), s); n++; });

const lift = s => { const f = say(s).items[0].fields; return f.sets.length + 'x' + f.sets[0].reps + (f.sets[0].kg === undefined ? '' : ' ' + Math.round(f.sets[0].kg * 2.20462)) + ' ' + f.mode; };
[['bench 3x10 at 135', '3x10 135 total'], ['bench 135 3x10', '3x10 135 total'], ['bench 3 sets of 10 at 135 lbs', '3x10 135 total'], ['squat 135x8', '1x8 135 total'], ['bench at 135 for 8', '1x8 135 total'], ['20 pushups', '1x20 bodyweight'], ['pull ups 3x8', '3x8 bodyweight']].forEach(a => { assert.strictEqual(lift(a[0]), a[1], a[0]); n++; });
assert.deepStrictEqual(['stomach ache 3/10', 'knee pain 4', 'headache 8 out of 10', 'headache'].map(x => say(x).items[0].fields.severity), [1, 2, 3, undefined]); n++;
let r = say('bench 3x10 at 135 at 6pm').items[0]; assert.strictEqual(r.at, '2026-03-18T18:00'); r = say('headache at 3pm').items[0]; assert.strictEqual(r.at, '2026-03-18T15:00'); n += 2;
r = say('mood 4 stress 2 energy 3').items; assert.deepStrictEqual([r.length, r[0].fields], [1, { score: 4, stress: 2, energy: 3 }]); n++;
r = say('weight 184.6, body fat 20').items; assert.ok(r.length === 1 && r[0].fields.fatPct === 20 && Math.abs(r[0].fields.kg * 2.20462 - 184.6) < .01); n++;
assert.ok(say('body fat 20').items[0].needs && say('sauna').items[0].needs); n++;
r = say('waist 34').items[0].fields.cm; assert.ok(Math.abs(r - 86.36) < .01); assert.strictEqual(say('waist 86', fresh('metric')).items[0].fields.cm, 86); n++;
// A number joins the history it already has.
const own = fresh(); LS.add(own, 'metric', { name: 'Blood glucose', value: 90, unit: 'mg/dL' }, { at: '2026-03-01T08:00' }); is('glucose 95', 'metric Blood glucose 95 mg/dL', own);
// Everything read can be saved as it is.
['temp 101.2', 'waist 34', 'bad headache', 'eye drops', 'flossed', 'peed', 'pooped', 'yoga 30 min', 'stress 4', '20 pushups', 'bench 3x10 at 135', 'journal: hello there', 'sauna 20 min', '184 lbs'].forEach(s => say(s).items.forEach(x => { LS.add(fresh(), x.type, x.fields, { at: '2026-03-18T08:00' }); n++; }));
// Jan 2027: how it feels, naps, and a workout said in two breaths.
[['tired', { energy: 2 }], ['feeling tired', { energy: 2 }], ['exhausted', { energy: 1 }], ['stressed', { stress: 4 }], ['so stressed out', { stress: 4 }], ['tired and stressed', { energy: 2, stress: 4 }], ['slept badly', { sleepFeel: 2 }], ['slept great', { sleepFeel: 5 }],
  ['sore back', { soreAt: ['back'] }], ['my legs are sore', { soreAt: ['legs'] }], ['sore legs and sore back', { soreAt: ['legs', 'back'] }], ['sore', { sore: 4 }], ['feel great', { score: 5 }]].forEach(a => { const r = say(a[0]).items; assert.deepStrictEqual([r.length, r[0].type, r[0].fields], [1, 'mood', a[1]], a[0]); LS.add(fresh(), 'mood', r[0].fields, { at: '2026-03-18T19:00' }); n++; });
[['sore ribs', []], ['sore neck', 'symptom Neck pain'], ['sore throat', 'symptom Sore throat'], ['took a nap', 'dailyTag Nap'], ['napped 20 minutes', 'dailyTag Nap'], ['took a 20 minute nap', 'dailyTag Nap'], ['cut the grass for 40 min', 'workout Mowing'], ['stretched 10 minutes', 'workout Stretching']].forEach(a => is(a[0], a[1]));
const run = s => { const r = say(s).items; assert.strictEqual(r.length, 1, s); return [r[0].fields.activity, r[0].fields.min, r[0].fields.km]; };
[['went for a run, 3 miles in 28 minutes', ['Run', 28, 4.83]], ['ran 3 miles, 28 minutes', ['Run', 28, 4.83]], ['walked 30 minutes, 2 miles', ['Walk', 30, 3.22]]].forEach(a => { assert.deepStrictEqual(run(a[0]), a[1]); n++; });
['bench 135 for 8, 8, 6', 'bench 135 for 8, 8 and 6', 'bench at 135 for 8/8/6'].forEach(s => { const r = say(s).items; assert.deepStrictEqual([r.length, r[0].fields.sets.map(x => x.reps), Math.round(r[0].fields.sets[2].kg * 2.20462)], [1, [8, 8, 6], 135], s); n++; });
const sup = s => { const r = say(s).items; assert.ok(r.length === 1 && r[0].type === 'supplement' && r[0].once, s); LS.add(fresh(), 'supplement', r[0].fields, { at: '2026-03-18T19:00', once: true }); return [r[0].fields.name, r[0].fields.dose, r[0].fields.unit]; };
[['took vitamin d', ['Vitamin D', undefined, undefined]], ['vitamin d3 2000 iu', ['Vitamin D', 2000, 'IU']], ['took a multivitamin', ['Multivitamin', 1, 'capsule']], ['took creatine 5g', ['Creatine', 5, 'g']], ['fish oil', ['Fish oil', undefined, undefined]], ['2 magnesium', ['Magnesium', 2, 'capsule']]].forEach(a => { assert.deepStrictEqual(sup(a[0]), a[1], a[0]); n++; });
['vitamin d 2000', 'magnesium 400'].forEach(s => is(s, [])); is('traveled today', 'dailyTag Travel');
assert.strictEqual(say('walk 20 minutes and a coffee').items.length, 2); assert.ok(say('chicken, 2 eggs').items.length === 2); n += 2;
console.log(n + ' said checks passed');

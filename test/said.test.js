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
  ['elbow pain 4', ['symptom Elbow pain']], ['pooped twice', []], ['brushed the dog', []],
  ['no headache', []], ['height 70', []], ['period started', []], ['temp 300', []], ['temp agency', []], ['bench 225', []]].forEach(a => is(a[0], a[1]));
['sugar cookie', 'leg of lamb', 'chicken breast', 'spinach dip', 'water chestnuts', 'pound cake'].forEach(s => { assert.ok(say(s).items.every(x => x.type === 'food'), s); n++; });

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
// 0.151.2: sets said as a list of reps, how someone feels, and numbers shown the way they were said.
const sets = q => say(q).items.map(x => [x.type, x.fields.exercise, (x.fields.sets || []).map(y => +y.reps + (y.kg ? '@' + Math.round(y.kg * 2.20462) : '')).join(' ')].join(' '));
[['push ups 20, 10, 8', 'strength Push-up 20 10 8'], ['leg press 180 lb 10 10 8', 'strength Leg press 10@180 10@180 8@180'], ['leg press 10, 10, 8 at 180', 'strength Leg press 10@180 10@180 8@180'], ['dips 8 8 8', 'strength Dip 8 8 8']].forEach(x => { assert.deepStrictEqual(sets(x[0]), [x[1]], x[0]); n++; });
[['feeling stressed', { stress: 4 }], ['feeling overwhelmed', { stress: 5 }], ['feeling tired', { energy: 2 }], ['feeling exhausted', { energy: 1 }], ['feeling good', { score: 4 }]].forEach(x => { const q = say(x[0]).items; assert.deepStrictEqual([q.length, q[0].type, q[0].fields], [1, 'mood', x[1]], x[0]); n++; });
r = say('mile in 12:30').items[0]; assert.deepStrictEqual([r.fields.value, r.fields.entered, r.detail], [12.5, '12:30', '12:30 min']); r = say('grip strength 90 lb').items[0]; assert.deepStrictEqual([r.fields.value, r.detail], [40.8, '90 lb, 40.8 kg']); n += 2;
r = say('4-7-8 for 3 minutes').items[0]; assert.deepStrictEqual([r.type, r.fields], ['breath', { pattern: '4-7-8', min: 3 }]); LS.add(fresh(), r.type, r.fields, { at: '2026-03-18T20:00' }); assert.strictEqual(say('40g protein shake').items[0].fields.protein, 40); n += 2;
// A saved food without a unit is a serving, never the word "undefined", and days that saved the word are put right.
const dp = fresh(); LS.saveItem(dp, 'food', { name: 'Dr. Pepper' }); r = say('dr pepper', dp).items[0]; assert.ok(r.fields.unit !== 'undefined' && !/undefined/.test(r.detail), r.detail);
const old = fresh(); old.items.food.push({ id: 'f1', name: 'Chips', unit: 'undefined' }); LS.add(old, 'food', { name: 'Chips', meal: 'snack', qty: 1, unit: 'undefined' }, { at: '2026-03-17T12:00' }); LS.migrate(old); assert.ok(old.log[0].unit === 'serving' && !('unit' in old.items.food[0])); n += 2;
// 0.151.4 on: the weight before a list of reps, sore muscles, how a day feels, and words that are no food.
[['bench press 135 for 10, 10, 8', 'strength Bench press 10@135 10@135 8@135'], ['bench press 135 for 10', 'strength Bench press 10@135']].forEach(x => { assert.deepStrictEqual(sets(x[0]), [x[1]], x[0]); n++; });
[['sore legs', 'symptom Sore legs'], ['my quads are sore', 'symptom Sore quads'], ['type 4', 'stool'], ['moisturizer', []], ['vape', []], ['fasted', []], ['movie night with megan', []]].forEach(x => { is(x[0], x[1]); assert.ok(!say(x[0]).unknown.length, x[0]); });
[['feeling anxious', { stress: 4 }], ['feeling calm', { stress: 1 }], ['feeling happy', { score: 4 }], ['bad day', { score: 2 }], ['great day', { score: 5 }]].forEach(x => { assert.deepStrictEqual(say(x[0]).items.map(i => i.fields), [x[1]], x[0]); n++; });
r = say('yoga at 9 for an hour').items[0]; assert.deepStrictEqual([r.at, r.fields.min], ['2026-03-18T09:00', 60]); n++;
assert.ok(say('coffee and i had toast').items.length === 2 && say('crab legs').items[0].type === 'food'); n++;
// "Except" leaves the named one out of the list. It never logs the named one alone.
const med = fresh(), names = ['Melatonin', 'Iron', 'Zinc']; names.forEach(x => LS.saveItem(med, 'supplement', { name: x, dose: 1, unit: 'capsule' }));
const exc = q => V.parse(q, med, Object.assign({}, N, { doses: () => names.map(x => ({ type: 'supplement', fields: { name: x }, label: x, detail: '' })) }));
[['took my meds except melatonin', 'Iron Zinc'], ['took all my supplements but not iron and zinc', 'Melatonin'], ['took my morning pills without iron', 'Melatonin Zinc'], ['took my meds except something else', ''], ['took my meds', 'Melatonin Iron Zinc']].forEach(x => { assert.strictEqual(exc(x[0]).items.map(i => i.fields.name).join(' '), x[1], x[0]); n++; });
// A second length is the same exercise again, and a length is never food.
const ex2 = q => say(q).items.map(x => x.type + ' ' + (x.fields.activity || x.fields.name) + ' ' + x.fields.min + (x.at ? ' ' + x.at.slice(11) : ''));
[['walked 20 min this morning and 15 min after lunch', ['cardio Walk 20 08:00', 'cardio Walk 15 13:15']], ['yoga 30 min and then another 10 min', ['workout Yoga 30', 'workout Yoga 10']], ['two 10 minute walks', ['cardio Walk 20']], ['5k run 28:30', ['cardio Run 29']], ['15 min after lunch', []]].forEach(x => { assert.deepStrictEqual(ex2(x[0]), x[1], x[0]); n++; });
r = say('weight this morning 182.4').items[0]; assert.ok(r.type === 'weight' && r.at === '2026-03-18T08:00'); n++;
[['feeling sick', 'symptom Feeling sick'], ['cant sleep', 'symptom Trouble sleeping'], ['eye twitch', 'symptom Eye twitch'], ['hungover', 'symptom Hangover'], ['pt test', []]].forEach(x => is(x[0], x[1]));
assert.ok(/Egg McMuffin/.test(say('egg mcmuffin').items[0].label) && say('baja blast').items[0].fields.kcal < 200); n++;
// Another one, the place before the food, and how someone feels without "feeling".
const foodOf = q => say(q).items.map(x => x.label + (x.at ? ' ' + x.at.slice(11) : ''));
[['a beer at 5 and another at 7', ['Beer 17:00', 'Beer 19:00']], ['we got chipotle, i had a chicken burrito', ['Chipotle chicken burrito']], ['had nothing but water', ['Water']]].forEach(x => { assert.deepStrictEqual(foodOf(x[0]), x[1], x[0]); n++; });
[['super tired today', { energy: 2 }], ['low energy', { energy: 2 }], ['stress is high', { stress: 4 }]].forEach(x => { assert.deepStrictEqual(say(x[0]).items.map(i => i.fields), [x[1]], x[0]); n++; });
['lights out at 10:30', 'foam rolled', 'i took a shower', 'did 3 sets of lat pulldowns at 120', 'went to bed at 11', 'great workout', 'delete my last beer', 'change my weight to 181'].forEach(q => { const z = say(q); assert.ok(!z.items.length && !z.unknown.length && z.other, q); n++; });
is('pulse 58 bp 118/76', ['metric Pulse at rest (manual) 58 bpm', 'bp']); is('down to 180.5', 'weight'); is('loose stool', 'stool'); is('my head hurts', 'symptom Headache'); is('walked to work', 'cardio');
// The amount said with a supplement is not part of its name.
const mg = fresh(); LS.saveItem(mg, 'supplement', { name: 'Magnesium Glycinate', dose: 1, unit: 'capsule' }); LS.saveItem(mg, 'supplement', { name: 'Vitamin D-5,000', dose: 1, unit: 'capsule' });
r = say('magnesium 400mg', mg).items[0].fields; assert.deepStrictEqual([r.name, r.dose, r.unit], ['Magnesium Glycinate', 400, 'mg']); r = say('vitamin d 5000', mg).items[0].fields; assert.deepStrictEqual([r.name, r.dose, r.unit], ['Vitamin D-5,000', 1, 'capsule']); n += 2;
console.log(n + ' said checks passed');

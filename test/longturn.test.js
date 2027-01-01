/* When the roadmap swaps one way for another after weeks without change, and when it must not. Made-up people only. */
'use strict';
const assert = require('node:assert/strict'), L = require('../assets/web/js/longplan.js');
const { weeks } = require('./roadpeople.fixture.js');
const B = { mod: 80, vig: 0, str: 25, steps: 5000, sd: 25, h: 7.4, bpm: 70 }, WHO = { age: 40, sex: 'm', okHard: true, push: 12 };
const old = [{ k: 'easy', area: 'cardio', to: 90, goal: 90, ask: 90, wk: 9 }, { k: 'strength', area: 'strength', way: 'gym', to: 30, goal: 30, ask: 30, wk: 9 }];
const run = (o, prev) => L.plan({ who: WHO, weeks: weeks(B, 13).map((w, i) => i === 12 ? { ...w, ...o.last } : w), sickNow: o.sick }, { slots: 2, mon: '2026-12-14', res: { strength: 'held', cardio: 'held' } }, { steps: old, ...prev });
const get = (q, a) => q.steps.find(s => s.area === a);

let q = run({}); assert.equal(get(q, 'strength').way, 'home'); assert.equal(get(q, 'cardio').k, 'steps');
// Ill now, just back from illness or a trip, or after a busy week: the same way as before.
for (const o of [{ sick: true }, { last: { sick: true, mod: 5, str: 0 } }, { last: { away: true, mod: 5, str: 0 } }, { last: { quiet: 4, free: 7, mod: 60 } }]) {
  q = run(o); assert.equal(get(q, 'strength').way, 'gym', JSON.stringify(o)); assert.equal(get(q, 'cardio').k, 'easy', JSON.stringify(o)); assert.ok(q.steps.every(s => !s.turn));
}
// A way set aside because it never fit does not come back as the new one.
q = run({}, { rest: { steps: 6 } }); assert.notEqual(get(q, 'cardio').k, 'steps');
// A week in which the way was hardly done does not count against it.
q = run({ last: { mod: 75, str: 5 } }, { steps: old.map(s => ({ ...s, wk: 3 })) }); assert.equal(get(q, 'strength').wk, 3); assert.equal(get(q, 'cardio').wk, 4);
console.log('longturn: ok');

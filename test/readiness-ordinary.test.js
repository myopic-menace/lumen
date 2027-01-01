/* A spell of illness that is over stays out of the normal Readiness compares with; a new normal doesn't. */
'use strict';
const assert = require('assert'), SC = require('../assets/web/js/score.js'), T = '2026-12-01';
let s = 11; const u = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
const score = (ill, today) => { let sum = 0; for (let p = 0; p < 60; p++) { const X = {}; for (let i = 75; i >= 0; i--) { const b = ill(i); X[SC.addDays(T, -i)] = { total: 27000, timeInBed: 29000, src: 'ring', hrSource: 'ring', hrvSource: 'ring', hrAvg: 60 + 3 * g() + b * 10, hrv: 40 * Math.exp(0.12 * g() - b * 0.4) }; } if (today) Object.assign(X[T], today); sum += SC.readiness(X, T, {}).score; } return sum / 60; };
const hard = { hrAvg: 66, hrv: 33 }, well = score(() => 0, hard), after = score(i => +(i >= 15 && i < 22), hard);
assert.ok(after - well < 15, 'two weeks after an illness a strained night still reads strained: ' + after + ' against ' + well);
console.log('ok - an illness that is over no longer hides strain');
const a = score(i => +(i < 20)), b = score(i => +(i < 45));
assert.ok(b > a + 20 && b > 45, 'a level that stays becomes the normal: ' + a + ' ' + b);
console.log('ok - a level that stays becomes the normal');

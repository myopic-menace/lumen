/* Widget snapshot policy; exercise the function the phone bridge calls. */
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const base = __dirname + '/../assets/web/js/';
const ctx = vm.createContext({ S: { days: {} }, scores: () => ({ readiness: { score: null } }) });
vm.runInContext(fs.readFileSync(base + 'score.js', 'utf8'), ctx);
ctx.SC = ctx.LumenScore;
const app = fs.readFileSync(base + 'app.js', 'utf8');
vm.runInContext(app.slice(app.indexOf('  function healthWidgetData'), app.indexOf('  function takeActions')), ctx);
const day = '2026-12-13', prev = '2026-12-12';
const snap = () => JSON.parse(JSON.stringify(ctx.healthWidgetData(day)));
assert.equal(snap(), null);
ctx.S.days = {
  [day]: { steps: 5000 },
  [prev]: { total: 27480, hrv: 51, hrvCount: 20, hrRest: 54, hrAvg: 57 }
};
assert.deepEqual(snap(), { day: prev, readiness: null, partial: false, sleep: '7h 38m', hrv: 51, heart: 54, resting: true });
ctx.S.days[day] = { total: 25200, hrAvg: 59, hrCount: 18, hrv: 66, hrvCount: 1 };
ctx.scores = d => ({ readiness: { score: d === day ? 82 : null, partial: d === day } });
assert.deepEqual(snap(), { day, readiness: 82, partial: true, sleep: '7h 00m', hrv: null, heart: 59, resting: false });
ctx.S.sample = true;
assert.equal(snap(), null);
delete ctx.S.sample;
ctx.S.days = { '2026-10-01': { total: 28000 } };
ctx.scores = () => ({ readiness: { score: null } });
assert.equal(snap(), null);
console.log('5 health widget snapshot checks passed');

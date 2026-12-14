/* One shape for night and day numbers from every source, with the impossible ones left out (sources.js). */
'use strict';
const assert = require('assert');
const SR = require('../assets/web/js/sources.js');
const RG = require('../assets/web/js/ring.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

t('real readings pass unchanged, and each gets the batch source when it has none', () => {
  const r = SR.check({ '2026-12-14': { timeInBed: 30000, total: 27000, deep: 5000, rem: 6000, light: 16000, hrv: 48, hrLow: 50, hrAvg: 56, resp: 14.2, tempC: 35.1 } }, 'ring');
  assert.strictEqual(r.dropped.length, 0);
  const d = r.days['2026-12-14'];
  assert.strictEqual(d.hrv, 48); assert.strictEqual(d.hrvSource, 'ring'); assert.strictEqual(d.sleepSource, 'ring');
});

t('impossible readings are left out and reported, the rest of the night is kept', () => {
  const r = SR.check({ '2026-12-14': { timeInBed: 30000, total: 27000, hrv: 900, hrLow: 4, hrAvg: 55, spo2: 140, steps: -3 } }, 'ring');
  const d = r.days['2026-12-14'];
  assert.deepStrictEqual(r.dropped.map(x => x.k).sort(), ['hrLow', 'hrv', 'spo2', 'steps']);
  assert.strictEqual(d.hrv, undefined); assert.strictEqual(d.hrAvg, 55); assert.strictEqual(d.total, 27000);
});

t('stages that add up to more than the night are dropped, and the night says it has no stages', () => {
  const r = SR.check({ '2026-12-14': { timeInBed: 20000, total: 19000, deep: 9000, rem: 9000, light: 9000, awake: 1000 } }, 'hc');
  const d = r.days['2026-12-14'];
  assert.strictEqual(d.deep, undefined); assert.strictEqual(d.awake, undefined); assert.strictEqual(d.stagesMissing, true);
  assert.strictEqual(d.timeInBed, 20000); assert.strictEqual(d.total, 19000);
});

t('a lowest heart rate above the average is not trusted', () => {
  const r = SR.check({ '2026-12-14': { hrLow: 70, hrAvg: 55 } });
  assert.strictEqual(r.days['2026-12-14'].hrLow, undefined);
});

t('the original batch is not changed', () => {
  const src = { '2026-12-14': { hrv: 900 } };
  SR.check(src, 'ring');
  assert.strictEqual(src['2026-12-14'].hrv, 900);
});

t('each number says where it came from, grouped by source', () => {
  const rec = { total: 27000, timeInBed: 28000, sleepSource: 'ring', hrv: 48, hrvSource: 'ring', steps: 9000, stepsSource: 'com.example.fit', sleepEstimated: true, src: 'ring' };
  const G = SR.bySource(rec, p => p === 'com.example.fit' ? 'Example Fit' : p);
  assert.deepStrictEqual(G.map(g => g.source), ['Your ring, read by Lumen', 'Example Fit via Health Connect']);
  assert.ok(G[0].fields.find(f => f.k === 'total').estimated);
});

t('ring nights checked first still merge as before', () => {
  const days = {};
  RG.merge(days, SR.check({ '2026-12-14': { timeInBed: 30000, total: 27000, hrv: 48, hrvSource: 'ring', sleepSource: 'ring' } }, 'ring').days);
  assert.strictEqual(days['2026-12-14'].hrv, 48); assert.strictEqual(days['2026-12-14'].src, 'ring');
});

console.log(n + ' sources tests passed');

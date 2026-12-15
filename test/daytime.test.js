/* Daytime readings from the ring (0.51): workout detection, stressed and restorative time, resilience and the
   still-heart-rate nudge threshold (daytime.js). */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert');
const DT = require('../assets/web/js/daytime.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function addDays(day, k) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); }
// A calm day: 96 still bins (8 hours) at hr 62 / rmssd 40, with a bit of spread.
function calm(hrAdd, rmAdd, extra) {
  const b = [];
  for (let i = 0; i < 96; i++) b.push([480 + i * 5, 62 + (i % 5) - 2 + (hrAdd || 0), 40 + (i % 7) - 3 + (rmAdd || 0), 12, 12]);
  return b.concat(extra || []);
}

t('moves: 20 minutes at 6 MET is a workout, 5 minutes is not', () => {
  const base = Date.UTC(2026, 11, 10, 17, 0, 0) / 1000; // 10:00 Denver
  const toUnix = ts => base + ts / 10;
  const ev = [];
  // one activity event per minute, each with one MET reading
  for (let m = 0; m < 60; m++) ev.push({ tag: 0x50, ts: (m + 1) * 600, met: [m >= 10 && m < 30 ? 6 : m >= 40 && m < 45 ? 6 : 1.2] });
  const mv = DT.moves(ev, toUnix, base - 60, 80);
  const day = Object.keys(mv);
  assert.deepStrictEqual(day, ['2026-12-10']);
  assert.strictEqual(mv['2026-12-10'].length, 1);
  const w = mv['2026-12-10'][0];
  assert.strictEqual(w.min, 20);
  assert.strictEqual(w.start, '2026-12-10T10:10');
  assert.strictEqual(w.kcal, Math.round(5 * 80 * 20 / 60));
});

t('baseline needs 40 still bins', () => {
  assert.strictEqual(DT.baseline({ '2026-12-10': { hrDay: calm().slice(0, 30) } }, '2026-12-10'), null);
  const B = DT.baseline({ '2026-12-10': { hrDay: calm() } }, '2026-12-10');
  assert.strictEqual(B.hr, 62);
});

t('classify: a tense afternoon reads as stressed time, a calm one as restorative', () => {
  const days = {};
  for (let i = 1; i <= 10; i++) days[addDays('2026-12-10', -i)] = { hrDay: calm() };
  const tense = [];
  for (let i = 0; i < 36; i++) tense.push([1200 + i * 5, 80, 22, 12, 12]); // 3 hours of high hr, low hrv, still
  days['2026-12-10'] = { hrDay: calm(0, 0, tense) };
  const c = DT.classify(days, '2026-12-10');
  assert.ok(c.stressMin >= 180, 'stress ' + c.stressMin);
  assert.strictEqual(c.stressDay, 'stressful');
  // moving bins never count as stress
  const moving = tense.map(b => [b[0], b[1], b[2], 40, 40]);
  days['2026-12-10'] = { hrDay: calm(0, 0, moving) };
  assert.ok(DT.classify(days, '2026-12-10').stressMin < 30);
  days['2026-12-10'] = { hrDay: calm(-4, 12) };
  const r = DT.classify(days, '2026-12-10');
  assert.ok(r.restoreMin > r.stressMin);
  assert.strictEqual(r.stressDay, 'restored');
  assert.ok(DT.apply(days, '2026-12-10'));
  assert.strictEqual(days['2026-12-10'].stressSource, 'ring');
});

t('apply drops bins older than three weeks', () => {
  const days = { '2026-11-01': { hrDay: calm() }, '2026-12-10': { hrDay: calm() } };
  DT.apply(days, '2026-12-10');
  assert.strictEqual(days['2026-11-01'].hrDay, undefined);
  assert.ok(days['2026-12-10'].hrDay);
});

t('resilience needs a week, then levels from readiness, restoring and load', () => {
  const days = {};
  for (let i = 0; i < 6; i++) days[addDays('2026-12-10', -i)] = { stressMin: 20, restoreMin: 90, stressSource: 'ring' };
  assert.strictEqual(DT.resilience(days, '2026-12-10', () => 80), null);
  days['2026-12-10'].resilience = 'solid';
  assert.deepStrictEqual(DT.resilience(days, '2026-12-10', () => 80), { level: 'solid', imported: true });
  for (let i = 0; i < 14; i++) days[addDays('2026-12-10', -i)] = { stressMin: 20, restoreMin: 90, stressSource: 'ring' };
  const r = DT.resilience(days, '2026-12-10', () => 82);
  assert.ok(DT.LEVELS.indexOf(r.level) >= 2, r.level);
  const low = DT.resilience(Object.fromEntries(Object.keys(days).map(k => [k, { stressMin: 240, restoreMin: 0, stressSource: 'ring' }])), '2026-12-10', () => 50);
  assert.strictEqual(low.level, 'limited');
});

t('alert bpm: well above your still normal, 30 over resting, 75 to 130', () => {
  const days = { '2026-12-10': { hrDay: calm() } };
  assert.strictEqual(DT.alertBpm(days, '2026-12-10', 50), Math.max(62 + 15, 80));
  assert.strictEqual(DT.alertBpm(days, '2026-12-10', 120), 130);
  assert.strictEqual(DT.alertBpm({}, '2026-12-10', 50), null);
});

console.log('daytime: ' + n + ' tests passed');

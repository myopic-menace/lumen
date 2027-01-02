/* Daytime readings from the ring (0.51): workout detection, stressed and restorative time and the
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

t('alert bpm: well above your still normal, 30 over resting, 75 to 130', () => {
  const days = { '2026-12-10': { hrDay: calm() } };
  assert.strictEqual(DT.alertBpm(days, '2026-12-10', 50), Math.max(62 + 15, 80));
  assert.strictEqual(DT.alertBpm(days, '2026-12-10', 120), 130);
  assert.strictEqual(DT.alertBpm({}, '2026-12-10', 50), null);
});

// A day whose still heart rate is 8 beats higher from noon to 6 PM, every day.
function shaped(add, from, to) {
  const b = [];
  for (let m = 420; m < 1320; m += 10) { const pm = m >= 720 && m < 1080, hit = add && m >= from && m < to; b.push([m, 66 + (pm ? 8 : 0) + (m / 10 % 5) - 2 + (hit ? add : 0), 40 - (pm ? 6 : 0) + (m / 10 % 7) - 3 - (hit ? 12 : 0), 12, 12]); }
  return b;
}
function shapedDays(today) { const D = {}; for (let i = 1; i <= 14; i++) D[addDays('2026-12-10', -i)] = { hrDay: shaped() }; D['2026-12-10'] = { hrDay: today }; return D; }

t('stress: an afternoon that always runs higher is not stress, a tense hour is, at any time of day', () => {
  assert.strictEqual(DT.classify(shapedDays(shaped()), '2026-12-10').stressMin, 0);
  for (const from of [480, 840]) { const c = DT.classify(shapedDays(shaped(14, from, from + 120)), '2026-12-10'); assert.ok(c.stressMin >= 50, from + ': ' + c.stressMin); }
});

t('stress: a day saved by the older rule is counted again beside new ones, and stays as saved', () => {
  const D = shapedDays(shaped()), old = D['2026-12-10']; Object.assign(old, { stressMin: 90, stressSource: 'ring' });
  assert.strictEqual(DT.stressed(D, '2026-12-10'), 0);
  assert.strictEqual(old.stressMin, 90);
  assert.strictEqual(DT.stressed({ a: { stressMin: 90, stressSource: 'export' } }, 'a'), 90);
  assert.strictEqual(DT.stressed({ a: { stressMin: 90, stressSource: 'ring' } }, 'a'), 90); // its readings are gone
  assert.strictEqual(DT.stressed({ a: {} }, 'a'), null);
  DT.apply(D, '2026-12-10');
  assert.deepStrictEqual([old.stressMin, old.stressHow], [0, 2]);
});

t('bins: HRV is the same when a second kind of beats lies over the first', () => {
  const ev = (tag, off) => { const l = []; for (let i = 0; i < 40; i++) l.push({ tag, ts: 6000 + i * 70 + off, ibi: [800, 830, 800, 830, 800, 830] }); return l; }, toUnix = ts => Date.UTC(2026, 11, 10, 17) / 1000 + ts / 10;
  const one = DT.bins(ev(0x80, 0), toUnix, [], 0)['2026-12-10'], two = DT.bins(ev(0x80, 0).concat(ev(0x60, 4)), toUnix, [], 0)['2026-12-10'];
  const at = l => l.find(b => b[0] === 610)[2];
  assert.strictEqual(at(one), 30); assert.strictEqual(at(two), 30);
});

t('bins: a scatter of beats, or a few that jump off both sides, is no heart rate', () => {
  const toUnix = ts => Date.UTC(2026, 11, 10, 17) / 1000 + ts / 10, ev = (min, ibi, k) => { const l = []; for (let i = 0; i < k; i++) l.push({ tag: 0x80, ts: min * 600 + 300 + i * 60, ibi }); return l; };
  const at = l => DT.bins(l, toUnix, [], 0)['2026-12-10'].map(b => [b[0] - 600, b[1]]), calm = [640, 650, 640, 650, 640, 650];
  const around = ev(0, calm, 20).concat(ev(10, calm, 20));
  assert.deepStrictEqual(at(around.concat(ev(5, [934, 568, 582, 1472, 1442, 1173], 2))), [[0, 93], [10, 93]]);   // scatter
  assert.deepStrictEqual(at(around.concat(ev(5, [1310, 1320, 1310, 1320, 1310, 1320], 2))), [[0, 93], [10, 93]]); // 12 slow beats between 93 and 93
  assert.deepStrictEqual(at(around.concat(ev(5, [1000, 1010, 1000, 1010, 1000, 1010], 30))).length, 3);            // a real quiet spell, 180 beats
  assert.deepStrictEqual(at(ev(0, calm, 20).concat(ev(5, [500, 510, 500, 510, 500, 510], 2))).length, 2);          // the start of a walk
});

console.log('daytime: ' + n + ' tests passed');

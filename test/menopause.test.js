/* Menopause insights (0.51, menopause.js): cycle signs, symptom trends and nights with hot flashes. */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert');
const CY = require('../assets/web/js/cycle.js');
const MN = require('../assets/web/js/menopause.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function add(d, k) { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); }
const TODAY = '2026-12-15';
function period(log, start) { for (let i = 0; i < 4; i++) log.push({ type: 'cycle', day: add(start, i), flow: 'medium' }); }

t('stage defaults to regular cycles', () => {
  assert.strictEqual(MN.stage({}), 'cycling');
  assert.strictEqual(MN.stage({ cycle: { stage: 'peri' } }), 'peri');
  assert.strictEqual(MN.stage({ cycle: { stage: 'nonsense' } }), 'cycling');
});

t('signs: swinging lengths and a long gap', () => {
  const log = []; let d = '2025-12-01';
  [24, 35, 26, 40, 65, 28].forEach(L => { period(log, d); d = add(d, L); });
  period(log, d);
  const s = MN.signs(CY.periods(log, TODAY), TODAY);
  assert.deepStrictEqual(s.lengths, [24, 35, 26, 40, 65, 28]);
  assert.ok(s.swings >= 4, 'swings ' + s.swings);
  assert.strictEqual(s.longGaps, 1);
  assert.ok(/a week or more/.test(s.text[0]));
});

t('signs: a year without a period', () => {
  const log = []; period(log, '2025-10-01');
  const s = MN.signs(CY.periods(log, TODAY), TODAY);
  assert.ok(s.year);
  assert.ok(s.text.some(x => /Twelve months/.test(x)));
  assert.strictEqual(MN.signs([], TODAY), null);
});

t('symptom trend: last 30 days against the 30 before', () => {
  const log = [];
  for (let i = 0; i < 10; i++) log.push({ type: 'cycle', day: add(TODAY, -i * 2), symptoms: ['Hot flashes'] });
  for (let i = 0; i < 3; i++) log.push({ type: 'cycle', day: add(TODAY, -35 - i), symptoms: ['Hot flashes', 'Brain fog'] });
  const tr = MN.symptomTrend(log, TODAY);
  assert.deepStrictEqual(tr[0], { name: 'Hot flashes', now: 10, before: 3, trend: 'more' });
  assert.strictEqual(tr[1].name, 'Brain fog');
  assert.strictEqual(tr[1].trend, 'fewer');
});

t('nights with hot flashes against other nights', () => {
  const log = [], days = {};
  for (let i = 0; i < 30; i++) {
    const d = add(TODAY, -i), hot = i % 3 === 0;
    if (hot) log.push({ type: 'cycle', day: d, symptoms: ['Night sweats'] });
    days[d] = { total: (hot ? 380 : 430) * 60, tempDev: hot ? 0.4 : 0.1, hrv: hot ? 30 : 38, awake: (hot ? 60 : 35) * 60 };
  }
  const x = MN.nights(log, days, TODAY);
  assert.ok(x.n >= 10 && x.others >= 10);
  const txt = MN.nightText(x);
  assert.ok(/less sleep/.test(txt) && /time awake/.test(txt) && /temperature \+/.test(txt) && /HRV -/.test(txt), txt);
  // 0.83: the difference is kept in °C and said in °F for a person who reads US units.
  assert.ok(/temperature \+0\.16 °C/.test(txt), txt);
  assert.ok(/temperature \+0\.29 °F/.test(MN.nightText(x, true)) && !/°C/.test(MN.nightText(x, true)), MN.nightText(x, true));
  assert.strictEqual(MN.nights([], days, TODAY), null);
});

console.log('menopause: ' + n + ' tests passed');

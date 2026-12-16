/* Ring-data adapter layer: Gadgetbridge database rows into Lumen nights and days, trust tiers, sleep spans,
   and the touched-days list every importer returns so imports pass the shared check (gadgetbridge.js, sources.js, parse.js). */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert');
const GB = require('../assets/web/js/gadgetbridge.js');
const SR = require('../assets/web/js/sources.js');
const P = require('../assets/web/js/parse.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

// A night 10:45 PM Dec 12 to 6:40 AM Dec 13 (Denver, UTC-7), minute activity in seconds, other samples in ms.
const bed = Date.parse('2026-12-13T05:45:00Z'), wake = Date.parse('2026-12-13T13:40:00Z');
function dump() {
  const act = [], hr = [], hrv = [], spo2 = [];
  for (let m = bed; m <= wake; m += 60000) act.push([m / 1000, m < bed + 3600000 ? 58 : 52, 0]);
  for (let i = 0; i < 300; i++) act.push([wake / 1000 + 3600 + i * 60, 90, 40]); // a morning walk: 12,000 steps
  for (let m = bed; m <= wake; m += 300000) { hrv.push([m, 45]); spo2.push([m, 93]); hr.push([m, 255]); } // 255 = no reading in Gadgetbridge
  return { gadgetbridge: 1, tables: {
    COLMI_SLEEP_SESSION_SAMPLE: { cols: ['TIMESTAMP', 'WAKEUP_TIME'], rows: [[bed, wake], [wake + 7200000, wake + 7300000]] },
    COLMI_ACTIVITY_SAMPLE: { cols: ['TIMESTAMP', 'HEART_RATE', 'STEPS'], rows: act },
    COLMI_HEART_RATE_SAMPLE: { cols: ['TIMESTAMP', 'HEART_RATE'], rows: hr },
    COLMI_HRV_VALUE_SAMPLE: { cols: ['TIMESTAMP', 'VALUE'], rows: hrv },
    COLMI_SPO2_SAMPLE: { cols: ['TIMESTAMP', 'SPO2'], rows: spo2 },
    UNRELATED_TABLE: { cols: ['TIMESTAMP', 'VALUE'], rows: [[bed, 9999]] }
  } };
}

t('a Gadgetbridge night becomes time in bed with heart rate, HRV and blood oxygen; nothing is invented', () => {
  const r = GB.toDays(dump()), d = r.days['2026-12-13'];
  assert.strictEqual(r.nights, 1); // the 28-minute nap is not a night
  assert.strictEqual(d.bedStart.slice(0, 16), '2026-12-12T22:45'); assert.strictEqual(d.bedEnd.slice(0, 16), '2026-12-13T06:40');
  assert.strictEqual(d.timeInBed, 28500); assert.strictEqual(d.total, 28500);
  assert.strictEqual(d.sleepEstimated, true); assert.strictEqual(d.stagesMissing, true); assert.strictEqual(d.deep, undefined);
  assert.strictEqual(d.hrLow, 52); assert.ok(d.hrAvg > 52 && d.hrAvg < 54);
  assert.strictEqual(d.hrv, 45); assert.strictEqual(d.spo2, 93); assert.strictEqual(d.sleepSource, 'gadgetbridge');
  assert.strictEqual(d.steps, 12000); assert.strictEqual(d.stepsSource, 'gadgetbridge');
});

t('the parser routes a Gadgetbridge file and reports the days it touched', () => {
  const days = {};
  const r = P.ingestFile(days, 'gadgetbridge.json', JSON.stringify(dump()));
  assert.deepStrictEqual(r.touched, ['2026-12-13']); assert.strictEqual(days['2026-12-13'].hrv, 45);
  const csv = P.ingestFile({}, 'sleep.csv', 'day,total_sleep_duration,average_hrv\n2026-12-10,25200,50\n');
  assert.deepStrictEqual(csv.touched, ['2026-12-10']);
});

t('a night Lumen read from the ring itself is kept whole; Gadgetbridge only fills gaps', () => {
  const days = { '2026-12-13': { bedStart: '2026-12-12T23:00:00-07:00', bedEnd: '2026-12-13T06:35:00-07:00', timeInBed: 27300, total: 25000, deep: 4000, sleepSource: 'ring', hrv: 51, hrvSource: 'ring', hrLow: 50, hrAvg: 55, hrSource: 'ring' } };
  GB.ingest(days, dump());
  const d = days['2026-12-13'];
  assert.strictEqual(d.total, 25000); assert.strictEqual(d.deep, 4000); assert.strictEqual(d.sleepEstimated, undefined);
  assert.strictEqual(d.hrv, 51); assert.strictEqual(d.hrLow, 50);
  assert.strictEqual(d.spo2, 93); assert.strictEqual(d.spo2Source, 'gadgetbridge'); assert.strictEqual(d.steps, 12000);
  // Importing the same file again changes nothing that came from the ring, and refreshes its own values.
  GB.ingest(days, dump());
  assert.strictEqual(days['2026-12-13'].hrv, 51); assert.strictEqual(days['2026-12-13'].spo2, 93);
});

t('timestamps in seconds and milliseconds both work; empty or foreign files are ignored', () => {
  assert.strictEqual(GB.toMs(1765000000), 1765000000000); assert.strictEqual(GB.toMs(1765000000000), 1765000000000); assert.strictEqual(GB.toMs(0), null);
  assert.strictEqual(GB.isDump({ data: [] }), false);
  assert.deepStrictEqual(GB.toDays({ gadgetbridge: 1, tables: {} }).days, {});
});

t('every field has a trust tier: heart rate and HRV to act on, stages and blood oxygen rough', () => {
  assert.strictEqual(SR.tier('hrv'), 'act'); assert.strictEqual(SR.tier('hrLow'), 'act');
  assert.strictEqual(SR.tier('total'), 'trend'); assert.strictEqual(SR.tier('tempDev'), 'trend');
  ['deep', 'rem', 'light', 'spo2', 'resp'].forEach(k => assert.strictEqual(SR.tier(k), 'soft'));
  SR.ORDER.forEach(k => assert.ok(SR.TIER_WORDS[SR.tier(k)], k));
  const desc = SR.describe({ hrv: 40, deep: 3000 });
  assert.deepStrictEqual(desc.map(x => x.tier), ['soft', 'act']);
});

t('a sleep span starts when sleep began and cuts out the awake bouts', () => {
  const s = SR.sleepSpan({ bedStart: '2026-12-12T22:45:00-07:00', bedEnd: '2026-12-13T06:40:00-07:00', latency: 900, wakes: [{ at: '2026-12-13T03:10', min: 6 }] });
  assert.strictEqual(s.off - s.on, 475 - 15);
  assert.deepStrictEqual(s.gaps.map(g => g[1] - g[0]), [6]);
  assert.strictEqual(s.est, false);
  assert.strictEqual(SR.sleepSpan({ bedStart: '2026-12-13T06:40', bedEnd: '2026-12-12T22:45' }), null);
  assert.strictEqual(SR.sleepSpan({}), null);
  // Without stages, the time to fall asleep isn't known: the span is the time in bed.
  const e = SR.sleepSpan({ bedStart: '2026-12-12T22:45', bedEnd: '2026-12-13T06:40', latency: 900, sleepEstimated: true });
  assert.strictEqual(e.off - e.on, 475); assert.strictEqual(e.est, true);
});

t('two devices in one database: the day\'s steps are one device\'s count, not both added together', () => {
  // A band and a ring worn the same morning, each in its own table, and the ring again under a second device id
  // after re-pairing. Every device counted the same 12,000 steps.
  const walk = (dev) => { const out = []; for (let i = 0; i < 300; i++) out.push([wake / 1000 + 3600 + i * 60, 90, 40, dev]); return out; };
  const d = { gadgetbridge: 1, tables: {
    MI_BAND_ACTIVITY_SAMPLE: { cols: ['TIMESTAMP', 'HEART_RATE', 'STEPS', 'DEVICE_ID'], rows: walk(1) },
    COLMI_ACTIVITY_SAMPLE: { cols: ['TIMESTAMP', 'HEART_RATE', 'STEPS', 'DEVICE_ID'], rows: walk(2).concat(walk(3).map(r => [r[0] + 30, r[1], 10, 3])) }
  } };
  assert.strictEqual(GB.toDays(d).days['2026-12-13'].steps, 12000);
  // One device with no DEVICE_ID column still adds up its own minutes.
  assert.strictEqual(GB.toDays(dump()).days['2026-12-13'].steps, 12000);
});

console.log('gadgetbridge.test.js: ' + n + ' passed');

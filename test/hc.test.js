// Lumen Health Connect import tests (Node). Run: node test/hc.test.js
'use strict';
const assert = require('assert');
const HC = require('../assets/web/js/hc.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const RING = HC.RING_APP, FIT = 'com.google.android.apps.fitness';
const H = 3600e3, OFF = -7 * 3600;
const bed = Date.UTC(2026, 11, 11, 5, 30); // 10:30 PM Dec 10 in Denver, up Dec 11
function raw() {
  return {
    ok: true,
    sleep: [
      { d: '2026-12-11', s: bed, e: bed + 8 * H, off: OFF, o: RING, deep: 5400, rem: 6000, light: 12600, asleep: 0, awake: 2400, out: 0, stages: 30 },
      { d: '2026-12-11', s: bed + 10 * H, e: bed + 10.5 * H, off: OFF, o: RING, deep: 0, rem: 0, light: 0, asleep: 0, awake: 0, out: 0, stages: 0 }, // a nap
      { d: '2026-12-11', s: bed, e: bed + 7 * H, off: OFF, o: FIT, deep: 0, rem: 0, light: 0, asleep: 0, awake: 0, out: 0, stages: 0 },
      { d: '2026-12-12', s: bed + 24 * H, e: bed + 24 * H + 600e3, off: OFF, o: RING, deep: 0, rem: 0, light: 0, asleep: 0, awake: 0, out: 0, stages: 0 } // 10 min: dropped
    ],
    hrN: { '2026-12-11': { [RING]: [5600, 100, 48] } },
    rhr: { '2026-12-11': { [RING]: [52, 1, 52] }, '2026-12-10': { [RING]: [54, 1, 54] } },
    hrv: { '2026-12-10': { [FIT]: [120, 3] } },
    hrvN: { '2026-12-11': { [RING]: [450, 10] } },
    steps: { '2026-12-11': { [RING]: [8123, 40], [FIT]: [9000, 900] } },
    activeCal: { '2026-12-11': { [RING]: [412.4, 20] } }, totalCal: {},
    resp: {}, respN: { '2026-12-11': { [RING]: [150, 10] } }, spo2: {}, spo2N: {},
    temp: { '2026-12-11': { [RING]: [-0.6, 3] } }, hr: { '2026-12-11': { [RING]: [7000, 100, 45] } },
    ex: [{ d: '2026-12-11', min: 35, type: 53, o: RING }, { d: '2026-12-11', min: 5, type: 17, o: RING }, { d: '2026-12-10', min: 40, type: 45, title: 'Upper body', o: FIT }]
  };
}

t('build: the ring app sleep wins, stages and times are right', () => {
  const b = HC.build(raw()), d = b.days['2026-12-11'];
  assert.strictEqual(d.timeInBed, 8 * 3600);
  assert.strictEqual(d.deep, 5400); assert.strictEqual(d.rem, 6000); assert.strictEqual(d.light, 12600);
  assert.strictEqual(d.total, 24000); assert.strictEqual(d.awake, 2400);
  assert.strictEqual(d.efficiency, 83);
  assert.strictEqual(d.bedStart, '2026-12-10T22:30:00-07:00');
  assert.strictEqual(d.bedEnd, '2026-12-11T06:30:00-07:00');
  assert.ok(!b.days['2026-12-12'], 'a 10-minute session is not a night');
});

t('build: daytime readings stay separate from overnight values', () => {
  const b = HC.build(raw()), d = b.days['2026-12-11'], y = b.days['2026-12-10'];
  assert.strictEqual(d.hrAvg, 56); assert.strictEqual(d.hrLow, 48); assert.strictEqual(d.hrRest, 52);
  assert.strictEqual(d.hrv, 45); assert.strictEqual(d.resp, 15); assert.strictEqual(d.tempDev, -0.2);
  assert.strictEqual(d.hrDayAvg, 70);
  assert.strictEqual(y.hrRest,54); assert.strictEqual(y.hrvDay,40); assert.strictEqual(y.hrLow,undefined); assert.strictEqual(y.hrv,undefined);
});

t('build: totals add up, the ring app preferred over other apps', () => {
  const d = HC.build(raw()).days['2026-12-11'];
  assert.strictEqual(d.steps, 8123); assert.strictEqual(d.activeCal, 412);
});

t('build: workouts, skipping guided breathing', () => {
  const b = HC.build(raw());
  assert.strictEqual(b.workouts, 2);
  assert.deepStrictEqual(b.days['2026-12-11'].hcWorkouts, [{ name: 'Walking', min: 35 }]);
  assert.deepStrictEqual(b.days['2026-12-10'].hcWorkouts, [{ name: 'Upper body', min: 40 }]);
});

t('preview counts and writes nothing', () => {
  const have = { '2026-12-11': { src: 'ring', hrv: 44, total: 25000 } };
  const p = HC.preview(have, HC.build(raw()));
  assert.strictEqual(p.days, 2); assert.strictEqual(p.newDays, 1); assert.strictEqual(p.filledDays, 1);
  assert.strictEqual(p.nights, 1); assert.strictEqual(p.first, '2026-12-10'); assert.strictEqual(p.last, '2026-12-11');
  assert.strictEqual(p.apps[0], 'Ring app'); assert.ok(p.changed);
  assert.deepStrictEqual(Object.keys(have), ['2026-12-11']);
});

t('merge fills gaps only; the ring keeps its own values', () => {
  const have = { '2026-12-11': { src: 'ring', hrv: 44, total: 25000 } };
  const b = HC.build(raw());
  assert.strictEqual(HC.merge(have, b), 2);
  assert.strictEqual(have['2026-12-11'].hrv, 44); assert.strictEqual(have['2026-12-11'].total, 25000);
  assert.strictEqual(have['2026-12-11'].src, 'ring'); assert.strictEqual(have['2026-12-11'].steps, 8123);
  assert.strictEqual(have['2026-12-10'].src, 'hc');
  assert.strictEqual(HC.merge(have, b), 0);
  assert.strictEqual(HC.preview(have, b).changed, false);
});

t('time zones and names', () => {
  assert.strictEqual(HC.iso(Date.UTC(2026, 0, 1, 12, 0), 19800), '2026-01-01T17:30:00+05:30');
  assert.strictEqual(HC.appName(RING), 'Ring app');
  assert.strictEqual(HC.exName(999), 'Workout');
});

t('auto: logs each workout once, cardio vs workout, skips breathing and hand-logged ones', () => {
  const s0 = Date.UTC(2026, 11, 11, 15, 0);
  const r = { ex: [
    { d: '2026-12-11', s: s0, off: OFF, min: 35, type: 53, o: RING },
    { d: '2026-12-11', s: s0 + 2 * H, off: OFF, min: 5, type: 17, o: RING },
    { d: '2026-12-11', s: s0 + 5 * H, off: OFF, min: 40, type: 45, title: 'Upper body', o: FIT },
    { d: '2026-12-11', s: s0 + 8 * H, off: OFF, min: 30, type: 33, o: FIT },
    { d: '2026-12-11', min: 20, type: 33, o: FIT }
  ], steps: {} };
  const S = { days: {}, log: [
    { id: 'm1', type: 'cardio', at: '2026-12-11T16:20', day: '2026-12-11', activity: 'Run', min: 30, src: 'lumen' },
    { id: 'hc-' + FIT + '-' + (s0 + 5 * H), type: 'workout', at: '2026-12-11T13:00', day: '2026-12-11', name: 'Upper body', min: 40, src: 'hc', del: true }
  ] };
  const a = HC.auto(r, S);
  assert.strictEqual(a.entries.length, 1, 'the walk only: the strength one was deleted, the run was hand-logged');
  const w = a.entries[0];
  assert.strictEqual(w.type, 'cardio'); assert.strictEqual(w.fields.activity, 'Walking'); assert.strictEqual(w.fields.min, 35);
  assert.strictEqual(w.fields.source, 'device'); assert.strictEqual(w.at, '2026-12-11T08:00');
  assert.ok(w.id.indexOf('hc-') === 0);
  const b = HC.auto({ ex: [{ d: '2026-12-11', s: s0 + 5 * H, off: OFF, min: 40, type: 45, title: 'Upper body', o: FIT }] }, { days: {}, log: [] });
  assert.strictEqual(b.entries[0].type, 'workout'); assert.strictEqual(b.entries[0].fields.name, 'Upper body');
  S.log.push({ id: w.id, type: 'cardio', at: w.at, day: '2026-12-11', src: 'hc' });
  assert.strictEqual(HC.auto(r, S).entries.length, 0, 'a second look adds nothing');
});

t('auto: a hand-logged session matches across midnight; back-to-back sessions stay separate', () => {
  // 00:05 local on Dec 12, as UTC with the test offset.
  const late = Date.UTC(2026, 11, 12, 0, 5) - OFF * 1000;
  const S = { days: {}, log: [{ id: 'm1', type: 'cardio', at: '2026-12-11T23:50', day: '2026-12-11', activity: 'Walk', min: 30, src: 'lumen' }] };
  assert.strictEqual(HC.auto({ ex: [{ d: '2026-12-12', s: late, off: OFF, min: 25, type: 79, o: FIT }] }, S).entries.length, 0, 'same walk, overlapping midnight');
  const morning = Date.UTC(2026, 11, 12, 7, 35) - OFF * 1000;
  const S2 = { days: {}, log: [{ id: 'm2', type: 'cardio', at: '2026-12-12T07:00', day: '2026-12-12', activity: 'Run', min: 30, src: 'lumen' }] };
  assert.strictEqual(HC.auto({ ex: [{ d: '2026-12-12', s: morning, off: OFF, min: 40, type: 80, o: FIT }] }, S2).entries.length, 1, 'a session right after the run is kept');
});

t('auto: steps fill empty days, update their own, never replace other data', () => {
  const r = { steps: { '2026-12-10': { [RING]: [5000, 5] }, '2026-12-11': { [RING]: [8000, 5] }, '2026-12-12': { [RING]: [1200, 5] } } };
  const S = { log: [], days: { '2026-12-10': { src: 'ring', steps: 4000 }, '2026-12-11': { src: 'ring', steps: 7000, stepsSrc: 'hc' }, '2026-12-12': { src: 'ring' } } };
  assert.deepStrictEqual(HC.auto(r, S).steps, { '2026-12-11': 8000, '2026-12-12': 1200 });
});

t('activity summary and log count the same replayed source session once', () => {
  const d = '2026-12-11', x = { d, s:bed, off:OFF, min:30, type:53, o:FIT };
  const input = {ex:[x, {...x}, {...x, s:bed+H}]};
  assert.equal(HC.build(input).days[d].exMin, 60);
  assert.equal(HC.build(input).workouts, 2);
  assert.equal(HC.auto(input, {}).entries.length, 2);
  assert.equal(HC.build({ex:[{...x,s:null},{...x,s:null}]}).workouts, 2);
});

t('only refresh steps owned by Health Connect, including mixed ring days', () => {
  const d='2026-12-11', days = {[d]:{src:'ring', total:25200}};
  const read = n => ({steps:{[d]:{[FIT]:[n,4]}}});
  HC.merge(days, HC.build(read(300)));
  assert.equal(HC.auto(read(500), {days}).steps[d], 500);
  days[d] = {src:'hc', stepsSource:'export', steps:9200};
  assert.deepEqual(HC.auto(read(500), {days}).steps, {});
  days[d] = {src:'hc', steps:100};
  assert.equal(HC.auto(read(500), {days}).steps[d],500);
});

t('active calories keep updating through the day instead of freezing at the first read', () => {
  const d = '2026-12-15', days = {};
  const read = (cal, steps, tot) => ({ activeCal: { [d]: { [RING]: [cal, 3] } }, totalCal: { [d]: { [RING]: [tot, 3] } }, steps: { [d]: { [RING]: [steps, 5] } } });
  HC.merge(days, HC.build(read(1, 40, 1700)));            // just after midnight
  assert.equal(days[d].activeCal, 1);
  assert.ok(HC.preview(days, HC.build(read(201, 2449, 2100))).changed);
  assert.equal(HC.merge(days, HC.build(read(201, 2449, 2100))), 1);   // the afternoon read
  assert.equal(days[d].activeCal, 201); assert.equal(days[d].totalCal, 2100); assert.equal(days[d].steps, 2449);
  assert.equal(days[d].activeCalSource, RING); assert.equal(days[d].totalCalSource, RING);
  assert.equal(HC.merge(days, HC.build(read(201, 2449, 2100))), 0);   // nothing new
});

t('running totals from the ring itself, an export or a pre-source day on another source stay put', () => {
  const d = '2026-12-15', b = HC.build({ activeCal: { [d]: { [RING]: [300, 3] } }, steps: { [d]: { [FIT]: [900, 5] } } });
  const ring = { [d]: { src: 'ring', activeCal: 150, activeCalSource: 'ring', activityHours: 17, steps: 5000, stepsSource: 'ring' } };
  assert.equal(HC.merge(ring, b), 0); assert.equal(ring[d].activeCal, 150); assert.equal(ring[d].steps, 5000);
  const exp = { [d]: { src: 'export', activeCal: 150, activeCalSource: 'export', steps: 5000, stepsSource: 'export' } };
  assert.equal(HC.merge(exp, b), 0); assert.equal(exp[d].activeCal, 150);
  const old = { [d]: { src: 'ring', activeCal: 150, steps: 5000 } };           // saved before sources were kept
  assert.equal(HC.merge(old, b), 0); assert.equal(old[d].activeCal, 150);
});

t('workouts read from Health Connect are rebuilt as more arrive', () => {
  const d = '2026-12-11', x = { d, s: bed, off: OFF, min: 30, type: 53, o: FIT }, days = {};
  HC.merge(days, HC.build({ ex: [x] }));
  assert.equal(days[d].exMin, 30);
  HC.merge(days, HC.build({ ex: [x, { ...x, s: bed + H, min: 20 }] }));
  assert.equal(days[d].exMin, 50); assert.equal(days[d].hcWorkouts.length, 2);
});

t('a night, heart rate and HRV from Health Connect are replaced when a later read differs', () => {
  const d = '2026-12-11', days = {};
  const early = { sleep: [{ d, s: bed, e: bed + 3 * H, off: OFF, o: RING, deep: 3000, rem: 2000, light: 5000, asleep: 0, awake: 800, out: 0, stages: 10 }],
    hrvN: { [d]: { [RING]: [100, 4] } }, rhr: { [d]: { [RING]: [56, 1, 56] } } };
  const late = { sleep: [{ d, s: bed, e: bed + 8 * H, off: OFF, o: RING, deep: 5400, rem: 6000, light: 12600, asleep: 0, awake: 2400, out: 0, stages: 30 }],
    hrvN: { [d]: { [RING]: [450, 10] } }, rhr: { [d]: { [RING]: [52, 1, 52] } } };
  HC.merge(days, HC.build(early));
  assert.equal(days[d].total, 10000);
  assert.equal(HC.merge(days, HC.build(late)), 1);
  assert.equal(days[d].total, 24000); assert.equal(days[d].hrv, 45); assert.equal(days[d].hrRest, 52);
  assert.equal(days[d].bedEnd, HC.iso(bed + 8 * H, OFF));
  // The ring's own night is never replaced.
  const ring = { [d]: { src: 'ring', sleepSource: 'ring', total: 25000, hrv: 44, hrvSource: 'ring' } };
  assert.equal(HC.merge(ring, HC.build(late)), 1);   // fills the resting heart rate only
  assert.equal(ring[d].total, 25000); assert.equal(ring[d].hrv, 44); assert.equal(ring[d].hrRest, 52);
});

t('the oldest days of a short read are partial, so they change nothing', () => {
  const from = Date.UTC(2026, 11, 8, 23, 32);   // 4:32 PM Dec 8 in Denver: Dec 8 and Dec 9 are left alone
  const read = { from, steps: { '2026-12-08': { [FIT]: [900, 3] }, '2026-12-09': { [FIT]: [4000, 3] }, '2026-12-10': { [FIT]: [7000, 3] } },
    activeCal: { '2026-12-09': { [RING]: [50, 3] } } };
  const days = { '2026-12-08': { src: 'hc', steps: 9100, stepsSrc: 'hc', stepsSource: FIT }, '2026-12-09': { src: 'hc', activeCal: 310, activeCalSource: RING } };
  const b = HC.build(read);
  assert.equal(b.firstDay, '2026-12-09');
  HC.merge(days, b);
  assert.equal(days['2026-12-08'].steps, 9100); assert.equal(days['2026-12-09'].activeCal, 310); assert.equal(days['2026-12-09'].steps, undefined);
  assert.equal(days['2026-12-10'].steps, 7000);
  assert.deepEqual(Object.keys(HC.auto(read, { days: { '2026-12-08': days['2026-12-08'] } }).steps), ['2026-12-10']);
});

t('daytime heart rate average no longer lands where the ring keeps its 5-minute bins', () => {
  const d = '2026-12-11', bins = [[600, 70, 30, 10, -1]];
  const days = { [d]: { src: 'ring', hrDay: bins }, '2026-12-10': { src: 'hc', hrDay: 68, hrDaySource: RING } };
  HC.merge(days, HC.build({ hr: { [d]: { [RING]: [7000, 100, 45] }, '2026-12-10': { [RING]: [6800, 100, 45] } } }));
  assert.deepEqual(days[d].hrDay, bins); assert.equal(days[d].hrDayAvg, 70);
  assert.equal(days['2026-12-10'].hrDay, undefined); assert.equal(days['2026-12-10'].hrDayAvg, 68);
  const DT = require('../assets/web/js/daytime.js');
  assert.doesNotThrow(() => DT.apply({ '2026-12-10': { hrDay: 68 }, [d]: { hrDay: bins } }, d));
});

t('Gadgetbridge steps are not replaced by Health Connect', () => {
  const d = '2026-12-11', days = { [d]: { src: 'hc', steps: 5000, stepsSource: 'gadgetbridge' } };
  assert.deepEqual(HC.auto({ steps: { [d]: { [FIT]: [300, 3] } } }, { days }).steps, {});
  assert.equal(HC.merge(days, HC.build({ steps: { [d]: { [FIT]: [300, 3] } } })), 0);
});

t('sleep preserves both offsets, elapsed duration and wake date', () => {
  for (const [start, from, to, hours] of [
    ['2026-03-07T23:00:00-07:00', -7, -6, 7],
    ['2026-10-31T23:00:00-06:00', -6, -7, 9],
    ['2026-12-02T23:00:00+00:00', 0, 5.75, 8]
  ]) {
    const s = Date.parse(start), e = s + hours * H;
    const d = HC.iso(e,to*3600).slice(0,10);
    const night = {d,s,e,startOff:from*3600,off:to*3600,o:FIT,stages:0};
    const r=HC.build({sleep:[night,{...night,o:RING,e:s+1000}]}).days[d];
    assert.equal(r.bedStart,start);
    assert.equal(Date.parse(r.bedEnd)-Date.parse(r.bedStart),hours*H);
    assert.equal(r.total,hours*3600);
    assert.equal(r.bedEnd.slice(0,10),d);
  }
});

t('an export taken partway through today does not freeze today: later Health Connect reads keep counting', () => {
  const P = require('../assets/web/js/parse.js');
  const csv = 'day;steps;active_calories;total_calories\n2026-12-12;9100;380;2500\n2026-12-13;4200;150;1300\n';
  // 9 AM: Health Connect already had 2,000 steps; noon: the export (today's row is a half day); 6 PM: Health Connect again.
  const days = { '2026-12-13': { src: 'hc', steps: 2000, stepsSource: RING, stepsSrc: 'hc' } };
  P.ingestFile(days, 'dailyactivity.csv', csv, { today: '2026-12-13' });
  assert.strictEqual(days['2026-12-13'].steps, 2000, 'a half-day export row does not replace a newer running total');
  assert.strictEqual(days['2026-12-13'].activeCal, 150, 'but fills one that is missing');
  assert.strictEqual(days['2026-12-12'].steps, 9100, 'finished days come from the export as before');
  const r = { from: Date.UTC(2026, 11, 10, 7), steps: { '2026-12-13': { [RING]: [11000, 50] } }, activeCal: { '2026-12-13': { [RING]: [520, 40] } }, totalCal: {} };
  HC.merge(days, HC.build(r));
  assert.strictEqual(days['2026-12-13'].steps, 11000);
  assert.strictEqual(days['2026-12-13'].activeCal, 520, 'the export\'s half-day calories are replaced by the newer read');
  // The day after, a new export has the whole day: it is the export's again, and Health Connect leaves it be.
  P.ingestFile(days, 'dailyactivity.csv', csv.replace('4200;150;1300', '12000;560;2700'), { today: '2026-12-14' });
  assert.strictEqual(days['2026-12-13'].activeCal, 560);
  HC.merge(days, HC.build({ from: Date.UTC(2026, 11, 10, 7), steps: {}, activeCal: { '2026-12-13': { [RING]: [530, 40] } }, totalCal: {} }));
  assert.strictEqual(days['2026-12-13'].activeCal, 560);
});

t('a day total comes from the app with the fullest one, not the most records', () => {
  const b = HC.build({ status: 'ok', steps: { '2026-12-11': { 'com.band': [900, 400], 'com.phone': [9100, 30] } }, activeCal: { '2026-12-11': { 'com.band': [40, 90], 'com.phone': [420, 6] } } });
  assert.deepStrictEqual([b.days['2026-12-11'].steps, b.days['2026-12-11'].stepsSource, b.days['2026-12-11'].activeCal], [9100, 'com.phone', 420]);
});

// 0.137: a night in two parts, and a nap that is not the night.
const sess = (d, a, b, o) => ({ d, s: Date.parse(a + ':00-07:00'), e: Date.parse(b + ':00-07:00'), off: OFF, o: o || FIT, deep: 3000, rem: 2000, light: (Date.parse(b) - Date.parse(a)) / 1000 - 5600, asleep: 0, awake: 600, out: 0, stages: 30 });
t('a night in two parts is one night, with the spell between them awake', () => {
  const d = '2026-12-10', x = HC.build({ sleep: [sess(d, '2026-12-10T02:45', '2026-12-10T06:45'), sess(d, '2026-12-09T22:30', '2026-12-10T02:00')] }).days[d];
  assert.deepStrictEqual([x.bedStart.slice(0, 16), x.bedEnd.slice(0, 16), x.total, x.awake, x.timeInBed], ['2026-12-09T22:30', '2026-12-10T06:45', 7.5 * 3600 - 1200, 1200 + 2700, 8.25 * 3600]);
  // A first part that ended before midnight still belongs to the morning after it.
  const y = HC.build({ sleep: [sess('2026-12-09', '2026-12-09T21:00', '2026-12-09T23:30'), sess(d, '2026-12-10T00:30', '2026-12-10T06:00')] }).days;
  assert.deepStrictEqual(Object.keys(y), [d]); assert.strictEqual(y[d].bedStart.slice(0, 16), '2026-12-09T21:00');
  // The same night from two apps is never added up, nor one app's night written twice.
  const z = HC.build({ sleep: [sess(d, '2026-12-09T22:30', '2026-12-10T06:30'), sess(d, '2026-12-09T22:35', '2026-12-10T06:30'), sess(d, '2026-12-09T22:30', '2026-12-10T06:40', 'com.other')] }).days[d];
  assert.strictEqual(z.total, 8 * 3600 + 600 - 600);
});
t('an afternoon nap is a nap, on its own or beside a night', () => {
  const d = '2026-12-10', nap = sess(d, '2026-12-10T14:00', '2026-12-10T16:00');
  const have = { [d]: { src: 'ring', steps: 3000 } }; HC.merge(have, HC.build({ sleep: [nap] }));
  assert.strictEqual(have[d].total, undefined); assert.strictEqual(have[d].bedStart, undefined); assert.strictEqual(have[d].hcNaps, undefined);
  assert.deepStrictEqual(have[d].naps, [{ start: '2026-12-10T14:00', end: '2026-12-10T16:00', min: 110, src: 'hc' }]); assert.strictEqual(have[d].napMin, 110);
  assert.strictEqual(HC.merge(have, HC.build({ sleep: [nap] })), 0, 'read again, nothing changes');
  // The ring saw it too: once.
  const two = { [d]: { src: 'ring', naps: [{ start: '2026-12-10T14:05', end: '2026-12-10T15:55', min: 105, src: 'ring' }], napMin: 105 } }; HC.merge(two, HC.build({ sleep: [nap] }));
  assert.strictEqual(two[d].napMin, 105);
  // Someone on nights sleeps by day: 3 hours or more is the main sleep whenever it starts.
  assert.ok(HC.build({ sleep: [sess(d, '2026-12-10T09:30', '2026-12-10T16:00')] }).days[d].total > 6 * 3600);
});

t('parts and pieces: an unmeasured half counts as an estimate, a piece never beats a whole night', () => {
  const d = '2026-12-10', bare = (a, b, o) => ({ ...sess(d, a, b, o), deep: 0, rem: 0, light: 0, awake: 0, stages: 0 });
  const x = HC.build({ sleep: [sess(d, '2026-12-09T22:30', '2026-12-10T02:00'), bare('2026-12-10T02:45', '2026-12-10T06:45')] }).days[d];
  assert.deepStrictEqual([x.total, x.sleepEstimated, x.deep], [7.5 * 3600 - 600, true, undefined]);
  const y = HC.build({ sleep: [sess(d, '2026-12-09T22:30', '2026-12-10T00:00', RING), sess(d, '2026-12-09T22:30', '2026-12-10T06:30')] }).days[d];
  assert.deepStrictEqual([y.sleepSource, y.timeInBed], [FIT, 8 * 3600]);
  const c = HC.build({ sleep: [bare('2026-12-09T22:20', '2026-12-10T06:40'), sess(d, '2026-12-09T22:30', '2026-12-10T06:30')] }).days[d];
  assert.deepStrictEqual([c.sleepEstimated, c.deep], [undefined, 3000], 'the copy with stages is kept');
  const c2 = HC.build({ sleep: [bare('2026-12-09T22:20', '2026-12-10T06:45'), sess(d, '2026-12-09T22:30', '2026-12-10T02:00'), sess(d, '2026-12-10T02:20', '2026-12-10T06:30')] }).days[d];
  assert.deepStrictEqual([c2.sleepEstimated, c2.deep, c2.bedStart.slice(11, 16)], [undefined, 6000, '22:30'], 'and in two parts');
  // A doze in the evening is no night, and an early bedtime in two parts is one.
  const z = HC.build({ sleep: [sess(d, '2026-12-10T21:10', '2026-12-10T21:50')] }).days[d]; assert.strictEqual(z.total, undefined); assert.strictEqual(z.hcNaps.length, 1);
  const w = HC.build({ sleep: [sess('2026-12-09', '2026-12-09T20:45', '2026-12-09T23:30'), sess(d, '2026-12-09T23:50', '2026-12-10T05:30')] }).days;
  assert.deepStrictEqual(Object.keys(w), [d]); assert.strictEqual(w[d].bedStart.slice(11, 16), '20:45');
  // An hour on the sofa before bed stays a nap.
  const v = HC.build({ sleep: [sess('2026-12-09', '2026-12-09T20:00', '2026-12-09T21:00'), sess(d, '2026-12-09T22:30', '2026-12-10T06:30')] }).days; assert.strictEqual(v[d].bedStart.slice(11, 16), '22:30');
});

console.log('\n' + n + ' Health Connect tests passed');

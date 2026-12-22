/* The ring maker's export beyond daily summaries: naps, tags, workouts, sessions, daily stress, resilience and blood
   oxygen (oura.js, parse.js), and the sleep debt, sleep balance and recovery index built on them (score.js). */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert');
const P = require('../assets/web/js/parse.js');
global.LumenParse = P;
const OX = require('../assets/web/js/oura.js');
const LS = require('../assets/web/js/store.js');
const SC = require('../assets/web/js/score.js');
const RG = require('../assets/web/js/ring.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function blank() { const S = LS.blankLog(); S.days = {}; S.plan = { dayStart: 180 }; return S; }
const q = o => '"' + JSON.stringify(o).replace(/"/g, '""') + '"';

// The current export: one CSV per model, ';' between columns, nested values as JSON in a cell.
const sleepmodel = [
  'id;day;type;bedtime_start;bedtime_end;total_sleep_duration;time_in_bed;deep_sleep_duration;rem_sleep_duration;light_sleep_duration;average_hrv;lowest_heart_rate;readiness',
  'n1;2026-12-10;long_sleep;2026-12-09T22:40:00-07:00;2026-12-10T06:40:00-07:00;26400;28800;4800;6000;15600;48;52;' + q({ score: 80 }),
  'n2;2026-12-10;sleep;2026-12-10T14:05:00-07:00;2026-12-10T14:40:00-07:00;1800;2100;0;300;1500;;;',
  'n3;2026-12-10;rest;2026-12-10T16:00:00-07:00;2026-12-10T16:30:00-07:00;1200;1800;;;;;;',
  'n4;2026-12-10;deleted;2026-12-10T18:00:00-07:00;2026-12-10T18:40:00-07:00;2000;2400;;;;;;'
].join('\n');
const tags = [
  'id;tag_type_code;start_time;end_time;start_day;end_day;comment;custom_name',
  't1;tag_generic_alcohol;2026-12-10T19:30:00-07:00;;2026-12-10;;two beers;',
  't2;tag_generic_sauna;2026-12-11T17:00:00-07:00;2026-12-11T17:25:00-07:00;2026-12-11;2026-12-11;;',
  't3;tag_generic_sick;;;2026-12-12;2026-12-14;;',
  't4;custom;2026-12-11T08:00:00-07:00;;2026-12-11;;;Cold shower'
].join('\n');
const workouts = [
  'id;activity;calories;day;distance;end_datetime;intensity;label;source;start_datetime',
  'w1;walking;180;2026-12-11;3200;2026-12-11T07:45:00-07:00;moderate;;autodetected;2026-12-11T07:10:00-07:00',
  'w2;strength_training;220;2026-12-12;;2026-12-12T18:50:00-07:00;hard;Push day;manual;2026-12-12T18:05:00-07:00'
].join('\n');
const sessions = [
  'id;day;start_datetime;end_datetime;type;mood',
  's1;2026-12-11;2026-12-11T21:00:00-07:00;2026-12-11T21:10:00-07:00;breathing;',
  's2;2026-12-12;2026-12-12T06:50:00-07:00;2026-12-12T07:05:00-07:00;meditation;good'
].join('\n');
const spo2 = 'id;day;spo2_percentage;breathing_disturbance_index\nx;2026-12-10;' + q({ average: 93.4 }) + ';6\ny;2026-12-11;;';
const stress = 'id;day;stress_high;recovery_high;day_summary\nz;2026-12-10;5400;3600;stressful';
const resil = 'id;day;contributors;level\nr;2026-12-10;' + q({ sleep_recovery: 70, daytime_recovery: 50, stress: 60 }) + ';solid';

function importAll(S) {
  const files = [
    { name: 'sleepmodel.csv', text: sleepmodel }, { name: 'enhancedtag.csv', text: tags }, { name: 'workout.csv', text: workouts },
    { name: 'session.csv', text: sessions }, { name: 'dailyspo2.csv', text: spo2 }, { name: 'dailystress.csv', text: stress },
    { name: 'dailyresilience.csv', text: resil }
  ];
  files.forEach(f => P.ingestFile(S.days, f.name, f.text));
  return OX.ingest(S, LS, files);
}

t('naps come in with the night; rest and deleted periods are not sleep', () => {
  const S = blank(); importAll(S);
  const d = S.days['2026-12-10'];
  assert.strictEqual(d.total, 26400, 'the long sleep stays the night');
  assert.deepStrictEqual(d.naps, [{ start: '2026-12-10T14:05', end: '2026-12-10T14:40', min: 30, src: 'export' }]);
  assert.strictEqual(d.napMin, 30);
  assert.strictEqual(SC.slept(d), 440 + 30, 'sleep with naps');
});

t('0.84: a rest or deleted period is never the night, even on a day with nothing else', () => {
  const head = 'id;day;type;bedtime_start;bedtime_end;total_sleep_duration;time_in_bed;deep_sleep_duration;rem_sleep_duration;light_sleep_duration;average_hrv;lowest_heart_rate';
  const csv = [head,
    // The night the person deleted in the maker's app, on a day with no other period.
    'a;2026-12-10;deleted;2026-12-09T23:00:00-07:00;2026-12-10T04:10:00-07:00;16000;18600;3000;3000;10000;40;55',
    // An afternoon rest on a day the ring was off at night.
    'b;2026-12-11;rest;2026-12-11T15:00:00-07:00;2026-12-11T15:40:00-07:00;1500;2400;0;0;1500;;',
    // A rest with no sleep at all, on a day Lumen already has a night for from the ring.
    'c;2026-12-12;rest;2026-12-12T15:00:00-07:00;2026-12-12T15:40:00-07:00;0;2400;0;0;0;;',
    // A deleted period longer than the real, short night of the same day.
    'd;2026-12-13;deleted;2026-12-13T01:00:00-07:00;2026-12-13T03:00:00-07:00;7000;7200;;;;;',
    'e;2026-12-13;sleep;2026-12-13T03:30:00-07:00;2026-12-13T05:00:00-07:00;5000;5400;1000;1000;3000;45;50',
    // A rest row with no sleep total: its time in bed is not the day's either.
    'f;2026-12-14;rest;2026-12-14T15:00:00-07:00;2026-12-14T15:40:00-07:00;;2400;;;;;'
  ].join('\n');
  const ring = { total: 25000, timeInBed: 27000, sleepSource: 'ring', src: 'ring', bedStart: '2026-12-11T22:30:00-07:00', bedEnd: '2026-12-12T06:00:00-07:00' };
  const days = { '2026-12-12': Object.assign({}, ring) };
  const r = P.ingestFile(days, 'sleepmodel.csv', csv);
  assert.deepStrictEqual(Object.keys(days).sort(), ['2026-12-12', '2026-12-13'], 'days with only rest or deleted periods get no record');
  assert.deepStrictEqual(days['2026-12-12'], ring, 'the ring night is left exactly as it was');
  assert.strictEqual(days['2026-12-13'].total, 5000, 'the real period is the night, not the longer deleted one');
  assert.strictEqual(days['2026-12-13'].bedStart, '2026-12-13T03:30:00-07:00');
  assert.strictEqual(days['2026-12-13'].naps, undefined, 'and it is not also listed as a nap');
  assert.deepStrictEqual([r.rows, r.days, r.touched], [1, 1, ['2026-12-13']]);
});

t('0.84: importing the export again takes back the nights an earlier version made of rest and deleted periods', () => {
  const head = 'id;day;type;bedtime_start;bedtime_end;total_sleep_duration;time_in_bed;deep_sleep_duration;rem_sleep_duration;light_sleep_duration;average_hrv;lowest_heart_rate';
  const csv = [head,
    'a;2026-12-10;deleted;2026-12-09T23:00:00-07:00;2026-12-10T04:10:00-07:00;16000;18600;3000;3000;10000;40;55',
    'b;2026-12-11;rest;2026-12-11T15:00:00-07:00;2026-12-11T15:40:00-07:00;1500;2400;0;0;1500;;',
    'd;2026-12-13;deleted;2026-12-13T01:00:00-07:00;2026-12-13T03:00:00-07:00;7000;7200;;;;;',
    'e;2026-12-13;sleep;2026-12-13T03:30:00-07:00;2026-12-13T05:00:00-07:00;5000;5400;1000;1000;3000;45;50',
    'f;2026-12-14;rest;2026-12-14T15:00:00-07:00;2026-12-14T15:40:00-07:00;;2400;;;;;',
    'g;2026-12-16;rest;2026-12-16T15:00:00-07:00;2026-12-16T15:30:00-07:00;900;1800;;;;;'
  ].join('\n');
  // What 0.83 and earlier saved from this same file, plus things other sources gave those days.
  const days = {
    '2026-12-10': { sleepSource: 'export', total: 16000, timeInBed: 18600, deep: 3000, rem: 3000, light: 10000, efficiency: 86, bedStart: '2026-12-09T23:00:00-07:00', bedEnd: '2026-12-10T04:10:00-07:00', hrv: 40, hrvSource: 'export', hrLow: 55, steps: 5000, stepsSource: 'export' },
    '2026-12-11': { sleepSource: 'export', total: 1500, timeInBed: 2400, deep: 0, rem: 0, light: 1500, efficiency: 62.5, bedStart: '2026-12-11T15:00:00-07:00', bedEnd: '2026-12-11T15:40:00-07:00' },
    '2026-12-13': { naps: [{ start: '2026-12-13T03:30', end: '2026-12-13T05:00', min: 83, src: 'export' }, { start: '2026-12-13T14:00', end: '2026-12-13T14:30', min: 30, src: 'ring' }], napMin: 113,
      sleepSource: 'export', total: 7000, timeInBed: 7200, efficiency: 97.2, bedStart: '2026-12-13T01:00:00-07:00', bedEnd: '2026-12-13T03:00:00-07:00' },
    '2026-12-14': { timeInBed: 2400, bedStart: '2026-12-14T15:00:00-07:00', bedEnd: '2026-12-14T15:40:00-07:00', spo2: 94, spo2Source: 'ring' },
    // A real night from the export, and a ring night on a day with a rest period: neither is one of the periods above.
    '2026-12-15': { sleepSource: 'export', total: 26000, timeInBed: 28000, bedStart: '2026-12-14T22:30:00-07:00', bedEnd: '2026-12-15T06:20:00-07:00' },
    '2026-12-16': { sleepSource: 'ring', src: 'ring', total: 25000, timeInBed: 27000, bedStart: '2026-12-15T22:30:00-07:00', bedEnd: '2026-12-16T06:00:00-07:00' }
  };
  const keep15 = JSON.stringify(days['2026-12-15']), keep16 = JSON.stringify(days['2026-12-16']);
  const r = P.ingestFile(days, 'sleepmodel.csv', csv);
  assert.deepStrictEqual(days['2026-12-10'], { steps: 5000, stepsSource: 'export' }, 'the deleted night is gone, the steps stay');
  assert.strictEqual(days['2026-12-11'], undefined, 'a day that held nothing else is gone');
  assert.strictEqual(days['2026-12-13'].total, 5000, 'the real night takes its place');
  assert.deepStrictEqual(days['2026-12-13'].naps, [{ start: '2026-12-13T14:00', end: '2026-12-13T14:30', min: 30, src: 'ring' }], 'and is no longer also a nap; the ring\'s nap stays');
  assert.strictEqual(days['2026-12-13'].napMin, 30);
  assert.deepStrictEqual(days['2026-12-14'], { spo2: 94, spo2Source: 'ring' }, 'the times a rest row left behind are gone');
  assert.strictEqual(JSON.stringify(days['2026-12-15']), keep15, 'a real imported night is not touched');
  assert.strictEqual(JSON.stringify(days['2026-12-16']), keep16, 'nor a ring night on a day with a rest period');
  assert.ok(r.rows >= 4, 'the fixes count as rows, so the app saves them');
  // A file with one total a day (no period types) says nothing about naps, so it leaves them alone.
  const d2 = { '2026-12-13': { naps: [{ start: '2026-12-13T14:00', end: '2026-12-13T14:30', min: 30, src: 'export' }], napMin: 30 } };
  P.ingestFile(d2, 'trends.csv', 'date,Total Sleep Duration\n2026-12-13,25200\n2026-12-12,26000\n');
  assert.strictEqual(d2['2026-12-13'].total, 25200);
  assert.strictEqual(d2['2026-12-13'].napMin, 30);
});

t('0.84: a file with nothing for the day leaves no empty day record behind', () => {
  const S = blank(); S.days['2026-11-02'] = { steps: 4000 };
  const r = OX.ingest(S, LS, [
    // The export's minute-by-minute stress file: a timestamp and two values, no daily summary.
    { name: 'daytimestress.csv', text: 'timestamp;recovery_value;stress_value\n2026-11-01T10:00:00.000Z;;55\n2026-11-02T10:15:00.000Z;12;' },
    // A blood oxygen row that cannot be real is left out, and so is its day.
    { name: 'dailyspo2.csv', text: 'id;day;spo2_percentage;breathing_disturbance_index\nx;2026-11-03;' + q({ average: 12 }) + ';' }
  ]);
  assert.deepStrictEqual(S.days, { '2026-11-02': { steps: 4000 } });
  assert.deepStrictEqual(r.touched, []);
});

t('tags land on the log as tags, timed when they have a start and end, kept over several days, comments as notes', () => {
  const S = blank(); const r = importAll(S);
  const tg = LS.ofType(S, 'dailyTag');
  const by = name => tg.filter(e => e.name === name);
  assert.strictEqual(by('Alcohol').length, 1);
  assert.strictEqual(by('Alcohol')[0].day, '2026-12-10');
  assert.strictEqual(by('Sauna')[0].timed, true);
  assert.strictEqual(by('Sauna')[0].min, 25);
  assert.deepStrictEqual(by('Sick').map(e => e.day), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.strictEqual(by('Cold shower').length, 1, 'custom names are kept');
  assert.ok(LS.ofType(S, 'note').some(e => e.text === 'Alcohol: two beers'));
  assert.ok(tg.every(e => e.src === 'oura' && e.status === 'yes'));
  assert.ok(r.tags >= 4);
});

t('workouts and sessions become entries; importing twice adds nothing; a deleted entry stays deleted', () => {
  const S = blank(); importAll(S);
  const wo = LS.ofType(S, 'workout');
  assert.deepStrictEqual(wo.map(e => [e.name, e.min, e.kcal]), [['Walking', 35, 180], ['Push day', 45, 220]]);
  assert.strictEqual(LS.ofType(S, 'breath').length, 1);
  assert.ok(LS.ofType(S, 'dailyTag').some(e => e.name === 'Meditation' && e.min === 15));
  const before = S.log.length;
  importAll(S);
  assert.strictEqual(S.log.length, before, 'second import adds nothing');
  LS.remove(S, wo[0].id);
  importAll(S);
  assert.strictEqual(LS.ofType(S, 'workout').length, 1, 'deleted workout not brought back');
});

t('a workout already logged near the same time is not doubled', () => {
  const S = blank();
  LS.add(S, 'workout', { name: 'Walk', min: 30 }, { at: '2026-12-11T07:15', src: 'hc' });
  OX.ingest(S, LS, [{ name: 'workout.csv', text: workouts }]);
  assert.strictEqual(LS.ofType(S, 'workout').length, 2);
});

t('daily blood oxygen, breathing disturbances, stress and resilience go on the day; ring readings win', () => {
  const S = blank();
  S.days['2026-12-11'] = { spo2: 95, spo2Source: 'ring' };
  OX.ingest(S, LS, [{ name: 'dailyspo2.csv', text: spo2.replace('2026-12-11;;', '2026-12-11;' + q({ average: 90 }) + ';3') }, { name: 'dailystress.csv', text: stress }, { name: 'dailyresilience.csv', text: resil }]);
  const d = S.days['2026-12-10'];
  assert.strictEqual(d.spo2, 93.4); assert.strictEqual(d.bdi, 6);
  assert.strictEqual(d.stressMin, 90); assert.strictEqual(d.restoreMin, 60); assert.strictEqual(d.stressDay, 'stressful');
  assert.strictEqual(d.resilience, 'solid');
  assert.strictEqual(S.days['2026-12-11'].spo2, 95, 'ring reading kept');
});

t('the API JSON shape imports the same way', () => {
  const S = blank();
  OX.ingest(S, LS, [{ name: 'enhanced_tag.json', text: JSON.stringify({ data: [{ id: 'j1', tag_type_code: 'tag_generic_caffeine', start_time: '2026-12-10T15:00:00-07:00', start_day: '2026-12-10' }] }) }]);
  assert.strictEqual(LS.ofType(S, 'dailyTag')[0].name, 'Caffeine');
});

t('Patterns counts imported tag entries and explicit no, not gaps in the export', () => {
  const S = blank(), dates = Array.from({ length: 36 }, (_, i) => SC.addDays('2026-09-01', i));
  for (const [i, d] of dates.entries()) S.days[d] = { hrv: i % 2 ? 70 : 40, steps: 6500 };
  OX.ingest(S, LS, [{ name: 'enhanced_tag.json', text: JSON.stringify({
    data: dates.filter((_, i) => i % 2 === 0).map(d => ({
      id: 'ear-' + d, tag_type_code: 'custom', custom_name: 'Earplugs', start_day: d, start_time: d + 'T20:00:00-06:00'
    }))
  }) }]);

  // Load the same way as the app, with the importer and analyzer on the same global.
  const fs = require('node:fs'), vm = require('node:vm'), { createRequire } = require('node:module');
  const path = require.resolve('../assets/web/js/optimize.js');
  const web = { require: createRequire(path), LumenOura: OX, LumenStore: LS, LumenScore: SC };
  vm.runInNewContext(fs.readFileSync(path, 'utf8'), web, { filename: path });
  const A = web.LumenOptimize, read = () => ({ readiness: { score: null, parts: [] } });
  const compare = () => A.patterns(dates.map(d => A.collect(S, d, read))).find(x => x.name === 'Tag · earplugs');

  let p = compare();
  assert.strictEqual(p.count, 18);
  assert.strictEqual(p.other, 0);
  assert.strictEqual(p.excluded, 17);
  assert.strictEqual(p.results.length, 0, 'no HRV comparison without any observed no days');

  LS.add(S, 'dailyTag', { name: 'Earplugs', status: 'no' }, { at: dates[1] + 'T20:00' });
  p = compare();
  assert.strictEqual(p.count, 18);
  assert.strictEqual(p.other, 1);
  assert.strictEqual(p.excluded, 16);
  assert.strictEqual(p.results.length, 0, 'one observed no day is below the comparison threshold');
});

t('sleep debt: 14 nights against the goal, naps count, a long night pays back at most 2 hours', () => {
  const days = {};
  for (let i = 0; i < 14; i++) { const d = SC.addDays('2026-12-14', -i); days[d] = { total: 7 * 3600 }; }
  let x = SC.debt(days, '2026-12-14', 8);
  assert.ok(x.min > 600 && x.min < 840, 'about an hour short a night, recent nights weigh most: ' + x.min);
  assert.strictEqual(x.level, 'high');
  days['2026-12-14'].napMin = 60;
  assert.ok(SC.debt(days, '2026-12-14', 8).min < x.min, 'a nap lowers the debt');
  days['2026-12-13'].total = 14 * 3600;
  const y = SC.debt(days, '2026-12-14', 8);
  assert.ok(y.min > 400, 'one 14-hour night does not wipe out two weeks: ' + y.min);
  assert.strictEqual(SC.debt({ '2026-12-14': { total: 1 } }, '2026-12-14', 8), null, 'needs 7 measured nights');
});

t('sleep need for debt comes from the person\'s own nights, between 7 and 8 hours, not from a goal (0.78)', () => {
  const nights = (h, n, from) => { const days = {}; for (let i = from || 0; i < n; i++) days[SC.addDays('2026-12-14', -i)] = { total: h * 3600 }; return days; };
  // A long sleeper on a roadmap that asks a little more each week is not in debt to the target.
  const long = nights(8.2, 70);
  assert.strictEqual(SC.sleepNeed(long, '2026-12-14', 8.4), 8, 'never over 8 hours, whatever the target says');
  assert.strictEqual(SC.debt(long, '2026-12-14', SC.sleepNeed(long, '2026-12-14', 8.4)).level, 'none');
  assert.strictEqual(SC.debt(long, '2026-12-14', 8.4).level, 'moderate', 'against the stretch target the same nights looked like debt');
  // A short sleeper whose target starts near their own average does carry debt: the need never goes under 7 hours.
  const short = nights(6.5, 70);
  assert.strictEqual(SC.sleepNeed(short, '2026-12-14', 6.6), 7);
  assert.strictEqual(SC.debt(short, '2026-12-14', SC.sleepNeed(short, '2026-12-14', 6.6)).level, 'high');
  // The average, not the middle night: a few bad nights must not leave a steady sleeper permanently in debt.
  const skew = nights(7.9, 70); Object.keys(skew).forEach((d, i) => { if (i % 7 === 0) skew[d].total = 5.8 * 3600; });
  const needS = SC.sleepNeed(skew, '2026-12-14', 8);
  assert.ok(Math.abs(needS - 7.6) < 0.01, 'the average of six 7.9 h nights and one 5.8 h night: ' + needS);
  assert.ok(SC.debt(skew, '2026-12-14', needS).min < 60, 'the same pattern as before is not debt: ' + SC.debt(skew, '2026-12-14', needS).min);
  // The two weeks being judged do not set their own bar: two short weeks after eight usual ones are debt.
  const dip = Object.assign(nights(7.8, 70, 14), nights(6.8, 14));
  assert.strictEqual(SC.sleepNeed(dip, '2026-12-14', 8), 7.8);
  assert.strictEqual(SC.debt(dip, '2026-12-14', SC.sleepNeed(dip, '2026-12-14', 8)).level, 'high');
  // Naps count toward what a person usually gets, and estimated nights are left out.
  const naps = nights(7, 70); Object.keys(naps).forEach(d => { naps[d].napMin = 30; });
  assert.strictEqual(SC.sleepNeed(naps, '2026-12-14', 8), 7.5);
  // Too little history: the goal that was set, or 8 hours, still inside 7 to 9.
  assert.strictEqual(SC.sleepNeed(nights(6, 20), '2026-12-14', 7.5), 7.5);
  assert.strictEqual(SC.sleepNeed({}, '2026-12-14'), 8);
  assert.strictEqual(SC.sleepNeed({}, '2026-12-14', 6), 7);
});

t('recovery index: lowest heart rate early in the night scores well, late scores lower', () => {
  const curve = lowAt => Array.from({ length: 20 }, (_, i) => [i * 50, i * 50 === lowAt ? 48 : 56]);
  const early = SC.recoveryIndex({ hrNight: curve(300), timeInBed: 8 * 3600 });
  const late = SC.recoveryIndex({ hrNight: curve(900), timeInBed: 8 * 3600 });
  assert.strictEqual(early.score, 100);
  assert.ok(late.score < 50);
  assert.strictEqual(early.afterMin, 144);
});

t('readiness gains sleep balance and recovery index parts', () => {
  const days = {};
  for (let i = 0; i < 20; i++) days[SC.addDays('2026-12-14', -i)] = { total: 8 * 3600, timeInBed: 8.5 * 3600, efficiency: 94, latency: 600, hrv: 50, hrvSource: 'ring', hrAvg: 55, hrSource: 'ring', bedStart: '2026-12-01T22:40:00-07:00', bedEnd: '2026-12-02T06:40:00-07:00' };
  const r = SC.readiness(days, '2026-12-14', { sleep: 8, rules: 'before' });
  const ks = r.parts.map(p => p.k);
  assert.ok(ks.includes('Sleep balance') && ks.includes('Recovery index'));
  assert.strictEqual(r.parts.find(p => p.k === 'Sleep balance').score, 100);
});

t('the ring: a daytime run of sleep readings outside the night is a nap', () => {
  // Night 22:40 to 06:40 (bedtime period), then HRV blocks from 14:00 to 14:40.
  const base = Date.parse('2026-12-09T22:40:00-07:00') / 1000;
  const lines = ['A 0 ' + base];
  lines.push('E 76 0 ' + [0, 8 * 36000].map(v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b.toString('hex'); }).join(''));
  for (let k = 0; k < 96; k++) lines.push('E 5d ' + (k * 3000) + ' 3430');
  const nap0 = (15 * 3600 + 20 * 60) * 10; // 14:00 is 15h20m after 22:40
  for (let k = 0; k < 9; k++) lines.push('E 5d ' + (nap0 + k * 3000) + ' 3a28');
  const out = RG.build(lines.join('\n'), 75);
  const day = out.days['2026-12-10'];
  assert.ok(day && day.ringNaps && day.ringNaps.length === 1, JSON.stringify(day && day.ringNaps));
  assert.strictEqual(day.ringNaps[0].start, '2026-12-10T13:55');
  const days = {}; RG.merge(days, out.days);
  assert.strictEqual(days['2026-12-10'].napMin, 45);
  assert.strictEqual(days['2026-12-10'].naps[0].src, 'ring');
});

console.log(n + ' Oura import tests passed');

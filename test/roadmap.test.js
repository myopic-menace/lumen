// Lumen roadmap tests (Node). Run: TZ=America/Denver node test/roadmap.test.js
'use strict';
const assert = require('assert');
const RM = require('../assets/web/js/roadmap.js');
const LS = require('../assets/web/js/store.js');
const OP = require('../assets/web/js/optimize.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const base = { sleep: 7, reg: 50, rhr: 58, hrv: 40, steps: 6000, cardio: 60, strength: 1 };
const x = d => ({ today: d, need: 8, weightKg: 80, labs: { ApoB: { value: 95, day: '2026-07-01' }, HbA1c: { value: 5.1, day: '2026-12-01' } } });

t('day one asks for one week\'s step, not the whole phase', () => {
  const R = RM.build({ start: '2026-12-13', base }, base, x('2026-12-13'));
  assert.equal(R.phase, 0); assert.equal(R.week, 1);
  const steps = R.metrics.find(m => m.k === 'steps');
  assert.equal(steps.ideal, 12000); assert.equal(steps.target, 6000 + Math.round(6000 / 24 / 500) * 500); assert.equal(steps.phaseEnd, 7500);
  assert.equal(R.metrics.find(m => m.k === 'rhr').ideal, 52);
  assert.equal(R.metrics.find(m => m.k === 'hrv').ideal, 48, 'HRV peak is personal: 20% over baseline');
  assert.ok(R.peak >= 0 && R.peak <= 100);
});
t('phases follow the calendar and targets reach the peak at the end', () => {
  const R = RM.build({ start: '2026-01-01', base }, base, x('2026-07-01'));
  assert.equal(R.phase, 3);
  assert.equal(R.metrics.find(m => m.k === 'steps').target, 12000);
  assert.equal(R.phases[1].from, '2026-02-12');
});
t('status compares with this week\'s target', () => {
  const R = RM.build({ start: '2026-12-13', base }, Object.assign({}, base, { steps: 9000, rhr: 62 }), x('2026-12-13'));
  assert.equal(R.metrics.find(m => m.k === 'steps').status, 'on');
  assert.equal(R.metrics.find(m => m.k === 'rhr').status, 'behind');
  assert.equal(RM.behind(R)[0].status, 'behind');
});
t('labs show optimal or outside, and when a test is due', () => {
  const R = RM.build({ start: '2026-12-13', base }, base, x('2026-12-13'));
  const apob = R.labs.find(l => l.name === 'ApoB'), a1c = R.labs.find(l => l.name === 'HbA1c'), glu = R.labs.find(l => l.name === 'Fasting glucose');
  assert.equal(apob.ok, false); assert.equal(apob.due, true); assert.equal(a1c.ok, true); assert.equal(a1c.due, false); assert.equal(glu.value, null);
});
t('a measure already at its peak is held, not lowered', () => {
  const R = RM.build({ start: '2026-12-13', base: Object.assign({}, base, { steps: 14000 }) }, base, x('2026-12-13'));
  assert.equal(R.metrics.find(m => m.k === 'steps').target, 14000);
});
t('the roadmap sets the daily targets, and the day mode still scales them', () => {
  const S = LS.migrate({ days: {}, log: [], goals: { steps: 8000, cal: 400 } });
  S.roadmap = { on: true, start: '2026-12-13', daily: { steps: 6500, aerobic: 70, strength: 1, sleep: 7.5 } };
  assert.equal(OP.plan(S, '2026-12-13').steps, 6500); assert.equal(OP.plan(S, '2026-12-13').sleep, 7.5);
  S.gear = { day: '2026-12-13', mode: 'push' }; assert.equal(OP.plan(S, '2026-12-13').steps, 8100);
  S.roadmap.on = false; S.gear = null; assert.equal(OP.plan(S, '2026-12-13').steps, 8000);
});
t('bedtime spread and week keys', () => {
  assert.equal(RM.spread([1320, 1320, 1320, 1320, 1320]), 0);
  assert.equal(RM.spread([1320, 1330]), null);
  assert.equal(RM.weekOf('2026-12-13'), '2026-12-07'); assert.equal(RM.weekOf('2026-12-14'), '2026-12-14');
});
t('adaptive steps hold on sparse or paused weeks, then advance once across a gap', () => {
  const rm = { start: '2026-12-01', base: { sleep: 6, rhr: 60 } };
  function run(day, closed, paused = false) {
    const r = RM.build(rm, closed, { ...x(day), review: { recent: closed, closed, paused } });
    rm.progress = JSON.parse(JSON.stringify(r.progress));
    return r.progress;
  }
  const start = run('2026-12-01', {});
  assert.equal(run('2026-12-08', {}).sleep.target, start.sleep.target);
  assert.equal(run('2026-12-15', {sleep:8}, true).sleep.level, 1);
  assert.equal(run('2026-12-22', {sleep:5, rhr:65}).rhr.level, 1);
  const later = run('2027-01-19', {sleep:8, rhr:53});
  assert.equal(later.sleep.level, 2);
  assert.equal(later.rhr.level, 2);
  assert.equal(run('2027-01-20', {sleep:8}).sleep.level, 2);
});
t('matching weekdays omit missing values but preserve observed zeros', () => {
  const a = [1,2,3,4,5,null,90], b = [0,1,2,3,4,80,null];
  assert.deepEqual(RM.compareWeeks(a,b,'steps'), {n:5, now:3, prior:2});
  a[0] = null;
  assert.equal(RM.compareWeeks(a,b,'steps').now, null);
  assert.equal(RM.compareWeeks(a,b,'fiber').now, 3.5);
});
t('38.2 a trial week is judged against the baseline week, with its spread, and missing days are left out', () => {
  // a clear, steady gain on every matched weekday
  let r = RM.trialCompare([7.6,7.5,7.7,7.6,7.5,7.6,7.7], [7,7.1,7,6.9,7,7.1,7], 'sleep', 1);
  assert.equal(r.verdict, 'better'); assert.equal(r.n, 7); assert.equal(r.omitted, 0); assert.ok(r.diff > 0.5 && r.se < 0.1);
  // the same average gain made by one outlier night is inside the spread
  r = RM.trialCompare([7,7.1,7,6.9,7,7.1,11.2], [7,7.1,7,6.9,7,7.1,7], 'sleep', 1);
  assert.equal(r.verdict, 'within');
  // lower is better for resting heart rate
  assert.equal(RM.trialCompare([52,53,52,51,52,53,52], [57,58,57,56,57,58,57], 'rhr', -1).verdict, 'better');
  assert.equal(RM.trialCompare([62,63,62,61,62,63,62], [57,58,57,56,57,58,57], 'rhr', -1).verdict, 'worse');
  // a missing day on either side is omitted, never a zero; too few matched days gives no verdict
  r = RM.trialCompare([7.6,null,7.7,7.6,null,7.6,7.7], [7,7.1,null,6.9,7,7.1,7], 'sleep', 1);
  assert.equal(r.n, 4); assert.equal(r.omitted, 3); assert.equal(r.verdict, 'few'); assert.equal(r.now, null);
  // identical weeks: no change, and no division by zero
  r = RM.trialCompare([8000,8000,8000,8000,8000,8000,8000], [8000,8000,8000,8000,8000,8000,8000], 'steps', 1);
  assert.equal(r.verdict, 'within'); assert.equal(r.diff, 0);
  // bedtime consistency is one spread per week: 10 minutes is the smallest change worth a word
  r = RM.trialCompare([1380,1385,1378,1382,1381,1379,1383], [1350,1420,1380,1330,1440,1390,1360], 'reg', -1);
  assert.equal(r.verdict, 'better'); assert.equal(r.se, null);
});
t('38.4 a target that has not moved says how many weeks it has held', () => {
  const rm = { start: '2026-11-01', base: { steps: 6000 } };
  const review = v => ({ recent: { steps: v }, closed: { steps: v }, paused: false });
  let R = RM.build(rm, { steps: 6000 }, Object.assign(x('2026-11-01'), { review: review(6000) }));
  assert.equal(R.metrics[0].held, 0);
  rm.progress = R.progress;
  R = RM.build(rm, { steps: 6000 }, Object.assign(x('2026-11-22'), { review: review(6000) }));
  assert.equal(R.metrics[0].held, 3); assert.equal(R.metrics[0].reason, 'Hold until the target is met');
  rm.progress = R.progress;
  R = RM.build(rm, { steps: 9000 }, Object.assign(x('2026-11-29'), { review: review(9000) }));
  assert.equal(R.metrics[0].held, 0, 'a met week moves the target, and the count starts again');
  assert.equal(RM.build({ start: '2026-11-01', base: { steps: 6000 }, progress: { steps: { level: 1, week: 2, target: 6500 } } }, { steps: 6000 }, Object.assign(x('2026-11-22'), { review: review(6000) })).metrics[0].held, 3, 'a plan saved before this still counts from its level');
});
t('calendar weeks and Sunday decisions span the year boundary', () => {
  const dates = {start:'2026-12-28',end:'2027-01-03',next:'2027-01-04',due:true};
  assert.deepEqual(RM.reviewDates('2027-01-03'),dates);
  assert.deepEqual(RM.reviewDates('2027-01-04'),dates);
  assert.equal(RM.reviewDates('2027-01-05').due,false);
});
t('progress counts one day per action, honors the small version and follows corrections', () => {
  const mon='2026-12-07', tue='2026-12-08', wed='2026-12-09';
  const plan={key:'walk',size:{walk:{[tue]:'small'}},done:{walk:{[mon]:true}}};
  const days={
    [mon]:[{type:'cardio',activity:'Treadmill',min:12},{type:'workout',name:'Walking',min:20}],
    [tue]:[{type:'cardio',activity:'Walk',min:5}],
    [wed]:[{type:'cardio',activity:'Run',min:35},{type:'workout',name:'Walk',min:5}]
  };
  const count=()=>RM.progress(plan,mon,wed,d=>days[d]).count;
  assert.equal(count(),2);
  days[tue][0].del=true;
  assert.equal(count(),1);
  days[wed][1].min=10;
  assert.equal(count(),2);
  plan.key='protein';
  assert.equal(count(),0);
  days[tue].push({type:'food',meal:'breakfast',protein:20},{type:'food',meal:'breakfast',protein:5});
  days[wed].push({type:'food',meal:'lunch',protein:35});
  assert.equal(count(),1);
  plan.key='fiber';
  assert.equal(count(),0);
  plan.key='quiet'; days[wed].push({type:'breath',min:5});
  assert.equal(count(),1);
  plan.key='strength'; days[mon].push({type:'strength',sets:[{}]});
  assert.equal(count(),1);
});
t('someone already doing cardio keeps it going instead of a starter walk', () => {
  const regular = Array.from({length:6},()=>({type:'cardio',activity:'Stairs',min:30}));
  assert.equal(RM.isActive(regular), true);
  assert.equal(RM.isActive(regular.slice(0,5)), false);
  assert.equal(RM.isActive(regular.map(e=>({...e,min:15}))), false, 'short sessions alone are not regular cardio');
  assert.equal(RM.isActive(regular.map((e,i)=>i?e:{...e,del:true})), false, 'a deleted entry does not count');
  assert.equal(RM.actionFor('steps', true), 'cardio');
  assert.equal(RM.actionFor('steps', false), 'walk');
  assert.equal(RM.actionFor('hrv', true), 'quiet');
  assert.equal(RM.actionFor('strength', true), 'strength');
  const mon='2026-12-07', plan={key:'cardio'};
  const days={[mon]:[{type:'cardio',activity:'Stairs',min:25}],'2026-12-08':[{type:'cardio',activity:'Bike',min:32}]};
  assert.equal(RM.progress(plan,mon,'2026-12-08',d=>days[d]||[]).count, 1, 'a full cardio day needs 30 minutes of any activity');
  assert.equal(RM.progress({...plan,light:true},mon,'2026-12-08',d=>days[d]||[]).count, 2, 'a lighter week counts the 15-minute version');
});
t('a lighter week makes the small version the default, and a chosen full day still wins', () => {
  const d='2026-12-09';
  assert.equal(RM.sizeFor({key:'walk',light:true},d,false),'small');
  assert.equal(RM.sizeFor({key:'walk',light:true,size:{walk:{[d]:'full'}}},d,false),'full');
  assert.equal(RM.sizeFor({key:'walk'},d,false),'full');
});
t('each weekly action is the next step only in its own part of the day', () => {
  const night = { wind: 21 * 60 + 15, bed: 22 * 60 }, at = (h, m) => h * 60 + (m || 0);
  // The report: "Wind down before bed" at 10:30 in the morning.
  assert.equal(RM.fitsNow('quiet', at(10, 30), night), false, 'no wind-down in the morning');
  assert.equal(RM.fitsNow('quiet', at(6), night), false);
  assert.equal(RM.fitsNow('quiet', at(15), night), false, 'nor in the afternoon');
  assert.equal(RM.fitsNow('quiet', at(19, 14), night), false, 'not until two hours before the wind-down starts');
  assert.equal(RM.fitsNow('quiet', at(19, 15), night), true);
  assert.equal(RM.fitsNow('quiet', at(22, 30), night), true, 'still there half an hour past bedtime');
  assert.equal(RM.fitsNow('quiet', at(22, 31), night), false);
  // A bedtime after midnight: the evening runs past 12.
  const owl = { wind: 24 * 60 + 15, bed: 25 * 60 };
  assert.equal(RM.fitsNow('quiet', at(0, 40), owl), true, 'a late sleeper still gets it after midnight');
  assert.equal(RM.fitsNow('quiet', at(22, 15), owl), true);
  assert.equal(RM.fitsNow('quiet', at(10, 30), owl), false);
  assert.equal(RM.fitsNow('quiet', at(20), null), true, 'without a bedtime plan the evening still counts');
  assert.equal(RM.fitsNow('quiet', at(10, 30), null), false);
  // Breakfast actions belong to the morning.
  for (const k of ['protein', 'fiber']) {
    assert.equal(RM.fitsNow(k, at(7), night), true);
    assert.equal(RM.fitsNow(k, at(11), night), false, k + ' at breakfast is not an afternoon step');
    assert.equal(RM.fitsNow(k, at(20), night), false);
  }
  // The lunch walk waits for late morning; movement stops 90 minutes before the wind-down and never runs past 9 PM.
  assert.equal(RM.fitsNow('walk', at(7), night), false, 'no lunch walk at 7 AM');
  assert.equal(RM.fitsNow('walk', at(11), night), true);
  for (const k of ['walk', 'cardio', 'strength']) {
    assert.equal(RM.fitsNow(k, at(13), night), true);
    assert.equal(RM.fitsNow(k, at(19, 44), night), true);
    assert.equal(RM.fitsNow(k, at(19, 45), night), false, k + ' is not offered close to bed');
    assert.equal(RM.fitsNow(k, at(20, 59), owl), true);
    assert.equal(RM.fitsNow(k, at(21), owl), false);
    assert.equal(RM.fitsNow(k, at(5, 59), night), false);
  }
  assert.equal(RM.fitsNow('cardio', at(6), night), true);
  assert.equal(RM.fitsNow('nothing', at(12), night), false);
  for (const k of Object.keys(RM.actions)) assert.equal([0, 180, 360, 630, 780, 1080, 1230, 1320].some(m => RM.fitsNow(k, m, night)), true, k + ' has a time of day');
});
t('a gap inside the ordinary wobble of a two-week average reads Close, never Behind (0.78)', () => {
  // Near the peak one week's step is tiny: a resting heart rate 1 bpm over the target, sleep 12 minutes under it
  // and HRV 2 ms under it are noise, not falling behind.
  const near = { sleep: 8.2, reg: 22, rhr: 54, hrv: 46, steps: 11800, cardio: 290, strength: 3 };
  const st = (now, k) => RM.build({ start: '2026-12-13', base: near }, Object.assign({}, near, now), x('2026-12-13')).metrics.find(m => m.k === k).status;
  assert.equal(st({ rhr: 55 }, 'rhr'), 'close');
  assert.equal(st({ rhr: 57 }, 'rhr'), 'behind', 'a real gap still reads Behind');
  assert.equal(st({ sleep: 8.0 }, 'sleep'), 'close');
  assert.equal(st({ sleep: 7.5 }, 'sleep'), 'behind');
  assert.equal(st({ hrv: 44 }, 'hrv'), 'close');
  assert.equal(st({ hrv: 40 }, 'hrv'), 'behind');
  assert.equal(st({ steps: 11600 }, 'steps'), 'close'); // the target rounds to 12,000
  assert.equal(st({ steps: 9000 }, 'steps'), 'behind');
  // A measure already at its peak is held to the same wobble, not to "1" of its own unit (which was an hour of sleep).
  const peak = Object.assign({}, near, { sleep: 8.6 });
  const at = now => RM.build({ start: '2026-12-13', base: peak }, Object.assign({}, peak, now), x('2026-12-13')).metrics.find(m => m.k === 'sleep').status;
  assert.equal(at({ sleep: 8.6 }), 'on');
  assert.equal(at({ sleep: 8.4 }), 'close');
  assert.equal(at({ sleep: 7.4 }), 'behind');
  // Strength days are whole numbers: one day short of a held peak is Close, as before.
  assert.equal(st({ strength: 2 }, 'strength'), 'close');
});
console.log(n + ' roadmap tests passed');

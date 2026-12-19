/* Readiness baseline across a ring switch, and early illness signs (score.js). Synthetic nights only. */
'use strict';
const assert = require('assert');
const SC = require('../assets/web/js/score.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const day = i => SC.addDays('2026-12-14', i);
function night(src, extra) {
  return Object.assign({ total: 27000, timeInBed: 28800, efficiency: 93, latency: 600, bedStart: '2026-12-13T22:30', bedEnd: '2026-12-14T06:30',
    hrv: 50, hrAvg: 55, hrvSource: src, hrSource: src, hrvCount: 50, hrCount: 50, sleepSource: src, src: src === 'export' ? 'export' : 'ring' }, extra || {});
}

t('the first nights on Lumen use the maker export as their normal, and say so', () => {
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('export', { hrv: 48 + (i % 3), hrAvg: 56 });
  days[day(0)] = night('ring');
  const r = SC.readiness(days, day(0));
  assert.ok(r.score !== null);
  assert.ok(r.notes.some(x => /ring maker's app until Lumen has a week/.test(x)));
});

t('once Lumen has a week of its own, only its own nights count', () => {
  const days = {};
  for (let i = -30; i < -8; i++) days[day(i)] = night('export', { hrv: 90 });
  for (let i = -8; i < 0; i++) days[day(i)] = night('ring', { hrv: 50 });
  days[day(0)] = night('ring', { hrv: 50 });
  const r = SC.readiness(days, day(0));
  assert.ok(!r.notes.some(x => /ring maker/.test(x)));
  assert.ok(!r.notes.some(x => /below your normal/.test(x)));
});

t('the maker app through Health Connect joins once registered', () => {
  const days = {};
  for (let i = -20; i < 0; i++) days[day(i)] = night('com.example.ringapp');
  days[day(0)] = night('ring');
  { const r = SC.readiness(days, day(0)); assert.ok(r.score === null || (r.early && r.parts[0].score === null && r.parts[1].score === null), 'no heart baseline is mixed in; at most an early estimate'); }
  SC.sameRing('com.example.ringapp');
  assert.ok(SC.readiness(days, day(0)).score !== null);
});

t('another app is never mixed in', () => {
  const days = {};
  for (let i = -20; i < 0; i++) days[day(i)] = night('com.other.watch');
  days[day(0)] = night('ring');
  { const r = SC.readiness(days, day(0)); assert.ok(r.score === null || (r.early && r.parts[0].score === null && r.parts[1].score === null), 'no heart baseline is mixed in; at most an early estimate'); }
});

t('two signs together flag possible illness; one alone does not', () => {
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { resp: 14, tempDev: 0 });
  days[day(0)] = night('ring', { tempDev: 0.7 });
  assert.strictEqual(SC.illness(days, day(0)).flag, false);
  days[day(0)] = night('ring', { tempDev: 0.7, resp: 15.5, hrAvg: 60 });
  const ill = SC.illness(days, day(0));
  assert.strictEqual(ill.flag, true); assert.strictEqual(ill.signs.length, 3);
  assert.ok(/^Possible early signs of illness/.test(SC.readiness(days, day(0)).notes[0]));
});

t('0.79: the same signs after drinks the evening before are not read as illness, and the note says why', () => {
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { resp: 14, tempDev: 0 });
  days[day(0)] = night('ring', { tempDev: 0.7, resp: 15.5, hrAvg: 60 });
  const ill = SC.illness(days, day(0), { drank: true });
  assert.strictEqual(ill.flag, false); assert.strictEqual(ill.drank, true); assert.strictEqual(ill.signs.length, 3);
  const r = SC.readiness(days, day(0), { drank: true });
  assert.ok(/^Last night shows .*You logged drinks the evening before, which usually does this, so it is not read as a sign of illness\.$/.test(r.notes[0]), r.notes[0]);
  assert.ok(!r.notes.some(x => /Possible early signs of illness/.test(x)));
  // The score itself is not softened: the heart readings are what they are.
  assert.strictEqual(r.score, SC.readiness(days, day(0)).score);
  // One sign after drinks is nothing to explain, and without drinks nothing changes.
  days[day(0)] = night('ring', { tempDev: 0.7 });
  assert.strictEqual(SC.illness(days, day(0), { drank: true }).drank, false);
  assert.strictEqual(SC.readiness(days, day(0), { drank: true }).notes.some(x => /drinks/.test(x)), false);
  assert.strictEqual(SC.illness(days, day(0), { drank: false }).flag, false);
});

t('missing sleep latency cannot create a sleep score or inflate readiness', () => {
  const days={};
  for(let i=-8;i<0;i++) days[day(i)]=night('ring',{bedStart:null});
  const r=days[day(0)]={total:28800,latency:null,hrv:50,hrvSource:'ring'};
  assert.strictEqual(SC.sleepScore(days,day(0)).score,null);
  assert.strictEqual(SC.readiness(days,day(0)).parts.find(p=>p.k.includes('sleep')).score,null);
  r.latency=0;
  assert.strictEqual(SC.sleepScore(days,day(0)).parts[2].score,100);
});
t('movement distinguishes missing observations from measured zero', () => {
  for(const key of ['steps','activeCal']) {
    const r={steps:0,activeCal:0,[key]:null};
    const a=SC.activity({d:r},'d');
    assert.strictEqual(a.score,null);
    assert.deepStrictEqual(a.parts.map(p=>p.score),key==='steps'?[null,0]:[0,null]);
  }
});

t('0.78: a day the ring covered without a step count is scored on active calories, and says so', () => {
  // A ring that Lumen reads itself sends active calories and no steps, so past days never had a Movement score.
  const ring = SC.activity({ d: { activeCal: 300, activityHours: 17, activityWeightKg: 80 } }, 'd', { cal: 400 });
  assert.strictEqual(ring.score, 75);
  assert.ok(ring.notes.some(n => /Scored on active calories alone/.test(n)), ring.notes.join(' | '));
  assert.deepStrictEqual(ring.parts.map(p => p.score), [null, 75]);
  // Part of a day is still not a score, and neither is a lone measure from anywhere else (an unfinished sync).
  const part = SC.activity({ d: { activeCal: 300, activityHours: 9, activityWeightKg: 80 } }, 'd', { cal: 400 });
  assert.strictEqual(part.score, null);
  assert.ok(part.notes.some(n => /covered 9 of the 16 hours/.test(n)), part.notes.join(' | '));
  assert.strictEqual(SC.activity({ d: { activeCal: 300 } }, 'd', { cal: 400 }).score, null);
  assert.strictEqual(SC.activity({ d: { steps: 9000 } }, 'd').score, null);
  // With both measures nothing changes.
  const both = SC.activity({ d: { steps: 8000, activeCal: 200, activityHours: 17 } }, 'd', { steps: 8000, cal: 400 });
  assert.strictEqual(both.score, 80);
  assert.ok(!both.notes.some(n => /alone/.test(n)));
});

t('0.67: a few nights in, readiness is an early estimate, marked so, with heart readings against the nights there are', () => {
  const days = {};
  for (let i = -2; i < 0; i++) days[day(i)] = night('ring', { stagesMissing: true, sleepFrom: 'heart' });
  days[day(0)] = night('ring', { stagesMissing: true, sleepFrom: 'heart' });
  const two = SC.readiness(days, day(0));
  assert.ok(two.score > 0 && two.early && two.partial && two.have === 2);
  assert.strictEqual(two.parts[0].score, null);
  assert.ok(two.notes.some(x => /^Estimate · .*has 2 so far/.test(x)));
  days[day(-3)] = night('ring');
  const three = SC.readiness(days, day(0));
  assert.ok(three.early && three.have === 3 && three.parts[0].score !== null && three.parts[1].score !== null);
  assert.strictEqual(SC.readiness({ [day(0)]: { steps: 10 } }, day(0)).score, null);
});
t('0.80: the shares listed under How scores work are the shares the score really uses', () => {
  // Readiness weighs seven parts 30, 25, 15, 20, 10, 5 and 10: 115 in all. The page listed those numbers as percentages.
  const days = {};
  for (let i = -30; i <= 0; i++) days[day(i)] = night('ring', { hrv: 48 + (i % 3), tempDev: 0.1, activeCal: 400, activityHours: 18 });
  const parts = SC.readiness(days, day(0)).parts, all = parts.reduce((a, p) => a + p.w, 0);
  assert.strictEqual(parts.length, 7);
  let listed = 0;
  parts.forEach(p => {
    const m = SC.METHODS.find(x => x.k === p.k);
    assert.ok(m, p.k + ' is listed');
    const share = +/^Readiness (\d+)%$/.exec(m.w)[1];
    assert.ok(Math.abs(share - 100 * p.w / all) < 1, p.k + ': listed ' + share + '%, used ' + (100 * p.w / all).toFixed(1) + '%');
    listed += share;
  });
  assert.strictEqual(listed, 100);
  ['Sleep', 'Movement'].forEach(s => assert.strictEqual(SC.METHODS.filter(m => m.w.indexOf(s + ' ') === 0).reduce((a, m) => a + +/(\d+)%/.exec(m.w)[1], 0), 100, s));
  assert.ok(!SC.METHODS.some(m => /^Activity /.test(m.w)), 'the third score has one name');
});
console.log(n + ' readiness tests passed');

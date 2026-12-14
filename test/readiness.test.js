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
  assert.strictEqual(SC.readiness(days, day(0)).score, null);
  SC.sameRing('com.example.ringapp');
  assert.ok(SC.readiness(days, day(0)).score !== null);
});

t('another app is never mixed in', () => {
  const days = {};
  for (let i = -20; i < 0; i++) days[day(i)] = night('com.other.watch');
  days[day(0)] = night('ring');
  assert.strictEqual(SC.readiness(days, day(0)).score, null);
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
console.log(n + ' readiness tests passed');

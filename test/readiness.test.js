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
  assert.strictEqual(ring.score, 64);
  assert.ok(ring.notes.some(n => /Scored on active calories alone/.test(n)), ring.notes.join(' | '));
  assert.deepStrictEqual(ring.parts.map(p => p.score), [null, 63.75]);
  // Part of a day is still not a score, and neither is a lone measure from anywhere else (an unfinished sync).
  const part = SC.activity({ d: { activeCal: 300, activityHours: 9, activityWeightKg: 80 } }, 'd', { cal: 400 });
  assert.strictEqual(part.score, null);
  assert.ok(part.notes.some(n => /covered 9 of the 16 hours/.test(n)), part.notes.join(' | '));
  assert.strictEqual(SC.activity({ d: { activeCal: 300 } }, 'd', { cal: 400 }).score, null);
  assert.strictEqual(SC.activity({ d: { steps: 9000 } }, 'd').score, null);
  // With both measures nothing changes.
  const both = SC.activity({ d: { steps: 8000, activeCal: 200, activityHours: 17 } }, 'd', { steps: 8000, cal: 400 });
  assert.strictEqual(both.score, 68);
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
t('0.83: a length of time under an hour is said in minutes', () => {
  assert.strictEqual(SC.span(13 * 60), '13 min');
  assert.strictEqual(SC.span(59 * 60 + 40), '1h 00m', 'what rounds up to an hour is an hour');
  assert.strictEqual(SC.span(59 * 60 + 20), '59 min');
  assert.strictEqual(SC.span(80 * 60), '1h 20m');
  assert.strictEqual(SC.hm(13 * 60), '0h 13m', 'the table form is unchanged');
});
t('0.83: a night a few minutes under the plan is not called short; a real shortfall is, in plain minutes', () => {
  const short = m => SC.sleepScore({ [day(0)]: night('ring', { total: 8 * 3600 - m * 60 }) }, day(0), { sleep: 8 }).notes.filter(x => /short of your/.test(x));
  assert.deepStrictEqual(short(13), []);
  assert.deepStrictEqual(short(14), []);
  assert.deepStrictEqual(short(15), ['15 min short of your 8h 00m sleep plan.']);
  assert.deepStrictEqual(short(40), ['40 min short of your 8h 00m sleep plan.']);
  assert.deepStrictEqual(short(95), ['1h 35m short of your 8h 00m sleep plan.']);
  assert.deepStrictEqual(short(-20), [], 'a longer night says nothing');
});
t('0.83: sleep balance and the recovery index say minutes under an hour', () => {
  const days = {};
  for (let i = -70; i <= 0; i++) days[day(i)] = night('ring', { total: (i > -14 && i % 4 === 0 ? 7.25 : 7.5) * 3600, tempDev: 0.1, activeCal: 400, activityHours: 18 });
  const bal = SC.readiness(days, day(0)).parts.find(p => p.k === 'Sleep balance');
  assert.ok(/^\d\d min debt$/.test(bal.v), bal.v);
  const curve = at => { const c = []; for (let q = 0; q <= 20; q++) c.push([q * 50, 60 - (q * 50 === at ? 10 : 0)]); return c; };
  assert.strictEqual(SC.recoveryIndex({ hrNight: curve(100), timeInBed: 8 * 3600 }).text, 'lowest 48 min in');
  assert.strictEqual(SC.recoveryIndex({ hrNight: curve(500), timeInBed: 8 * 3600 }).text, 'lowest 4h 00m in');
});
t('0.83: the rolling movement day names only what yesterday has', () => {
  const live = (y, r) => SC.activityLive({ [day(-1)]: y, [day(0)]: r }, day(0), { steps: 8000, cal: 400 }, 0.4).notes.join(' ');
  assert.ok(/60% of yesterday's steps and active calories\./.test(live({ steps: 9000, activeCal: 420 }, { steps: 100, activeCal: 30 })));
  assert.ok(/60% of yesterday's active calories\./.test(live({ activeCal: 420 }, { activeCal: 30 })));
  assert.ok(/60% of yesterday's steps\./.test(live({ steps: 9000 }, { steps: 100 })));
});
t('0.83: a temperature difference is said in the unit the person reads, and flagged at the same point either way', () => {
  assert.strictEqual(SC.tempDiff(0.5), '+0.5 °C');
  assert.strictEqual(SC.tempDiff(0.5, true), '+0.9 °F');
  assert.strictEqual(SC.tempDiff(-0.25, true), '−0.5 °F');
  assert.strictEqual(SC.tempDiff(0, true), '+0.0 °F');
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { tempDev: 0, resp: 14 });
  days[day(0)] = night('ring', { tempDev: 0.6, resp: 15.5 });
  const c = SC.readiness(days, day(0), {}), f = SC.readiness(days, day(0), { us: true });
  assert.strictEqual(c.parts.find(p => p.k === 'Body temperature').v, '+0.6 °C');
  assert.strictEqual(f.parts.find(p => p.k === 'Body temperature').v, '+1.1 °F');
  assert.strictEqual(c.score, f.score, 'the units change the words, never the score');
  assert.ok(c.notes.some(x => /temperature \+0\.6 °C and breathing 1\.5 breaths\/min faster/.test(x)), c.notes.join(' | '));
  assert.ok(f.notes.some(x => /temperature \+1\.1 °F and breathing 1\.5 breaths\/min faster/.test(x)) && !f.notes.some(x => /°C/.test(x)), f.notes.join(' | '));
  assert.deepStrictEqual(SC.illness(days, day(0), {}).flag, SC.illness(days, day(0), { us: true }).flag);
});
t('0.99: an ordinary night is good, not top; one high HRV night is not a 97; a poor night still scores low', () => {
  const days = {}, ord = i => night('ring', { hrv: 50 + (i % 5) - 2, hrAvg: 63 + (i % 3) - 1, tempDev: 0.05, activeCal: 400, activityHours: 18, total: 7.75 * 3600, efficiency: 89 });
  for (let i = -60; i <= 0; i++) days[day(i)] = ord(i + 60);
  days[day(0)] = Object.assign(ord(2), { hrAvg: 63 });
  const now = SC.readiness(days, day(0)).score, was = SC.readiness(days, day(0), { rules: 'before' }).score;
  assert.ok(was >= 92, 'before ' + was); assert.ok(now >= 76 && now <= 86, 'now ' + now);
  days[day(0)] = Object.assign(ord(2), { hrv: 62, hrAvg: 62 });
  const high = SC.readiness(days, day(0)), hz = high.parts[0].score;
  for (let i = -6; i < 0; i++) days[day(i)].hrv = 62;
  assert.ok(SC.readiness(days, day(0)).parts[0].score >= hz || hz === 100, 'a high week backs the night up');
  days[day(0)] = Object.assign(ord(2), { hrv: 40, hrAvg: 68, efficiency: 78, total: 5.5 * 3600 });
  assert.ok(SC.readiness(days, day(0)).score < 50, 'poor ' + SC.readiness(days, day(0)).score);
});
t('0.99: a lone high night counts for half its rise; a low one counts in full', () => {
  const days = {};
  for (let i = -60; i < 0; i++) days[day(i)] = night('ring', { hrv: 50 * Math.exp((i % 2 ? 1 : -1) * 0.1) });
  const at = hrv => { days[day(0)] = night('ring', { hrv }); return SC.readiness(days, day(0)).parts[0].score; };
  const up = at(50 * Math.exp(0.15)), down = at(50 * Math.exp(-0.15));
  assert.ok(up > 85 && up < 95, 'up ' + up); assert.ok(down > 30 && down < 40, 'down ' + down);
});
t('0.99: 100 can be reached, and only when every part is at its best', () => {
  const days = {}, best = x => night('ring', Object.assign({ total: 8.2 * 3600, timeInBed: 8.6 * 3600, efficiency: 96, hrAvg: 48, tempDev: 0, activeCal: 500, activityHours: 18 }, x));
  for (let i = -70; i < 0; i++) days[day(i)] = best({ hrv: 78 + (i % 2 ? 2 : -2) });
  for (let i = -7; i < 0; i++) days[day(i)].hrv = 84;
  const at = x => { days[day(0)] = best(Object.assign({ hrv: 88 }, x)); return SC.day(days, day(0), { sleep: 8, steps: 8000, cal: 400 }); };
  assert.strictEqual(at().sleep.score, 100); assert.strictEqual(at().readiness.score, 100);
  assert.ok(SC.to100(at().readiness.parts, {}).every(p => p.met && p.need));
  // Short of the best in any one part is never 100, however little it costs.
  [{ hrAvg: 51 }, { hrv: 80 }, { tempDev: 0.15 }, { efficiency: 94 }, { latency: 1000 }, { total: 7.9 * 3600 }].forEach(x => assert.ok(at(x).readiness.score < 100, JSON.stringify(x)));
  [{ efficiency: 94 }, { latency: 1000 }, { total: 7.9 * 3600 }, { total: 9.6 * 3600 }, { efficiency: null }, { bedStart: null }].forEach(x => assert.ok(!(at(x).sleep.score >= 100), JSON.stringify(x)));
  // Beating your own normal is not enough when the heart rate itself is ordinary.
  for (let i = -70; i < 0; i++) days[day(i)].hrAvg = 70;
  assert.ok(at({ hrAvg: 60 }).readiness.score < 100);
  // An easy goal does not make 100 easy.
  assert.ok(SC.activity({ d: { steps: 9000, activeCal: 450 } }, 'd', { steps: 4000, cal: 200 }).score < 100);
  assert.strictEqual(SC.activity({ d: { steps: 10000, activeCal: 600 } }, 'd', { steps: 8000, cal: 400 }).score, 100);
  assert.ok(SC.activity({ d: { steps: 9990, activeCal: 600 } }, 'd', { steps: 8000, cal: 400 }).score < 100);
});
t('0.99: meeting a goal earns 85, half as much again earns 100, and the old scoring is still there to compare', () => {
  const at = (f, x) => SC.activity({ d: { steps: 8000 * f, activeCal: 400 * f } }, 'd', Object.assign({ steps: 8000, cal: 400 }, x)).score;
  assert.deepStrictEqual([0, 0.5, 1, 1.25, 1.5, 3].map(f => at(f)), [0, 43, 85, 96, 100, 100]);
  assert.deepStrictEqual([0, 0.5, 1, 1.5].map(f => at(f, { rules: 'before' })), [0, 50, 100, 100]);
});
console.log(n + ' readiness tests passed');

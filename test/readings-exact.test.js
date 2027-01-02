/* Ring readings kept as exactly as they were measured: HRV in tenths, a temperature normal a fever can't move, the
   recovery index by 45 minutes, days the ring hardly saw, and the heart rate at rest while awake. */
'use strict';
const assert = require('assert'), R = require('../assets/web/js/ring.js'), SC = require('../assets/web/js/score.js'), DT = require('../assets/web/js/daytime.js');
const t = (n, f) => { f(); console.log('ok - ' + n); };
const hx = a => a.map(x => (x < 16 ? '0' : '') + x.toString(16)).join(''), le = v => hx([v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255]);
const day = n => SC.addDays('2026-12-11', n);

t('HRV keeps its tenth, and two nights that round alike are not the same night to Readiness', () => {
  const S = 1000000, E = S + 8 * 36000, L = ['A ' + S + ' ' + Date.UTC(2026, 11, 11, 5, 30) / 1000, 'E 76 ' + (E + 50) + ' ' + le(S) + le(E)];
  for (let i = 1; i <= 90; i++) L.push('E 5d ' + (S + i * 3000) + ' ' + hx([60, i % 5 ? 14 : 15]));
  assert.strictEqual(R.build(L.join('\n') + '\n', 80).days['2026-12-11'].hrv, 14.2);
  const days = {}; for (let i = 1; i <= 40; i++) days[day(-i)] = { total: 27000, hrv: 15 + i % 3, hrvSource: 'ring', hrAvg: 60 + i % 2, hrSource: 'ring', src: 'ring' };
  const at = v => SC.readiness({ ...days, [day(0)]: { ...days[day(-1)], hrv: v } }, day(0), {}).parts[1].score;
  assert.ok(at(14.4) > at(13.6) + 5);
});
t('five nights of fever read as warm on the last one as on the first, and the nights after as usual', () => {
  const days = {}, got = [];
  for (let i = -20; i <= 7; i++) { const d = day(i); R.merge(days, { [d]: { tempC: 36 + (i % 2 ? 0.1 : -0.1) + (i >= 0 && i < 5 ? 1 : 0), tempHow: 'peak' } }); got[i + 20] = days[d].tempDev; }
  for (let i = 0; i < 5; i++) assert.ok(Math.abs(got[20 + i] - 1) < 0.15, 'night ' + i + ' ' + got[20 + i]);
  for (let i = 5; i <= 7; i++) assert.ok(Math.abs(got[20 + i]) < 0.15, 'after ' + got[20 + i]);
});
t('a temperature that really moved becomes the new normal, and last season is not one', () => {
  const days = {}; for (let i = -30; i <= 0; i++) R.merge(days, { [day(i)]: { tempC: i < -14 ? 35 : 36, tempHow: 'peak' } });
  assert.strictEqual(days[day(0)].tempDev, 0);
  const old = {}; for (let i = -80; i <= -60; i++) old[day(i)] = { tempC: 35, tempHow: 'peak' };
  R.merge(old, { [day(0)]: { tempC: 36, tempHow: 'peak' } }); assert.strictEqual(old[day(0)].tempDev, undefined);
});
t('the recovery index finds the real low through noisy readings', () => {
  let s = 7; const u = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  let off = 0; for (let n = 0; n < 200; n++) {
    const c = []; for (let i = 0; i < 96; i++) { const x = i / 95; c.push([Math.round(1000 * (i + 1) / 96), Math.round(60 + (x < 0.85 ? 10 * (1 - x / 0.85) : (x - 0.85) * 20) + 2 * g())]); }
    off += Math.abs(SC.recoveryIndex({ hrNight: c, timeInBed: 28800 }).at - 0.85) * 480 / 200;
  }
  assert.ok(off < 30, 'off by ' + off.toFixed(0) + ' min'); // the first reading near the lowest was off by about an hour
});
t('a night the ring stopped in has no lowest point and no middle', () => {
  const c = []; for (let i = 0; i < 60; i++) c.push([Math.round(1000 * (i + 1) / 60), 70 - i / 6]);
  const r = { hrNight: c, timeInBed: 5 * 3600, bedStart: '2026-12-10T22:00:00', bedEnd: '2026-12-11T03:00:00' };
  assert.ok(SC.recoveryIndex(r)); assert.strictEqual(SC.recoveryIndex(Object.assign({ nightCut: true }, r)), null);
});
const bins = (from, to, hr) => { const o = []; for (let m = from; m < to; m += 5) o.push([m, hr(m), 30, 12, 12]); return o; };
t('a day the ring hardly saw does not count as a calm one', () => {
  assert.ok(!DT.enough({ stressSource: 'ring', stressMin: 0, hrDay: bins(600, 720, () => 70) }));
  assert.ok(DT.enough({ stressSource: 'ring', stressMin: 0, hrDay: bins(600, 800, () => 70) }));
  assert.ok(!DT.enough({ stressSource: 'ring', stressSeen: 120 }) && DT.enough({ stressSource: 'ring' }) && DT.enough({ stressSource: 'export' }));
});
t('heart rate at rest while awake: each hour counts once, moving does not, too few say nothing', () => {
  // five hours around 72 with one reading each quarter hour, then a whole evening at 60
  const d = []; for (let m = 540; m < 840; m += 15) d.push([m, 72, 30, 12, 12]); for (let m = 1200; m < 1320; m += 5) d.push([m, 60, 30, 12, 12]);
  d.push([850, 130, 0, 50, 50]);
  assert.strictEqual(DT.quiet(d), 72);
  assert.strictEqual(DT.quiet(bins(540, 660, () => 70)), null);
  const days = { [day(0)]: { hrDay: d } }; DT.apply(days, day(0)); assert.strictEqual(days[day(0)].hrStill, 72);
  DT.apply(days, day(30)); assert.ok(days[day(0)].hrDay === undefined && days[day(0)].hrStill === 72);
});

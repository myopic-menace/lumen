/* Readings through the real app: a night and a day synced from the ring, a logged workout its motion missed, and what the
   screens say about where each number came from. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
var n = 0;
function check(name, ok, A) { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { process.exitCode = 1; if (A) console.log(A.text().slice(0, 1200)); } }
function settle(A) { return new Promise(function (r) { setImmediate(function () { setImmediate(function () { setImmediate(function () { A.flush(); r(); }); }); }); }); }
function hx(a) { return a.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
function le32(v) { return hx([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]); }

var NOW = new Date(2026, 11, 10, 20, 0).getTime(), BED = new Date(2026, 11, 9, 22, 0).getTime() / 1000, S = 1000000, E = S + 8 * 36000;
var L = ['E 42 ' + S + ' ' + le32(BED) + '0000000000', 'E 76 ' + (E + 50) + ' ' + le32(S) + le32(E)];
for (var t = S + 21000, i = 0; t <= E; t += 21000, i++) { var p = []; for (var k = 0; k < 7; k++) p.push(i === 4 && k === 3 ? 47 : 58, 40); L.push('E 5d ' + t + ' ' + hx(p)); }
for (var r = 0; r < 900; r++) L.push('E 8b ' + (S + 6000 + r * 10) + ' ' + hx([0, 0x52, 0, 9]));
for (var m = 600; m <= 22 * 60; m += 10) { var b = [1]; for (k = 0; k < 10; k++) b.push(m <= 610 ? 30 : 12); L.push('E 50 ' + (S + m * 600) + ' ' + hx(b)); }

(async function () {
  var P = {}, o = { native: true, clock: { now: NOW }, ring: { paired: true, battery: 80, lastSync: NOW } };
  o.answer = function (q, a) {
    if (q === 'ringSync') { P.cb = a.cb; return { pending: true }; }
    if (q === 'ringSaved') { delete o.ring.pendingTransfer; o.ring.lastSync = o.clock.now; return { ok: true }; }
  };
  var st = LS.migrate({ days: { '2026-12-10': { hrRest: 61, hrRestSource: 'com.app' } }, imports: [], sample: false, goals: { weightLb: 176.4 }, profile: { setupAt: new Date(NOW - 9e9).toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] } });
  LS.add(st, 'cardio', { activity: 'StairMaster', min: 30, effort: 6, source: 'manual' }, { at: '2026-12-10T17:00' });
  var A = app(st, o);
  A.ctx.fetch = function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(L.join('\n') + '\n'); } }); };
  o.clock.now += 40 * 60000; A.ctx.Lumen.resume(); o.ring.pendingTransfer = 't1';
  await A.cb(P.cb, { ok: true, events: 50 }); await settle(A);
  var d = A.st().days['2026-12-10'];
  check('the workout is added to the day\'s active calories', d.activeCalRing > 0 && d.activeCalLogged === 280 && d.activeCal === d.activeCalRing + 280, A);
  A.click('mopen', 'activeCal');
  check('and the page says how much each part is', /ring's motion shows [\d,]+ kcal\. Your logged workouts add about 280/.test(A.text()), A);
  A.click('mopen', 'rhr');
  check('resting heart rate is the ring\'s own lowest 5 minutes, not another app\'s', /47/.test(A.text()) && !/61 bpm/.test(A.text()), A);
  A.click('mopen', 'spo2');
  check('blood oxygen says it is an estimate', /An estimate from the ring's light readings/.test(A.text()), A);
  A.click('mopen', 'total');
  check('sleep without stages says how it was worked out', /worked out from overnight heart readings and movement/.test(A.text()), A);

  // Once after the 0.126 corrections, the nights still on the phone are read again; nothing else of a saved day changes.
  var two = L.slice(), N = 864000;
  for (var q = 1; q <= 3; q++) L.forEach(function (l) { var f = l.split(' '); f[2] = +f[2] - q * N; if (f[1] === '76') f[3] = le32(S - q * N) + le32(E - q * N); if (f[1] === '42') f[3] = le32(BED - q * 86400) + '0000000000'; two.push(f.join(' ')); });
  var saved = LS.migrate({ days: { '2026-12-08': { src: 'ring', hrSource: 'ring', hrAvg: 57, total: 27000, sleepSource: 'ring', sleepFrom: 'heart', stagesMissing: true, timeInBed: 28800, bedStart: '2026-12-07T22:00:00-07:00', bedEnd: '2026-12-08T06:00:00-07:00', hrNight: [[0, 55], [200, 56], [400, 56], [600, 56], [800, 56], [1000, 57]], activeCal: 123, activeCalSource: 'ring', activityHours: 20, steps: 4000, naps: [{ start: '2026-12-08T14:00', end: '2026-12-08T14:12', min: 12, src: 'ring' }, { start: '2026-12-08T16:00', end: '2026-12-08T16:30', min: 30, src: 'export' }], napMin: 42 } },
    imports: [], sample: false, ringBuiltTo: NOW / 1000 - 3600, profile: { setupAt: new Date(NOW - 9e9).toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] } });
  o.clock.now = NOW; o.ring = { paired: true, battery: 80, lastSync: NOW };
  var B = app(saved, o); P.cb = null;
  B.ctx.fetch = function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(two.join('\n') + '\n'); } }); };
  async function sync() { P.cb = null; o.clock.now += 40 * 60000; B.ctx.Lumen.resume(); o.ring.pendingTransfer = 't' + o.clock.now; await B.cb(P.cb, { ok: true, events: 50 }); await settle(B); }
  await sync();
  var p = B.st().days['2026-12-08'];
  check('a night from before is corrected', Math.min.apply(null, p.hrNight.map(function (x) { return x[1]; })) === 47, B);
  check('its calories and steps stay as saved', p.activeCal === 123 && p.steps === 4000 && p.activeCalRing === undefined, B);
  check('a short rest taken for a nap comes out, a nap from elsewhere stays', p.napMin === 30 && p.naps.length === 1, B);
  var fixed = JSON.stringify(p);
  B.click('ringold'); p = B.st().days['2026-12-08'];
  check('the old numbers can be put back', p.hrAvg === 57 && p.hrNight[0][1] === 55 && p.naps.length === 2 && p.activeCal === 123 && p.steps === 4000, B);
  B.click('ringold');
  check('and the corrected ones again', JSON.stringify(Object.entries(B.st().days['2026-12-08']).sort()) === JSON.stringify(Object.entries(JSON.parse(fixed)).sort()), B);
  var RG = B.ctx.LumenRing || B.ctx.window.LumenRing, build = RG.build, from = [];
  RG.build = function (t, kg, since) { from.push(since); return build(t, kg, since); };
  await sync();
  check('and only once: the next sync reads just the newest days', from.length === 1 && from[0] > 0 && B.st().ringRead === 1590, B);
  // Steps by the ring come into the older days once, and touch nothing else there.
  var older = JSON.parse(JSON.stringify(B.st().days['2026-12-08'])), w = '', k2;
  var ds = function (u) { return S + Math.round((u - BED) * 10); };
  for (k2 = 0; k2 < 72; k2++) two.push('E 50 ' + ds(Date.UTC(2026, 11, 8, 17) / 1000 + k2 * 300) + ' 000b0b0b0b0b');
  for (k2 = 0; k2 < 20; k2++) { w = ds(Date.UTC(2026, 11, 8, 18) / 1000 + k2 * 30); two.push('E 7e ' + w + ' be6ec80032142800be6ec8003214', 'E 7f ' + w + ' 2800be6ec80032142800c85a5a00'); }
  await sync(); p = B.st().days['2026-12-08']; var got = p.stepsRing; delete p.stepsRing;
  check('steps by the ring are filled in for a day already saved', got === 1100, B);
  check('and nothing else of that day moves', JSON.stringify(p) === JSON.stringify(older) && B.st().paceRead === 1, B);
  console.log('readings: ' + n + ' checks');
})();

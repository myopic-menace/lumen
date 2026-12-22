/* Walks that log themselves, through the real app: a ring sync with a walk in it logs the walk with an Undo and no
   question on Today. And a strength workout leaves the ring's live heart rate off. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
var n = 0, bad = 0;
function check(name, ok, A) { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; process.exitCode = 1; if (A) console.log(A.text().slice(0, 900)); } }
function settle(A) { return new Promise(function (r) { setImmediate(function () { setImmediate(function () { setImmediate(function () { A.flush(); r(); }); }); }); }); }
function hx(a) { return a.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }

var NOW = new Date(2026, 11, 10, 15, 0).getTime(), EIGHT = new Date(2026, 11, 10, 8, 0).getTime() / 1000, TS = 1000000;
/* Ring events from 8:00 until `until`, a bin a minute: a walk from 10:00 to `walkEnd` at 4.4 MET, a run from 13:00 to
   13:20 at 9 MET. All in minutes after 8:00. */
function events(until, walkEnd) {
  var L = ['A ' + TS + ' ' + EIGHT];
  for (var m = 0; m < until; m += 10) {
    var b = [1];
    for (var k = m; k < m + 10; k++) b.push(k >= 120 && k < walkEnd ? 44 : k >= 300 && k < 320 ? 90 : 12);
    L.push('E 50 ' + (TS + (m + 10) * 600) + ' ' + hx(b));
  }
  return L.join('\n') + '\n';
}
function open(state) {
  var o = { native: true, clock: { now: NOW }, ring: { paired: true, battery: 80, lastSync: NOW } }, P = { live: [], text: '' };
  o.answer = function (m, a) {
    if (m === 'ringSync') { P.cb = a.cb; return { pending: true }; }
    if (m === 'ringSaved') { delete o.ring.pendingTransfer; o.ring.lastSync = o.clock.now; return { ok: true }; }
    if (m === 'liveStart') { P.live.push(a); return { state: a.hr ? 'connecting' : 'off', bpm: 0, n: 0, samples: [] }; }
    if (m === 'liveTake') return { state: P.live.length && P.live[P.live.length - 1].hr ? 'connecting' : 'off', bpm: 0, n: 0, samples: [] };
  };
  var A = app(state, o);
  A.ctx.fetch = function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(P.text); } }); };
  A.live = P.live;
  A.sync = async function (text) {
    P.text = text; P.cb = null;
    o.clock.now += 40 * 60000; A.ctx.Lumen.resume();
    if (!P.cb) throw new Error('no sync started');
    o.ring.pendingTransfer = 't' + o.clock.now;
    await A.cb(P.cb, { ok: true, events: 50 }); await settle(A);
  };
  return A;
}
function log(A) { return A.st().log.filter(function (e) { return !e.del; }); }

(async function () {
  var base = function () { return LS.migrate({ days: {}, imports: [], sample: false, profile: { setupAt: new Date(NOW - 9e9).toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] } }); };
  var A = open(base());
  await A.sync(events(140, 140));
  check('a synced walk is in the log', log(A).length === 1 && log(A)[0].activity === 'Walk' && log(A)[0].min === 20 && log(A)[0].at === '2026-12-10T10:00', A);
  check('it says so, with an Undo', /Walk logged · 20 min/.test(A.els.toast.innerHTML) && /data-undo/.test(A.els.toast.innerHTML));
  A.tab('today');
  check('Today asks nothing about it', !/Workout noticed|data-act="mv-log"/.test(A.html()), A);
  await A.sync(events(400, 155));
  check('the walk had gone on: same entry, 35 minutes', log(A).length === 1 && log(A)[0].min === 35, A);
  A.tab('today');
  check('the run is still a question', (A.html().match(/data-act="mv-log"/g) || []).length === 1 && log(A).length === 1, A);
  A.tab('log');
  check('the walk is listed in Log', /Walk/.test(A.text()), A);

  var B = open(base());
  await B.sync(events(200, 150)); B.undo();
  check('Undo takes it out', log(B).length === 0, B);
  await B.sync(events(400, 150));
  check('and the next sync leaves it out', log(B).length === 0, B);

  var C = open(base()); C.tab('log');
  C.click('fopen', 'move'); C.click('fsprog', 'push');
  check('a strength workout runs', C.st().workout && C.st().workout.kind === 'strength' && /Set done/.test(C.html()), C);
  check('without heart rate from the ring', C.live.length > 0 && C.live.every(function (x) { return x.hr === false; }) && !/id="whr"|for heart rate/.test(C.html()), C);
  var W = base(); W.workout = { kind: 'cardio', activity: 'Run', t0: NOW - 60000 };
  var E = open(W); E.tab('log');
  check('a run still shows it', /id="whr"/.test(E.html()), E);

  console.log(n - bad + ' of ' + n + ' automatic walk page checks passed');
})().catch(function (e) { console.error(e); process.exitCode = 1; });

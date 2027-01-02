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
    if (m === 'liveTake' && P.beats) return { state: 'live', ex: true, bpm: P.beats[P.beats.length - 1][1], n: P.beats.length, samples: P.beats.slice(a.from || 0) };
    if (m === 'liveTake') return { state: P.live.length && P.live[P.live.length - 1].hr ? 'connecting' : 'off', bpm: 0, n: 0, samples: [] };
  };
  var A = app(state, o);
  A.ctx.fetch = function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(P.text); } }); };
  A.live = P.live; A.phone = P;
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
  A.tab('today'); check('Today says a workout waits', /Workout noticed/.test(A.text()), A); A.tab('log');
  check('the run is still a question', (A.html().match(/data-act="mv-log"/g) || []).length === 1 && log(A).length === 1, A);
  var R = A.st(), run1 = new Date(2026, 11, 10, 12, 59).getTime(); R.workout = { kind: 'cardio', activity: 'Run', t0: run1, endAt: run1 + 22 * 60000, hr: [] }; R = open(R); R.tab('today');
  check('a run timed here and not saved yet is not asked about', !/Workout noticed/.test(R.text()) && /Save your workout/.test(R.text()), R);
  A.click('lldone');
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
  check('a run still shows it', /id="whero"/.test(E.html()) && /Connecting to the ring/.test(E.html()), E);

  // 0.125: a stair climber is read by the ring's exercise measurement; heart rate read beat by beat before is kept, not counted.
  E = open(base()); E.tab('log'); E.click('fmstart', 'Stair climber');
  var L0 = E.live[E.live.length - 1];
  check('a workout asks the ring for its exercise measurement', L0 && L0.hr === true && L0.act === 48 && L0.rest >= 35 && L0.rest <= 100 && L0.max >= 190 && L0.max <= 230, E);
  var t0 = E.st().workout.t0, i; E.phone.beats = [];
  E.clock.now = t0 + 1200000;
  for (i = 0; i <= 1200; i += 2) E.phone.beats.push([t0 + i * 1000, 170]);
  E.ctx.Lumen._wTick(); E.tab('log');
  check('the heart rate leads the screen', /class="hrbig"><b>170<\/b>/.test(E.html()) && /<b>170<\/b><span>average/.test(E.html()) && /<b>170<\/b><span>highest/.test(E.html()) && /data-act="fwoff"/.test(E.html()), E);
  E.phone.beats.push([t0 + 1201000, 0]); E.clock.now += 1500; E.ctx.Lumen._wTick(); E.tab('log');
  check('with no clear reading it shows no number', /No clear heart rate right now/.test(E.html()) && !/class="hrbig"/.test(E.html()), E);
  E.phone.beats.pop(); E.click('fwend'); E.click('fwsave');
  var hid = 'lumen-' + t0, stair = log(E)[0];
  check('saved as measured by it', E.st().hrz[hid].ex === 1 && Object.keys(E.st().hrz[hid].bins).join() === '170', E);
  E.click('ledit', stair.id);
  check('the workout says what was read, not what its bands round to', /<b>170 bpm on average, 170 highest<\/b>/.test(E.html()) && E.st().hrz[hid].avg === 170 && E.st().hrz[hid].peak === 170 && /data-act="lhrclear"/.test(E.html()), E);
  E.click('lhrclear', hid);
  check('a wrong one can be cleared, the workout stays', !E.st().hrz[hid] && log(E).length === 1 && !/lhrclear/.test(E.html()), E);
  E.undo(); check('with Undo', E.st().hrz[hid] && E.st().hrz[hid].ex === 1, E);
  var O = base(); O.log.push({ id: 'old1', type: 'cardio', at: '2026-12-10T09:00', activity: 'Stair climber', min: 20 }); O.hrz = { 'lumen-5': { at: '2026-12-10T09:00', min: 20, name: 'Stair climber', bins: { '90': 1200 } } };
  O = open(O); O.tab('log'); O.click('ledit', 'old1');
  check('an older reading is marked as not counted', /About 92 bpm on average, not counted/.test(O.html()) && !!O.st().hrz['lumen-5'], O);

  console.log(n - bad + ' of ' + n + ' automatic walk page checks passed');
})().catch(function (e) { console.error(e); process.exitCode = 1; });

/* A workout's heart rate, through the real app: only what was read while the workout was running counts. Readings taken
   while it was paused, or after End while the finish screen was open, are recovery: before 0.133.4 they were counted into
   the zones, the average and the calories, so a run saved a few minutes late read as an easier run. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
var n = 0, bad = 0;
function check(name, ok, A) { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; process.exitCode = 1; if (A) console.log(A.text().slice(0, 900)); } }
var NOW = new Date(2026, 11, 10, 15, 0).getTime();
function open(state) {
  var o = { native: true, clock: { now: NOW }, ring: { paired: true, battery: 80, lastSync: NOW } }, P = { live: [], beats: null };
  o.answer = function (m, a) {
    if (m === 'liveStart') { P.live.push(a); return { state: a.hr ? 'connecting' : 'off', bpm: 0, n: 0, samples: [] }; }
    if (m === 'liveTake' && P.beats) return { state: 'live', ex: true, bpm: P.beats.length ? P.beats[P.beats.length - 1][1] : 0, n: P.beats.length, samples: P.beats.slice(a.from || 0) };
    if (m === 'liveTake') return { state: 'connecting', bpm: 0, n: 0, samples: [] };
  };
  var A = app(state, o); A.phone = P; A.o = o;
  return A;
}
function base() { return LS.migrate({ days: {}, imports: [], sample: false, hrAge: 30, profile: { setupAt: new Date(NOW - 9e9).toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] } }); }
function log(A) { return A.st().log.filter(function (e) { return !e.del; }); }

var E = open(base()); E.tab('log'); E.click('fmstart', 'Run');
var t0 = E.st().workout.t0; E.phone.beats = [];
// The ring reads every 2 seconds from `from` to `to` (seconds into the workout), and the page looks once at the end.
function read(from, to, bpm) { for (var s = from; s < to; s += 2) E.phone.beats.push([t0 + s * 1000, bpm]); E.clock.now = t0 + to * 1000; E.ctx.Lumen._wTick(); }
read(-2, 0, 80);                       // one reading during the countdown
read(0, 600, 150);                     // 10 minutes running
E.click('fwpause'); read(600, 720, 100);   // 2 minutes paused at a light
E.click('fwgo'); read(720, 1200, 160);     // 8 more minutes
E.tab('log');
check('while it runs, the average and highest are the running readings', /<b>154<\/b><span>average/.test(E.html()) && /<b>160<\/b><span>highest/.test(E.html()), E);
E.click('fwend');
// The finish screen stays open for 5 minutes while the ring keeps reading a heart that is slowing down.
for (var s = 1200; s < 1500; s += 2) E.phone.beats.push([t0 + s * 1000, 90]);
E.clock.now = t0 + 1500000;
E.tab('log');
check('the finish screen says the same', /Heart rate 154 average, 160 max/.test(E.text()), E);
E.click('fwsave');
var rec = E.st().hrz['lumen-' + t0], run = log(E)[0];
check('the workout is 18 minutes: the pause is not part of it', run && run.type === 'cardio' && run.min === 18 && rec.min === 18, E);
check('only the running readings are in its bands', rec && JSON.stringify(rec.bins) === JSON.stringify({ 150: 600, 160: 480 }), E);
check('its average and peak are the readings themselves', rec.avg === 154 && rec.peak === 160);
var ZN = E.ctx.LumenZones, z = ZN.forEntry(E.st(), run).map(Math.round);
check('18 minutes in zones, none of them recovery', z.reduce(function (a, b) { return a + b; }, 0) === 18 && z[0] === 0 && z[1] === 0, E);

// Keep going after End: the minutes in between are a pause too.
E = open(base()); E.tab('log'); E.click('fmstart', 'Run');
t0 = E.st().workout.t0; E.phone.beats = [];
read(0, 300, 140);
E.click('fwend');
for (s = 300; s < 420; s += 2) E.phone.beats.push([t0 + s * 1000, 95]);
E.clock.now = t0 + 420000; E.click('fwresume');
read(420, 720, 170);
E.click('fwend'); E.click('fwsave');
rec = E.st().hrz['lumen-' + t0];
check('End, then Keep going: the wait in between is left out', rec && JSON.stringify(rec.bins) === JSON.stringify({ 140: 300, 170: 300 }) && rec.min === 10 && rec.avg === 155, E);

// A workout that was already paused when this version arrived has no record of when: it still saves.
var W = base(); W.workout = { kind: 'cardio', activity: 'Run', t0: NOW - 900000, paused: 120000, hr: [], hrEx: true };
for (s = 0; s < 780; s += 2) W.workout.hr.push([NOW - 900000 + s * 1000, 145]);
E = open(W); E.tab('log'); E.phone.beats = []; E.click('fwend'); E.click('fwsave');
rec = E.st().hrz['lumen-' + (NOW - 900000)];
check('an older workout in progress still saves its heart rate', rec && rec.bins[145] === 780 && rec.avg === 145, E);

// A workout from another app at half past midnight, months ago, and nothing else on record. It counts for the evening
// before (the day runs to 3 AM), and Trends still finds it when it looks back for the newest reading.
var Z = base(); Z.hrz = { 'hc-1': { at: '2026-09-01T00:30', min: 40, name: 'Run', bins: { 120: 600, 125: 900, 140: 900 } } };
E = open(Z); E.tab('trends'); E.click('vtopic', 'activity');
check('a workout after midnight long ago is found, on the evening it belongs to', /Zone 2 minutes 25 min Aug 31/.test(E.text()) && !E.errors.length, E);

// 0.133.9: every kind of cardio Lumen offers goes to the ring as the kind it is, the treadmill above all.
[['Treadmill', 14], ['Walk', 14], ['Run', 12], ['Treadmill run', 12], ['StairMaster', 48], ['Stair climber', 48], ['Cycle', 5], ['Hike', 21], ['Row', 11], ['Elliptical', 7], ['Swim', 13], ['Spin class', 5], ['Peloton', 5], ['Ruck', 14], ['Pickleball', 65535], ['Crunches', 65535]].forEach(function (x) {
  E = open(base()); E.tab('log'); E.click('fmstart', x[0]); var a = E.phone.live[0] || {};
  check(x[0] + ' is kind ' + x[1], a.act === x[1] && a.hr === true && a.max >= 150, E);
});
// Why there is no number, in words, and a way to ask again.
E = open(base()); E.tab('log'); E.click('fmstart', 'Treadmill'); t0 = E.st().workout.t0;
var live = { state: 'waiting', bpm: 0, n: 0, samples: [] }, was = E.o.answer;
E.o.answer = function (m, a) { return m === 'liveTake' ? live : was(m, a); };
function shows(o, sec) { live = Object.assign({ bpm: 0, n: 0, samples: [], ex: true }, o); E.clock.now = t0 + sec * 1000; E.ctx.Lumen._wTick(); E.tab('log'); return E.text(); }
check('a sync going on is named', /Finishing the ring sync Heart rate starts in a few/.test(shows({ state: 'waiting' }, 5)), E);
check('the first minute is looking, not a hand held wrong', /Finding your heart rate/.test(shows({ state: 'live', quiet: 20 }, 25)) && !/gripping|Try again/.test(E.text()), E);
check('a ring that never gives one is said, with Try again', /No heart rate from the ring yet/.test(shows({ state: 'live', quiet: 70 }, 75)) && /data-act="fwhr"/.test(E.html()) && !/gripping/.test(E.text()), E);
check('a refused or lost ring says why and that Lumen keeps trying', /The ring wasn.t found\. Lumen keeps trying\./.test(shows({ state: "error: The ring wasn't found." }, 80)) && /fwhr/.test(E.html()), E);
check('Bluetooth off says so once and offers to turn it on', /Bluetooth is off ?Your workout is still recording/.test(shows({ state: 'error: Bluetooth is off. Turn it on, then try again.' }, 82).replace(/\s+/g, ' ')) && /fwhrbt/.test(E.html()) && !/Try again/.test(E.html()), E);
check('ended has a way back', /Live heart rate ended/.test(shows({ state: 'ended' }, 85)) && /fwhr/.test(E.html()), E);
var starts = E.phone.live.length; E.click('fwhr');
check('Try again asks the ring from the start, in the same workout', E.phone.live.length === starts + 1 && E.phone.live[starts].again === true && E.phone.live[starts].act === 14 && Math.abs(E.phone.live[starts].t0 - t0) < 50, E);
check('a number shows with its zone', /<b>128<\/b><span>bpm/.test((shows({ state: 'live', quiet: 0, bpm: 128, n: 1, samples: [[t0 + 89000, 128]] }, 90), E.html())) && /Zone \d/.test(E.text()), E);
check('lost after readings, it may be the hand', /Rest your hand lightly/.test(shows({ state: 'live', quiet: 20, n: 1 }, 120)), E);
E = open(base()); E.tab('log'); E.click('fmstart', 'Treadmill'); t0 = E.st().workout.t0; live = null; E.o.answer = function (m, a) { return m === 'liveTake' || m === 'liveEnd' ? { state: "error: Lumen can't reach it. Keep your phone close.", bpm: 0, n: 0, samples: [] } : was(m, a); }; E.clock.now = t0 + 1500000; E.ctx.Lumen._wTick(); E.click('fwend');
check('a workout with no readings says so when it ends', /No heart rate came from the ring for this workout ?It was out of reach\./.test(E.text()), E);

console.log(n - bad + ' of ' + n + ' workout heart rate checks passed');

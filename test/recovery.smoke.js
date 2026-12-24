/* How far heart rate falls in the first minute after cardio: through the real app, second by second, with a ring that
   reads well, reads late, stops reading, or jumps. It only ever says what the ring read, and says so when it can't.
   Run: node test/recovery.smoke.js */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), ZN = require('../assets/web/js/zones.js');
var n = 0, bad = 0; function check(name, ok, more) { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; process.exitCode = 1; if (more !== undefined) console.log(String(typeof more === 'string' ? more : JSON.stringify(more)).slice(0, 900)); } }
var NOW = new Date(2026, 11, 10, 15, 0).getTime();
function open(state) { var P = { beats: [] }, A = app(state, { native: true, clock: { now: NOW }, ring: { paired: true, battery: 80, lastSync: NOW }, answer: function (m, a) { if (m === 'liveStart') return { state: 'connecting', bpm: 0, n: 0, samples: [] }; if (m === 'liveTake') return { state: 'live', ex: true, bpm: P.beats.length ? P.beats[P.beats.length - 1][1] : 0, n: P.beats.length, samples: P.beats.slice(a.from || 0) }; } }); A.beats = P.beats; return A; }
function base(past) {
  var s = LS.migrate({ days: {}, imports: [], sample: false, hrAge: 30, profile: { setupAt: new Date(NOW - 9e9).toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] } });
  s.hrz = {}; (past || []).forEach(function (d, i) { var at = '2026-12-0' + (i + 1) + 'T15:00'; s.hrz['lumen-' + i] = { at: at, min: 20, name: 'Run', bins: { 150: 1200 }, avg: 150, peak: 160, ex: 1, rec: { from: 152, to: 152 - d, drop: d } }; }); return s;
}
// after(s): the reading s seconds after End, or null. every: seconds between readings.
function go(state, end, after, every, until) {
  var A = open(state); A.tab('log'); A.click('fmstart', 'Run'); var t0 = A.st().workout.t0, s, seen = [];
  for (s = 0; s < 900; s += 2) A.beats.push([t0 + s * 1000, end]); A.clock.now = t0 + 900000; A.ctx.Lumen._wTick(); A.click('fwend');
  A.els.wrec = { id: 'wrec', innerHTML: '' };
  for (s = 1; s <= (until || 80); s++) { A.clock.now = t0 + 900000 + s * 1000; if (s % (every || 2) === 0) { var v = after(s); if (v !== null) A.beats.push([A.clock.now, Math.round(v)]); } A.ctx.Lumen._wTick(); var h = A.els.wrec.innerHTML; if (h !== seen[seen.length - 1]) seen.push(h); }
  delete A.els.wrec; A.seen = seen; A.last = seen[seen.length - 1]; A.id = 'lumen-' + t0; A.click('fwsave'); A.rec = A.st().hrz[A.id]; return A;
}
var fall = function (from, by, tau) { return function (s) { return from - by * (1 - Math.exp(-s / tau)) / (1 - Math.exp(-60 / tau)); }; };
var A = go(base(), 150, fall(150, 30, 40));
check('it counts down while the ring keeps measuring', /Stand still for \d+ seconds/.test(A.seen[0]) && A.seen.length > 40, A.seen[0]);
check('then says how far it fell', /Fell (29|30|31) beats in the first minute/.test(A.last) && /From 150 to 1(19|20|21)/.test(A.last), A.last);
check('it is kept with the workout', A.rec.rec && Math.abs(A.rec.rec.drop - 30) <= 1 && A.rec.rec.from === 150, A.rec);
check('and changes neither the average nor the zones', A.rec.avg === 150 && JSON.stringify(A.rec.bins) === '{"150":900}', A.rec);
A = go(base([20, 22, 24, 21]), 150, fall(150, 32, 40)); check('with three before, it says against what is usual', /That is 1[01] more than your usual 2[12] after a similar effort/.test(A.last), A.last);
A = go(base([30, 31, 29]), 150, fall(150, 31, 40)); check('a beat or two is called usual', /About usual/.test(A.last), A.last);
A = go(base(), 95, fall(95, 15, 40)); check('an easy end has nothing to fall from: no card and nothing kept', A.seen.join('') === '' && !A.rec.rec, A.seen);
A = go(base(), 150, function (s) { return s < 20 ? 145 : null; }); check('a ring that loses the pulse says so and keeps nothing', /No clear reading after a minute/.test(A.last) && !A.rec.rec, A.last);
A = go(base(), 165, function (s) { return s < 30 ? 160 : 60; }); check('a reading that jumped is not believed', /No clear reading/.test(A.last) && !A.rec.rec, A.last);
A = go(base(), 150, function () { return 162; }); check('nor one that rises, from someone still running', !A.rec.rec, A.last);
A = go(base(), 150, fall(150, 30, 40), 2, 30); check('saving after 30 seconds leaves it out', !A.rec.rec && A.rec.avg === 150, A.rec);
// Ten thousand noisy minutes: how close it lands, with the ring reading every 2 to 5 seconds, a few beats off, some lost.
var seed = 5, R = function () { return (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296; }, off = [], none = 0, i;
for (i = 0; i < 10000; i++) { var by = 10 + R() * 40, f = fall(155, by, 25 + R() * 60), L = [], gap = 2 + R() * 3, t; for (t = -60; t < 80; t += gap) if (R() > 0.15) L.push([1e6 + t * 1000, Math.round((t < 0 ? 155 : f(t)) + (R() - 0.5) * 8)]); var r = ZN.recovery(L, 1e6, 190, 1e6 + 80000); if (r.no) none++; else off.push(Math.abs(r.drop - by)); }
off.sort(function (a, b) { return a - b; }); check('10,000 noisy minutes: half within 2 beats, 95% within 5, ' + none + ' said nothing', off[5000 - none / 2 | 0] <= 2 && off[off.length * 0.95 | 0] <= 5 && none < 1500, [off[off.length / 2 | 0], off[off.length * 0.95 | 0], none]);
var s = base([20, 22, 24, 21]); A = open(s); A.tab('trends'); A.click('au-week'); check('the workout recap shows it under the zones', /First minute after cardio 4 workouts\. .{0,80} −22 bpm/.test(A.text()), A.text());
console.log(n - bad + ' of ' + n + ' passed');

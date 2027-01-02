/* The week's cardio and strength, a day whose steps are only part of it, and a copy of a workout, through the real app. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
var bad = 0, n = 0;
function check(name, ok, A) { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; process.exitCode = 1; if (A) console.log(A.text().slice(0, 1500)); } }
var NOW = new Date(2026, 11, 10, 15, 0).getTime(), D = '2026-12-10'; // a Thursday
var S = LS.migrate({ hrMax: 190, days: {}, imports: [], sample: false, profile: { setupAt: new Date(NOW - 9e9).toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] } });
for (var i = 0; i < 12; i++) { var d = new Date(Date.parse(D + 'T12:00:00Z') - i * 864e5).toISOString().slice(0, 10); S.days[d] = { day: d, steps: 8000, activeCal: 400 }; }
S.days['2026-12-09'].steps = 1200; S.days['2026-12-09'].moves = [{ start: '2026-12-09T10:00', end: '2026-12-09T11:00', min: 60, met: 4.4, kcal: 200 }];
LS.add(S, 'cardio', { activity: 'Walk', min: 60 }, { at: '2026-12-09T10:00' });
LS.add(S, 'workout', { name: 'Circuit', min: 30 }, { at: '2026-12-08T10:00' });
LS.add(S, 'workout', { name: 'Strength training', min: 40 }, { at: '2026-12-07T10:00', id: 'hc-com.a-1', src: 'hc' });
LS.add(S, 'cardio', { activity: 'Yoga', min: 50 }, { at: '2026-12-07T18:00' });
var A = app(S, { native: true, clock: { now: NOW } });
A.tab('today'); A.click('bsheet', 'move');
var t = A.text(), m = /Cardio this week\s+([\d,]+) of/.exec(t), s = /Strength days this week\s+(\d+) of/.exec(t);
check('a workout counts in the week beside cardio, stretching does not', m && +m[1] >= 90 && +m[1] <= 120, A);
check('strength from another app and a hard circuit are strength days, a walk is not', s && s[1] === '2', A);
A.back(); A.click('mopen', 'steps');
check('no note on a full day', !/phone missed/.test(A.text()), A);
S = JSON.parse(JSON.stringify(S)); S.days[D].steps = 900; S.days[D].moves = [{ start: D + 'T10:00', end: D + 'T11:00', min: 60, met: 4.4, kcal: 200 }];
LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: D + 'T12:00', id: 'hc-com.a-2', src: 'hc' }); LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: D + 'T12:02' });
A = app(S, { native: true, clock: { now: NOW } }); A.click('mopen', 'steps');
check('a day the phone stayed behind says at least', /At least. Your phone missed most of a walk/.test(A.text()), A);
{ const Y = Object.keys(S.days).sort().slice(-2)[0], page = function (ring) { const Q = JSON.parse(JSON.stringify(S)); delete Q.days[D].steps; Q.days[Y].stepsRing = ring; Q.days[Y].steps = 800; delete Q.days[Y].moves; Q.log = Q.log.filter(function (e) { return e.day !== Y; }); const B = app(Q, { native: true, clock: { now: NOW } }); B.click('mopen', 'steps'); return B; };
  let B = page(2500); check('the ring\'s count is said when the phone missed steps', /At least\. Your ring counted about 2,500, and your Movement score uses that/.test(B.text()), B);
  B = page(1100); check('a small difference is the estimate\'s own', !/Your ring counted/.test(B.text()), B); }
A.back(); A.tab('log'); A.click('qwater', '8'); A.ctx.Lumen.back();
A.click('bsheet', 'mode'); A.click('bmode', 'push');
check('a run typed in beside another app\'s copy counts once', A.st().log.filter(function (e) { return !e.del && e.activity === 'Run'; }).length === 1, A);
console.log(bad ? bad + ' failed' : n + ' activity page checks passed');

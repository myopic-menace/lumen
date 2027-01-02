/* 0.130.1 deep audit: a workout's heart rate when Lumen was closed in between, entries of a tracker that was switched off,
   and old habit entries on the Daily timeline. Synthetic data only. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), HB = require('../assets/web/js/habits.js');
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); process.exitCode = 1; } else console.log('  ok ' + name); }
function blank() { return LS.migrate({ days: {}, imports: [], sample: false }); }

// ---- the phone kept measuring after the page closed: what it holds is taken once, before the stream starts again ----
var clock = { now: new Date(2026, 11, 23, 13, 0).getTime() }, t0 = clock.now - 20 * 60000, beats = [];
for (var i = 0; i < 300; i++) beats.push([t0 + i * 2000, 130 + i % 10]);
var S = blank(), old = beats.slice(0, 100);
S.workout = { kind: 'cardio', activity: 'Stair climber', t0: t0, hr: old.map(function (x) { return x.slice(); }), hrEx: true };
// on: the phone kept measuring (swiping Lumen away doesn't stop a workout). Off: Android closed Lumen, so it starts again.
[['live', ['take 0']], ['off', ['take 0', 'start true']]].forEach(function (c) {
  var st = c[0], order = [], A = app(JSON.parse(JSON.stringify(S)), { native: true, clock: clock, ring: { paired: true, lastSync: clock.now }, answer: function (m, a) {
    if (m === 'liveTake') { order.push('take ' + a.from); return { state: st, ex: true, bpm: 135, n: beats.length, samples: beats.slice(a.from || 0) }; }
    if (m === 'liveStart') { order.push('start ' + a.again); st = 'live'; return { state: 'connecting', bpm: 0, n: beats.length, samples: beats.slice() }; }
  } });
  A.tab('log');
  check('a workout is still open after Lumen was closed, stream ' + c[0], /Stair climber/i.test(A.text()));
  A.ticks.forEach(function (f) { f(); });
  check('what was measured meanwhile is taken first, and the stream starts again only when it had stopped (' + c[0] + ')', order[0] === 'take 0' && order.filter(function (x) { return /^start/.test(x); }).join() === c[1].slice(1).join());
  A.click('fwend'); var w = A.st().workout;
  check('no beat is lost and none is counted twice (' + c[0] + ')', w.hr.length === 300 && w.hr.every(function (x, i) { return !i || x[0] > w.hr[i - 1][0]; }));
});

// ---- a tracker switched off with entries still in the log ----
[['cycle', { flow: 'light' }], ['glp', { dose: '0.5' }]].forEach(function (c) {
  var P = blank(), e = LS.add(P, c[0], c[1], { at: LS.localStamp(new Date()) }), B = app(P, { native: true });
  B.tab('log'); B.click('ledit', e.id);
  check('an entry of ' + c[0] + ' tracking that is off opens in a plain form', /id="logform"/.test(B.html()) && /data-act="lsave"/.test(B.html()));
  B.back(); B.ctx.Lumen.runAction('flow', c[0]); B.flush();
  check('opening ' + c[0] + ' while it is off shows the Log, never an empty page', /Log/.test(B.text()));
});

// ---- habits from before 0.146: each was saved at noon of its day: the timeline shows only a time that is real ----
var Q = blank(), day = HB.today(Q); Q.past = { habit: [{ id: 'h2', name: 'Read', kind: 'amount', goal: 10, unit: 'pages', mod: 1 }] }; Q.pastSeen = true;
LS.add(Q, 'habit', { item: 'h1', name: 'Stretch', value: 1 }, { at: day + 'T12:00' }); LS.add(Q, 'habit', { item: 'h2', name: 'Read', value: 12 }, { at: day + 'T12:00' }).did = day + 'T07:05';
var C = app(Q, { native: true }); C.tab('today'); C.click('au-time');
check('a habit without a known time has none, and no bare count', /Stretch(?! 1\b)/.test(C.text()) && !/12:00 PM/.test(C.text()));
check('a known time shows, with the amount', /7:05 AM Read 12 pages/.test(C.text()));
console.log(n + ' overnight checks run');

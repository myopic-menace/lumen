/* Other lives than a steady one: a week of night shifts, the nights the clocks change, a ring left in a drawer, and the
   first cycles of somebody who has just started tracking them. Made-up data. Run: TZ=America/Denver node test/lives.test.js */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert'), SC = require('../assets/web/js/score.js'), QZ = require('../assets/web/js/quiz.js'), BD = require('../assets/web/js/bedtime.js'), CY = require('../assets/web/js/cycle.js'), LF = require('../assets/web/js/longfeed.js');
let n = 0; const ok = (name, v, x) => { n++; if (!v) console.error(x === undefined ? '' : x); assert.ok(v, name); console.log('  ok ' + name); };
const D0 = '2027-02-01', day = i => SC.addDays(D0, i), p2 = v => (v < 10 ? '0' : '') + v;
const stamp = (d, m, z) => { const e = m < 0 ? SC.addDays(d, -1) : d; m = (m + 1440) % 1440; return e + 'T' + p2(Math.floor(m / 60)) + ':' + p2(m % 60) + ':00' + (z || '-07:00'); };
const night = (d, a, b, o) => Object.assign({ src: 'ring', sleepSource: 'ring', bedStart: stamp(d, a), bedEnd: stamp(d, b), timeInBed: (b - a) * 60, total: (b - a - 15) * 60, efficiency: 96, hrv: 48, hrAvg: 53, hrCount: 90, hrvCount: 90 }, o);

// Two weeks of nights from 10:45 PM to 6:40 AM, seven day sleeps from 8:30 AM to 3:30 PM, then nights again.
const shift = upTo => { const o = {}; for (let i = 0; i <= upTo; i++) o[day(i)] = i >= 14 && i <= 20 ? night(day(i), 510 + i % 3, 930) : night(day(i), -75 + i % 3, 400); return o; };
const S = (days, more) => Object.assign({ days, log: [], goals: { sleep: 7.75 }, profile: { setupAt: D0 + 'T08:00', wake: '06:40', bed: '22:30' } }, more);
const plan = i => QZ.windDown(S(shift(i)), day(i), true), atNight = m => m % 1440 >= 21 * 60 || m % 1440 <= 60;
ok('from the fifth shift the plan is for the day, before that for the night', !atNight(plan(18).target) && atNight(plan(17).target) && plan(18).expected > 6 * 3600, plan(17));
ok('two nights after the last shift it is for the night again, with time to sleep', [22, 23, 24, 26, 29].every(i => atNight(plan(i).target) && plan(i).expected > 6 * 3600), plan(24));
const ideal = i => BD.ideal(shift(i), day(i), d => SC.sleepScore(shift(i), d, { sleep: 7.75 }).score, plan(i));
ok('the ideal window too', [22, 24, 27, 30].every(i => atNight(ideal(i).target) && ideal(i).asleep > 300), ideal(24));
const keys = Object.keys(shift(13)); ok('a steady life keeps every night', SC.rhythm(shift(13), keys) === keys);
const notes = i => SC.sleepScore(shift(i), day(i), { sleep: 7.75 }).notes.join(' ');
ok('the first shift says hours, not 560 minutes', /Your night was 9h \d\dm off your usual timing/.test(notes(14)), notes(14));
ok('later there is no usual to be off', /Your sleep times moved a lot these two weeks/.test(notes(24)) && !/off your usual/.test(notes(24)), notes(24));

// The clocks go back on Nov 1 2026 and forward on Mar 14 2027: bed and wake at the usual clock times are on time.
const fall = { bedStart: '2026-10-31T22:45:00-06:00', bedEnd: '2026-11-01T06:45:00-07:00' }, spring = { bedStart: '2027-03-13T22:45:00-07:00', bedEnd: '2027-03-14T06:45:00-06:00' }, plain = { bedStart: '2026-10-30T22:45:00-06:00', bedEnd: '2026-10-31T06:45:00-06:00' };
ok('the night of a clock change is not off its usual time', SC.midpoint(fall) === SC.midpoint(plain) && SC.midpoint(spring) === SC.midpoint(plain));

// Worn for 20 days with a 30 minute walk each, then a week in a drawer. The phone still counts steps.
const off = {}; for (let i = 0; i <= 26; i++) off[day(i)] = i < 20 ? night(day(i), -75, 400, { steps: 6500, activityHours: 20, activeCal: 200 }) : { src: 'hc', steps: 6500 };
const train = d => off[d] && off[d].activityHours ? { mod: 30, vig: 0, str: 0 } : null, mv = SC.activity(off, day(26), { train });
ok('a ring in a drawer is said, and nobody is told they did nothing', /The ring sent nothing for 7 of these 7 days/.test(mv.notes.join(' ')) && !/No workout is recorded/.test(mv.notes.join(' ')), mv.notes);
ok('somebody who never had a ring is not told about one', !SC.ringGone(Object.fromEntries(Object.keys(off).map(d => [d, { steps: 6500 }])), day(26)));
ok('the roadmap knows how much of a week it was', LF.week({ days: off, train, today: day(27) }, LF.monday(day(24))).off === 6);

// One cycle known: no phase, nothing late, and a lower HRV in its second half is not called strain.
const per = s => [0, 1, 2, 3].map(k => ({ id: s + k, type: 'cycle', flow: 'medium', day: SC.addDays(s, k), at: SC.addDays(s, k) + 'T08:00' })), log = per(day(0)).concat(per(day(28)));
ok('a day between periods has no phase until two cycles are known', ['between', 'between', 'between'].join() === [10, 14, 27 + 34].map(k => CY.status(log, day(k)).phase).join() && CY.status(log, day(29)).phase === 'period');
ok('with two it does', CY.status(log.concat(per(day(56))), day(56 + 20)).phase === 'luteal');
const hv = {}; for (let i = 0; i <= 22; i++) hv[day(i)] = night(day(i), -75, 400, { hrv: i > 15 ? 42 : 48 + i % 2 });
const say = side => SC.readiness(hv, day(17), side ? { side } : {}).notes.join(' ');
ok('a cycle that is still being learned is not strain', /The second half of a cycle can do that/.test(say(() => null)) && /a sign your body is under strain/.test(say()), say(() => null));
// The first weeks, before 14 nights set the daily targets: Health and the roadmap ask for the same.
const OP = require('../assets/web/js/optimize.js'), LV = require('../assets/web/js/longview.js'), lp = { week: '2027-02-01', now: { steps: [{ k: 'easy', ask: 30 }, { k: 'strength', ask: 20 }] } };
const g0 = OP.plan({ goals: {}, longPlan: lp }, '2027-02-03');
ok('the first week is held against the plan, not the general guide', g0.aerobic === 30 && g0.strength === 2, g0);
ok('a goal typed in stays, and another week is not touched', OP.plan({ goals: { aerobic: 200 }, longPlan: lp }, '2027-02-03').aerobic === 200 && OP.plan({ goals: {}, longPlan: lp }, '2027-02-09').aerobic === undefined);
const walked = LF.week({ days: off, train: () => ({ mod: 60, vig: 0, str: 0 }) }, day(0)), lk = LF.look({ steps: [{ k: 'strength', ask: 15 }] }, walked, { steps: [], score: { score: null } });
ok('420 minutes of walking is not called a hard week to fit things in', lk.active && /You moved plenty/.test(LV.look({ look: lk, goals: [] })), lk);
console.log(n + ' other-lives checks pass');

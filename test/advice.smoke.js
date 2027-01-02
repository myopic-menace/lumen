// Jan 2027: what Lumen tells him to do is true to the data, fits the hour and says the same thing everywhere.
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert'), P = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), app = P.app || P, SC = require('../assets/web/js/score.js'), HE = require('../assets/web/js/helps.js');
const T = '2026-12-31';
function days(n, f) { const o = {}; for (let i = 0; i < n; i++) { const d = SC.addDays(T, -i); o[d] = Object.assign({ src: 'ring', sleepSource: 'ring', hrvSource: 'ring', hrSource: 'ring', total: 7.9 * 3600, timeInBed: 8.3 * 3600, efficiency: 95, latency: 600, sleepFrom: 'heart', hrAvg: 54 + (i % 2), hrv: 50 + (i % 3), rhr: 50, tempDev: 0, resp: 14, steps: 7000, activeCal: 350, bedStart: SC.addDays(d, -1) + 'T22:30:00-07:00', bedEnd: d + 'T06:35:00-07:00' }, f && f(i, d)); } return o; }
const at = (t, d) => ({ clock: { now: new Date((d || T) + 'T' + t + ':00').getTime() } });
const state = (n, f) => { const s = LS.migrate({ days: days(n || 60, f) }); s.hrAge = 40; s.sex = 'm'; s.profile = { setupAt: '2026-01-01T08:00' }; return s; };
const open = (s, t, go) => { const a = app(s, at(t)); a.tab('today'); if (go) go(a); const x = a.text(); assert.deepEqual(a.errors, []); return x; };
const help = a => { a.tab('trends'); a.click('vtab', 'help'); };

// 1. A morning workout is not a late one, and a coffee at breakfast is not one after the cut.
const train = (s, h, n) => { for (let i = 1; i <= (n || 12); i++) LS.add(s, 'cardio', { activity: 'Run', min: 40, intensity: 'moderate' }, { at: SC.addDays(T, -i) + 'T' + h }); return s; };
const poor = i => i < 7 ? { hrAvg: 60 } : {};
assert.doesNotMatch(open(train(state(60, poor), '08:30'), '12:00', a => a.ring('readiness')), /Workouts done by/);
assert.match(open(train(state(60, poor), '20:30'), '12:00', a => { help(a); a.tab('today'); a.click('mopen', 'ps:readiness'); help(a); }) + open(train(state(60, poor), '20:30'), '12:00', a => { a.tab('trends'); a.click('vpts', 'readiness'); }), /Workouts done by/);
const cup = (h) => { const s = state(); LS.add(s, 'caffeine', { name: 'Coffee', mg: 95 }, { at: T + 'T' + h }); return open(s, '18:00', a => a.click('mopen', 'tonight')); };
assert.doesNotMatch(cup('08:00'), /Caffeine logged after this|still active at bedtime/); assert.match(cup('17:30'), /Caffeine logged after this|still active at bedtime/);
assert.doesNotMatch(cup('08:00'), /After 0 more/);
console.log('advice: clock ok');

// 2. The ring's signs of illness: Today, the roadmap and what helps all say rest. "I feel fine" turns it into a small day.
const sickNight = i => i === 0 ? { hrAvg: 66, hrv: 30, tempDev: 1.3, rhr: 62 } : {};
let s = state(60, sickNight); LS.add(s, 'mood', { src: 'morning', energy: 3 }, { at: T + 'T07:00' }); s.quizDone = { morning: T };
let a = app(s, at('12:00')); a.tab('today');
assert.match(a.text(), /Rest today Last night’s readings look like the start of an illness/); assert.doesNotMatch(a.text(), /minimum viable day/i);
a.click('mopen', 'roadmap'); assert.match(a.text(), /Rest today/); a.back();
help(a); assert.match(a.text(), /Rest today/); assert.doesNotMatch(a.text(), /more steps a day|harder/); a.tab('today');
a.click('sf-well'); assert.doesNotMatch(a.text(), /Rest today/); assert.match(a.text(), /minimum viable day/i);
a.click('mopen', 'roadmap'); assert.doesNotMatch(a.text(), /Rest today/); assert.deepEqual(a.errors, []);
console.log('advice: illness ok');

// 3. Nobody is told to go harder before the roadmap opens hard minutes.
const base = train(state(), '17:00', 50);
for (const go of [help, x => { x.tab('trends'); x.click('vpts', 'activity'); }]) assert.doesNotMatch(open(base, '12:00', go), /session this week harder|4 hard minutes/);
assert.match(open(base, '12:00', x => { x.tab('trends'); x.click('vpts', 'activity'); }), /Build easy minutes first/);
console.log('advice: hard minutes ok');

// 4. Late in the evening the roadmap no longer asks for a workout, and says so gently.
const day = open(state(), '12:00', x => x.click('mopen', 'roadmap')), late = open(state(), '21:20', x => x.click('mopen', 'roadmap'));
assert.match(day, /\d+ easy minutes|steps today|anywhere/); assert.doesNotMatch(late, /easy minutes|anywhere/); assert.match(late, /[Ii]n bed by|Time for bed/);
assert.match(open(state(), '23:50', x => x.click('mopen', 'roadmap')), /time for bed/i);
console.log('advice: evening ok');

// 5. Balance comes up after the gym while warm, not after a walk and not two days running.
const warm = (kind, was) => { const q = state(); q.quizDone = { morning: T }; LS.add(q, 'mood', { src: 'morning', energy: 4 }, { at: T + 'T07:00' }); if (kind === 'gym') LS.add(q, 'strength', { exercise: 'Goblet squat', sets: [{ reps: 10, weight: 20 }] }, { at: T + 'T11:40' }); else LS.add(q, 'cardio', { activity: 'Walk', min: 30, intensity: 'easy' }, { at: T + 'T11:40' }); if (was) LS.setDayTag(q, 'Balance and mobility', 'yes', SC.addDays(T, -1), SC.addDays(T, -1) + 'T12:00'); return open(q, '12:00'); };
assert.doesNotMatch(warm('walk'), /minutes of balance/); assert.doesNotMatch(warm('gym', true), /minutes of balance/);
console.log('advice: balance ok');

// 6. The bedroom idea needs a reason: 60 or over for the heart, and never on a fever.
const X = { bed: 1320, us: true, aerobic: 200, drinks: 0, lateWork: 0 }, has = (k, o) => HE.tips(k, Object.assign({}, X, o)).some(t => t.id === 'cool');
assert.ok(has('Heart rate asleep', { age: 70 })); assert.ok(!has('Heart rate asleep', { age: 29 })); assert.ok(has('Body temperature', { age: 29 })); assert.ok(!has('Body temperature', { age: 70, unwell: true }));

// 7. Whole health names the roadmap's first thing. Last week counts cardio the way Targets does.
const WH = require('../assets/web/js/whole.js'), none = {}; WH.KEYS.forEach(k => { none[k] = { state: null }; });
assert.equal(WH.next(none, { step: 'easy' }).why, 'ask'); assert.equal(WH.next(none, { step: 'easy', front: true }).why, 'road'); assert.equal(WH.next(none, { rest: true, front: true }).why, 'rest');
s = state(); for (const i of [6, 8]) LS.add(s, 'cardio', { activity: 'Run', min: 40, effort: 9 }, { at: SC.addDays(T, -i) + 'T12:00' });
assert.match(open(s, '12:00', x => { x.tab('trends'); x.click('mopen', 'lastweek'); }), /Cardio 160 min, past the 150/);
// A supplement is "first logged" once in a lifetime, never "started".
for (const d of ['2026-08-01', '2026-12-22']) LS.add(s, 'supplement', { name: 'Zinc' }, { at: d + 'T08:00' }); LS.add(s, 'supplement', { name: 'NAC' }, { at: '2026-12-22T08:00' });
const lw = open(s, '12:00', x => { x.tab('trends'); x.click('mopen', 'lastweek'); }); assert.match(lw, /First logged NAC/); assert.doesNotMatch(lw, /Started|Zinc/);
console.log('advice: ok');

// 8. The roadmap's card promises what that session adds, not what an hour would. Little cardio lately never brings a demand for an hour.
const few = state(), ht = x => { help(x); }; few.longPlan = { ask: { heart: 'n', signs: 'n' } };
const noon = open(few, '12:00', ht), eve = open(few, '21:20', ht); assert.doesNotMatch(noon + eve, /\b60 minutes of cardio/);
// 9. A rise that is over is no longer a reason to tell a doctor; one still there is.
const hr = a => HE.doctor('Heart rate asleep', { hr: a, resp: [], temp: [], hrUsual: 56, age: 40 });
assert.equal(hr([69, 69, 70, 69, 57, 56, 56]), null); assert.match(hr([56, 57, 56, 69, 69, 70, 69]).say, /doctor/);
// 10. A reminder names the day it rings: an early one tomorrow isn't "today", for someone who sleeps by day.
const nights = state(60, (i, d) => ({ bedStart: d + 'T08:30:00-07:00', bedEnd: d + 'T16:20:00-07:00' })); nights.profile.wake = '16:20';
assert.doesNotMatch(open(nights, '20:00', ht), /Today, \d+:\d\d AM/);
// 11. Unwell: rest is said once on the Movement sheet, and the widget asks for no walk.
s = state(60, sickNight); a = app(s, Object.assign(at('16:00'), { native: true })); a.tab('trends'); a.click('vpts', 'activity'); assert.equal((a.text().match(/Rest first/g) || []).length, 1); assert.deepEqual(a.errors, []);
// 12. The wind-down nudge never offers a bedtime that has already gone by when it rings.
const QZ = require('../assets/web/js/quiz.js'), w0 = { target: 1320, at: 1290, wake: 360, need: 8 * 3600, expected: 7 * 3600, windowSec: 8 * 3600, goal: true };
assert.doesNotMatch(QZ.windText(Object.assign({ forNeed: 1270 }, w0)), /would meet it/); assert.match(QZ.windText(Object.assign({ forNeed: 1305 }, w0)), / 9:45 PM would meet it/);
// 13. A week's HRV a little off the one before is about the same.
const LB = require('../assets/web/js/lookback.js'), wk = LS.migrate({ days: days(21, i => ({ hrv: i < 11 ? 52 : 49 })) }), rows = LB.week(wk, '2026-12-27', { sleep: () => 80, readiness: () => 80 }).rows;
assert.equal(rows.filter(r => r.k === 'hrv')[0].change, 'about the same');
// 14. Points lost to an illness that is over are not blamed on dinner: What would help leaves those days out, and the sheet says so.
const over = state(60, i => i >= 2 && i <= 6 ? { hrAvg: 69, hrv: 22, tempDev: 1.5 } : {}); for (const i of [3, 4, 5]) LS.add(over, 'symptom', { name: 'Sick', severity: 2 }, { at: SC.addDays(T, -i) + 'T09:00' });
assert.doesNotMatch(open(over, '12:00', help), /Readiness/); assert.match(open(over, '12:00', x => { x.tab('trends'); x.click('vpts', 'readiness'); }), /Mostly from the days you were unwell/);
console.log('advice: round two ok');

// 15. A heart that climbed for two months and is back for two weeks is not climbing. One week down isn't enough to say so.
const PK = require('../assets/web/js/longpick.js'), line = a => a.map(v => ({ bpm: v, src: 'ring' })), up = [60, 60, 60, 60, 60, 60, 60, 60, 61, 61, 67, 67, 67];
assert.ok(PK.slide(line(up))); assert.ok(PK.slide(line(up.concat(67, 61)))); assert.equal(PK.slide(line(up.slice(1).concat(61, 61))), null);
// 16. A timed run waits on Fitness too when the roadmap holds it back for a blood pressure.
const held = state(190, i => ({ hrAvg: i < 35 ? 66 : 55, rhr: i < 35 ? 62 : 51 })), fit = open(held, '12:00', x => { x.tab('trends'); x.click('vtopic', 'fit'); });
assert.match(fit, /waits until you have 3 days of blood pressure/); assert.doesNotMatch(fit, /1\.5 mile run/);
assert.match(open(held, '12:00', x => { x.tab('trends'); x.click('vtopic', 'heart'); }), /Asleep, up 11 bpm in \d months/);
console.log('advice: round three ok');
// 17. The push-up check names the best set already in the log.
const pu = train(state(), '08:00', 50); pu.heightCm = 178; pu.goals = { weightLb: 170 }; pu.smoking = [{ day: '2026-06-01', v: 'n' }]; for (const i of [13, 14, 15]) { LS.add(pu, 'metric', { name: 'Systolic blood pressure', value: 112, unit: 'mmHg' }, { at: SC.addDays(T, -i) + 'T08:00' }); LS.add(pu, 'metric', { name: 'Diastolic blood pressure', value: 70, unit: 'mmHg' }, { at: SC.addDays(T, -i) + 'T08:00' }); }
LS.add(pu, 'strength', { exercise: 'Push-up', sets: [{ reps: 12 }, { reps: 20 }] }, { at: '2026-12-16T12:00' });
const px = open(pu, '12:00', x => x.click('mopen', 'roadmap')); assert.match(px, /Count your push-ups in one set You did 20 in a set on Dec 16/);
// 18. The night that still looks ill after a day logged as ill isn't called a start, and the day's own reason stands on Today.
const ill2 = state(60, sickNight); LS.add(ill2, 'symptom', { name: 'Sick', severity: 2 }, { at: '2026-12-30T10:00' }); LS.add(ill2, 'mood', { src: 'morning', energy: 3, sleepFeel: 3 }, { at: T + 'T07:00' }); ill2.quizDone = { morning: T };
const still = open(ill2, '12:00'); assert.match(still, /Last night’s readings still look like an illness\./); assert.doesNotMatch(still, /the start of an illness|undefined/);
// 19. A week's ordinary ups and downs are not a change; a real one is. Hard minutes that count twice say so.
const wob = n => LB2.week(state(40, i => ({ steps: 7000 + (i % 2 ? 1500 : -1500) + (i > 3 && i < 11 ? n : 0) })), '2026-12-27', { sleep: () => null, readiness: () => null }), LB2 = require('../assets/web/js/lookback.js'), stepsRow = n => wob(n).rows.find(r => r.k === 'steps');
assert.equal(stepsRow(700).change, 'a usual swing'); assert.match(stepsRow(5000).change, /^up \d+%$/); assert.ok(!wob(700).lines.some(l => /Steps/.test(l)));
const hardWk = state(); for (const d of ['2026-12-22', '2026-12-24']) LS.add(hardWk, 'cardio', { activity: 'Football', min: 60, effort: 9 }, { at: d + 'T18:00' });
assert.match(open(hardWk, '12:00', x => x.click('mopen', 'lastweek')), /Hard minutes count twice/);
console.log('advice: round four ok');
// 20. The page of reasons: home blood pressure isn't blood work, a smaller week counts nothing as missing, and a Sunday has no other day left.
const WN = require('../assets/web/js/whynow.js'), LB3 = require('../assets/web/js/longlabs.js');
const bpOnly = LB3.read([{ name: 'Systolic BP', value: 128, week: 0, days: 4, day: T }], 1, 'm', 0).fx, both = LB3.read([{ name: 'Systolic BP', value: 128, week: 0, days: 4, day: T }, { name: 'LDL-C', value: 130, week: 0, day: T }], 1, 'm', 0).fx;
assert.equal(bpOnly.by.easy, 'blood pressure'); assert.equal(both.by.easy, 'blood pressure and blood work');
const whyOf = o => WN.reasons(Object.assign({ k: 'easy', day: { kind: 'normal' }, readiness: 90, slept: 7, today: T, sore: [], week: { done: 0, ask: 120, left: 4 }, now: 700, end: 1200, worth: 'About 1 point', lab: 'blood pressure' }, o)).map(y => y.join(' ')).join(' | ');
assert.match(whyOf({}), /None of this week’s 120 minutes yet.*Your blood pressure leans/); assert.match(whyOf({}), /Nothing in it says to hold back/); assert.doesNotMatch(whyOf({ life: true }), /None of this week|hold back/);
assert.match(whyOf({ lab: 'blood pressure and blood work' }), /blood work lean this way/); assert.match(whyOf({ lab: true }), /Your blood work leans/);
console.log('advice: round five ok');
// 21. When the roadmap has today for something else, the cardio tip offers no reminder for tonight.
const pz = JSON.parse(JSON.stringify(pu)); pz.log.forEach(e => { if (e.type === 'cardio') e.min = 12; });
const tipAt = open(pz, '12:00', ht), rz = open(pz, '12:00', x => x.click('mopen', 'roadmap')); assert.match(rz, /Count your push-ups/); assert.match(tipAt, /minutes of cardio this week/);
assert.doesNotMatch(tipAt.slice(tipAt.indexOf('minutes of cardio')).split('Movement points')[0], /(Today|Tonight), 5:00/i);
console.log('advice: round six ok');
// 22. The morning summary and the widget name the day's own session, rest on a day that looks ill, and never last night's food for breakfast.
(async () => {
  const sum = async (s, f) => { let got, wid; s.bg = Object.assign({}, s.bg, { morning: { on: true, summary: true, at: 400 } });
    const b = app(JSON.parse(JSON.stringify(s)), Object.assign(at('07:20'), { native: true, hc: true, ring: { paired: true, battery: 80, lastSync: Date.parse(T + 'T07:10') }, answer: (m, x) => { if (m === 'summaryDone') got = x; if (m === 'setWidget') wid = x.data; if (/summaryDone|setWidget|setReminders/.test(m)) return { ok: true }; } }));
    b.ctx.fetch = () => Promise.resolve({ ok: true, text: () => Promise.resolve('') }); b.ctx.__lumenBg('T'); for (let k = 0; k < 30; k++) { await new Promise(q => setImmediate(q)); b.flush(); } return { text: got.text, next: wid && wid.next }; };
  const late = h => { const s = state(); s.goals = { weightLb: 170 }; s.heightCm = 178; for (let i = 1; i < 12; i++) LS.add(s, 'food', { name: 'Pizza', qty: 1, unit: 'slice', kcal: 900 }, { at: SC.addDays(T, -i) + 'T' + h }); LS.saveItem(s, 'food', { name: 'Pizza', kcal: 900, unit: 'slice', lastUsed: SC.addDays(T, -1) }); s.longPlan = { ask: { heart: 'n', signs: 'n' } }; return s; };
  const sickText = (await sum(state(60, sickNight))).text; assert.match(sickText, /illness.* · Rest today$/); assert.doesNotMatch(sickText, /Next:/);
  // A second night like it, with nothing logged, is not a start either.
  const two = state(60, i => i < 2 ? sickNight(0) : {}); assert.match((await sum(two)).text, /Still looks like an illness: .* · Rest today$/); assert.match(sickText, /Possible early signs/);
  const day = await sum(late('20:00')); assert.match(day.text, /Next: .*(minutes|strength)/); assert.doesNotMatch(day.text + JSON.stringify(day.next || ''), /Pizza/);
  console.log('advice: round seven ok');
})().catch(e => { console.error(e); process.exit(1); });

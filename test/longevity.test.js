/* The longevity formulas (score.js, longevity.js), on made-up people only. */
'use strict';
const assert = require('node:assert/strict');
const SC = require('../assets/web/js/score.js'), LG = require('../assets/web/js/longevity.js');
let n = 0; const ok = (name, f) => { f(); n++; };
const END = '2026-12-20', near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' got ' + a + ', wanted about ' + b);
const pad = v => String(v).padStart(2, '0');
// A person: h hours asleep, eff %, on = hour asleep, hr, hrv, steps, a day's training. wob(i) moves one night.
function person(o, len) {
  const days = {};
  for (let i = (len || 100) - 1; i >= 0; i--) {
    const w = o.wob ? o.wob(i) : {}, d = SC.addDays(END, -i), h = w.h ?? o.h, on = w.on ?? o.on ?? 22.5, bed = h / (o.eff / 100);
    const st = Date.parse(SC.addDays(d, on >= 24 ? 0 : -1) + 'T00:00:00Z') + (on % 24) * 36e5;
    const iso = ms => new Date(ms).toISOString().slice(0, 16);
    days[d] = { src: 'ring', hrvSource: 'ring', hrSource: 'ring', total: h * 3600, timeInBed: bed * 3600, bedStart: iso(st) + ':00+00:00', bedEnd: iso(st + bed * 36e5) + ':00+00:00', efficiency: o.eff, latency: 0,
      hrv: w.hrv ?? o.hrv, hrAvg: w.hr ?? o.hr, tempDev: w.temp ?? 0, resp: w.resp ?? 14, steps: o.steps };
  }
  return days;
}
const week = (mod, vig, str) => d => ({ mod: mod / 7, vig: vig / 7, str: str / 7 });
const best = { h: 8, eff: 93, hr: 46, hrv: 80, steps: 10500 };

ok('a night: every part at its best is 100', () => { const s = SC.sleepScore(person(best), END, {}); assert.equal(s.score, 100, JSON.stringify(s.parts)); });
ok('nine hours keeps full marks, and more hours lose', () => {
  assert.equal(SC.sleepScore(person({ ...best, h: 9 }), END, {}).score, 100);
  assert.ok(SC.sleepScore(person({ ...best, h: 10.5 }), END, {}).score < 90);
});
ok('a night stops 25 points above its length', () => { assert.equal(SC.sleepScore(person({ ...best, h: 6 }), END, {}).score, 65); });
ok('sleep over 28 nights matches the examples Everett was shown', () => {
  assert.equal(SC.sleepSpan(person(best), END).score, 100);
  assert.equal(SC.sleepSpan(person({ ...best, h: 6 }), END).score, 65);
  // Eight hours, but the time swings by 90 minutes either way.
  const s = SC.sleepSpan(person({ ...best, wob: i => ({ on: i % 2 ? 24 : 21 }) }), END); near(s.score, 40, 2, 'swinging bedtime');
  assert.equal(SC.sleepSpan(person(best, 10), END).score, null);
});
ok('readiness: an ordinary night is not a 100, one well above your own normal is', () => {
  const wave = i => ({ hrv: 80 * Math.exp(0.1 * Math.sin(i)), hr: 46 });
  const o = SC.readiness(person({ ...best, wob: i => i ? wave(i) : { hrv: 80 } }), END, {}).score; assert.ok(o >= 72 && o < 100, 'ordinary ' + o);
  assert.equal(SC.readiness(person({ ...best, wob: i => i < 7 ? { hrv: 95, hr: 43 } : wave(i) }), END, {}).score, 100);
  const typical = SC.readiness(person({ ...best, hr: 63, wob: i => i ? { hrv: 80 * Math.exp(0.1 * Math.sin(i)) } : { hrv: 80 } }), END, {}).score; near(typical, 78, 3, 'typical adult: the level is judged in Longevity, not here');
});
ok('readiness: heart rate above normal costs, and sleep is not counted twice', () => {
  const d = person({ ...best, wob: i => i ? {} : { hr: 47.5 } }), a = SC.readiness(d, END, {});
  near(a.parts[0].score, 55, 1); assert.ok(!a.parts.some(p => p.k === 'Last night\'s sleep'));
  const b = SC.readiness(person({ ...best, wob: i => i ? {} : { h: 6.6 } }), END, {}).score; assert.equal(b, SC.readiness(person(best), END, {}).score);
});
ok('readiness: two warning signs stop it at 40', () => {
  const r = SC.readiness(person({ ...best, wob: i => i ? {} : { temp: 0.8, resp: 15.5 } }), END, {}); assert.ok(r.score <= 40); assert.match(r.notes[0], /illness/);
});
ok('a normal leaves the last 7 nights out', () => {
  const r = SC.readiness(person({ ...best, wob: i => i < 7 ? { hr: 49 } : {} }), END, {}); near(r.parts[0].score, 25, 1);
});
ok('movement matches the examples Everett was shown', () => {
  const m = (st, t) => SC.activity(person({ ...best, steps: st }), END, { train: week(...t) }).score;
  assert.equal(m(5000, [60, 0, 0]), 17); assert.equal(m(7000, [150, 0, 40]), 51); assert.equal(m(10000, [165, 30, 90]), 81);
  assert.equal(m(10000, [300, 75, 90]), 100); assert.equal(m(25000, [900, 300, 270]), 100);
});
ok('calories earn nothing, and rest days leave the step average alone', () => {
  const d = person(best); Object.keys(d).forEach(k => { d[k].activeCal = 2000; });
  assert.equal(SC.activity(d, END, { train: () => null }).score, 20);
  d[END].steps = 1000;
  assert.equal(SC.activity(d, END, { train: week(300, 75, 90), restOn: x => x === END }).score, 100);
});
ok('today never drops at midnight', () => {
  const d = person(best), g = { train: x => x <= END ? week(200, 30, 60)(x) : null }, next = SC.addDays(END, 1);
  d[next] = { steps: 0 };
  near(SC.activityLive(d, next, g, 0.001).score, SC.activity(d, END, g).score, 1);
});
ok('movement waits for 4 days and never scores a gap', () => { assert.equal(SC.activity(person(best, 3), END, { train: x => x > SC.addDays(END, -3) ? week(300, 75, 90)(x) : null }).score, null); assert.equal(SC.activity({}, END, {}), null); });
ok('a workout partly measured: no cliff at half, and measured minutes count as measured', () => {
  const eq = (e, z, b) => { const t = LG.train([{ type: 'cardio', activity: 'Ride', min: 60, ...e }], () => z, b); return [t.mod, t.vig]; };
  let was = null; for (let m = 0; m <= 60; m++) { const v = eq({}, [0, m, 0, 0, 0, 0])[0]; if (was !== null) assert.ok(v <= was + 1e-9 && was - v <= 3.1, m + ' easy minutes: ' + was + ' to ' + v); was = v; }
  near(eq({}, [0, 29, 0, 0, 0, 0])[0], 0, 2); assert.equal(eq({}, [0, 30, 0, 0, 0, 0])[0], 0); assert.equal(eq({}, null)[0], 60);
  // Ten measured hard minutes stay ten hard ones, and the session is never longer than it was.
  const [m, v] = eq({}, [0, 0, 0, 0, 10, 0]); assert.ok(v >= 10); near(m + v, 60, 1e-9); assert.ok(eq({ effort: 9 }, [0, 10, 0, 0, 0, 0])[1] > 30);
  for (const z of [[0, 5, 9, 3, 2, 0], [0, 40, 40, 20, 20, 0]]) assert.ok(eq({}, z).reduce((a, b) => a + b) <= 60 + 1e-9);
  assert.equal(eq({}, [0, 60, 0, 0, 0, 0], () => 45)[0], 45);
});
ok('a night and a season of nights: the clock is a circle, and no hour on it earns points', () => {
  // Bedtime moves in five-minute steps right around the clock, always the same every night.
  for (let h = 0; h < 24; h += 1 / 12) { const d = person({ ...best, on: h }), s = SC.sleepScore(d, END, {}); assert.equal(s.score, 100, h + ' ' + JSON.stringify(s.parts)); if (h % 1 === 0) assert.equal(SC.sleepSpan(d, END, 90, 28).score, 100); }
  // Mid-sleep a minute either side of 6 PM, by turns: a steady sleeper.
  const d = person({ ...best, wob: i => ({ on: 13.7 + (i % 2 ? 1 / 60 : -1 / 60) }) }), s = SC.sleepScore(d, END, {});
  assert.equal(s.score, 100, JSON.stringify(s.parts)); assert.equal(SC.sleepSpan(d, END, 90, 28).score, 100);
  // A late night still costs its distance from the usual.
  near(SC.sleepScore(person({ ...best, wob: i => i ? {} : { on: 23.5 } }), END, {}).parts[1].score, 55, 1);
  assert.equal(SC.clockGap(1439, 1), -2); assert.equal(SC.clockGap(1, 1439), 2); assert.equal(Math.abs(SC.clockGap(0, 720)), 720);
});
ok('a day of training: zones, effort, lifting', () => {
  const z = () => [2, 3, 20, 5, 10, 5];
  assert.deepEqual(LG.train([{ type: 'cardio', activity: 'Run', min: 45 }], z), { mod: 25, vig: 15, str: 0 });
  assert.deepEqual(LG.train([{ type: 'cardio', activity: 'Bike', min: 40 }]), { mod: 40, vig: 0, str: 0 });
  assert.deepEqual(LG.train([{ type: 'cardio', activity: 'Run', min: 20, effort: 9 }]), { mod: 0, vig: 20, str: 0 });
  assert.deepEqual(LG.train([{ type: 'workout', name: 'Strength training', min: 45 }, { type: 'strength', sets: [{}, {}, {}] }], z), { mod: 0, vig: 0, str: 45 });
  assert.deepEqual(LG.train([{ type: 'workout', name: 'Yoga', min: 45 }]), { mod: 0, vig: 0, str: 0 });
  assert.equal(LG.train([{ type: 'food' }]), null);
});
ok('a VO2 max is placed for its age', () => {
  assert.equal(LG.percentile(37.8, 45, 'm'), 50); assert.equal(LG.percentile(70, 45, 'm'), 95); near(LG.percentile(40.1, 40, 'm'), 50, 0.1);
  assert.equal(LG.percentile(40, null, 'm'), null); assert.equal(LG.percentile(40, 45, ''), null); assert.equal(LG.needed(95, 45, 'f'), 41.7);
});
ok('longevity: weak parts pull it down, and limits hold', () => {
  const go = (p, m, v, measured, push = 40) => LG.score({ days: person(p), day: END, movement: () => m, vo2: v ? { v, measured } : null, push: push === null ? null : { v: push }, age: 45, sex: 'm' });
  assert.equal(go(best, 100, 60, true).score, 100);
  const est = go(best, 100, 60, false); assert.equal(est.score, 90); assert.equal(est.cap, 'fitness');
  assert.equal(go(best, 100, null).score, 90);
  const weak = go(best, 100, 60, true, 11); assert.equal(weak.score, 80); assert.equal(weak.weak, 'Strength');
  const none95 = go(best, 100, 60, true, null); assert.deepEqual([none95.score, none95.cap], [95, 'strength']);
  near(go({ h: 6.7, eff: 86, hr: 63, hrv: 40, on: 23.75 }, 17, 36.3, true, 11).score, 46, 3, 'typical adult');
  // Minutes alone never decide it: none at all costs about 10 points, and is not a reason to hold it at 80.
  const idle = go(best, 0, 60, true); near(idle.score, 89, 1); assert.equal(idle.weak, null);
  const none = LG.score({ days: person(best, 10), day: END, movement: () => null, vo2: null }); assert.equal(none.score, null); assert.equal(none.wait.length, 3);
});
{ // A test done at altitude is compared as it would read at sea level, and still counts as measured.
  const at = (vo2) => LG.score({ days: {}, day: END, movement: () => null, vo2, age: 45, sex: 'm' }).parts[0];
  const plain = at({ v: 45, measured: true }), high = at({ v: 45, measured: true, sea: 45 / 0.88 });
  assert.equal(Math.round(plain.pct), 75); assert.ok(high.pct > plain.pct + 8 && high.pct < 95); assert.ok(high.v.startsWith('45.0') && high.measured);
}

ok('0.143.1: heart rate says how hard, the entry says how long', () => {
  const e = { type: 'cardio', activity: 'Run', min: 60 }, z = (m, v) => () => [0, 0, m, 0, v, 0];
  assert.deepEqual(LG.train([e], z(0, 60)), { mod: 0, vig: 60, str: 0 });
  assert.deepEqual(LG.train([e], z(12, 24)), { mod: 20, vig: 40, str: 0 }, 'a gap in the heart rate is not time off');
  { const t = LG.train([e], z(0, 29)); assert.ok(t.vig > 58 && t.vig < 60, 'one minute under half reads like half'); near(t.mod + t.vig, 60, 1e-9); }
  const two = LG.train([{ type: 'cardio', activity: 'Walk', min: 10 }, { type: 'cardio', activity: 'Run', min: 40 }], z(25, 25));
  near(two.mod + two.vig, 50, 1e-9, 'two entries, one recording');
});
ok('0.143.1: a workout logged on a day without readings never stands in for another day', () => {
  const t = {}, bare = {}, half = {}; [0, 2, 4, 6].forEach(i => { t[SC.addDays(END, -i)] = { mod: 45, vig: 0, str: 0 }; });
  for (let i = 0; i < 7; i++) { bare[SC.addDays(END, -i)] = {}; half[SC.addDays(END, -i)] = i < 3 ? { activeCal: 300 } : {}; }
  const g = { train: d => t[d] || null }, a = SC.activity(bare, END, g), full = SC.activity(Object.fromEntries(Object.keys(bare).map(d => [d, { activeCal: 300 }])), END, g);
  assert.equal(a.score, full.score); assert.ok(!/early estimate/.test(a.notes.join(' ')));
  // Three days with readings and two workouts in them stand in for the week: 90 minutes in 3 days is 210 in 7.
  const b = SC.activity(half, END, g); near(b.parts[0].score, SC.curve(210, SC.CURVES.aerobic), 0.01); assert.match(b.notes.join(' '), /Only 3 of these 7 days/);
});
ok('0.144: a brisk walk counts even with a low heart rate, once something shows it was brisk', () => {
  const WK = require('../assets/web/js/autowalk.js'), w = f => ({ type: 'cardio', activity: 'Walk', at: '2026-12-20T09:00', min: 45, ...f }), low = () => [15, 30, 0, 0, 0, 0], S = moves => ({ days: { '2026-12-20': { moves } } });
  const go = (e, s, z) => LG.train([e], z || low, x => WK.brisk(s, x));
  assert.equal(go(w(), S([])).mod, 0, 'nothing shows it'); assert.equal(go(w({ km: 3 }), S([])).mod, 0, '4 km an hour is a stroll');
  assert.equal(go(w({ km: 3.8 }), S([])).mod, 45); assert.equal(go(w({ mps: 1.5 }), S([])).mod, 45);
  assert.equal(go(w({ activity: 'Bike', km: 10 }), S([])).mod, 0, 'pace on wheels proves nothing');
  const ring = [{ start: '2026-12-20T09:10', end: '2026-12-20T09:40', min: 30, met: 4 }];
  assert.equal(go(w(), S(ring)).mod, 30, 'only the brisk stretch'); assert.equal(go(w({ at: '2026-12-20T09:45' }), S(ring)).mod, 30, 'a typed time can be the end');
  assert.equal(go(w({ src: 'ring', auto: 45, activity: 'Walk' }), S([])).mod, 45);
  // Harder minutes are not counted a second time.
  assert.deepEqual(go(w({ km: 5 }), S([]), () => [0, 10, 20, 0, 15, 0]), { mod: 30, vig: 15, str: 0 });
});
ok('0.144: an estimated fitness weighs less than a test or a timed mile', () => {
  const w = vo2 => LG.score({ days: person(best), day: END, movement: () => 60, vo2, age: 45, sex: 'm' }).parts[0].w;
  assert.deepEqual([w({ v: 40 }), w({ v: 40, src: 'body' }), w({ v: 40, src: 'mile' }), w({ v: 40, measured: true })], [20, 20, 35, 35]);
});
ok('0.144: a few very late nights cost little, late weekends still do', () => {
  const t = f => SC.sleepSpan(person({ ...best, wob: i => ({ on: 22.75 + (i % 3 - 1) / 4 + f(i) }) }), END, 90, 28).parts[0].score;
  const plain = t(() => 0), odd = t(i => i % 30 === 5 ? 5 : 0), weekend = t(i => i % 7 < 2 ? 2 : 0);
  assert.ok(plain - odd < 15, plain + ' to ' + odd); assert.ok(weekend < 65, 'weekends ' + weekend);
});
ok('0.144: blood pressure, smoking, blood work and waist pull it down, and 100 needs them all', () => {
  const RK = require('../assets/web/js/risks.js'), m = (name, value, unit, back) => ({ type: 'metric', name, value, unit, day: SC.addDays(END, -back), at: SC.addDays(END, -back) + 'T08:00' });
  const bp = (s, d, n) => [0, 1, 2].slice(0, n || 3).flatMap(i => [m('Systolic BP', s, 'mmHg', i), m('Diastolic BP', d, 'mmHg', i)]), waist = cm => ({ type: 'measure', site: 'waist', cm, day: END, at: END + 'T08:00' });
  const good = bp(112, 72).concat(m('LDL-C', 80, 'mg/dL', 90), m('HbA1c', 5.2, '%', 90), waist(82)), look = (log, f) => RK.look({ log, day: END, heightCm: 180, smoke: 'n', ...f });
  const go = risk => LG.score({ days: person(best), day: END, movement: () => 100, vo2: { v: 60, measured: true }, push: { v: 40 }, age: 45, sex: 'm', risk });
  assert.deepEqual([look(good).f, look(good).missing.length, go(look(good)).score], [1, 0, 100]);
  const none = look([], { smoke: null }); assert.deepEqual([none.f, none.missing, go(none).score, go(none).cap], [1, ['bp', 'smoke', 'fat', 'sugar', 'waist'], 99, 'risk']);
  assert.ok(go(look(good, { smoke: 'y' })).score <= 70); assert.ok(look(good.concat(m('ApoB', 130, 'mg/dL', 10))).f < 0.92, 'ApoB speaks for cholesterol');
  assert.equal(look(bp(150, 95, 1)).rows[0].f, null, 'one high reading is not an average'); assert.equal(look([m('LDL-C', 190, 'mg/dL', 400)]).rows[2].f, null, 'a year old');
  assert.equal(look(good, { heightCm: 0 }).rows[4].f, null); assert.equal(look([m('LDL-C', 190, 'mg/dL', -3)]).rows[2].f, null, 'a later result says nothing about an earlier day');
  // Smooth: a point more never costs a jump, and everything off at once still leaves half.
  let was = 1; for (let s = 110; s <= 190; s++) { const f = look(bp(s, 72)).f; assert.ok(f <= was && was - f < 0.01, s + ': ' + f); was = f; }
  assert.equal(look(bp(180, 110).concat(m('LDL-C', 220, 'mg/dL', 1), m('HbA1c', 9, '%', 1), waist(130)), { smoke: 'y' }).f, 0.5);
});
ok('the scoring of 0.144 to 0.147 stays as it was, for the before and now page', () => {
  const x = { days: person({ ...best, hr: 75 }), day: END, movement: () => 60, vo2: { v: 45 }, push: { v: 5 }, age: 45, sex: 'm' }, a = LG.score({ ...x, rules: 'before' });
  assert.deepEqual(a.parts.map(p => [p.k, p.w]), [['Cardio fitness', 20], ['Sleep', 25], ['Resting heart rate', 15], ['Movement', 25]]); assert.equal(a.parts[2].score, 10);
  assert.ok(LG.score({ ...x, movement: () => 30, rules: 'before' }).cap !== 'strength');
});
ok('strength: push-ups for an age and sex, smooth, and the way back', () => {
  assert.deepEqual([6, 11, 21, 28, 35, 60].map(v => LG.strength(v, 45, 'm')), [25, 40, 58, 80, 100, 100]); assert.equal(LG.strength(0, 45, 'f'), 0);
  [[20, null, 'm'], [20, 45, ''], [null, 45, 'm'], [undefined, 45, 'm']].forEach(a => assert.equal(LG.strength(...a), null));
  for (const sex of ['m', 'f']) for (let age = 18; age <= 90; age++) { let was = -1; for (let v = 0; v <= 60; v++) { const s = LG.strength(v, age, sex); assert.ok(s >= was); was = s; } [25, 50, 80, 100].forEach(p => { const k = LG.pushFor(p, age, sex); assert.ok(LG.strength(k, age, sex) >= p - 1e-6 && LG.strength(k - 1, age, sex) < p); }); }
});
ok('a small gain always shows, also from a low part', () => {
  const go = (hr, push) => LG.score({ days: person({ ...best, h: 6.5, hr }), day: END, movement: () => 20, vo2: { v: 30 }, push: { v: push }, age: 45, sex: 'm' }).score;
  assert.ok(go(76, 10) > go(80, 10), 'four beats'); assert.ok(go(76, 13) > go(76, 10), 'three push-ups');
});
ok('work that builds muscle counts as strength wherever it happens', () => {
  const lv = e => e.muscle !== undefined ? e.muscle : /shovel/i.test(e.activity) ? 2 : /yoga/i.test(e.activity) ? 1 : 0, go = (...L) => LG.train(L, null, null, lv), c = (activity, min, f) => ({ type: 'cardio', activity, min, ...f });
  assert.deepEqual(go(c('Shoveling snow', 30)), { mod: 30, vig: 0, str: 30 }); assert.deepEqual(go(c('Yoga', 40)), { mod: 0, vig: 0, str: 20 }); assert.deepEqual(go(c('Walk', 40)), { mod: 40, vig: 0, str: 0 });
  assert.equal(go(c('Strength', 45), c('Shoveling snow', 20)).str, 65, 'on top of the gym'); assert.equal(go(c('Strength', 40, { muscle: 1 })).str, 20, 'marked lighter'); assert.equal(go(c('Strength', 40)).str, 40);
  assert.equal(go(c('Push-ups', 10), { type: 'strength', sets: [{}, {}, {}] }).str, 10, 'the same push-ups twice'); assert.equal(go(c('Walk', 30, { muscle: 2 })).str, 30, 'the person said so'); assert.equal(LG.train([c('Shoveling snow', 30)]).str, 0, 'nothing without muscle.js');
});
console.log(n + ' longevity tests passed');

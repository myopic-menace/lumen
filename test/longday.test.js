/* The roadmap day by day, its weeks, blood work, the fitness check and the habits it makes. All numbers are made up. */
'use strict';
const assert = require('node:assert/strict'), D = require('../assets/web/js/longday.js'), F = require('../assets/web/js/longfeed.js'), LP = require('../assets/web/js/longplan.js'), B = require('../assets/web/js/longlabs.js'), FT = require('../assets/web/js/fitness.js');
global.LumenStore = require('../assets/web/js/store.js');
const LS = global.LumenStore, HA = require('../assets/web/js/autohabit.js'), { weeks, random } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };

/* ---------- today ---------- */
const day = o => D.today(Object.assign({ steps: [{ k: 'easy', ask: 120 }, { k: 'strength', ask: 40 }], done: {}, today: {}, dow: 1, mode: null, base: { mod: 90, vig: 0, str: 30 } }, o));
const hard = [{ k: 'hard', ask: 16 }, { k: 'easy', ask: 120 }];
t('Push, Normal and minimum days ask for different sizes', () => {
  const a = day({}), p = day({ mode: 'push' }), m = day({ mode: 'mvd' });
  assert.deepEqual([a.k, a.kind, a.min], ['easy', 'normal', 30]); assert.deepEqual([p.kind, p.min, p.extra], ['push', 45, 15]); assert.deepEqual([m.kind, m.min], ['small', 10]);
});
t('a rest day and illness ask for nothing, whatever was picked', () => {
  assert.equal(day({ mode: 'rest' }).kind, 'rest'); assert.equal(day({ mode: 'push', ill: true }).kind, 'rest');
});
t('Push keeps to the week: no more than three, and none past what the week can hold', () => {
  assert.equal(day({ mode: 'push', pushes: 3 }).kind, 'normal'); assert.equal(day({ mode: 'push', pushes: 3 }).why, 'week');
  const full = day({ mode: 'push', done: { mod: 170, str: 40 }, dow: 5 }); assert.ok(full.kind !== 'push' || full.min <= 20);
});
t('Push brings the hard session at its earned size, never bigger', () => {
  const p = day({ steps: hard, mode: 'push' }); assert.equal(p.k, 'hard'); assert.equal(p.min, 16); assert.ok(p.add.min <= 15);
});
t('low readings, sore legs and a hard day before it hold hard work back', () => {
  assert.equal(day({ steps: hard, mode: 'push', low: 'Your heart rate is up.' }).kind, 'small'); assert.notEqual(day({ steps: hard, mode: 'push', legs: true }).k, 'hard'); assert.notEqual(day({ steps: hard, hardYesterday: true }).k, 'hard');
  assert.notEqual(day({ steps: [{ k: 'strength', ask: 40 }, { k: 'easy', ask: 120 }], back: true }).k, 'strength');
});
t('a short week is spread out, never piled on', () => {
  for (let dow = 0; dow < 7; dow++) for (let done = 0; done <= 300; done += 10) for (const ask of [40, 120, 180, 300]) {
    const o = D.today({ steps: [{ k: 'easy', ask }], done: { mod: done }, today: {}, dow, mode: null, base: { mod: 60, vig: 0, str: 0 } }); if (!o || !o.min) continue;
    assert.ok(o.min <= D.sessions('easy', ask)[1] * 1.25 + 1e-9, JSON.stringify([dow, done, ask, o]));
  }
  const late = D.today({ steps: [{ k: 'easy', ask: 120 }], done: { mod: 0 }, today: {}, dow: 6, mode: null, base: {} }); assert.ok(late.reach > 0 && late.reach < 120);
});
t('any day, any mode: sizes are real numbers, and Push adds at most 20 minutes', () => {
  const R = random(11), pick = a => a[Math.floor(R() * a.length)];
  for (let i = 0; i < 5000; i++) {
    const S = [['easy', pick([20, 60, 120, 200, 300])], ['strength', pick([15, 40, 75, 90])], ['hard', pick([8, 16, 24, 32, 48, 60, 75])]].filter(() => R() < 0.6).map(x => ({ k: x[0], ask: x[1], paused: R() < 0.05 })), x = { steps: S, done: { mod: R() * 250, vig: R() * 60, str: R() * 80 }, today: R() < 0.3 ? { mod: R() * 50, str: R() * 30 } : {}, dow: Math.floor(R() * 7), mode: pick([null, 'push', 'focus', 'mvd', 'rest']), base: { mod: R() * 200, vig: R() * 40, str: R() * 60 }, ill: R() < 0.05, low: R() < 0.1 ? 'x' : '', legs: R() < 0.1, back: R() < 0.1, hardYesterday: R() < 0.2, trainedYesterday: R() < 0.5, pushes: Math.floor(R() * 4) };
    const o = D.today(x), say = JSON.stringify([x, o]); if (!o) continue; assert.ok(o.kind, say);
    if (o.min !== undefined) assert.ok(o.min >= 5 && o.min <= 95 && o.min % 1 === 0, say); if (o.extra) assert.ok(o.extra <= 20, say); if (o.kind === 'push') assert.equal(x.mode, 'push'); if (o.k === 'hard') assert.ok(!x.legs && !x.low && !x.hardYesterday && x.mode !== 'mvd', say);
  }
});
t('today\'s steps keep the week on its average, within 90 to 115%', () => {
  assert.equal(D.stepsToday(8000, 0, 0, 0), 8000); assert.equal(D.stepsToday(8000, 12000, 2, 2), 8800); assert.equal(D.stepsToday(8000, 6000, 2, 2), 9200); assert.equal(D.stepsToday(8000, 36000, 3, 3), 7200); assert.equal(D.walkLeft(8000, 7900), null); assert.equal(D.walkLeft(8000, 5800), 20);
});

/* ---------- weeks ---------- */
const mk = extra => { const W = weeks({ mod: 80, str: 25, steps: 5000, sd: 60, h: 6.5 }, 13); return () => ({ who: { age: 40, sex: 'm', okHard: true }, weeks: W.concat(extra || []), sickNow: false }); };
t('a week starts on Monday, whatever the day', () => { assert.equal(F.monday('2026-12-20'), '2026-12-14'); assert.equal(F.monday('2026-12-21'), '2026-12-21'); });
t('the plan holds still inside a week and moves once at the turn', () => {
  const a = F.step(null, '2026-12-14', mk(), { slots: 2 }), b = F.step(a.save, '2026-12-18', mk(), { slots: 2 }); assert.deepEqual(b.save, a.save);
  const c = F.step(b.save, '2026-12-21', mk(), { slots: 2 }); assert.equal(c.save.week, '2026-12-21'); assert.equal(c.prev.week, '2026-12-14'); assert.deepEqual(F.step(c.save, '2026-12-23', mk(), { slots: 2 }).save, c.save);
});
t('weeks when Lumen was closed are worked through; after two months it starts fresh', () => {
  const a = F.step(null, '2026-11-02', mk(), { slots: 2 }); assert.equal(F.step(a.save, '2026-12-02', mk(), { slots: 2 }).prev.week, '2026-11-23'); assert.equal(F.step(a.save, '2027-01-20', mk(), { slots: 2 }).prev, null);
});
t('a plan first made late in a week is not marked down for that week', () => {
  const W = mk()().weeks, last = Object.assign({}, W[12], { mod: 60 }), late = F.step(null, '2026-12-19', mk(), { slots: 2 }); assert.equal(late.save.now.part, true); assert.equal(F.step(null, '2026-12-15', mk(), { slots: 2 }).save.now.part, undefined);
  const again = F.step(late.save, '2026-12-20', mk(), { slots: 2 }); assert.equal(again.save.now.part, true);
  const e0 = late.plan.steps.find(s => s.k === 'easy'), e1 = F.step(again.save, '2026-12-21', mk([last]), { slots: 2 }).plan.steps.find(s => s.k === 'easy'); assert.equal(e1.ask, e0.ask); assert.equal(e1.state, 'hold');
});
t('the look-back tells close from missed', () => {
  const a = F.step(null, '2026-12-14', mk(), { slots: 2 }), ask = a.plan.steps[0], w = Object.assign({}, mk()().weeks[12], { any: true, [LP.TRACKS[ask.k].k]: ask.ask * 0.9 }), L = F.look(a.save.now, w, a.plan); assert.equal(L.steps[0].got, ask.k === 'regular' ? L.steps[0].got : 'close');
  assert.equal(F.look(null, w, a.plan), null);
});

/* ---------- blood work ---------- */
const lab = l => B.read(l.map(x => ({ name: x[0], value: x[1], week: -x[2], lo: x[3], hi: x[4], target: x[5] })), 0);
t('a result never moves the score; it reorders, or holds hard minutes back', () => {
  const R = random(5); let lost = 0;
  for (let i = 0; i < 1000; i++) {
    const who = { age: 20 + Math.floor(R() * 50), sex: R() < 0.5 ? 'm' : 'f', okHard: true, vo2: R() < 0.5 ? 25 + R() * 25 : undefined, vo2wk: 3 }, W = weeks({ sd: 20 + R() * 70, h: 5.6 + R() * 2, mod: Math.floor(R() * 300), vig: Math.floor(R() * 60), str: Math.floor(R() * 90), steps: 3000 + Math.floor(R() * 8000), bpm: 48 + R() * 25 }, 13);
    const x = lab([['LDL-C', 60 + R() * 140, 1], ['HbA1c', 4.8 + R() * 1.8, 1], ['Triglycerides', 50 + R() * 200, 1], ['Systolic BP', 100 + R() * 50, 1], ['Hemoglobin', 10 + R() * 7, 1, 12, 17]].filter(() => R() < 0.7)), a = LP.plan({ who, weeks: W }), b = LP.plan({ who: Object.assign({ labFx: x.fx }, who), weeks: W });
    assert.equal(a.score.raw, b.score.raw); if (x.fx.noHard) assert.ok(!b.steps.some(s => s.k === 'hard')); else lost = Math.max(lost, a.steps.reduce((q, s) => q + s.gain, 0) - b.steps.reduce((q, s) => q + s.gain, 0));
  }
  assert.ok(lost < 6, 'leaning gave up ' + lost);
});
t('new results are compared with the last ones, past normal wobble', () => {
  const r = lab([['LDL-C', 128, 14], ['HbA1c', 5.6, 14], ['LDL-C', 99, 1], ['HbA1c', 5.5, 1]]).rows; assert.equal(r.find(x => x.name === 'LDL-C').moved, 'better'); assert.equal(r.find(x => x.name === 'HbA1c').moved, 'same');
});
t('outside the lab range goes to a doctor, old results stop steering, and your own target counts', () => {
  const low = lab([['Hemoglobin', 10.9, 1, 12, 17]]); assert.equal(low.rows[0].state, 'doctor'); assert.ok(low.fx.noHard); const old = lab([['LDL-C', 150, 60]]); assert.equal(old.rows[0].state, 'old'); assert.deepEqual(old.fx.lean, {});
  assert.equal(lab([['hs-CRP', 14, 1]]).rows[0].state, 'repeat'); assert.equal(lab([['LDL-C', 90, 1, , , 70]]).rows[0].state, 'watch'); assert.equal(lab([]).rows.length, 0);
});
t('ranges read as labs write them, and limits or other units are named rather than guessed', () => {
  assert.deepEqual([B.bounds('0-130'), B.bounds('4.0 – 5.6'), B.bounds('<100'), B.bounds('>= 40'), B.bounds('')], [{ lo: 0, hi: 130 }, { lo: 4, hi: 5.6 }, { hi: 100 }, { lo: 40 }, {}]);
  const e = (name, value, unit, entered) => ({ name, value, unit, entered, day: '2026-12-01', at: '2026-12-01T09:00' }); assert.equal(B.fromLog([e('LDL-C', 99, 'mg/dL')], '2026-12-20').length, 1); assert.equal(B.fromLog([e('LDL-C', 99, 'mg/dL', '<99')], '2026-12-20').length, 0); assert.equal(B.skipped([e('LDL-C', 2.5, 'mmol/L')], '2026-12-20')[0].name, 'LDL-C');
});

/* ---------- fitness check ---------- */
t('run and shuttle results turn into a VO2 max, or nothing when they can\'t be right', () => {
  assert.equal(FT.run15(12), 43.8); assert.equal(FT.run15(3), null); assert.equal(FT.run2(15, 'm'), 49.5); assert.equal(FT.run2(18, 'f'), 41); assert.equal(FT.run2(15, null), null); assert.equal(FT.shuttle(50), 38.6); assert.equal(FT.shuttle(3), null);
  assert.equal(FT.level(7), 1); assert.equal(FT.level(14), 1); assert.equal(FT.level(15), 2); assert.equal(FT.minutes('12:45'), 12.75); assert.equal(FT.minutes('12:75'), null); assert.equal(FT.minutes('abc'), null);
});
t('marks keep the first try beside the newest', () => {
  const m = FT.marks([{ name: 'Push-ups in one set', unit: 'reps', value: 20, day: '2026-11-01', at: '2026-11-01T09:00' }, { name: 'Push-ups in one set', unit: 'reps', value: 26, day: '2026-12-01', at: '2026-12-01T09:00' }])[0]; assert.deepEqual([m.first.v, m.last.v, m.n], [20, 26, 2]);
});

/* ---------- habits ---------- */
t('a roadmap habit ticks only for its own kind of training', () => {
  const S = LS.migrate({ days: { '2026-12-15': { steps: 4000 } }, imports: [] }), rule = { k: 'workout', n: 10, of: 'mod' }, ctx = m => ({ today: '2026-12-16', train: () => m });
  assert.equal(HA.valid(rule).of, 'mod'); assert.equal(HA.valid({ k: 'workout', n: 10, of: 'x' }).of, undefined); assert.equal(HA.check(S, rule, '2026-12-15', ctx({ mod: 12, vig: 0, str: 0 })), 'met'); assert.equal(HA.check(S, rule, '2026-12-15', ctx({ mod: 0, vig: 0, str: 40 })), 'miss'); assert.equal(HA.check(S, rule, '2026-12-16', ctx({ mod: 0 })), 'open');
});

/* ---------- 0.124 ---------- */
t('a small day carries its reason in words, and coming back from an injury means easy movement only', () => {
  const L = D.today({ steps: [{ k: 'strength', ask: 40 }, { k: 'hard', ask: 16 }, { k: 'easy', ask: 90 }], dow: 1, done: {}, today: {}, low: 'You slept 4 hours.' }); assert.equal(L.kind, 'small'); assert.equal(L.why, 'You slept 4 hours.');
  const C = s => D.today({ steps: s, dow: 1, done: {}, today: {}, care: 'You logged an injury lately.', mode: 'push' });
  assert.equal(C([{ k: 'strength', ask: 40 }, { k: 'easy', ask: 90 }]).k, 'easy'); assert.equal(C([{ k: 'strength', ask: 40 }]).k, 'easy'); assert.ok(C([{ k: 'hard', ask: 16 }]).min <= 10);
});
t('blood pressure is a week’s average, and other names and spellings of a test are read', () => {
  const e = (name, value, unit, day, x) => Object.assign({ name, value, unit, day, at: day + 'T09:00' }, x), r = (l, sex) => B.read(B.fromLog(l, '2026-12-20'), 0, sex).rows[0];
  assert.equal(r([e('Systolic BP', 150, 'mmHg', '2026-12-18'), e('Systolic BP', 130, 'mmHg', '2026-12-18'), e('Systolic BP', 120, 'mmHg', '2026-12-20')]).value, 130);
  assert.equal(r([e('LDL', 120, 'mg/dl', '2026-12-01')]).name, 'LDL-C'); assert.equal(r([e('Glucose', 120, 'mg/dL', '2026-12-01')]), undefined); assert.equal(r([e('A1C', 6.6, '%', '2026-12-01')]).state, 'doctor');
  assert.equal(r([e('LDL-C', 195, 'mg/dL', '2026-12-01')]).state, 'doctor'); assert.equal(r([e('LDL-C', 195, 'mg/dL', '2026-12-01', { reference: '<200' })]).state, 'watch');
  assert.equal(r([e('Hemoglobin', 12.4, 'g/dL', '2026-12-01')], 'm').state, 'doctor'); assert.equal(r([e('Hemoglobin', 12.4, 'g/dL', '2026-12-01')], 'f').state, 'fine');
  assert.equal(B.read(B.fromLog([e('Hemoglobin', 11, 'g/dL', '2026-12-01')], '2026-12-20'), 0).fx.noHardWhy, 'hemoglobin');
});
t('fasting glucose under 100 is fine, and hemoglobin is read for the home altitude', () => {
  const r = (name, value, unit, sex, ft, x) => { const o = B.read(B.fromLog([Object.assign({ name, value, unit, day: '2026-12-01', at: '2026-12-01T09:00' }, x)], '2026-12-20'), 0, sex, ft); return Object.assign({ hold: o.fx.noHard }, o.rows[0]); };
  assert.equal(r('Fasting glucose', 93, 'mg/dL').state, 'fine'); assert.equal(r('Fasting glucose', 99, 'mg/dL').state, 'fine'); assert.equal(r('Fasting glucose', 104, 'mg/dL').state, 'watch'); assert.equal(r('Fasting glucose', 66, 'mg/dL').state, 'doctor');
  assert.equal(r('Hemoglobin', 13.6, 'g/dL', 'm', 0).state, 'fine'); assert.equal(r('Hemoglobin', 15, 'g/dL', 'm', 7000).state, 'fine');
  const high = r('Hemoglobin', 13.6, 'g/dL', 'm', 7000); assert.equal(high.state, 'doctor'); assert.ok(high.high); assert.equal(high.hold, false, 'low only for the altitude never stops training');
  const low = r('Hemoglobin', 12.6, 'g/dL', 'm', 7000); assert.equal(low.state, 'doctor'); assert.ok(!low.high); assert.equal(low.hold, true);
  assert.equal(r('Hemoglobin', 13.6, 'g/dL', 'm', 7000, { reference: '13-17' }).state, 'fine', 'the lab\'s own range wins');
});
console.log('longday.test.js: ' + n + ' checks passed');

/* Activity and workouts counted once, at their own times, and never a part of a day shown as the whole. */
'use strict';
const assert = require('assert');
const J = '../assets/web/js/', WK = require(J + 'autowalk.js'), LS = require(J + 'store.js'), HC = require(J + 'hc.js'), ZN = require(J + 'zones.js'), SC = require(J + 'score.js'), FT = require(J + 'fitness.js'), DT = require(J + 'daytime.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const D = '2026-12-10', RING = ['com', 'o' + 'uraring', 'o' + 'ura'].join('.');
const mv = (from, to, met) => ({ start: `${D}T${from}`, end: `${D}T${to}`, min: (Date.parse(`${D}T${to}Z`) - Date.parse(`${D}T${from}Z`)) / 60000, met: met || 4.4, kcal: 100 });
const make = (...moves) => LS.migrate({ days: { [D]: { moves } } });
const live = S => S.log.filter(e => !e.del);
const ut = at => Date.parse(`${D}T${at}:00Z`);
const ex = (o, at, min, more) => Object.assign({ o, s: ut(at), off: 0, min, type: 79, title: 'Walking' }, more);
const come = (S, ...list) => { const r = HC.auto({ ex: list }, S); r.entries.forEach(e => LS.add(S, e.type, e.fields, { at: e.at, id: e.id, src: 'hc' })); return r.entries; };

t('a short timed workout next to a long walk leaves the rest of the walk', () => {
  const S = make(mv('10:00', '11:00'));
  LS.add(S, 'cardio', { activity: 'Run', min: 20 }, { at: D + 'T10:00' }).timed = 20;
  WK.run(S, LS, D);
  assert.deepStrictEqual(live(S).map(e => [e.activity, e.min]), [['Run', 20], ['Walk', 40]]);
  WK.run(S, LS, D); assert.strictEqual(live(S).length, 2);
});
t('a timed workout over nearly all of a walk is that walk', () => {
  const S = make(mv('10:00', '10:40'));
  LS.add(S, 'cardio', { activity: 'Hike', min: 30 }, { at: D + 'T10:02' }).timed = 30;
  WK.run(S, LS, D); assert.deepStrictEqual(live(S).map(e => e.activity), ['Hike']);
});
t('a walk that became a run by the next sync gives its entry back to the card', () => {
  const S = make(mv('10:00', '10:15')); WK.run(S, LS, D);
  assert.strictEqual(live(S).length, 1);
  S.days[D].moves = [mv('10:00', '10:50', 7.5)];
  WK.run(S, LS, D);
  assert.strictEqual(live(S).length, 0);
  assert.ok(!S.log.some(e => WK.covers(e, S.days[D].moves[0], S.log)), 'the card may ask about it');
});
t('a walk the person deleted stays deleted, from the ring and from other apps', () => {
  const S = make(mv('10:00', '10:30')); WK.run(S, LS, D); LS.remove(S, live(S)[0].id);
  WK.run(S, LS, D); come(S, ex('com.a', '10:03', 28)); assert.strictEqual(live(S).length, 0);
});
t('the same workout from two apps comes in once, and two workouts stay two', () => {
  const S = make();
  come(S, ex('com.a', '10:00', 30), ex('com.b', '10:02', 29, { hrz: { 120: 900 } }), ex('com.a', '18:00', 20));
  assert.deepStrictEqual(live(S).map(e => [e.at.slice(11), e.min]), [['10:02', 29], ['18:00', 20]]);
  come(S, ex('com.a', '10:00', 30)); assert.strictEqual(live(S).length, 2);
});
t('a workout logged by hand after its copy came in counts once, typed by its start or its end', () => {
  ['10:00', '10:30'].forEach(at => {
    const S = make(); come(S, ex('com.a', '10:00', 30)); LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: `${D}T${at}` });
    assert.strictEqual(WK.settle(S, LS, D), 1, at); assert.deepStrictEqual(live(S).map(e => e.activity), ['Run']);
  });
  const S = make(); come(S, ex('com.a', '10:00', 30)); LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: D + 'T12:00' });
  assert.strictEqual(WK.settle(S, LS, D), 0); assert.strictEqual(live(S).length, 2);
});
t('half a day of steps from the ring app gives way to the phone that saw the whole day', () => {
  assert.strictEqual(HC.pick({ [RING]: 3000, 'com.a': 9000 }, 'steps').app, 'com.a');
  assert.strictEqual(HC.pick({ [RING]: 8000, 'com.a': 9000 }, 'steps').app, RING);
  assert.strictEqual(HC.pick({ [RING]: 300, 'com.a': 900 }, true).app, RING, 'calories still follow the ring');
});
t('a phone left at home: the count is part of a day', () => {
  const S = make(mv('10:00', '11:00')); S.days[D].steps = 2000; assert.ok(WK.stepsShort(S, D));
  S.days[D].steps = 7000; assert.ok(!WK.stepsShort(S, D));
  delete S.days[D].steps; assert.ok(!WK.stepsShort(S, D));
  S.days[D] = { steps: 100 }; assert.ok(!WK.stepsShort(S, D), 'a quiet day is only quiet');
});
t('that day is left out of the step average and the score says so', () => {
  const days = {}; for (let i = 0; i < 7; i++) days[SC.addDays(D, -i)] = { steps: i === 2 ? 1000 : 8000 };
  const g = { train: () => ({ mod: 20, vig: 0, str: 0 }) }, part = x => x.parts.find(p => p[0] === 'Steps' || p.name === 'Steps' || p.k === 'Steps');
  const all = SC.activity(days, D, g), one = SC.activity(days, D, Object.assign({ stepsShort: d => d === SC.addDays(D, -2) }, g));
  assert.ok(one.score > all.score, one.score + ' ' + all.score);
  assert.ok(/One day's steps are left out/.test(one.notes.join(' '))); assert.ok(!/left out: your phone/.test(all.notes.join(' ')));
});
const hr = (at, min, b, own) => Object.assign({ at: `${D}T${at}`, min, bins: { [b]: min * 60 } }, own ? { ex: 1 } : {});
t('one workout recorded twice gives its heart rate minutes once', () => {
  const S = { hrMax: 190, log: [], hrz: { 'lumen-1': hr('10:00', 30, 120, true), 'hc-com.a-1': hr('10:01', 29, 120), 'hc-com.b-1': hr('10:00', 30, 120), 'hc-com.a-2': hr('18:00', 20, 120) } };
  assert.strictEqual(Math.round(ZN.day(S, D).reduce((a, b) => a + b)), 50); assert.strictEqual(ZN.span(S, D, D).sessions, 2);
});
t('a deleted workout takes its heart rate minutes along', () => {
  const S = LS.migrate({ hrMax: 190 }); S.hrz = { 'hc-com.a-1': hr('10:00', 30, 120) };
  const e = LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: D + 'T10:00', id: 'hc-com.a-1', src: 'hc' });
  assert.ok(ZN.day(S, D)); LS.remove(S, e.id); assert.strictEqual(ZN.day(S, D), null);
  LS.add(S, 'cardio', { activity: 'Run', min: 30 }, { at: D + 'T10:00' }); assert.ok(ZN.day(S, D), 'logged by hand instead');
});
t('a workout right after another never borrows its heart rate', () => {
  const S = { hrMax: 190, log: [], hrz: { 'lumen-1': hr('10:00', 32, 150, true) } };
  assert.strictEqual(ZN.sessionFor(S, { at: D + 'T10:30', min: 30 }), null);
  assert.strictEqual(ZN.sessionFor(S, { at: D + 'T10:00', min: 30 }).id, 'lumen-1');
});
t('a benchmark worked out from another number of reps says from what', () => {
  const m = FT.marks([{ name: 'Leg press · 8 reps', value: 130, unit: 'lb', method: '110 lb × 15', at: D + 'T10:00', day: D }]).find(x => x.k === 'leg');
  assert.strictEqual(m.last.from, '110 lb × 15');
});
t('a six hour hike is a workout, not a stuck sensor', () => {
  const base = Date.UTC(2026, 11, 10, 16, 0, 0) / 1000, ev = []; for (let m = 0; m < 420; m++) ev.push({ tag: 0x50, ts: (m + 1) * 600, met: [m >= 10 && m < 370 ? 5 : 1.2] });
  assert.strictEqual(DT.moves(ev, x => base + x / 10, base - 60, 80)[D][0].min, 360);
});
console.log(n + ' activity checks passed');

/* Which log entries carry a real time, and when a better reminder time is suggested. All names and times are made up. */
'use strict';
const assert = require('assert'), LS = require('../assets/web/js/store.js'), HB = require('../assets/web/js/habits.js'), CR = require('../assets/web/js/care.js'), RT = require('../assets/web/js/remtimes.js');
let n = 0; const t = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL ' + name); throw e; } };
const TODAY = '2026-03-30', day = i => HB.addDays(TODAY, i), ms = (d, hm) => { const p = d.split('-'), h = hm.split(':'); return new Date(+p[0], p[1] - 1, +p[2], +h[0], +h[1]).getTime(); };
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const S0 = o => { const S = LS.migrate({ days: {}, imports: [], sample: false }); LS.saveItem(S, 'habit', Object.assign({ id: 'h1', name: 'Read', remind: [1200], created: day(-60) }, o)); RT.note(S, day(-40)); return S; };
const tick = (S, d, at, id) => { const now = ms(d, at); HB.tap(S, id || 'h1', d, { now }); return RT.ticked(S, id || 'h1', d, now); };
// Ticks on the last k days, around a time, a few minutes apart from each other.
const run = (S, k, mid, off) => { for (let i = 1 - k; i <= 0; i++) tick(S, day(i), hm(mid + [0, 7, -6, 3, -9, 11, 2][(i + 70) % 7] + (off ? off(i) : 0))); return S; };
const ask = (S, off, d) => RT.propose(S, d || TODAY, off);

t('a habit done at another time for weeks gets that time, rounded down to five minutes', () => {
  const p = ask(run(S0(), 16, 1241)); assert.ok(p); assert.strictEqual(p.key, 'h:h1'); assert.strictEqual(p.cur, 1200); assert.strictEqual(p.to, 1240); assert.strictEqual(p.near, 16); assert.strictEqual(p.of, 16);
});
t('earlier works too', () => assert.strictEqual(ask(run(S0(), 16, 1150)).to, 1150));
t('too few days, too short a stretch, or close to the reminder already: nothing', () => {
  assert.strictEqual(ask(run(S0(), 7, 1241)), null); assert.strictEqual(ask(run(S0(), 13, 1241)), null); assert.strictEqual(ask(run(S0(), 20, 1212)), null);
});
t('scattered times, or hours off, are more likely late logging', () => {
  assert.strictEqual(ask(run(S0(), 20, 1241, i => (i & 1) * 50)), null); assert.strictEqual(ask(run(S0({ remind: [480] }), 20, 1241)), null);
});
t('a few odd days do not matter, a change in the last days does', () => {
  assert.ok(ask(run(S0(), 20, 1241, i => i === -12 || i === -7 ? 60 : 0))); assert.strictEqual(ask(run(S0(), 20, 1241, i => i > -3 ? 50 : 0)), null);
});
t('things logged within five minutes of each other teach nothing', () => {
  const S = S0(); LS.saveItem(S, 'habit', { id: 'h2', name: 'Stretch' });
  for (let i = -15; i <= 0; i++) { tick(S, day(i), '20:43'); tick(S, day(i), '20:45', 'h2'); } assert.strictEqual(ask(S), null);
  const T = run(S0(), 16, 1241); for (let i = -15; i <= 0; i++) LS.add(T, 'water', { ml: 250 }, { now: ms(day(i), '20:10') }); assert.ok(ask(T), 'half an hour apart is fine');
  const U = run(S0(), 16, 1241); for (let i = -15; i <= 0; i++) LS.add(U, 'cardio', { activity: 'Walk', min: 20 }, { now: ms(day(i), '20:43'), src: 'ring' }); assert.ok(ask(U), 'what Lumen logs itself is not a batch');
});
t('a past day, an unmarked answer or a tick made again teaches nothing', () => {
  const S = S0(); const now = ms(day(0), '09:00'); HB.tap(S, 'h1', day(-1), { now }); assert.strictEqual(RT.ticked(S, 'h1', day(-1), now), null);
  const T = S0(); for (let i = -20; i <= 0; i++) HB.setValue(T, 'h1', day(i), 1, { now: ms(day(i), '20:43') }); assert.strictEqual(ask(T), null, 'the evening check-in marks nothing');
  assert.ok(!T.log.some(e => e.did));
  const e = tick(S, day(0), '20:43'); assert.strictEqual(e.did, day(0) + 'T20:43'); HB.setValue(S, 'h1', day(0), 0); HB.setValue(S, 'h1', day(0), 1); assert.ok(!LS.forDay(S, day(0))[0].did);
});
t('days that do not count are left out', () => assert.strictEqual(ask(run(S0(), 16, 1241), d => d > day(-10)), null));
t('after midnight still belongs to the evening', () => {
  const S = S0({ remind: [1430] }); for (let i = -16; i < 0; i++) { const now = ms(day(i + 1), '00:30'); HB.tap(S, 'h1', day(i), { now }); assert.ok(RT.ticked(S, 'h1', day(i), now)); }
  assert.strictEqual(ask(S), null, 'and a reminder is not moved past midnight'); assert.strictEqual(RT.times(S, RT.targets(S)[0], TODAY, () => false, {}, '')[0].min, 1470);
});

/* ---------- medication ---------- */
t('medication is never touched, on the list or as a habit', () => {
  ['Evening meds', 'Take my pill', 'Weekly injection', 'Morning medication'].forEach(name => assert.strictEqual(ask(run(S0({ name }), 20, 1241)), null, name));
  const S = run(S0({ name: 'Examplol with water' }), 20, 1241); assert.ok(ask(S)); LS.saveItem(S, 'supplement', { name: 'Examplol', med: true, remind: true }); assert.strictEqual(ask(S), null);
  assert.ok(!RT.targets(S).some(x => /Examplol/.test(x.name)));
});
t('several reminders, several times a day, amounts, avoid and self-checking habits are left alone', () => {
  [{ remind: [600, 1200] }, { perDay: 2 }, { kind: 'amount', goal: 8 }, { avoid: true }, { auto: { m: 'steps' } }, { remind: [] }, { archived: true }].forEach(o => assert.strictEqual(RT.targets(S0(o)).length, 0, JSON.stringify(o)));
});
t('a timed habit learns from when its timer began, not from a tick', () => {
  const S = S0({ kind: 'timer', goal: 20 }); for (let i = -15; i <= 0; i++) { const now = ms(day(i), '21:05'); HB.setValue(S, 'h1', day(i), 20, { now }); RT.ticked(S, 'h1', day(i), now, now - 20 * 6e4); }
  assert.strictEqual(ask(S).to, 1245); const T = S0({ kind: 'timer', goal: 20 }); for (let i = -15; i <= 0; i++) { const now = ms(day(i), '21:05'); HB.setValue(T, 'h1', day(i), 20, { now }); RT.ticked(T, 'h1', day(i), now); } assert.strictEqual(ask(T), null);
});

/* ---------- food and care ---------- */
const F0 = times => { const S = LS.migrate({ days: {}, imports: [], sample: false }); S.foodDay = { mode: 'times', routines: [{ id: 'r', food: 'f', name: 'Shake', times, remind: true }] }; RT.note(S, day(-40)); return S; };
const drink = (S, i, at, slot, o) => { o = o || {}; const now = ms(day(i), o.now || at), e = LS.add(S, 'food', { name: 'Shake' }, { at: day(i) + 'T' + at, now }); if (slot) e.slot = 'r@' + slot; return RT.saw(S, e, o.own, now); };
const each = (S, f) => { for (let i = -15; i <= 0; i++) f(i); return S; };
t('a set food time can move, but keeps its order and half an hour, and the last never gets later', () => {
  const T = ['07:00', '09:00', '11:00', '13:00', '13:50']; let S = F0(T); each(S, i => drink(S, i, '09:27', '09:00')); let p = ask(S); assert.strictEqual(p.key, 'f:r@09:00'); assert.strictEqual(p.to, 565);
  S = F0(T); each(S, i => drink(S, i, '14:20', '13:50')); assert.strictEqual(ask(S), null, 'the last one stays');
  S = F0(T); each(S, i => drink(S, i, '13:28', '13:00')); assert.strictEqual(ask(S), null, 'too close to the last one');
  S = F0(T); each(S, i => drink(S, i, '13:22', '13:50')); assert.strictEqual(ask(S), null, 'too close to the one before');
});
t('a tap once the next one is due is catching up; a typed time counts, even in a batch', () => {
  let S = F0(['09:00', '10:00']); each(S, i => drink(S, i, '10:05', '09:00')); assert.strictEqual(ask(S), null);
  S = F0(['09:00', '12:00']); each(S, i => { drink(S, i, '09:40', '09:00', { own: true, now: '13:00' }); drink(S, i, '13:01', '12:00'); }); assert.strictEqual(ask(S).to, 580);
  S = F0(['09:00', '12:00']); each(S, i => { drink(S, i, '09:40', '09:00', { now: '13:00' }); }); assert.strictEqual(ask(S), null, 'a time Lumen filled in is not one the person gave');
});
t('a time edited later replaces the tap; an edit of anything else keeps it', () => {
  const S = F0(['09:00']), e = drink(S, 0, '10:30', '09:00'), was = e.at; assert.strictEqual(e.did, day(0) + 'T10:30');
  LS.update(S, e.id, { qty: 2 }); RT.edited(S, e, was, ms(day(0), '11:00')); assert.strictEqual(e.did, day(0) + 'T10:30'); assert.ok(!e.typed);
  LS.update(S, e.id, { at: day(0) + 'T09:35' }); RT.edited(S, e, was, ms(day(0), '11:00')); assert.strictEqual(e.did, day(0) + 'T09:35'); assert.strictEqual(e.typed, true);
  LS.remove(S, e.id); assert.ok(!e.did, 'taking it back forgets it');
});
t('care routines learn too, and an unclear day is skipped', () => {
  const S = LS.migrate({ days: {}, imports: [], sample: false }); CR.setRemind(S, 'evening', 1260); RT.note(S, day(-40));
  each(S, i => { const now = ms(day(i), '21:35'); RT.saw(S, LS.add(S, 'skin', { routine: 'evening' }, { now }), false, now); }); const p = ask(S); assert.strictEqual(p.to, 1295);
  assert.ok(RT.answer(S, p, true, TODAY)); assert.strictEqual(CR.remindTimes(S).evening, 1295);
});

/* ---------- the answer ---------- */
t('nothing moves until the person says so; moving can be undone', () => {
  const S = run(S0(), 16, 1241), p = ask(S), get = () => HB.findItem(S, 'habit', 'h1').remind[0]; assert.strictEqual(get(), 1200);
  const u = JSON.parse(JSON.stringify(RT.answer(S, p, true, TODAY))); assert.strictEqual(get(), 1240); RT.note(S, TODAY); assert.strictEqual(ask(S, null, day(1)), null); RT.undo(S, u); assert.strictEqual(get(), 1200); assert.ok(ask(S));
});
t('a food time moves with today\'s log and skips, and back', () => {
  const S = F0(['09:00', '12:00']); each(S, i => drink(S, i, '09:40', '09:00')); const u = RT.answer(S, ask(S), true, TODAY), e = LS.forDay(S, TODAY)[0];
  assert.deepStrictEqual(S.foodDay.routines[0].times, ['09:40', '12:00']); assert.strictEqual(e.slot, 'r@09:40'); RT.undo(S, u); assert.deepStrictEqual(S.foodDay.routines[0].times, ['09:00', '12:00']); assert.strictEqual(e.slot, 'r@09:00');
});
t('keep moves nothing, waits two months and starts over; one a day at most', () => {
  const S = run(S0(), 16, 1241); RT.answer(S, ask(S), false, TODAY); assert.strictEqual(HB.findItem(S, 'habit', 'h1').remind[0], 1200);
  for (let i = 1; i <= 62; i++) tick(S, day(i), '20:43'); assert.strictEqual(ask(S, null, day(59)), null); assert.ok(ask(S, null, day(62)));
  const T = run(S0(), 16, 1241); T.remLearn.last = TODAY; assert.strictEqual(ask(T), null); T.remLearn.last = day(-1); assert.ok(ask(T));
});
t('a reminder the person moves starts over', () => { const S = run(S0(), 16, 1241); LS.saveItem(S, 'habit', { id: 'h1', remind: [1290] }); assert.ok(RT.note(S, TODAY)); assert.strictEqual(ask(S), null); assert.ok(!RT.note(S, TODAY)); });
t('no reminders: nothing is kept', () => { const S = LS.migrate({ days: {}, imports: [], sample: false }); assert.strictEqual(RT.note(S, TODAY), false); assert.ok(!('remLearn' in S)); });
console.log(n + ' reminder time checks passed');

// The gym plan's rules, on made-up lifters. Run: node test/gymplan.test.js
'use strict';
const assert = require('assert'), G = require('../assets/web/js/gymplan.js'), LS = require('../assets/web/js/store.js');
let n = 0; function t(name, f) { f(); n++; console.log('  ok ' + name); }
const LB = 0.45359237, step = 5 * LB, add = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10);
const D = '2026-12-07'; // a Monday
const sess = (day, reps, lb, feel, goal) => ({ day, sets: reps.map((r, i) => ({ reps: r, kg: lb * LB, goal: goal || r, feel: Array.isArray(feel) ? feel[i] : feel })) });
const next = (past, day, o) => { const p = G.next(past, Object.assign({ day, step }, o)); p.lb = p.sets.map(s => s.kg === undefined ? null : Math.round(s.kg / LB * 10) / 10); p.reps = p.sets.map(s => s.reps); return p; };

t('Monday, Wednesday and Friday lift, Tuesday and Thursday are easy', () => assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6].map(i => G.kind(add(D, i))), ['lift', 'easy', 'lift', 'easy', 'lift', 'free', 'free']));
t('the two sessions take turns, and a missed day skips neither', () => {
  const log = []; assert.strictEqual(G.which(log), 'A');
  log.push({ day: D, exercise: 'Shoulder press' }, { day: D, exercise: 'Leg press' }); assert.strictEqual(G.which(log), 'B');
  assert.deepStrictEqual(G.week(D, log, add(D, 4), d => d === D ? { str: 30 } : {}).map(x => x.s || '-'), ['A', '-', '-', '-', 'B', '-', 'A']);
  assert.deepStrictEqual(G.week(D, log, add(D, 1), d => d === D ? { str: 30 } : {}).map(x => x.s || '-'), ['A', '-', 'B', '-', 'A']);
  assert.deepStrictEqual(G.week(D, log, D, d => d === D ? { mod: 20 } : {}).slice(0, 5).map(x => x.kind + (x.done ? '!' : '')), ['lift', 'easy', 'lift', 'free', 'lift'], 'a walk in the morning counts as easy and leaves the lifting');
  assert.strictEqual(G.week(D, log, add(D, 1), d => d === D ? { mod: 20 } : {})[1].kind, 'lift', 'and a lifting day that went by with only a walk moves to the next day');
  log.push({ day: add(D, 2), exercise: 'seated row' }); assert.strictEqual(G.which(log), 'A');
  log.push({ day: add(D, 4), exercise: 'Seated row', del: true }); assert.strictEqual(G.which(log), 'A');
});
t('a session is told by its whole day, and a seated row can stand in for the lat pulldown', () => {
  assert.strictEqual(G.which(['Leg press', 'Seated row', 'Shoulder press'].map(exercise => ({ day: D, exercise }))), 'B');
  assert.deepStrictEqual(['A', 'B'].map(s => G.list(s, true).map(x => x.k).join()), ['leg,chest,row,shoulder,curl', 'leg,chest,row,ext']);
  assert.ok(G.list('A').some(x => x.k === 'lat'));
});
t('a best set of any reps counts as its weight for 8', () => {
  const F = require('../assets/web/js/fitness.js'), r = Math.round;
  assert.deepStrictEqual([F.eight(200, 8), r(F.eight(200, 12)), r(F.eight(200, 15)), r(F.eight(200, 5)), F.eight(200, 21), F.eight(0, 8)], [200, 221, 237, 184, null, null]);
});
t('a benchmark sets the first weight under the best, on a weight the stack has', () => {
  const p = next([], D, { best: 100 * LB }); assert.deepStrictEqual(p.lb, [85, 85]); assert.deepStrictEqual(p.reps, [10, 10]);
  assert.ok(next([], D, { best: 6 * LB }).lb[0] <= 6); assert.strictEqual(next([], D).lb[0], null);
});
t('easy goes up in weight, fine adds a rep, hard repeats, hard twice steps down', () => {
  assert.deepStrictEqual(next([sess(D, [10, 10], 100, 'ok')], add(D, 2)).reps, [11, 11]);
  assert.deepStrictEqual(next([sess(D, [10, 10], 100, ['easy', 'ok'])], add(D, 2)).lb, [105, 105]);
  assert.deepStrictEqual(next([sess(D, [10, 10], 100, 'easy')], add(D, 2)).lb, [110, 110]);
  const h = next([sess(D, [10, 10], 100, 'hard')], add(D, 2)); assert.deepStrictEqual([h.lb, h.reps], [[100, 100], [10, 10]]);
  assert.deepStrictEqual(next([sess(D, [10, 10], 100, 'hard'), sess(add(D, 2), [10, 10], 100, 'hard')], add(D, 4)).lb, [90, 90]);
  const top = next([sess(D, [12, 12], 100, 'ok')], add(D, 2)); assert.deepStrictEqual([top.lb, top.reps], [[105, 105], [8, 8]]);
});
t('missed reps never add, and twice in a row step down', () => {
  const a = sess(D, [7, 6], 100, 'ok', 10); assert.strictEqual(next([a], add(D, 2)).why, 'short');
  assert.deepStrictEqual(next([a], add(D, 2)).reps, [10, 10]);
  assert.strictEqual(next([a, sess(add(D, 2), [7, 6], 100, 'ok', 10)], add(D, 4)).say, 'down');
});
t('time off, a hurt exercise and a bad day all come back lighter, and one short day does not shrink the plan', () => {
  assert.deepStrictEqual(next([sess(D, [10, 10, 10], 100, 'easy')], add(D, 20)).lb, [90, 90]);
  assert.deepStrictEqual(next([sess(D, [10, 10, 10], 100, 'easy')], add(D, 40)).lb, [80, 80]);
  assert.strictEqual(next([Object.assign(sess(D, [10], 100, 'easy'), { hurt: true })], add(D, 2)).lb[0], 70);
  const c = next([sess(D, [10, 10, 10], 100, 'easy')], add(D, 2), { calm: 'sore' }); assert.deepStrictEqual(c.lb, [100, 100]);
  assert.strictEqual(next([sess(D, [10, 10, 10], 100, 'ok'), sess(add(D, 2), [10, 10], 100, 'ok')], add(D, 4)).sets.length, 3);
});
t('the same day never adds twice', () => assert.strictEqual(next([sess(D, [10, 10], 100, 'easy')], D).say, 'same'));
t('sets someone shaped themselves keep their shape', () => {
  const own = { day: D, effort: 6, sets: [{ reps: 10, kg: 60 * LB }, { reps: 10, kg: 80 * LB }, { reps: 8, kg: 100 * LB }] };
  assert.deepStrictEqual(next([own], add(D, 2)).lb, [65, 85, 105]);
  own.effort = 8; assert.deepStrictEqual([next([own], add(D, 2)).lb, next([own], add(D, 2)).reps], [[60, 80, 100], [11, 11, 9]]);
});
t('bodyweight only changes reps', () => { const p = next([{ day: D, effort: 6, sets: [{ reps: 8 }, { reps: 8 }] }], add(D, 2), { body: true }); assert.deepStrictEqual([p.reps, p.lb], [[10, 10], [null, null]]); });
t('a third set comes after four sessions, never after a hard one', () => {
  const L = [0, 2, 4, 7].map(i => sess(add(D, i), [10, 10], 100, 'ok')); assert.strictEqual(next(L, add(D, 9), { grow: true }).sets.length, 3);
  L[3] = sess(add(D, 7), [10, 10], 100, 'hard'); assert.strictEqual(next(L, add(D, 9), { grow: true }).sets.length, 2);
});
t('the next set answers the last one', () => {
  const cur = { reps: 10, kg: 100 * LB }, w = (f, r) => Math.round(G.adjust({ reps: r || 10, goal: 10, kg: 100 * LB, feel: f }, cur, step).kg / LB);
  assert.deepStrictEqual([w('easy'), w('ok'), w('hard'), w('ok', 6)], [105, 100, 95, 95]);
  assert.strictEqual(G.adjust({ reps: 10, feel: 'hard' }, { reps: 10 }, step).reps, 8);
});
t('easy days grow by 5 minutes after two good ones and stay between 15 and 45', () => {
  assert.strictEqual(G.easyMin([]), 20); assert.strictEqual(G.easyMin([{ min: 20 }]), 20); assert.strictEqual(G.easyMin([{ min: 20 }, { min: 20 }]), 25);
  assert.strictEqual(G.easyMin([{ min: 20, effort: 3 }]), 25); assert.strictEqual(G.easyMin([{ min: 30, effort: 9 }]), 25); assert.strictEqual(G.easyMin([{ min: 90 }, { min: 90 }]), 45); assert.strictEqual(G.easyMin([{ min: 40 }], true), 20);
  assert.strictEqual(G.easyMin([{ min: 35 }, { min: 35 }, { min: 10 }]), 35); assert.strictEqual(G.easyMin([{ min: 35 }, { min: 10 }, { min: 10 }]), 15); assert.strictEqual(G.easyMin([{ min: 30 }, { min: 15, effort: 9 }]), 15);
});
t('a thousand made-up lifters: weights settle near what each can do, no jump over two steps, nothing below one step', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, bad = [];
  for (let k = 0; k < 1000; k++) {
    const best = 30 + rnd() * 250, gain = rnd() * 0.012; let day = D, past = [], low = 0, seen = 0;
    for (let i = 0; i < 40; i++) {
      const p = next(past, day, { best: best * LB, grow: true }), can = best * Math.pow(1 + gain, i) * 1.267 * (0.95 + rnd() * 0.1), last = past[past.length - 1];
      let cur = p.sets[0]; const sets = [];
      p.sets.forEach((goal, j) => { const max = 30 * (can / (cur.kg / LB) - 1) - j, left = max - goal.reps, s = { reps: Math.max(1, Math.min(goal.reps, Math.floor(max))), goal: goal.reps, kg: cur.kg, feel: left > 4 ? 'easy' : left < 1 ? 'hard' : 'ok' }; sets.push(s); cur = G.adjust(s, p.sets[j + 1] || goal, step); });
      if (sets.some(s => !(s.kg >= step - 0.01) || !isFinite(s.kg))) bad.push('low');
      if (last && p.lb[0] > Math.max(...last.sets.map(s => s.kg / LB)) + 10.1) bad.push('jump');
      if (i > 20) { seen++; if (sets[0].reps < sets[0].goal * 0.7) low++; }
      past.push({ day, sets }); day = add(day, [2, 2, 3][i % 3]);
    }
    if (low / seen > 0.25) bad.push('too heavy for ' + Math.round(best));
  }
  assert.deepStrictEqual(bad.slice(0, 5), []);
});
t('the log keeps what a set was meant to be and how it felt', () => {
  const S = LS.migrate({ days: {} }), e = LS.add(S, 'strength', { exercise: 'Chest press', sets: [{ reps: 9, kg: 40, goal: 10, feel: 'hard' }, { reps: 9, goal: 'x', feel: 'meh' }] }, { at: D + 'T12:00' });
  assert.deepStrictEqual(e.sets, [{ reps: 9, kg: 40, goal: 10, feel: 'hard' }, { reps: 9 }]);
});
console.log(n + ' passed');

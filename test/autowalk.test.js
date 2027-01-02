/* Walks that log themselves (autowalk.js): once each, never next to an entry that is already there. */
'use strict';
const assert = require('assert');
const WK = require('../assets/web/js/autowalk.js'), LS = require('../assets/web/js/store.js'), HC = require('../assets/web/js/hc.js'), LG = require('../assets/web/js/longevity.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const D = '2026-12-10', Y = '2026-12-09';
const mv = (from, to, met, day = D) => ({ start: `${day}T${from}`, end: `${day}T${to}`, min: (Date.parse(`${day}T${to}Z`) - Date.parse(`${day}T${from}Z`)) / 60000, met: met || 4.4, kcal: 100 });
const make = (...moves) => LS.migrate({ days: { [D]: { moves } } });
const run = (S, day) => WK.run(S, LS, day || D);
const live = S => S.log.filter(e => !e.del);

t('a walk is logged as a walk, once', () => {
  const S = make(mv('10:00', '10:32'));
  assert.strictEqual(run(S).length, 1);
  const e = live(S)[0];
  assert.deepStrictEqual([e.type, e.activity, e.min, e.at, e.source], ['cardio', 'Walk', 32, D + 'T10:00', 'device']);
  assert.strictEqual(run(S).length, 0);
  assert.strictEqual(live(S).length, 1);
});
t('anything harder than a walk is left to the card', () => {
  const S = make(mv('10:00', '10:30', 8.5));
  assert.strictEqual(run(S).length, 0);
  assert.strictEqual(S.log.length, 0);
});
t('two walks with a short stop between them are both logged', () => {
  const S = make(mv('10:00', '10:20'), mv('10:26', '10:50'));
  assert.strictEqual(run(S).length, 2);
});
t('a walk still going grows with the next sync, until it is edited', () => {
  const S = make(mv('10:00', '10:15'));
  run(S);
  S.days[D].moves = [mv('10:00', '10:40')];
  assert.strictEqual(run(S).length, 0);
  assert.strictEqual(live(S)[0].min, 40);
  LS.update(S, live(S)[0].id, { min: 30 });
  S.days[D].moves = [mv('10:00', '10:50')];
  run(S);
  assert.deepStrictEqual(live(S).map(e => e.min), [30]);
});
t('a start that shifts by a minute is still the same walk', () => {
  const S = make(mv('10:00', '10:30'));
  run(S);
  S.days[D].moves = [mv('09:59', '10:30')];
  assert.strictEqual(run(S).length, 0);
  assert.strictEqual(live(S).length, 1);
});
t('a deleted walk stays deleted, also when it grows or shifts', () => {
  const S = make(mv('10:00', '10:30'));
  LS.remove(S, run(S)[0].id);
  S.days[D].moves = [mv('09:59', '10:45')];
  assert.strictEqual(run(S).length, 0);
  assert.strictEqual(live(S).length, 0);
});
t('a walk moved to another time is not logged again', () => {
  const S = make(mv('10:00', '10:30'));
  LS.update(S, run(S)[0].id, { at: D + 'T14:00' });
  assert.strictEqual(run(S).length, 0);
});
t('a walk already in the log is not doubled, however it got there', () => {
  for (const [type, f, at, src] of [['cardio', { activity: 'Walk', min: 31 }, 'T10:00', 'lumen'], ['cardio', { activity: 'Walk', min: 30 }, 'T10:32', 'lumen'],
    ['cardio', { activity: 'Walking', min: 30 }, 'T10:01', 'hc'], ['workout', { name: 'Workout', min: 30 }, 'T10:00', 'ring']]) {
    const S = make(mv('10:00', '10:32'));
    LS.add(S, type, f, { at: D + at, src });
    assert.strictEqual(run(S).length, 0, at + src);
  }
});
t('the automatic walk steps aside for one logged later, unless something was added to it', () => {
  const S = make(mv('10:00', '10:32'));
  run(S);
  LS.add(S, 'cardio', { activity: 'Walk', min: 35 }, { at: D + 'T10:00' });
  run(S);
  assert.deepStrictEqual(live(S).map(e => e.min), [35]);
  run(S);
  assert.strictEqual(live(S).length, 1);
  const T = make(mv('10:00', '10:32'));
  LS.update(T, run(T)[0].id, { note: 'With the dog' });
  LS.add(T, 'cardio', { activity: 'Walk', min: 35 }, { at: D + 'T10:00' });
  run(T);
  assert.strictEqual(live(T).length, 2);
});
t('Health Connect does not add the same walk again, nor what Lumen wrote there itself', () => {
  const S = make(mv('10:00', '10:32')), s = Date.UTC(2026, 11, 10, 17, 1), off = -7 * 3600;
  run(S);
  assert.strictEqual(HC.auto({ ex: [{ o: 'com.example.fit', type: 79, s, off, min: 30 }] }, S).entries.length, 0);
  LS.remove(S, live(S)[0].id);
  assert.strictEqual(HC.auto({ ex: [{ o: 'com.ev.lumen', type: 79, s, off, min: 30 }] }, S).entries.length, 0);
});
t('push-ups before or after a walk do not hide it; a lifting session is not a walk', () => {
  const sets = k => Array.from({ length: k }, () => ({ reps: 10 }));
  for (const at of ['T09:48', 'T10:33']) {
    const S = make(mv('10:00', '10:32'));
    LS.add(S, 'strength', { exercise: 'Push-up', mode: 'bodyweight', sets: sets(3) }, { at: D + at });
    assert.strictEqual(run(S).length, 1, at);
  }
  const S = make(mv('10:20', '10:32'));
  for (const x of ['Squat', 'Lunge', 'Row', 'Press']) LS.add(S, 'strength', { exercise: x, mode: 'bodyweight', sets: sets(4) }, { at: D + 'T10:00' });
  assert.strictEqual(run(S).length, 0);
});
t('a walk being timed in Lumen waits for its own entry', () => {
  const S = make(mv('10:00', '10:32'));
  S.workout = { kind: 'cardio', activity: 'Walk', t0: new Date(D + 'T10:00:00').getTime() };
  assert.strictEqual(run(S).length, 0);
});
t('it starts with yesterday, then catches up to 6 days back', () => {
  const S = make(mv('10:00', '10:32'));
  S.days[Y] = { moves: [mv('08:00', '08:20', 4, Y)] };
  S.days['2026-12-08'] = { moves: [mv('08:00', '08:20', 4, '2026-12-08')] };
  assert.deepStrictEqual(run(S).map(e => e.day), [Y, D]);
  S.days['2026-12-11'] = { moves: [mv('08:00', '08:20', 4, '2026-12-11')] };
  assert.deepStrictEqual(run(S, '2026-12-16').map(e => e.day), ['2026-12-11']);
});
t('one turned down before the update stays out, and sample data is left alone', () => {
  const S = make(mv('10:00', '10:32'));
  S.moveSeen = { ['ring-mv-' + D + 'T10:00']: 1 };
  assert.strictEqual(run(S).length, 0);
  const T = make(mv('10:00', '10:32'));
  T.sample = true;
  assert.strictEqual(run(T).length, 0);
});
t('it earns what the same walk earned when it was logged by tap: moderate minutes', () => {
  const S = make(mv('10:00', '10:32'));
  run(S);
  assert.deepStrictEqual(LG.train(live(S)), { mod: 32, vig: 0, str: 0 });
});
const ex = (type, from, to, o) => { const ms = h => Date.parse(`${D}T${h}:00-07:00`); return { o: o || 'com.example.fit', type, s: ms(from), off: -7 * 3600, min: (ms(to) - ms(from)) / 60000 }; };
const bring = (S, ...x) => { const L = HC.auto({ ex: x }, S).entries; L.forEach(e => LS.add(S, e.type, e.fields, { id: e.id, at: e.at, src: 'hc' })); run(S); return L.length; };
const say = S => live(S).map(e => (e.activity || e.name) + ' ' + e.min).sort();
t('a bike ride or a hike from another app replaces the walk the ring guessed', () => {
  for (const [type, name] of [[4, 'Biking 50'], [21, 'Hiking 50'], [45, 'Strength training 50']]) {
    const S = make(mv('10:02', '10:45', 5)); run(S);
    assert.strictEqual(bring(S, ex(type, '10:00', '10:50')), 1);
    assert.deepStrictEqual(say(S), [name]);
  }
  const S = make(mv('10:02', '10:30')); run(S); // the same walk: the ring's stays. A much longer one knew more of it.
  assert.strictEqual(bring(S, ex(53, '10:00', '10:32')), 0);
  assert.strictEqual(bring(S, ex(53, '10:00', '11:00')), 1); assert.deepStrictEqual(say(S), ['Walking 60']);
  const E = make(mv('10:02', '10:45')); LS.update(E, run(E)[0].id, { note: 'With the dog' }); // touched by hand: it stays
  assert.strictEqual(bring(E, ex(4, '10:00', '10:50')), 0);
});
t('a run first taken for a walk still comes in from another app', () => {
  const S = make(mv('10:00', '10:12', 5)); run(S); S.days[D].moves = [mv('10:00', '10:40', 9)]; run(S); assert.deepStrictEqual(say(S), []);
  assert.strictEqual(bring(S, ex(33, '10:00', '10:40')), 1);
});
t('a deleted walk does not come back as a walk', () => {
  const S = make(mv('10:00', '10:40')); LS.remove(S, run(S)[0].id);
  assert.strictEqual(bring(S, ex(53, '10:00', '10:40')), 0);
});
t('a long workout typed at its start leaves an earlier walk, and an earlier ride, alone', () => {
  const S = make(mv('06:49', '07:54'), mv('09:12', '10:20')); run(S);
  LS.add(S, 'cardio', { activity: 'Walk', min: 68 }, { at: D + 'T09:12' }); run(S);
  assert.deepStrictEqual(say(S), ['Walk 65', 'Walk 68']);
  const T = make(mv('08:37', '08:52', 5), mv('09:48', '11:07', 5)); run(T); bring(T, ex(4, '08:37', '08:52'));
  LS.add(T, 'cardio', { activity: 'Hike', min: 79 }, { at: D + 'T09:48' }); WK.settle(T, LS, D); run(T);
  assert.deepStrictEqual(say(T), ['Biking 15', 'Hike 79']);
});
t('a walk that stepped aside comes back when the ring later shows it was another one', () => {
  const S = make(mv('06:07', '06:35')); run(S);
  LS.add(S, 'cardio', { activity: 'Hike', min: 64 }, { at: D + 'T07:00' }); run(S); assert.deepStrictEqual(say(S), ['Hike 64']);
  S.days[D].moves.push(mv('07:00', '08:04')); run(S); assert.deepStrictEqual(say(S), ['Hike 64', 'Walk 28']);
  LS.remove(S, live(S).filter(e => e.activity === 'Hike')[0].id); run(S); run(S); assert.deepStrictEqual(say(S).length, 2); // the hike itself is now the ring's to log
});
console.log(n + ' automatic walk checks passed');

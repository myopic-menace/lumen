// Lumen quizzes, daily floor and breathing tests (Node). Run: node test/quiz.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const QZ = require('../assets/web/js/quiz.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh() { return LS.migrate({ days: {} }); }
const at = (h, m) => new Date(2026, 11, 12, h, m || 0).getTime();

t('setup is due first, then morning and evening by the clock', () => {
  const S = fresh();
  assert.strictEqual(QZ.due(S, '2026-12-12', at(9)), 'setup');
  QZ.saveSetup(S, { goals: ['sleep', 'bogus'], floor: ['meal', 'walk'], wake: '06:30', bed: '22:00', remindMorning: true, remindEvening: false }, at(9));
  assert.deepStrictEqual(S.profile.goals, ['sleep']);
  assert.deepStrictEqual(S.profile.remind, { morning: true, evening: false });
  assert.strictEqual(QZ.due(S, '2026-12-12', at(5)), null);      // before wake-up minus an hour
  assert.strictEqual(QZ.due(S, '2026-12-12', at(5, 30)), 'morning');
  assert.strictEqual(QZ.due(S, '2026-12-12', at(13)), null);
  assert.strictEqual(QZ.due(S, '2026-12-12', at(20)), 'evening'); // 2 h before 22:00
  assert.strictEqual(QZ.due(S, '2026-12-12', new Date(2026, 11, 13, 1).getTime()), 'evening'); // after midnight, same Lumen day
});

t('morning quiz saves a check-in, gratitude and the gear, once', () => {
  const S = fresh();
  QZ.saveSetup(S, { floor: ['gratitude', 'checkin'] });
  QZ.saveMorning(S, { slept: 4, mood: 3, energy: 2, good: ['Coffee', '', 'Sun'], gear: 'mvd' }, '2026-12-12', '2026-12-12T07:10');
  const es = LS.forDay(S, '2026-12-12');
  const m = es.find(e => e.type === 'mood'), g = es.find(e => e.type === 'note');
  assert.strictEqual(m.sleepFeel, 4); assert.strictEqual(m.energy, 2);
  assert.strictEqual(g.kind, 'gratitude'); assert.strictEqual(g.text, '1. Coffee\n2. Sun');
  assert.strictEqual(QZ.gear(S, '2026-12-12'), 'mvd');
  assert.strictEqual(QZ.gear(S, '2026-12-13'), null);
  assert.strictEqual(QZ.due(S, '2026-12-12', at(8)), null);
  assert.ok(QZ.floor(S, '2026-12-12', false).every(x => x.done));
});

t('evening quiz saves people and sleep factors and remembers names', () => {
  const S = fresh();
  QZ.saveSetup(S, {});
  QZ.saveEvening(S, { people: ['Megan', ' megan ', 'Angie, Todd'], tags: ['Alcohol', 'made up'], line: '' }, '2026-12-12', '2026-12-12T21:00');
  const e = LS.forDay(S, '2026-12-12').find(x => x.type === 'note');
  assert.strictEqual(e.kind, 'evening'); assert.strictEqual(e.text, 'Evening check-in');
  assert.deepStrictEqual(e.tags, ['Alcohol']);
  assert.ok(e.people.indexOf('Angie') >= 0 && e.people.indexOf('Todd') >= 0);
  assert.ok(S.profile.people.indexOf('Angie') >= 0);
  QZ.saveEvening(S, { people: ['Sam'] }, '2026-12-13', '2026-12-13T21:00');
  assert.strictEqual(S.profile.people[0], 'Sam');
});

t('daily floor follows the log', () => {
  const S = fresh();
  QZ.saveSetup(S, { floor: ['meal', 'walk', 'breathe', 'habit'] });
  const d = '2026-12-12';
  assert.strictEqual(QZ.floor(S, d).filter(x => x.done).length, 0);
  LS.add(S, 'food', { name: 'Eggs' }, { at: d + 'T08:00' });
  LS.add(S, 'cardio', { activity: 'Walk', min: 12 }, { at: d + 'T09:00' });
  LS.add(S, 'breath', { pattern: 'box', min: 3 }, { at: d + 'T10:00' });
  const f = QZ.floor(S, d);
  assert.deepStrictEqual(f.map(x => x.k), ['meal', 'walk', 'breathe'], 'a floor item from before 0.146 is left out');
  assert.ok(f.every(x => x.done));
});

t('breathing phases: timing and circle size', () => {
  let p = QZ.phaseAt('box', 0);
  assert.strictEqual(p.label, 'Breathe in'); assert.strictEqual(p.left, 4); assert.strictEqual(p.size, 0.55);
  p = QZ.phaseAt('box', 6);
  assert.strictEqual(p.label, 'Hold'); assert.strictEqual(p.size, 1);
  p = QZ.phaseAt('box', 16.5);
  assert.strictEqual(p.label, 'Breathe in'); assert.strictEqual(p.cycles, 1);
  p = QZ.phaseAt('4-7-8', 15);
  assert.strictEqual(p.label, 'Breathe out'); assert.ok(p.size < 1 && p.size > 0.55);
  assert.strictEqual(QZ.cycle(QZ.pattern('slow')), 10.9);
  assert.strictEqual(QZ.pattern('nope').k, 'slow');
});

t('breath entries validate', () => {
  const S = fresh();
  assert.throws(() => LS.add(S, 'breath', { pattern: 'fast', min: 2 }));
  assert.throws(() => LS.add(S, 'breath', { pattern: 'box' }));
});

t('quiz reminders: after setup, skipping days already done', () => {
  const S = fresh();
  assert.strictEqual(QZ.reminders(S, at(9), 2).length, 0);
  QZ.saveSetup(S, { wake: '07:00', bed: '22:30', remindMorning: true, remindEvening: true });
  const r = QZ.reminders(S, at(9), 2).filter(x => x.key[0] === 'q');
  assert.deepStrictEqual(r.map(x => x.key), ['q:e:2026-12-12', 'q:m:2026-12-13', 'q:e:2026-12-13']);
  assert.strictEqual(new Date(r[0].at).getHours(), 21);
  S.quizDone = { evening: '2026-12-12' };
  assert.strictEqual(QZ.reminders(S, at(9), 1).filter(x => x.key[0] === 'q').length, 0);
});

t('evening reminders open the review and use the previous evening for a midnight bedtime', () => {
  const S=fresh(), day='2026-12-12';
  QZ.saveSetup(S,{bed:'00:30',wake:'07:00',remindEvening:true,remindMorning:true});
  const events=QZ.reminders(S,at(6),1);
  assert.equal(events.find(x=>x.act==='evening').at,at(23,30));
  assert.equal(events.find(x=>x.act==='morning').at,at(7,30));
  assert.equal(QZ.due(S,day,at(23,30)),'evening');
  S.dismissedQuiz={evening:day};
  assert.equal(QZ.due(S,day,at(23,31)),null);
  assert.ok(!QZ.reminders(S,at(6),1).some(x=>x.act==='evening'));
});

function nights(S, bed, wake, total, n) {
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(2026, 11, 12 - i, 12)).toISOString().slice(0, 10), y = new Date(Date.UTC(2026, 11, 11 - i, 12)).toISOString().slice(0, 10);
    S.days[d] = { bedStart: (bed >= '12' ? y : d) + 'T' + bed + ':00-07:00', bedEnd: d + 'T' + wake + ':00-07:00', total: total, efficiency: 90 };
  }
}

t('wind-down: from the ring nights, gently earlier when sleep runs short', () => {
  const S = fresh(); S.days = {};
  nights(S, '00:30', '06:30', 5.5 * 3600, 14);
  const w = QZ.windDown(S, '2026-12-12');
  assert.ok(w.on && w.fromRing && w.nights === 14);
  assert.strictEqual(w.bed, 24 * 60 + 30, 'after midnight counts as late'); assert.strictEqual(w.wake, 6 * 60 + 30);
  assert.strictEqual(w.need, 7 * 3600, 'short nights: need is at least 7 hours');
  assert.strictEqual(w.target, 23 * 60 + 30, 'no more than an hour earlier than usual');
  assert.strictEqual(w.at, 22 * 60 + 45); assert.ok(w.short);
  const r = QZ.reminders(S, at(9), 2).filter(x => x.key[0] === 'w');
  assert.deepStrictEqual(r.map(x => x.key), ['w:2026-12-12', 'w:2026-12-13']);
  assert.strictEqual(new Date(r[0].at).getHours(), 22); assert.strictEqual(new Date(r[0].at).getMinutes(), 45);
  assert.strictEqual(r[0].act, 'breathe');
  assert.ok(/Bed by 11:30 PM gives you about 7h 00m before 6:30 AM/.test(r[0].text), r[0].text);
});

t('wind-down: enough sleep keeps the usual bedtime; it can be turned off or retimed', () => {
  const S = fresh(); S.days = {};
  nights(S, '22:00', '07:00', 8 * 3600, 10);
  let w = QZ.windDown(S, '2026-12-12');
  assert.strictEqual(w.target, 22 * 60); assert.strictEqual(w.need, 8 * 3600); assert.ok(!w.short);
  QZ.profile(S).wind = { own: 60 };
  assert.strictEqual(QZ.windDown(S).at, 21 * 60);
  QZ.profile(S).wind = { on: false };
  assert.strictEqual(QZ.windDown(S).on, false);
  assert.strictEqual(QZ.reminders(S, at(9), 2).filter(x => x.key[0] === 'w').length, 0);
});

t('wind-down: without ring nights it waits for setup, then uses the setup times', () => {
  const S = fresh(); S.days = {};
  assert.strictEqual(QZ.windDown(S).on, false);
  QZ.saveSetup(S, { wake: '07:00', bed: '23:00' });
  const w = QZ.windDown(S);
  assert.ok(w.on && !w.fromRing); assert.strictEqual(w.bed, 23 * 60); assert.strictEqual(w.target, 22 * 60 + 7);
});

t('0.101.1: the gratitude journal opens the morning, and editing the morning edits the same entry', () => {
  const S = fresh(), day = '2026-12-12', at = day + 'T07:10';
  const notes = () => LS.forDay(S, day).filter(e => e.type === 'note' && e.kind === 'gratitude');
  QZ.saveMorning(S, { good: ['Coffee', 'Sun', ''] }, day, at);
  assert.equal(notes().length, 1, 'good things alone make a morning'); assert.equal(S.quizDone.morning, day);
  const n = QZ.morningNote(S, day, null), mod = n.mod;
  assert.deepEqual(QZ.goodLines(n.text), ['Coffee', 'Sun']);
  QZ.saveMorning(S, { goodId: n.id, goodWas: ['Coffee', 'Sun'], good: ['Coffee', 'Sun', ''], slept: 4 }, day, at);
  assert.equal(notes()[0].mod, mod, 'untouched lines leave the entry alone');
  QZ.saveMorning(S, { goodId: n.id, goodWas: ['Coffee', 'Sun'], good: ['Coffee', 'A kind word', ''] }, day, at);
  assert.equal(notes().length, 1); assert.equal(notes()[0].text, '1. Coffee\n2. A kind word');
  QZ.saveMorning(S, { goodId: n.id, goodWas: ['Coffee', 'A kind word'], good: ['', '', ''] }, day, at);
  assert.equal(notes().length, 0, 'clearing every line removes the entry');
  LS.add(S, 'note', { kind: 'gratitude', text: 'From Log' }, { at: day + 'T12:00' });
  assert.equal(QZ.morningNote(S, day, { at }), null, 'a gratitude note from Log is not the morning entry');
  LS.add(S, 'note', { kind: 'gratitude', text: '1. Old' }, { at });
  assert.equal(QZ.morningNote(S, day, { at }).text, '1. Old', 'one saved before 0.101.1 is found by its time');
  assert.deepEqual(QZ.goodLines('1. a\n2. b\n3. c\n4. d'), ['a', 'b', 'c; d'], 'a longer entry loses nothing');
});

t('0.104: a good thing from before is shown again, older than two days when there is one', () => {
  const S = fresh(), add = (d, text) => LS.add(S, 'note', { kind: 'gratitude', text }, { at: d + 'T07:00' });
  assert.strictEqual(QZ.pastGood(S, '2026-12-12'), null);
  add('2026-12-12', 'Today'); assert.strictEqual(QZ.pastGood(S, '2026-12-12'), null);
  add('2026-12-11', '1. Yesterday'); assert.strictEqual(QZ.pastGood(S, '2026-12-12').text, 'Yesterday');
  add('2026-12-05', '1. Snow\n2. Coffee');
  const p = QZ.pastGood(S, '2026-12-12');
  assert.ok(['Snow', 'Coffee'].includes(p.text) && p.day === '2026-12-05'); assert.deepStrictEqual(QZ.pastGood(S, '2026-12-12'), p);
  assert.notStrictEqual(QZ.pastGood(S, '2026-12-13').text, undefined);
});

t('trouble sleeping and sore places are kept with the morning, and can be changed or cleared', () => {
  const S = fresh(), day = '2026-12-22', at = day + 'T07:30';
  QZ.saveMorning(S, { night: 'falling asleep', soreAt: ['legs', 'back'] }, day, at);
  const e = LS.forDay(S, day)[0];
  assert.deepEqual([e.night, e.soreAt, e.src], ['falling asleep', ['legs', 'back'], 'morning']);
  assert.deepEqual(LS.checkin(S, day).soreAt, ['legs', 'back']);
  assert.match(LS.files(S).find(f => f.name === 'lumen-mood.csv').text, /trouble_sleeping,sore_places\n.*falling asleep,"legs; back"/);
  QZ.saveMorning(S, { editId: e.id, soreAt: ['none'] }, day, at);
  const n = LS.forDay(S, day)[0];
  assert.equal(n.night, undefined); assert.deepEqual(n.soreAt, ['none']);
});
t('sore places steer training: that exercise eases back, and the next built-in split spares it', () => {
  const PR = require('../assets/web/js/progress.js'), MV = require('../assets/web/js/movement.js'), S = fresh(), day = '2026-12-22';
  const set = [{ reps: 8, kg: 60 }, { reps: 8, kg: 60 }, { reps: 8, kg: 60 }];
  for (const d of ['2026-12-15', '2026-12-18']) for (const x of ['Back squat', 'Bench press']) LS.add(S, 'strength', { exercise: x, mode: 'total', sets: set, effort: 6 }, { at: d + 'T17:00' });
  const act = x => PR.suggest(S, PR.keyOf({ type: 'strength', exercise: x, mode: 'total' }), { day });
  assert.equal(act('Back squat').action, 'progress');
  LS.add(S, 'mood', { soreAt: ['legs'] }, { at: day + 'T07:00' });
  const s = act('Back squat');
  assert.equal(s.action, 'ease'); assert.equal(s.plan.sets.length, 2); assert.match(s.why[0], /your legs are sore/); assert.equal(act('Bench press').action, 'progress');
  assert.equal(MV.nextSplit([], ['arms']), 'legs'); assert.equal(MV.nextSplit([], ['back']), 'push'); assert.equal(MV.nextSplit([], ['none']), 'push');
  assert.equal(MV.nextSplit([], ['back', 'legs', 'arms']), 'push', 'with everything sore the usual turn stands');
  assert.deepEqual([MV.uses({ exercise: 'Leg press' }), MV.uses({ exercise: 'Dumbbell curl' }), MV.uses({ activity: 'Walk' }), MV.uses({ activity: 'Running' }), MV.uses({ exercise: 'Superman' })], [['legs'], ['arms'], [], ['legs'], ['back']]);
  // Every built-in exercise is known to use something.
  for (const eq of ['weights', 'bodyweight']) for (const k of ['push', 'pull', 'legs', 'full']) for (const x of MV.PROGRAMS[eq][k]) assert.ok(MV.uses(x).length, x.exercise);
});
t('what helped or hurt: one tap answers them all, logged things count, and it can be taken back', () => {
  const S = fresh(), day = '2026-12-22', a = {};
  assert.deepEqual(QZ.helped(S, a, day), { 'Late caffeine': null, 'Sat most of the day': null, Walk: null, 'Time outside': null, 'Stressful day': null });
  QZ.setHelped(S, a, 'Walk', day);
  assert.deepEqual(a, { Walk: 'yes', 'Late caffeine': 'no', 'Sat most of the day': 'no', 'Time outside': 'no', 'Stressful day': 'no' });
  QZ.setHelped(S, a, 'Stressful day', day); assert.equal(a.Walk, 'yes'); assert.equal(a['Stressful day'], 'yes');
  QZ.setHelped(S, a, 'Stressful day', day); QZ.setHelped(S, a, 'Walk', day);
  assert.ok(Object.values(QZ.helped(S, a, day)).every(v => v === null), 'taking back the last pick is no answer, not "none"');
  QZ.setHelped(S, a, 'none', day); assert.ok(Object.values(QZ.helped(S, a, day)).every(v => v === 'no'));
  // A logged walk and an afternoon coffee are already lit, and stay yes when something else is tapped.
  LS.add(S, 'cardio', { activity: 'Evening walk', min: 20 }, { at: day + 'T17:00' }); LS.add(S, 'caffeine', { mg: 80 }, { at: day + 'T15:00' });
  const b = {}; assert.equal(QZ.helped(S, b, day).Walk, 'yes'); assert.equal(QZ.helped(S, b, day)['Late caffeine'], 'yes');
  QZ.setHelped(S, b, 'Stressful day', day);
  QZ.saveEvening(S, { answers: b }, day, day + 'T21:00');
  const tag = k => (LS.dayTag(S, day, k) || {}).status;
  assert.deepEqual(['late caffeine', 'walk', 'stressful day', 'sat most of the day'].map(tag), ['yes', 'yes', 'yes', 'no']);
  // A run outside with GPS, or sunlight logged, lights up time outside. A walk alone could have been on a treadmill.
  const O = fresh(); LS.add(O, 'cardio', { activity: 'Walk', min: 20 }, { at: day + 'T12:00' }); assert.equal(QZ.helped(O, {}, day)['Time outside'], null);
  LS.add(O, 'cardio', { activity: 'Run', min: 20, out: true }, { at: day + 'T13:00' }); assert.equal(QZ.helped(O, {}, day)['Time outside'], 'yes');
  // A tag with its own standing answer is not overruled by a tap on another one.
  const R = fresh(), c = {}; LS.setTagRule(R, 'Walk', 'recurring', '2026-12-01');
  QZ.setHelped(R, c, 'Stressful day', day); assert.equal(c.Walk, undefined); assert.equal(QZ.helped(R, c, day).Walk, 'yes');
});

console.log('\n' + n + ' quiz tests passed');

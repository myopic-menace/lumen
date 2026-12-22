/* 0.117 Late starts (dayshift.js) and meals planned ahead (mealplan.js), alone and through the set times. Synthetic data only. */
'use strict';
var assert = require('assert');
var LD = require('../assets/web/js/dayshift.js'), MP = require('../assets/web/js/mealplan.js'), FD = require('../assets/web/js/foodday.js'),
  HB = require('../assets/web/js/habits.js'), QZ = require('../assets/web/js/quiz.js'), CR = require('../assets/web/js/care.js'), AH = require('../assets/web/js/autohabit.js');
var D = '2027-03-03', n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function day(i) { return '2027-0' + (i < 1 ? '2-' + (28 + i) : '3-0' + i); }
function state(wake, more) {
  var S = { days: {}, log: [], items: { food: [{ id: 'f', name: 'Shake', kcal: 400 }], habit: [] }, wakeAnchor: 400,
    foodDay: { mode: 'times', routines: [{ id: 'r', food: 'f', name: 'Shake', times: ['07:00', '09:00', '11:00', '13:00', '13:50'], remind: true }] } };
  if (wake) S.days[D] = { bedStart: '2027-03-02T22:30', bedEnd: D + 'T' + wake };
  return Object.assign(S, more || {});
}
function had(at, x) { return Object.assign({ id: 'e' + at, type: 'food', name: 'Shake', kcal: 400, day: D, at: D + 'T' + at }, x || {}); }
function left(S, es, now) { return FD.slots(S, D, es || [], D + 'T' + (now || '06:00')).filter(function (s) { return s.state !== 'covered'; }).map(function (s) { return s.time; }).join(' '); }

t('a late wake-up shifts the day, rounded to 15 minutes; under 45 minutes it does not', function () {
  assert.strictEqual(LD.shiftOn(state('06:40'), D), 0); assert.strictEqual(LD.shiftOn(state('07:20'), D), 0);
  assert.strictEqual(LD.shiftOn(state('07:30'), D), 45); assert.strictEqual(LD.shiftOn(state('08:40'), D), 120);
  assert.strictEqual(LD.shiftOn(state(), D), 0); assert.strictEqual(LD.shiftOn(state('16:00'), D), 0);
});
t('without an anchor the two weeks before that day say what is usual, so past days keep their answer', function () {
  var S = state('08:40', { wakeAnchor: 0 }); assert.strictEqual(LD.shiftOn(S, D), 0);
  [1, 2, -1, -2, 0].forEach(function (i) { S.days[day(i)] = { bedEnd: day(i) + 'T06:40' }; });
  assert.strictEqual(LD.shiftOn(S, D), 120);
  S.days['2027-03-04'] = { bedEnd: '2027-03-04T09:40' }; assert.strictEqual(LD.shiftOn(S, D), 120);
});
t('usual times come back for that day when asked', function () {
  var S = state('08:40'); LD.setOff(S, D, true); assert.strictEqual(LD.shiftOn(S, D), 0); assert.ok(LD.late(S, D));
  LD.setOff(S, D, false); assert.strictEqual(LD.shiftOn(S, D), 120);
});
t('set times move, end by the usual last one, and what does not fit drops without stacking', function () {
  assert.strictEqual(left(state('06:40')), '07:00 09:00 11:00 13:00 13:50');
  assert.strictEqual(left(state('07:30')), '07:45 09:45 11:45 13:45');
  assert.strictEqual(left(state('08:40')), '09:00 11:00 13:00 13:50');
  assert.strictEqual(left(state('10:40')), '11:00 13:00 13:50');
  assert.strictEqual(left(state('14:10')), '');
  for (var w = 400; w < 900; w += 5) {
    var S = state(('0' + Math.floor(w / 60)).slice(-2) + ':' + ('0' + w % 60).slice(-2)), l = FD.slots(S, D, [], D + 'T06:00');
    l.forEach(function (s, i) { assert.ok(s.min <= 830); if (i) assert.ok(s.min - l[i - 1].min >= 50, w + ' stacks'); });
  }
});
t('a moved time keeps its key, so a log, a skip or a tap on it still counts', function () {
  var S = state('08:40'), l = FD.slots(S, D, [had('09:05', { slot: 'r@07:00' })], D + 'T09:10');
  assert.strictEqual(l[0].key, 'r@07:00'); assert.strictEqual(l[0].state, 'done'); assert.strictEqual(l[0].name, '9:00 Shake');
  assert.strictEqual(FD.slots(S, D, [had('14:30', { slot: 'r@13:00' })], D + 'T14:40').filter(function (s) { return s.entry; }).length, 1);
});
t('a food had once a day moves only when it was slept through', function () {
  var S = state('08:40'); S.foodDay.routines[0].times = ['08:00']; assert.strictEqual(left(S), '10:00');
  S.foodDay.routines[0].times = ['12:00']; assert.strictEqual(left(S), '12:00');
});
t('food reminders move with the times, and only that day', function () {
  var S = state('08:40'), now = new Date(2027, 2, 3, 8, 45).getTime();
  var r = FD.reminders(S, now, 2, function () { return []; }, D), at = function (x) { var d = new Date(x.at); return d.getDate() + ' ' + x.title; };
  assert.deepStrictEqual(r.map(at), ['3 9:00 Shake', '3 11:00 Shake', '3 1:00 Shake', '3 1:50 Shake', '4 7:00 Shake', '4 9:00 Shake', '4 11:00 Shake', '4 1:00 Shake', '4 1:50 Shake']);
});
t('habits, skincare and the morning check-in move; the evening and to-dos stay', function () {
  var S = state('08:40'), now = new Date(2027, 2, 3, 8, 45).getTime(), hm = function (x) { var d = new Date(x.at); return d.getHours() * 60 + d.getMinutes(); };
  assert.deepStrictEqual([420, 960, 1020, 1260, 60].map(function (m) { return LD.move(S, D, m); }), [540, 1020, 1020, 1260, 60]);
  S.items.habit = [{ id: 'h', name: 'Stretch', kind: 'check', target: 1, sched: 'daily', created: '2027-01-01', remind: [600, 1260] }];
  S.items.todo = [{ id: 'd', name: 'Call', due: D, time: 600, remind: true }];
  var r = HB.reminders(S, now, 1), g = function (k) { return r.filter(function (x) { return x.key.indexOf(k) === 0; }).map(hm); };
  assert.deepStrictEqual(g('h:'), [720, 1260]); assert.deepStrictEqual(g('t:'), [600]);
  S.care = { remind: { morning: 450, evening: 1290 } };
  assert.deepStrictEqual(CR.reminders(S, now, 1, function () { return []; }).map(hm), [570, 1290]);
  S.profile = { setupAt: '2027-01-01T08:00', wake: '06:40', bed: '22:30', remind: { morning: true } }; S.quizDone = { setup: '2027-01-01' };
  var q = QZ.reminders(S, now, 1).filter(function (x) { return x.key === 'q:m:' + D; }); assert.ok(QZ.setupDone(S)); assert.deepStrictEqual(q.map(hm), [550]);
});

t('reads a planned meal from plain words', function () {
  var p = function (q, now) { var x = MP.parse(q, now === undefined ? 600 : now); return x && [x.name, x.at, x.add, x.kcal].join('|'); };
  assert.strictEqual(p('dinner out at 6'), 'Dinner out|18:00|0|'); assert.strictEqual(p("I'm having dinner with Sam at 6:30 tonight"), 'Dinner with Sam|18:30|0|');
  assert.strictEqual(p('7:30 pm sushi, 900 calories'), 'Sushi|19:30|0|900'); assert.strictEqual(p('lunch at noon tomorrow'), 'Lunch|12:00|1|');
  assert.strictEqual(p('dinner at 18:00 for 1,200 kcal'), 'Dinner|18:00|0|1200'); assert.strictEqual(p('burgers at 1'), 'Burgers|13:00|0|');
  assert.strictEqual(p('breakfast out at 9 tomorrow'), 'Breakfast out|09:00|1|');
  ['had oatmeal at 8', 'oatmeal', 'dinner', '2 eggs', '500 calories', 'dinner at 6', 'breakfast at 8', 'at 6'].forEach(function (q) { assert.strictEqual(p(q, 1100), null, q); });
});
t('calories to save come from your own meals around that time, else 700', function () {
  assert.strictEqual(MP.usual([], '18:00'), 700);
  assert.strictEqual(MP.usual([{ min: 1080, kcal: 910 }, { min: 1100, kcal: 1000 }, { min: 1000, kcal: 640 }, { min: 480, kcal: 300 }], '18:00'), 900);
});
function dinner(kcal, at) { return { mealPlan: { '2027-03-03': [{ id: 'p', name: 'Dinner out', at: at || '18:00', kcal: kcal }] } }; }
t('a planned dinner closes as many times as it covers and leaves the rest spread out', function () {
  assert.strictEqual(left(state('06:40', dinner(150))), '07:00 09:00 11:00 13:00 13:50');
  assert.strictEqual(left(state('06:40', dinner(400))), '07:00 09:00 11:00 13:50');
  assert.strictEqual(left(state('06:40', dinner(800))), '07:00 11:00 13:50');
  assert.strictEqual(left(state('06:40', dinner(1200))), '07:00 13:50');
  assert.strictEqual(left(state('06:40', dinner(5000))), '');
});
t('what is already drunk stays, and a time that went by unlogged makes room first', function () {
  var es = [had('07:00'), had('11:00')], l = FD.slots(state('06:40', dinner(800)), D, es, D + 'T11:30');
  assert.deepStrictEqual(l.map(function (s) { return s.state; }), ['done', 'covered', 'done', 'covered', 'later']); assert.strictEqual(l[1].plan, 'Dinner out');
  assert.strictEqual(left(state('06:40', dinner(700)), [had('07:00'), had('09:00'), had('11:00'), had('13:00'), had('13:50')], '14:00').split(' ').length, 5);
});
t('a skip or a late start already freed calories, so the dinner takes fewer times', function () {
  assert.strictEqual(left(state('08:40', dinner(800))), '09:00 11:00 13:50');
  var S = state('06:40', dinner(800)); FD.setSkip(S, D, 'r@07:00', true);
  assert.strictEqual(FD.slots(S, D, [], D + 'T06:00').filter(function (s) { return s.state === 'covered'; }).length, 1);
});
t('eating the dinner changes nothing it already made room for, and eating more is counted once', function () {
  var S = state('06:40', dinner(800)), es = [had('07:00'), had('11:00'), had('13:50')], d = had('18:20', { name: 'Tacos', kcal: 820 });
  assert.strictEqual(FD.planned(S, D, es.concat(d))[0].entries[0].name, 'Tacos');
  assert.deepStrictEqual(FD.slots(S, D, es.concat(d), D + 'T19:00').map(function (s) { return s.state; }), ['done', 'covered', 'done', 'covered', 'done']);
  assert.strictEqual(FD.planned(S, D, es)[0].entries.length, 0);
  var L = state('06:40', dinner(400, '12:00')), lunch = had('12:10', { name: 'Tacos', kcal: 420 });
  assert.strictEqual(left(L, [had('07:00'), had('09:00'), had('11:00'), lunch], '12:20'), '07:00 09:00 11:00 13:50');
});
t('reminders skip the times a planned meal closed, tomorrow too', function () {
  var S = state('06:40', dinner(400)), now = new Date(2027, 2, 2, 20, 0).getTime();
  var r = FD.reminders(S, now, 2, function () { return []; }, '2027-03-02');
  assert.deepStrictEqual(r.map(function (x) { return x.title; }), ['7:00 Shake', '9:00 Shake', '11:00 Shake', '1:50 Shake']);
});
t('a last-meal habit is never missed because of a planned meal', function () {
  var ctx = { today: '2027-03-05' }, x = { k: 'meal', n: 3 }, S = state('06:40'); S.log = [had('21:00', { name: 'Tacos' })];
  S.days['2027-03-04'] = { bedStart: '2027-03-03T22:30', bedEnd: '2027-03-04T06:40' };
  assert.strictEqual(AH.check(S, x, D, ctx), 'miss'); S.mealPlan = dinner(800).mealPlan; assert.strictEqual(AH.check(S, x, D, ctx), 'unknown');
});
t('plans are kept for two weeks of days', function () {
  var S = {}; for (var i = 10; i < 28; i++) MP.put(S, '2027-01-' + i, { id: 'a', name: 'X', at: '18:00', kcal: 500 });
  assert.strictEqual(Object.keys(S.mealPlan).length, 14); MP.drop(S, '2027-01-27', 'a'); assert.strictEqual(MP.list(S, '2027-01-27').length, 0);
});
console.log(n + ' day plan checks passed');

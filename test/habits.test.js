// Lumen habits and to-dos tests (Node). Run: node test/habits.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const HB = require('../assets/web/js/habits.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
function fresh() { return LS.migrate({ days: {} }); }
const T0 = new Date(2026, 11, 12, 15, 0).getTime(); // Sat Dec 12 2026, 3 PM local

t('a monthly to-do on the 31st stays on the last day, through finishing, undo and a date changed by hand', () => {
  const S = LS.migrate({ days: {} }), t = LS.saveItem(S, 'todo', { name: 'Pay rent', due: '2027-01-31', repeat: 'months', every: 1 });
  const due = () => S.items.todo.filter(x => x.id === t.id)[0].due;
  HB.finish(S, t.id, { day: '2027-01-31', now: Date.UTC(2027, 0, 31, 19) }); assert.strictEqual(due(), '2027-02-28');
  HB.finish(S, t.id, { day: '2027-02-28', now: Date.UTC(2027, 1, 28, 19) }); assert.strictEqual(due(), '2027-03-31');   // was the 28th for good
  HB.finish(S, t.id, { day: '2027-03-31', now: Date.UTC(2027, 2, 31, 19) }); assert.strictEqual(due(), '2027-04-30');
  HB.finish(S, t.id, { day: '2027-04-30', now: Date.UTC(2027, 3, 30, 19) }); assert.strictEqual(due(), '2027-05-31');
  HB.unfinish(S, t.id, { day: '2027-04-30', now: Date.UTC(2027, 3, 30, 20) }); assert.strictEqual(due(), '2027-04-30');
  HB.finish(S, t.id, { day: '2027-04-30', now: Date.UTC(2027, 3, 30, 21) }); assert.strictEqual(due(), '2027-05-31');
  LS.saveItem(S, 'todo', { id: t.id, due: '2027-05-10' });                                                                  // the person moves it to the 10th
  HB.finish(S, t.id, { day: '2027-05-10', now: Date.UTC(2027, 4, 10, 19) }); assert.strictEqual(due(), '2027-06-10');
  // An ordinary day of the month keeps nothing extra.
  const u = LS.saveItem(S, 'todo', { name: 'Water filter', due: '2027-01-15', repeat: 'months', every: 2 });
  HB.finish(S, u.id, { day: '2027-01-15', now: Date.UTC(2027, 0, 15, 19) });
  const U = S.items.todo.filter(x => x.id === u.id)[0];
  assert.strictEqual(U.due, '2027-03-15'); assert.strictEqual(U.dom, undefined);
  // Moved by hand to the 10th, finished, then taken back: it is the 10th that comes back, not the old 31st.
  HB.unfinish(S, t.id, { day: '2027-05-10', now: Date.UTC(2027, 4, 10, 20) }); assert.strictEqual(due(), '2027-05-10');
  HB.finish(S, t.id, { day: '2027-05-10', now: Date.UTC(2027, 4, 10, 21) }); assert.strictEqual(due(), '2027-06-10');
  assert.strictEqual(S.items.todo.filter(x => x.id === t.id)[0].dom, undefined);
});

t('dates: weekdays, weeks, months', () => {
  assert.strictEqual(HB.dow('2026-12-14'), 0); // Monday
  assert.strictEqual(HB.weekOf('2026-12-12', 'monday'), '2026-12-07');
  assert.strictEqual(HB.weekOf('2026-12-12', 'sunday'), '2026-12-06');
  assert.strictEqual(HB.addMonths('2026-01-31', 1), '2026-02-28');
  assert.strictEqual(HB.addMonths('2026-11-30', 3), '2027-02-28');
});

t('the day starts at 3 AM', () => {
  const S = fresh();
  assert.strictEqual(HB.today(S, new Date(2026, 11, 13, 1, 30).getTime()), '2026-12-12');
  assert.strictEqual(HB.today(S, new Date(2026, 11, 13, 3, 1).getTime()), '2026-12-13');
});

t('check habit: taps up to the daily target, then back to zero; streak skips today', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', { name: 'Water plants', perDay: 2, created: '2026-12-01' });
  ['2026-12-09', '2026-12-10', '2026-12-11'].forEach(d => { HB.tap(S, h.id, d); HB.tap(S, h.id, d); });
  assert.strictEqual(HB.streak(S, h, '2026-12-12'), 3); // today not done yet doesn't break it
  HB.tap(S, h.id, '2026-12-12');
  assert.strictEqual(HB.values(S, h.id)['2026-12-12'], 1);
  assert.strictEqual(HB.complete(HB.habit(h), 1), false);
  HB.tap(S, h.id, '2026-12-12');
  assert.strictEqual(HB.streak(S, h, '2026-12-12'), 4);
  HB.tap(S, h.id, '2026-12-12');
  assert.strictEqual(HB.values(S, h.id)['2026-12-12'], undefined);
});

t('weekday habit and skips do not break the streak', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', { name: 'Gym', sched: 'days', days: 1 | 4 | 16, created: '2026-11-30' }); // Mon, Wed, Fri
  ['2026-11-30', '2026-12-02', '2026-12-07', '2026-12-11'].forEach(d => HB.setValue(S, h.id, d, 1));
  HB.skip(S, h.id, '2026-12-09', true); // Wednesday off
  assert.strictEqual(HB.scheduled(HB.habit(h), '2026-12-12'), false);
  const run = () => HB.streak(S, HB.findItem(S, 'habit', h.id), '2026-12-12');
  assert.strictEqual(run(), 4); // Wed 9 was skipped and Fri 4 is blank: both are passed over
  HB.setNo(S, h.id, '2026-12-04', true);
  assert.strictEqual(run(), 2); // Fri 11 and Mon 7; Fri 4 is a no
  HB.setNo(S, h.id, '2026-12-09', true);
  assert.strictEqual(run(), 1); // a no replaces the skip
  assert.deepStrictEqual(HB.findItem(S, 'habit', h.id).skips, []);
});

t('amount habit steps toward its goal; weekly habits count weeks', () => {
  const S = fresh();
  const w = LS.saveItem(S, 'habit', { name: 'Water', kind: 'amount', goal: 8, unit: 'glasses', step: 2 });
  HB.tap(S, w.id, '2026-12-12'); HB.tap(S, w.id, '2026-12-12');
  assert.strictEqual(HB.values(S, w.id)['2026-12-12'], 4);
  const r = LS.saveItem(S, 'habit', { name: 'Run', sched: 'perWeek', perWeek: 2, created: '2026-11-23' });
  ['2026-11-24', '2026-11-26', '2026-12-01', '2026-12-04', '2026-12-08'].forEach(d => HB.setValue(S, r.id, d, 1));
  assert.strictEqual(HB.weekProgress(S, r, '2026-12-12'), 0.5);
  assert.strictEqual(HB.streak(S, r, '2026-12-12'), 2); // this week in progress, two full weeks before
  const k = LS.saveItem(S, 'habit', { name: 'Km', kind: 'amount', sched: 'weekTotal', goal: 20, created: '2026-12-07' });
  HB.setValue(S, k.id, '2026-12-08', 12);
  assert.strictEqual(HB.weekProgress(S, k, '2026-12-12'), 0.6);
});

t('a blank day pauses a streak, only a no breaks it, and ticking the day clears the no', () => {
  const S = fresh(), d = '2026-12-12', h = LS.saveItem(S, 'habit', { name: 'Stretch', created: '2026-12-01' }), it = () => HB.findItem(S, 'habit', h.id);
  ['2026-12-01', '2026-12-02', '2026-12-06', '2026-12-11'].forEach(x => HB.setValue(S, h.id, x, 1));
  assert.strictEqual(HB.streak(S, it(), d), 4); // eight blank days add nothing
  HB.setNo(S, h.id, d, true);
  assert.strictEqual(HB.streak(S, it(), d), 0); // a no counts today too
  assert.strictEqual(HB.reminders(S, new Date(2026, 11, 12, 9).getTime(), 1).length, 0);
  HB.setValue(S, h.id, d, 1);
  assert.deepStrictEqual(it().noes, []); assert.strictEqual(HB.streak(S, it(), d), 5);
  HB.setNo(S, h.id, '2026-12-04', true);
  assert.strictEqual(HB.streak(S, it(), d), 3); assert.strictEqual(HB.habitStats(S, it(), d, d, d).best, 3);
  HB.skip(S, h.id, '2026-12-04', true); // a skip replaces the no
  assert.deepStrictEqual(it().noes, []); assert.strictEqual(HB.streak(S, it(), d), 5);
  const w = LS.saveItem(S, 'habit', { name: 'Water', kind: 'amount', goal: 8, created: '2026-12-09' });
  HB.setValue(S, w.id, '2026-12-09', 8); HB.setValue(S, w.id, '2026-12-10', 3); HB.setValue(S, w.id, '2026-12-11', 8);
  assert.strictEqual(HB.streak(S, w, d), 2); // some but not enough isn't a no
});

t('a short week pauses a weekly streak until the noes rule the goal out', () => {
  const S = fresh(), d = '2026-12-12', h = LS.saveItem(S, 'habit', { name: 'Run', sched: 'perWeek', perWeek: 3, created: '2026-11-23' }), run = () => HB.streak(S, HB.findItem(S, 'habit', h.id), d);
  ['2026-11-23', '2026-11-24', '2026-11-25', '2026-12-01', '2026-12-07', '2026-12-08', '2026-12-09'].forEach(x => HB.setValue(S, h.id, x, 1));
  assert.strictEqual(run(), 2); // the week of Nov 30 has one run and blank days
  ['2026-11-30', '2026-12-02', '2026-12-03', '2026-12-04'].forEach(x => HB.setNo(S, h.id, x, true));
  assert.strictEqual(run(), 2); // two blank days could still have made three
  HB.setNo(S, h.id, '2026-12-05', true);
  assert.strictEqual(run(), 1);
  const k = LS.saveItem(S, 'habit', { name: 'Km', kind: 'amount', sched: 'weekTotal', goal: 10, created: '2026-11-23' }), km = () => HB.streak(S, HB.findItem(S, 'habit', k.id), d);
  HB.setValue(S, k.id, '2026-11-24', 10); HB.setValue(S, k.id, '2026-12-01', 4); HB.setValue(S, k.id, '2026-12-08', 10);
  HB.setNo(S, k.id, '2026-12-02', true);
  assert.strictEqual(km(), 2);
  ['2026-11-30', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'].forEach(x => HB.setNo(S, k.id, x, true));
  assert.strictEqual(km(), 1);
});

t('avoid habit: a slip ends the streak', () => {
  const S = fresh();
  const a = LS.saveItem(S, 'habit', { name: 'Late snacks', avoid: true, created: '2026-12-05' });
  assert.strictEqual(HB.streak(S, a, '2026-12-12'), 8);
  HB.tap(S, a.id, '2026-12-10');
  assert.strictEqual(HB.streak(S, a, '2026-12-12'), 2);
});

t('repeating to-dos: intervals, weekdays, month days, last day of month', () => {
  assert.strictEqual(HB.nextDue({ repeat: 'days', every: 3, due: '2026-12-10' }, '2026-12-12'), '2026-12-13');
  assert.strictEqual(HB.nextDue({ repeat: 'days', every: 3, due: '2026-12-10', fromCompletion: true }, '2026-12-12'), '2026-12-15');
  assert.strictEqual(HB.nextDue({ repeat: 'weeks', every: 2, due: '2026-12-12' }, '2026-12-12'), '2026-12-26');
  assert.strictEqual(HB.nextDue({ repeat: 'months', every: 1, due: '2026-01-31' }, '2026-01-31'), '2026-02-28');
  assert.strictEqual(HB.nextDue({ repeat: 'weekdays', days: 1 | 16, due: '2026-12-14' }, '2026-12-14'), '2026-12-18'); // Mon, Fri
  assert.strictEqual(HB.nextDue({ repeat: 'monthDays', monthDays: [0], due: '2026-11-30' }, '2026-11-30'), '2026-12-31');
  assert.strictEqual(HB.nextDue({ repeat: 'monthDays', monthDays: [31], due: '2027-01-31' }, '2027-01-31'), '2027-02-28');
  assert.strictEqual(HB.nextDue({ repeat: 'quarter', due: '2026-10-01' }, '2026-10-01'), '2027-01-01');
  assert.strictEqual(HB.nextDue({ repeat: 'none' }, '2026-12-12'), null);
  // A monthly repeat on the 31st lands on the last day of a shorter month, then goes back to the 31st.
  assert.strictEqual(HB.nextDue({ repeat: 'months', every: 1, due: '2027-02-28', dom: 31, domDue: '2027-02-28' }, '2027-02-28'), '2027-03-31');
  assert.strictEqual(HB.nextDue({ repeat: 'months', every: 1, due: '2027-02-28', dom: 31, domDue: '2027-02-28' }, '2027-04-02'), '2027-04-30'); // two missed
  assert.strictEqual(HB.nextDue({ repeat: 'months', every: 1, due: '2027-02-28' }, '2027-02-28'), '2027-03-28');           // set on the 28th itself
  assert.strictEqual(HB.nextDue({ repeat: 'months', every: 1, due: '2027-02-15', dom: 31, domDue: '2027-02-28' }, '2027-02-15'), '2027-03-15'); // moved by hand since
  assert.strictEqual(HB.nextDue({ repeat: 'years', every: 1, due: '2029-02-28', dom: 29, domDue: '2029-02-28' }, '2029-02-28'), '2030-02-28');
  assert.strictEqual(HB.nextDue({ repeat: 'years', every: 1, due: '2031-02-28', dom: 29, domDue: '2031-02-28' }, '2031-02-28'), '2032-02-29');
});

t('finishing: one-off, repeat (with undo), side quest, checklist', () => {
  const S = fresh();
  const one = LS.saveItem(S, 'todo', { name: 'Return parcel', due: '2026-12-12' });
  HB.finish(S, one.id, { now: T0 });
  assert.strictEqual(HB.findItem(S, 'todo', one.id).done, true);
  const rep = LS.saveItem(S, 'todo', { name: 'Water plants', due: '2026-12-12', repeat: 'days', every: 2 });
  HB.finish(S, rep.id, { now: T0 });
  let r = HB.findItem(S, 'todo', rep.id);
  assert.strictEqual(r.due, '2026-12-14');
  assert.strictEqual(r.done, undefined);
  HB.unfinish(S, rep.id, { now: T0 });
  assert.strictEqual(HB.findItem(S, 'todo', rep.id).due, '2026-12-12');
  const q = LS.saveItem(S, 'todo', { name: 'One language lesson', quest: true });
  HB.finish(S, q.id, { now: T0 }); HB.finish(S, q.id, { now: T0 });
  assert.strictEqual(HB.findItem(S, 'todo', q.id).todayCount, 2);
  HB.unfinish(S, q.id, { now: T0 });
  assert.strictEqual(HB.findItem(S, 'todo', q.id).todayCount, 1);
  const L = LS.saveItem(S, 'list', { name: 'Groceries', type: 'checklist' });
  const g = LS.saveItem(S, 'todo', { name: 'Rice', list: L.id });
  HB.finish(S, g.id, { now: T0 });
  const v = HB.todosFor(S, '2026-12-12', T0);
  assert.deepStrictEqual(v.done.map(x => x.name).sort(), ['Return parcel', 'Rice']);
  assert.deepStrictEqual(v.anytime.map(x => x.name), ['One language lesson']);
  assert.deepStrictEqual(v.today.map(x => x.name), ['Water plants']);
  const logged = LS.ofType(S, 'todo').map(e => e.name);
  assert.deepStrictEqual(logged, ['Return parcel', 'One language lesson']); // checklist ticks aren't logged
});

t('reminders skip habits already done and include timed to-dos', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', { name: 'Stretch', remind: [20 * 60] });
  const h2 = LS.saveItem(S, 'habit', { name: 'Floss', remind: [21 * 60] });
  HB.setValue(S, h2.id, '2026-12-12', 1);
  LS.saveItem(S, 'todo', { name: 'Call the bank', due: '2026-12-14', time: 9 * 60, remind: true });
  LS.saveItem(S, 'todo', { name: 'No alert', due: '2026-12-14', time: 9 * 60 });
  const R = HB.reminders(S, T0, 3);
  assert.strictEqual(R[0].title, 'Stretch');
  assert.strictEqual(R[0].at, new Date(2026, 11, 12, 20, 0).getTime());
  assert.ok(!R.some(x => x.title === 'Floss' && x.key.indexOf('2026-12-12') > 0));
  assert.ok(R.some(x => x.title === 'Call the bank' && x.at === new Date(2026, 11, 14, 9, 0).getTime()));
  assert.ok(!R.some(x => x.title === 'No alert'));
  assert.ok(R.every((x, i) => i === 0 || R[i - 1].at <= x.at));
});

t('reminders reach four weeks ahead so a closed app keeps reminding', () => {
  const S = fresh();
  LS.saveItem(S, 'habit', { name: 'Stretch', remind: [20 * 60] });
  const R = HB.reminders(S, T0, 28);
  assert.strictEqual(R.length, 28);
  assert.strictEqual(R[27].at, new Date(2027, 0, 8, 20, 0).getTime());
});

t('day boundary and overnight reminders follow the wall clock across Denver DST', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Denver';
  try {
    const S = fresh();
    assert.strictEqual(HB.today(S, new Date(2026, 2, 8, 3, 15).getTime()), '2026-03-08');
    assert.strictEqual(HB.today(S, new Date(2026, 10, 1, 2, 45).getTime()), '2026-10-31');
    const h = LS.saveItem(S, 'habit', { name: 'Overnight reminder', created: '2026-10-31', remind: [150] });
    LS.saveItem(S, 'todo', { name: 'Overnight task', due: '2026-10-31', time: 150, remind: true });
    const r = HB.reminders(S, new Date(2026, 9, 31, 15).getTime(), 2);
    const want = new Date(2026, 10, 1, 2, 30).getTime();
    assert.strictEqual(r.find(x => x.key === 'h:' + h.id + ':2026-10-31:150')?.at, want);
    assert.strictEqual(r.find(x => x.title === 'Overnight task')?.at, want);
  } finally {
    if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
  }
});

t('the old Habits app import is gone', () => {
  assert.strictEqual(HB.importHabits, undefined);
  assert.strictEqual(HB.previewHabits, undefined);
});

t('habitsFor orders by time of day and reports streaks', () => {
  const S = fresh();
  LS.saveItem(S, 'habit', { id: 'h-read', name: 'Read', tod: 'evening', created: '2026-12-01' });
  LS.saveItem(S, 'habit', { id: 'h-st', name: 'Stretch', tod: 'morning', created: '2026-12-01' });
  HB.tap(S, 'h-st', '2026-12-10'); HB.tap(S, 'h-st', '2026-12-11');
  const list = HB.habitsFor(S, '2026-12-11');
  assert.strictEqual(list[0].h.name, 'Stretch'); // morning first
  assert.ok(list.every(x => typeof x.streak === 'number'));
});

t('widget rows for today and tomorrow, and taps made while closed', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', { name: 'Stretch' });
  const w = LS.saveItem(S, 'habit', { name: 'Water', kind: 'amount', goal: 8, step: 2, unit: 'glasses' });
  const td = LS.saveItem(S, 'todo', { name: 'Call the bank', due: '2026-12-12', time: 600 });
  LS.saveItem(S, 'todo', { name: 'Later', due: '2026-12-20' });
  const W = HB.widgetData(S, T0);
  assert.deepStrictEqual(Object.keys(W.days), ['2026-12-12', '2026-12-13']);
  assert.deepStrictEqual(W.days['2026-12-12'].habits.map(x => x.name), ['Stretch', 'Water']);
  assert.strictEqual(W.days['2026-12-12'].habits[1].step, 2);
  assert.deepStrictEqual(W.days['2026-12-12'].todos.map(x => x.name + '|' + x.sub), ['Call the bank|10:00 AM']);
  assert.deepStrictEqual(W.days['2026-12-13'].todos.map(x => x.sub), ['late · 10:00 AM']);
  const n2 = HB.applyActions(S, [
    { type: 'habitTap', id: h.id, day: '2026-12-12', ts: T0 }, { type: 'habitTap', id: w.id, day: '2026-12-12', ts: T0 },
    { type: 'todoFinish', id: td.id, day: '2026-12-12', ts: T0 }, { type: 'habitTap', id: 'gone', day: '2026-12-12' }, { type: 'bogus', id: 'x', day: '2026-12-12' }]);
  assert.strictEqual(n2, 3);
  assert.strictEqual(HB.values(S, w.id)['2026-12-12'], 2);
  assert.strictEqual(HB.findItem(S, 'todo', td.id).done, true);
  const W2 = HB.widgetData(S, T0);
  assert.strictEqual(W2.days['2026-12-12'].habits[0].done, true);
  assert.deepStrictEqual(W2.days['2026-12-12'].todos.map(x => x.done), [true]);
});

t('queued widget actions survive save/reload without toggling a habit twice', () => {
  let S = fresh();
  const h = LS.saveItem(S, 'habit', { name: 'Stretch' });
  const a = { actionId: 'one', type: 'habitTap', id: h.id, day: '2026-12-12', ts: T0 };
  HB.applyActions(S, [a]);
  assert.strictEqual(HB.values(S, h.id)[a.day], 1);
  S = LS.migrate(JSON.parse(JSON.stringify(S)));
  HB.applyActions(S, [a]);
  assert.strictEqual(HB.values(S, h.id)[a.day], 1);
  assert.deepStrictEqual(S.widgetApplied, ['one']);
  HB.applyActions(S, [{...a, actionId: 'two'}]);
  assert.strictEqual(HB.values(S, h.id)[a.day] || 0, 0);
  assert.deepStrictEqual(S.widgetApplied, ['one','two']);
});

t('recurring to-dos only complete the occurrence shown in a widget or reminder', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'todo', { name: 'Daily chore', due: '2026-12-12', repeat: 'days', every: 1 });
  const day = '2026-12-12', tomorrow = '2026-12-13';
  const W = HB.widgetData(S, T0);
  assert.strictEqual(W.days[day].todos[0].due, day);
  assert.strictEqual(W.days[day].todos[0].nextDue, tomorrow);
  const a = { actionId: 'one', type: 'todoFinish', id: h.id, day, occurrence: day, ts: T0 };
  HB.applyActions(S, [a, {...a, actionId: 'stale', day: tomorrow}]);
  assert.strictEqual(HB.findItem(S, 'todo', h.id).due, tomorrow);
  assert.strictEqual(HB.findItem(S, 'todo', h.id).doneCount, 1);
  HB.applyActions(S, [{...a, actionId: 'undo', type: 'todoUnfinish'}]);
  assert.strictEqual(HB.findItem(S, 'todo', h.id).due, day);
  HB.applyActions(S, [{...a, actionId: 'redo'}, {...a, actionId: 'next', day: tomorrow, occurrence: tomorrow}]);
  assert.strictEqual(HB.findItem(S, 'todo', h.id).due, '2026-12-14');
  assert.strictEqual(HB.findItem(S, 'todo', h.id).doneCount, 2);
});

t('a habit that came over with a fresh start keeps its old ticks as history but counts streaks from that day', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', { id: 'hb-w', name: 'Walk', created: '2026-11-01' });
  S.items.habit.find(x => x.id === h.id).fresh = '2026-12-12'; // set by the old import, still on the phone
  ['2026-12-01', '2026-12-02', '2026-12-11'].forEach(d => HB.tap(S, h.id, d));
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', h.id), '2026-12-12'), 0);
  assert.strictEqual(S.log.filter(e => e.type === 'habit').length, 3); // history kept
  HB.tap(S, h.id, '2026-12-12'); HB.tap(S, h.id, '2026-12-13');
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', h.id), '2026-12-13'), 2);
});

t('the dice: what is in the pool, what stays out, and a roll that changes', () => {
  const S = fresh(), d = '2026-12-12';
  const walk = LS.saveItem(S, 'habit', { name: 'Walk', created: '2026-12-01' });
  const read = LS.saveItem(S, 'habit', { name: 'Read', kind: 'timer', goal: 20, created: '2026-12-01' });
  const meds = LS.saveItem(S, 'habit', { name: 'Vitamins', remind: [480], created: '2026-12-01' });
  LS.saveItem(S, 'habit', { name: 'Phone in bed', avoid: true, created: '2026-12-01' });
  const done = LS.saveItem(S, 'habit', { name: 'Stretch', created: '2026-12-01' });
  HB.tap(S, done.id, d);
  const late = LS.saveItem(S, 'todo', { name: 'Renew registration', due: '2026-12-10' });
  LS.saveItem(S, 'todo', { name: 'Dentist', due: '2026-12-20' });
  const timed = LS.saveItem(S, 'todo', { name: 'Call at five', due: d, time: 1020 });
  const quest = LS.saveItem(S, 'todo', { name: 'Guitar', quest: true });
  const shop = LS.saveItem(S, 'list', { name: 'Groceries', type: 'checklist' });
  LS.saveItem(S, 'todo', { name: 'Milk', list: shop.id });
  const names = () => HB.dicePool(S, d, T0).map(p => p.name).sort();
  assert.deepStrictEqual(names(), ['Guitar', 'Renew registration', 'Walk']); // no timer, reminder, avoid, done, future, timed or checklist items
  assert.strictEqual(HB.dicePool(S, d, T0).find(p => p.name === 'Guitar').kind, 'quest');
  assert.strictEqual(HB.dicePool(S, d, T0).find(p => p.name === 'Renew registration').late, true);
  LS.saveItem(S, 'habit', { id: read.id, dice: 'in' }); LS.saveItem(S, 'todo', { id: timed.id, dice: 'in' }); LS.saveItem(S, 'habit', { id: walk.id, dice: 'out' });
  assert.deepStrictEqual(names(), ['Call at five', 'Guitar', 'Read', 'Renew registration']);
  LS.saveItem(S, 'habit', { id: walk.id, dice: '' }); // back to the default
  assert.ok(names().includes('Walk') && !names().includes('Vitamins'));
  HB.finish(S, late.id, { day: d, now: T0 });
  assert.ok(!names().includes('Renew registration'));
  HB.finish(S, quest.id, { day: d, now: T0 });
  assert.ok(names().includes('Guitar')); // a side quest can come up again
  LS.saveItem(S, 'todo', { id: timed.id, snooze: '2026-12-12T23:00' });
  assert.ok(!names().includes('Call at five')); // hidden for now
  const pool = HB.dicePool(S, d, T0), first = HB.rollDice(pool, '', null, () => 0);
  assert.strictEqual(first.id, pool[0].id);
  assert.notStrictEqual(HB.rollDice(pool, '', first, () => 0).id, first.id); // Roll again never repeats while there is a choice
  assert.strictEqual(HB.rollDice(pool, 'quest', null, () => 0.99).name, 'Guitar');
  assert.strictEqual(HB.rollDice([pool[0]], '', pool[0], () => 0.5).id, pool[0].id); // the only one left comes up again
  assert.strictEqual(HB.rollDice([], '', null), null);
  HB.settings(S).lowDays.push(d);
  assert.ok(HB.dicePool(S, d, T0).every(p => p.kind === 'habit' || p.flagged)); // a gentle day: only flagged to-dos
});

t('a habit\'s own page: day states, best streak and the 30-day share', () => {
  const S = fresh(), d = '2026-12-12';
  const h = LS.saveItem(S, 'habit', { name: 'Water', kind: 'amount', goal: 8, created: '2026-12-01' });
  ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].forEach(x => HB.setValue(S, h.id, x, 8));
  HB.setValue(S, h.id, '2026-12-05', 3); HB.skip(S, h.id, '2026-12-06', true); HB.setValue(S, h.id, d, 2);
  const st = HB.habitStats(S, h, d, '2026-11-30', '2026-12-13'), by = {};
  st.days.forEach(x => { by[x.day] = x.state; });
  assert.strictEqual(by['2026-11-30'], 'off'); // before it began
  assert.strictEqual(by['2026-12-03'], 'done'); assert.strictEqual(by['2026-12-04'], 'blank'); assert.strictEqual(by['2026-12-05'], 'part');
  assert.strictEqual(by['2026-12-06'], 'skip'); assert.strictEqual(by[d], 'open'); assert.strictEqual(by['2026-12-13'], 'future');
  assert.strictEqual(st.streak, 7); assert.strictEqual(st.best, 7); // blank, partial and skipped days are passed over
  assert.strictEqual(st.rate, 88); // 7 done of the 8 logged days; blank days, the skipped day and today don't count
  HB.setNo(S, h.id, '2026-12-04', true);
  const no = HB.habitStats(S, HB.findItem(S, 'habit', h.id), d, '2026-12-04', '2026-12-04');
  assert.strictEqual(no.days[0].state, 'miss'); assert.strictEqual(no.streak, 4); assert.strictEqual(no.best, 4); assert.strictEqual(no.rate, 78);
  const w = LS.saveItem(S, 'habit', { name: 'Gym', sched: 'perWeek', perWeek: 2, created: '2026-11-23' });
  ['2026-11-24', '2026-11-26', '2026-12-01', '2026-12-03', '2026-12-08'].forEach(x => HB.tap(S, w.id, x));
  const ws = HB.habitStats(S, w, d, '2026-12-07', '2026-12-13');
  assert.strictEqual(ws.weekly, true); assert.strictEqual(ws.rate, null); assert.strictEqual(ws.best, 2);
});

t('34.5 a to-do finished between midnight and 3 AM lands at the end of the day it belongs to', () => {
  const at = (h, m) => new Date(2026, 11, 13, h, m).getTime();
  const done = (now) => { const S = fresh(), x = LS.saveItem(S, 'todo', { name: 'Lock up', due: '2026-12-12' }); HB.finish(S, x.id, { now }); return S.log.filter(e => e.type === 'todo')[0]; };
  // 00:10 and 02:59 on the 13th are still the 12th's day; the entry sits at the end of the 12th, not at 00:10 on the 12th.
  assert.deepStrictEqual([done(at(0, 10)).day, done(at(0, 10)).at], ['2026-12-12', '2026-12-12T23:59']);
  assert.strictEqual(done(at(2, 59)).at, '2026-12-12T23:59');
  // From 03:00 the new day has started and the real time is kept.
  assert.strictEqual(done(at(3, 0)).at, '2026-12-13T03:00');
  assert.strictEqual(done(new Date(2026, 11, 12, 23, 58).getTime()).at, '2026-12-12T23:58');
});

t('0.49 quick add reads a date and time off the end only', () => {
  const q = (x) => HB.parseQuick(x, '2026-12-15'); // a Tuesday
  assert.deepStrictEqual(q('Call Sam tomorrow 5pm'), { name: 'Call Sam', due: '2026-12-16', time: 1020 });
  assert.deepStrictEqual(q('Call Sam at 5:30 p.m. tomorrow'), { name: 'Call Sam', due: '2026-12-16', time: 1050 });
  const hq = (x) => { const o = HB.parseHabit(x); return [o.name, o.tod, o.sched, o.days || o.perWeek || o.perDay || 0, o.remind.join()].join('|'); };
  assert.strictEqual(hq('Read 20 pages every evening'), 'Read 20 pages|evening|daily|0|');
  assert.strictEqual(hq('Gym every mon wed fri 6am'), 'Gym|morning|days|21|360');
  assert.strictEqual(hq('Strength 3 days a week'), 'Strength|anytime|perWeek|3|');
  assert.strictEqual(hq('Brush teeth twice a day'), 'Brush teeth|anytime|daily|2|');
  assert.strictEqual(hq('Every day'), 'Every day|anytime|daily|0|');
  // Repeats, and several weekdays without "every" left alone.
  assert.deepStrictEqual(q('Trash every friday'), { name: 'Trash', due: '2026-12-18', time: -1, repeat: 'weekdays', days: 16 });
  assert.deepStrictEqual(q('Gym every mon, wed and fri 6am'), { name: 'Gym', due: '2026-12-16', time: 360, repeat: 'weekdays', days: 21 });
  assert.deepStrictEqual(q('Inbox every weekday'), { name: 'Inbox', due: '2026-12-15', time: -1, repeat: 'weekdays', days: 31 });
  assert.deepStrictEqual(q('Water plants every day'), { name: 'Water plants', due: '2026-12-15', time: -1, repeat: 'days', every: 1 });
  assert.deepStrictEqual(q('Gym mon wed fri'), { name: 'Gym mon wed fri', due: '', time: -1 });
  assert.deepStrictEqual(q('Check every option'), { name: 'Check every option', due: '', time: -1 });
  assert.deepStrictEqual(q('Meet 17:30'), { name: 'Meet', due: '2026-12-15', time: 1050 });
  assert.deepStrictEqual(q('Water plants friday'), { name: 'Water plants', due: '2026-12-18', time: -1 });
  assert.strictEqual(q('Haircut tues').due, '2026-12-22'); // the same weekday means next week
  assert.strictEqual(q('Pay rent jan 3').due, '2027-01-03');
  assert.strictEqual(q('Dentist 12/20').due, '2026-12-20');
  assert.strictEqual(q('Mow in 3 days').due, '2026-12-18');
  assert.strictEqual(q('Plan trip next week').due, '2026-12-21');
  // Left alone: words in the middle, a short weekday with no "on", a bare number, and a to-do that is only a date.
  assert.deepStrictEqual(q('Buy sun hat'), { name: 'Buy sun hat', due: '', time: -1 });
  assert.strictEqual(q('Buy sun hat on sat').due, '2026-12-19');
  assert.deepStrictEqual(q('Take 5'), { name: 'Take 5', due: '', time: -1 });
  assert.deepStrictEqual(q('Friday'), { name: 'Friday', due: '', time: -1 });
  assert.strictEqual(q('Dentist 13/40').due, '');
});

t('0.49 a gentle day rests the non-essential habits without breaking their streaks', () => {
  const S = fresh();
  const a = LS.saveItem(S, 'habit', { name: 'Stretch', created: '2026-12-01' });
  const b = LS.saveItem(S, 'habit', { name: 'Meds', essential: true, created: '2026-12-01' });
  ['2026-12-09', '2026-12-10', '2026-12-12'].forEach(d => { HB.tap(S, a.id, d); HB.tap(S, b.id, d); });
  HB.setNo(S, a.id, '2026-12-11', true); HB.setNo(S, b.id, '2026-12-11', true);
  HB.setGentle(S, '2026-12-11', true);
  assert.strictEqual(HB.gentle(S, '2026-12-11'), true);
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', a.id), '2026-12-12'), 3); // the gentle day is passed over
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', b.id), '2026-12-12'), 1); // an essential habit still counted that day
  HB.setGentle(S, '2026-12-11', false);
  assert.strictEqual(HB.gentle(S, '2026-12-11'), false);
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', a.id), '2026-12-12'), 1);
});

t('0.49 notes on a habit, including the Habits app journal', () => {
  const S = fresh();
  const h = LS.saveItem(S, 'habit', { id: 'hb-7', name: 'Run', created: '2026-12-01' });
  HB.addHabitNote(S, h.id, '2026-12-10', 'Knee felt fine', { now: T0 });
  HB.addHabitNote(S, h.id, '2026-12-12', 'Short one', { now: T0 });
  LS.add(S, 'note', { kind: 'note', text: 'Old journal line' }, { id: 'hb-7-j-2026-11-30', at: '2026-11-30T21:00' });
  LS.add(S, 'note', { kind: 'note', text: 'Not about running' }, { at: '2026-12-12T09:00' });
  const ns = HB.habitNotes(S, h.id);
  assert.deepStrictEqual(ns.map(e => e.text), ['Short one', 'Knee felt fine', 'Old journal line']);
  assert.strictEqual(ns[0].at, '2026-12-12T15:00'); // today: the real time
  assert.strictEqual(ns[1].at, '2026-12-10T21:00'); // an earlier day: that evening
  assert.throws(() => HB.addHabitNote(S, h.id, '2026-12-12', '  '));
});

t('a repeat with no date starts on the first day it falls on', () => {
  // 2026-12-16 is a Wednesday. Weekday bits start on Monday.
  assert.strictEqual(HB.firstDue({ repeat: 'weekdays', days: 1 << 4 }, '2026-12-16'), '2026-12-18');
  assert.strictEqual(HB.firstDue({ repeat: 'weekdays', days: 1 << 2 }, '2026-12-16'), '2026-12-16');
  assert.strictEqual(HB.firstDue({ repeat: 'monthDays', monthDays: [5] }, '2026-12-16'), '2027-01-05');
  assert.strictEqual(HB.firstDue({ repeat: 'monthDays', monthDays: [5, 28] }, '2026-12-16'), '2026-12-28');
  assert.strictEqual(HB.firstDue({ repeat: 'weeks', every: 2 }, '2026-12-16'), '2026-12-16');
  assert.strictEqual(HB.firstDue({ repeat: 'none' }, '2026-12-16'), '2026-12-16');
});

console.log(n + ' habits tests passed');

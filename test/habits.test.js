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
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', h.id), '2026-12-12'), 2); // Fri 11, (Wed 9 skipped), Mon 7; Fri 4 was missed
  HB.skip(S, h.id, '2026-12-09', false);
  assert.strictEqual(HB.streak(S, HB.findItem(S, 'habit', h.id), '2026-12-12'), 1);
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

const BACKUP = {
  v: 4,
  habits: [
    { id: 'a1', name: 'Stretch', emoji: '🧘', kind: 0, sched: 1, dayMask: 31, perWeek: 3, perDay: 1, goal: 1, values: { '2026-12-10': 1, '2026-12-11': 1 }, skips: ['2026-12-09'], reminders: [480], created: '2026-12-01', tod: 1,
      entries: {} },
    { id: 'a2', name: 'Read', kind: 2, sched: 0, goal: 20, unit: '', values: { '2026-12-11': 1500 }, reminders: [], created: '2026-12-01' },
    { id: 'a3', name: 'Morning pages', kind: 0, journal: true, values: { '2026-12-11': 1 }, entries: { '2026-12-11': { prompt: 'Today', lines: ['Line one', 'Line two'] } } }],
  todos: [
    { id: 't1', listId: 'l1', title: 'Pay rent', repeat: 'MONTH_DAYS', monthDays: 2, every: 1, due: '2027-01-01', time: 540, doneCount: 3 },
    { id: 't2', listId: 'l2', title: 'Milk', repeat: 'NONE', checked: true },
    { id: 't3', title: 'A lesson', quest: true, repeat: 'NONE', subtasks: [{ text: 'warm up', done: true }] }],
  lists: [{ id: 'l1', name: 'Home', type: 0, sort: 0 }, { id: 'l2', name: 'Shopping', type: 1, sort: 1 }],
  moods: { '2026-12-11': { score: 4, tags: ['calm'], note: 'good day', auto: [] } },
  wins: [{ id: 'w1', date: '2026-12-10', text: 'Fixed the bike' }],
  lowDays: ['2026-12-08'],
  journal: { '2026-12-11': { gratitude: { prompt: '', lines: ['Sun', 'Tea'] }, breakfast: 'Oats', dinner: 'Pasta', caffeine: 2, meds: ['Vitamin D'], workout: 'Bike 30 min', sleep: 4, pleasure: 'Music', notes: 'Quiet evening' } },
  log: [{ d: '2026-12-11', t: 'Take out trash', l: 'Home' }],
  settings: { weekStart: 'SUNDAY', vacations: [{ from: '2026-11-20', to: '2026-11-22' }], dayStart: 240 }
};

t('imports the whole Habits backup into Lumen', () => {
  const S = fresh();
  const r = HB.importHabits(S, BACKUP, { file: 'habits-backup-2026-12-12.json', now: T0 });
  assert.strictEqual(r.habits, 3); assert.strictEqual(r.todos, 3);
  const st = HB.findItem(S, 'habit', 'hb-a1');
  assert.strictEqual(st.sched, 'days'); assert.strictEqual(st.days, 31); assert.deepStrictEqual(st.remind, [480]); assert.strictEqual(st.tod, 'morning');
  assert.deepStrictEqual(HB.values(S, 'hb-a1'), { '2026-12-10': 1, '2026-12-11': 1 });
  assert.strictEqual(HB.findItem(S, 'habit', 'hb-a2').kind, 'timer');
  assert.strictEqual(HB.values(S, 'hb-a2')['2026-12-11'], 25); // seconds to minutes
  const rent = HB.findItem(S, 'todo', 'hb-t1');
  assert.deepStrictEqual(rent.monthDays, [1]); assert.strictEqual(rent.repeat, 'monthDays'); assert.strictEqual(rent.time, 540); assert.strictEqual(rent.remind, true);
  assert.strictEqual(HB.listOf(S, HB.findItem(S, 'todo', 'hb-t2')).type, 'checklist');
  assert.strictEqual(HB.findItem(S, 'todo', 'hb-t3').quest, true);
  const day = LS.forDay(S, '2026-12-11');
  const kinds = day.map(e => e.type + (e.kind ? ':' + e.kind : '')).sort();
  assert.deepStrictEqual(kinds, ['food', 'food', 'habit', 'habit', 'habit', 'metric', 'mood', 'note:evening', 'note:gratitude', 'note:note', 'supplement', 'todo', 'workout']);
  assert.ok(day.find(e => e.kind === 'evening').text.includes('Enjoyed: Music'));
  assert.strictEqual(LS.summary(S, '2026-12-11').mood, 4);
  const P = HB.settings(S);
  assert.strictEqual(P.weekStart, 'sunday'); assert.strictEqual(P.dayStart, 240);
  assert.deepStrictEqual(P.away, [{ from: '2026-11-20', to: '2026-11-22' }]);
  assert.deepStrictEqual(P.lowDays, ['2026-12-08']);
  assert.strictEqual(S.habitsImported.entries, r.entries);
});

t('importing again adds only what is new and keeps changes made in Lumen', () => {
  const S = fresh();
  HB.importHabits(S, BACKUP, { now: T0 });
  LS.saveItem(S, 'habit', { id: 'hb-a1', name: 'Stretch (renamed)' }, { now: T0 + 1 });
  const count = S.log.length;
  const newer = JSON.parse(JSON.stringify(BACKUP));
  newer.habits[0].values['2026-12-12'] = 1;
  const r = HB.importHabits(S, newer, { now: T0 + 2 });
  assert.strictEqual(S.log.length, count + 1);
  assert.strictEqual(HB.findItem(S, 'habit', 'hb-a1').name, 'Stretch (renamed)');
  assert.ok(r.changed >= 1);
  assert.throws(() => HB.importHabits(S, { days: {} }), /not a Habits backup/);
});

t('habitsFor orders by time of day and reports streaks', () => {
  const S = fresh();
  HB.importHabits(S, BACKUP, { now: T0 });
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
  assert.deepStrictEqual(W.days['2026-12-12'].todos.map(x => x.name + '|' + x.sub), ['Call the bank|10:00']);
  assert.deepStrictEqual(W.days['2026-12-13'].todos.map(x => x.sub), ['late · 10:00']);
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

t('fresh start: new habit streaks, chores keep progress and move past-due dates forward', () => {
  const S = fresh();
  const o = { v: 4, habits: [{ id: 'w', name: 'Walk', values: { '2026-12-01': 1, '2026-12-02': 1, '2026-12-11': 1 }, created: '2026-11-01' }],
    todos: [{ id: 'c1', title: 'Vacuum', repeat: 'WEEKS', every: 1, due: '2026-12-02', lastDone: '2026-11-25', doneCount: 7 },
      { id: 'c2', title: 'Mop', repeat: 'DAYS', every: 3, due: '2026-12-20', doneCount: 2 },
      { id: 'c3', title: 'Call mom', repeat: 'NONE', due: '2026-12-01' }],
    lists: [], moods: {}, journal: { '2026-12-10': { people: ['Sam', 'Wife'], cooked: 2, caffeineLast: 870 } }, chips: { people: ['Wife', 'John'] }, log: [] };
  const p = HB.previewHabits(S, o, { fresh: '2026-12-12' });
  assert.strictEqual(p.moved, 1);
  assert.strictEqual(S.items.habit.length, 0); // preview writes nothing
  const r = HB.importHabits(S, o, { fresh: '2026-12-12' });
  const h = S.items.habit[0], v = S.items.todo.find(t => t.id === 'hb-c1');
  assert.strictEqual(h.fresh, '2026-12-12');
  assert.strictEqual(HB.streak(S, h, '2026-12-12'), 0);
  assert.strictEqual(S.log.filter(e => e.type === 'habit').length, 3); // history kept
  assert.strictEqual(v.due, '2026-12-16'); assert.strictEqual(v.wasDue, '2026-12-02'); assert.strictEqual(v.doneCount, 7); assert.strictEqual(v.lastDone, '2026-11-25');
  assert.strictEqual(S.items.todo.find(t => t.id === 'hb-c2').due, '2026-12-20');
  assert.strictEqual(S.items.todo.find(t => t.id === 'hb-c3').due, '2026-12-01'); // a one-off keeps its date
  assert.strictEqual(r.moved, 1);
  HB.tap(S, h.id, '2026-12-12'); HB.tap(S, h.id, '2026-12-13');
  assert.strictEqual(HB.streak(S, h, '2026-12-13'), 2);
  assert.deepStrictEqual(S.profile.people.slice(0, 2), ['Wife', 'Sam']);
  assert.ok(S.log.some(e => e.kind === 'evening' && /Meals cooked: 2/.test(e.text) && /Last caffeine: 14:30/.test(e.text)));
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
  assert.strictEqual(by['2026-12-03'], 'done'); assert.strictEqual(by['2026-12-04'], 'miss'); assert.strictEqual(by['2026-12-05'], 'part');
  assert.strictEqual(by['2026-12-06'], 'skip'); assert.strictEqual(by[d], 'open'); assert.strictEqual(by['2026-12-13'], 'future');
  assert.strictEqual(st.streak, 4); assert.strictEqual(st.best, 4);
  assert.strictEqual(st.rate, 70); // 7 done of the 10 days that counted; the skipped day and today don't count
  const w = LS.saveItem(S, 'habit', { name: 'Gym', sched: 'perWeek', perWeek: 2, created: '2026-11-23' });
  ['2026-11-24', '2026-11-26', '2026-12-01', '2026-12-03', '2026-12-08'].forEach(x => HB.tap(S, w.id, x));
  const ws = HB.habitStats(S, w, d, '2026-12-07', '2026-12-13');
  assert.strictEqual(ws.weekly, true); assert.strictEqual(ws.rate, null); assert.strictEqual(ws.best, 2);
});

t('the Habits backup carries each item\'s dice choice', () => {
  const S = fresh();
  HB.importHabits(S, { v: 4, habits: [{ id: 'a', name: 'In', dice: 1 }, { id: 'b', name: 'Out', dice: 2 }, { id: 'c', name: 'Auto' }], todos: [{ id: 't', title: 'Timed in', time: 600, dice: 1 }], moods: {}, journal: {}, log: [] }, { now: T0 });
  const f = (k, id) => S.items[k].find(x => x.id === id);
  assert.strictEqual(f('habit', 'hb-a').dice, 'in'); assert.strictEqual(f('habit', 'hb-b').dice, 'out'); assert.strictEqual(f('habit', 'hb-c').dice, undefined);
  assert.strictEqual(HB.inDice(f('todo', 'hb-t'), true), true);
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
  HB.setGentle(S, '2026-12-11', true);
  assert.strictEqual(HB.gentle(S, '2026-12-11'), true);
  assert.strictEqual(HB.streak(S, a, '2026-12-12'), 3); // the gentle day is passed over
  assert.strictEqual(HB.streak(S, b, '2026-12-12'), 1); // an essential habit still counted that day
  HB.setGentle(S, '2026-12-11', false);
  assert.strictEqual(HB.gentle(S, '2026-12-11'), false);
  assert.strictEqual(HB.streak(S, a, '2026-12-12'), 1);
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

console.log(n + ' habits tests passed');

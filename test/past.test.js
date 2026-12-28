/* 0.146 took habits and to-dos out. Nothing of them may be lost: they move into S.past, travel with a backup, and can be
   copied out as text. All names are made up. */
'use strict';
const assert = require('assert'), LS = require('../assets/web/js/store.js'), PA = require('../assets/web/js/past.js'), HE = require('../assets/web/js/helps.js');
let n = 0; const t = (name, f) => { try { f(); n++; console.log('  ok ' + name); } catch (e) { console.error('FAIL ' + name); throw e; } };
const old = () => ({ days: {}, imports: [], sample: false, focus: { id: 'h1' }, htimer: { id: 'h1' },
  log: [{ id: 'e1', type: 'habit', item: 'h1', name: 'Stretch', value: 1, day: '2026-12-20', at: '2026-12-20T12:00', mod: 5 }, { id: 'e2', type: 'todo', item: 't3', name: 'Renew card', day: '2026-12-20', at: '2026-12-20T09:00', mod: 5 }],
  items: { supplement: [], food: [], list: [{ id: 'l1', name: 'Home', mod: 1 }],
    habit: [{ id: 'h1', name: 'Stretch', sched: 'daily', kind: 'check', remind: [480], mod: 1 }, { id: 'h2', name: 'Read', sched: 'perWeek', perWeek: 4, kind: 'amount', goal: 10, unit: 'pages', mod: 1 }, { id: 'h3', name: 'Gone', del: true, mod: 1 }, { id: 'h4', name: 'Late snacks', avoid: true, sched: 'days', days: 31, mod: 1 }],
    todo: [{ id: 't1', name: 'Water plants', list: 'l1', due: '2026-12-30', repeat: 'days', every: 3, time: 540, mod: 1 }, { id: 't2', name: 'Pack', notes: 'Blue bag', subtasks: [{ text: 'Socks', done: true }, { text: 'Charger' }], mod: 1 }, { id: 't3', name: 'Renew card', done: true, mod: 1 }, { id: 't4', name: 'Trash', due: '2026-12-29', repeat: 'weekdays', days: 18, mod: 1 }] } });

t('an older Lumen opens with everything kept, only out of the way', () => {
  const was = old(), S = LS.migrate(old());
  ['habit', 'todo', 'list'].forEach(k => { assert.deepStrictEqual(S.past[k], was.items[k], k); assert.ok(!(k in S.items)); });
  assert.deepStrictEqual(S.log, was.log); assert.ok(!S.focus && !S.htimer);
  const once = JSON.stringify(S); assert.strictEqual(JSON.stringify(LS.migrate(S)), once, 'opening it again changes nothing');
  assert.ok(!('past' in LS.migrate({ days: {} })), 'a new Lumen has none');
});
t('the text has every open one, soonest first, with its time, repeat, notes and steps', () => {
  const S = LS.migrate(old());
  assert.strictEqual(PA.text(S), ['To-dos', '- Trash (due Dec 29, 2026, every Tue, Fri)', '- Pack', '  Blue bag', '  - Socks (done)', '  - Charger', '',
    'Home', '- Water plants (due Dec 30, 2026, 9:00 AM, every 3 days)', '', 'Habits', '- Late snacks (to avoid, weekdays)', '- Read (10 pages, 4 days a week)', '- Stretch (every day, 8:00 AM)'].join('\n'));
  assert.deepStrictEqual(PA.left(S), { todos: 3, habits: 3, say: '3 to-dos and 3 habits' });
  assert.strictEqual(PA.left(LS.migrate({ days: {} })), null); assert.strictEqual(PA.text(LS.migrate({ days: {} })), '');
});
t('a backup from before brings them back, and one from after keeps them', () => {
  const S = LS.migrate({ days: {} }); LS.merge(S, LS.migrate(old())); assert.strictEqual(PA.left(S).todos, 3); assert.strictEqual(S.log.length, 2);
  LS.merge(S, LS.migrate(old())); assert.strictEqual(S.past.todo.length, 4, 'and not twice');
  const T = LS.migrate({ days: {} }); LS.merge(T, LS.migrate(JSON.parse(JSON.stringify(S)))); assert.deepStrictEqual(T.past, S.past);
});
t('one-time and kept reminders are the only ones left, and only ahead of now', () => {
  const now = new Date(2026, 11, 20, 12, 0).getTime(), S = LS.migrate({ days: {}, helpRem: [{ id: 'a', name: 'Go for a walk', at: '2026-12-20T17:00' }, { id: 'b', name: 'Past', at: '2026-12-20T09:00' }], keepRem: { meal: 1140 } });
  const r = HE.reminders(S, now, 3); assert.deepStrictEqual(r.map(x => [x.title, new Date(x.at).getDate(), new Date(x.at).getHours()]), [['Go for a walk', 20, 17], [HE.KEEP.meal, 20, 19], [HE.KEEP.meal, 21, 19], [HE.KEEP.meal, 22, 19]]);
  assert.strictEqual(new Set(r.map(x => x.key)).size, 4); assert.deepStrictEqual(HE.reminders(LS.migrate(old()), now, 3), [], 'old habit reminders have stopped');
});
console.log(n + ' checks on old habits and to-dos passed');

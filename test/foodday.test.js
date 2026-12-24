/* Food by your own day (foodday.js, 0.89): routines at set times, which slot is due, skips, and the reminders the
   phone gets. Ev's real schedule (a shake at 7, 9, 11, 1 and 1:50); synthetic entries only. */
'use strict';
const assert = require('assert');
const FD = require('../assets/web/js/foodday.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const R = { id: 'r1', food: 'f1', name: 'Huel Shake', times: ['07:00', '09:00', '11:00', '13:00', '13:50'], remind: true };
const S0 = () => ({ foodDay: { mode: 'times', routines: [JSON.parse(JSON.stringify(R))] } });
const food = (day, hm, slot) => ({ id: 'e' + hm, type: 'food', name: 'Huel Shake', day, at: day + 'T' + hm, slot });
const D = '2026-12-20';

t('the plain list is the default since 0.92: meals and set times are opt-in (Ev, Dec 21)', () => {
  assert.deepStrictEqual(FD.settings({}), { mode: 'timeline', routines: [] });
  assert.strictEqual(FD.settings({ foodDay: { mode: 'nonsense' } }).mode, 'timeline');
  assert.strictEqual(FD.settings({ foodDay: { mode: 'meals' } }).mode, 'meals');
});
t('slots are named the way Ev says them', () => {
  assert.strictEqual(FD.slotName(R, '11:00'), '11:00 Shake');
  assert.strictEqual(FD.slotName(R, '13:50'), '1:50 Shake');
  assert.strictEqual(FD.clock('13:50'), '1:50 PM');
  assert.strictEqual(FD.labelOf({ name: 'Greek yogurt' }), 'Yogurt');
  assert.strictEqual(FD.labelOf({ name: 'Huel Shake', label: 'Huel' }), 'Huel');
});
t('at 11:24 with two shakes logged, 11:00 is due and the rest are later', () => {
  const l = FD.slots(S0(), D, [food(D, '07:04', 'r1@07:00'), food(D, '09:10', 'r1@09:00')], D + 'T11:24');
  assert.deepStrictEqual(l.map(x => x.state), ['done', 'done', 'due', 'later', 'later']);
  assert.deepStrictEqual(FD.count(l), { done: 2, all: 5 });
  assert.strictEqual(FD.next(l, D + 'T11:24').time, '11:00');
});
t('only the latest open one is due; an earlier one nobody ticked is just open', () => {
  const l = FD.slots(S0(), D, [], D + 'T11:24');
  assert.deepStrictEqual(l.map(x => x.state), ['open', 'open', 'due', 'later', 'later']);
});
t('0.113.1: a slot is never due before its time', () => {
  assert.strictEqual(FD.slots(S0(), D, [], D + 'T13:00')[3].state, 'due');
  assert.strictEqual(FD.slots(S0(), D, [], D + 'T12:59')[3].state, 'later');
});
t('a skipped slot is skipped, never missed, and the next one takes over', () => {
  const S = S0(); FD.setSkip(S, D, 'r1@11:00', true);
  const l = FD.slots(S, D, [], D + 'T11:24');
  assert.strictEqual(l[2].state, 'skipped'); assert.strictEqual(l[1].state, 'open');
  FD.setSkip(S, D, 'r1@11:00', false); assert.strictEqual(S.foodSkip[D], undefined);
});
t('the Today card shows nothing between times, and nothing when all are done', () => {
  const l = FD.slots(S0(), D, ['07:00', '09:00', '11:00'].map(t => food(D, t, 'r1@' + t)), D + 'T12:05');
  assert.strictEqual(FD.next(l), null);
  assert.strictEqual(FD.next(FD.slots(S0(), D, ['07:00', '09:00', '11:00'].map(t => food(D, t, 'r1@' + t)), D + 'T11:30'), D + 'T11:30'), null);
  const all = R.times.map(t => food(D, t, 'r1@' + t));
  assert.strictEqual(FD.next(FD.slots(S0(), D, all, D + 'T14:00'), D + 'T14:00'), null);
});
t('0.98: nobody touched the 7:00, so after two hours, or once a later one is logged, it is not asked about again', () => {
  const others = ['09:00', '11:00', '13:00', '13:50'].map(x => food(D, x, 'r1@' + x));
  const l = FD.slots(S0(), D, others, D + 'T20:10');
  assert.strictEqual(l[0].state, 'open'); assert.strictEqual(FD.next(l, D + 'T20:10'), null);
  assert.strictEqual(FD.count(l).done, 4);
  const one = n => FD.slots(S0(), D, [], D + 'T' + n);
  assert.strictEqual(one('15:50')[4].state, 'due'); assert.strictEqual(one('15:51')[4].state, 'open');
  assert.strictEqual(FD.next(one('15:51'), D + 'T15:51'), null);
});
t('a past day has nothing due', () => {
  assert.ok(FD.slots(S0(), '2026-12-19', [], D + 'T11:24').every(x => x.state === 'open'));
});
t('a deleted entry does not count', () => {
  const e = food(D, '07:02', 'r1@07:00'); e.del = true;
  assert.strictEqual(FD.slots(S0(), D, [e], D + 'T08:00')[0].state, 'due');
});
t('reminders: one per time with a Had It, none for one done or skipped today, none when off or not in times', () => {
  const S = S0(); FD.setSkip(S, D, 'r1@13:00', true);
  const now = new Date(2026, 11, 20, 8, 0).getTime();
  const r = FD.reminders(S, now, 2, d => d === D ? [food(D, '09:00', 'r1@09:00')] : [], D);
  assert.deepStrictEqual(r.filter(x => x.key.indexOf(':' + D + ':') > 0).map(x => x.title), ['11:00 Shake', '1:50 Shake']);
  assert.strictEqual(r.length, 2 + 5);
  assert.strictEqual(r[0].key, 'f:r1:' + D + ':1100'); assert.strictEqual(r[0].taken, true);
  S.foodDay.routines[0].remind = false; assert.strictEqual(FD.reminders(S, now, 2, () => [], D).length, 0);
  S.foodDay.routines[0].remind = true; S.foodDay.mode = 'meals'; assert.strictEqual(FD.reminders(S, now, 2, () => [], D).length, 0);
});
t('times are cleaned: real times only, no repeats, in order', () => {
  assert.deepStrictEqual(FD.cleanTimes(['13:50', '07:00', '25:00', '07:00', 'x']), ['07:00', '13:50']);
});
t('skips keep two weeks at most', () => {
  const S = {}; for (let i = 1; i <= 20; i++) FD.setSkip(S, '2026-12-' + String(i).padStart(2, '0'), 'meal@lunch', true);
  assert.strictEqual(Object.keys(S.foodSkip).length, 14); assert.ok(!S.foodSkip['2026-12-01']);
});
// 0.113.1: the food logged any other way (search, scan, voice, a favorite) counts for its slot. No e.slot on these.
const loose = (hm, name) => Object.assign(food(D, hm), { name: name || 'Huel Shake' });
const states = (es, now, S) => FD.slots(S || S0(), D, es, D + 'T' + now).map(x => x.state).join(' ');
const BE = () => { const S = S0(); S.foodDay.routines[0].name = 'Huel Black Edition'; return S; };
t('Ev, Dec 22: the third bottle at 10:05 through the normal log is the 11:00 one, and 11:00 is not asked for', () => {
  const es = [food(D, '07:04', 'r1@07:00'), food(D, '09:01', 'r1@09:00'), loose('10:05')];
  assert.strictEqual(states(es, '10:06'), 'done done done later later');
  assert.strictEqual(states(es, '11:10'), 'done done done later later');
  assert.strictEqual(FD.next(FD.slots(S0(), D, es, D + 'T11:10')), null);
  assert.ok(!FD.reminders(S0(), new Date(2026, 11, 22).getTime(), 1, () => es, D).some(x => /:1100$/.test(x.key)));
  assert.strictEqual(states(es, '13:00'), 'done done done due later');
});
t('before 11:00 nothing asks for the 11:00 one', () => {
  const es = [loose('07:04'), loose('09:01')];
  assert.strictEqual(states(es, '10:02'), 'done done later later later'); assert.strictEqual(FD.next(FD.slots(S0(), D, es, D + 'T10:02')), null);
  assert.strictEqual(FD.next(FD.slots(S0(), D, es, D + 'T11:00')).time, '11:00');
});
t('every bottle through the normal log: 5 of 5, each entry once, and a sixth changes nothing', () => {
  const es = ['07:10', '08:50', '11:20', '12:55', '14:05'].map(x => loose(x)), l = FD.slots(S0(), D, es, D + 'T15:00');
  assert.deepStrictEqual(l.map(x => x.entry.at.slice(11)), ['07:10', '08:50', '11:20', '12:55', '14:05']);
  assert.deepStrictEqual(FD.count(FD.slots(S0(), D, es.concat(loose('20:00')), D + 'T21:00')), { done: 5, all: 5 });
});
t('a ticked slot keeps its own entry; one bottle never fills two', () => {
  const es = [food(D, '10:58', 'r1@11:00'), loose('11:05')];
  const l = FD.slots(S0(), D, es, D + 'T11:06');
  assert.strictEqual(l[2].entry.slot, 'r1@11:00'); assert.strictEqual(FD.count(l).done, 2);
  assert.strictEqual(FD.count(FD.slots(S0(), D, [loose('11:05')], D + 'T11:06')).done, 1);
});
t('a missed 9:00: the bottle counts for the closest time, and a second one puts both in order', () => {
  assert.strictEqual(states([loose('07:00'), loose('10:20')], '11:30'), 'done open done later later');
  assert.strictEqual(states([loose('07:00'), loose('10:20'), loose('11:15')], '11:30'), 'done done done later later');
});
t('having it after a skip counts; too far from any time does not; deleted does not', () => {
  const S = S0(); FD.setSkip(S, D, 'r1@11:00', true);
  assert.strictEqual(states([loose('11:40')], '11:41', S), 'open open done later later');
  assert.strictEqual(FD.count(FD.slots(S0(), D, [loose('19:00')], D + 'T19:01')).done, 0);
  assert.strictEqual(FD.count(FD.slots(S0(), D, [Object.assign(loose('11:05'), { del: true })], D + 'T11:06')).done, 0);
});
t('an entry tied to a time that was removed counts for the nearest one left', () => {
  assert.strictEqual(FD.slots(S0(), D, [food(D, '10:50', 'r1@10:45')], D + 'T11:00')[2].state, 'done');
});
t('any Huel drink is the bottle; its bars and other foods are not', () => {
  ['Huel', 'huel shake', 'Huel Black Edition Chocolate', 'Huel Ready-to-Drink Vanilla', 'Black Edition (Huel)'].forEach(x => assert.ok(FD.sameFood('Huel Black Edition', x), x));
  ['Huel Bar', 'Huel Hot & Savory', 'Huel Daily Greens', 'Black Coffee', 'Protein Shake', ''].forEach(x => assert.ok(!FD.sameFood('Huel Black Edition', x), x));
  assert.ok(FD.sameFood('Greek Yogurt', 'greek yogurt, vanilla')); assert.ok(!FD.sameFood('Coffee', 'Coffee Cake')); assert.ok(!FD.sameFood('Chicken', 'Chicken Salad'));
  assert.ok(!FD.sameFood('Chocolate Shake', 'Vanilla Drink'));
});
t('a saved food renamed since still matches, and two routines never share an entry', () => {
  const S = S0(); S.foodDay.routines[0].name = 'My bottle'; S.items = { food: [{ id: 'f1', name: 'Morning Mix' }] };
  assert.strictEqual(FD.slots(S, D, [loose('07:05', 'Morning Mix')], D + 'T07:06')[0].state, 'done');
  const T = S0(); T.foodDay.routines.push({ id: 'r2', food: 'f1', name: 'Huel Shake', times: ['07:00'] });
  assert.strictEqual(FD.count(FD.slots(T, D, [loose('07:05')], D + 'T07:06')).done, 1);
});
t('"Huel Black Edition" is called Huel, not Edition', () => {
  assert.strictEqual(FD.slotName(BE().foodDay.routines[0], '11:00'), '11:00 Huel');
  assert.strictEqual(FD.labelOf({ name: 'Huel Black Edition Chocolate' }), 'Huel'); assert.strictEqual(FD.labelOf({ name: 'Black Edition', label: '' }), 'Edition');
});
// 0.115.1: other food stands in for slots of a day planned around a routine. Made-up numbers: five of 300.
const P = kcal => Object.assign(S0(), { items: { food: [{ id: 'f1', name: 'Huel Shake', kcal: kcal === undefined ? 300 : kcal }] } });
const shake = (hm, k) => Object.assign(loose(hm), { kcal: k === undefined ? 300 : k }), eat = (hm, k) => Object.assign(loose(hm, 'Rice Bowl'), k === undefined ? {} : { kcal: k });
t('a meal at 11:05 closes the 11:00 one, the rest stay, and it holds all day', () => {
  const es = [shake('07:00'), shake('09:00'), eat('11:05', 280)];
  assert.strictEqual(states(es, '11:06', P()), 'done done covered later later');
  assert.strictEqual(states(es, '13:00', P()), 'done done covered due later');
  assert.deepStrictEqual(FD.count(FD.slots(P(), D, es, D + 'T11:06')), { done: 2, all: 4 });
  const r = FD.reminders(P(), new Date(2026, 11, 20, 8, 0).getTime(), 1, () => es, D).map(x => x.key.slice(-4));
  assert.deepStrictEqual(r, ['1300', '1350']);
});
t('a lunch saved by name only still stands in for the bottle beside it; a glass of water does not', () => {
  assert.strictEqual(states([shake('07:00'), shake('09:00'), eat('11:05')], '11:06', P()), 'done done covered later later');
  assert.strictEqual(states([shake('07:00'), shake('09:00'), shake('11:00'), eat('12:20')], '12:21', P()), 'done done done covered later');
  assert.strictEqual(states([shake('07:00'), shake('09:00'), loose('11:05', 'Glass of water')], '11:06', P()), 'done done due later later');
});
t('a small snack changes nothing', () => {
  [eat('11:05', 90)].forEach(e => assert.strictEqual(states([shake('07:00'), shake('09:00'), e], '11:06', P()), 'done done due later later'));
  assert.strictEqual(states([shake('07:00'), shake('09:00'), eat('10:00', 90), eat('11:05', 90)], '11:06', P()), 'done done covered later later');
});
t('a big meal closes two; deleting it, or making it small, brings them back', () => {
  const m = eat('11:05', 640), es = [shake('07:00'), shake('09:00'), m];
  assert.strictEqual(states(es, '11:06', P()), 'done done covered covered later');
  m.kcal = 90; assert.strictEqual(states(es, '11:06', P()), 'done done due later later');
  m.kcal = 640; m.del = true; assert.strictEqual(states(es, '11:06', P()), 'done done due later later');
});
t('a missed or skipped one before the meal changes nothing after it, and nothing is ever added', () => {
  assert.strictEqual(states([shake('07:00'), eat('11:05', 280)], '11:20', P()), 'done open covered later later');
  const S = P(); FD.setSkip(S, D, 'r1@09:00', true);
  assert.strictEqual(states([shake('07:00'), eat('11:05', 280)], '11:20', S), 'done skipped covered later later');
  assert.strictEqual(FD.slots(P(), D, [eat('11:05', 5000)], D + 'T11:20').length, 5);
});
t('having the closed one after all moves the change to the next; a half leaves more to have later', () => {
  const es = [shake('07:00'), shake('09:00'), eat('11:05', 280)];
  assert.strictEqual(states(es.concat(Object.assign(food(D, '11:30', 'r1@11:00'), { kcal: 300 })), '11:31', P()), 'done done done covered later');
  assert.strictEqual(states([shake('07:00'), shake('09:00', 150), eat('11:05', 460)], '11:06', P()), 'done done covered later later');
  assert.strictEqual(states([shake('07:00'), shake('09:00'), eat('11:05', 460)], '11:06', P()), 'done done covered covered later');
});
t('other food put in the slot itself counts by its calories', () => {
  const o = k => Object.assign(eat('11:05', k), { slot: 'r1@11:00' });
  assert.strictEqual(states([shake('07:00'), shake('09:00'), o(280)], '11:06', P()), 'done done done later later');
  assert.strictEqual(states([shake('07:00'), shake('09:00'), o(600)], '11:06', P()), 'done done done covered later');
});
const three = [shake('07:00'), shake('09:00'), shake('11:00')];
t('Ev, Dec 22: a meal at 12:30, big or smaller than a shake, means no 1:00 one; 1:50 stays while there is room', () => {
  [120, 280, 400].forEach(k => {
    const es = three.concat(eat('12:30', k));
    ['12:31', '13:00', '13:49'].forEach(now => { assert.strictEqual(states(es, now, P()), 'done done done covered later', k + ' at ' + now); assert.strictEqual(FD.next(FD.slots(P(), D, es, D + 'T' + now)), null); });
    assert.strictEqual(FD.next(FD.slots(P(), D, es, D + 'T13:50')).time, '13:50');
    assert.deepStrictEqual(FD.reminders(P(), new Date(2026, 11, 20, 12, 31).getTime(), 1, () => es, D).map(x => x.key.slice(-4)), ['1350']);
  });
  assert.strictEqual(states(three.concat(eat('12:30', 500)), '13:00', P()), 'done done done covered covered');
});
t('an hour after the meal the next one is asked for; a snack at 12:30 leaves 1:00 alone; two bites together are one meal', () => {
  assert.strictEqual(states(three.concat(eat('12:00', 140)), '13:00', P()), 'done done done due later');
  assert.strictEqual(states(three.concat(eat('12:30', 80)), '13:00', P()), 'done done done due later');
  assert.strictEqual(states(three.concat(eat('12:30', 60), Object.assign(eat('12:40', 60), { id: 'b' })), '13:00', P()), 'done done done covered later');
});
t('one small meal never closes both 1:00 and 1:50', () => {
  ['12:55', '13:05'].forEach(x => assert.strictEqual(states(three.concat(eat(x, 280)), '13:10', P()), 'done done done covered later'));
  assert.strictEqual(states(three.concat(eat('13:05', 150), Object.assign(eat('13:10', 100), { id: 'b' })), '13:11', P()), 'done done done covered later');
});
t('a meal at 12:30 with 11:00 still open asks for neither', () => {
  assert.strictEqual(states([shake('07:00'), shake('09:00'), eat('12:30', 280)], '12:31', P()), 'done done covered covered later');
});
t('a closed one had by hand anyway is logged as usual', () => {
  assert.strictEqual(states(three.concat(eat('12:30', 120), shake('13:05')), '13:06', P()), 'done done done done later');
});
t('a shake beside normal meals is left alone, and so is one with no calories saved', () => {
  const S = P(); S.foodDay.routines[0].times = ['11:00', '13:00'];
  assert.strictEqual(states([eat('08:00', 500)], '11:01', S), 'due later');
  assert.strictEqual(states([eat('11:05', 500)], '11:06', P(0)), 'open open due later later');
});
console.log(n + ' food day checks passed');

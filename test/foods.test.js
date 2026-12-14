/* Food basics, suggestions while typing, online ranking, and caffeine that follows a food (foods.js, store.js). */
'use strict';
const assert = require('assert');
const FD = require('../assets/web/js/foods.js');
const LS = require('../assets/web/js/store.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const names = r => r.map(x => x.name);

t('typing a plain food finds the plain food first, not a longer variation', () => {
  assert.strictEqual(FD.suggest('banana', []).basics[0].name, 'Banana');
  assert.strictEqual(FD.suggest('egg', []).basics[0].name, 'Egg, large');
  assert.strictEqual(FD.suggest('coffee', []).basics[0].name, 'Coffee, brewed');
  assert.ok(names(FD.suggest('greek yog', []).basics).every(x => /Greek yogurt/.test(x)));
  assert.deepStrictEqual(FD.suggest('b', []), { mine: [], basics: [] });
});

t('word starts and plurals match, random letters in the middle do not', () => {
  assert.ok(names(FD.suggest('eggs', []).basics).includes('Egg, large'));
  assert.ok(names(FD.suggest('chips', []).basics).includes('Potato chips'));
  assert.ok(!names(FD.suggest('ice', []).basics).includes('Rice, white, cooked'));
  assert.ok(names(FD.suggest('soda', []).basics).includes('Cola'));
});

t('your own foods come first, the ones you log most at the top, and hide the same-named basic', () => {
  const mine = [{ id: 'a', name: 'Banana bread', uses: 1 }, { id: 'b', name: 'Banana', uses: 9 }];
  const r = FD.suggest('banana', mine);
  assert.deepStrictEqual(names(r.mine), ['Banana', 'Banana bread']);
  assert.ok(!names(r.basics).includes('Banana'));
});

t('online results put the plain food and full matches first', () => {
  const r = FD.rankOnline('greek yogurt', [
    { name: 'Chobani, Greek Yogurt, Strawberry on the bottom', db: 'Open Food Facts', kcal: 120 },
    { name: 'Frozen dessert', db: 'Open Food Facts', kcal: 200 },
    { name: 'Yogurt, Greek, plain, nonfat', db: 'USDA', kcal: 59 }]);
  assert.strictEqual(r[0].db, 'USDA');
  assert.strictEqual(r[2].name, 'Frozen dessert');
});

t('caffeine is guessed by drink name, and decaf or herbal is none', () => {
  assert.strictEqual(FD.cafGuess('Monster Energy Ultra').mg, 160);
  assert.strictEqual(FD.cafGuess('Celsius Sparkling Orange').mg, 200);
  assert.strictEqual(FD.cafGuess('Decaf coffee').mg, 0);
  assert.strictEqual(FD.cafGuess('Peppermint herbal tea').mg, 0);
  assert.strictEqual(FD.cafGuess('Oatmeal'), null);
  assert.strictEqual(FD.BASICS.find(x => x.name === 'Energy drink').caffeine, 160);
  assert.strictEqual(FD.BASICS.find(x => x.name === 'Banana').caffeine, undefined);
});

t('a food with caffeine logs a caffeine entry that follows it, and goes when it goes', () => {
  const S = LS.migrate({ days: {} });
  const f = LS.add(S, 'food', { name: 'Energy drink', qty: 1, unit: 'can', kcal: 10, caffeine: 200 }, { at: '2026-12-14T14:00', now: 1 });
  const caf = () => S.log.filter(e => e.type === 'caffeine' && !e.del);
  assert.strictEqual(caf().length, 1);
  assert.deepStrictEqual([caf()[0].mg, caf()[0].food, caf()[0].at, caf()[0].name], [200, f.id, '2026-12-14T14:00', 'Energy drink']);
  assert.strictEqual(LS.summary(S, '2026-12-14').caffeineMg, 200);
  assert.strictEqual(LS.summary(S, '2026-12-14').lastCaffeine, '2026-12-14T14:00');
  assert.ok(!LS.summary(S, '2026-12-14').nutrients.some(x => x.key === 'caffeine'));
  LS.update(S, f.id, { at: '2026-12-14T16:30', caffeine: 100 }, { now: 2 });
  assert.deepStrictEqual([caf()[0].mg, caf()[0].at], [100, '2026-12-14T16:30']);
  const copy = JSON.parse(JSON.stringify(f));
  LS.remove(S, f.id, { now: 3 });
  assert.strictEqual(caf().length, 0);
  LS.undelete(S, copy, { now: 4 });
  assert.strictEqual(caf().length, 1);
  LS.update(S, f.id, { caffeine: '' }, { now: 5 });
  assert.strictEqual(caf().length, 0);
});

t('a saved food keeps its caffeine, so one tap next time logs it again', () => {
  const S = LS.migrate({ days: {} });
  LS.add(S, 'food', { name: 'Cold brew', qty: 16, unit: 'fl oz', kcal: 5, caffeine: 200 }, { at: '2026-12-13T08:00', now: 1 });
  const it = LS.items(S, 'food')[0];
  assert.strictEqual(it.caffeine, 200);
  LS.logSaved(S, 'food', it.id, { at: '2026-12-14T08:00', now: 2 });
  assert.strictEqual(LS.summary(S, '2026-12-14').caffeineMg, 200);
});

t('several rows saved together that fail leave no caffeine behind', () => {
  const S = LS.migrate({ days: {} });
  assert.throws(() => LS.addAll(S, [
    { type: 'food', fields: { name: 'Latte', caffeine: 150 }, at: '2026-12-14T08:00' },
    { type: 'water', fields: { ml: -1 }, at: '2026-12-14T08:00' }]));
  assert.strictEqual(S.log.length, 0);
});

console.log(n + ' food tests passed');

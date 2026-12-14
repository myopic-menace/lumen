// Writing to Health Connect: what goes out, edits, deletes, never back what came in (Node).
// Run: TZ=America/Denver node test/hcwrite.test.js
'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const HW = require('../assets/web/js/hcwrite.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const TODAY = '2026-12-14';
function fresh() { const S = LS.migrate({ days: {} }); S.hcw = { on: true, since: '2026-12-01', done: {} }; return S; }

t('off means nothing is planned', () => {
  const S = fresh(); S.hcw.on = false;
  LS.add(S, 'water', { ml: 300 }, { at: '2026-12-13T09:00' });
  const p = HW.plan(S, TODAY); assert.strictEqual(p.put.length + p.del.length, 0);
});

t('weight with body fat, water, food and a walk become records with time and offset', () => {
  const S = fresh();
  LS.add(S, 'weight', { kg: 80, fatPct: 18 }, { at: '2026-12-13T07:00' });
  LS.add(S, 'water', { ml: 300 }, { at: '2026-12-13T09:00' });
  LS.add(S, 'food', { name: 'Oats', meal: 'breakfast', kcal: 380, protein: 24 }, { at: '2026-12-13T08:00' });
  LS.add(S, 'cardio', { activity: 'Walk', min: 30 }, { at: '2026-12-13T12:00' });
  LS.add(S, 'stool', { bristol: 4 }, { at: '2026-12-13T08:30' });
  const p = HW.plan(S, TODAY), kinds = p.put.map(r => r.kind).sort();
  assert.deepStrictEqual(kinds, ['exercise', 'fat', 'food', 'water', 'weight']);
  const w = p.put.find(r => r.kind === 'weight');
  assert.strictEqual(w.off, -7 * 3600);
  assert.strictEqual(new Date(w.ms).toISOString(), '2026-12-13T14:00:00.000Z');
  assert.strictEqual(p.put.find(r => r.kind === 'exercise').ex, 53);
  assert.deepStrictEqual(p.put.find(r => r.kind === 'food').n, { kcal: 380, protein: 24 });
});

t('written entries are not sent again; an edit is, and a delete removes both records', () => {
  const S = fresh();
  const e = LS.add(S, 'weight', { kg: 80, fatPct: 18 }, { at: '2026-12-13T07:00' });
  HW.done(S, HW.plan(S, TODAY).mark);
  assert.strictEqual(HW.plan(S, TODAY).put.length, 0);
  LS.update(S, e.id, { fatPct: undefined }, { now: e.mod + 1000 });
  let p = HW.plan(S, TODAY);
  assert.deepStrictEqual(p.put.map(r => r.kind), ['weight']);
  assert.deepStrictEqual(p.del, [{ id: e.id + '-fat', kind: 'fat' }]);
  HW.done(S, p.mark);
  LS.remove(S, e.id, { now: e.mod + 5000 });
  p = HW.plan(S, TODAY);
  assert.deepStrictEqual(p.del.map(x => x.kind).sort(), ['fat', 'weight']);
  HW.done(S, p.mark);
  assert.strictEqual(S.hcw.done[e.id], undefined);
});

t('what came from Health Connect, before the start date, or with no length is not written', () => {
  const S = fresh();
  LS.add(S, 'cardio', { activity: 'Run', min: 20 }, { at: '2026-12-13T07:00', src: 'hc' });
  LS.add(S, 'water', { ml: 300 }, { at: '2026-11-20T09:00' });
  LS.add(S, 'workout', { name: 'Yard work' }, { at: '2026-12-13T10:00' });
  assert.strictEqual(HW.plan(S, TODAY).put.length, 0);
});

t('exercise names map to Health Connect types', () => {
  assert.strictEqual(HW.exType({ type: 'cardio', activity: 'Stair climber' }), 59);
  assert.strictEqual(HW.exType({ type: 'strength', exercise: 'Squat' }), 45);
  assert.strictEqual(HW.exType({ type: 'cardio', activity: 'Morning run' }), 33);
  assert.strictEqual(HW.exType({ type: 'workout', name: 'Pickleball' }), 58);
});

t('the 300-record boundary never splits weight and fat', () => {
  const S=fresh(), at='2026-12-13T09:00';
  for(let i=0;i<299;i++) LS.add(S,'water',{ml:200},{at});
  const w=LS.add(S,'weight',{kg:70,fatPct:20},{at});
  const first=HW.plan(S,TODAY,300);
  assert.strictEqual(first.put.length,299);
  assert.ok(first.more && !(w.id in first.mark));
  HW.done(S,HW.confirmed(first));
  const second=HW.plan(S,TODAY,300);
  assert.deepStrictEqual(second.put.map(x=>x.kind),['weight','fat']);
  assert.deepStrictEqual(HW.confirmed(second,['fat']),{});
  HW.done(S,HW.confirmed(second));
  LS.remove(S,w.id);
  const deleted=HW.plan(S,TODAY,300);
  assert.strictEqual(deleted.del.length,2);
  assert.deepStrictEqual(HW.confirmed(deleted,['fat']),{});
  assert.strictEqual(HW.confirmed(deleted)[w.id],null);
});
t('denied writes do not block subsequent types or requeue completed deletes', () => {
  const S=fresh(), at='2026-12-13T09:00';
  const w=LS.add(S,'water',{ml:200},{at});
  const f=LS.add(S,'food',{name:'Pear',kcal:50},{at});
  const first=HW.plan(S,TODAY,1);
  assert.deepStrictEqual(HW.confirmed(first,['water']),{});
  assert.strictEqual(HW.plan(S,TODAY,1,['water']).put[0].id,f.id);
  HW.done(S,HW.plan(S,TODAY).mark);
  LS.update(S,f.id,{kcal:undefined},{now:f.mod+1});
  const edit=HW.plan(S,TODAY);
  assert.deepStrictEqual(edit.del,[{id:f.id,kind:'food'}]);
  HW.done(S,HW.confirmed(edit));
  assert.deepStrictEqual(HW.plan(S,TODAY).del,[]);
});
console.log(n + ' Health Connect write checks passed');

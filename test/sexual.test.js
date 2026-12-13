'use strict';
// Sexual health log: store types, day numbers and the comparisons feed.
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const SX = require('../assets/web/js/sexual.js');
const OP = require('../assets/web/js/optimize.js');

const S = LS.migrate({ days: {} });
assert.throws(() => LS.add(S, 'sexual', {}), /Check/);
assert.throws(() => LS.add(S, 'sexual', { with: 'other' }), /Check/);
assert.throws(() => LS.add(S, 'libido', { libido: 6 }), /Check/);
assert.throws(() => LS.add(S, 'libido', { erection: 'some' }), /Check/);
const a = LS.add(S, 'sexual', { with: 'partner', protection: 'condom' }, { at: '2026-11-02T22:10' });
LS.add(S, 'sexual', { with: 'solo' }, { at: '2026-11-02T08:00' });
LS.add(S, 'libido', { libido: 4, erection: 'full' }, { at: '2026-11-02T07:00' });
LS.add(S, 'libido', { libido: 2 }, { at: '2026-11-03T07:00' });
LS.update(S, a.id, { with: 'solo', protection: undefined });
assert.equal(LS.find(S, a.id).protection, undefined);
LS.update(S, a.id, { with: 'partner', protection: 'none' });

assert.deepStrictEqual(SX.dayStats(LS.forDay(S, '2026-11-02')), { acts: 2, partnered: 1, solo: 1, libido: 4, erection: 2, active: 1 });
assert.deepStrictEqual(SX.dayStats(LS.forDay(S, '2026-11-03')), { acts: null, partnered: null, solo: null, libido: 2, erection: null, active: 0 });
assert.deepStrictEqual(SX.dayStats([]), { acts: null, partnered: null, solo: null, libido: null, erection: null, active: null });
assert.equal(SX.detail(LS.find(S, a.id)), 'With a partner · protection: none');
assert.equal(SX.detail(LS.forDay(S, '2026-11-02').find(e => e.type === 'libido')), 'Libido high · morning erection full');
assert.ok(SX.isSexual(a) && !SX.isSexual({ type: 'stool' }));

// Comparisons feed: outcomes only on days with entries; activity is a yes/no factor only on days with any entry.
const read = () => ({ sleep: { score: null }, readiness: { score: null, parts: [] } });
let row = OP.collect(S, '2026-11-02', read);
assert.equal(row.data.Libido.v, 4);
assert.equal(row.data['Morning erection'].v, 2);
assert.equal(row.data['Sexual activity'].v, 2);
assert.equal(row.factors['Sexual activity'], 1);
row = OP.collect(S, '2026-11-03', read);
assert.equal(row.data['Sexual activity'], undefined);
assert.equal(row.factors['Sexual activity'], 0);
row = OP.collect(S, '2026-11-05', read);
assert.equal(row.data.Libido, undefined);
assert.equal(row.factors['Sexual activity'], undefined);
console.log('Sexual health store, day numbers and comparisons passed');

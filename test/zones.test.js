// Heart rate zones (Node). Run: node test/zones.test.js
'use strict';
const assert = require('assert');
const ZN = require('../assets/web/js/zones.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }

t('max heart rate: measured wins, then age, else none', () => {
  assert.strictEqual(ZN.maxHr({}), null);
  assert.strictEqual(ZN.maxHr({ hrAge: 40 }), 180);
  assert.strictEqual(ZN.maxHr({ hrAge: 40, hrMax: 192 }), 192);
  assert.strictEqual(ZN.maxHr({ hrMax: 300 }), null);
});

t('zones split at 50/60/70/80/90 percent of max', () => {
  assert.strictEqual(ZN.zoneOf(89, 180), 0);
  assert.strictEqual(ZN.zoneOf(90, 180), 1);
  assert.strictEqual(ZN.zoneOf(126, 180), 3);
  assert.strictEqual(ZN.zoneOf(162, 180), 5);
  assert.deepStrictEqual(ZN.ranges(200)[1], [120, 139]);
});

t('bands are counted into zones by their middle', () => {
  const z = ZN.split({ '115': 600, '125': 300, '145': 120, '170': 60 }, 180);
  assert.deepStrictEqual(z, [0, 0, 600, 300, 120, 60]);
});

t('sessions are kept from a read, re-reads change nothing, and old ones drop', () => {
  const S = {};
  const raw = { ex: [{ s: Date.UTC(2026, 11, 13, 15, 0), off: -7 * 3600, min: 40, o: 'com.example.watch', hrz: { '115': 1800, '135': 600 } },
    { s: Date.UTC(2026, 11, 12, 15, 0), off: -7 * 3600, min: 30, o: 'com.example.watch' }] };
  assert.strictEqual(ZN.collect(S, raw, '2026-12-14'), 1);
  assert.strictEqual(ZN.collect(S, raw, '2026-12-14'), 0);
  const k = Object.keys(S.hrz)[0];
  assert.strictEqual(S.hrz[k].at, '2026-12-13T08:00');
  S.hrz.old = { at: '2024-01-01T08:00', min: 20, bins: { '120': 60 } };
  ZN.collect(S, { ex: [] }, '2026-12-14');
  assert.ok(!S.hrz.old);
});

t('a day and a span need a max and recorded heart rate', () => {
  const S = { hrz: { a: { at: '2026-12-13T08:00', min: 40, bins: { '115': 1800, '135': 600 } } } };
  assert.strictEqual(ZN.day(S, '2026-12-13'), null);
  S.hrAge = 40;
  const d = ZN.day(S, '2026-12-13');
  assert.strictEqual(Math.round(d[2]), 30); assert.strictEqual(Math.round(d[3]), 10);
  assert.strictEqual(ZN.day(S, '2026-12-12'), null);
  const sp = ZN.span(S, '2026-12-07', '2026-12-13');
  assert.strictEqual(sp.sessions, 1); assert.strictEqual(Math.round(sp.mins[2]), 30);
  assert.deepStrictEqual(ZN.forEntry(S, { at: '2026-12-13T08:10', min: 30 }).map(Math.round), [0, 0, 30, 10, 0, 0]);
  assert.strictEqual(ZN.forEntry(S, { at: '2026-12-13T12:00', min: 30 }), null);
});

t('the session behind a workout, and its average', () => {
  const S = { hrMax: 190, hrz: { 'lumen-1': { at: '2026-06-01T10:00', min: 30, ex: 1, bins: { '85': 900, '95': 900 } } } };
  const e = { at: '2026-06-01T10:00', min: 30 };
  assert.strictEqual(ZN.sessionFor(S, e).id, 'lumen-1');
  assert.strictEqual(ZN.average(S.hrz['lumen-1'].bins), 93);
  assert.strictEqual(ZN.average({}), null);
  assert.strictEqual(ZN.sessionFor(S, { at: '2026-06-01T15:00', min: 30 }), null);
  assert.strictEqual(ZN.forEntry({ hrz: S.hrz }, e), null);
  assert.ok(ZN.forEntry(S, e) && ZN.day(S, '2026-06-01') && ZN.span(S, '2026-06-01', '2026-06-01').sessions === 1);
  delete S.hrz['lumen-1'].ex; // read beat by beat, before 0.125: kept, never counted
  assert.strictEqual(ZN.forEntry(S, e), null);
  assert.strictEqual(ZN.day(S, '2026-06-01'), null);
  assert.strictEqual(ZN.span(S, '2026-06-01', '2026-06-01').sessions, 0);
  assert.strictEqual(ZN.sessionFor(S, e, true).id, 'lumen-1');
});

console.log(n + ' heart rate zone checks passed');

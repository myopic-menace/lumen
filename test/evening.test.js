/* Evening phone times on made-up sleepers. */
'use strict';
const assert = require('node:assert/strict'), EV = require('../assets/web/js/evening.js'), BD = require('../assets/web/js/bedtime.js');
const { random } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
const T = '2026-12-20', add = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10);
const days = (lat, k = 20, x) => { const D = {}; for (let i = 0; i < k; i++) D[add(T, -i)] = Object.assign({ total: 27000, latency: (typeof lat === 'function' ? lat(i) : lat) * 60 }, x); return D; };
const bed = (target, o) => Object.assign({ target, from: 'nights', nights: 30 }, o), plan = (target, lat, o) => EV.plan(Object.assign({ bed: bed(target), days: days(lat), today: T }, o));

t('a usual sleeper: phone away half an hour before bed, breathing just before that', () => {
  const p = plan(1320, 15); assert.deepEqual([p.warm, p.grey, p.breathe, p.away, p.bed, p.mins], [1140, 1230, 1285, 1290, 1320, 5]); assert.equal(p.sure, true);
});
t('slow to fall asleep puts it away earlier, fast a little later', () => {
  assert.equal(plan(1320, 35).gap, 45); assert.equal(plan(1320, 35).mins, 10); assert.equal(plan(1320, 6).gap, 20);
  assert.equal(plan(1320, 6, { said: 3 }).gap, 45, 'what the person says in the morning counts too');
});
t('estimated nights and too few nights do not count', () => {
  assert.equal(EV.falling(days(40, 6), T).k, 'unknown'); assert.equal(EV.falling(days(40, 20, { sleepEstimated: true }), T).n, 0); assert.equal(EV.falling(days(40, 20, { windowEstimated: true }), T).n, 0); assert.equal(EV.falling({}, T).k, 'unknown');
  assert.equal(EV.plan({ bed: bed(1320, { from: 'setup' }), days: {}, today: T }).sure, false); assert.equal(EV.plan({ bed: null }), null);
});
t('one bad night does not move the time', () => { assert.equal(plan(1320, i => i === 0 ? 90 : 15).gap, 30); });
t('any sleeper: in order, a sensible distance apart, on clean times', () => {
  const R = random(3);
  for (let i = 0; i < 5000; i++) {
    const p = plan(1200 + Math.round(R() * 420), R() * 70, { said: Math.floor(R() * 5) }), a = [p.warm, p.grey, p.breathe, p.away, p.bed];
    a.forEach((v, j) => { assert.ok(Number.isFinite(v) && v % 5 === 0, JSON.stringify(p)); if (j) assert.ok(v > a[j - 1], JSON.stringify(p)); });
    assert.ok(p.bed - p.away >= 20 && p.bed - p.away <= 45 && Math.abs(p.bed - p.warm - 180) <= 10);
  }
});
t('the times set in the phone hold still through small changes', () => {
  const p = { warm: 1140, grey: 1230 }, a = EV.phone(null, p, T); assert.deepEqual(a, { warm: 1140, grey: 1230, day: T });
  assert.equal(EV.phone(a, { warm: 1155, grey: 1245 }, add(T, 3)).warm, 1140); const b = EV.phone(a, { warm: 1155, grey: 1245 }, add(T, 8)); assert.equal(b.warm, 1155); a.set = { warm: 1140, grey: 1230 }; assert.equal(EV.auto(a), true); assert.equal(EV.auto(EV.phone(a, { warm: 1155, grey: 1245 }, add(T, 8))), false, 'the phone is out of date once the times move');
  assert.equal(EV.phone(a, { warm: 1200, grey: 1290 }, add(T, 1)).warm, 1200);
});
t('what to do now follows the clock, past midnight too', () => {
  const p = plan(1320, 15); assert.deepEqual(EV.now(p, 1100), { at: null, next: 'warm', left: 40 }); assert.deepEqual(EV.now(p, 1240), { at: 'grey', next: 'breathe', left: 45 }); assert.equal(EV.now(p, 1290).at, 'away'); assert.deepEqual(EV.now(p, 30), { at: 'bed', next: null, left: null });
  const l = plan(1470, 15); assert.deepEqual([EV.now(l, 10).at, EV.now(l, 10).left], ['away', 20]);
});
t('it says breathing helps only when the person\'s own nights show it', () => {
  const odd = d => Date.parse(d) / 864e5 % 2 !== 0, D = days(i => odd(add(T, -i - 1)) ? 10 : 20, 40), h = EV.helped(D, T, odd); assert.equal(h.sooner, 10); assert.equal(EV.helped(days(15, 40), T, odd), null); assert.equal(EV.helped(D, T, () => false), null);
});
t('it follows the bedtime worked out from real nights', () => {
  const D = {}; for (let i = 0; i < 40; i++) { const d = add(T, -i), e = i % 2; D[d] = { bedStart: add(d, -1) + (e ? 'T21:40:00' : 'T22:40:00'), total: 27000, latency: 900 }; }
  const b = BD.ideal(D, T, d => D[d] ? (/T21/.test(D[d].bedStart) ? 90 : 75) : null, { bed: 1330, wake: 400, need: 28800, eff: 0.9, target: 1320, fromRing: true }), p = EV.plan({ bed: b, days: D, today: T }); assert.equal(p.bed, b.target); assert.equal(p.away, b.target - 30);
});
console.log('evening.test.js: ' + n + ' checks passed');

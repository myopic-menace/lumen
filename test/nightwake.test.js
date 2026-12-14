// Night wake periods from the ring for next-morning bathroom logging, and visits without a type or shade.
const assert = require('assert');
const RG = require('../assets/web/js/ring.js');
const BR = require('../assets/web/js/bathroom.js');
const LS = require('../assets/web/js/store.js');
let pass = 0; function t(name, fn) { fn(); pass++; }
// A night of 480 two-minute... use 30-second epochs: 8 h = 960 epochs.
const s0 = Date.UTC(2026, 11, 14, 5, 0) / 1000; // 10 PM Denver
const n = { s: s0, e: s0 + 8 * 3600, start: 1000000, end: 1000000 + 8 * 36000 };
function ph() { const p = []; for (let i = 0; i < 960; i++) p.push('light'); return p; }

t('awake runs after falling asleep and before the final wake-up, 2 minutes or more, merged when close', () => {
  const p = ph();
  for (let i = 0; i < 20; i++) p[i] = 'awake';                 // falling asleep: not a wake
  for (let i = 300; i < 314; i++) p[i] = 'awake';              // 7 min at 2:30 AM local
  for (let i = 316; i < 320; i++) p[i] = 'awake';              // 1 min later: merged
  for (let i = 600; i < 602; i++) p[i] = 'awake';              // 1 min: too short
  for (let i = 950; i < 960; i++) p[i] = 'awake';              // the final wake-up: not a wake
  // movement at about 2:33 AM: one activity event, 60-second bins
  const ts = n.start + (300 * 30 + 240) * 10;
  const ev = [{ tag: 0x50, ts, met: [1.2, 2.4, 3.0] }];
  const w = RG._wakeBouts(ev, n, p);
  assert.strictEqual(w.length, 1);
  assert.strictEqual(w[0].min, 10); assert.strictEqual(w[0].moved, true);
  process.env.TZ === 'America/Denver' && assert.strictEqual(w[0].at, '2026-12-14T00:30');
});
t('without stages, a few minutes of movement in the night counts', () => {
  const ev = []; const base = n.start + 3 * 36000;
  ev.push({ tag: 0x50, ts: base, met: [2, 2.5, 2, 2] });
  const w = RG._wakeBouts(ev, n, null);
  assert.strictEqual(w.length, 1); assert.ok(w[0].moved); assert.ok(w[0].min >= 3);
});
t('a visit with no type or shade is a visit, not an average', () => {
  const S = { days: {} }; LS.migrate && LS.migrate(S);
  const a = LS.add(S, 'urine', { via: 'tap', flags: ['Woke me up'] }, { at: '2026-12-14T02:40' });
  const b = LS.add(S, 'urine', { color: 3 }, { at: '2026-12-14T09:00' });
  const st = BR.dayStats([a, b]);
  assert.strictEqual(st.pee, 2); assert.strictEqual(st.urine, 3);
  assert.strictEqual(BR.dayStats([a]).urine, null);
  assert.strictEqual(BR.nightTrips([], [a], '2026-12-13T22:00', '2026-12-14T06:30'), 1);
});
console.log('night wake tests: ' + pass + ' passed');

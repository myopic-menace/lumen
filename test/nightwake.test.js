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
// Beats every 5 seconds or so all night but for one spell, and the movement level each half minute.
function beatsNight(gapFrom, gapTo, moved) {
  const ev = [], min = 600;
  for (let t = 0; t < 480 * 60; t += 6) { const m = t / 60; if (m < gapFrom || m >= gapTo) ev.push({ tag: 0x60, ts: n.start + t * 10, ibi: [1000, 1000, 1000, 1000, 1000, 1000], amp: [9, 9, 9, 9, 9, 9] }); }
  for (let m = 5; m <= 480; m += 5) { const level = []; for (let k = 0; k < 10; k++) level.push(m > gapFrom && m <= gapTo && moved ? 1 : 0); ev.push({ tag: 0x6b, ts: n.start + m * min, level }); }
  return ev.sort((a, b) => a.ts - b.ts);
}
t('a spell up counts whole: no heartbeat while the hand moves, not only the minutes of walking', () => {
  const ev = beatsNight(200, 240, true);
  ev.push({ tag: 0x50, ts: n.start + 210 * 600, met: [2, 2, 2] });
  const w = RG._wakeBouts(ev, n, null, 600);
  assert.strictEqual(w.length, 1); assert.ok(Math.abs(w[0].min - 40) <= 1, w[0].min); assert.ok(w[0].moved);
  assert.strictEqual(RG._wakeBouts(beatsNight(200, 240, false), n, null, 600).length, 0, 'a still hand without beats is a loose ring, not a spell up');
  assert.strictEqual(RG._wakeBouts(beatsNight(30, 50, true), n, null, 3600).length, 0, 'still falling asleep');
});
t('the first minutes of sleep count from the beats when the heart blocks start late', () => {
  const ev = beatsNight(0, 0, false);
  for (let m = 35; m <= 480; m += 5) ev.push({ tag: 0x5d, ts: n.start + m * 600, hr: [60], rmssd: [40] });
  const sl = RG._heartSleep(ev, n);
  assert.strictEqual(sl.latency, 0); assert.ok(sl.total >= 478 * 60, sl.total / 60);
  const up = RG._heartSleep(ev.map(e => e.level && e.ts <= n.start + 30 * 600 ? { tag: e.tag, ts: e.ts, level: e.level.map(() => 1) } : e), n);
  assert.ok(Math.abs(up.latency - 30 * 60) <= 60, 'a moving hand is not asleep yet');
  const toss = RG._heartSleep(ev.map(e => e.level && e.ts > n.start + 300 * 600 && e.ts <= n.start + 340 * 600 ? { tag: e.tag, ts: e.ts, level: e.level.map((_, i) => i % 4 ? 1 : 0) } : e), n);
  assert.ok(Math.abs(sl.total - toss.total - 40 * 60) <= 180, 'forty minutes of tossing are not sleep: ' + (sl.total - toss.total) / 60);
  const turn = RG._heartSleep(ev.map(e => e.level ? { tag: e.tag, ts: e.ts, level: e.level.map((_, i) => i === 3 ? 1 : 0) } : e), n);
  assert.ok(sl.total - turn.total < 20 * 60, 'turning over is');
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
t('a flagged trip belongs to one night across different day boundaries', () => {
  for (const dayStart of [0,180,300]) for (const time of ['02:00','04:00']) {
    const S=LS.migrate({days:{},plan:{dayStart}});
    LS.add(S,'urine',{flags:['Woke me up']},{at:'2026-12-14T'+time});
    const night=(a,b)=>BR.nightTrips(LS.forDay(S,a),LS.forDay(S,b),a+'T22:00',b+'T06:00',b);
    assert.equal(night('2026-12-13','2026-12-14'),1);
    assert.ok(!night('2026-12-12','2026-12-13'));
    assert.ok(!night('2026-12-14','2026-12-15'));
  }
});
t('replacement sleep imports retire stale ring wakes', () => {
  const d='2026-12-14', days={[d]:{wakes:[{at:d+'T02:00',min:3}],total:24000}};
  require('../assets/web/js/parse.js').ingestFile(days,'sleep.csv','day,total_sleep_duration\n'+d+',27000\n');
  assert.equal(days[d].total,27000);
  assert.equal(days[d].wakes,undefined);
});
console.log('night wake tests: ' + pass + ' passed');

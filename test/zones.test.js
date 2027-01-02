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

t('the ranges shown are the beats zoneOf puts in each zone, for every max', () => {
  // 187: zone 2 starts at 112.2, so 112 is still zone 1. Rounding said "112 to 130" while the live zone said 1.
  assert.deepStrictEqual(ZN.ranges(187), [[94, 112], [113, 130], [131, 149], [150, 168], [169, null]]);
  for (let max = 120; max <= 230; max++) {
    const R = ZN.ranges(max);
    for (let b = 30; b <= 235; b++) {
      const z = ZN.zoneOf(b, max);
      if (!z) assert.ok(b < R[0][0], max + ': ' + b + ' is below zone 1');
      else assert.ok(b >= R[z - 1][0] && (R[z - 1][1] === null || b <= R[z - 1][1]), max + ': ' + b + ' is in zone ' + z);
    }
  }
});

t('a band inside one zone counts there; a band a zone line cuts is shared by its beats', () => {
  // Max 180: zone 3 starts at 126. 115 to 119 and 145 to 149 sit inside a zone. 125 to 129 has one beat under the line.
  const z = ZN.split({ '115': 600, '125': 300, '145': 120, '170': 60 }, 180);
  assert.deepStrictEqual(z, [0, 0, 660, 240, 120, 60]);
  assert.strictEqual(z.reduce((a, b) => a + b, 0), 1080);
});

t('a workout\'s samples count only while it was running', () => {
  const t0 = 1e12, at = (s, bpm) => [t0 + s * 1000, bpm], run = [];
  for (let s = 0; s < 600; s += 2) run.push(at(s, 150));           // 10 minutes at 150
  const rest = []; for (let s = 600; s < 900; s += 2) rest.push(at(s, 95));   // 5 minutes of recovery after End
  const all = run.concat(rest);
  // With no spans every sample counts, as before.
  assert.deepStrictEqual(ZN.bands(all), { 150: 600, 95: 300 });
  assert.strictEqual(ZN.summary(all).avg, 132);
  // Ended at 10:00: the recovery is left out of the zones, the average and the lowest.
  const ended = [[t0, t0 + 600000]];
  assert.deepStrictEqual(ZN.bands(all, ended), { 150: 600 });
  assert.deepStrictEqual(ZN.summary(all, ended), { avg: 150, max: 150, min: 150 });
  // Paused from 4:00 to 6:00: those two minutes are out, and the sample before the pause stops at the pause.
  const paused = [[t0, t0 + 240000], [t0 + 360000, t0 + 600000]];
  assert.deepStrictEqual(ZN.bands(all, paused), { 150: 480 });
  // A sample before the start (the countdown) is out, and one sample never stands for more than 10 seconds.
  assert.deepStrictEqual(ZN.bands([at(-5, 100), at(0, 120), at(60, 120)], [[t0, t0 + 120000]]), { 120: 12 });
  // The last sample before the end stands for what is left of the workout, 2 seconds at most.
  assert.deepStrictEqual(ZN.bands([at(0, 120), at(2, 120)], [[t0, t0 + 3000]]), { 120: 3 });
  assert.strictEqual(ZN.summary(run.slice(0, 11)), null);
  // Out of range readings are never counted.
  assert.deepStrictEqual(ZN.bands([at(0, 20), at(2, 240), at(4, 131)]), { 130: 2 });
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
  assert.strictEqual(ZN.average(S.hrz['lumen-1'].bins), 92); // beats 85 to 89 and 95 to 99: 87 and 97
  assert.strictEqual(ZN.average({}), null);
  assert.strictEqual(ZN.sessionFor(S, { at: '2026-06-01T15:00', min: 30 }), null);
  // A session that runs past midnight is still found from the next day's side, and a bad time finds nothing.
  S.hrz['lumen-2'] = { at: '2026-06-02T23:50', min: 40, ex: 1, bins: { '120': 600 } };
  assert.strictEqual(ZN.sessionFor(S, { at: '2026-06-03T00:10', min: 20 }).id, 'lumen-2');
  assert.strictEqual(ZN.sessionFor(S, { at: '2026-06-02T23:30', min: 30 }).id, 'lumen-2');
  assert.strictEqual(ZN.sessionFor(S, { at: 'nonsense', min: 30 }), null);
  delete S.hrz['lumen-2'];
  assert.strictEqual(ZN.forEntry({ hrz: S.hrz }, e), null);
  assert.ok(ZN.forEntry(S, e) && ZN.day(S, '2026-06-01') && ZN.span(S, '2026-06-01', '2026-06-01').sessions === 1);
  delete S.hrz['lumen-1'].ex; // read beat by beat, before 0.125: kept, never counted
  assert.strictEqual(ZN.forEntry(S, e), null);
  assert.strictEqual(ZN.day(S, '2026-06-01'), null);
  assert.strictEqual(ZN.span(S, '2026-06-01', '2026-06-01').sessions, 0);
  assert.strictEqual(ZN.sessionFor(S, e, true).id, 'lumen-1');
});

t('a workout after midnight counts for the evening before, like its log entry', () => {
  const S = { hrAge: 40, hrz: { 'lumen-1': { at: '2026-12-14T00:30', min: 30, ex: 1, bins: { '115': 1800 } }, 'lumen-2': { at: '2026-12-14T03:00', min: 20, ex: 1, bins: { '115': 1200 } } } };
  assert.strictEqual(Math.round(ZN.day(S, '2026-12-13')[2]), 30);   // 12:30 AM is still the 13th
  assert.strictEqual(Math.round(ZN.day(S, '2026-12-14')[2]), 20);   // 3:00 AM starts the 14th
  assert.strictEqual(ZN.span(S, '2026-12-13', '2026-12-13').sessions, 1);
  assert.strictEqual(ZN.span(S, '2026-12-14', '2026-12-14').sessions, 1);
  S.hrz['hc-x'] = { at: '2026-12-15', min: 10, bins: { '115': 600 } };   // no time of day: it stays on its date
  assert.strictEqual(Math.round(ZN.day(S, '2026-12-15')[2]), 10); assert.strictEqual(ZN.span(S, '2026-12-15', '2026-12-15').sessions, 1);
  delete S.hrz['hc-x'];
  S.plan = { dayStart: 0 };                                           // a day that starts at midnight
  assert.strictEqual(ZN.day(S, '2026-12-13'), null);
  assert.strictEqual(Math.round(ZN.day(S, '2026-12-14')[2]), 50);
});

t('a corrected workout takes its heart rate along, and a deleted one takes it out', () => {
  const LS = require('../assets/web/js/store.js'), S = LS.migrate({ days: {}, log: [], hrAge: 40, hrz: { 'lumen-1': { at: '2026-12-14T17:00', min: 90, ex: 1, bins: { '115': 1800 } } } });
  const e = LS.add(S, 'cardio', { activity: 'Treadmill', min: 90 }, { at: '2026-12-14T17:00' }); e.timed = 90;
  const copy = JSON.parse(JSON.stringify(e)), on = d => Math.round((ZN.day(S, d) || [0, 0, 0])[2]);
  assert.strictEqual(on('2026-12-14'), 30);
  LS.update(S, e.id, { at: '2026-12-12T09:00' });                   // it was Saturday morning
  assert.strictEqual(on('2026-12-14'), 0); assert.strictEqual(on('2026-12-12'), 30);
  assert.strictEqual(ZN.sessionFor(S, e).id, 'lumen-1');
  assert.strictEqual(ZN.sessionFor(S, { id: 'x', at: '2026-12-14T17:00', min: 60 }), null); // another workout at the old time doesn't borrow it
  Object.keys(e).forEach(k => delete e[k]); Object.assign(e, copy); LS.touch(); // Undo in the fix sheet
  assert.strictEqual(on('2026-12-14'), 30); assert.strictEqual(on('2026-12-12'), 0);
  LS.update(S, e.id, { min: 40 }); assert.strictEqual(e.timed, 40); // stopped late: what came after is not part of it
  LS.update(S, e.id, { at: '2026-12-13T09:00' }); LS.remove(S, e.id);
  assert.strictEqual(on('2026-12-13') + on('2026-12-14'), 0);
});

console.log(n + ' heart rate zone checks passed');

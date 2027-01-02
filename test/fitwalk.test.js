/* Cardio fitness from walking (fitwalk.js), checked on made-up people whose true VO2 max is known. */
'use strict';
const assert = require('assert');
const FW = require('../assets/web/js/fitwalk.js'), AL = require('../assets/web/js/altitude.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('  ok ' + name); };
// Someone with a sea-level VO2 max walks at a set pace: their heart rate is whatever share of their range that takes there.
function walk(o) {
  const p = Object.assign({ sea: 42, altFt: 0, speed: 100, mins: 20, rest: 60, max: 180, grade: 0, noise: 0 }, o), here = p.sea * (1 - AL.vo2Drop(p.altFt));
  const share = (FW.cost(p.speed, p.grade) - 3.5) / (here - 3.5), goal = p.rest + share * (p.max - p.rest), fix = [], hr = [];
  for (let s = 0; s <= p.mins * 60; s += 5) { const m = p.speed * s / 60; fix.push([s * 1000, m, 100 + m * p.grade + p.noise * Math.sin(s * 7)]); }
  for (let s = 0; s <= p.mins * 60; s += 2) hr.push([s * 1000, Math.round(goal - (goal - p.rest - 10) * Math.exp(-s / 40) + p.noise * Math.sin(s * 3))]);
  return { fix, hr, rest: p.rest, max: p.max, altFt: p.altFt, goal };
}
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, (m || '') + a + ' vs ' + b);

t('walking cost follows the published figures, with a gap between walking and running', () => {
  near(FW.cost(80.4, 0), 12.7, 0.3); near(FW.cost(161, 0), 35.7, 0.1);
  assert.strictEqual(FW.cost(127, 0), null); assert.strictEqual(FW.cost(20, 0), null);
  assert.ok(FW.cost(90, 0.02) > FW.cost(90, 0) + 3);
});
t('an ordinary walk gives back the VO2 max behind it, at sea level and at altitude', () => {
  [0, 5280, 7000, 9000].forEach(ft => near(FW.quiet(walk({ altFt: ft, noise: 1 })).sea, 42, 1.5, ft + ' ft: '));
  near(FW.quiet(walk({ sea: 50, speed: 160, max: 190 })).sea, 50, 1.5, 'run: ');
});
t('altitude is counted once: the same walk and heart rate at altitude means a higher sea-level figure', () => {
  const a = walk({}), low = FW.quiet(a).sea; a.altFt = 7000; const high = FW.quiet(a).sea;
  near(high * (1 - AL.vo2Drop(7000)), low, 0.1);
});
t('six minutes works the same way', () => { near(FW.six(walk({ mins: 6.2, altFt: 7000 })).sea, 42, 2); assert.strictEqual(FW.six(walk({ mins: 5 })).why, 'short'); });
t('the mile matches the published equation at sea level', () => {
  const x = Object.assign(walk({ speed: FW.MILE / 14, mins: 14.5 }), { kg: 80, age: 45, sex: 'm' }), o = FW.mile(x);
  near(o.min, 14, 0.05); near(o.sea, 132.853 - 0.0769 * 80 * 2.20462 - 0.3877 * 45 + 6.315 - 3.2649 * 14 - 0.1565 * o.hr, 0.2);
});
t('a jogged mile is read as a run, not by the walking equation', () => {
  const x = Object.assign(walk({ sea: 45, speed: FW.MILE / 11, mins: 11.6 }), { kg: 80, age: 38, sex: 'm' }), o = FW.mile(x);
  assert.strictEqual(o.kind, 'timed'); near(o.sea, 45, 1.5);
  assert.strictEqual(FW.mile(Object.assign(walk({ sea: 60, speed: FW.MILE / 13.6, mins: 14 }), { kg: 80, age: 38, sex: 'm' })).kind, 'mile');
});
t('the mile gives the same person the same sea-level figure wherever they walk it', () => {
  const who = { kg: 80, age: 45, sex: 'm' }, go = ft => FW.mile(Object.assign(walk({ speed: FW.MILE / 14, mins: 14.5, altFt: ft }), who)).sea;
  near(go(7000), go(0), 0.3); near(go(9500), go(0), 0.3);
});
t('outside 30 to 69 the timed mile is read from pace and heart rate, not the equation', () => {
  const at = age => FW.mile(Object.assign(walk({ speed: FW.MILE / 14, mins: 14.5, altFt: 5000 }), { kg: 60, age, sex: 'f' }));
  [22, 29, 70, 78].forEach(a => { const o = at(a); assert.strictEqual(o.kind, 'timed'); near(o.sea, 42, 1.5, a + ': '); near(o.min, 14, 0.05); });
  assert.strictEqual(at(30).kind, 'mile'); assert.strictEqual(at(69).kind, 'mile');
  const S = {}; FW.keep(S, 'm1', '2026-12-10', at(22)); const b = FW.best(S, '2026-12-17', 0); assert.strictEqual(b.src, 'mile'); assert.strictEqual(b.plus, 6);
});
t('it says why when it cannot tell', () => {
  const who = { kg: 80, age: 45, sex: 'f' }, W = (o, f) => { const x = Object.assign(walk(o), who); if (f) f(x); return x; };
  assert.strictEqual(FW.quiet(W({ mins: 7 })).why, 'short');
  assert.strictEqual(FW.quiet(W({ grade: 0.06 })).why, 'hill');
  assert.strictEqual(FW.quiet(W({ speed: 60, sea: 60 })).why, 'easy');
  assert.strictEqual(FW.quiet(W({}, x => { x.hr = []; })).why, 'hr');
  assert.strictEqual(FW.quiet(W({}, x => { x.fix = x.fix.filter(f => f[0] % 60000 === 0); })).why, 'gps');
  assert.strictEqual(FW.quiet(W({}, x => { x.rest = null; })).why, 'rest');
  assert.strictEqual(FW.quiet(W({}, x => { x.fix.forEach(f => { f[2] = null; }); })).why, 'hill');
  assert.strictEqual(FW.mile(W({}, x => { x.kg = null; })).why, 'kg');
  assert.strictEqual(FW.mile(W({ mins: 12 })).why, 'short');
  assert.strictEqual(FW.mile(W({ grade: 0.02 })).why, 'hill');
  ['quiet', 'six', 'mile'].forEach(k => assert.ok(FW.WHY[FW[k]({}).why]));
});
t('standing at a crossing is left out, not averaged in', () => {
  const x = walk({ mins: 25 }), cut = 9 * 60000; let m = 0;
  x.fix = x.fix.map(f => { const s = f[0]; m = s < cut ? f[1] : s < cut + 60000 ? 900 : 900 + (s - cut - 60000) / 600; return [s, m, 100]; });
  near(FW.quiet(x).sea, 42, 1.5);
});
t('ordinary walks count once there are five, the middle of the newest; a timed walk wins', () => {
  const S = {}; [40, 41, 60, 42].forEach((v, i) => FW.keep(S, 'w' + i, '2026-01-0' + (i + 1), { kind: 'quiet', sea: v, altFt: 0 }));
  assert.strictEqual(FW.best(S, '2026-01-10', 0), null); assert.strictEqual(FW.have(S, '2026-01-10'), 4);
  FW.keep(S, 'w5', '2026-01-08', { kind: 'quiet', sea: 39, altFt: 0 });
  let b = FW.best(S, '2026-01-10', 0); assert.deepStrictEqual([b.v, b.sea, b.lo, b.hi, b.src, b.day], [41, 41, 35, 47, 'quiet', '2026-01-08']);
  assert.strictEqual(FW.best(S, '2026-01-07', 0), null, 'not before the fifth'); assert.strictEqual(FW.best(S, '2026-06-01', 0), null, 'not after it is old');
  FW.keep(S, 'm1', '2026-01-09', { kind: 'mile', sea: 44, altFt: 0 });
  b = FW.best(S, '2026-01-10', 7000); assert.strictEqual(b.src, 'mile'); near(b.v, 44 * (1 - AL.vo2Drop(7000)), 0.06); assert.ok(b.lo < b.v && b.v < b.hi && b.sea === 44);
});
t('no route is kept, and only the newest 120', () => {
  const S = {}; for (let i = 0; i < 130; i++) FW.keep(S, 'w' + i, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), { kind: 'quiet', sea: 40, altFt: 0, fix: [1] });
  assert.strictEqual(Object.keys(S.fitWalks).length, 120); assert.deepStrictEqual(Object.keys(S.fitWalks.w129).sort(), ['altFt', 'd', 'kind', 'sea']);
});
console.log(n + ' walking fitness tests passed');

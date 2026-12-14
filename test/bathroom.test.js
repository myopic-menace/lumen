'use strict';
// Bathroom log: store types, day numbers, night trips, the comparisons feed, and the photo helper on synthetic frames.
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const BR = require('../assets/web/js/bathroom.js');
const OP = require('../assets/web/js/optimize.js');

// Frames: w x h RGBA, a bowl colour everywhere, then shapes painted inside.
function frame(w, h, bowl) { const px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) px.set([bowl[0], bowl[1], bowl[2], 255], i * 4); return { px, w, h }; }
function paint(F, test, rgb) { for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) if (test(x, y)) F.px.set([rgb[0], rgb[1], rgb[2], 255], (y * F.w + x) * 4); }
function inBox(F) { return (x, y) => x >= F.w * 0.25 && x < F.w * 0.75 && y >= F.h * 0.25 && y < F.h * 0.75; }
function tint(F, k) { for (let i = 0; i < F.px.length; i += 4) for (let c = 0; c < 3; c++) F.px[i + c] = F.px[i + c] * k[c]; return F; }

// Urine: clear, pale, dark; and the same pale sample under warm light reads the same once the bowl is white.
let F = frame(160, 120, [238, 238, 234]); paint(F, inBox(F), [236, 237, 232]);
assert.equal(BR.analyze('urine', F.px, F.w, F.h).suggest, 1);
F = frame(160, 120, [238, 238, 234]); paint(F, inBox(F), [240, 230, 165]);
const pale = BR.analyze('urine', F.px, F.w, F.h).suggest;
assert.ok(pale >= 3 && pale <= 5, 'pale yellow reads 3 to 5, got ' + pale);
F = tint(F, [1, 0.93, 0.78]);
const warm = BR.analyze('urine', F.px, F.w, F.h);
assert.ok(Math.abs(warm.suggest - pale) <= 1, 'warm light shifts at most one shade');
F = frame(160, 120, [238, 238, 234]); paint(F, inBox(F), [205, 145, 52]);
assert.ok(BR.analyze('urine', F.px, F.w, F.h).suggest >= 7);
F = frame(160, 120, [40, 40, 40]); paint(F, inBox(F), [40, 38, 30]);
const dim = BR.analyze('urine', F.px, F.w, F.h);
assert.equal(dim.suggest, null, 'dim light gives no shade');
F = frame(160, 120, [40, 200, 40]); paint(F, inBox(F), [60, 190, 50]);
assert.equal(BR.analyze('urine', F.px, F.w, F.h).suggest, null, 'tinted light gives no shade');

// Stool: one long smooth log, scattered lumps, nothing, brown water.
const bowl = [232, 232, 228], brown = [110, 72, 40];
F = frame(160, 160, bowl); paint(F, (x, y) => ((x - 80) / 34) ** 2 + ((y - 80) / 9) ** 2 <= 1, brown);
let r = BR.analyze('stool', F.px, F.w, F.h);
assert.equal(r.suggest, 4, 'smooth log reads type 4: ' + JSON.stringify(r.raw));
F = frame(160, 160, bowl);
[[55, 55], [100, 60], [70, 100], [105, 104], [82, 80]].forEach(([cx, cy]) => paint(F, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= 36, brown));
r = BR.analyze('stool', F.px, F.w, F.h);
assert.equal(r.suggest, 1, 'scattered lumps read type 1: ' + JSON.stringify(r.raw));
const rot = (t, a, b) => (x, y) => { const dx = (x - 80) * Math.cos(t) + (y - 80) * Math.sin(t), dy = -(x - 80) * Math.sin(t) + (y - 80) * Math.cos(t); return (dx / a) ** 2 + (dy / b) ** 2 <= 1; };
for (const t of [0.3, 0.8, 1.2]) { F = frame(160, 160, bowl); paint(F, rot(t, 34, 9), brown); assert.equal(BR.analyze('stool', F.px, F.w, F.h).suggest, 4, 'tilted log ' + t); }
F = frame(160, 160, bowl); [50, 62, 74, 86, 98, 110].forEach(cx => paint(F, (x, y) => (x - cx) ** 2 + (y - 80) ** 2 <= 64, brown));
assert.equal(BR.analyze('stool', F.px, F.w, F.h).suggest, 2, 'lumpy log');
F = frame(160, 160, bowl); paint(F, (x, y) => rot(0, 34, 9)(x, y) && !([60, 72, 84, 96].some(c => Math.abs(x - c) <= 1 && y < 76)), brown);
assert.equal(BR.analyze('stool', F.px, F.w, F.h).suggest, 3, 'cracked log');
F = frame(160, 160, bowl); [[60, 70], [100, 90]].forEach(([cx, cy]) => paint(F, (x, y) => ((x - cx) / 12) ** 2 + ((y - cy) / 9) ** 2 <= 1, brown));
assert.equal(BR.analyze('stool', F.px, F.w, F.h).suggest, 5, 'soft blobs');
F = frame(160, 160, bowl);
assert.equal(BR.analyze('stool', F.px, F.w, F.h).suggest, null);
// 0.38: pale tan water could be dark urine, so it is not called watery stool; only clearly brown water is.
F = frame(160, 160, bowl); paint(F, inBox(F), [190, 160, 120]);
assert.equal(BR.analyze('stool', F.px, F.w, F.h).suggest, null, 'tan water is not stool');
F = frame(160, 160, bowl); paint(F, inBox(F), [150, 100, 60]);
assert.equal(BR.analyze('stool', F.px, F.w, F.h).suggest, 7, 'clearly brown water');
// A grey drain hole and a grey shadow in clear or yellow water are not stool.
F = frame(160, 160, bowl); paint(F, inBox(F), [236, 237, 232]); paint(F, (x, y) => ((x - 80) / 14) ** 2 + ((y - 80) / 14) ** 2 <= 1, [70, 72, 74]);
paint(F, (x, y) => x >= 44 && x < 60 && y >= 50 && y < 110, [150, 152, 150]);
let none = BR.analyze('stool', F.px, F.w, F.h);
assert.equal(none.suggest, null, 'drain hole and shadow are not stool'); assert.ok(none.none);
F = frame(160, 160, bowl); paint(F, inBox(F), [240, 222, 140]); paint(F, (x, y) => ((x - 80) / 14) ** 2 + ((y - 80) / 14) ** 2 <= 1, [60, 60, 58]);
let both = BR.analyzeBoth(F.px, F.w, F.h);
assert.equal(both.stool.suggest, null, 'urine only: no stool suggested'); assert.ok(both.stool.none);
assert.ok(both.urine.suggest >= 2, 'urine only: the shade is still read');
console.log('Photo helper: urine shades, white balance, dim light, stool shapes passed');

// Store: both types validate, flags are a list, out-of-range is refused.
const S = LS.migrate({ days: {} });
assert.throws(() => LS.add(S, 'stool', { bristol: 8 }), /Check/);
assert.throws(() => LS.add(S, 'urine', { color: 0 }), /Check/);
const a = LS.add(S, 'stool', { bristol: 4, flags: ['Urgent'], via: 'tap' }, { at: '2026-11-02T08:10' });
LS.add(S, 'stool', { bristol: 6 }, { at: '2026-11-02T15:00' });
LS.add(S, 'urine', { color: 3 }, { at: '2026-11-02T09:00' });
LS.add(S, 'urine', { color: 5, flags: ['Woke me up'] }, { at: '2026-11-02T23:40' });
LS.add(S, 'urine', { color: 6 }, { at: '2026-11-03T03:10' });
LS.add(S, 'urine', { color: 2 }, { at: '2026-11-03T09:10' });
assert.deepStrictEqual(a.flags, ['Urgent']);
LS.update(S, a.id, { flags: undefined, bristol: 3 });
assert.equal(LS.find(S, a.id).flags, undefined);
assert.deepStrictEqual(BR.dayStats(LS.forDay(S, '2026-11-02')), { stool: 4.5, bm: 2, urine: 4, pee: 2 });
assert.deepStrictEqual(BR.dayStats(LS.forDay(S, '2026-11-05')), { stool: null, bm: null, urine: null, pee: null });
// Night of Nov 2 → 3: the flagged 23:40 trip and the 03:10 one; the 09:10 one is morning.
assert.equal(BR.nightTrips(LS.forDay(S, '2026-11-02'), LS.forDay(S, '2026-11-03')), 2);
assert.equal(BR.nightTrips(LS.forDay(S, '2026-11-02'), LS.forDay(S, '2026-11-03'), '2026-11-02T23:00:00-07:00', '2026-11-03T06:30:00-07:00'), 2);
assert.equal(BR.nightTrips(LS.forDay(S, '2026-11-02'), LS.forDay(S, '2026-11-03'), '2026-11-03T00:30:00-07:00', '2026-11-03T02:00:00-07:00'), 1);
assert.equal(BR.nightTrips([], []), null);
assert.ok(LS.files(S).find(x => x.name === 'lumen-log.csv').text.includes('stool'));

// Comparisons feed: bathroom numbers are outcomes only on days with entries, night trips are a factor.
const read = () => ({ sleep: { score: null }, readiness: { score: null, parts: [] } });
const row = OP.collect(S, '2026-11-02', read);
assert.equal(row.data['Stool type'].v, 4.5);
assert.equal(row.data['Urine color'].v, 4);
assert.equal(row.factors['Night urinations'], 2);
const empty = OP.collect(S, '2026-11-05', read);
assert.equal(empty.data['Stool type'], undefined);
assert.equal(empty.factors['Night urinations'], undefined);
console.log('Bathroom store, day numbers, night trips and comparisons passed');

// One photo, both readings (0.31): a log in yellow water gives a type and a shade; clear water gives no urination;
// yellow water with nothing in it gives no stool; brown water gives type 7 and no shade.
{
  const box = F => (x, y) => x >= 40 && x < 120 && y >= 40 && y < 120, log = (x, y) => Math.abs(x - 80) < 30 && Math.abs(y - 80) < 9;
  let G = frame(160, 160, [238, 238, 234]); paint(G, box(G), [240, 222, 140]); paint(G, log, [110, 70, 40]);
  let b = BR.analyzeBoth(G.px, G.w, G.h);
  assert.equal(b.stool.suggest, 4); assert.ok(b.urine.suggest >= 4, 'shade read around the stool');
  G = frame(160, 160, [238, 238, 234]); paint(G, box(G), [236, 237, 232]); paint(G, log, [110, 70, 40]);
  b = BR.analyzeBoth(G.px, G.w, G.h);
  assert.equal(b.stool.suggest, 4); assert.equal(b.urine.suggest, null, 'clear water is not a urination');
  G = frame(160, 160, [238, 238, 234]); paint(G, box(G), [240, 222, 140]);
  b = BR.analyzeBoth(G.px, G.w, G.h);
  assert.equal(b.stool.suggest, null, 'no stool in plain yellow water'); assert.ok(b.urine.suggest >= 4);
  G = frame(160, 160, [238, 238, 234]); paint(G, box(G), [150, 110, 80]);
  b = BR.analyzeBoth(G.px, G.w, G.h);
  assert.equal(b.urine.suggest, null, 'brown water hides the shade');
  console.log('One photo reads both passed');
}

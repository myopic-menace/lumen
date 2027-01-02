// Lumen's breathing rate (ring.js, breaths) against the breathing belts of open sleep lab nights. node check.js <js folder>
const R = require('../../assets/web/js/ring.js'), fs = require('fs'), dir = process.argv[2];
const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], off = [];
let nights = 0, blank = 0, unclear = 0;
for (const f of fs.readdirSync(dir).filter(x => /^r\d/.test(x))) {
  const o = JSON.parse(fs.readFileSync(dir + '/' + f)), ref = o.ref.filter((x, i) => x !== null && o.sl[i]);
  // The belts have to agree over 2.5 hours and 40% of the sleep, most of it near one rate.
  if (ref.length < 150 || ref.length < 0.4 * o.sl.filter(Boolean).length) continue;
  const want = med(ref); if (ref.filter(x => Math.abs(x - want) < 2).length < 0.7 * ref.length) { unclear++; continue; }
  const a = o.sl.indexOf(true) * 60, z = o.sl.lastIndexOf(true) * 60 + 60, b = o.b.filter(x => x[0] >= a && x[0] <= z), size = med(b.map(x => x[2]));
  const got = R.breaths(b.map(x => [x[0], x[1], Math.max(1, Math.round(x[2] / size * 200))])).rate; nights++;
  if (got === null) blank++; else off.push(got - want);
}
console.log({ nights, unclear, blank, bias: +med(off).toFixed(2), middleMiss: +med(off.map(Math.abs)).toFixed(2), within1: off.filter(x => Math.abs(x) <= 1).length, of: off.length });

// A night Lumen had to estimate stops at 90. Lower scores, measured nights and the old rules stay as they were.
const assert = require('node:assert/strict'), SC = require('../assets/web/js/score.js'), PO = require('../assets/web/js/points.js');
const T = '2026-12-20';
function days(h, eff, from) {
  const D = {};
  for (let i = 0; i < 20; i++) { const d = SC.addDays(T, -i); D[d] = { src: 'ring', sleepSource: 'ring', total: h * 3600, efficiency: eff, latency: 600, bedStart: SC.addDays(d, -1) + 'T22:45:00-07:00', bedEnd: d + 'T06:50:00-07:00' }; if (from) D[d].sleepFrom = from; }
  return D;
}
const S = (h, e, f, g) => SC.sleepScore(days(h, e, f), T, Object.assign({ sleep: 8 }, g));
assert.equal(S(7.5, 95).score, 100); assert.equal(S(7.5, 95).held, undefined);
for (const f of ['heart', 'motion']) { const x = S(7.5, 95, f); assert.equal(x.score, 90); assert.equal(x.held, 100); assert.ok(x.notes.some(n => /stops at 90/.test(n))); }
for (let h = 4; h <= 10; h += 0.25) for (const e of [75, 85, 90, 96]) {
  const raw = S(h, e).score, est = S(h, e, 'heart');
  assert.equal(est.score, Math.min(90, raw)); assert.equal(est.held, raw > 90 ? raw : undefined);
  assert.equal(S(h, e, 'heart', { rules: 'before' }).score, S(h, e, null, { rules: 'before' }).score);
}
// The points add up, and the limit is never put down to a short night.
const x = S(7, 95, 'heart'), w = PO.week([x, x, x, x]), got = w.parts.reduce((t, p) => t + p.got, 0);
assert.ok(Math.abs(got - w.cap - 90) < .51); assert.ok(Math.abs(w.cap - w.est) < .51);
const p = PO.pick(w); assert.ok(!p || p.k !== 'Total sleep' || p.gain <= w.parts[0].miss + .51);
const y = S(5.5, 95, 'heart'), v = PO.week([y, y, y, y]); assert.equal(v.est, 0); assert.ok(v.cap > 0); assert.equal(PO.pick(v).k, 'Total sleep');
console.log('math-estcap: ok');
// The pages say it: the night's own sheet and the week's points.
const P = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
const s = LS.migrate({ days: days(7.5, 95, 'heart') });
const a = (P.app || P)(s, { clock: { now: new Date(T + 'T12:00:00').getTime() } });
a.ring('sleep');
const show = process.argv[2] ? console.log : () => {};
show(a.text().slice(-1800));
assert.match(a.text(), /An estimated night stops at 90\./); assert.match(a.text(), /This night was estimated, so it stops at 90\./);
a.back(); a.tab('trends'); a.click('vpts', 'sleep'); show(a.text().slice(-900));
assert.match(a.text(), /Estimated nights −\d/); assert.doesNotMatch(a.text(), /Short nights/);
assert.deepEqual(a.errors, []);
console.log('math-estcap: pages ok');

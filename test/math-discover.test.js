// Discoveries: a tag's difference is only called one when it clears the bar for chance.
const assert = require('assert'), path = '../assets/web/js/';
const LS = require(path + 'store.js'), IN = require(path + 'insights.js'), OP = require(path + 'optimize.js'), SC = require(path + 'score.js');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const END = '2026-11-30';
function run(effect) {
  const s = LS.migrate({ days: {} }), V = {};
  LS.setTagRule(s, 'Bath', 'occasional', '2026-10-01');
  for (let i = 0; i < 60; i++) {
    const d = SC.addDays(END, -i), yes = i % 4 === 0;
    if (yes) LS.setDayTag(s, 'Bath', 'yes', d, d + 'T19:00');
    V[SC.addDays(d, 1)] = 420 + 40 * gauss() + (yes ? effect : 0);
  }
  const q = IN.compare(s, { sleep: d => V[d] ?? null, hrv: () => null }, END, 60).find(x => x.id.startsWith('tagSleep:'));
  return { q, clear: Math.abs(q.diff) > OP.bar(q.df + 1) * q.se };
}
let wrong = 0, found = 0; const N = 300;
for (let i = 0; i < N; i++) { if (run(0).clear) wrong++; if (run(75).clear) found++; }
assert.ok(wrong <= N * 0.02, 'chance is named too often: ' + wrong);
assert.ok(found >= N * 0.9, 'a real 75 minutes is missed: ' + found);
const { q } = run(0), n = q.groups.map(g => g.n);
assert.ok(q.se > 0 && q.df >= Math.min(...n) - 1 && q.df <= n[0] + n[1] - 2, 'Welch degrees of freedom stay between the smaller side and both');
console.log('math-discover ok', { wrong, found, of: N });

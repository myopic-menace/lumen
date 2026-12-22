// Today's movement while the day is still going: the last 7 days, with the day about to leave fading out.
const assert = require('assert');
const SC = require('../assets/web/js/score.js');
let pass = 0; function t(name, fn) { try { fn(); pass++; } catch (e) { console.error('FAIL ' + name); throw e; } }
const d = '2026-12-16', at = n => SC.addDays(d, n);
const days = () => { const o = {}; for (let i = -10; i < 0; i++) o[at(i)] = { steps: 9000, activeCal: 500 }; o[d] = { steps: 200, activeCal: 10 }; return o; };
const some = x => x < d ? { mod: 30, vig: 5, str: 8 } : null;
const live = (o, f, g) => SC.activityLive(o, d, Object.assign({ train: some }, g), f);

t('early morning starts where yesterday ended', () => {
  const a = live(days(), 0.02), y = SC.activity(days(), at(-1), { train: some });
  assert.ok(Math.abs(a.score - y.score) <= 1, a.score + ' ' + y.score); assert.ok(a.live && !y.live);
  assert.ok(/last 7 days/.test(a.notes[0]));
});
t('the oldest day fades, never drops', () => {
  const s = [0, 0.25, 0.5, 0.75, 1].map(f => live(Object.assign(days(), { [d]: { steps: 9000 * f } }), f).score);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] <= s[i - 1] && s[i - 1] - s[i] <= 6, s.join(','));
});
t('a workout today counts at once', () => {
  const g = { train: x => x === d ? { mod: 40, vig: 0, str: 0 } : some(x) };
  assert.ok(live(days(), 0.5, g).score > live(days(), 0.5).score);
});
t('no steps yet today is not a quiet day', () => {
  const o = days(); delete o[d]; const p = live(o, 0.5).parts.find(x => x.k === 'Steps'); assert.strictEqual(p.v, '9,000 a day');
});
t('a rest day does not pause the score', () => { assert.ok(live(days(), 0.5, { restOn: x => x === d }).score > 0); });
t('no steps at all leaves the workouts to score; neither gives no score', () => {
  const o = days(); Object.keys(o).forEach(k => delete o[k].steps);
  const a = live(o, 0.5); assert.ok(a.score > 0 && a.parts[2].score === null); assert.strictEqual(live(o, 0.5, { train: () => null }).score, null);
  assert.strictEqual(SC.activityLive({}, d, {}, 0.3), null);
});
console.log(pass + ' live movement tests passed');

// Today's movement score as a rolling 24 hours: yesterday's steps and active calories fade out across the day.
const assert = require('assert');
const SC = require('../assets/web/js/score.js');
let pass = 0; function t(name, fn) { try { fn(); pass++; } catch (e) { console.error('FAIL ' + name); throw e; } }
const goals = { steps: 8000, cal: 400 };
const y = '2026-12-15', d = '2026-12-16';

t('early morning is not zero: most of yesterday carries over', () => {
  const days = { [y]: { steps: 9000, activeCal: 500 }, [d]: { steps: 200, activeCal: 10 } };
  const a = SC.activityLive(days, d, goals, 0.28); // about 6:40 AM
  assert.ok(a.score >= 80, 'score ' + a.score);
  assert.ok(a.live);
  assert.ok(/last 24 hours/.test(a.notes[0]));
  assert.ok(/from yesterday/.test(a.parts[0].v));
});
t('the carry-over fades and is gone by the end of the day', () => {
  const days = { [y]: { steps: 9000, activeCal: 500 }, [d]: { steps: 2000, activeCal: 100 } };
  const s = [0, 0.25, 0.5, 0.75, 1].map(f => SC.activityLive(days, d, goals, f).score);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] <= s[i - 1], s.join(','));
  const end = SC.activityLive(days, d, goals, 1);
  assert.strictEqual(end.score, Math.round(0.6 * 25 + 0.4 * 25));
  assert.ok(!end.notes.some(n => /last 24 hours/.test(n)));
  assert.ok(!/from yesterday/.test(end.parts[0].v));
});
t('the day\'s own score is unchanged (Trends and history keep it)', () => {
  const days = { [y]: { steps: 9000, activeCal: 500 }, [d]: { steps: 2000, activeCal: 100 } };
  const own = SC.activity(days, d, goals);
  assert.strictEqual(own.score, Math.round(0.6 * 25 + 0.4 * 25));
  assert.ok(!own.live);
});
t('no reading today yet: carry-over only, said plainly', () => {
  const days = { [y]: { steps: 8000, activeCal: 400 } };
  const a = SC.activityLive(days, d, goals, 0.5);
  assert.strictEqual(a.score, 50);
  assert.ok(a.notes.some(n => /No readings yet today/.test(n)));
});
t('no yesterday: today alone, no carry note', () => {
  const days = { [d]: { steps: 4000, activeCal: 200 } };
  const a = SC.activityLive(days, d, goals, 0.2);
  assert.strictEqual(a.score, 50);
  assert.ok(!a.notes.some(n => /last 24 hours/.test(n)));
});
t('nothing on either day is null; a rest day pauses the score', () => {
  assert.strictEqual(SC.activityLive({}, d, goals, 0.3), null);
  const days = { [y]: { steps: 9000, activeCal: 500 }, [d]: { steps: 200, activeCal: 10 } };
  assert.strictEqual(SC.activityLive(days, d, Object.assign({ rest: true }, goals), 0.3).score, null);
});
t('the 24-hour total is capped at 100 per part', () => {
  const days = { [y]: { steps: 30000, activeCal: 2000 }, [d]: { steps: 30000, activeCal: 2000 } };
  assert.strictEqual(SC.activityLive(days, d, goals, 0.1).score, 100);
});
console.log(pass + ' live movement tests passed');

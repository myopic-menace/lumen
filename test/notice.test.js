/* Patterns, the one suggestion and the forecast (notice.js). Every history here is made up, with a planted effect
   or with none, so the test knows what should and should not be found. */
'use strict';
const assert = require('assert');
const NT = require('../assets/web/js/notice.js');

let n = 0;
function test(name, f) { f(); n++; }
// A small seeded generator, so the made-up nights are the same on every run.
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function noise(r, sd) { return (r() + r() + r() - 1.5) * 2 * sd; }
const END = '2026-12-13';
const pad = x => (x < 10 ? '0' : '') + x;
/* len nights ending on END. f(i, day, r) returns { bed: minutes after midnight (may pass 1440), sleep: hours, steps, hrv, src }
   or null for a missing night. */
function history(len, f, seed) {
  const days = {}, r = rng(seed || 7);
  for (let i = len - 1; i >= 0; i--) {
    const d = NT.addDays(END, -i), x = f(len - 1 - i, d, r);
    if (!x) continue;
    const bed = Math.round(x.bed), prev = NT.addDays(d, -1), late = bed >= 1440;
    days[d] = { sleepSource: x.src || 'ring', total: Math.round(x.sleep * 3600), bedStart: (late ? d : prev) + 'T' + pad(Math.floor((bed % 1440) / 60)) + ':' + pad(bed % 60) + ':00',
      hrv: x.hrv, hrvSource: x.src || 'ring', steps: x.steps, stepsSource: x.src || 'ring' };
  }
  return days;
}
const weekend = d => [0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay());
// Steady bedtime on most nights; an off night is 80 minutes late. When `effect` is set, an off night loses that many hours.
function steadyHistory(effect, len, seed, from) {
  return history(len || 120, (i, d, r) => {
    const off = r() < 0.27, bed = 23 * 60 + (off ? 80 : 0) + noise(r, 6);
    return { bed, sleep: 7.2 - (off && i >= (from || 0) ? effect : 0) + noise(r, 0.35), steps: 7000 + Math.round(noise(r, 1500)), hrv: 45 + Math.round(noise(r, 4)) };
  }, seed);
}

test('a planted pattern is found, with its size, range and the nights it was checked on', () => {
  const P = NT.patterns(steadyHistory(0.6), END), p = P.list.find(x => x.k === 'steady-sleep');
  assert.strictEqual(p.status, 'held'); assert.strictEqual(p.good, true);
  assert.ok(p.diff > 0.35 && p.diff < 0.85, 'the later nights show about the planted 36 minutes: ' + p.diff);
  assert.ok(p.lo > 0 && p.lo < p.diff && p.hi > p.diff, 'the range is around the estimate and leaves zero out');
  assert.ok(p.early.to < p.late.from, 'the later nights come after the earlier ones');
  assert.ok(p.late.on >= NT.MIN_SIDE && p.late.off >= NT.MIN_SIDE);
  const d = NT.describe(p);
  assert.strictEqual(d.text, 'On nights when your bedtime was within 30 minutes of your usual, you tended to sleep longer.');
  assert.ok(/^About \d+ min longer, somewhere between \d+ min and (\d+ min|\dh \d\dm)\.$/.test(d.size), d.size);
  assert.ok(/then checked on later nights it was not picked from/.test(d.evidence) && /steady nights against \d+ others/.test(d.evidence));
  assert.ok(/not proof of what caused it/.test(d.caution));
  assert.ok(!/will|causes|because|should|must|diagnos|treat/i.test(d.text + d.size + d.evidence), 'tentative words only');
});

test('with no effect planted, nothing is reported and nothing is suggested', () => {
  let held = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const P = NT.patterns(steadyHistory(0, 120, seed), END);
    held += P.held.length;
    if (!P.held.length) assert.strictEqual(NT.suggestion(P), null);
  }
  assert.ok(held <= 2, 'across 30 made-up histories with no effect (120 comparisons), at most a couple pass by chance: ' + held);
  const p = NT.patterns(steadyHistory(0, 120, 3), END).list[0];
  assert.strictEqual(NT.describe(p).text, 'No clear pattern.');
});

test('a pattern seen early that is gone in the later nights is not reported', () => {
  // the effect exists only in the first 60 nights
  const days = history(120, (i, d, r) => {
    const off = r() < 0.27, bed = 23 * 60 + (off ? 80 : 0) + noise(r, 6);
    return { bed, sleep: 7.2 - (off && i < 60 ? 0.7 : 0) + noise(r, 0.3), steps: 7000, hrv: 45 };
  }, 11);
  const p = NT.patterns(days, END).list.find(x => x.k === 'steady-sleep');
  assert.ok(p.early.diff > 0.3, 'it was there early: ' + p.early.diff);
  assert.strictEqual(p.status, 'unclear');
  assert.strictEqual(NT.suggestion(NT.patterns(days, END)), null);
});

test('too few nights is said plainly, and is not a finding', () => {
  const P = NT.patterns(steadyHistory(0.6, 24), END), p = P.list[0];
  assert.strictEqual(p.status, 'thin'); assert.strictEqual(P.held.length, 0);
  assert.ok(/Needs 6 nights of each kind/.test(NT.describe(p).evidence));
  assert.strictEqual(NT.suggestion(P), null);
  assert.deepStrictEqual(NT.patterns({}, END).held, []);
});

test('missing nights are left out, never counted as short nights or zero steps', () => {
  const full = steadyHistory(0.6), gappy = JSON.parse(JSON.stringify(full));
  let k = 0; Object.keys(gappy).sort().forEach(d => { if (++k % 9 === 0) delete gappy[d]; });
  const R = NT.rows(gappy, END);
  assert.ok(R.some(x => x.sleep === null && x.steps === null && x.bed === null));
  assert.ok(R.every(x => x.sleep === null || x.sleep > 4));
  const p = NT.patterns(gappy, END).list.find(x => x.k === 'steady-sleep');
  assert.strictEqual(p.status, 'held');
  assert.ok(p.nights < NT.patterns(full, END).list.find(x => x.k === 'steady-sleep').nights);
});

test('readings from another source are not mixed in', () => {
  // the last 30 nights come from another source that reads an hour longer: that is not a change in the person
  const days = history(120, (i, d, r) => {
    const off = r() < 0.27, other = i >= 90;
    return { bed: 23 * 60 + (off ? 80 : 0) + noise(r, 6), sleep: 7.2 + (other ? 1 : 0) + noise(r, 0.3), steps: 7000, hrv: 45, src: other ? 'health connect' : 'ring' };
  }, 5);
  const p = NT.patterns(days, END).list.find(x => x.k === 'steady-sleep');
  assert.strictEqual(p.src, 'ring');
  assert.ok(p.late.to <= NT.addDays(END, -30), 'only the ring nights are compared: ' + p.late.to);
  assert.notStrictEqual(p.status, 'held');
});

test('an active day is matched with the night that followed, and today is left out', () => {
  const days = history(120, (i, d, r) => {
    const act = r() < 0.5;
    return { bed: 23 * 60 + noise(r, 8), sleep: 7 + noise(r, 0.3), steps: act ? 9500 : 5200, hrv: 45, act };
  }, 9);
  // plant: the night after an active day is 30 minutes longer
  const ds = Object.keys(days).sort();
  for (let i = 1; i < ds.length; i++) if (days[ds[i - 1]].steps > 8000) days[ds[i]].total += 1800;
  days[END].steps = 40; // today has barely started
  const P = NT.patterns(days, END), p = P.list.find(x => x.k === 'active-sleep');
  assert.strictEqual(p.status, 'held');
  assert.ok(p.diff > 0.3 && p.diff < 0.7, String(p.diff));
  assert.ok(P.usualSteps > 5000, 'today\'s unfinished count is not part of "usual": ' + P.usualSteps);
  assert.strictEqual(NT.describe(p).text, 'After days at or above your usual steps, you tended to sleep longer that night.');
  const s = NT.suggestion(P);
  assert.strictEqual(s.k, 'active-sleep');
  assert.ok(/^A day at or above your usual [\d,]+ steps\.$/.test(s.text) && /^You already did on \d of your last 7 days\. After days like that, you tended to sleep about \d+ min longer\.$/.test(s.sub), s.text + ' ' + s.sub);
});

test('the suggestion is one thing the person already does, and can be put away', () => {
  const P = NT.patterns(steadyHistory(0.6), END), s = NT.suggestion(P);
  assert.strictEqual(s.k, 'steady-sleep');
  assert.ok(/^Bed between \d+:\d\d and \d+:\d\d [AP]M tonight\.$/.test(s.text), s.text);
  assert.ok(/^You already did on \d of your last 7 nights\. On nights like that, you tended to sleep about \d+ min longer\.$/.test(s.sub), s.sub);
  assert.strictEqual(s.to - s.from, 60);
  assert.ok(Math.abs((s.from + s.to) / 2 - 23 * 60) < 15, 'the window is around the usual bedtime');
  assert.strictEqual(NT.suggestion(P, { until: NT.addDays(END, 3) }), null);
  // 37.4: a suggestion hidden for good never comes back, whatever the Not now date says; others are untouched.
  const live = NT.suggestion(P);
  assert.ok(live && live.k);
  assert.strictEqual(NT.suggestion(P, null, { [live.k]: 1 }), null);
  assert.strictEqual(NT.suggestion(P, { until: NT.addDays(END, -30) }, { [live.k]: 1 }), null);
  assert.strictEqual(NT.suggestion(P, null, { 'some-other-pattern': 1 }).k, live.k);
  assert.ok(NT.suggestion(P, { until: NT.addDays(END, -1) }));
  assert.ok(!/must|should|have to|need to|log |experiment/i.test(s.text + s.sub));
});

test('a pattern in the unhelpful direction is reported as seen, and never turned into a suggestion', () => {
  // steady nights are the shorter ones here
  const days = history(120, (i, d, r) => {
    const off = r() < 0.27;
    return { bed: 23 * 60 + (off ? -80 : 0) + noise(r, 6), sleep: 7 + (off ? 0.7 : 0) + noise(r, 0.3), steps: 7000, hrv: 45 };
  }, 4);
  const P = NT.patterns(days, END), p = P.list.find(x => x.k === 'steady-sleep');
  assert.strictEqual(p.status, 'held'); assert.strictEqual(p.good, false);
  assert.ok(/you tended to sleep less\.$/.test(NT.describe(p).text));
  assert.strictEqual(NT.suggestion(P), null);
});

// Weekend nights run long by `extra` hours.
function weekHistory(extra, sd, len, seed) {
  return history(len || 120, (i, d, r) => ({ bed: 23 * 60 + noise(r, 8), sleep: 6.8 + (weekend(d) ? extra : 0) + noise(r, sd), steps: 7000, hrv: 45 }), seed || 21);
}

test('a forecast is shown only after it beats the plain average on nights it had not seen', () => {
  const days = weekHistory(1.5, 0.2), F = NT.forecast(days, END);
  assert.strictEqual(F.status, 'ok');
  assert.ok(F.n >= 14 && F.mae < 0.95 * F.baseMae, F.mae + ' vs ' + F.baseMae);
  assert.strictEqual(F.target, '2026-12-14'); assert.strictEqual(F.weekend, false); // tonight ends on a Monday
  assert.ok(F.value > 6.4 && F.value < 7.3, 'a weeknight estimate, below the all-nights average: ' + F.value);
  assert.ok(F.lo < F.value && F.hi > F.value && F.hi - F.lo < 2.5, 'it comes with a range');
  const t = NT.forecastText(F);
  assert.ok(/^About \dh \d\dm asleep tonight$/.test(t.head) && /^Likely between \dh \d\dm and \dh \d\dm\./.test(t.range));
  assert.ok(/An estimate, not a measurement/.test(t.text) && /nights it had not seen/.test(t.text) && /against \d+ min for your plain four-week average/.test(t.text));
  // after midnight the caller names the night already under way; the estimate is the same one
  assert.strictEqual(NT.forecast(days, '2026-12-14', undefined, '2026-12-14').value, F.value);
  // on a Friday the same history gives a longer estimate
  const fri = NT.forecast(days, '2026-12-11');
  assert.strictEqual(fri.weekend, true); assert.ok(fri.value > F.value + 0.5);
});

test('when it is no better than the plain average, there is no forecast', () => {
  let shown = 0;
  for (let seed = 1; seed <= 20; seed++) if (NT.forecast(weekHistory(0, 0.6, 120, seed), END).status === 'ok') shown++;
  assert.ok(shown <= 2, 'pure noise rarely earns a forecast: ' + shown);
  const F = NT.forecast(weekHistory(0, 0.6, 120, 2), END);
  assert.strictEqual(F.status, 'abstain'); assert.strictEqual(F.value, undefined);
  assert.ok(/That is not better, so Lumen shows no forecast\.$/.test(NT.forecastText(F).text));
});

test('each check uses only earlier nights', () => {
  const days = weekHistory(1.5, 0.2), cut = NT.addDays(END, -20);
  const early = {}; Object.keys(days).forEach(d => { if (d <= cut) early[d] = days[d]; });
  const A = NT.forecast(early, cut), B = NT.forecast(days, cut);
  assert.deepStrictEqual(A, B, 'nights after the day asked about change nothing');
  const changed = JSON.parse(JSON.stringify(days)); changed[END].total = 3600;
  assert.strictEqual(NT.forecast(changed, NT.addDays(END, -1)).value, NT.forecast(days, NT.addDays(END, -1)).value);
});

test('too few nights means no forecast yet', () => {
  const F = NT.forecast(weekHistory(1.5, 0.2, 20), END);
  assert.strictEqual(F.status, 'thin'); assert.ok(F.need > 0);
  assert.ok(/^No forecast yet$/.test(NT.forecastText(F).head));
  assert.strictEqual(NT.forecast({}, END).status, 'thin');
});

console.log(n + ' notice tests passed');

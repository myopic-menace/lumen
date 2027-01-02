/* Readiness baseline across a ring switch, and early illness signs (score.js). Synthetic nights only. */
'use strict';
const assert = require('assert');
const SC = require('../assets/web/js/score.js');

let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const day = i => SC.addDays('2026-12-14', i);
function night(src, extra) {
  return Object.assign({ total: 27000, timeInBed: 28800, efficiency: 93, latency: 600, bedStart: '2026-12-13T22:30', bedEnd: '2026-12-14T06:30',
    hrv: 50, hrAvg: 55, hrvSource: src, hrSource: src, hrvCount: 50, hrCount: 50, sleepSource: src, src: src === 'export' ? 'export' : 'ring' }, extra || {});
}

t('the first nights on Lumen use the maker export as their normal, and say so', () => {
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('export', { hrv: 48 + (i % 3), hrAvg: 56 });
  days[day(0)] = night('ring');
  const r = SC.readiness(days, day(0));
  assert.ok(r.score !== null);
  assert.ok(r.notes.some(x => /ring maker's app until Lumen has a week/.test(x)));
});

t('once Lumen has a week of its own, only its own nights count', () => {
  const days = {};
  for (let i = -30; i < -8; i++) days[day(i)] = night('export', { hrv: 90 });
  for (let i = -8; i < 0; i++) days[day(i)] = night('ring', { hrv: 50 });
  days[day(0)] = night('ring', { hrv: 50 });
  const r = SC.readiness(days, day(0));
  assert.ok(!r.notes.some(x => /ring maker/.test(x)));
  assert.ok(!r.notes.some(x => /below your normal/.test(x)));
});

t('the maker app through Health Connect joins once registered', () => {
  const days = {};
  for (let i = -20; i < 0; i++) days[day(i)] = night('com.example.ringapp');
  days[day(0)] = night('ring');
  { const r = SC.readiness(days, day(0)); assert.ok(r.score === null || (r.early && r.parts[0].score === null && r.parts[1].score === null), 'no heart baseline is mixed in; at most an early estimate'); }
  SC.sameRing('com.example.ringapp');
  assert.ok(SC.readiness(days, day(0)).score !== null);
});

t('another app is never mixed in', () => {
  const days = {};
  for (let i = -20; i < 0; i++) days[day(i)] = night('com.other.watch');
  days[day(0)] = night('ring');
  { const r = SC.readiness(days, day(0)); assert.ok(r.score === null || (r.early && r.parts[0].score === null && r.parts[1].score === null), 'no heart baseline is mixed in; at most an early estimate'); }
});

t('two signs together flag possible illness; one alone does not', () => {
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { resp: 14, tempDev: 0 });
  days[day(0)] = night('ring', { tempDev: 0.7 });
  assert.strictEqual(SC.illness(days, day(0)).flag, false);
  days[day(0)] = night('ring', { tempDev: 0.7, resp: 15.5, hrAvg: 60 });
  const ill = SC.illness(days, day(0));
  assert.strictEqual(ill.flag, true); assert.strictEqual(ill.signs.length, 3);
  assert.ok(/^Possible early signs of illness/.test(SC.readiness(days, day(0)).notes[0]));
});

t('0.145: drinks the evening before keep the illness caution, and are only mentioned', () => {
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { resp: 14, tempDev: 0 });
  days[day(0)] = night('ring', { tempDev: 0.7, resp: 15.5, hrAvg: 60 });
  const ill = SC.illness(days, day(0), { drank: true });
  assert.strictEqual(ill.flag, true); assert.strictEqual(ill.drank, true);
  const r = SC.readiness(days, day(0), { drank: true });
  assert.match(r.notes[0], /^Possible early signs of illness: .* You also logged drinks the evening before\.$/); assert.ok(!/because|usually|cause/.test(r.notes[0]));
  assert.strictEqual(r.score, SC.readiness(days, day(0)).score); assert.ok(r.score <= 40);
  assert.strictEqual(SC.illness(days, day(0), { drank: true, rules: 'before' }).flag, false);
  // One sign after drinks is nothing to explain.
  days[day(0)] = night('ring', { tempDev: 0.7 });
  assert.strictEqual(SC.illness(days, day(0), { drank: true }).drank, false);
  assert.ok(!SC.readiness(days, day(0), { drank: true }).notes.some(x => /drinks/.test(x)));
});
t('0.145: the illness limit holds for every score with a number, an early estimate too', () => {
  const days = {}, no = { hrv: undefined, hrAvg: undefined, hrvSource: undefined, hrSource: undefined };
  for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { resp: 14, tempDev: 0 });
  for (const f of [{}, no, { hrv: undefined }, { hrAvg: undefined }, { hrCount: 2, hrvCount: 2 }]) {
    days[day(0)] = night('ring', Object.assign({ tempDev: 0.7, resp: 15.5 }, f)); const r = SC.readiness(days, day(0));
    assert.ok(r.score !== null && r.score <= 40, JSON.stringify(f) + ' ' + r.score); assert.match(r.notes[0], /illness/);
  }
  assert.strictEqual(SC.readiness(days, day(0)).early, true);
});
t('0.145: readiness is the same for two people who differ only in how low their heart rate runs', () => {
  const at = (hr, f) => { const days = {}; for (let i = -60; i < 0; i++) days[day(i)] = night('ring', { hrv: 50 + (i % 5), hrAvg: hr + (-i % 5) - 2, resp: 14, tempDev: 0 }); days[day(0)] = night('ring', Object.assign({ hrv: 50, hrAvg: hr, resp: 14, tempDev: 0 }, f)); return SC.readiness(days, day(0)).score; };
  assert.strictEqual(at(47), at(66)); assert.strictEqual(at(47, { hrAvg: 51 }), at(66, { hrAvg: 70 }));
  // Losing one heart signal on an ordinary night moves it by a few points, whatever the level.
  for (const hr of [47, 58, 70]) for (const k of ['hrAvg', 'hrv']) assert.ok(Math.abs(at(hr) - at(hr, { [k]: undefined })) <= 8, hr + ' without ' + k + ': ' + at(hr) + ' to ' + at(hr, { [k]: undefined }));
});
t('missing sleep latency cannot create a sleep score or inflate readiness', () => {
  const days={};
  for(let i=-8;i<0;i++) days[day(i)]=night('ring',{bedStart:null});
  const r=days[day(0)]={total:28800,latency:null,hrv:50,hrvSource:'ring'};
  assert.strictEqual(SC.sleepScore(days,day(0)).score,null);
  r.latency=0; r.efficiency=95;
  assert.ok(SC.sleepScore(days,day(0)).score>0);
});


t('0.67: a few nights in, readiness is an early estimate, marked so, with heart readings against the nights there are', () => {
  const days = {};
  for (let i = -2; i < 0; i++) days[day(i)] = night('ring', { stagesMissing: true, sleepFrom: 'heart' });
  days[day(0)] = night('ring', { stagesMissing: true, sleepFrom: 'heart' });
  const two = SC.readiness(days, day(0));
  assert.ok(two.score > 0 && two.early && two.partial && two.have === 2);
  assert.strictEqual(two.parts[0].score, null);
  assert.ok(two.notes.some(x => /^Estimate · .*has 2 so far/.test(x)));
  days[day(-3)] = night('ring');
  const three = SC.readiness(days, day(0));
  assert.ok(three.early && three.have === 3 && three.parts[0].score !== null && three.parts[1].score !== null);
  assert.strictEqual(SC.readiness({ [day(0)]: { steps: 10 } }, day(0)).score, null);
});
t('a usual workout after a quiet day is not called much more active than usual', () => {
  const said = last => { const days = {}; for (let i = -30; i <= 0; i++) days[day(i)] = night('ring', { activeCal: i === -1 ? last : i % 2 ? 420 : 200 }); return SC.readiness(days, day(0)).notes.some(x => /much more active/.test(x)); };
  assert.ok(!said(430)); assert.ok(said(700));
});
t('0.80: the shares listed under How scores work are the shares the score really uses', () => {
  const days = {}, listed = {};
  for (let i = -30; i <= 0; i++) days[day(i)] = night('ring', { hrv: 48 + (i % 3), tempDev: 0.1, resp: 14, steps: 9000 });
  const all = SC.day(days, day(0), { train: () => ({ mod: 20, vig: 5, str: 10 }) });
  const NAMES = { 'Total sleep': 'Night length' };
  [['Sleep', 'sleep'], ['Readiness', 'readiness'], ['Movement', 'activity']].forEach(([s, k]) => {
    let sum = 0;
    all[k].parts.forEach(p => {
      const m = SC.METHODS.find(x => x.k === (NAMES[p.k] || p.k) && x.w.indexOf(s) === 0); assert.ok(m, s + ': ' + p.k + ' is listed');
      assert.strictEqual(+/([\d.]+)%?$/.exec(m.w)[1], p.w); assert.strictEqual(/takes off/.test(m.w), !!p.off); assert.ok(p.score !== null, p.k); sum += p.off ? 0 : p.w;
    });
    assert.strictEqual(sum, 100); assert.ok(SC.to100(all[k].parts, {}).every(x => x.need), s + ': every part says what 100 takes');
  });
  assert.ok(!SC.METHODS.some(m => /^Activity /.test(m.w)), 'the third score has one name');
});
t('0.83: a length of time under an hour is said in minutes', () => {
  assert.strictEqual(SC.span(13 * 60), '13 min');
  assert.strictEqual(SC.span(59 * 60 + 40), '1h 00m', 'what rounds up to an hour is an hour');
  assert.strictEqual(SC.span(59 * 60 + 20), '59 min');
  assert.strictEqual(SC.span(80 * 60), '1h 20m');
  assert.strictEqual(SC.hm(13 * 60), '0h 13m', 'the table form is unchanged');
});
t('0.83: a night a few minutes under the plan is not called short; a real shortfall is, in plain minutes', () => {
  const short = m => SC.sleepScore({ [day(0)]: night('ring', { total: 8 * 3600 - m * 60 }) }, day(0), { sleep: 8 }).notes.filter(x => /short of your/.test(x));
  assert.deepStrictEqual(short(13), []);
  assert.deepStrictEqual(short(14), []);
  assert.deepStrictEqual(short(15), ['15 min short of your 8h 00m sleep goal.']);
  assert.deepStrictEqual(short(40), ['40 min short of your 8h 00m sleep goal.']);
  const nap = SC.sleepScore({ [day(0)]: night('ring', { total: 7 * 3600, napMin: 70 }) }, day(0), { sleep: 8 }); assert.ok(!nap.notes.some(x => /short of your/.test(x)), 'a nap made up the rest');
  assert.deepStrictEqual(short(95), ['1h 35m short of your 8h 00m sleep goal.']);
  assert.deepStrictEqual(short(-20), [], 'a longer night says nothing');
});
t('0.83: the recovery index says minutes under an hour', () => {
  const curve = at => { const c = []; for (let q = 0; q <= 20; q++) c.push([q * 50, 60 - (q * 50 === at ? 10 : 0)]); return c; };
  assert.strictEqual(SC.recoveryIndex({ hrNight: curve(100), timeInBed: 8 * 3600 }).text, 'lowest 48 min in');
  assert.strictEqual(SC.recoveryIndex({ hrNight: curve(500), timeInBed: 8 * 3600 }).text, 'lowest 4h 00m in');
});
t('0.83: a temperature difference is said in the unit the person reads, and flagged at the same point either way', () => {
  assert.strictEqual(SC.tempDiff(0.5), '+0.5 °C');
  assert.strictEqual(SC.tempDiff(0.5, true), '+0.9 °F');
  assert.strictEqual(SC.tempDiff(-0.25, true), '−0.5 °F');
  assert.strictEqual(SC.tempDiff(0, true), '+0.0 °F');
  const days = {};
  for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { tempDev: 0, resp: 14 });
  days[day(0)] = night('ring', { tempDev: 0.6, resp: 15.5 });
  const c = SC.readiness(days, day(0), {}), f = SC.readiness(days, day(0), { us: true });
  assert.strictEqual(c.parts.find(p => p.k === 'Body temperature').v, '+0.6 °C');
  assert.strictEqual(f.parts.find(p => p.k === 'Body temperature').v, '+1.1 °F');
  assert.strictEqual(c.score, f.score, 'the units change the words, never the score');
  assert.ok(c.notes.some(x => /temperature \+0\.6 °C and breathing 1\.5 breaths\/min faster/.test(x)), c.notes.join(' | '));
  assert.ok(f.notes.some(x => /temperature \+1\.1 °F and breathing 1\.5 breaths\/min faster/.test(x)) && !f.notes.some(x => /°C/.test(x)), f.notes.join(' | '));
  assert.deepStrictEqual(SC.illness(days, day(0), {}).flag, SC.illness(days, day(0), { us: true }).flag);
});
t('an ordinary night is good, not top; a high week backs up a high night; a poor night still scores low', () => {
  const days = {}, ord = i => night('ring', { hrv: 50 + (i % 5) - 2, hrAvg: 63 + (i % 3) - 1, tempDev: 0.05, activeCal: 400, activityHours: 18, total: 7.75 * 3600, efficiency: 89 });
  for (let i = -60; i <= 0; i++) days[day(i)] = ord(i + 60);
  days[day(0)] = Object.assign(ord(2), { hrAvg: 63 });
  const now = SC.readiness(days, day(0)).score, was = SC.readiness(days, day(0), { rules: 'before' }).score;
  assert.ok(was >= 68 && was <= 82, 'before ' + was); assert.ok(now >= 68 && now < 85, 'now ' + now);
  assert.strictEqual(SC.band(was), 'Good');
  days[day(0)] = Object.assign(ord(2), { hrv: 51, hrAvg: 62 });
  const high = SC.readiness(days, day(0)).score;
  for (let i = -6; i < 0; i++) days[day(i)].hrv = 53;
  assert.ok(SC.readiness(days, day(0)).score > high, 'a high week backs the night up');
  days[day(0)] = Object.assign(ord(2), { hrv: 40, hrAvg: 68 });
  for (let i = -6; i < 0; i++) days[day(i)].hrv = 50;
  assert.ok(SC.readiness(days, day(0)).score < 50, 'poor ' + SC.readiness(days, day(0)).score);
});
// Four 28-day cycles; the second half runs warmer, faster and with a lower HRV, as it does after ovulation.
function cycles() {
  const days = {}, side = d => { const c = (((Date.parse(d) - Date.parse(day(0))) / 864e5 + 20) % 28 + 28) % 28; return c < 12 ? 'before' : c > 15 ? 'after' : null; };
  for (let i = -112; i <= 0; i++) { const a = side(day(i)) === 'after', w = (i * 7 % 3); days[day(i)] = night('ring', { hrAvg: (a ? 58 : 54) + w * 0.4, hrv: (a ? 44 : 52) + w, tempDev: (a ? 0.35 : -0.1) + w * 0.02, resp: (a ? 14.6 : 14) + w * 0.05 }); }
  return { days, side };
}
t('0.133: nights after ovulation are compared with nights like them', () => {
  const { days, side } = cycles(), x = { side }; assert.strictEqual(side(day(0)), 'after');
  days[day(0)] = Object.assign({}, days[day(0)], { tempDev: 0.5 });
  const plain = SC.readiness(days, day(0), {}), fair = SC.readiness(days, day(0), x);
  assert.ok(fair.score >= plain.score + 5, plain.score + ' to ' + fair.score); assert.strictEqual(SC.illness(days, day(0), x).flag, false); assert.strictEqual(SC.illness(days, day(0), x).signs.length, 0);
  assert.ok(fair.notes.includes('Compared with the same half of your earlier cycles.')); assert.ok(!plain.notes.some(v => /same half/.test(v)));
});
t('0.133: real illness is still flagged in either half', () => {
  const { days, side } = cycles();
  days[day(0)] = Object.assign({}, days[day(0)], { tempDev: 1.2, hrAvg: 66, resp: 16.5, hrv: 28 });
  assert.strictEqual(SC.illness(days, day(0), { side }).flag, true); assert.ok(SC.readiness(days, day(0), { side }).score <= 40);
  const { days: b } = cycles(), d = day(-12); assert.strictEqual(side(d), 'before'); b[d] = Object.assign({}, b[d], { tempDev: 0.8, hrAvg: 62 });
  assert.strictEqual(SC.illness(b, d, { side }).flag, true);
});
t('0.133: under 7 nights from the same half, the usual normal is used', () => {
  const { days, side } = cycles(); Object.keys(days).forEach(d => { if (d < day(-20)) delete days[d]; });
  assert.deepStrictEqual(SC.readiness(days, day(0), { side }).score, SC.readiness(days, day(0), {}).score);
});
t('0.133: a cool night costs nothing, a warm one still does', () => {
  const at = v => { const days = {}; for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { resp: 14, tempDev: 0 }); days[day(0)] = night('ring', { resp: 14, tempDev: v }); return SC.readiness(days, day(0)).score; };
  assert.strictEqual(at(-0.9), at(0)); assert.ok(at(0.9) < at(0));
});

t('0.143.1: heart rate borrowing nights from another app leaves the HRV normal alone', () => {
  const mk = app => { const o = {}; for (let i = 0; i < 60; i++) { const r = o[SC.addDays('2026-12-20', -i)] = { src: 'ring', total: 27000, hrvSource: 'ring', hrv: i < 8 ? 40 : 60 + i % 3, hrvCount: 50, hrSource: i < 5 || !app ? 'ring' : 'export', hrAvg: 55, hrCount: 50 }; } return o; };
  const v = x => SC.readiness(x, '2026-12-20', {}).parts.filter(p => /^HRV/.test(p.k)).map(p => p.score);
  assert.deepStrictEqual(v(mk(true)), v(mk(false)));
});
t('0.144: heart rate and HRV alone are never called illness, and say take it easy only when far off or twice in a row', () => {
  const mk = (tonight, before) => { const days = {}; for (let i = -40; i < 0; i++) days[day(i)] = night('ring', { hrv: 50 + (-i % 5) * 2, hrAvg: 55 + (-i % 3) * 2, resp: 14, tempDev: 0 }); if (before) Object.assign(days[day(-1)], before); days[day(0)] = night('ring', Object.assign({ resp: 14, tempDev: 0 }, tonight)); return days; };
  const some = { hrAvg: 60.2, hrv: 50.2 }, far = { hrAvg: 66, hrv: 38 };
  let d = mk(some), i = SC.illness(d, day(0)); assert.deepStrictEqual([i.signs.length, i.flag, i.easy], [2, false, false], JSON.stringify(i));
  i = SC.illness(mk(some, some), day(0)); assert.deepStrictEqual([i.flag, i.easy], [false, true]);
  d = mk(far); i = SC.illness(d, day(0)); assert.deepStrictEqual([i.flag, i.easy], [false, true]);
  assert.match(SC.readiness(d, day(0)).notes[0], /^Take it easy today: heart rate/); assert.ok(!SC.readiness(d, day(0)).notes.some(x => /illness/.test(x)));
  assert.strictEqual(SC.illness(mk(Object.assign({}, some, { resp: 15.4 })), day(0)).flag, true);
  assert.strictEqual(SC.illness(mk(some), day(0), { rules: 'before' }).flag, true);
});
t('0.144: a short night limits readiness smoothly, naps count, and a guessed night does not', () => {
  const at = f => { const days = {}; for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { hrv: 50 + (i % 3), resp: 14, tempDev: 0 }); days[day(0)] = night('ring', Object.assign({ hrv: 60, hrAvg: 45, resp: 14, tempDev: 0 }, f)); return SC.readiness(days, day(0)); };
  assert.strictEqual(at({ total: 4 * 3600 }).score, 45); assert.match(at({ total: 4 * 3600 }).notes[0], /^Only 4h 00m of sleep, so readiness stops at 45\.$/);
  assert.strictEqual(at({ total: 6 * 3600 }).score, 85); assert.ok(at({ total: 6.5 * 3600 }).score > 95); assert.strictEqual(at({ total: 4 * 3600, napMin: 120 }).score, 85);
  let was = at({ total: 3 * 3600 }).score; for (let m = 185; m <= 480; m += 5) { const s = at({ total: m * 60 }).score; assert.ok(s >= was && s - was <= 4, m + ' min: ' + was + ' to ' + s); was = s; }
  assert.ok(at({ total: 4 * 3600, sleepEstimated: true, stagesMissing: true }).score > 90);
});
t('0.144: temperature and breathing only take points off', () => {
  const at = f => { const days = {}; for (let i = -30; i < 0; i++) days[day(i)] = night('ring', { hrv: 50 + (i % 3), hrAvg: 60, resp: 14, tempDev: 0 }); days[day(0)] = night('ring', Object.assign({ hrv: 51, hrAvg: 60 }, f)); return SC.readiness(days, day(0)); };
  const none = at({}).score, fine = at({ resp: 14, tempDev: 0.1 }).score, warm = at({ resp: 14, tempDev: 1 }).score;
  assert.strictEqual(none, fine, 'a reading that is fine adds nothing, a missing one costs nothing'); assert.strictEqual(fine - warm, 10);
  const top = { hrv: 80, hrAvg: 42 }, week = d => { for (let i = -6; i < 0; i++) d[day(i)] = night('ring', { hrv: 70, hrAvg: 45, resp: 14, tempDev: 0 }); return d; };
  const base = {}; for (let i = -60; i < -6; i++) base[day(i)] = night('ring', { hrv: 50 + (i % 3), hrAvg: 45, resp: 14, tempDev: 0 });
  const full = Object.assign(week(Object.assign({}, base)), { [day(0)]: night('ring', Object.assign({ resp: 14, tempDev: 0 }, top)) }), part = Object.assign({}, full, { [day(0)]: night('ring', top) });
  assert.strictEqual(SC.readiness(full, day(0)).score, 100); assert.strictEqual(SC.readiness(part, day(0)).score, 99, '100 needs both');
});
console.log(n + ' readiness tests passed');

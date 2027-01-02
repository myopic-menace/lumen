/* The roadmap engine on thousands of made-up people, and what it does with weeks that nearly make it. */
'use strict';
const assert = require('node:assert/strict'), L = require('../assets/web/js/longplan.js'), F = require('../assets/web/js/longfeed.js'), LG = require('../assets/web/js/longevity.js'), SC = require('../assets/web/js/score.js');
const { weeks, random, person } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
const R = random(7), one = () => person(R, LG.needed), OK = { age: 40, sex: 'm', okHard: true };

/* ---------- the score ---------- */
t('on Sunday, today’s steps lift the week but never pull it down, and a day only partly counted is left out', () => {
  const days = {}; for (let i = 15; i <= 21; i++) days['2027-03-' + i] = { steps: 7000 };
  const w = (sun, more) => { days['2027-03-21'].steps = sun; return F.week(Object.assign({ days, today: '2027-03-21' }, more), '2027-03-15').steps; };
  assert.deepEqual([w(200), w(14000), w(200, { today: '2027-03-22' }), w(200, { today: '2027-03-22', short: d => d === '2027-03-21' })], [7000, 8000, 6029, 7000]);
});
t('its weekly arithmetic lands on the same score as the day-by-day one', () => {
  const PAT = [-1.35, .55, -.6, 1.2, .1, -.7, .8], pm = PAT.reduce((a, b) => a + b) / 7, ps = Math.sqrt(PAT.reduce((a, b) => a + (b - pm) ** 2, 0) / 6), Z = PAT.map(x => (x - pm) / ps), END = '2026-12-20', off = [];
  while (off.length < 150) {
    const p = one(); if (p.weeks.length < 13 || p.weeks.some(w => w.sick || w.away)) continue;
    const days = {}, iso = x => new Date(x).toISOString().slice(0, 16) + ':00+00:00';
    p.weeks.slice(-13).forEach((w, wi) => { for (let d = 0; d < 7; d++) {
      const k = SC.addDays(END, -((12 - wi) * 7 + (6 - d))), h = w.h + Z[(d * 3) % 7] * w.dsd / 60, mid = w.on + w.h / 2 + Z[d] * w.sd / 60, bed = h / (w.eff / 100), st = Date.parse(SC.addDays(k, -1) + 'T00:00:00Z') + (mid - bed / 2) * 36e5;
      days[k] = { src: 'ring', hrvSource: 'ring', hrSource: 'ring', total: h * 3600, timeInBed: bed * 3600, bedStart: iso(st), bedEnd: iso(st + bed * 36e5), efficiency: w.eff, latency: Math.max(0, bed / 2 - h / 2) * 3600, hrAvg: w.bpm, hrv: 50, steps: w.steps ?? undefined };
    } });
    const train = d => { const g = Math.round((Date.parse(END) - Date.parse(d)) / 864e5), w = p.weeks[p.weeks.length - 1 - Math.floor(g / 7)]; return w ? { mod: w.mod / 7, vig: w.vig / 7, str: w.str / 7 } : null; };
    // The weeks as the app makes them from these days (longfeed.js), so both sides see the same nights.
    const W = F.weeks({ days, train }, SC.addDays(END, 1)), mine = L.score({ who: p.who, weeks: W }), f = mine.parts.fit, his = LG.score({ days, day: END, movement: d => { const a = SC.activity(days, d, { train, age: p.who.age }); return a ? a.score : null; }, vo2: f.v ? { v: f.v, measured: f.tested } : null, push: p.who.push === undefined ? null : { v: p.who.push }, age: p.who.age, sex: p.who.sex });
    if (his.score === null && mine.score === null) continue;
    off.push(Math.abs(his.score - mine.score));
  }
  off.sort((a, b) => a - b); assert.ok(off[142] <= 2 && off[149] <= 4, 'off by ' + off[142] + ' for 95 in 100, ' + off[149] + ' at worst');
});

/* ---------- one plan for anyone ---------- */
t('3,000 starting points: the right number of steps, one an area, never past what helps, nothing unsafe', () => {
  const TOP = { easy: 300, hard: 75, strength: 90, steps: 10000 };
  for (let i = 0; i < 3000; i++) {
    const p = one(), slots = 1 + i % 3, q = L.plan(p, { slots }), say = JSON.stringify([p.who, q.steps.map(s => [s.k, s.from, s.ask])]);
    assert.ok(q.steps.length <= slots && new Set(q.steps.map(s => s.k)).size === q.steps.length, say);
    // One an area, except daily steps beside cardio that is a habit already (longplan.js).
    const ar = q.steps.filter(s => s.k !== 'steps').map(s => s.area); assert.equal(new Set(ar).size, ar.length, say);
    if (ar.includes('cardio') && q.steps.some(s => s.k === 'steps')) assert.ok(q.now.mod + 2 * q.now.vig >= 90, say);
    q.steps.forEach(s => {
      assert.ok([s.to, s.ask, s.from].every(Number.isFinite), say); if (TOP[s.k]) assert.ok(s.ask <= TOP[s.k], say);
      if (s.k === 'steps' && p.who.age >= 60) assert.ok(s.ask <= 8000, say);
      if (s.k === 'hard') assert.ok(p.who.okHard === true && L.hardGate(p).ok, say);
      if (s.k === 'easy') assert.ok(s.to - s.from <= 32, say);
      if (s.k === 'longer') assert.ok(s.ask <= 7.5 + 1e-9 && s.ask - s.from <= 0.42, say);
      if (s.k === 'regular') assert.ok(s.ask < s.from, say);
      assert.ok(s.worth >= 0.012 || s.k === 'strength' && LG.strength(p.who.push, p.who.age, p.who.sex) < 58, 'barely matters: ' + say); assert.ok(s.say && s.say.split(' ').length <= 14, s.say);
    });
    if (q.mode === 'rest') assert.ok(q.steps.every(s => s.area === 'sleep' || s.paused), say);
    if (q.score.score !== null && q.score.score < 80 && q.mode === 'hold' && p.who.okHard === true && !(q.score.parts.move.s >= 85 && q.score.parts.sleep.s >= 85)) assert.ok(q.steps.length || q.once.length, 'nothing to do at ' + q.score.score);
  }
});
t('half a year of it, with weeks that slip and some illness, beats changing nothing', () => {
  let up = 0, all = 0, inside = 0, open = 0; const gain = [];
  for (let i = 0; i < 160; i++) {
    const p = one(); if (p.weeks.length < 8 || p.sickNow) continue;
    const slots = 1 + i % 3, sickAt = i % 3 ? [] : [2 + i % 20], f = L.follow(p, 26, { keepTo: 0.6 + (i % 8) * 0.05, resp: 0.5 + (i % 9) * 0.1, slots, sickAt }), a = f.track[0].raw, b = f.track[26].raw; if (a === null || b === null) continue;
    const d = L.ahead(p, {}, 26, 1); all++; if (b >= d - 2) up++; gain.push(b - d); assert.ok(b - d > -7, 'lost ' + (b - d));
    if (sickAt.length) { assert.equal(f.track[sickAt[0]].plan.mode, 'rest'); if (sickAt[0] < 25) { const back = f.track[sickAt[0] + 1].plan; assert.equal(back.mode, 'return'); back.steps.forEach(s => assert.ok(s.area === 'sleep' || s.ask <= s.to)); } }
    else { const r = L.range(p, 26, { slots }); open++; if (b >= r.low[26] - 1 && b <= r.high[26] + 1) inside++; }
  }
  gain.sort((x, y) => x - y); assert.ok(all > 50 && up / all > 0.93, up + ' of ' + all); assert.ok(gain[gain.length >> 1] > 4); assert.ok(inside / open > 0.93, inside + ' of ' + open + ' in the range shown');
});

/* ---------- close is not the same as missed (Everett, Dec 22 2026) ---------- */
// Plays weeks where what happened depends on what was asked: does(ask, week, extra).
function run(k, does, base, len, who) {
  let W = weeks(base, 13), prev = null; const out = [];
  for (let i = 0; i < (len || 20); i++) {
    const s = L.plan({ who: who || OK, weeks: W }, { slots: 3 }, prev), x = s.steps.find(y => y.k === k), w = Object.assign({}, W[W.length - 1], { min: 0, sore: 0, sick: false });
    if (x) { const extra = {}; w[L.TRACKS[k].k] = does(x.ask, i, extra); Object.assign(w, extra); out.push(x); }
    prev = F.slim(s); W = W.concat(w);
  }
  return out;
}
const B = { mod: 80, vig: 0, str: 25, steps: 5000, sd: 60, h: 6.5 }, asks = o => o.map(s => s.ask);
t('every week met: it grows, and rests a week after three weeks of growing', () => {
  const o = run('easy', a => a, B); assert.ok(o[8].ask > o[0].ask); assert.ok(o.some(s => s.state === 'settle'));
  o.forEach((s, i) => { if (i) assert.ok(s.ask - o[i - 1].ask <= 20, 'jumped to ' + s.ask); });
});
t('close (90%) never lowers the goal, and three close weeks still nudge it up', () => {
  const o = run('easy', a => a * 0.9, B, 10); assert.deepEqual(o.slice(1, 4).map(s => s.state).includes('easier'), false);
  o.forEach((s, i) => { if (i) assert.ok(s.ask >= o[i - 1].ask); }); assert.ok(o[9].ask > o[0].ask); assert.ok(o.some(s => s.state === 'nudge'));
});
t('stuck at one level, the goal settles just above it instead of running away or falling to nothing', () => {
  asks(run('easy', () => 60, B)).slice(6).forEach(a => assert.ok(a >= 55 && a <= 80, 'asked ' + a));
  asks(run('steps', a => Math.min(a, 6000), B)).slice(8).forEach(a => assert.ok(a >= 5750 && a <= 7250, 'asked ' + a));
});
t('one short week after good ones changes nothing, and says so', () => {
  const o = run('easy', (a, i) => i === 3 ? a * 0.6 : a, B, 6); assert.equal(o[4].state, 'slip'); assert.equal(o[4].ask, o[3].ask); assert.ok(o[5].ask >= o[4].ask);
});
t('it looks at why: small days hold the goal and are named', () => {
  const o = run('easy', (a, i, x) => { if (i === 3) { x.min = 3; return a * 0.4; } return a; }, B, 6); assert.equal(o[4].state, 'spared'); assert.equal(o[4].why, 'small'); assert.equal(o[4].ask, o[3].ask);
});
t('far off for weeks eases toward what really happens, never below the floor', () => {
  const o = run('easy', a => a * 0.4, B, 12); assert.ok(o.length >= 8 && o[o.length - 1].ask < o[0].ask); assert.ok(o.every(s => s.ask >= 5));
});
t('well past the goal grows faster, but never twice running', () => {
  const o = run('easy', a => a * 1.2, B); assert.ok(o.some(s => s.state === 'fast')); o.forEach((s, i) => { if (i) assert.ok(!(s.state === 'fast' && o[i - 1].state === 'fast')); });
});
t('illness does not count: training restarts smaller, then comes back', () => {
  const o = run('easy', (a, i, x) => { if (i === 3) { x.sick = true; return 0; } return a; }, B, 7); assert.ok(o[4].ask < o[3].ask && o[4].eased); assert.equal(o[4].goal, o[3].goal); assert.ok(o[5].ask > o[4].ask && o[5].ask < o[3].goal); assert.equal(o[6].ask, o[3].goal);
});
t('a sleep goal is never eased below 6 hours', () => {
  asks(run('longer', a => a - 1, { mod: 300, vig: 75, str: 90, steps: 10000, sd: 20, h: 6.2 })).forEach(a => assert.ok(a >= 6 - 1e-9, 'asked ' + a));
});
t('hard minutes grow one rung at a time, after two full weeks', () => {
  const o = run('hard', a => a, { mod: 200, vig: 0, str: 60, steps: 9000, sd: 25, h: 7.3 }), S = [8, 16, 24, 32, 48, 60, 75];
  assert.ok(o.length > 5); o.forEach((s, i) => { assert.ok(S.includes(s.ask)); if (i) assert.ok(S.indexOf(s.ask) - S.indexOf(o[i - 1].ask) <= 1); }); assert.equal(o[1].ask, o[0].ask);
});
t('the month goal is reached by the same rules, and never past the top', () => {
  const p = { who: OK, weeks: weeks(B, 13) }; L.plan(p, { slots: 3 }).steps.forEach(s => { const g = L.goalIn(s, OK, 4), top = L.top(s.k, OK); assert.ok(s.k === 'regular' ? g <= s.goal && g >= top : g >= s.goal && g <= top + 1e-9, s.k + ' ' + g); });
});
console.log('longplan.test.js: ' + n + ' checks passed');

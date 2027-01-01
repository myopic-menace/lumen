/* The roadmap's goals as results, whether they move, and the one short check. Made-up people only. */
'use strict';
const assert = require('node:assert/strict'), O = require('../assets/web/js/longgoal.js'), L = require('../assets/web/js/longplan.js'), F = require('../assets/web/js/longfeed.js'), LG = require('../assets/web/js/longevity.js'), SC = require('../assets/web/js/score.js');
const { weeks, random, person } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
const MON = '2026-12-14', add = SC.addDays, OK = { age: 40, sex: 'm', okHard: true }, B = { mod: 80, vig: 0, str: 25, steps: 5000, sd: 25, h: 7.4, bpm: 70 };

t('a result moves only past its wobble, over six weeks or more', () => {
  const p = (...L) => O.moved({ weeks: [], push: L.map(([v, back]) => ({ v, day: add(MON, -back) })), day: MON }).strength;
  assert.equal(p([20, 60], [23, 1]), 'up'); assert.equal(p([20, 60], [21, 1]), 'held'); assert.equal(p([20, 60], [17, 1]), 'down'); assert.equal(p([50, 60], [53, 1]), 'held');
  assert.equal(p([20, 20], [26, 1]), null, 'three weeks say little'); assert.equal(p([20, 1]), null); assert.equal(p([20, 300], [26, 1]), null); assert.equal(p([20, 200], [26, 120]), null, 'too long ago');
});
t('the heart rate asleep skips illness, trips and the week after, so they never read as 8 weeks without change', () => {
  const W = f => weeks(B, 13).map((w, i) => ({ ...w, bpm: f(i), sick: false, away: false }));
  assert.equal(O.pulse(W(i => 70 - i * 0.4)), 'up'); assert.equal(O.pulse(W(() => 70)), 'held'); assert.equal(O.pulse(W(i => 70 + i * 0.4)), 'down');
  const ill = W(i => i === 10 ? 85 : 70); ill[10].sick = true; ill[11].bpm = 78; assert.equal(O.pulse(ill), 'held');
  ill[3].away = true; assert.equal(O.pulse(ill), null, 'too few weeks left');
});
const plan = (who, W, opt, prev) => L.plan({ who: { ...OK, ...who }, weeks: W }, { slots: 2, mon: MON, ...opt }, prev);
t('goals for anyone: a number to reach, never past what helps, in words without gaps', () => {
  const R = random(11); let seen = {};
  for (let i = 0; i < 2000; i++) {
    const p = person(R, LG.needed), q = L.plan(p, { slots: 3, mon: MON }); if (!q.now) continue;
    const x = { who: p.who, r: q.now, mon: MON }, A = O.aims({}, q.steps, x, MON), g = O.goals(q.steps, A, x); assert.equal(g.length, q.steps.length);
    g.forEach(y => {
      seen[y.m] = 1; assert.ok(!/null|undefined|NaN/.test(y.words), y.words); assert.ok(y.ways.filter(w => w.on).length === 1 && y.ways.length <= 3, JSON.stringify(y)); assert.ok(y.ways.every(w => w.name));
      if (y.from === null) return assert.equal(y.state, 'unknown'); assert.ok(y.less ? y.to <= y.from : y.to >= y.from, y.words);
      if (y.m === 'push') assert.ok(y.to - y.from <= 5 && (y.to === y.from || y.to <= LG.pushFor(100, p.who.age, p.who.sex)), y.words); if (y.m === 'bpm') assert.ok(y.from - y.to <= 2 && (y.to >= 47 || y.to === y.from), y.words);
    });
  }
  assert.deepEqual(Object.keys(seen).sort(), ['bpm', 'h', 'push', 'sd', 'vo2']);
});
t('a goal holds still until its day, then follows what happened', () => {
  const x = v => ({ who: { ...OK, push: v }, r: { bpm: 70 } }), st = [{ k: 'strength', area: 'strength' }], go = (was, v, mon) => O.aims(was, st, x(v), mon).strength, a = go({}, 20, MON);
  assert.deepEqual([a.from, a.to, a.by, O.say(a)], [20, 23, add(MON, 28), 'Push-ups from 20 to 23']);
  assert.equal(go({ strength: a }, 21, add(MON, 7)), a, 'midway'); assert.equal(go({ strength: a }, 24, MON), a, 'reached, same week');
  const won = go({ strength: a }, 24, add(MON, 7)); assert.deepEqual([won.from, won.to, won.last], [24, 27, 'won']);
  assert.equal(go({ strength: a }, 20, add(MON, 28)).last, 'flat'); assert.equal(go({ strength: a }, 22, add(MON, 28)).last, 'part');
  const none = go({}, null, MON); assert.match(O.say(none), /^Find your number/); assert.equal(go({ strength: none }, 12, MON).from, 12, 'a first check counts at once');
  assert.equal(O.goals([{ ...st[0], way: 'home', ways: ['gym', 'home', 'work'] }], { strength: a }, { ...x(23), mon: MON })[0].state, 'reached');
});
t('results decide: strong enough asks for nothing, growing without the gym asks for no more', () => {
  const s = (who, str, res, prev) => { const q = plan(who, weeks({ ...B, str }, 13), { res: { strength: res } }, prev); return [q.steps.find(y => y.k === 'strength'), q.keep.find(y => y.k === 'strength')]; };
  assert.ok(s({ push: 15 }, 25)[0]); assert.ok(!s({ push: 40 }, 25)[0] && s({ push: 40 }, 25)[1].enough); assert.ok(s({ push: 40 }, 25, 'down')[0], 'but not while it falls');
  assert.ok(!s({ push: 26 }, 10, 'held')[0], 'holds above average'); assert.ok(s({ push: 12 }, 20, 'held')[0], 'holding low is not enough'); assert.ok(!s({ push: 12 }, 0, 'up')[0], 'grows with nothing logged');
  const up = s({ push: 15 }, 30, 'up')[0]; assert.equal(up.state, 'works'); assert.ok(up.ask <= 30);
});
// Plays weeks where everything asked is done and a result stays where it is.
function play(who, base, res, len, opt) {
  let W = weeks(base, 13), prev = null, out = [];
  for (let i = 0; i < len; i++) {
    const q = L.plan({ who: { ...OK, ...who }, weeks: W }, { slots: 2, mon: add(MON, 7 * i), res, ...(opt ? opt(i) : {}) }, prev); out.push(q.steps); const w = { ...W[W.length - 1], sick: false, away: false };
    q.steps.forEach(s => { w[L.TRACKS[s.k].k] = s.k === 'strength' ? Math.min(s.ask, 60) : s.ask; }); prev = F.slim(q); W = W.concat(w);
  }
  return out;
}
t('eight weeks without change brings another way, not more minutes, and it stays', () => {
  const o = play({ push: 12 }, B, { strength: 'held', cardio: 'held' }, 14), s = o.map(q => q.find(y => y.k === 'strength')), c = o.map(q => q.find(y => y.area === 'cardio'));
  assert.ok(s.slice(0, 8).every(y => y.way === 'gym')); assert.equal(s[8].way, 'home'); assert.equal(s[8].state, 'turn'); assert.ok(s[8].ask <= s[7].ask); assert.ok(s.slice(8, 14).every(y => y.way === 'home'));
  const at = c.findIndex(y => y.k !== c[0].k); assert.equal(at, 8, c.map(y => y.k).join()); assert.ok(c.slice(8).every(y => y.k === c[8].k));
  assert.ok(play({ push: 12 }, B, { strength: 'up', cardio: 'up' }, 12).every(q => q.every(y => !y.sw)), 'a result that moves keeps its way');
});
t('the person picks the way, and an illness in between never counts toward the eight weeks', () => {
  const w = { cardio: { k: 'steps', on: MON }, strength: { k: 'work', on: MON } }, o = play({ push: 12 }, B, {}, 5, () => ({ way: w })); assert.ok(o.every(q => q.find(y => y.area === 'cardio').k === 'steps' && q.find(y => y.k === 'strength').way === 'work'));
  const locked = plan({ okHard: null }, weeks(B, 13), { way: { cardio: { k: 'hard', on: MON } } }); assert.notEqual(locked.steps.find(y => y.area === 'cardio').k, 'hard', 'the safety gate stays');
  const again = play({ push: 12 }, B, { strength: 'held' }, 12, i => i >= 9 ? { way: { strength: { k: 'gym', on: add(MON, 65) } } } : {}); assert.equal(again[8].find(y => y.k === 'strength').way, 'home'); assert.equal(again[10].find(y => y.k === 'strength').way, 'gym', 'a pick after the switch wins');
  const p = plan({ push: 12 }, weeks(B, 13)), prev = F.slim(p), W = weeks(B, 13); W[12].sick = true; assert.equal(plan({ push: 12 }, W, {}, prev).steps.find(y => y.k === 'strength').wk, 1);
});
t('one short check at a time, the one that says most first', () => {
  const x = { today: MON, size: 'height and weight', canMile: true, bp: 1, needBp: true, needWaist: true }, k = o => { const c = O.check({ ...x, ...o }); return c && c.k; }, D = n => add(MON, -n);
  assert.equal(k(), 'size'); assert.equal(k({ size: '' }), 'mile'); assert.equal(k({ size: '', mile: D(3) }), 'push'); assert.equal(k({ size: '', mile: D(3), push: D(2) }), 'bp'); assert.match(O.check({ ...x, size: '', mile: D(3), push: D(2) }).title, /two more days/);
  const all = { size: '', needBp: false, needWaist: false, mile: D(30), push: D(10) }; assert.equal(k({ ...all, needWaist: true }), 'waist'); assert.equal(k(all), null); assert.equal(k({ ...all, push: D(28) }), 'push'); assert.equal(k({ ...all, mile: D(91), push: D(40) }), 'mile');
  assert.equal(k({ size: '', done: MON }), null, 'never two in a day'); assert.equal(k({ size: '', off: true }), 'bp', 'nothing hard while sick or hurt'); assert.equal(k({ size: '', canMile: false }), 'push'); assert.equal(k({ about: true }), 'about');
});
console.log('longgoal.test.js: ' + n + ' checks passed');

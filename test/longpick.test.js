/* Which step comes first, which short check is worth asking for, and when a body has been sliding. Everyone here is made up. */
'use strict';
const assert = require('node:assert/strict'), K = require('../assets/web/js/longpick.js'), L = require('../assets/web/js/longplan.js'), F = require('../assets/web/js/longfeed.js'), LG = require('../assets/web/js/longevity.js'), { weeks, random, person } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
const BASE = { sd: 45, h: 7.2, dsd: 45, mod: 60, str: 20, steps: 6000, bpm: 62 }, plan = (who, o, opt, prev) => L.plan({ who: Object.assign({ age: 40, sex: 'm', okHard: true }, who), weeks: weeks(Object.assign({}, BASE, o), 13) }, opt || { slots: 2 }, prev);

t('the first step is one a good coach would pick, from very different starts', () => {
  [['hardly moves', { guess: 34 }, { mod: 0, str: 0, steps: 2800, bpm: 72 }, /easy|steps/], ['desk work, 4,000 steps', { age: 30 }, { mod: 30, str: 10, steps: 4100, h: 7.9, sd: 55 }, /easy|steps/],
    ['lifts, no cardio', { guess: 40 }, { mod: 0, str: 150, steps: 5500 }, /easy|steps/], ['runs, never lifts', { sex: 'f', vo2: 42, vo2wk: 8 }, { mod: 200, vig: 50, str: 0, steps: 10500, bpm: 50 }, /strength/],
    ['walks a lot at 66, never lifts', { age: 66, guess: 28 }, { mod: 180, str: 0, steps: 7800 }, /strength/], ['night shifts, fit', { sex: 'f', vo2: 38, vo2wk: 4 }, { sd: 120, h: 6.6, dsd: 80, mod: 200, vig: 30, str: 60, steps: 10000 }, /regular/],
    ['5h 30m a night, trains hard', { vo2: 46, vo2wk: 6 }, { h: 5.5, sd: 25, mod: 250, vig: 60, str: 90, steps: 10000 }, /longer/], ['good base, no hard minutes', { vo2: 36, vo2wk: 3 }, { mod: 210, str: 60, steps: 9000, sd: 25, h: 7.4 }, /hard/],
    ['frail at 71', { age: 71, sex: 'f', guess: 17 }, { mod: 0, str: 0, steps: 2100, bpm: 70 }, /easy|steps|strength/]].forEach(p => { const q = plan(p[1], p[2]); assert.match((q.steps[0] || {}).k || 'none', p[3], p[0]); });
  assert.equal(plan({ age: 45, vo2: 56, vo2wk: 3, push: 40 }, { mod: 300, vig: 75, str: 90, steps: 12000, sd: 18, h: 7.6, bpm: 45 }).steps.length, 0, 'very fit: nothing new');
});
t('someone already strong is not sent to lift, however they got there', () => {
  const k = p => plan(p, { str: 20 }).steps.map(s => s.k); assert.ok(k({}).includes('strength')); assert.ok(!k({ push: 50 }).includes('strength'));
});
t('a walk is not asked for twice: easy cardio and steps never start together', () => {
  const q = plan({}, { mod: 0, str: 90, sd: 20, h: 7.5, steps: 3000 }); assert.equal(q.steps.length, 1);
});
t('the pick holds when the trust in each study is shaken', () => {
  const R = random(11), g = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.283 * R()); let near = 0, all = 0;
  for (let i = 0; i < 400; i++) {
    const now = { sd: 20 + R() * 80, h: 5.2 + R() * 2.6, mod: R() * 250, vig: 0, str: R() * 80, steps: 2500 + R() * 8000 }, who = { age: 25 + R() * 50 };
    const tracks = [['regular', 'sleep', 2, { sd: Math.max(20, Math.min(now.sd, now.sd > 60 ? 40 : 25)) }], ['longer', 'sleep', 3, { h: Math.min(7.4, now.h + 0.75) }], ['easy', 'cardio', 1, { mod: Math.min(300, now.mod + 150) }], ['strength', 'strength', 1, { str: Math.min(90, now.str + 60) }], ['steps', 'cardio', 1.5, { steps: Math.min(10000, now.steps + 3000) }]].map(x => ({ k: x[0], area: x[1], cost: x[2], to: Object.assign({}, now, x[3]), met: 0, gain: null }));
    const x = { who, now, tracks }, first = K.habits(x)[0].k;
    for (let j = 0; j < 10; j++) { const T = {}; Object.keys(K.TRUST).forEach(z => { T[z] = Math.min(1, K.TRUST[z] * Math.exp(0.4 * g())); }); const o = K.habits(x, T); all++; if (o.find(s => s.k === first).rank >= 0.7 * o[0].rank) near++; }
  }
  assert.ok(near / all > 0.8, near / all + ' stayed near the best');
});
t('steps do not come and go: few return within five weeks, and following them helps', () => {
  const R = random(5); let back = 0, c = 0, h = 0;
  for (let i = 0; i < 60; i++) {
    const p = person(R, LG.needed); if (p.weeks.length < 6 || p.sickNow) continue; c++;
    const f = L.follow(p, 30, { keepTo: 0.75, resp: 0.9, slots: 2, sickAt: i % 3 ? [] : [9] }), on = {}, gone = {};
    f.track.forEach((x, w) => { const K2 = x.plan.steps.map(s => s.k); K2.forEach(k => { if (!on[k] && gone[k] !== undefined && w - gone[k] < 5) back++; on[k] = true; }); Object.keys(on).forEach(k => { if (on[k] && !K2.includes(k)) { on[k] = false; gone[k] = w; } }); });
    h += K.hazard(L.recent(f.P), p.who) - K.hazard(L.recent(p), p.who);
  }
  assert.ok(back / c < 0.3, back + ' came back for ' + c); assert.ok(h / c < -0.1, 'only ' + h / c);
});
t('a step that keeps not fitting makes room, and is not offered again at once', () => {
  let W = weeks(Object.assign({}, BASE, { mod: 20, str: 0, steps: 9500 }), 13), prev = null, left = -1, again = -1;
  for (let i = 0; i < 18; i++) { const q = L.plan({ who: { age: 40, sex: 'm', okHard: true }, weeks: W }, { slots: 2 }, prev), on = q.steps.some(s => s.k === 'strength'); if (!on && left < 0) left = i; if (on && left >= 0 && again < 0) again = i; prev = F.slim(q); W = W.concat(Object.assign({}, W[W.length - 1], { str: 0, h: 7.2 })); }
  assert.ok(left >= 5 && left <= 8, 'left at ' + left); assert.ok(again < 0 || again - left >= 4, 'back after ' + (again - left));
});
t('illness, a trip or a comeback brings nothing new in', () => {
  const W = weeks(Object.assign({}, BASE, { str: 0 }), 13), who = { age: 40, sex: 'm', okHard: true }, a = F.slim(L.plan({ who, weeks: W }, { slots: 1 })), b = L.plan({ who, weeks: W, sickNow: true }, { slots: 2 }, a), c = L.plan({ who, weeks: W.concat(Object.assign({}, W[12], { away: true, mod: 0 })) }, { slots: 2 }, a);
  assert.deepEqual(b.steps.map(s => s.k), a.steps.map(s => s.k)); assert.deepEqual(c.steps.map(s => s.k), a.steps.map(s => s.k));
});
t('every reason is one short line with the person’s own number in it', () => {
  assert.equal(K.say('steps', { steps: 4130 }, {}), 'About 4,100 steps a day now. Short walks add up.'); assert.equal(K.say('longer', { h: 5.5 }, {}), 'You average 5h 30m. Everything else gets easier with more.'); assert.match(K.say('easy', { mod: 0, vig: 0 }, {}), /^Almost no cardio yet/);
});

/* ---------- one short check ---------- */
const C = o => K.checks(Object.assign({ age: 35, sex: 'm', size: '', vo2wk: 3, pushwk: 1, bp: { days: 4, wk: 2 }, waistwk: 2, smoke: 'n', safe: true }, o)).map(c => c.k);
t('nothing to ask when everything is fresh, and nothing while unwell', () => { assert.deepEqual(C({}), []); assert.deepEqual(C({ off: true, size: 'height', bp: null, vo2wk: null }), []); });
t('the quick one that opens the most goes first', () => { assert.equal(C({ size: 'height and weight', vo2wk: null, pushwk: null, bp: null, waistwk: null })[0], 'size'); assert.equal(C({ vo2wk: null, pushwk: null, waistwk: null })[0], 'push'); });
t('a heart that has sped up puts blood pressure ahead of a timed mile', () => {
  const L2 = C({ slide: true, bp: { days: 1, wk: 1 }, vo2wk: null, pushwk: null }); assert.equal(L2[0], 'bp'); assert.ok(!L2.includes('test'));
  assert.ok(!C({ bp: { days: 1, wk: 1, high: true }, vo2wk: null }).includes('test')); assert.ok(!C({ safe: false, vo2wk: null }).includes('test'));
});
t('checks come round again: push-ups monthly, the mile every three months', () => { assert.deepEqual(C({ pushwk: 4 }), ['push']); assert.deepEqual(C({ vo2wk: 13 }), ['test']); assert.deepEqual(C({ vo2wk: 12, pushwk: 3 }), []); });

/* ---------- a body sliding for months ---------- */
const hr = (a, o) => a.map(b => Object.assign({ bpm: b, src: 'ring' }, o));
t('a real climb over two months is noticed; swings, illness and a new ring are not', () => {
  const up = hr([62, 61, 62, 63, 62, 64, 65, 66, 67, 68, 69, 68, 69]), s = K.slide(up); assert.ok(s && s.by >= 5 && s.to > s.from && s.months === 2);
  assert.equal(K.slide(hr([62, 64, 61, 65, 62, 66, 61, 64, 63, 66, 62, 65, 63])), null); assert.equal(K.slide(up.map((w, i) => i > 7 ? Object.assign({}, w, { sick: true }) : w)), null);
  assert.equal(K.slide(up.map((w, i) => i > 7 ? Object.assign({}, w, { src: 'other' }) : w)), null); assert.equal(K.slide(up.slice(-6)), null);
});
t('a slow climb over four months counts, and so does one a new ring interrupted, unless the new one reads low', () => {
  const slow = hr(Array.from({ length: 24 }, (_, i) => 60 + i * 0.42)), s = K.slide(slow); assert.ok(s && s.months === 4);
  const cut = (v) => slow.map((w, i) => i > 21 ? { bpm: v, src: 'new' } : w); assert.ok(K.slide(cut(69))); assert.equal(K.slide(cut(61)), null); assert.equal(K.slide(slow.concat(hr(Array(8).fill(69), { src: 'new' }))), null);
});

/* ---------- past sleep and exercise, and what goes on top ---------- */
const X = o => K.extras(Object.assign({ sex: 'm', smoke: 'n', bp: null, drinks: 2, waist: 0.48, okHard: true }, o));
t('nothing past exercise is asked of someone it would not help', () => { assert.deepEqual(X({}), []); assert.deepEqual(X({ bp: { s: 118, d: 74, days: 5 } }), []); assert.deepEqual(X({ bp: { s: 138, d: 88, days: 2 } }), []); });
t('smoking outranks everything; wall sits stop where a doctor should decide', () => {
  assert.equal(X({ smoke: 'y', bp: { s: 138, d: 84, days: 4 }, drinks: 20, waist: 0.6 })[0].k, 'smoke'); assert.equal(X({ bp: { s: 138, d: 84, days: 4 } })[0].k, 'press');
  assert.deepEqual(X({ bp: { s: 164, d: 84, days: 4 } }), []); assert.deepEqual(X({ bp: { s: 138, d: 84, days: 4 }, okHard: false }), []);
});
t('drinking: a smaller number each time, and a doctor first when it is a lot', () => { assert.match(X({ drinks: 24 })[0].step, /18 drinks/); assert.match(X({ sex: 'f', drinks: 14 })[0].step, /10 drinks/); assert.match(X({ drinks: 42 })[0].step, /doctor/); });
const top = o => K.front(Object.assign({ steps: [{ k: 'easy', rank: 0.15, say: 'x' }], today: '2026-06-10', off: {}, lastCheck: null, slide: null, checks: [], extras: [] }, o));
t('a slide, then a check, then what is worth most; putting one off gives the top back', () => {
  const s = { from: 60, to: 67, months: 2 }, c = K.checks({ age: 35, sex: 'm', size: 'weight', vo2wk: 3, pushwk: 1, bp: { days: 4, wk: 2 }, waistwk: 2, smoke: 'n', safe: true }), e = X({ smoke: 'y' }), C2 = K.checks({ age: 35, sex: 'm', size: '', vo2wk: 3, pushwk: 5, bp: { days: 4, wk: 2 }, waistwk: 2, smoke: 'n', safe: true });
  assert.equal(top({ slide: s, checks: c, extras: e }).kind, 'slide'); assert.equal(top({ slide: s, off: { slide: '2026-07-10' }, checks: c, extras: e }).k, 'size');
  assert.equal(top({ checks: c, lastCheck: 3, extras: e }).k, 'size'); assert.equal(top({ checks: C2, lastCheck: 3, extras: e }).k, 'smoke'); assert.equal(top({ checks: C2, lastCheck: 8 }).k, 'push'); assert.equal(top({ checks: c, off: { 'check:size': '2026-06-17', smoke: '2026-07-01' }, extras: e }).kind, 'step');
  assert.equal(top({ extras: X({ waist: 0.56 }) }).kind, 'step'); assert.equal(top({ steps: [] }), null);
});
t('a blood pressure begun yesterday carries on, whatever the week', () => { const c = K.checks({ age: 35, sex: 'm', size: '', vo2wk: 3, pushwk: 1, bp: { days: 1, wk: 0 }, waistwk: 2, smoke: 'n', safe: true }); assert.match(top({ checks: c, lastCheck: 1 }).why, /^1 day done/); });
console.log('longpick.test.js: ' + n + ' checks passed');

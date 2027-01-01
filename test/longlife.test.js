/* When life gets in the way: the roadmap's rules for lost days, breaks, busy weeks, set days and spare days. Made-up numbers. */
'use strict';
const assert = require('node:assert/strict'), L = require('../assets/web/js/longlife.js'), D = require('../assets/web/js/longday.js'), P = require('../assets/web/js/longplan.js'), G = require('../assets/web/js/gymplan.js'), { weeks } = require('./roadpeople.fixture.js');
let n = 0; const t = (name, f) => { try { f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
const wk = (min, o) => Object.assign({ mod: min, vig: 0, str: 0, any: true }, o), past = a => a.map((min, i) => min === 'x' ? { min: 0, lost: true, ill: true, dow: 6 - i % 7 } : { min, dow: ((6 - i) % 7 + 7) % 7 });

t('one lost day costs nothing, more make the week smaller, and it never asks for more', () => {
  assert.equal(L.share(7), 1); assert.equal(L.share(6), 1); assert.equal(L.share(undefined), 1); assert.equal(L.share(3), 0.5); assert.equal(L.share(0), 0);
});
t('the way back is stepped by how long the break was', () => {
  const w = [100, 100, 100].map(v => wk(v)), sick = wk(0, { sick: true }), idle = wk(0), r = W => { const b = L.back(W); return b && b.f; };
  assert.equal(L.back(w), null); assert.equal(r(w.concat(idle)), 0.8); assert.equal(r(w.concat(sick)), 0.6); assert.equal(r(w.concat(sick, sick)), 0.5); assert.equal(r(w.concat(sick, sick, wk(50))), 0.7); assert.equal(r(w.concat(sick, sick, wk(50), wk(70))), null);
  assert.deepEqual([0, 1, 2, 3].map(i => r(w.concat([idle, idle, idle, idle], [55, 70, 80].slice(0, i).map(v => wk(v))))), [0.5, 0.7, 0.8, 0.9]);
  assert.equal(r(w.concat(sick, sick, wk(100))), null, 'a full week back ends it'); assert.equal(L.back([idle, idle]), null, 'never trained is not a break');
});
t('two planned days gone by make the rest of the week small, and only for someone who trains', () => {
  const day = a => a.map(v => ({ min: v })), u = a => L.undone(day(a), 5, 7, false);
  assert.equal(u([0]), 1); assert.equal(u([0, 0]), 2); assert.equal(u([30, 0]), 0, 'the day after training was free'); assert.equal(u([30, 0, 30, 0]), 1, 'only one free day before the last one is kept'); assert.equal(L.undone([{ min: 0, lost: true }, { min: 0, off: true }], 5, 6, false), 0);
  const P0 = past([0, 0, 30, 0, 30]); assert.ok(L.busy(P0, false, 5, 2)); assert.equal(L.busy(P0, false, 5, 1), 0); assert.equal(L.busy(past(Array(28).fill(0)), false, 5, 2), 0);
  assert.ok(L.busy(past([0, 0, 0, 0, 30, 0, 30, 0, 30]), false, 5, 0), 'a long quiet run carries over'); assert.equal(L.busy(past([0, 0, 0, 0, 30, 0, 30, 0, 30]), true, 5, 0), 0, 'until the first session');
  const K = L.keep([{ k: 'hard', ask: 24 }, { k: 'easy', ask: 120 }, { k: 'strength', ask: 60 }, { k: 'regular', ask: 30 }]); assert.deepEqual(K.map(s => [s.k, s.ask]), [['easy', 30], ['strength', 20], ['regular', 30]]);
});
t('every week keeps two spare days, whatever it asks', () => {
  for (const e of [20, 60, 90, 120, 150, 200, 250, 300]) for (const s of [0, 20, 40, 60, 75, 90]) for (const h of [0, 8, 24, 48]) {
    if (h && (e > 90 || h > 30)) continue; // easy and hard minutes share one place in the plan
    const S = [['easy', e], ['strength', s], ['hard', h]].filter(x => x[1]).map(x => ({ k: x[0], ask: x[1] })), R = D.split(S), say = JSON.stringify([S, R]);
    assert.ok(R.reduce((a, x) => a + x.n, 0) <= 5, say); R.forEach(x => { assert.ok(x.len <= (x.k === 'easy' ? 80 : 50), say); });
    const mod = R.filter(x => x.k === 'easy').reduce((a, x) => a + x.n * x.len, 0) + R.reduce((a, x) => a + x.plus, 0) * R.filter(x => x.k !== 'easy').reduce((a, x) => a + x.n, 0); assert.ok(h || mod >= e * 0.85, say);
  }
});
t('a week played day by day: one missed day is covered, two leave most of it, and never more than five days', () => {
  for (const ask of [[90, 40], [120, 60], [180, 75]]) for (let miss = 0; miss < 49; miss++) {
    const M = [Math.floor(miss / 7), miss % 7], done = { mod: 0, str: 0 }; let days = 0, asked = 0, y = {}, missed = 0;
    for (let d = 0; d < 7; d++) {
      const o = D.today({ steps: [{ k: 'easy', ask: ask[0] }, { k: 'strength', ask: ask[1] }], done, today: {}, dow: d, days, mode: null, base: {}, trainedYesterday: y.min >= 20, liftedYesterday: y.k === 'strength' }); y = {};
      if (!o || !o.min) continue; asked++; if (M.includes(d)) { missed++; continue; } days++; done[o.k === 'strength' ? 'str' : 'mod'] += o.min; y = o; assert.ok(o.min <= 75);
    }
    const got = [done.mod / ask[0], done.str / ask[1]], say = JSON.stringify([ask, M, done]); assert.ok(days <= 5, say); assert.ok(got[0] >= 0.45 && got[1] >= 0.45 && got[0] + got[1] >= 1.35, say); if (missed < 2) assert.ok(got[0] >= 0.93 && got[1] >= 0.93, say);
  }
});
t('the marks for the week agree with what each day will be asked', () => {
  assert.deepEqual(L.dots({ done: [], lost: [], dow: 0, need: 4, today: 'plan' }), ['plan', 'spare', 'plan', 'plan', 'plan', 'plan', 'spare']);
  assert.deepEqual(L.dots({ done: [true, false], lost: [0, 0, 0, 0, true, true, 0], dow: 2, need: 1, today: 'done' }), ['done', '', 'done', 'plan', '', '', 'spare']);
});
t('someone with set days is asked on those days only', () => {
  const we = []; for (let i = 0; i < 28; i++) { const dow = ((6 - i) % 7 + 7) % 7; we.push({ dow, min: dow >= 5 ? 40 : 0 }); }
  const u = L.usualDays(we); assert.equal(u.n, 2); assert.deepEqual(u.on, [false, false, false, false, false, true, true]); assert.equal(L.usualDays(we.map(p => Object.assign({}, p, { min: 30 }))), null);
  const day = (today, left) => D.today({ steps: [{ k: 'easy', ask: 60 }, { k: 'strength', ask: 40 }], done: {}, today: {}, dow: today ? 5 : 2, base: {}, usual: { today, left, n: 2 } });
  assert.equal(day(false, 2).kind, 'free'); assert.ok(day(true, 2).min >= 40, 'one of two days holds the whole session');
});
t('away: a walk or ten minutes in the room, always optional; a busy week never brings hard work', () => {
  const o = x => D.today(Object.assign({ steps: [{ k: 'hard', ask: 24 }, { k: 'strength', ask: 40 }], done: {}, today: {}, dow: 1, base: {} }, x));
  assert.deepEqual([o({ life: 'away' }).k, o({ life: 'away' }).min, o({ life: 'away' }).optional], ['easy', 15, true]); assert.deepEqual([o({ life: 'away', room: true }).k, o({ life: 'away', room: true }).min], ['strength', 10]);
  assert.notEqual(o({ life: 'busy' }).k, 'hard'); assert.equal(o({ life: 'away', ill: true }).kind, 'rest');
});
t('a missed gym day moves to the next day, keeps the order, and is let go when the week is full', () => {
  const M = '2026-12-07', at = k => new Date(Date.parse(M + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10), W = (now, did, open) => G.week(M, [], at(now), d => did[d] || {}, open).map(x => (x.done ? '+' : x.moved ? '!' : '') + x.kind[0]).join(' ');
  const L1 = { str: 30 }, E1 = { mod: 30 };
  assert.equal(W(0, {}), 'l e l e l'); assert.equal(W(1, {}), '!l l e l e l'); assert.equal(W(2, { [at(0)]: L1 }), '+l !e e l e l'); assert.equal(W(4, { [at(0)]: L1 }), '+l !e !l !e l e l');
  assert.equal(W(5, { [at(0)]: L1, [at(1)]: E1, [at(2)]: L1, [at(3)]: E1, [at(4)]: L1 }), '+l +e +l +e +l'); assert.equal(W(0, {}, d => d !== at(0)), 'f l e l e l'); assert.ok(!/l l/.test(W(3, {}).replace(/!l/g, '')), 'never two lifting days in a row');
});
t('next week’s size: easier, same and a bit more do what they say, and a break or a short night still wins', () => {
  const base = weeks({ mod: 80, str: 25, steps: 5000, sd: 60, h: 6.8 }, 13), who = { age: 40, sex: 'm', okHard: true }, first = P.plan({ who, weeks: base }, { slots: 3 });
  const week = o => { const w = Object.assign({}, base[12], { any: true }, o); first.steps.forEach(s => { const k = P.TRACKS[s.k].k; if (!(k in (o || {}))) w[k] = s.ask; }); return w; };
  const go = (size, o, sick) => P.plan({ who, weeks: base.concat(week(o)), sickNow: !!sick }, { slots: 3, size }, first).steps.filter(s => s.k === 'easy' || s.k === 'strength');
  const auto = go(''), less = go('less'), same = go('same'), more = go('more'); assert.ok(auto.length);
  auto.forEach((s, i) => { const was = first.steps.find(x => x.k === s.k).to; assert.ok(less[i].ask < s.ask); assert.equal(same[i].goal, was); assert.ok(more[i].goal >= s.goal && more[i].goal > was && more[i].goal <= was * 1.4); });
  go('more', { h: 5.5 }).forEach((s, i) => assert.ok(s.goal <= first.steps.find(x => x.k === s.k).to)); go('more', {}, true).forEach(s => assert.ok(s.paused));
});
t('another time zone is a trip, daylight saving is not', () => {
  const home = Array(28).fill(-420); assert.ok(L.abroad(-240, home)); assert.ok(!L.abroad(-360, home)); assert.ok(!L.abroad(null, home)); assert.ok(!L.abroad(-240, [-420]));
  assert.equal(L.zoneOf({ bedEnd: '2026-12-07T06:30:00-07:00' }), -420);
});
console.log('longlife.test.js: ' + n + ' checks passed');

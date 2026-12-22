/* Edge cases in the running app from the whole-app test sweep of Dec 22 2026: workouts taken back or left empty, the
   workout notification, impossible step counts, and evenings that run past midnight. Made-up data only. */
'use strict';
const assert = require('node:assert/strict'), app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
const blank = () => LS.migrate({ days: {}, hrAge: 40, quizDone: {} }), at = s => ({ now: new Date(s).getTime() });
let n = 0; const t = async (name, f) => { try { await f(); } catch (e) { e.message = name + ': ' + e.message; throw e; } n++; };
// A phone whose ring sends a beat every 2 seconds at 140 while a session runs.
function phone(S, clock, extra) {
  const sent = []; let from = null;
  const A = app(S, Object.assign({ native: true, clock, ring: { paired: true }, answer(m, a) {
    sent.push([m, a]);
    if (extra) { const r = extra(m, a); if (r !== undefined) return r; }
    if (m === 'liveStart') { from = clock.now; return { state: 'connecting', bpm: 0, n: 0, samples: [] }; }
    if (m === 'liveTake') { const all = from === null ? 0 : Math.floor((clock.now - from) / 2000), s = []; for (let i = a.from || 0; i < all; i++) s.push([from + i * 2000, 140]); return { state: 'live', bpm: 140, n: all, samples: s }; }
    if (m === 'liveEnd') { from = null; return { ok: true }; }
  } }));
  A.sent = m => sent.filter(x => x[0] === m).map(x => x[1]); return A;
}
(async () => {
  await t('a strength workout with nothing done stays open, and discarding it leaves no heart rate minutes', async () => {
    const S = blank(), c = at('2026-12-18T15:00'); LS.add(S, 'strength', { exercise: 'Leg press', mode: 'total', sets: [{ reps: 8, kg: 60 }] }, { at: '2026-12-15T15:00' });
    const A = phone(S, c); A.click('fopen', 'move'); A.click('fstr'); A.click('fsprog', 'push');
    assert.equal(A.st().workout.kind, 'strength'); c.now += 20 * 60e3; A.click('fwend'); A.click('fwsave');
    assert.match(A.els.toast.textContent + A.els.toast.innerHTML, /No sets done yet/); assert.ok(A.st().workout); assert.equal(A.sent('liveEnd').length, 0);
    assert.equal(Object.keys(A.st().hrz || {}).length, 0);
  });
  await t('taking back a saved workout takes back its heart rate minutes too', async () => {
    const c = at('2026-12-18T15:00'), A = phone(blank(), c); A.click('fopen', 'move'); A.click('fmstart', 'Walk'); c.now += 15 * 60e3; A.click('fwend'); A.click('fwsave');
    assert.equal(Object.keys(A.st().hrz).length, 1); assert.equal(A.st().log.filter(e => !e.del && e.type === 'cardio').length, 1);
    A.undo(); assert.equal(Object.keys(A.st().hrz).length, 0); assert.equal(A.st().log.filter(e => !e.del && e.type === 'cardio').length, 0);
  });
  await t('Keep going runs the notification again, with the time stopped left out', async () => {
    const c = at('2026-12-18T15:00'), A = phone(blank(), c); A.click('fopen', 'move'); A.click('fmstart', 'Walk'); const t0 = A.st().workout.t0;
    c.now += 10 * 60e3; A.click('fwend'); c.now += 5 * 60e3; A.click('fwresume');
    assert.deepEqual(A.sent('livePause').map(x => [x.paused, x.t0 - t0]), [[true, 0], [false, 5 * 60e3]]);
  });
  await t('an impossible step count from Health Connect is not written; a real one is', async () => {
    const S = blank(), c = at('2026-12-18T15:00'); S.hcAuto = true; S.hcBackfill = { at: 'x', history: false }; let cb = null;
    const A = phone(S, c, (m, a) => { if (m === 'hcStatus') return { available: true, granted: ['READ_STEPS'] }; if (m === 'hcRead') { cb = a.cb; return { pending: true }; } });
    assert.ok(cb !== null); await A.cb(cb, { ok: true, from: c.now - 7 * 864e5, to: c.now, steps: { '2026-12-16': { 'com.phone.app': [500000, 9] }, '2026-12-17': { 'com.phone.app': [7200, 9] } }, ex: [], sleep: [] });
    assert.ok(!(A.st().days['2026-12-16'] || {}).steps); assert.equal(A.st().days['2026-12-17'].steps, 7200);
  });
  await t('a to-do timed for the evening is still offered after midnight, until the day turns at 3', async () => {
    const S = blank(), c = at('2026-12-19T00:40'); S.quizDone = { setup: 1, morning: '2026-12-18', evening: '2026-12-17' };
    LS.saveItem(S, 'todo', { name: 'Lock the shed', due: '2026-12-18', time: 1290 });
    const A = phone(S, c); assert.match(JSON.stringify(A.sent('setWidget').pop()), /"next":[^}]*Lock the shed/);
  });
  await t('a food set for 1 AM is logged on the day it belongs to', async () => {
    const S = blank(), c = at('2026-12-18T22:00'); S.foodDay = { mode: 'times', routines: [{ id: 'r1', name: 'Shake', times: ['01:00'], remind: true }] }; const A = phone(S, c); A.tab('log'); A.click('lzat', 'r1@01:00');
    const e = A.st().log.filter(x => x.name === 'Shake')[0]; assert.ok(e, 'logged'); assert.equal(e.at.slice(0, 16), '2026-12-19T01:00');
  });
  await t('a bedtime dose after midnight reminds that night, not the night before', async () => {
    const S = blank(), c = at('2026-12-18T12:00'); S.profile = Object.assign({}, S.profile, { wake: '10:00' });
    for (let i = 1; i < 40; i++) { const d = new Date(Date.UTC(2026, 11, 18 - i)).toISOString().slice(0, 10); S.days[d] = { total: 28800, inBed: 30000, efficiency: 95, latency: 600, rhr: 50, hrv: 60, bedStart: d + 'T01:30:00-07:00', bedEnd: d + 'T09:50:00-07:00' }; }
    LS.saveItem(S, 'supplement', { name: 'Magnesium', dose: 1, unit: 'capsule', active: true, tod: 'bedtime', slots: ['bedtime'], remind: true });
    const A = phone(S, c), r = A.sent('setReminders').pop().items.filter(x => /:bedtime$/.test(x.key)), first = r[0]; assert.ok(first, 'has a reminder');
    const hr = new Date(first.at).getHours(), day = first.key.split(':')[2]; assert.ok(hr < 3, 'bedtime past midnight, was ' + hr);
    assert.equal(day, '2026-12-18'); assert.equal(new Date(first.at).getDate(), 19);
  });
  await t('"call mom 8am" typed at 9 PM is saved for tomorrow; Today keeps it today; after midnight it is this morning', async () => {
    const add = (when, chip) => { const A = phone(blank(), at(when)); A.tab('habits'); if (chip) A.click('taddwhen', chip); A.field('tquick', 'call mom 8am'); A.click('tquick'); const x = LS.items(A.st(), 'todo').filter(i => i.name === 'call mom')[0] || {}; return [x.due, x.time]; };
    assert.deepEqual(add('2026-12-22T21:00'), ['2026-12-23', 480]); assert.deepEqual(add('2026-12-22T07:00'), ['2026-12-22', 480]);
    assert.deepEqual(add('2026-12-22T21:00', 'today'), ['2026-12-22', 480]); assert.deepEqual(add('2026-12-23T01:00'), ['2026-12-23', 480]);
  });
  console.log(n + ' edge case page tests passed');
})().catch(e => { console.error('FAIL ' + (e.stack || e)); process.exit(1); });

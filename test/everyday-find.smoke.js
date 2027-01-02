// Jan 2027: the search reads everyday words, Today's line is about readiness, and the evening review logs the usual in one tap.
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert'), P = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), app = P.app || P;
const SC = require('../assets/web/js/score.js'), T = '2026-12-31';
function days(from) { const o = {}; for (let i = 0; i < 20; i++) { const d = SC.addDays(T, -i); o[d] = { src: 'ring', sleepSource: 'ring', total: 7.9 * 3600, timeInBed: 8.1 * 3600, efficiency: 97, latency: 600, sleepFrom: from, hrAvg: 54, hrv: 50, rhr: 50, tempDev: 0, resp: 14, steps: 7000, activeCal: 350, bedStart: SC.addDays(d, -1) + 'T22:30:00-07:00', bedEnd: d + 'T06:35:00-07:00' }; } return o; }
const at = t => ({ clock: { now: new Date(T + 'T' + t + ':00').getTime() } });

// 1. The cap on an estimated night is the Sleep sheet's own news.
let a = app(LS.migrate({ days: days('heart') }), at('12:00')); a.tab('today');
assert.doesNotMatch(a.text(), /stops at 90/, 'not beside Readiness on Today');
a.ring('readiness'); assert.doesNotMatch(a.text(), /An estimated night stops/, 'nor on its sheet'); a.back();
a.ring('sleep'); assert.match(a.text(), /stops at 90/, 'the Sleep sheet still says it'); assert.deepEqual(a.errors, []);

// 2. Search.
function find(q) { a.els.jlist = { innerHTML: '' }; a.els.view.handlers.input({ target: { id: 'jq', value: q } }); a.flush(); return a.els.jlist.innerHTML; }
a = app(LS.migrate({ days: days('heart') }), at('12:00')); a.tab('today'); a.click('au-jump');
const first = q => (/<b>(.*?)<\/b>/.exec(find(q)) || [])[1];
assert.equal(first('how did I sleep'), 'Sleep score'); assert.equal(first('last workout'), 'Workout recap');
for (const [q, want] of [['bed time', 'Tonight'], ['notifications', 'Reminders and nudges'], ['calories burned', 'Active calories'], ['export data', 'Export and backup'], ['appointment', 'Checkups'], ['what\'s my hrv', 'HRV'], ['spo2', 'Blood oxygen'], ['how many steps', 'Steps'], ['insomnia', 'Sleep coach'], ['sleep coach', 'Sleep coach'], ['body clock', 'Body clock'], ['add supplement', 'Supplements'], ['edit weight', 'Weight'], ['anxiety', 'Mood'], ['snoring', 'Breathing at night'], ['sleep apnea', 'Breathing at night'], ['dreams', 'REM sleep'], ['year', 'Look back'], ['delete entry', 'Log'], ['delete everything', 'Export and backup']])
  assert.ok(find(q).includes('<b>' + want + '</b>'), q + ' finds ' + want);
assert.doesNotMatch(find('what did I eat'), /Log what you typed/); assert.match(find('xyzzy'), /Nothing called/); assert.match(find('the'), /<b>/);
assert.match(find('hrv'), /<b>HRV<\/b>/); assert.deepEqual(a.errors, []);

// 3. The evening review: set meal times that went by are one tap, and no food is said once.
const meal = () => { const S = LS.migrate({ days: days('heart') }), f = LS.saveItem(S, 'food', { name: 'Oat shake', qty: 1, unit: 'bottle', kcal: 400 }); S.foodDay = { mode: 'times', routines: [{ id: 'r1', food: f.id, name: f.name, times: ['09:00', '12:00', '15:00'] }] }; return S; };
a = app(meal(), at('21:00')); a.tab('today'); a.click('qstart', 'evening');
assert.match(a.text(), /Still missing Food None logged/); assert.match(a.text(), /Had Shake ×3/);
a.click('qslots', 'had');
const ate = a.st().log.filter(e => e.type === 'food' && !e.del); assert.deepEqual(ate.map(e => e.at.slice(11, 16)).sort(), ['09:00', '12:00', '15:00']);
assert.match(a.text(), /All your food logged\? 3 entries/); assert.doesNotMatch(a.text(), /None logged/); assert.deepEqual(a.errors, []);
// Before the first meal time, and for someone with no set times, the plain choices stay.
a = app(LS.migrate({ days: days('heart') }), at('21:00')); a.tab('today'); a.click('qstart', 'evening'); assert.match(a.text(), /Add it/); assert.doesNotMatch(a.text(), /Had .*×/);
console.log('everyday-find: ok');

// 4. A morning without a night says why on the sheets, with the sync one tap away. 5. A weight typed for calories is not asked for again.
const none = days('heart'); delete none[T];
a = app(LS.migrate({ days: none }), at('08:00')); a.tab('today'); assert.match(a.text(), /No night yet today Yesterday/);
for (const k of ['readiness', 'sleep']) { a.ring(k); assert.match(a.text(), /No data.*The score (comes|needs)/); a.back(); }
assert.deepEqual(a.errors, []);
const kg = LS.migrate({ days: days('heart') }); kg.hrAge = 40; kg.sex = 'm';
const need = s => { const b = app(s, at('12:00')); b.tab('trends'); b.click('vtopic', 'fit'); b.click('vopen', 'heart:vo2est'); return b.text(); };
assert.match(need(JSON.parse(JSON.stringify(kg))), /height and weight/);
kg.goals = { weightLb: 180 }; const t2 = need(kg); assert.match(t2, /Add your height/); assert.doesNotMatch(t2, /height and weight/);
console.log('everyday-find: no night and weight ok');

// 6. A morning check-in gone through with every question skipped is not asked about again the same day.
a = app(LS.migrate({ days: days('heart') }), at('08:00')); a.tab('today'); a.click('qstart', 'morning');
for (let i = 0; i < 7; i++) a.click('qnext');
assert.doesNotMatch(a.text(), /How do you feel\?|Morning check-in/); assert.deepEqual(a.errors, []);
console.log('everyday-find: morning ok');

// 7. A rough night: the line that sums up the signs is not followed by the same signs again. 8. Logged unwell, Movement asks for nothing.
const rough = days('heart'); for (const d in rough) Object.assign(rough[d], { hrvSource: 'ring', hrSource: 'ring', hrv: 50 + (+d.slice(8) % 3), hrAvg: 54 + (+d.slice(8) % 2) });
Object.assign(rough[T], { hrAvg: 63, hrv: 36 });
a = app(LS.migrate({ days: rough }), at('08:00')); a.tab('today'); a.ring('readiness');
assert.match(a.text(), /(Take it easy today|Possible early signs of illness): .*heart rate/); assert.doesNotMatch(a.text(), /Your heart rate asleep is|HRV is \d+% below/);
const ill = LS.migrate({ days: days('heart') }); LS.add(ill, 'symptom', { name: 'Sick', severity: 2 }, { at: T + 'T07:30' });
a = app(ill, at('12:00')); a.tab('today'); assert.match(a.text(), /Movement \d+ Rest today/); assert.deepEqual(a.errors, []);
// Resting is never sold with points on Health either, and brings no reminder to move.
a.tab('trends'); a.click('vtopic', 'move'); assert.match(a.text(), /Rest today/); assert.doesNotMatch(a.text(), /Rest today (Up to )?\+\d/); assert.deepEqual(a.errors, []);
// Nor is anyone called behind on a sick day or a trip: what is left is said instead. On a usual day it still is.
const aims = (f, sun) => { const s = LS.migrate({ days: days('heart') }); s.profile = { setupAt: '2026-01-01T08:00' }; f(s); const b = app(s, sun ? { clock: { now: Date.parse('2027-01-03T20:00:00') } } : at('20:00')); b.tab('trends'); b.click('vtopic', 'fit'); assert.deepEqual(b.errors, []); return b.text(); };
const aim = aims(() => {}, true), thu = aims(() => {}), sickAim = aims(s => LS.add(s, 'symptom', { name: 'Sick', severity: 2 }, { at: T + 'T07:30' })), tripAim = aims(s => { s.away = { from: T, to: '', tags: ['Away'], mute: [] }; });
assert.match(aim, /Strength days 0 of \d Behind/); assert.match(thu, /Strength days 0 of 2/); assert.doesNotMatch(thu, /Strength days 0 of 2 Behind/); for (const x of [sickAim, tripAim]) { assert.match(x, /Strength days 0 of \d/); assert.doesNotMatch(x, /Behind/); }
console.log('everyday-find: rough night and unwell ok');

// 9. An empty number offers the sheet that logs it, the short one the plus opens. Minutes say so, and a chart never names one step twice.
const nums = days('heart'); Object.keys(nums).sort().forEach((d, i) => { nums[d].restoreMin = i % 2; });
a = app(LS.migrate({ days: nums }), at('12:00')); a.tab('today');
for (const [k, say, sheet] of [['weight', 'Log weight', /Weight.*lb|kg/i], ['water', 'Log a drink', /Drinks.*Water/i], ['stool', 'Log a bathroom visit', /Bathroom/i], ['energy', 'Check in', /Energy.*Stress/i]]) {
  a.click('mopen', k); assert.ok(a.text().includes(say), k); a.click('mwhgo', { weight: 'kg', water: 'drink', stool: 'gut', energy: 'mood' }[k]); assert.match(a.text(), sheet); a.tab('today');
}
a.click('mopen', 'restoreMin'); assert.match(a.text(), /\d min (So far|\w)/); const side = a.html().match(/<svg class="tchart[\s\S]*?<\/svg>/)[0].match(/text-anchor="end">[^<]*/g).map(x => x.slice(18));
assert.equal(new Set(side).size, side.length, side.join()); assert.deepEqual(a.errors, []);
console.log('everyday-find: number pages ok');

// 10. A workout under way is one tap back from Today, and one with no sets has nothing to save.
const lift = LS.migrate({ days: days('heart') }); lift.gymPlan = { on: true }; lift.profile = { setupAt: '2026-01-01T08:00' };
lift.workout = { kind: 'strength', t0: at('12:00').clock.now - 6e5, i: 0, ex: [{ ex: 'Leg press', exercise: 'Leg press', name: 'Leg press', mode: 'total', target: [10, 10], done: [], cur: { reps: 10, kg: 50 } }] };
a = app(lift, at('12:00')); a.tab('today'); assert.match(a.text(), /Back to your workout/); a.click('mgymgo'); assert.match(a.text(), /Leg press/); a.click('fwend');
assert.match(a.text(), /No sets done.*Keep going.*Discard/); assert.doesNotMatch(a.text(), /Save workout/); a.tab('today'); assert.match(a.text(), /Save your workout/); assert.deepEqual(a.errors, []);
console.log('everyday-find: workout under way ok');

// 11. An older day is its date under its weekday, each said once (a long weekday broke in the middle beside Today).
a = app(LS.migrate({ days: days('heart') }), at('12:00')); a.tab('today'); a.click('prev'); assert.match(a.html(), /<\/span>Yesterday<\/h1>/); a.click('prev');
assert.match(a.html(), /<h1><span class="sub ck">Tuesday<\/span><span class="dh-date">Dec 29<\/span><\/h1>/); a.click('totoday'); assert.match(a.html(), /<\/span>Today<\/h1>/); assert.deepEqual(a.errors, []);
console.log('everyday-find: an older day ok');

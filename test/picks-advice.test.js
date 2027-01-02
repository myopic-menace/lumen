// Everett's picks of Jan 2 2027 that change advice: bedtime nearer the body clock, sick nights out of the sleep need.
const assert = require('assert'), SC = require('../assets/web/js/score.js'), QZ = require('../assets/web/js/quiz.js'), BD = require('../assets/web/js/bedtime.js');
const wind = x => Object.assign({ fromRing: true, goal: 7.5 * 3600, need: 7.5 * 3600, eff: 0.9, wake: 420, early: 420 }, x), b = { target: 1350, usual: 1350, start: 1335, end: 1365, wake: 420, eff: 0.9, from: 'nights' }, C = (start, x) => Object.assign({ ok: true, start: start }, x);
const at = (c, w, x) => BD.natural(Object.assign({}, b, x), c, w || wind()).target;
assert.strictEqual(at(C(15)), 1360, 'later, only as far as leaves 7h 30m before 7 AM'); // 420 + 1440 - 500
assert.strictEqual(at(C(15), wind({ early: 540, wake: 540 })), 1410, 'free mornings: at most an hour past the usual');
assert.strictEqual(at(C(1380), wind({ early: 540, wake: 540 })), 1380, 'all the way where there is room');
assert.strictEqual(at(C(1380), wind({ early: 360 })), 1350, 'work in the morning: it stays');
assert.strictEqual(at(C(1305)), 1305, 'earlier is always allowed'); assert.strictEqual(at(C(1200)), 1290, 'an hour at most');
assert.strictEqual(at(C(1355)), 1350, 'a few minutes are nothing'); assert.strictEqual(at(C(300)), 1350, 'night work is another life');
assert.strictEqual(at({ ok: false }), 1350); assert.strictEqual(at(C(15, { alarm: true })), 1350); assert.strictEqual(at(C(1305), null, { from: 'setup' }), 1350);
const moved = BD.natural(b, C(1305), wind()); assert.deepStrictEqual([moved.start, moved.end, moved.natural, moved.asleep], [1290, 1320, true, 555 * 54]);

const T = '2027-03-20', days = {}, ill = {}; for (let i = 0; i < 70; i++) { const d = SC.addDays(T, -i), sick = i >= 16 && i < 32; if (sick) ill[d] = 1; days[d] = { src: 'ring', sleepSource: 'ring', sleepFrom: 'stages', total: (sick ? 9.5 : 7.2) * 3600, timeInBed: 36000, efficiency: 90, bedStart: SC.addDays(d, -1) + 'T23:00:00', bedEnd: d + 'T07:00:00' }; }
assert(SC.sleepNeed(days, T, 8) > 7.7); assert(Math.abs(SC.sleepNeed(days, T, 8, d => !!ill[d]) - 7.2) < 1e-9, 'sleep debt counts against well nights');
const S = { days, log: [], profile: {} }; assert(QZ.windDown(S, T, true).need > 9 * 3600 - 1); QZ.sick = d => !!ill[d]; assert.strictEqual(QZ.windDown(S, T, true).need, 7.2 * 3600, 'and so does the bedtime'); QZ.sick = null;
console.log('picks-advice: ok');

'use strict';
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const DL = require('../assets/web/js/daylight.js');
const m = (h, min = 0) => h * 60 + min, far = { under: 'far', over: null, t: 0 };

// Far Off alone from 4 PM until 5 AM, to the minute at both ends.
for (const at of [m(0), m(4, 59), m(5), m(16), m(20), m(23, 59)]) assert.deepEqual(DL.at(at), far, 'minute ' + at);
// Each picture is whole at its own time.
assert.deepEqual(DL.at(m(6, 30)), { under: 'sunrise', over: null, t: 0 });
assert.deepEqual(DL.at(m(9)), { under: 'morning', over: null, t: 0 });
assert.deepEqual(DL.at(m(13)), { under: 'midday', over: null, t: 0 });
// Between two times the later picture comes in over the earlier one along t*t*(3-2t).
const half = DL.at(m(5, 45)); assert.deepEqual(half, { under: 'far', over: 'sunrise', t: 0.5 });
const quarter = DL.at(m(10)); assert.equal(quarter.under, 'morning'); assert.equal(quarter.over, 'midday'); assert.ok(Math.abs(quarter.t - 0.15625) < 1e-9);
const late = DL.at(m(15, 59)); assert.equal(late.under, 'midday'); assert.equal(late.over, 'far'); assert.ok(late.t > 0.9998 && late.t < 1);
// The light never jumps: from one minute to the next, each picture's share moves by under 2.5%.
const share = o => { const s = { far: 0, sunrise: 0, morning: 0, midday: 0 }; s[o.under] += 1 - o.t; if (o.over) s[o.over] += o.t; return s; };
for (let i = 0; i < 1440; i++) { const a = share(DL.at(i)), b = share(DL.at((i + 1) % 1440)); for (const k in a) assert.ok(Math.abs(a[k] - b[k]) < 0.025, 'jump at minute ' + i); }
// Every picture it can name is in the app, and the old art is not.
const img = path.join(__dirname, '..', 'assets', 'web', 'img'), have = fs.readdirSync(img).sort();
assert.deepEqual(have, ['sky-far.webp', 'sky-midday.webp', 'sky-morning.webp', 'sky-sunrise.webp']);
for (const [, name] of DL.KEYS) assert.ok(have.includes('sky-' + name + '.webp'));
// It has hours of its own: Night mode and the greeting are not in it.
const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'web', 'js', 'daylight.js'), 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, '');
assert.ok(!/nightHour|au-night|au-dawn/.test(src));
console.log('ok daylight: the sky at every minute');

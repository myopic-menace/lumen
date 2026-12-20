/* 0.90: SC.fmtNum stands in for toLocaleString('en-US') everywhere (it is about 25 times quicker in the WebView). It
   must write every number exactly as that call does: whole numbers, fractions, negatives, minus zero, huge values,
   NaN and Infinity, and anything that is not a number is still handed to its own toLocaleString. */
'use strict';
const assert = require('assert');
const SC = require('../assets/web/js/score.js');

let n = 0;
function same(v) { assert.strictEqual(SC.fmtNum(v), v.toLocaleString('en-US'), 'for ' + String(v) + ' (' + typeof v + ')'); n++; }

[0, -0, 1, -1, 9, 10, 99, 100, 999, 1000, -1000, 1001, 9999, 10000, 12345, 99999, 100000, 123456, 999999, 1000000, 1234567,
  -1234567, 8000, 400, 2147483647, -2147483648, 4294967296, 9007199254740991, -9007199254740991, 9007199254740992,
  1e15, 1e20, 123456789012345678901, 1e21, 1.5e300, -1e21, 0.5, -0.5, 1.25, 12345.678, 12345.6789, -9876.5, 0.0004, 0.0005,
  1.0005, 999.9995, 1e-7, 47.7, 46.4, 400.4999, NaN, Infinity, -Infinity, Number.MIN_VALUE, Number.MAX_VALUE, Number.EPSILON]
  .forEach(same);
// Every whole number around each place where a separator appears, and a spread of random ones.
for (let p = 1; p <= 15; p++) { const b = Math.pow(10, p); for (let d = -3; d <= 3; d++) { same(b + d); same(-(b + d)); } }
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
for (let i = 0; i < 20000; i++) {
  const mag = Math.pow(10, Math.floor(rnd() * 12)), v = (rnd() - 0.3) * mag;
  same(Math.round(v)); same(v); same(Math.round(v * 10) / 10); same(Math.round(v * 100) / 100);
}
// Not a number: the value's own toLocaleString, as before (a string stays as it is, a date is a date).
assert.strictEqual(SC.fmtNum('8000'), '8000'); n++;
const day = new Date(Date.UTC(2026, 11, 20, 18, 0));
assert.strictEqual(SC.fmtNum(day), day.toLocaleString('en-US')); n++;
assert.throws(() => SC.fmtNum(null), TypeError); n++;
assert.throws(() => SC.fmtNum(undefined), TypeError); n++;
// No caller is left using the slow call, apart from the fallbacks that stand in for it outside the app.
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '../assets/web/js');
fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'zxing.min.js').forEach(f => {
  fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
    if (line.indexOf(".toLocaleString('en-US')") < 0) return;
    const fallback = /return v\.toLocaleString\('en-US'\)/.test(line) || /^\s*(\/\/|\/\*|\*)/.test(line) || /as toLocaleString\('en-US'\) writes/.test(line);
    assert.ok(fallback, f + ':' + (i + 1) + ' still calls toLocaleString(\'en-US\'): use fmtNum');
  });
});
n++;
console.log('numfmt: ' + n + ' checks passed');

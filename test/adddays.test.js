/* 0.74: the scores' day stepping (SC.addDays) is arithmetic now. It must answer exactly what the Date route answered,
   for every real day and step, and fall back to that route (same answer, same error) for anything that is not a plain
   calendar date. */
'use strict';
var SC = require('../assets/web/js/score.js');
function old(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function run(f, a, b) { try { return f(a, b); } catch (e) { return 'throws ' + e.name; } }
var n = 0, bad = [];
function same(a, b) { n++; var x = run(old, a, b), y = run(SC.addDays, a, b); if (x !== y && bad.length < 5) bad.push(JSON.stringify(a) + ' ' + String(b) + ': was ' + x + ', now ' + y); }
var STEPS = [-5000, -800, -366, -365, -91, -60, -31, -30, -29, -28, -27, -8, -7, -2, -1, 0, 1, 2, 6, 7, 27, 28, 29, 30, 31, 60, 365, 366, 5000];
for (var t = Date.UTC(1999, 0, 1); t < Date.UTC(2033, 0, 1); t += 864e5) { var s = new Date(t).toISOString().slice(0, 10); STEPS.forEach(function (k) { same(s, k); }); }
// Leap days, dates that do not exist, the edges of four-digit years, and things that are not dates or whole days.
['2026-02-29', '2026-02-30', '2026-02-31', '2026-04-31', '2024-02-29', '2100-02-29', '2000-02-29', '1900-03-01', '2100-03-01', '2026-13-01', '2026-00-10', '2026-01-00', '2026-01-32',
  '0999-01-01', '1000-01-01', '9999-12-31', '9999-12-01', '', null, undefined, '2026-12-16T08:00', '2026-1-5', 'abcd-ef-gh', 20261216, '2026-12-16 ', ' 2026-12-16'].forEach(function (d) {
  [-4000000, -400000, -399999, -40, -1, 0, 1, 40, 399999, 400000, 4000000, 1.5, -1.5, NaN, Infinity, '1', '-1', null, undefined, 2147483648, -2147483649, -0].forEach(function (k) { same(d, k); });
});
if (bad.length) { console.error('FAIL addDays differs from the Date route:\n  ' + bad.join('\n  ')); process.exitCode = 1; }
else console.log(n + ' day-stepping checks match the Date route');

/* 0.117 A late start and a planned dinner through the real app.js: the Food page, the search box and the phone's reminders.
   The clock reads 11:24 AM. Synthetic data only. */
'use strict';
var fs = require('fs'), path = require('path');
// The same tiny fake page the food page's own test uses, up to its first scenario.
var src = fs.readFileSync(path.join(__dirname, 'foodday.smoke.js'), 'utf8'), cut = src.indexOf('\nrun(evState');
if (cut < 0) throw new Error('foodday.smoke.js changed: no harness found');
var H = new Function('require', '__dirname', 'process', src.slice(0, cut) + '\nreturn { run: run, check: check, state: evState, TODAY: TODAY, YDAY: YDAY, done: function () { return n; } };')(require, __dirname, process);
var check = H.check;
function clone(x) { return JSON.parse(JSON.stringify(x)); }
var late = clone(H.state); late.log = []; late.wakeAnchor = 400;
late.days[H.TODAY].bedStart = H.YDAY + 'T22:30'; late.days[H.TODAY].bedEnd = H.TODAY + 'T08:40';

H.run(late, function (A) {
  check('Today offers the usuals, not a time', /class="usuals"/.test(A.html()) && !/11:00 Shake/.test(A.html()));
  A.tab('log'); A.click('lpane', 'food'); var h = A.html();
  check('the Food page says why, and shows the moved times', /You woke at 8:40 AM, so today moved 2 h later/.test(h) && /<b>9:00 Shake/.test(h) && /<b>1:00 Shake/.test(h) && /<b>1:50 Shake/.test(h) && !/<b>7:00 Shake/.test(h) && /0 of 4 today/.test(h));
  A.click('lztick', 'r1@07:00');
  check('ticking a moved one that went by logs it at the moved time', A.saved().log.some(function (e) { return e.slot === 'r1@07:00' && e.at === H.TODAY + 'T09:00'; }));
  A.click('lzlate', 'off');
  check('usual times come back in one tap', /Usual times today/.test(A.html()) && /<b>7:00 Shake/.test(A.html()) && /of 5 today/.test(A.html()));
  A.click('lzlate', 'on'); check('and can move again', /so today moved/.test(A.html()));
});

H.run(clone(H.state), function (A) {
  A.tab('log'); A.click('lpane', 'food');
  check('no late start, no line about it', !/so today moved|Usual times today/.test(A.html()));
  A.click('lzpnew'); check('Plan a Later Meal opens the search box', /Plan a later meal/.test(A.html()) && /placeholder="Dinner out at 6"/.test(A.html()));
  A.els['lf-q'] = { id: 'lf-q', value: 'dinner out at 6' }; A.click('xfsearch');
  check('typing the meal and time offers the plan', /Dinner out<\/b><i>6:00 PM · saves 700 kcal/.test(A.html()));
  A.click('lzplan'); var h = A.html(), p = A.saved().mealPlan[H.TODAY];
  check('one tap saves it and goes back to the Food page', p.length === 1 && p[0].at === '18:00' && p[0].kcal === 700 && /Dinner out<\/b><small>6:00 PM · 700 kcal saved/.test(h));
  check('the set times before it make the room', (h.match(/Saved for dinner out/g) || []).length === 2 && /2 of 3 today/.test(h));
  A.click('lzpmore', p[0].id); check('the calories can be changed', A.saved().mealPlan[H.TODAY][0].kcal === 800);
  A.click('lzphad', p[0].id); check('it cannot be logged hours early', !A.saved().log.some(function (e) { return e.plan; }));
  A.click('lzpdrop', p[0].id); check('removing it brings the times back', !(A.saved().mealPlan || {})[H.TODAY] && !/Saved for dinner/.test(A.html()));
});

var meals = clone(H.state); meals.foodDay = { mode: 'meals', routines: [] };
H.run(meals, function (A) { A.tab('log'); A.click('lpane', 'food'); check('a phone on meals sees none of it', !/Plan a later meal|fd-rt/.test(A.html())); });

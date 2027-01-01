/* Longevity by real health, through the real app.js: push-ups become its own part, work outside the gym counts, and the
   before and now page follows. All numbers are made up. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
var n = 0, DAY = '2026-12-17', NOW = new Date(2026, 11, 17, 10, 30).getTime();
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A) console.error('     ' + A.text().slice(0, 2500)); process.exit(1); } }
function clean(A) { return !/undefined|NaN|\[object|Infinity|null/.test(A.text()) && !A.errors.length; }
function person() {
  var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); P.ingestFile(s.days, 's.json', JSON.stringify(SM.make(DAY, 100)));
  s.profile = { setupAt: '2026-09-01T08:00', wake: '07:00', bed: '22:30' }; s.quizDone = { morning: DAY }; s.hrAge = 40; s.sex = 'm'; s.units = 'us';
  for (var i = 0; i < 100; i++) { var d = SC.addDays(DAY, -i); if (s.days[d]) s.days[d].steps = 6500; if (i % 2) LS.add(s, 'cardio', { activity: 'Bike', min: 30 }, { at: d + 'T17:00' }); }
  return s;
}
function parts(s) { var A = app(s, { clock: { now: NOW } }); A.click('mopen', 'roadmap'); A.click('mroadmore'); A.click('mroadfold', 'parts'); return A; }
var top = function (A) { return +/More (\d+)/.exec(A.text())[1]; }, chart = function (A) { return /from (\d+) to (\d+)/.exec(A.html()).slice(1).map(Number); };
var A = parts(person()), was = top(A);
check('without a check, strength waits and says what to do', /Strength –/.test(A.text().replace(/\s+/g, ' ')) && /15% of the score\. Count your push-ups in one set\. 100 takes \d+ push-ups/.test(A.text()) && clean(A), A);
check('movement is a tenth of it', /10% of the score\. About 10 points at most/.test(A.text()), A);
A.click('mroadfit'); A.field('rf-push', '0'); A.click('mroadfitsave');
check('none at all is a count too', LS.ofType(A.st(), 'metric').some(function (e) { return e.name === 'Push-ups in one set' && +e.value === 0; }) && clean(A), A);
var low = parts(A.st()); check('and it counts as the lowest', /0 push-ups/.test(low.text()) && top(low) < was && clean(low), low);
var s = person(); LS.add(s, 'metric', { name: 'Push-ups in one set', value: 45, unit: 'reps' }, { at: DAY + 'T08:00' }); var hi = parts(s);
check('a strong check lifts it', /45 push-ups · 100/.test(hi.text().replace(/\s+/g, ' ')) && top(hi) > was && clean(hi), hi);
check('a first check puts no step in the chart', Math.abs((chart(hi)[1] - chart(hi)[0]) - (chart(A = parts(person()))[1] - chart(A)[0])) <= 3, hi);
s = person(); LS.add(s, 'metric', { name: 'Push-ups in one set', value: 45, unit: 'reps' }, { at: '2025-11-01T08:00' }); A = parts(s); check('a check over a year old no longer counts', /Count your push-ups/.test(A.text()), A);
A = app(person(), { clock: { now: new Date(2027, 0, 2, 10).getTime() } }); A.click('xscorecmp'); check('the before and now page names both dates', /Longevity on Dec 31/.test(A.text()) && /Strength is its own part/.test(A.text()) && clean(A), A);
A = parts(person()); var fold = A.html().indexOf('How it is scored'), head = A.html().slice(A.html().indexOf('pt-part'), fold);
check('the parts show names, numbers and bars, and the words wait in the fold', fold > 0 && !/<small>|of the score/.test(head) && /15% of the score/.test(A.html().slice(fold)), A);
check('and nothing is asked twice while a check is on top', !/Do you smoke|Count your push-ups|Add blood/.test(head), A);
console.log(n + ' health score screen checks passed');

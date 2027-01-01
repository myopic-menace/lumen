/* What goes on top of the roadmap, through the real app.js: a check, a body sliding for months, and things past exercise.
   All numbers are made up. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js'), n = 0;
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A) console.error('     ' + A.text().slice(0, 1500)); process.exit(1); } }
var DAY = '2026-12-17', add = SC.addDays, ok = function (A) { return !/undefined|NaN|\[object|Infinity|null/.test(A.text()) && !A.errors.length; };
/* o: { climb: beats more a week, bp: [sys, dia, days], smoke, drinks: each evening, size } */
function person(o) {
  var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); P.ingestFile(s.days, 's.json', JSON.stringify(SM.make(DAY, 185)));
  s.profile = { setupAt: '2026-05-01T08:00', wake: '07:00', bed: '22:30' }; s.quizDone = { morning: DAY }; s.hrAge = 40; s.sex = 'm'; s.units = 'us'; s.smoking = o.smoke === undefined ? [{ day: '2026-06-01', v: 'n' }] : o.smoke ? [{ day: '2026-06-01', v: o.smoke }] : [];
  if (o.size !== false) { s.heightCm = 178; LS.add(s, 'weight', { kg: 80 }, { at: add(DAY, -3) + 'T08:00' }); }
  LS.add(s, 'metric', { name: 'Push-ups in one set', value: 45, unit: 'reps' }, { at: add(DAY, -2) + 'T17:00' });
  for (var i = 0; i < 185; i++) { var d = add(DAY, -i), w = new Date(d + 'T12:00:00Z').getUTCDay(), r = s.days[d]; if (r) { r.steps = 7000; r.hrAvg = Math.round(56 + (o.climb ? Math.max(0, 12 - i / 7) * o.climb : 0)); }
    if (i && [1, 3, 5].includes(w)) LS.add(s, 'cardio', { activity: 'Bike', min: 30 }, { at: d + 'T17:00' }); if (o.drinks && i && i < 28) LS.add(s, 'alcohol', { name: 'Beer', drinks: o.drinks }, { at: d + 'T19:00' }); }
  for (i = 1; i <= (o.bp ? o.bp[2] : 0); i++) { LS.add(s, 'metric', { name: 'Systolic BP', value: o.bp[0], unit: 'mmHg' }, { at: add(DAY, -i) + 'T08:00' }); LS.add(s, 'metric', { name: 'Diastolic BP', value: o.bp[1], unit: 'mmHg' }, { at: add(DAY, -i) + 'T08:00' }); }
  return s;
}
function open(s, day) { var d = (day || DAY).split('-'), A = app(s, { clock: { now: new Date(+d[0], +d[1] - 1, +d[2], 10, 30).getTime() } }); A.click('mopen', 'roadmap'); return A; }
var A = open(person({ size: false })); check('a missing height and weight comes first', /One short check Add your height and weight/.test(A.text()) && ok(A), A);
A.click('mroadoff', 'check:size'); check('Not now gives the top back', !/One short check/.test(A.text()) && /class="kicker">Today</.test(A.html()) && ok(A), A);
check('and it stays away for two weeks', A.st().longPlan.off['check:size'] === add(DAY, 14), A);
A = open(person({ smoke: '' })); check('smoking is one question with two answers', /Do you smoke\?/.test(A.text()) && /data-act="bsmoke" data-id="y"/.test(A.html()), A);
A.click('bsmoke', 'n'); check('No settles it', !/Do you smoke/.test(A.text()) && ok(A), A);
A = open(person({ bp: [112, 72, 1] })); check('a blood pressure begun is finished, even in the week of another check', /Check your blood pressure again/.test(A.text()) && /1 day done/.test(A.text()), A);
A = open(person({ bp: [136, 86, 4] })); check('a high average brings wall sits', /Wall sits on 3 days/.test(A.text()) && /136 over 86/.test(A.text()) && ok(A), A);
A.click('mroadtake', 'press'); check('taken on, the day’s step is back', !/Wall sits/.test(A.text()) && A.st().longPlan.taken.press === DAY && ok(A), A);
A = open(person({ smoke: 'y' })); check('stopping smoking outranks the week’s step', /First Pick a day to stop smoking/.test(A.text()), A);
A.click('mroadnote', 'smoke'); check('help with it goes to the appointment notes', /I want help to stop smoking/.test(A.st().visit.note) && !/Pick a day/.test(A.text()) && ok(A), A);
A = open(person({ drinks: 3.5 })); check('drinking gets a number for the week', /Keep it to 17 drinks this week|Keep it to 18 drinks this week/.test(A.text()) && ok(A), A);
A = open(person({ climb: 0.9, size: false })); check('a heart rate asleep climbing for two months comes before everything', /First Ask a doctor about your heart rate/.test(A.text()) && /in 2 months/.test(A.text()) && ok(A), A);
A.click('mroadmore'); A.click('mroadfold', 'later'); check('and hard minutes wait meanwhile', /Waits while your heart rate asleep is up/.test(A.text()), A);
A.back(); A.click('mroadnote', 'slide'); check('the note says what changed, and the top moves on', /My average heart rate asleep rose from about/.test(A.st().visit.note) && !/Ask a doctor about your heart/.test(A.text()) && ok(A), A);
var s = person({ smoke: 'y', size: false }); LS.add(s, 'mood', { mood: 3, issue: 'illness' }, { at: DAY + 'T08:00' }); A = open(s); check('unwell: no check and nothing new', !/One short check|Pick a day/.test(A.text()) && ok(A), A);
A = open(person({})); check('someone with nothing to check or change just gets the week’s step', !/One short check|First /.test(A.text().replace(/First try|first/g, '')) && /class="kicker">Today</.test(A.html()) && ok(A), A);
console.log('longfront.smoke.js: ' + n + ' checks passed');

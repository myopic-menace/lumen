/* The Longevity roadmap's pages through the real app.js: many made-up starting points, every page, every tap.
   All numbers are made up. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js'), roadpeople = require('./roadpeople.fixture.js');
var n = 0;
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A) console.error('     ' + A.text().slice(0, 2500)); process.exit(1); } }
function clean(A) { return !/undefined|NaN|\[object|Infinity|null/.test(A.text()) && !A.errors.length; }
var DAY = '2026-12-17', add = SC.addDays; // a Thursday
function at(day, h) { var d = day.split('-'); return { now: new Date(+d[0], +d[1] - 1, +d[2], h || 10, 30).getTime() }; }
// A saved time some minutes later, kept in the same form.
function later(t, min) { var m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(.*)$/.exec(t); return new Date(Date.parse(m[1] + ':00Z') + min * 6e4).toISOString().slice(0, 16) + m[2]; }
/* o: { nights, easy: minutes of each Monday, Wednesday and Friday ride, str: minutes on Tuesdays, steps, end, short: minutes less sleep, uneven: every other night 2.5 hours later } */
function person(o) {
  o = Object.assign({ nights: 100, easy: 30, str: 25, steps: 6500, end: DAY, push: 45 }, o); var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  if (o.nights) P.ingestFile(s.days, 's.json', JSON.stringify(SM.make(o.end, o.nights)));
  s.profile = { setupAt: '2026-09-01T08:00', wake: '07:00', bed: '22:30' }; s.quizDone = { morning: o.end }; s.hrAge = 40; s.sex = 'm'; s.units = 'us';
  if (o.push) LS.add(s, 'metric', { name: 'Push-ups in one set', value: o.push, unit: 'reps' }, { at: add(o.end, -5) + 'T17:00' });
  for (var i = 0; i < o.nights; i++) {
    var d = add(o.end, -i), w = new Date(d + 'T12:00:00Z').getUTCDay(); if (s.days[d]) { if (o.steps) s.days[d].steps = o.steps + (i * 37 % 9) * 100; else delete s.days[d].steps; }
    if (o.short && s.days[d] && s.days[d].total) s.days[d].total -= o.short * 60; if (o.uneven && i % 2 && s.days[d] && s.days[d].bedStart) ['bedStart', 'bedEnd'].forEach(function (k) { s.days[d][k] = later(s.days[d][k], 150); });
    if (!i) continue; if (o.easy && [1, 3, 5].indexOf(w) >= 0) LS.add(s, 'cardio', { activity: 'Bike', min: o.easy }, { at: d + 'T17:00' }); if (o.str && w === 2) LS.add(s, 'cardio', { activity: 'Strength', min: o.str }, { at: d + 'T17:00' });
  }
  return s;
}
function open(s, day, h) { var A = app(s, { clock: at(day || DAY, h) }); A.click('mopen', 'roadmap'); for (var i = 0; quiet && i < 5; i++) { var b = /data-act="mroadoff" data-id="([^"]+)"/.exec(A.html()); if (!b) break; A.click('mroadoff', b[1]); } return A; }
function more(A, id) { A.click('mroadmore', id); return A; }
var count = function (A, re) { return (A.html().match(re) || []).length; }, A, S, before;

// Checks and steps past exercise take the top until put off (longfront.smoke.js); from here on these tests look at the day's step.
var quiet = false;
/* ---------- anyone's starting point ---------- */
var FOLDS = ['look', 'try', 'blood', 'fit', 'later', 'parts'], seen = {};
[0, 2, 9, 25, 40, 100].forEach(function (nights) { [0, 15, 45, 90].forEach(function (easy, j) { [false, true].forEach(function (odd) {
  var s = person({ nights: nights, easy: easy, str: [0, 20, 40, 45][j], steps: odd ? 0 : 3000 + j * 2800, short: j === 1 ? 90 : 0, uneven: j === 2 }); if (odd) { delete s.hrAge; delete s.sex; } else if (j === 3) s.hrAge = 67;
  if (j === 1) s.gear = { day: DAY, mode: 'push' }; if (j === 2) s.gear = { day: DAY, mode: 'mvd' };
  var B = open(s), who = nights + ' nights, ' + easy + ' min' + (odd ? ', no age or steps' : ''); check('the roadmap opens for ' + who, /<h1>Roadmap<\/h1>/.test(B.html()) && clean(B), B);
  var first = (B.html().match(/<button/g) || []).length; check('the first page stays short for ' + who, B.text().split(/\s+/).length <= 90 && first <= 14 && count(B, /class="ro-now"/g) === 1 && count(B, /class="(done|plan|spare|no)( t)?"/g) % 7 === 0, B);
  more(B); check('the rest is one tap away for ' + who, /<h1>More<\/h1>/.test(B.html()) && clean(B), B); FOLDS.forEach(function (f) { B.click('mroadfold', f); check(f + ' opens for ' + who + ', alone', clean(B) && !/years (gained|added|longer)/i.test(B.text()) && count(B, /class="lr-fold"[^>]*aria-expanded="true"/g) <= 1, B); });
  var keys = (B.html().match(/data-act="mroadstep" data-id="(\w+)"/g) || []).map(function (x) { return /data-id="(\w+)"/.exec(x)[1]; }).filter(function (k, i, a) { return a.indexOf(k) === i; }); check('at most two steps for ' + who, keys.length <= 2, B);
  keys.forEach(function (k) { seen[k] = 1; B.click('mroadstep', k); check(k + ' has its page for ' + who, clean(B) && /It changes every week/.test(B.text()), B); B.back(); });
  B.back(); B.click('mroadset'); check('settings open for ' + who, clean(B) && /Steps at once/.test(B.text()), B); B.back(); B.click('mroadfit'); check('the fitness check opens for ' + who, clean(B) && /Push-ups in a row/.test(B.text()), B);
  check('Back returns to the roadmap, then to Today', B.back() && /<h1>Roadmap/.test(B.html()) && B.back() && /day-line/.test(B.html()) && clean(B), B);
}); }); });
[{ short: 150, easy: 100, str: 45, steps: 11000 }, { easy: 100, str: 45, steps: 4000 }].forEach(function (o, i) { var B = open(person(o)), k = ['longer', 'steps'][i]; more(B); check('a person short on ' + k + ' gets that step', new RegExp('data-act="mroadstep" data-id="' + k + '"').test(B.html()) && clean(B), B); B.click('mroadstep', k); check('with its page', clean(B) && /It changes every week/.test(B.text()), B); seen[k] = 1; });
check('those people were given different steps', Object.keys(seen).length >= 5);

quiet = true;
/* ---------- a week, and the kind of day ---------- */
A = open(person());
check('one thing leads, with the week and its goal', count(A, /class="ro-now"/g) === 1 && /Heart rate asleep from 59 to 57/.test(A.text()) && count(A, /class="ro-dots"/g) === 1, A);
more(A); check('behind More: this week’s steps and what they are worth', /Heart rate asleep from 59 to 57 Easy cardio, 60 of 120 minutes/.test(A.text()), A);
check('the outlook is a range beside doing nothing, and never years', /expect \d+ to \d+ by June 2027/.test(A.text()) && /Change nothing/.test(A.text()), A);
S = person(); S.gear = { day: DAY, mode: 'push' }; A = open(S);
check('a Push day makes today bigger and says what it can add', /45 easy minutes You picked a Push day\./.test(A.text()), A);
S.gear = { day: DAY, mode: 'mvd' }; A = open(S); check('a minimum viable day asks for ten minutes', /10 easy minutes A small day still counts\./.test(A.text()) && !/Push day/.test(A.text()), A);
S.gear = { day: DAY, mode: 'push' }; S.restDays = {}; S.restDays[DAY] = 1; A = open(S); check('a rest day wins over Push', /Rest day/.test(A.text()) && !/Push day/.test(A.text()) && clean(A), A);
S = person(); A = open(S); A.back(); before = JSON.stringify(A.st().longPlan); A = open(A.st(), '2026-12-18'); check('the steps hold still inside a week', JSON.stringify(A.st().longPlan) === before, A);

/* ---------- close weeks, missed weeks (Everett, Dec 22 2026) ---------- */
function weekLater(minutes) { // the plan is made on Monday Dec 7, the week is lived, and Lumen opens on Monday the 14th
  var s = person({ end: '2026-12-06' }); s = open(s, '2026-12-07').st(); minutes.forEach(function (m, i) { if (m) LS.add(s, 'cardio', { activity: 'Bike', min: m }, { at: add('2026-12-07', i) + 'T17:00' }); }); s.quizDone = { morning: '2026-12-14' }; return more(open(s, '2026-12-14'), 'look');
}
var ask0 = 120, full = weekLater([30, 0, 30, 0, 30, 30]), close = weekLater([30, 0, 30, 0, 30, 18]), half = weekLater([15, 0, 15, 0, 15, 15]), ask = function (B) { return B.st().longPlan.now.steps.filter(function (x) { return x.k === 'easy'; })[0].ask; };
check('a met week grows the goal and says why', ask(full) > ask0 && /Last week/.test(full.text()) && clean(full), full);
check('a close week keeps it, and close counts', ask(close) === ask0 && /108 minutes of 120/.test(close.text()), close);
check('half a week eases it, without going below what was done', ask(half) < ask0 && ask(half) >= 60, half);
close.click('mroadstep', 'easy'); check('the step says why it stayed', /Last week was 108 minutes of 120\. Close counts\. It stays the same\./.test(close.text()), close);

/* ---------- Sunday ---------- */
A = open(person({ end: '2026-12-14' }), '2026-12-14'); S = A.st(); [2, 4].forEach(function (i) { LS.add(S, 'cardio', { activity: 'Bike', min: 45 }, { at: add('2026-12-14', i) + 'T17:00' }); }); A = open(S, '2026-12-20', 18);
check('Sunday evening looks back first, in one line', /Sunday look-back \d+ days? done/.test(A.text()) && clean(A), A); A.click('mroadmore', 'look'); check('the whole week says what happens from tomorrow', /Sunday look-back/.test(A.text()) && /From tomorrow it/.test(A.text()) && clean(A), A);
A.back(); A.back(); check('and Today no longer asks once it was opened', !/class="dl-row" data-act="mopen" data-id="whole"/.test(A.html()) && !/Longevity roadmap/.test(A.text()), A);
A.click('mopen', 'whole'); check('which carries the same look-back', /Sunday look-back/.test(A.text()) && /From tomorrow it/.test(A.text()) && /Your one next step/.test(A.text()) && clean(A), A);
A.click('mopen', 'roadmap'); A.back(); check('and the roadmap goes back to it', /Whole health/.test(A.text()), A);

/* ---------- settings and safety ---------- */
A = open(person()); A.click('mroadset'); A.click('mroadslots', '1'); A.back(); check('one step at a time, if that is enough', count(A, /data-act="mroadstep"/g) <= 2 && !/Strength/.test(A.text()), A);
A.click('mroadset'); A.click('mroadslots', '3'); A.click('mroadlight', 'on'); A.back(); check('a lighter week shrinks training only', /A lighter week, and it counts\./.test(A.text()) && clean(A), A);
S = person({ easy: 50, str: 45, steps: 9500 }); A = open(S); check('hard minutes wait for the safety questions', !/data-act="mroadstep" data-id="hard"/.test(A.html()), A);
A.click('mroadset'); A.click('mroadheart', 'n'); A.click('mroadsigns', 'n'); A.back(); check('and open once both are answered no', /data-act="mroadstep" data-id="hard"/.test(A.html()), A);
A.click('mroadset'); A.click('mroadheart', 'y'); check('a yes means a doctor first', /See a doctor before hard training/.test(A.text()), A); A.back(); check('and takes them off the plan', !/data-act="mroadstep" data-id="hard"/.test(A.html()), A);
S = person(); LS.add(S, 'mood', { issue: 'illness' }, { at: DAY + 'T07:00', src: 'morning' }); A = open(S); check('feeling unwell pauses training', /Rest today .*Nothing counts as missed\./.test(A.text()) && clean(A), A);

/* ---------- blood work ---------- */
function result(s, name, v, unit, ref, ago) { LS.add(s, 'metric', { name: name, value: v, unit: unit, reference: ref }, { at: add(DAY, -ago) + 'T09:00' }); }
S = person(); A = more(open(S)); var score = /(\d+)\s+Follow the plan/.exec(A.text()); result(S, 'LDL-C', 128, 'mg/dL', '0-130', 100); result(S, 'LDL-C', 99, 'mg/dL', '0-130', 4); result(S, 'Hemoglobin', 10.9, 'g/dL', '13-17', 4); A = more(open(S)); A.click('mroadfold', 'blood');
check('new results are compared, and one outside the lab’s range goes to a doctor', /A real drop from 128/.test(A.text()) && /Hemoglobin Outside the lab’s range, so show your doctor/.test(A.text()) && clean(A), A);
check('one good LDL and a low hemoglobin leave the score alone, and medicines are left to the doctor', score && new RegExp(" " + score[1] + " Follow the plan").test(A.text()) && /Cholesterol and blood sugar count in your score/.test(A.text()) && !/statin|supplement|dose/i.test(A.text()), A);

/* ---------- fitness check ---------- */
A = open(person({ push: 0 })); A.click('mroadfit'); A.field('rf-push', '24'); A.field('rf-plank', '1:20'); A.field('rf-leg', '180'); A.click('mroadfitsave'); if (!/<h1>More</.test(A.html())) { if (!/<h1>Roadmap</.test(A.html())) A.back(); more(A); } A.html().indexOf('lr-mark') < 0 && A.click('mroadfold', 'fit');
check('gym marks are kept, first try beside the newest', /Push-ups in one set First try 24/.test(A.text()) && /Plank First try 1:20/.test(A.text()) && /180 lb/.test(A.text()) && clean(A), A);

A = open(person()); A.click('mroadfit'); A.els.view.handlers.change({ target: { id: 'rf-test', value: 'run15', closest: function () { return null; }, getAttribute: function () { return null; } } }); A.flush();
check('a timed run asks for its time', /Your time, minutes and seconds/.test(A.text()) && clean(A), A);
A.field('rf-test', 'run15'); A.field('rf-time', '11:30'); A.click('mroadfitsave'); if (!/<h1>More</.test(A.html())) { if (!/<h1>Roadmap</.test(A.html())) A.back(); more(A); } A.html().indexOf('lr-mark') < 0 && A.click('mroadfold', 'fit');
check('a timed run counts as a measured test at once', !/Fitness test Not yet/.test(A.text()) && LS.ofType(A.st(), 'metric').some(function (e) { return /^VO/.test(e.name) && +e.value === 45.5; }) && clean(A), A);

/* ---------- goals, ways and the one check (Everett's picks, Jan 1 2027) ---------- */
A = open(person({ easy: 15 })); check('the goal is a result, one tap from another way', /Heart rate asleep from 59 to 57/.test(A.text()) && /class="ro-aim" data-act="mroadstep" data-id="easy"/.test(A.html()), A);
A = open(person()); A.click('mroadstep', 'easy'); A.click('mroadway', 'cardio:steps'); check('a tap changes the way to the same result', /Heart rate asleep from 59 to 57/.test(A.text()) && /[\d,]+ steps a day/.test(A.text()) && A.st().longPlan.ways.cardio.k === 'steps' && clean(A), A);
A = open(A.st()); more(A); check('and it stays that way', /More steps, [\d,]+ a day so far/.test(A.text()), A); A.click('mroadstep', 'steps'); A.click('mroadway', 'cardio:easy'); check('its own page changes with it', /120 minutes, 4 walks/.test(A.text()) && /It changes every week/.test(A.text()) && clean(A), A);
S = person({ push: 12, easy: 90 }); A = more(open(S)); check('strength is a number to reach', /Push-ups from 12 to 14/.test(A.text()) && clean(A), A); A.click('mroadstep', 'strength'); A.click('mroadway', 'strength:work'); check('heavy work is one of its ways', /digging, hauling or carrying/.test(A.text()) && clean(A), A);
A.click('mroadgo', 'strength'); check('and starting it runs a timer under a name that counts', A.st().workout && A.st().workout.activity === 'Heavy work' && clean(A), A);
quiet = false; S = person({ push: 0 }); S.heightCm = 178; S.smoking = [{ day: DAY, v: 'n' }]; LS.add(S, 'weight', { kg: 80 }, { at: DAY + 'T07:00' }); ['Systolic BP', 'Diastolic BP'].forEach(function (k, j) { [9, 10, 11].forEach(function (b) { LS.add(S, 'metric', { name: k, value: j ? 72 : 112, unit: 'mmHg' }, { at: add(DAY, -b) + 'T08:00' }); }); }); A = open(S);
check('one short check at a time', count(A, /One short check/g) === 1 && /One short check Count your push-ups in one set/.test(A.text()) && !/Measure your waist/.test(A.text()), A);
A.click('mroadfit', 'push'); check('it opens with only that on the page', /<h1>Push-ups in one set/.test(A.html()) && !/rf-plank/.test(A.html()) && /Lower until your elbows/.test(A.text()), A);
A.field('rf-push', '18'); A.click('mroadfitsave'); if (!/<h1>Roadmap</.test(A.html())) A.back(); check('once done, no second check the same day, and strength is a goal', !/One short check/.test(A.text()) && /Push-ups from 18 to 20/.test(more(A).text()) && clean(A), A);
S = person(); S.heightCm = 178; LS.add(S, 'weight', { kg: 80 }, { at: DAY + 'T07:00' }); A = open(S); check('a question has its two answers', /Do you smoke\?/.test(A.text()) && /data-act="bsmoke" data-id="n">No</.test(A.html()) && /data-act="bsmoke" data-id="y">Yes</.test(A.html()), A);
quiet = true;

/* ---------- starting ---------- */
A = open(person()); A.click('mroadstep', 'easy'); check('a step no longer offers a habit', !/habit/i.test(A.text()), A);
A.click('mroadgo', 'easy'); check('a session starts from the step', clean(A) && !/When it changes/.test(A.text()), A);

/* ---------- sample data ---------- */
S = LS.migrate({ days: {}, imports: [], sample: true }); P.ingestFile(S.days, 's.json', JSON.stringify(SM.make(DAY, 60))); A = app(S, { clock: at(DAY) }); before = JSON.stringify(A.st() && A.st().longPlan); A.click('mopen', 'roadmap');
check('sample data shows a plan, says it is a sample and saves nothing', clean(A) && /sample/i.test(A.text()) && JSON.stringify(A.st().longPlan) === before, A);
/* ---------- 0.133: an estimate needs a height and a weight ---------- */
quiet = false; A = open(person()); check('with no height or weight it asks, once, for both', count(A, /Add your height and weight/g) === 1 && clean(A), A);
A.click('mwhopen', 'weight'); check('the ask opens the height field', /Height, feet/.test(A.text()) && clean(A), A); A.back(); check('and Back returns to the roadmap', /<h1>Roadmap/.test(A.html()), A);
S = person(); S.heightCm = 178; A = open(S); check('then only for the weight', /Add your weight/.test(A.text()) && !/Add your height/.test(A.text()), A); A.click('mwhgo', 'kg'); check('which opens the weight form', /Weight/.test(A.text()) && clean(A), A);
LS.add(S, 'weight', { kg: 79 }, { at: DAY + 'T07:00' }); A = open(S); check('and then for neither', !/Add your (height|weight)/.test(A.text()) && clean(A), A); quiet = true;

A = app(person(), { clock: at(DAY) }); A.tab('trends'); A.click('vtab', 'metrics'); A.click('vall'); A.click('vgrp', 'activity'); A.click('vopen', 'activity:vo2est');
check('the empty chart says what the estimate needs', /once it knows your height and weight\./.test(A.text()) && /data-act="mwhopen" data-id="weight"/.test(A.html()) && clean(A), A);

console.log(n + ' longevity roadmap checks run');

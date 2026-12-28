/* The health watch, checkups row, injury days and the yearly age, through the real app.js. All numbers are made up. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js'), OP = require('../assets/web/js/optimize.js'), LP = require('../assets/web/js/longplan.js');
var n = 0; function check(name, ok, A) { n++; if (!ok) { console.error('FAIL ' + name); if (A && A.text) console.error(A.text().slice(0, 3000)); process.exit(1); } }
function clean(A) { return !/undefined|NaN|\[object|Infinity/.test(A.text()) && !A.errors.length; }
var DAY = '2026-12-17', ago = function (k) { return SC.addDays(DAY, -k); }, NOON = new Date(2026, 11, 17, 12, 30).getTime(); // a Thursday
function person() {
  var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); P.ingestFile(s.days, 's.json', JSON.stringify(SM.make(DAY, 60)));
  s.profile = { setupAt: '2026-09-01T08:00', wake: '07:00', bed: '22:30' }; s.quizDone = { morning: DAY }; s.hrAge = 40; s.sex = 'm'; s.units = 'us';
  for (var i = 1; i < 60; i++) { var w = new Date(ago(i) + 'T12:00:00Z').getUTCDay(); if (w === 1 || w === 3 || w === 5) LS.add(s, 'cardio', { activity: 'Bike', min: 30 }, { at: ago(i) + 'T17:00' }); }
  return s;
}
function page(f, now) { var s = person(); if (f) f(s); return app(s, { clock: { now: now || NOON } }); }
function metric(s, name, value, unit, k) { LS.add(s, 'metric', { name: name, value: value, unit: unit }, { at: ago(k || 0) + 'T08:00' }); }

/* ---- the card ---- */
var A = page(); check('nothing to say, no card and no row', !/For your safety|Checkups/.test(A.text()) && clean(A), A);
A = page(function (s) { metric(s, 'Systolic BP', 188, 'mmHg'); metric(s, 'Diastolic BP', 122, 'mmHg'); });
check('a dangerous reading is open on Today', /For your safety/.test(A.text()) && /188 over 122/.test(A.text()) && /sf-step now"[^>]* open/.test(A.html()) && clean(A), A);
A.click('sf-note', 'bp'); check('one tap keeps it for the appointment and puts it away', /Blood pressure 188\/122/.test(A.st().visit.note) && !/188 over 122/.test(A.text()) && A.st().safetyAck.bp.level === 'now', A);
A = page(function (s) { metric(s, 'LDL', 200, 'mg/dl', 5); });
check('an old-style lab name still reaches the doctor card, closed', /A result to show your doctor/.test(A.text()) && !/sf-step[^>]* open/.test(A.html()), A);
A.click('sf-ack', 'labs'); check('Got it puts it away', !/A result to show/.test(A.text()), A);
A = page(function (s) { LS.add(s, 'dailyTag', { name: 'Chest pain', status: 'yes' }, { at: DAY + 'T09:00' }); });
check('a tag of your own counts, with a button to call', /Call 911 if this is happening now/.test(A.text()) && /data-act="sf-call" data-id="911"/.test(A.html()), A);
check('and nobody is asked to train that day', /Rest today/.test(A.text()) && !/easy minutes|I feel fine/.test(A.text()), A);
A.click('mopen', 'roadmap'); check('nor on the roadmap', /Rest today/.test(A.text()) && clean(A), A);
A = page(function (s) { LS.add(s, 'symptom', { name: 'No chest pain' }, { at: DAY + 'T09:00' }); }); check('"No chest pain" is not chest pain', !/911/.test(A.text()), A);

/* ---- said at once when it is logged ---- */
var said = []; A = page(); A.ctx.confirm = function (t) { said.push(t); return false; };
A.tab('log'); A.click('ltag'); A.field('tag-name', 'Fainted'); A.click('ltagset', 'yes');
check('saving it says so right then, once', said.length === 1 && /Call your doctor today/.test(said[0]), A);
A.click('ltagback'); A.tab('today'); check('and it waits on Today', /Call your doctor today/.test(A.text()) && said.length === 1, A);
said = []; A = app(A.st(), { clock: { now: NOON } }); A.ctx.confirm = function (t) { said.push(t); return false; }; A.click('qwater', '8'); check('opening Lumen again does not repeat it', !said.length, A);

/* ---- the appointment summary with a tag logged (it failed to open before 0.124) ---- */
A = page(function (s) { LS.add(s, 'dailyTag', { name: 'Headache', status: 'yes' }, { at: ago(2) + 'T09:00' }); });
A.tab('log'); A.click('fopen', 'care'); A.click('fkgo', 'visit'); check('the appointment summary opens and names it', /Appointment summary/.test(A.text()) && /Headache: 1 day/.test(A.text()) && clean(A), A);

/* ---- checkups ---- */
A = page(function (s) { LS.add(s, 'exam', { kind: 'dental', next: ago(-9) }, { at: ago(170) + 'T09:00' }); metric(s, 'HbA1c', 5.2, '%', 420); });
A.tab('trends'); A.click('bsheet', 'more'); check('a visit coming up lights Checkups', /aria-label="Checkups, something is due"/.test(A.html()), A);
A.click('mopen', 'checks'); check('and its page names the visit and the old result', /Dental visit due Dec 26/.test(A.text()) && /Time to check HbA1c again/.test(A.text()), A);
A.click('sf-exams'); check('it opens the care history', /Care history/.test(A.text()) && clean(A), A);

/* ---- a copy outside the phone ---- */
A = app(person(), { clock: { now: NOON }, native: true, answer: function (m) { return m === 'saveBackup' ? { ok: true } : null; } });
check('no copy yet is one quiet row', /Back up Lumen/.test(A.text()) && /class="dl-row" data-act="backup"/.test(A.html()) && clean(A), A);
var bk = A.st(); bk.backedUp = ago(10); A = app(bk, { clock: { now: NOON }, native: true }); check('a copy ten days old says nothing', !/Back up Lumen/.test(A.text()), A);
bk.backedUp = ago(30); A = app(bk, { clock: { now: NOON }, native: true }); check('a month later it asks again', /Back up Lumen/.test(A.text()), A);

/* ---- injuries, illness ---- */
function hurt(days, f) { return page(function (s) { days.forEach(function (k) { LS.add(s, 'mood', { issue: 'injury' }, { at: ago(k) + 'T09:00' }); }); s.gymPlan = { on: true }; if (f) f(s); }); }
A = hurt([0]); A.click('mopen', 'gym'); check('the first day of an injury rests', /Rest/.test(A.text()) && !/data-act="mgymgo"/.test(A.html()) && clean(A), A);
A = hurt([5, 4, 3, 2, 1]); A.click('mopen', 'gym'); check('after three days: ten easy minutes', /10 minutes/.test(A.text()) && /Easy movement that doesn/.test(A.text()) && /data-act="mgymgo"/.test(A.html()) && clean(A), A);
A = hurt([6, 5, 4, 3, 2, 1], function (s) { delete s.gymPlan; }); A.click('mopen', 'roadmap'); check('the roadmap keeps going too', /easy minutes/.test(A.text()) && !/Training is paused/.test(A.text()) && !/minutes of strength\.<\/b>/.test(A.html()) && clean(A), A);
A = page(function (s) { LS.add(s, 'dailyTag', { name: 'Fever', status: 'yes' }, { at: DAY + 'T09:00' }); }); check('a fever tag rests the day', /Rest today/.test(A.text()) && clean(A), A);
A.click('sf-well'); check('"I feel fine" brings training back', !/Rest today/.test(A.text()) && clean(A), A);
A = page(function (s) { for (var k = 0; k < 95; k++) LS.add(s, 'mood', { issue: 'injury' }, { at: ago(k) + 'T09:00' }); }); A.click('mopen', 'roadmap'); check('hurt for three months still has a plan', /Roadmap/.test(A.text()) && !!A.st().longPlan && !!A.st().longPlan.now && clean(A), A);
var wk = { sd: 40, h: 7, dsd: 40, eff: 88, on: 23, bpm: 58, mod: 0, vig: 0, str: 0, steps: 2500, sick: true, any: true }; check('ill for three months still has a starting point', LP.plan({ who: { age: 50, sex: 'f' }, weeks: Array(13).fill(wk) }, {}, null).mode !== 'wait');
A = page(function (s) { LS.add(s, 'mood', { energy: 1, src: 'morning' }, { at: DAY + 'T07:00' }); }); A.click('mopen', 'roadmap'); check('a small day gives its reason in words', !/low The small|\.<\/b> low/.test(A.html()) && clean(A), A);

/* ---- the age typed once ---- */
A = page(); check('the age gets a date', A.ctx.Lumen && clean(A)); A.click('qwater', '8'); var st = A.st(); check('and the date is saved', st.hrAge === 40 && st.hrAgeOn === DAY && st.hrAgeFor === 40, A);
var B = app(st, { clock: { now: NOON + 364 * 864e5 } }); B.click('qwater', '8'); check('364 days later it is the same', B.st().hrAge === 40); B = app(st, { clock: { now: NOON + 740 * 864e5 } }); B.click('qwater', '8'); check('two years later it is two more', B.st().hrAge === 42 && B.st().hrAgeOn === '2028-12-16' || B.st().hrAgeOn === '2028-12-17', B);
st.hrAge = 50; B = app(st, { clock: { now: NOON + 740 * 864e5 } }); B.click('qwater', '8'); check('a new age starts its own year', B.st().hrAge === 50 && B.st().hrAgeFor === 50);

/* ---- nutrients by age and sex ---- */
check('men need 8 mg of iron, women under 51 need 18', OP.refsFor('m', 40).iron === 8 && OP.refsFor('f', 40).iron === 18 && OP.refsFor('f', 55).iron === 8 && OP.refsFor('f', 55).calcium === 1200 && OP.refsFor('m', 72).vitD === 20);
check('without an age or sex the label’s figure stays', !Object.keys(OP.refsFor('', 40)).length && !Object.keys(OP.refsFor('m', 0)).length);
console.log(n + ' watch page checks run');

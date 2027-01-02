/* The whole-health page, its areas, the row on Trends and the Sunday moment, through the real app.js. All numbers are made up. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js'), WH = require('../assets/web/js/whole.js');
var n = 0; function check(name, ok, A) { n++; if (!ok) { console.error('FAIL ' + name); if (A && A.text) console.error(A.text().slice(0, 3000), A.errors); process.exit(1); } }
function clean(A) { return !/undefined|NaN|\[object|Infinity|\bnull\b/.test(A.text()) && !A.errors.length; }
var DAY = '2026-12-17', ago = function (k) { return SC.addDays(DAY, -k); }, at = function (d, h) { var p = d.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], h || 12, 30).getTime(); };
function person(f, nights) {
  var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); if (nights !== 0) P.ingestFile(s.days, 's.json', JSON.stringify(SM.make(DAY, nights || 60)));
  s.profile = { setupAt: '2026-09-01T08:00', wake: '07:00', bed: '22:30' }; s.quizDone = { morning: DAY }; s.hrAge = 40; s.sex = 'm'; s.units = 'us'; if (f) f(s); return s;
}
function page(f, o) { o = o || {}; return app(person(f, o.nights), { clock: { now: at(o.day || DAY, o.h) }, native: o.native, answer: o.answer }); }
function press(s, sys, dia, days) { for (var k = 0; k < days; k++) { LS.add(s, 'metric', { name: 'Systolic BP', value: sys, unit: 'mmHg' }, { at: ago(k) + 'T08:00' }); LS.add(s, 'metric', { name: 'Diastolic BP', value: dia, unit: 'mmHg' }, { at: ago(k) + 'T08:00' }); } }

/* ---- opens from the top of Trends ---- */
var A = page(); A.tab('trends'); A.click('bsheet', 'more'); var h = A.html();
check('Health has a way in', /data-act="mopen" data-id="whole"><svg class="ic".*?<b>Whole health<\/b>/.test(h), A);
A.click('mopen', 'whole'); h = A.html();
check('the wheel has twelve named petals', (h.match(/data-act="mwhsel"/g) || []).length === 12 && /of 12 rated/.test(h) && /aria-label="Blood pressure: Not enough readings"/.test(h) && clean(A), A);
check('and one next step', (A.text().match(/Your one next step/g) || []).length === 1, A);
check('no overall score is made up', !/overall|out of 100/i.test(A.text()), A);
WH.KEYS.forEach(function (k) {
  A.click('mwhsel', k); check(k + ' shows its card', clean(A) && new RegExp('data-act="mwhopen" data-id="' + k + '"').test(A.html()), A);
  A.click('mwhopen', k); check(k + ' has a page', /class="hl-i"/.test(A.html()) && /Roadmap|First rating|Raises it|Keeps it/.test(A.text()) && clean(A), A);
  A.back(); check('back from ' + k + ' is the wheel', /wh-wheel/.test(A.html()), A);
});
A.back(); check('and back again is Trends', /<h1>Health<\/h1>/.test(A.html()), A);

/* ---- what the readings say ---- */
A = page(function (s) { press(s, 134, 78, 4); }); A.click('mopen', 'whole');
check('high blood pressure leads, with the health watch’s own words', /aria-label="Blood pressure: Needs work"/.test(A.html()) && /Your blood pressure runs high/.test(A.text()) && /data-act="sf-note" data-id="bp-avg"/.test(A.html()), A);
A.click('mwhopen', 'bp'); check('its page shows the reading and how old it is', /134 over 78/.test(A.text()) && /Latest: today/.test(A.text()), A); A.back();
A.click('sf-note', 'bp-avg'); check('once noted, the next step moves on and the rating stays', !/data-act="sf-note" data-id="bp-avg"/.test(A.html()) && /aria-label="Blood pressure: Needs work"/.test(A.html()) && clean(A), A);
A = page(function (s) { LS.add(s, 'dailyTag', { name: 'Chest pain', status: 'yes' }, { at: DAY + 'T09:00' }); }); A.click('mopen', 'whole');
check('chest pain comes before everything, with a button to call', /Call 911 if this is happening now/.test(A.text()) && /data-act="sf-call" data-id="911"/.test(A.html()), A);
A = page(function (s) { LS.add(s, 'mood', { issue: 'illness' }, { at: DAY + 'T09:00' }); }); A.click('mopen', 'whole');
check('unwell means rest, not a training step', /Your one next step Rest today/.test(A.text()), A);

/* ---- waist and height ---- */
A = page(function (s) { LS.add(s, 'weight', { kg: 80 }, { at: ago(2) + 'T08:00' }); LS.add(s, 'weight', { kg: 80 }, { at: ago(9) + 'T08:00' }); }); A.click('mopen', 'whole'); A.click('mwhopen', 'weight');
check('weight says what is missing', /Not enough readings/.test(A.text()) && /Height Not added/.test(A.text()), A);
A.field('wh-ft', '9'); A.field('wh-in', '0'); A.field('wh-waist', '34'); A.click('mwhsize'); check('a wrong height saves nothing', !A.st().heightCm && !A.st().log.some(function (e) { return e.type === 'measure'; }), A);
A.field('wh-ft', '5'); A.field('wh-in', '11'); A.field('wh-waist', '34'); A.click('mwhsize');
check('height and waist save in metric and give a rating', Math.abs(A.st().heightCm - 180.3) < 0.1 && A.st().log.some(function (e) { return e.type === 'measure' && e.site === 'waist' && Math.abs(e.cm - 86.4) < 0.1; }) && /48% of your height|48%, aim/.test(A.text()) && /Good/.test(A.text()) && clean(A), A);

/* ---- every button leads somewhere ---- */
['str', 'bp', 'blood', 'food', 'mood', 'gut', 'teeth', 'check', 'sleep'].forEach(function (k) { var B = page(); B.click('mopen', 'whole'); B.click('mwhgo', k); check('the ' + k + ' button opens its screen', !/wh-wheel/.test(B.html()) && clean(B), B); });
A = page(function (s) { delete s.hrAge; delete s.sex; }); A.click('mopen', 'whole'); A.click('mwhopen', 'fit'); check('fitness asks for age and sex', /data-act="bsex"/.test(A.html()) && clean(A), A);

/* ---- a new person, and the sample ---- */
A = page(null, { nights: 0 }); A.click('mopen', 'whole'); check('someone new sees twelve unrated areas and one easy start', /Wear your ring tonight/.test(A.text()) && (A.html().match(/: Not enough readings"/g) || []).length === 12 && clean(A), A);
A = app(null, { clock: { now: at(DAY) } }); if (/data-act="sample"/.test(A.html())) A.click('sample'); A.click('mopen', 'whole'); check('the sample draws too', clean(A), A);

/* ---- Sunday ---- */
var SUN = '2026-12-20', sent = [], answer = function (m, a) { if (m === 'setReminders') { sent.push(a.items); return { ok: true }; } };
A = page(null, { native: true, answer: answer, day: '2026-12-19' }); var L = sent.pop().filter(function (r) { return /^sun:/.test(r.key); });
check('one notification each Sunday at 10, four weeks ahead', L.length === 4 && L.every(function (r) { var d = new Date(r.at); return d.getDay() === 0 && d.getHours() === 10 && r.act === 'whole'; }), A);
check('its words give nothing away on a lock screen', L.every(function (r) { return r.title === 'Your week in health' && !/blood|weight|mood|sleep|worse/i.test(r.text); }));
A = page(null, { native: true, answer: answer, day: SUN, h: 8 });
check('Today has one row for the week', (A.html().match(/class="dl-row" data-act="mopen" data-id="whole"/g) || []).length === 1 && /Your week/.test(A.text()) && !/Longevity roadmap/.test(A.text()), A);
sent = []; A.ctx.Lumen.runAction('whole', ''); A.flush();
check('the notification opens the page, with the week first', /Whole health i [^.]*\.[^.]*\. Your week/.test(A.text()) && clean(A), A);
check('read before 10, it is not sent that day', A.st().wholeSeen === SUN && sent.length && !sent[sent.length - 1].some(function (r) { return r.key === 'sun:' + SUN; }), A);
A = page(null, { native: true, answer: answer }); A.click('mopen', 'whole'); check('other days have no week card', !/Your week/.test(A.text()), A);
sent = []; A.click('xalweek'); check('it can be turned off', A.st().wholeWeek === false && !sent[sent.length - 1].some(function (r) { return /^sun:/.test(r.key); }), A);
console.log('whole.smoke.js: ' + n + ' checks passed');

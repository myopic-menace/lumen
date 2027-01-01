/* Experiments on the roadmap through the real app.js: offer, daily answer, result, looking back. All numbers are made up. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
var n = 0, DAY = '2026-12-17', add = SC.addDays, A, S;
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A) console.error('     ' + A.text().slice(0, 3000)); process.exit(1); } }
function clean(A) { return !/undefined|NaN|\[object|Infinity|null/.test(A.text()) && !A.errors.length; }
function at(day, h) { var d = day.split('-'); return { now: new Date(+d[0], +d[1] - 1, +d[2], h || 10, 0).getTime() }; }
// foods(i): the last meal i days ago as 'HH:MM', or null for a day whose food log was never confirmed.
function person(o) {
  o = Object.assign({ nights: 100, end: DAY }, o); var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  P.ingestFile(s.days, 's.json', JSON.stringify(SM.make(o.end, o.nights))); s.profile = { setupAt: '2026-09-01T08:00', wake: '07:00', bed: '22:30' }; s.quizDone = { morning: o.end }; s.hrAge = 40; s.sex = 'm'; s.units = 'us';
  for (var i = 1; i < o.nights; i++) { var d = add(o.end, -i), f = o.foods && o.foods(i); if (f) { LS.add(s, 'food', { name: 'Shake', kcal: 400 }, { at: d + 'T' + f }); (s.foodComplete = s.foodComplete || {})[d] = true; } if (o.each) o.each(s.days[d], i, s, d); }
  return s;
}
function open(s, day, h) { var A = app(JSON.parse(JSON.stringify(s)), { clock: at(day || DAY, h) }); A.click('mopen', 'roadmap'); A.click('mroadmore', 'try'); return A; }
var card = function (A) { var m = /<div class="glass card lr-big try">[\s\S]*?(?=<button class="lr-fold")/.exec(A.html()); return m ? m[0].replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim() : ''; };
function to(A, name) { for (var i = 0; i < 8 && card(A).indexOf(name) < 0; i++) A.click('mroadtryskip'); check('found ' + name, card(A).indexOf(name) >= 0, A); return A; }

A = open(person()); check('one idea on the roadmap, and what it rests on', /^Try an experiment (Studied|Reasonable guess) /.test(card(A)) && /Start this one Show another/.test(card(A)) && clean(A), A);
var seen = {}; for (var i = 0; i < 6; i++) { seen[card(A).split(' ').slice(3, 9).join(' ')] = 1; check('clean idea ' + i, clean(A), A); A.click('mroadtryskip'); } check('skipping goes through every idea', Object.keys(seen).length >= 3, A);
check('too few nights: nothing to compare with yet', !card(open(person({ nights: 15 }))));
S = person(); S.sample = true; check('sample data offers none', !card(open(S)));
check('someone who already stops early is not told to eat later or earlier', Object.keys(function () { var A = open(person({ foods: function () { return '14:00'; } })), o = {}; for (var i = 0; i < 6; i++) { o[card(A)] = 1; A.click('mroadtryskip'); } return o; }()).every(function (c) { return !/Finish eating/.test(c); }));

/* ---------- the phone away: a tap each morning, then a result ---------- */
A = to(open(person()), 'Phone away before bed'); A.click('mroadtrystart', 'away'); check('it starts at once', /^Your experiment · day 1 Put your phone away at \d+:\d\d PM/.test(card(A)) && A.st().tryout.now.id === 'away' && clean(A), A);
var T0 = A.st(), a0 = app(T0, { clock: at(DAY, 10) }); check('nothing to answer on the first day', !/try-ask/.test(a0.html()));
function later(days, effect) { var end = add(DAY, days), s = person({ end: end, nights: 100 + days, each: function (r, i, s, d) { if (r) r.latency = (22 + (i * 7 % 9) - (d > DAY ? effect : 0)) * 60; } }); s.days[end].latency = (22 - effect) * 60; s.tryout = JSON.parse(JSON.stringify(T0.tryout)); return s; }
S = later(1, 10); A = app(S, { clock: at(add(DAY, 1), 10) }); check('the next morning Today says so', /Your experiment/.test(A.text())); A.tab('log'); check('and Log asks once', /Was your phone away on time last night\? Yes No/.test(A.text()) && clean(A), A);
A.click('mroadtrydid', 'y'); check('one tap answers it', !/Was your phone away/.test(A.text()) && A.st().tryout.now.did[DAY] === 1, A);
S = later(12, 10); for (i = 0; i < 12; i++) S.tryout.now.did[add(DAY, i)] = 1; A = open(S, add(DAY, 12)); check('no result halfway', /12 of 21 nights/.test(card(A)) && !/helps/.test(card(A)), A);
S = later(22, 10); for (i = 0; i < 22; i++) S.tryout.now.did[add(DAY, i)] = 1; A = open(S, add(DAY, 22)); check('a real change is found', /It looks like this helps you Time to fall asleep: about [\d.]+ min less/.test(card(A)) && /a good hint, not proof/.test(card(A)) && clean(A), A);
check('Today says a result is in', /Your experiment has a result/.test(app(S, { clock: at(add(DAY, 22)) }).text()));
A.click('mroadtrykeep', 'away'); check('keeping it turns its reminder on and moves on', A.st().profile.wind.away === true && !A.st().tryout.now && A.st().tryout.past[0].verdict === 'helps' && !/Phone away before bed/.test(card(A)) && clean(A), A);
S = later(22, 0); for (i = 0; i < 22; i++) S.tryout.now.did[add(DAY, i)] = 1; A = open(S, add(DAY, 22)); check('nothing is claimed when nothing changed', !/helps you|worse/.test(card(A)) && !/mroadtrykeep/.test(A.html()) && clean(A), A);
S = later(43, 10); A = open(S, add(DAY, 43)); check('no answers: too few nights, not a failure', /Too few nights to tell/.test(card(A)) && clean(A), A); A.click('mroadtrynext'); check('and the next idea follows', /Try an experiment|last meal/i.test(card(A)), A);
A = open(T0); A.click('mroadtrystop'); check('it can be stopped', !A.st().tryout.now, A); A.undo(); check('and taken back', A.st().tryout.now.id === 'away', A);

/* ---------- the last meal, from days that already happened ---------- */
S = person({ foods: function (i) { return i % 2 ? '13:30' : '18:30'; } }); for (i = 1; i < 100; i++) { var r = S.days[add(DAY, 1 - i)]; if (r) { r.hrAvg = (i % 2 ? 54 : 59) + i % 3; r.hrCount = 60; r.src = 'ring'; } }
A = open(S); check('early and late days are compared at once, asking for nothing', /^From days you already had Finishing early looks good for you Heart rate asleep: about [\d.]+ bpm lower/.test(card(A)) && !/Start this one/.test(card(A)) && clean(A), A);
S.foodComplete = {}; A = to(open(S), 'Your last meal'); check('days without a confirmed food log are unknown, not early', /0 of 28 days so far/.test(card(A)) && clean(A), A);
console.log('tryout.smoke.js: ' + n + ' checks passed');

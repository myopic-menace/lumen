/* The evening card on Today, the Tonight page and the reminders, through the real app.js. All numbers are made up. */
'use strict';
var app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
var n = 0, DAY = '2026-12-17', add = SC.addDays;
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A) console.error('     ' + A.text().slice(0, 2500)); process.exit(1); } }
function clean(A) { return !/undefined|NaN|\[object|Infinity|null/.test(A.text()) && !A.errors.length; }
function at(day, h, m) { var d = day.split('-'); return { now: new Date(+d[0], +d[1] - 1, +d[2], h, m || 0).getTime() }; }
function person(o) {
  o = Object.assign({ nights: 60, lat: 15 }, o); var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  if (o.nights) P.ingestFile(s.days, 's.json', JSON.stringify(SM.make(DAY, o.nights)));
  Object.keys(s.days).forEach(function (d) { if (s.days[d].total) { s.days[d].latency = o.lat * 60; if (o.shift) ['bedStart', 'bedEnd'].forEach(function (k) { var t = s.days[d][k]; if (t) s.days[d][k] = new Date(Date.parse(t.slice(0, 16) + ':00Z') + o.shift * 6e4).toISOString().slice(0, 16) + t.slice(16); }); } });
  if (!o.fresh) s.profile = { setupAt: '2026-09-01T08:00', wake: '07:00', bed: '22:30' }; s.quizDone = { morning: DAY, evening: DAY }; s.units = 'us'; return s;
}
var strip = function (t) { return t.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim(); };
var card = function (A) { var m = /<div class="glass card lr-big eve">([\s\S]*?)<\/div>/.exec(A.html()); return m ? strip(m[1]) : ''; };
function show(s, h, m) { return app(JSON.parse(JSON.stringify(s)), { clock: at(h < 12 ? add(DAY, 1) : DAY, h, m) }); }

/* ---------- every quarter hour, for all kinds of nights ---------- */
[person(), person({ lat: 40 }), person({ lat: 5 }), person({ shift: 100 }), person({ nights: 3 }), person({ nights: 0 }), person({ nights: 0, fresh: true })].forEach(function (s, i) {
  var seen = {}; for (var q = 16 * 4; q < 27 * 4; q++) { var A = show(s, Math.floor(q / 4) % 24, q % 4 * 15), c = card(A); check('clean at quarter ' + q + ' for sleeper ' + i, clean(A), A); if (c) seen[c.replace(/\d.*/, '').replace(/ (At|Phone|Then|Lights out at).*/, '')] = 1; }
  if (i > 4) check('nothing to go by: no card', !Object.keys(seen).length); else check('the evening runs from the screen to lights out, sleeper ' + i, /Warm and dim/.test(Object.keys(seen)) && /Put your phone away/.test(Object.keys(seen)) && /Lights out/.test(Object.keys(seen)));
});

/* ---------- one evening, step by step ---------- */
var S = person(), A = show(S, 17, 0), p; A.click('mopen', 'tonight'); p = A.ctx.LumenQuiz.windDown(A.st(), DAY); var B = A.st().bedPlan;
check('the saved plan and the nudge agree on the breathing time', B && p.at === B.breathe && B.away === B.breathe + 5 && B.bed - B.away === 30);
var hm = function (m) { return [Math.floor(m / 60) % 24, m % 60]; }, on = function (s, m) { var x = hm(m); return show(s, x[0], x[1]); }, clock = A.ctx.LumenQuiz.clock12;
check('the afternoon has no evening card', !card(show(S, 15, 0)));
check('before the first step it says how long', /^Next tonight Warm and dim your screen At .*, in 20 min/.test(card(on(S, B.warm - 20))), on(S, B.warm - 20));
check('at the step it says now, then moves on', /^Now Warm and dim/.test(card(on(S, B.warm))) && /^Next tonight Turn on grayscale/.test(card(on(S, B.warm + 20))));
A = on(S, B.breathe); check('breathing has a button and the time the phone goes away', card(A).indexOf('Now Breathe for 5 minutes Then phone away at ' + clock(B.away)) === 0 && /data-act="nabreathe"/.test(A.html()), A);
A.click('nabreathe', ''); check('and starts a session of that length', /class="chip on"[^>]*>5</.test(A.html()) && clean(A), A);
var S2 = JSON.parse(JSON.stringify(S)); LS.add(S2, 'breath', { pattern: '4-7-8', min: 5 }, { at: DAY + 'T' + hm(B.breathe - 5).map(function (x) { return (x < 10 ? '0' : '') + x; }).join(':') });
check('after breathing it moves on to the phone', /Put your phone away/.test(card(on(S2, B.breathe + 1))), on(S2, B.breathe + 1));
A = on(S, B.away); check('phone away says why', card(A).indexOf('Now Put your phone away Lights out at ' + clock(B.bed)) === 0 && /30 minutes before lights out, because you usually fall asleep in about 15\./.test(card(A)), A);
check('nothing else is suggested by then', !/Start winding down|One next step/.test(A.text()), A);
check('at bedtime only lights out is left', /^Now Lights out Sleep well$/.test(card(on(S, B.bed))));

/* ---------- the page, the phone's own schedule and the reminders ---------- */
A = show(S, 17, 0); A.click('mopen', 'tonight');
check('Tonight lists the whole evening in order', /Tonight's plan.*Warm and dim your screen.*Turn on grayscale.*Breathe for 5 minutes.*Put your phone away.*Lights out/.test(A.text()), A);
var rem = function (A, k) { return A.ctx.LumenQuiz.reminders(A.st(), A.clock.now, 3).filter(function (r) { return r.key.indexOf(k) === 0; }); };
check('the new reminders start off, the nudge people have stays', !rem(A, 'e').length && rem(A, 'w:').length === 3);
['xevaway', 'xevwarm', 'xevgrey'].forEach(function (k) { A.click(k); }); check('each can be turned on', rem(A, 'eaway:').length === 3 && rem(A, 'ewarm:').length === 3 && rem(A, 'egrey:').length === 3);
var r = rem(A, 'eaway:')[0]; check('at its own time, opening Tonight', new Date(r.at).getHours() * 60 + new Date(r.at).getMinutes() === B.away && r.act === 'tonight' && r.text === 'Lights out at ' + clock(B.bed) + '.');
A.click('xevset', 'on'); check('once the phone does warm and gray, their reminders stop', !rem(A, 'ewarm:').length && !rem(A, 'egrey:').length && rem(A, 'eaway:').length === 3 && /Your phone is set/.test(A.text()), A);
check('and Today goes straight to breathing', /^Next tonight Breathe/.test(card(on(A.st(), B.warm))));
var S3 = A.st(); S3.evePhone.warm += 60; S3.evePhone.set = { warm: S3.evePhone.warm, grey: S3.evePhone.grey }; A = show(S3, 17, 0); A.click('mopen', 'tonight'); check('when the times have moved it says so', /New times for your phone/.test(A.text()), A);
A.click('xevcard'); check('the card can be taken off Today', !card(on(A.st(), B.breathe))); 
A = show(S, 17, 0); A.click('xwindlead', '60'); check('a breathing time of your own wins', A.st().profile.wind.own === 60 && A.ctx.LumenQuiz.windDown(A.st(), DAY).at === B.bed - 60); A.click('xwindlead', '0'); check('and can go back to the estimate', A.ctx.LumenQuiz.windDown(A.st(), DAY).at === B.breathe);
A = show(S, 17, 0); A.ctx.Lumen.runAction('tonight', ''); A.flush(); check('a reminder opens Tonight', /Tonight's plan/.test(A.text()), A);
A = show(S, 17, 0); A.click('mopen', 'roadmap'); A.click('mroadstep', 'regular'); if (/A steadier bedtime/i.test(A.text())) check('the bedtime step names the phone time', A.text().indexOf('Tonight: phone away by ' + clock(B.away)) > 0, A);
console.log('evening.smoke.js: ' + n + ' checks passed');

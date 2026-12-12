/* Runs the real app.js against a tiny fake DOM (no browser here) and clicks through every screen. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {} };
}
var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein') };
var store = {}, errors = [];
var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
els.view.querySelectorAll = function () { return []; };
var ctx = { window: null, document: doc, localStorage: { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } },
  requestAnimationFrame: function (f) { f(); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) f(); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date,
  confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } } };
ctx.window = ctx; ctx.window.addEventListener = function () {};
vm.createContext(ctx);
['parse.js', 'score.js', 'sample.js', 'ring.js', 'store.js', 'habits.js', 'quiz.js', 'hc.js', 'progress.js', 'insights.js', 'voice.js', 'lookback.js', 'app.js'].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });

function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
function click(attrs, on) { (on || els.view).handlers.click({ target: btn(attrs) }); }
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); process.exitCode = 1; } else console.log('  ok ' + name); }
function html() { return els.view.innerHTML; }
function localToday() { var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }

check('empty state offers import and sample', /Import ring export/.test(html()) && /sample data/.test(html()));
click({ 'data-act': 'sample' });
var st = JSON.parse(store['lumen.state']);
check('sample loads 90 days and is marked as sample', Object.keys(st.days).length === 90 && st.sample === true);
check("today shows three rings with numbers", (html().match(/<button class="ring/g) || []).length === 3 && /<text class="num"[^>]*>\d+<\/text>/.test(html()));
check('readiness detail lists HRV and resting HR', /HRV balance/.test(html()) && /Resting heart rate/.test(html()));
click({ 'data-ring': 'sleep' });
check('sleep detail lists total sleep and timing', /Total sleep/.test(html()) && /Timing/.test(html()));
for (var i = 0; i < 10; i++) click({ 'data-act': 'prev' });
click({ 'data-ring': 'readiness' });
check('a sick day explains why readiness is low', /class="note"/.test(html()));
click({ 'data-tab': 'trends' }, els.tabs);
check('trends draws 7 charts', (html().match(/class="glass card chart"/g) || []).length === 7);
click({ 'data-range': '90' });
check('90-day range shows', /class="on">90 days/.test(html()));
// 0.9: the monthly look-back
click({ 'data-range': 'month' });
var monA = (html().match(/(\w+) look-back<\/h1>/) || [])[1];
check('Month shows a look-back against the month before', !!monA && /against/.test(html()) && /What changed/.test(html()) && /class="row monrow"/.test(html()) && /not medical advice/.test(html()));
click({ 'data-act': 'xmon', 'data-id': '-1' });
var monB = (html().match(/(\w+) look-back<\/h1>/) || [])[1];
check('the arrows step back a month', !!monB && monB !== monA && /data-act="xmon" data-id="1"/.test(html()));
click({ 'data-range': '30' });
click({ 'data-tab': 'data' }, els.tabs);
check('settings opens on a short list of rows, nothing else', (html().match(/class="srow"/g) || []).length >= 6 && !/class="tgl/.test(html()) && !/<input/.test(html()) && /Sample data/.test(html()));
click({ 'data-act': 'xset', 'data-id': 'ring' });
check('the Ring page shows sample pill, how-to and ring', /pill">Sample/.test(html()) && /membership website/.test(html()) && /id="ring"/.test(html()) && /Back to Settings/.test(html()));
click({ 'data-act': 'setback' });
check('back from a page returns to the Settings list', /<h1[^>]*>Settings</.test(html()) && /class="srow"/.test(html()));
check('android back from a page returns to the list too', (click({ 'data-act': 'xset', 'data-id': 'export' }), /id="export"/.test(html()) && ctx.window.Lumen.back() === true && /class="srow"/.test(html())));
click({ 'data-act': 'xset', 'data-id': 'about' });
check('methods list every citation', (html().match(/class="method"/g) || []).length === ctx.LumenScore.METHODS.length);
click({ 'data-act': 'setback' });
check('footer says internet is off by default', /· internet off ·/.test(html()));
var ex = ctx.window.Lumen.exportFiles();
check('export makes the days CSV and JSON plus the log files', ex.length === 12 && /^date,readiness,sleep_score/.test(ex[0].text) && ex[0].text.trim().split('\n').length === 91 && JSON.parse(ex[1].text).days.length === 90);
click({ 'data-tab': 'log' }, els.tabs);
check('log tab works in a browser too', /Nothing logged yet today/.test(html()));
check('log has no day arrows', !/data-act="lprev"|data-act="lnext"/.test(html()) && /<h1>Log<\/h1>/.test(html()));
check('four big tiles: food, supplement, check-in, movement', (html().match(/<div class="bigadd">([\s\S]*?)<\/div>/) || [])[1].match(/data-act="ladd" data-id="(\w+)"/g).map(function (x) { return x.split('"')[3]; }).join() === 'food,supplement,mood,movement');
check('water and the rest sit under More, breathing is gone', /<details class="more[^"]*"><summary>More[\s\S]*data-id="water"[\s\S]*<\/details>/.test(html()) && !/data-id="breath"/.test(html()));
click({ 'data-act': 'ladd', 'data-id': 'movement' });
check('movement asks cardio or strength', /data-act="ladd" data-id="cardio"/.test(html()) && /data-act="ladd" data-id="strength"/.test(html()));
click({ 'data-act': 'ladd', 'data-id': 'cardio' });
check('every form has a date and time set to today and now', new RegExp('id="lf-day" type="date" max="' + localToday() + '" value="' + localToday() + '"').test(html()) && /id="lf-at" type="time"/.test(html()));
click({ 'data-act': 'lcancel' });
click({ 'data-act': 'ladd', 'data-id': 'weight' });
[['lf-kg', '170'], ['lf-day', ctx.LumenScore.addDays(localToday(), -2)], ['lf-at', '06:40']].forEach(function (p) { els[p[0]] = el(p[0]); els[p[0]].value = p[1]; });
click({ 'data-act': 'lsave' });
var wBack = JSON.parse(store['lumen.state']).log.filter(function (e) { return e.type === 'weight' && !e.del; });
check('changing the date logs it on that day, and the log stays on today', wBack.length === 1 && wBack[0].at === ctx.LumenScore.addDays(localToday(), -2) + 'T06:40' && /logged for /.test(els.toast.innerHTML) && /Today so far/.test(html()));
els.toast.onclick({ target: { getAttribute: function () { return '1'; } } });
click({ 'data-act': 'ladd', 'data-id': 'weight' });
els['lf-kg'].value = '170'; els['lf-day'].value = ctx.LumenScore.addDays(localToday(), 3); els['lf-at'].value = '06:40';
click({ 'data-act': 'lsave' });
check('a future date falls back to today', JSON.parse(store['lumen.state']).log.filter(function (e) { return e.type === 'weight' && !e.del && e.day === localToday(); }).length === 1);
els.toast.onclick({ target: { getAttribute: function () { return '1'; } } });
['lf-kg', 'lf-day', 'lf-at'].forEach(function (k) { delete els[k]; });
click({ 'data-act': 'ladd', 'data-id': 'water' });
check('water form', /id="lf-ml"/.test(html()) && /fl oz/.test(html()));
click({ 'data-act': 'lcancel' });
check('back to the log', /data-act="ladd"/.test(html()));

// strength: sets form, save, shows in the log
click({ 'data-act': 'ladd', 'data-id': 'strength' });
check('strength form has exercise, sets and add-set', /id="lf-exercise"/.test(html()) && /id="lf-r0"/.test(html()) && /data-act="lsetadd"/.test(html()));
[['lf-exercise', 'Goblet squat'], ['lf-r0', '10'], ['lf-k0', '20'], ['lf-at', '07:00'], ['lf-effort', '7']].forEach(function (p) { els[p[0]] = el(p[0]); els[p[0]].value = p[1]; });
click({ 'data-act': 'lsave' });
['lf-exercise', 'lf-r0', 'lf-k0', 'lf-at', 'lf-effort'].forEach(function (k) { delete els[k]; });
check('strength set is saved (20 lb stored as kg) and listed', /Goblet squat/.test(html()) && JSON.parse(store['lumen.state']).log.some(function (e) { return e.type === 'strength' && e.sets[0].reps === 10 && Math.abs(e.sets[0].kg - 9.072) < 0.01; }));
// one-tap food with undo
click({ 'data-act': 'ladd', 'data-id': 'food' });
[['lf-name', 'Test shake'], ['lf-kcal', '300'], ['lf-at', '08:00']].forEach(function (p) { els[p[0]] = el(p[0]); els[p[0]].value = p[1]; });
click({ 'data-act': 'lsave' });
['lf-name', 'lf-kcal', 'lf-at'].forEach(function (k) { delete els[k]; });
check('logged food becomes a one-tap chip', /data-act="lfood"[^>]*>Test shake/.test(html()));
var foodId = (html().match(/data-act="lfood" data-id="([^"]+)"/) || [])[1];
var countShakes = function () { return JSON.parse(store['lumen.state']).log.filter(function (e) { return e.type === 'food' && e.name === 'Test shake' && !e.del; }).length; };
click({ 'data-act': 'lfood', 'data-id': foodId });
check('one tap logs it once more with an Undo button', countShakes() === 2 && /Undo/.test(els.toast.innerHTML));
els.toast.onclick({ target: { getAttribute: function (a) { return a === 'data-undo' ? '1' : null; } } });
check('Undo takes it back', countShakes() === 1);
ctx.Lumen._openLogDay(ctx.LumenScore.addDays(localToday(), -1));
check('past days advertise choosing a time, not logging now', /Choose a time for this day/.test(html()) && !/One tap logs it now/.test(html()));
click({ 'data-act': 'lfood', 'data-id': foodId });
check('tapping a past-day favorite opens a time prompt without writing', countShakes() === 1 && /id="lr-time" required/.test(html()));
els['lr-time'] = el('lr-time');
click({ 'data-act': 'lrepeatsave' });
check('an empty time cannot silently become noon', countShakes() === 1);
els['lr-time'].value = '24:00'; click({ 'data-act': 'lrepeatsave' });
check('out-of-range timestamps are rejected', countShakes() === 1);
els['lr-time'].value = '18:37'; click({ 'data-act': 'lrepeatsave' });
var past = JSON.parse(store['lumen.state']).log.filter(function (e) { return e.type === 'food' && /T18:37$/.test(e.at); });
check('the chosen past time is retained and can be undone', countShakes() === 2 && past.length === 1 && /Undo/.test(els.toast.innerHTML));
els.toast.onclick({ target: { getAttribute: function () { return '1'; } } });
click({ 'data-act': 'lfood', 'data-id': foodId });
check('Android Back cancels the prompt without logging', ctx.Lumen.back() && countShakes() === 1 && !/id="lr-time"/.test(html()));
delete els['lr-time'];
click({ 'data-act': 'ltoday' });
var shakeEntry = JSON.parse(store['lumen.state']).log.find(function (e) { return e.type === 'food' && e.name === 'Test shake' && !e.del; });
click({ 'data-act': 'ledit', 'data-id': shakeEntry.id });
[['lf-name', 'Test shake'], ['lf-meal', 'dinner'], ['lf-at', '18:03']].forEach(function (v) { els[v[0]] = el(v[0]); els[v[0]].value = v[1]; });
click({ 'data-act': 'lsave' });
click({ 'data-act': 'ladd', 'data-id': 'food' });
els['lf-name'].value = 'Sample toast';
click({ 'data-act': 'lsave' });
['lf-name','lf-meal','lf-at'].forEach(function (k) { delete els[k]; });
click({ 'data-act': 'lsavecombo', 'data-id': 'dinner' });
var testCombo = (html().match(/data-act="lcombo" data-id="([^"]+)"/) || [])[1];
ctx.Lumen._openLogDay(ctx.LumenScore.addDays(localToday(), -1));
var activeFood = function () { return JSON.parse(store['lumen.state']).log.filter(function (e) { return e.type === 'food' && !e.del; }); };
var nc = activeFood().length;
click({ 'data-act': 'lcombo', 'data-id': testCombo });
check('a saved meal waits for a time too, without adding entries', testCombo && activeFood().length === nc && /id="lr-time"/.test(html()));
els['lr-time'] = el('lr-time'); els['lr-time'].value = '19:21';
click({ 'data-act': 'lrepeatsave' });
check('both foods in the backdated meal share the chosen timestamp', activeFood().filter(function (e) { return /T19:21$/.test(e.at); }).length === 2);
els.toast.onclick({ target: { getAttribute: function () { return '1'; } } });
check('the past meal can be undone as a single action', activeFood().length === nc);
delete els['lr-time']; click({ 'data-act': 'ltoday' });

// 0.6: setup and morning quizzes, the daily floor, breathing
click({ 'data-act': 'qstart', 'data-id': 'setup' });
check('setup quiz opens on goals', /Set up Lumen · 1 of 4/.test(html()) && /Sleep better/.test(html()));
click({ 'data-act': 'qset', 'data-id': 'goals:sleep' });
click({ 'data-act': 'qnext' });
check('floor step', /Your daily floor/.test(html()) && /chip on[^>]*>Log one meal/.test(html()));
click({ 'data-act': 'qset', 'data-id': 'floor:breathe' });
click({ 'data-act': 'qnext' }); click({ 'data-act': 'qnext' }); click({ 'data-act': 'qnext' });
var stq = JSON.parse(store['lumen.state']);
check('setup saves goals and floor', stq.profile.goals.join() === 'sleep' && stq.profile.floor.indexOf('breathe') >= 0 && !!stq.profile.setupAt);
click({ 'data-act': 'qstart', 'data-id': 'morning' });
click({ 'data-act': 'qset', 'data-id': 'slept:4' }); click({ 'data-act': 'qnext' });
click({ 'data-act': 'qset', 'data-id': 'mood:4' }); click({ 'data-act': 'qnext' });
els['q-g0'] = el('q-g0'); els['q-g0'].value = 'Hot coffee';
click({ 'data-act': 'qnext' }); delete els['q-g0'];
check('gear step offers a minimum viable day', /Minimum viable day/.test(html()));
click({ 'data-act': 'qset', 'data-id': 'gear:mvd' }); click({ 'data-act': 'qnext' });
stq = JSON.parse(store['lumen.state']);
check('morning quiz saves mood, sleep feel and gratitude', stq.log.some(function (e) { return e.type === 'mood' && e.sleepFeel === 4; }) && stq.log.some(function (e) { return e.type === 'note' && e.kind === 'gratitude' && /Hot coffee/.test(e.text); }) && stq.gear.mode === 'mvd');
click({ 'data-tab': 'today' }, els.tabs);
for (var j = 0; j < 12; j++) click({ 'data-act': 'next' });
check('today has the quick row and a settings gear', /(Morning|Evening) quiz/.test(html()) && /data-act="qbreathe"/.test(html()) && /data-act="xscan"/.test(html()) && /data-act="settings"/.test(html()));
click({ 'data-tab': 'log' }, els.tabs);
check('log has one search and the big buttons', /id="lf-q"/.test(html()) && /class="bigadd"/.test(html()) && /data-act="ladd" data-id="water"/.test(html()) && !/Morning quiz/.test(html()));
click({ 'data-tab': 'today' }, els.tabs);
click({ 'data-act': 'qbreathe', 'data-id': 'slow' });
check('breathing picks a pattern and minutes', /Box breathing/.test(html()) && /data-act="qbmin"/.test(html()));
click({ 'data-act': 'qbpat', 'data-id': 'box' }); click({ 'data-act': 'qbgo' });
check('breathing runs with a circle', /id="bcirc"/.test(html()) && /Stop/.test(html()));
click({ 'data-act': 'qbstop' });
check('a few seconds logs nothing', /nothing was logged/.test(html()));
click({ 'data-act': 'qbclose' });
click({ 'data-tab': 'log' }, els.tabs);
click({ 'data-act': 'ladd', 'data-id': 'food' });
check('food form offers a barcode scan', /Scan a barcode/.test(html()));
click({ 'data-act': 'lcancel' });
els.view.querySelectorAll = function () { return []; };
els['lf-q'] = { value: 'a protein shake, a coffee and 500 ml water, walked 30 minutes' };
click({ 'data-act': 'xfsearch' });
check('typing several things at once shows them to check', /Lumen heard/.test(html()) && /Water/.test(html()) && /Caffeine/.test(html()) && /Walk, 30 min/.test(html()));
click({ 'data-act': 'lvsave' });
var stv = JSON.parse(store['lumen.state']);
check('they log together', stv.log.some(function (e) { return e.type === 'cardio' && e.min === 30; }) && stv.log.some(function (e) { return e.type === 'water' && e.ml === 500; }));
click({ 'data-tab': 'today' }, els.tabs);
check('Next session card holds steady after one session', /Next session/.test(html()) && /Goblet squat · Hold steady/.test(html()));

// importing a real file replaces the sample instead of mixing
var csv = 'date,Total Sleep Duration,Total Bedtime,Sleep Efficiency,Average HRV,Lowest Resting Heart Rate,Steps\n2025-01-02,27000,29000,93,45,52,8000\n2025-01-03,25000,28000,89,40,54,6000';
var res = ctx.LumenParse && null;
ctx.window.Lumen.afterImport({ ok: true, files: [] });
els.filein.handlers.change({ target: { files: [{ name: 'trends.csv', text: function () { return Promise.resolve(csv); } }] } });
setImmediate(function () { setImmediate(function () {
  var s2 = JSON.parse(store['lumen.state']);
  check('import replaces sample data', Object.keys(s2.days).length === 2 && !s2.sample && s2.imports.length === 1);
  check('after import, today shows the newest day', /Jan 3/.test(html()));
  click({ 'data-act': 'settings' });
  check('settings is grouped and has no Data tab', /<h1[^>]*>Settings</.test(html()) && /Goals and units/.test(html()) && /US units|Metric/.test(html()) && /one-tap meal/.test(html()));
  click({ 'data-act': 'xset', 'data-id': 'you' });
  check('the one-tap window sits under More options', /<summary>More options<\/summary><div class="field"><span>One-tap foods and meals drop off after/.test(html()) && /US units/.test(html()));
  click({ 'data-act': 'xquickdays', 'data-id': '60' });
  check('the one-tap window can be changed', JSON.parse(store['lumen.state']).quickDays === 60);
  click({ 'data-act': 'setback' });
  check('the Settings list shows when the nudge comes', /Wind-down nudge<\/b><i>On, at /.test(html()));
  click({ 'data-act': 'xset', 'data-id': 'wind' });
  check('settings has the wind-down nudge, timed from setup', /Wind-down nudge/.test(html()) && /class="tgl on" data-act="xwind"/.test(html()) && /data-act="xwindlead"/.test(html()) && /From the times in setup/.test(html()));
  click({ 'data-act': 'xwindlead', 'data-id': '60' });
  check('the nudge can come an hour before bed', JSON.parse(store['lumen.state']).profile.wind.lead === 60 && /chip on" data-act="xwindlead" data-id="60"/.test(html()));
  click({ 'data-act': 'xwind' });
  check('and it can be turned off', JSON.parse(store['lumen.state']).profile.wind.on === false && !/data-act="xwindlead"/.test(html()));
  click({ 'data-act': 'wipe' });
  check('delete all empties the store', Object.keys(JSON.parse(store['lumen.state']).days).length === 0);
  console.log('\n' + n + ' UI checks run');
}); });

/* 0.87 Cycle and GLP-1 pages through the real app.js over a tiny fake DOM: the Today card, the Bento cycle page, the
   month calendar, stats history, temperature, logging several period days at once, symptoms, and the GLP-1 log.
   Synthetic data only: six past cycles of 26 to 34 days and a period that started yesterday. */
'use strict';
require('./noon.js');
var fs = require('fs'), path = require('path'), vm = require('vm');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {} };
}
function p2(n) { return (n < 10 ? '0' : '') + n; }
function dstr(t) { return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); }
// The Lumen day turns at 3 AM.
var TODAY = dstr(new Date(Date.now() - 3 * 3600e3));
function add(d, k) { return new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10); }

var log = [], days = {}, id = 0;
var lens = [29, 26, 33, 28, 31, 34], pls = [5, 6, 5, 4, 5, 5], start = add(TODAY, -1), starts = [start];
for (var i = lens.length - 1; i >= 0; i--) starts.unshift(add(starts[0], -lens[i]));
starts.forEach(function (s, j) { var n = j < pls.length ? pls[j] : 2; for (var k = 0; k < n; k++) { var d = add(s, k); if (d > TODAY) break; log.push({ id: 'c' + id++, type: 'cycle', day: d, at: d + 'T08:00', flow: 'medium', mod: 1, src: 'lumen' }); } });
var last = starts[starts.length - 2];
log.push({ id: 'two', type: 'cycle', day: last, at: last + 'T20:00', symptoms: ['Headache'] });
// Nightly temperature: lower before ovulation, higher after.
starts.slice(0, -1).forEach(function (s, j) { for (var k = 0; k < lens[j]; k++) { var d = add(s, k); days[d] = { day: d, tempDev: k + 1 <= lens[j] - 14 ? -0.12 : 0.22, total: 27000 }; } });
days[TODAY] = { day: TODAY, tempDev: 0.05, total: 27000 };
var state = { days: days, log: log, cycle: { on: true, asked: true }, glp: { on: true, dose: '5 mg', every: 7 } };

var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein') };
var store = { 'lumen.state': JSON.stringify(state) }, n = 0, bad = 0;
var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
els.view.querySelectorAll = function () { return []; };
var ctx = { window: null, document: doc, localStorage: { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } },
  requestAnimationFrame: function (f) { f(); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) f(); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date,
  confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } } };
ctx.window = ctx; ctx.window.addEventListener = function () {};
vm.createContext(ctx);
require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
function click(attrs, on) { (on || els.view).handlers.click({ target: btn(attrs) }); }
function html() { return els.view.innerHTML; }
function saved() { return JSON.parse(store['lumen.state']); }
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); bad++; process.exitCode = 1; } else console.log('  ok ' + name); }

setTimeout(function () {
  check('Today has the cycle card under Readiness, with the day and phase', /class="glass card cy-today" data-act="flow" data-id="cycle"/.test(html()) && /<b class="sk-num">Day 2 · Period<\/b>/.test(html()) && /Fertile window est\. /.test(html()));
  check('neither the cycle nor GLP-1 has a row lower down', !/data-act="flow" data-id="cycle"><span class="badge/.test(html()) && !/data-act="flow" data-id="glp"/.test(html()));
  click({ 'data-act': 'flow', 'data-id': 'cycle' });
  check('the Cycle page is the day and a list: ring, temperature and next period', /class="cy-day"/.test(html()) && /class="cy-ring"/.test(html()) && />Day 2</.test(html()) && /Temperature/.test(html()) && /Next period/.test(html()) && /<b>Temperature<\/b><i>As usual/.test(html()));
  check('it has Log Period and Symptoms', /data-act="fypage" data-id="period">.*Log Period/.test(html()) && /data-act="fypage" data-id="sym">.*Symptoms/.test(html()));
  check('the cycle length is a line', /<b>Cycle length<\/b><i>30 days/.test(html()));
  click({ 'data-act': 'fyhist', 'data-id': '0' }); check('its page has the typical 30 days, 26 to 34', /Typical 30 days\..*26 to 34/.test(html()));
  click({ 'data-act': 'fyhv', 'data-id': '1' }); check('how much it varies, ± 4', /± 4 days/.test(html()));
  click({ 'data-act': 'fyhv', 'data-id': '2' }); check('and the period, 5 days', /Typical 5 days/.test(html())); ctx.window.Lumen.back();
  check('the medicine is a line', /<b>Medicine</.test(html()) && /data-act="fglpopen" data-id="cycle"/.test(html()));
  check('estimates say they are not birth control', /not a form of birth control/.test(html()));

  click({ 'data-act': 'fypage', 'data-id': 'cal' });
  check('the calendar shows two months with the legend', (html().match(/class="glass card cy-mon"/g) || []).length === 2 && /Ovulation, est\./.test(html()));
  const first = TODAY.slice(8) === '01'; if (first) click({ 'data-act': 'fymon', 'data-id': '-1' }); // on the 1st, yesterday is a month back
  check('yesterday and today are period days, today is marked', new RegExp('class="cy-d per" data-act="fyday" data-id="' + start + '"').test(html()) && new RegExp('class="cy-d per now" data-act="fyday" data-id="' + TODAY + '"').test(html()));
  if (first) click({ 'data-act': 'fymon', 'data-id': '0' });
  check('the rest of the period and the next fertile window are estimates', /class="cy-d pper fut"/.test(html()) && /class="cy-d fer fut"/.test(html()) && /class="cy-d ov fut"/.test(html()));
  click({ 'data-act': 'fymon', 'data-id': '1' });
  check('later months page forward', (html().match(/class="glass card cy-mon"/g) || []).length === 2);
  click({ 'data-act': 'fymon', 'data-id': '0' });
  check('back from the calendar returns to the Cycle page', ctx.window.Lumen.back() === true && /class="cy-day"/.test(html()));

  click({ 'data-act': 'fyhist', 'data-id': '0' });
  check('history: one bar per cycle, the typical, and a row per cycle', /<h2>Cycle Length<\/h2>/.test(html()) && /class="cy-bars"/.test(html()) && (html().match(/class="cy-hb"/g) || []).length === 6 && /34 d<\/b>/.test(html()) && /Your last 6 ran 26 to 34/.test(html()));
  click({ 'data-act': 'fyhv', 'data-id': '1' });
  check('variability shows each cycle against the typical', /<h2>Variability<\/h2>/.test(html()) && /\+4 d<\/b>/.test(html()) && /−4 d<\/b>/.test(html()));
  click({ 'data-act': 'fyhv', 'data-id': '2' });
  check('period length history', /<h2>Period Length<\/h2>/.test(html()) && /6 d<\/b>/.test(html()));
  ctx.window.Lumen.back();

  click({ 'data-act': 'fypage', 'data-id': 'temp' });
  check('temperature opens on Compare Cycles with a pattern', /data-act="fytv" data-id="1" class="on"|class="on" data-act="fytv" data-id="1"/.test(html()) && /class="cy-tchart"/.test(html()) && /By Cycle Day/.test(html()) && /higher in the two weeks before your period/.test(html()));
  click({ 'data-act': 'fytv', 'data-id': '0' });
  check('This Cycle shows the nights since the last cycle began', /Since /.test(html()) && /Ovulation, est\./.test(html()));
  ctx.window.Lumen.back();

  click({ 'data-act': 'fypage', 'data-id': 'period' });
  check('Log Period shows a week with the logged days on', /Tap each day you had a period/.test(html()) && new RegExp('class="cy-sd on" data-act="fymark" data-id="' + start + '"').test(html()) && /data-act="fysavep" disabled/.test(html()));
  var d3 = add(TODAY, -3), d4 = add(TODAY, -4);
  click({ 'data-act': 'fymark', 'data-id': d3 }); click({ 'data-act': 'fymark', 'data-id': d4 });
  click({ 'data-act': 'fyflow', 'data-id': 'light' });
  check('two days picked: Save 2 Days', /Save 2 Days/.test(html()));
  click({ 'data-act': 'fymark', 'data-id': start });
  click({ 'data-act': 'fysavep' });
  var L = saved().log.filter(function (e) { return e.type === 'cycle' && !e.del; });
  check('both days are saved with the flow, and a day taken off is removed', L.some(function (e) { return e.day === d3 && e.flow === 'light'; }) && L.some(function (e) { return e.day === d4 && e.flow === 'light'; }) && !L.some(function (e) { return e.day === start; }));
  check('saving goes back to the Cycle page', /class="cy-day"/.test(html()));

  click({ 'data-act': 'fypage', 'data-id': 'sym' });
  click({ 'data-act': 'fysym', 'data-id': 'Cramps' }); click({ 'data-act': 'fysym', 'data-id': 'Fatigue' });
  click({ 'data-act': 'fysave' });
  var td = saved().log.filter(function (e) { return e.type === 'cycle' && !e.del && e.day === TODAY; });
  check('symptoms join today\'s entry and keep its flow', td.length === 1 && td[0].flow === 'medium' && td[0].symptoms.join() === 'Cramps,Fatigue');

  click({ 'data-act': 'fglpopen', 'data-id': 'cycle' });
  check('GLP-1 with no dose logged yet', /<h2>GLP-1<\/h2>/.test(html()) && /No dose logged yet/.test(html()) && /5 mg/.test(html()) && /never|prescriber/.test(html()));
  click({ 'data-act': 'fgdose' });
  check('Log dose has the dose and the sites', /id="gl-d"/.test(html()) && /data-act="fgsite" data-id="belly-left"/.test(html()));
  click({ 'data-act': 'fgsite', 'data-id': 'belly-left' });
  click({ 'data-act': 'fgsave' });
  var g = saved().log.filter(function (e) { return e.type === 'glp' && !e.del; });
  check('a dose is saved as typed with its site', g.length === 1 && g[0].dose === '5 mg' && g[0].site === 'belly-left');
  check('the next dose is a week later', /Next Dose/.test(html()) && /in 7 days/.test(html()) && /Left belly/.test(html()));
  click({ 'data-act': 'fgsym', 'data-id': 'Nausea' });
  check('a symptom tap saves at once', saved().log.some(function (e) { return e.type === 'glp' && !e.del && e.symptoms && e.symptoms[0] === 'Nausea'; }) && /aria-pressed="true" data-act="fgsym" data-id="Nausea"/.test(html()));
  click({ 'data-act': 'fgsym', 'data-id': 'Nausea' });
  check('and a second tap takes it back', !saved().log.some(function (e) { return e.type === 'glp' && !e.del && e.symptoms; }));
  check('the page never offers dose advice', !/increase|decrease|skip your|weight/i.test(html().replace(/Ask your prescriber about any dose change/, '')));
  check('back from GLP-1 opened on the Cycle page returns there', ctx.window.Lumen.back() === true && /class="cy-day"/.test(html()));

  // The first day of the last period holds two entries: one with the flow, one with a headache added that evening. Unmarking the day takes the
  // flow off the entry that has it and leaves the headache alone.
  click({ 'data-act': 'flow', 'data-id': 'cycle' });
  click({ 'data-act': 'fypage', 'data-id': 'cal' });
  click({ 'data-act': 'fyday', 'data-id': last });
  click({ 'data-act': 'fymark', 'data-id': last });
  click({ 'data-act': 'fysavep' });
  var yd = saved().log.filter(function (e) { return e.type === 'cycle' && !e.del && e.day === last; });
  check('unmarking a day with two entries takes its flow off and keeps its symptoms', yd.length === 1 && !yd[0].flow && yd[0].symptoms.join() === 'Headache');

  click({ 'data-act': 'settings' });
  click({ 'data-act': 'xset', 'data-id': 'you' });
  check('Settings has the GLP-1 switch', /data-act="xglp"/.test(html()));
  click({ 'data-act': 'xglp' });
  check('turning it off hides it', saved().glp.on === false);
  console.log('\n' + n + ' cycle checks run' + (bad ? ', ' + bad + ' failed' : ''));
}, 0);

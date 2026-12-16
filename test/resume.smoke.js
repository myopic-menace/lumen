/* 0.52: the morning summary saves last night from a second, hidden copy of Lumen's page. When Lumen itself was only in
   the background, coming back must read the saved file again: otherwise Today misses last night, and the next save
   writes the older records back over it. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); process.exitCode = 1; } else console.log('  ok ' + name); }
var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein'), app: el('app') };
els.view.querySelectorAll = function () { return []; };
var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
var ctx = { window: null, document: doc, requestAnimationFrame: function (f) { f(); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) f(); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {},
  console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } },
  fetch: function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(''); } }); } };
ctx.window = ctx; ctx.window.addEventListener = function () {};
vm.createContext(ctx);
require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
var LS = ctx.LumenStore, day = ctx.LumenHabits.today(LS.migrate({ days: {} }));
var before = LS.migrate({ days: {}, imports: [], sample: false });
var after = LS.migrate({ days: {}, imports: [], sample: false });
ctx.LumenParse.ingestFile(after.days, 'sample.json', JSON.stringify(ctx.LumenSample.make(day, 30)));
var nat = { state: JSON.stringify(before), bgSaved: undefined, saves: 0 };
ctx.LumenNative = { call: function (tok, m, json) {
  var a = JSON.parse(json);
  if (tok !== 'T') return null;
  switch (m) {
    case 'getState': return JSON.stringify({ state: nat.state });
    case 'saveState': nat.state = a.state; nat.saves++; return '{"ok":true}';
    case 'ringStatus': return JSON.stringify({ paired: false, busy: false, bgSaved: nat.bgSaved });
    case 'hcStatus': return JSON.stringify(nat.hc || { available: false });
    case 'githubGet': return JSON.stringify({ net: false });
    default: return null;
  }
} };
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
function click(attrs) { els.view.handlers.click({ target: btn(attrs) }); }
function tab(t) { els.tabs.handlers.click({ target: btn({ 'data-tab': t }) }); }
function saved() { return JSON.parse(nat.state); }
ctx.__lumenBoot('T');
var empty = els.view.innerHTML;
check('Lumen opens with no nights yet', Object.keys(saved().days).length === 0);
// Lumen goes to the background (not closed). The morning summary reads the ring and saves 30 nights.
nat.state = JSON.stringify(after); nat.bgSaved = Date.now();
ctx.Lumen.resume();
tab('today');
check('coming back, Today shows last night', els.view.innerHTML !== empty && /asleep/.test(els.view.innerHTML));
click({ 'data-act': 'xalbundle', 'data-id': '10' });
check('the next save keeps the nights the summary saved', Object.keys(saved().days).length === 30 && saved().bg.bundle === 10);
// Nothing new in the background: a later resume keeps what the page holds, even if the file were older.
var keep = nat.state; nat.state = JSON.stringify(before);
ctx.Lumen.resume();
click({ 'data-act': 'xalbundle', 'data-id': '15' });
check('without a newer background save, resume does not reload', Object.keys(saved().days).length === 30 && saved().bg.bundle === 15);

// Health Connect access taken away after Lumen had been reading it: say so, once a day, instead of going quiet.
var st2 = saved(); st2.hcBackfill = { at: '2026-12-01T08:00:00.000Z', history: true, days: 30 }; nat.state = JSON.stringify(st2); nat.bgSaved = Date.now() + 1;
nat.hc = { available: true, sdk: 35, granted: [], missing: ['READ_SLEEP', 'READ_STEPS'], history: false };
els.toast.textContent = '';
ctx.Lumen.resume();
check('lost Health Connect access is said out loud', /can't read Health Connect anymore/.test(els.toast.textContent));
els.toast.textContent = '';
ctx.Lumen.resume();
check('only once a day', els.toast.textContent === '');
tab('data');
check('Settings says access was turned off, not "not allowed yet"', /Access turned off/.test(els.view.innerHTML) && !/Not allowed yet/.test(els.view.innerHTML));
console.log(n + ' resume checks run');

/* 0.74: what Lumen hands the phone, and when. The first screen is drawn before the reminder list and the widgets go
   over; after that a list goes over only when it changed, when the phone declined it, or when the phone may have
   changed its own copy (a widget tap, coming back to Lumen). The saved file is read through getState where the phone
   offers it, and a failed read is never taken for an empty app. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', hidden: false, style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); process.exitCode = 1; } else console.log('  ok ' + name); }
function page(nat) {
  var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein'), app: el('app') };
  els.view.querySelectorAll = function () { return []; };
  var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
  // Frames and timers wait in a queue until the test lets them run, so "before the first frame" can be told from "after".
  var queue = [];
  var ctx = { window: null, document: doc, requestAnimationFrame: function (f) { queue.push(f); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) queue.push(f); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {},
    console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } },
    fetch: function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(''); } }); } };
  ctx.window = ctx; ctx.window.addEventListener = function () {};
  vm.createContext(ctx);
  nat.calls = []; nat.sent = {};
  ctx.LumenNative = { call: function (tok, m, json) {
    var a = JSON.parse(json);
    if (tok !== 'T') return null;
    nat.calls.push(m);
    switch (m) {
      case 'getState': return nat.state === null ? '{"missing":true}' : JSON.stringify({ state: nat.state });
      case 'saveState': nat.state = a.state; return '{"ok":true}';
      case 'ringStatus': return JSON.stringify({ paired: false, busy: false });
      case 'hcStatus': return JSON.stringify({ available: false });
      case 'githubGet': return JSON.stringify({ net: false });
      case 'takeActions': return JSON.stringify({ items: nat.actions || [] });
      case 'ackActions': nat.actions = []; return '{"ok":true}';
      case 'setReminders': case 'setWidget': case 'bgSet':
        if (nat.hold && m !== 'bgSet') return '{"ok":true,"held":true}';
        nat.sent[m] = json; return '{"ok":true}';
      default: return null;
    }
  } };
  if (nat.direct) ctx.LumenNative.getState = function (tok) { nat.calls.push('getState*'); return tok !== 'T' ? null : nat.direct(); };
  ctx.LumenNative.saveState = function (tok, t) { nat.calls.push('saveState'); nat.state = t; return '{"ok":true}'; };
  // The bridge is there before the scripts run, as on the phone: without it the page would start as a browser page.
  require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
  return { ctx: ctx, els: els, nat: nat, run: function () { for (var i = 0; i < 50 && queue.length; i++) queue.splice(0).forEach(function (f) { f(); }); },
    click: function (attrs) { els.view.handlers.click({ target: { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } } }); } };
}
function count(nat, m) { return nat.calls.filter(function (x) { return x === m; }).length; }
var LISTS = ['setReminders', 'bgSet', 'setWidget'];
function counts(nat) { return LISTS.map(function (m) { return count(nat, m); }).join(','); }

var seed = page({ state: null });
var LS = seed.ctx.LumenStore, day = seed.ctx.LumenHabits.today(LS.migrate({ days: {} }));
var S0 = LS.migrate({ days: {}, imports: [], sample: false });
seed.ctx.LumenParse.ingestFile(S0.days, 'sample.json', JSON.stringify(seed.ctx.LumenSample.make(day, 30)));
S0.profile = { setupAt: new Date().toISOString(), wake: '07:00', bed: '22:30', floor: ['meal', 'walk', 'breathe'] };
var saved = JSON.stringify(S0);

// Opening
var p = page({ state: saved });
p.ctx.__lumenBoot('T');
check('the first screen is drawn before anything is handed to the phone', /Evening walk|Today|Readiness/.test(p.els.view.innerHTML) && counts(p.nat) === '0,0,0');
p.run();
check('after the first frame the phone gets reminders, settings and widget rows once', counts(p.nat) === '1,1,1');
p.run();
var settled = counts(p.nat);
check('and nothing more while nothing changes', settled === '1,1,1');

// A save that changes none of the three lists
p.click({ 'data-act': 'au-hour', 'data-id': '21' }); p.run();
check('the change itself is saved', JSON.parse(p.nat.state).nightHour === 21);
check('a save that changes none of the lists sends none of them again', counts(p.nat) === settled);

// A glass of water changes the widget
var st = JSON.parse(p.nat.state);
LS.add(st, 'water', { ml: 333 });
var p2 = page({ state: JSON.stringify(st) });
p2.ctx.__lumenBoot('T'); p2.run(); p2.run();
// Whole numbers only: a time in milliseconds can hold 333 too.
check('a changed list is what the phone holds', /\b333\b/.test(p2.nat.sent.setWidget) && !/\b333\b/.test(p.nat.sent.setWidget));

// The phone declines a list while a widget tap is waiting: it must be offered again
var p3 = page({ state: saved, hold: true });
p3.ctx.__lumenBoot('T'); p3.run(); p3.run();
var held = count(p3.nat, 'setWidget');
p3.nat.hold = false;
p3.click({ 'data-act': 'au-hour', 'data-id': '22' }); p3.run();
check('a declined list is offered again on the next save', held >= 1 && count(p3.nat, 'setWidget') === held + 1 && count(p3.nat, 'setReminders') >= 2 && !!p3.nat.sent.setWidget);

// Coming back to Lumen, or a tap made on the widget, starts over: the phone's copy may have changed
var back = counts(p.nat);
p.ctx.Lumen.resume(); p.run();
check('coming back to Lumen sends all three again', counts(p.nat) === back.split(',').map(function (x) { return +x + 1; }).join(','));
back = counts(p.nat);
p.nat.actions = [{ type: 'water', ml: 250, day: day, actionId: 'a1', ts: Date.now() }];
p.ctx.Lumen.resume(); p.run();
check('a widget tap is applied, saved and the lists go over again', JSON.parse(p.nat.state).log.some(function (e) { return e.type === 'water' && e.ml === 250; }) && count(p.nat, 'setWidget') > +back.split(',')[2]);

// A rest day or a day unwell: move nudges wait for the next midnight, and a usual day is left alone
function quiet(change) { var s = JSON.parse(saved); s.bg = { move: { on: true, after: 60, from: '09:00', to: '20:00', steps: 50 } }; change(s);
  var q = page({ state: JSON.stringify(s) }); q.ctx.__lumenBoot('T'); q.run(); var w = JSON.parse(q.nat.sent.setWidget).data; return Object.assign({ tile: w.scores.cells[2].w, rows: w.activity.rows.length }, JSON.parse(q.nat.sent.bgSet).cfg.move); }
var mid = new Date(day + 'T00:00'); mid.setDate(mid.getDate() + 1);
check('a usual day keeps its move nudges', quiet(function () {}).quietUntil === 0);
check('a rest day sends none until midnight', quiet(function (s) { (s.restDays = s.restDays || {})[day] = true; }).quietUntil === mid.getTime());
check('nor does a day logged as sick', quiet(function (s) { LS.add(s, 'symptom', { name: 'Sick', severity: 2 }, { at: day + 'T07:30' }); }).quietUntil === mid.getTime());
var sick = quiet(function (s) { LS.add(s, 'symptom', { name: 'Sick', severity: 2 }, { at: day + 'T07:30' }); });
check('and the widgets say rest, without goals to reach', sick.tile === 'Rest today' && sick.rows === 1 && quiet(function () {}).rows > 1);

// Reading the saved file
var d1 = page({ state: saved, direct: function () { return saved; } });
d1.ctx.__lumenBoot('T'); d1.run();
check('the saved file is read directly where the phone offers it', count(d1.nat, 'getState*') === 1 && count(d1.nat, 'getState') === 0 && /Evening walk|Today|Readiness/.test(d1.els.view.innerHTML));
var d2 = page({ state: saved, direct: function () { return ''; } });
d2.ctx.__lumenBoot('T'); d2.run();
check('no file yet opens the empty app', !/Couldn’t open your records/.test(d2.els.view.innerHTML) && count(d2.nat, 'getState*') === 1);
var d3 = page({ state: saved, direct: function () { return null; } });
d3.ctx.__lumenBoot('T'); d3.run();
check('a failed read is an error, never an empty app', /Couldn’t open your records/.test(d3.els.view.innerHTML) && count(d3.nat, 'saveState') === 0);
var d4 = page({ state: saved, direct: function () { return '{"days":'; } });
d4.ctx.__lumenBoot('T'); d4.run();
check('a damaged file is an error, never an empty app', /Couldn’t open your records/.test(d4.els.view.innerHTML) && count(d4.nat, 'saveState') === 0);

console.log('\n' + n + ' phone hand-over checks run');

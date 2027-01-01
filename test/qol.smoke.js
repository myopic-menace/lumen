/* Quality-of-life batch: launcher shortcuts, same meal as yesterday, meal portions kept, what is left of a target. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var HB = require('../assets/web/js/habits.js');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein'), app: el('app'), tquick: el('tquick'), tstepnew: el('tstepnew') };
els.view.querySelectorAll = function () { return []; };
var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };

var S0 = LS.migrate({ days: {}, goals: { protein: 150 } }), d = HB.today(S0);
var meal = LS.mealFor(new Date().getHours()), y = (function () { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); })();
var hh = { breakfast: '08', lunch: '12', dinner: '18', snack: '22' }[meal];
LS.add(S0, 'food', { name: 'Oats', meal: meal, qty: 80, unit: 'g', kcal: 300, protein: 10 }, { at: y + 'T' + hh + ':00' });
LS.add(S0, 'food', { name: 'Eggs', meal: meal, qty: 2, unit: 'egg', kcal: 140, protein: 12 }, { at: y + 'T' + hh + ':05' });
var nat = { state: JSON.stringify(S0), calls: [], checks: { perm: true, bt: true, bonded: 1 }, opened: [], phone: null };
var pending = [];
var bridge = { call: function (tok, m, json) {
  var a = JSON.parse(json); nat.calls.push(m);
  if (tok !== 'T') return null;
  switch (m) {
    case 'getState': return JSON.stringify({ state: nat.state });
    case 'saveState': nat.state = a.state; return '{"ok":true}';
    case 'ringStatus': return JSON.stringify({ paired: !!nat.paired, pendingPair: false, keySaved: !!nat.keySaved, busy: false, battery: 80 });
    case 'ringChecks': return JSON.stringify(nat.checks);
    case 'openBluetooth': nat.opened.push('bt'); return '{"ok":true}';
    case 'openAppInfo': nat.opened.push(a.pkg); return '{"ok":true}';
    case 'ringPair': if (nat.pairError) { pending.push([a.cb, { ok: false, error: nat.pairError }]); return '{"pending":true}'; } nat.paired = true; pending.push([a.cb, { ok: true, battery: 91 }]); return '{"pending":true}';
    case 'ringSync': pending.push([a.cb, { ok: false, error: 'Ring not in range' }]); return '{"pending":true}';
    case 'ringKeySave': nat.keySaved = true; pending.push([a.cb, { ok: true }]); return '{"pending":true}';
    case 'ringForget': nat.paired = false; nat.keySaved = false; return '{"ok":true}';
    case 'githubGet': return JSON.stringify({ net: false, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: false, folder: '' });
    case 'hcStatus': return JSON.stringify({ available: false });
    case 'foodGet': return JSON.stringify({ net: true });
    default: return null;
  }
} };
var ctx = { window: null, document: doc, LumenNative: bridge, requestAnimationFrame: function (f) { f(); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) f(); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {},
  console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } },
  fetch: function () { return Promise.resolve({ ok: false, text: function () { return Promise.resolve(''); } }); } };
ctx.window = ctx; ctx.window.addEventListener = function () {};
vm.createContext(ctx);
require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
function click(act, id) { var a = { 'data-act': act }; if (id !== undefined) a['data-id'] = String(id); els.view.handlers.click({ target: btn(a) }); }
function tabTo(t) { els.tabs.handlers.click({ target: btn({ 'data-tab': t }) }); }
function wait() { return new Promise(function (r) { setImmediate(function () { setImmediate(function () { setImmediate(r); }); }); }); }
function replies() { var p = pending.splice(0); p.forEach(function (x) { ctx.__lumenCb(x[0], x[1]); }); return wait(); }
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); if (process.env.DBG) console.error('     ' + els.view.innerHTML.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, +process.env.DBG)); process.exitCode = 1; } else console.log('  ok ' + name); }
function html() { return els.view.innerHTML; }
function st() { return JSON.parse(nat.state); }
function item(kind, id) { return st().items[kind].filter(function (x) { return x.id === id; })[0]; }
function val(id) { var v = HB.values(st(), id)[d]; return v || 0; }
function count(re) { return (html().match(re) || []).length; }
function setv(id, v) { els[id] = el(id); els[id].value = v; }
function logs() { return st().log.filter(function (e) { return e.type === 'supplement' && !e.del; }); }
function supps() { return st().items.supplement.filter(function (x) { return !x.del; }); }
function foods(day) { return st().log.filter(function (e) { return e.type === 'food' && !e.del && e.day === day; }); }

(async function () {
  ctx.__lumenBoot('T');
  ctx.Lumen.runAction('flow', 'supp');
  check('the Supps shortcut opens the supplement list on Log', /Set up your list/.test(html()) && logs().length === 0);
  ctx.Lumen.runAction('flow', 'checkin');
  check('the Check-in shortcut opens the check-in', /Check-in/.test(html()) && /ci-energy/.test(html()));
  ctx.Lumen.runAction('flow', 'nonsense');
  check('an unknown shortcut falls back to Today', !/ci-energy/.test(html()));
  ctx.Lumen.runAction('flow', 'food');
  check('the Food shortcut opens food, with yesterday\'s meal offered', /Same \w+ as yesterday/.test(html()) && /Oats \(80 g\) \+ Eggs \(2 eggs\)/.test(html()) && /data-act="ffyest"/.test(html()));
  click('ffyest');
  var t = foods(d);
  check('one tap adds yesterday\'s meal at the same portions, now', t.length === 2 && t.some(function (e) { return e.name === 'Oats' && e.qty === 80 && e.kcal === 300 && e.meal === meal; }) && t.some(function (e) { return e.name === 'Eggs' && e.qty === 2; }));
  check('the offer goes away once the meal has food', !/Same \w+ as yesterday/.test(html()) && /2 added/.test(html()));
  click('ffundo');
  check('Undo last takes back the whole repeated meal', foods(d).length === 0);
  check('and the offer is back', /Same \w+ as yesterday/.test(html()));
  click('ffyest'); click('fback');
  click('lpane', 'food');
  check('the Food view shows what is left of the protein target', /22 g 2\/2 foods · target 150 g · 128 g to go · partial, so far/.test(html().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')));
  click('food-complete');
  check('a confirmed day drops "so far"', / target 150 g · 128 g to go(?! · partial)/.test(html().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')));

  // A saved one-tap meal keeps the portions it was saved with.
  var S = LS.migrate({ days: {} });
  var a = LS.add(S, 'food', { name: 'Rice', meal: 'lunch', qty: 150, unit: 'g', kcal: 195 }, { at: d + 'T12:00' });
  var b = LS.add(S, 'food', { name: 'Beans', meal: 'lunch', qty: 100, unit: 'g', kcal: 120 }, { at: d + 'T12:01' });
  var ri = LS.items(S, 'food').filter(function (x) { return x.name === 'Rice'; })[0], bi = LS.items(S, 'food').filter(function (x) { return x.name === 'Beans'; })[0];
  var c = LS.saveCombo(S, 'Lunch', [ri.id, bi.id], { portions: [a, b] });
  LS.add(S, 'food', { name: 'Rice', meal: 'dinner', qty: 300, unit: 'g', kcal: 390 }, { at: d + 'T18:00' });
  var rice = function () { return LS.items(S, 'food').filter(function (x) { return x.name === 'Rice'; })[0]; };
  check('one bigger portion leaves the saved food alone', rice().qty === 150 && rice().kcal === 195);
  LS.add(S, 'food', { name: 'Rice', meal: 'dinner', qty: 300, unit: 'g', kcal: 390 }, { at: d + 'T18:10' }); LS.add(S, 'food', { name: 'Rice', meal: 'dinner', qty: 300, unit: 'g', kcal: 390 }, { at: d + 'T18:20' });
  check('three of them make it the usual', rice().qty === 300 && rice().kcal === 390);
  var es = LS.logCombo(S, c.id, { at: d + 'T13:00', meal: 'lunch' });
  check('the meal still logs the portions it was saved with', es.length === 2 && es[0].qty === 150 && es[0].kcal === 195 && es[0].meal === 'lunch' && es[1].qty === 100 && es[0].combo === c.id);
  var old = LS.saveCombo(S, 'Old', [ri.id, bi.id]);
  var now = LS.items(S, 'food').filter(function (x) { return x.name === 'Rice'; })[0].qty;
  check('a meal saved without portions still reads the saved foods', !old.portions && LS.logCombo(S, old.id, { at: d + 'T14:00' })[0].qty === now);
  console.log(n + ' quality-of-life checks run');
})().catch(function (e) { console.error('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });

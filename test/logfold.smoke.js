/* 0.36.1: the day's log folds and remembers it, the Bathroom and Sexual health tiles keep a fixed line, and To-dos opens first when there are no habits. */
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
var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein'), app: el('app'), tquick: el('tquick'), tstepnew: el('tstepnew'), tnewlist: el('tnewlist'), 'hf-name': el('hf-name'), 'hf-auto': el('hf-auto'), 'hf-auton': el('hf-auton') };
els.view.querySelectorAll = function () { return []; };
var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
var S0 = LS.migrate({ days: {} }), d = HB.today(S0);
LS.saveItem(S0, 'todo', { name: 'Call the bank', due: d });
LS.add(S0, 'water', { ml: 500 });
LS.add(S0, 'stool', { bristol: 4 });
LS.add(S0, 'sexual', { with: 'partner' });
var nat = { state: JSON.stringify(S0) };
var bridge = { call: function (tok, m, json) {
  if (tok !== 'T') return null;
  switch (m) {
    case 'getState': return JSON.stringify({ state: nat.state });
    case 'saveState': nat.state = JSON.parse(json).state; return '{"ok":true}';
    case 'hcStatus': return JSON.stringify({ available: false });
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
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); if (process.env.DBG) console.error('     ' + els.view.innerHTML.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, +process.env.DBG)); process.exitCode = 1; } else console.log('  ok ' + name); }
function html() { return els.view.innerHTML; }
function st() { return JSON.parse(nat.state); }
function item(kind, id) { return st().items[kind].filter(function (x) { return x.id === id; })[0]; }
function count(re) { return (html().match(re) || []).length; }
(async function () {
  ctx.__lumenBoot('T');
  tabTo('habits');
  check('with no habits, To-dos opens first', /data-id="todos" class="on"/.test(html()) && /Call the bank/.test(html()));
  click('hseg', 'habits');
  check('picking Habits sticks', /data-id="habits" class="on"/.test(html()));
  tabTo('log');
  check('the Bathroom tile does not list today', /<i>Stool or urine<\/i>/.test(html()) && !/bowel movement/.test(html()));
  check('the Sexual health tile does not list today', /<i>Activity or libido<\/i>/.test(html()) && !/1 activity/.test(html()));
  check('the day log starts open with its entries', /data-act="lfold" aria-expanded="true"/.test(html()) && /3 entries/.test(html()) && /data-act="ledit"/.test(html()));
  click('lfold');
  check('folding hides the entries but keeps the count', /aria-expanded="false"/.test(html()) && /3 entries/.test(html()) && !/data-act="ledit"/.test(html()) && !/Tag last night/.test(html()));
  await wait();
  check('the fold is remembered', st().logFold === true);
  click('lfold');
  check('opening it again shows the entries', /aria-expanded="true"/.test(html()) && /data-act="ledit"/.test(html()));
  var S2 = st(); ['Oats', 'Eggs', 'Toast'].forEach(function (nm) { ctx.LumenStore.add(S2, 'food', { name: nm }); }); nat.state = JSON.stringify(S2);
  ctx.__lumenBoot('T'); tabTo('log');
  check('0.37: a long day shows the three newest and a Show all', /Show all 6 entries/.test(html()) && count(/data-act="ledit"/g) === 3 && !/Move several to another day/.test(html()));
  click('lall');
  check('Show all lists every entry and the tools to fix them', count(/data-act="ledit"/g) === 6 && /Move several to another day/.test(html()) && /Show fewer/.test(html()));
  check('0.44: the tiles and quick add sit above the day log', html().indexOf('class="tiles"') < html().indexOf('class="qrow"') && html().indexOf('class="qrow"') < html().indexOf('class="glass card dlog'));
  click('lall');
  check('0.44: Show fewer goes back to short rows with no details or tools', count(/data-act="ledit"/g) === 3 && !/Move several to another day/.test(html()) && !/class="glass card mq"/.test(html()));
  check('quick add is one row, and Water is not offered twice', /class="qrow"/.test(html()) && !/data-id="water-/.test(html()) && count(/data-id="water"/g) === 1);
  tabTo('today');
  check('0.37: Today has a Due now card with the to-do due today', /class="glass card duenow"/.test(html()) && /Call the bank/.test(html()));
  var tid = (html().match(/data-act="bduetodo" data-id="([^"]+)"/) || [])[1];
  click('bduetodo', tid);
  await wait();
  check('one tap finishes it and it leaves the card', !/data-act="bduetodo" data-id="' + tid + '"/.test(html()) && st().items.todo.some(function (t) { return t.id === tid && t.lastDone; }));
  check('the four Today buttons are the usual ones until changed', count(/class="qs" data-act="bquick"/g) === 4);
  check('no Your day tiles and no sync line when nothing is stale', !/class="dtiles"/.test(html()) && !/class="syncline/.test(html()));
  console.log(n + ' log fold and tab default checks run');
})().catch(function (e) { console.error('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });

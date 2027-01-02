/* Supplements and medications: set up a list without logging, mark taken at an earlier time, dropdowns for units. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
// After midnight the evening's doses come first, which isn't what this checks: the clock is moved on to the morning.
if (new Date().getHours() < 6) { var RealDate = Date, ahead = 9 * 36e5; global.Date = class extends RealDate { constructor() { if (arguments.length) super(...arguments); else super(RealDate.now() + ahead); } static now() { return RealDate.now() + ahead; } }; }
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

var S0 = LS.migrate({ days: {} }), d = HB.today(S0);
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

(async function () {
  ctx.__lumenBoot('T');
  tabTo('log');
  click('fopen','events');
  check('Supplements is behind the plus', /data-act="llkind" data-id="supp"/.test(html()));
  click('llkind','supp');
  check('with no list yet it invites setting one up', /Set up your list/.test(html()));
  click('fopen', 'supp');
  check('an empty list explains that adding does not log', /Set up your list/.test(html()) && /does not log it/.test(html()) && /data-act="fpnew"/.test(html()));
  click('fpnew');
  check('the add form has a unit dropdown and time-of-day chips', /<select id="sf-unit" data-other="1">/.test(html()) && /<option value="mg">/.test(html()) && /<option value="capsule">/.test(html()) && /data-act="fptod" data-id="bedtime"/.test(html()) && /Not yet/.test(html()));
  setv('sf-name', 'creatine'); setv('sf-dose', '5'); setv('sf-unit', 'g');
  click('fpsave', 'more');
  check('adding puts it on the list without logging a dose', supps().length === 1 && supps()[0].name === 'Creatine' && supps()[0].unit === 'g' && supps()[0].dose === 5 && supps()[0].tod === 'morning' && logs().length === 0);
  check('"add another" opens a fresh form', /Add to my list/.test(html()) && /id="sf-name"/.test(html()));
  click('fpmed', '1'); click('fptod', 'evening'); click('fptook', '1');
  setv('sf-name', 'Sertraline'); setv('sf-dose', '50'); setv('sf-unit', 'mg'); setv('sf-at', '00:00');
  click('fpsave');
  var m = supps().filter(function (x) { return x.name === 'Sertraline'; })[0];
  check('a medication taken earlier is listed and logged at the time given', m && m.med === true && m.tod === 'evening' && logs().length === 1 && logs()[0].at.slice(11) === '00:00' && logs()[0].name === 'Sertraline');
  check('back on the list, grouped by time of day', /Morning/.test(html()) && /Evening/.test(html()) && /50 mg/.test(html()) && /<p>medication/.test(html()) && !/50 mg · medication/.test(html()));
  click('fpat', d + 'T08:00');
  check('picking a quick time says so', /Supplements8:00 AM/.test(html().replace(/<[^>]+>/g, '')));
  click('fsupp', supps().filter(function (x) { return x.name === 'Creatine'; })[0].id);
  var c = logs().filter(function (e) { return e.name === 'Creatine'; })[0];
  check('a tap marks it taken at the picked time', c && c.at === d + 'T08:00' && c.dose === 5 && c.unit === 'g');
  click('fsuppedit');
  check('edit mode opens each item to change it', /data-act="fpedit"/.test(html()) && !/data-act="fsuppdrop"/.test(html()));
  click('fpedit', m.id);
  check('the edit form is filled in', /Edit Sertraline/.test(html()) && /<option value="mg" selected>/.test(html()) && /Remove from my list/.test(html()));
  setv('sf-name', 'Sertraline'); setv('sf-dose', '100'); setv('sf-unit', 'mg');
  click('fpsave');
  check('editing changes the dose and keeps the log', supps().filter(function (x) { return x.name === 'Sertraline'; })[0].dose === 100 && logs().length === 2);
  click('fpedit', m.id); click('fpdel');
  check('removing takes it off the list only', supps().length === 1 && logs().length === 2);
  click('fsuppedit'); click('fback');
  click('ladd', 'caffeine');
  check('caffeine asks where it came from with a dropdown', /<select id="lf-name" data-other="1">/.test(html()) && /Espresso/.test(html()));
  click('lcancel');
  click('ladd', 'supplement');
  check('a one-off supplement has a unit dropdown that includes the units in use', /<select id="lf-unit" data-other="1">/.test(html()) && /<option value="IU">/.test(html()));
  click('lcancel');
  click('ladd', 'cardio');
  check('cardio activity is a dropdown', /<select id="lf-activity" data-other="1">/.test(html()) && /Stair climber/.test(html()));
  click('lcancel');
  console.log(n + ' supplement setup checks run');
})().catch(function (e) { console.error('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });

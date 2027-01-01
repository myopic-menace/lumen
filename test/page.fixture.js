/* The real app.js over a fake DOM, for page smoke tests: app(state, { clock, native, ring, hc }). No network exists here. */
var fs = require('fs'), path = require('path'), vm = require('vm');
var LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var web = path.join(__dirname, '..', 'assets', 'web'), FILES = require('./scripts.js');

function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
// A Date the test sets. new Date() and Date.now() read the clock; every other use is the real thing.
function fakeDate(clock) {
  var Real = Date;
  function Fake(a, b, c, d, e, f, g) {
    var k = arguments.length;
    return k === 0 ? new Real(clock.now) : k === 1 ? new Real(a) : new Real(a, b, c === undefined ? 1 : c, d || 0, e || 0, f || 0, g || 0);
  }
  Fake.now = function () { return clock.now; }; Fake.parse = Real.parse; Fake.UTC = Real.UTC; Fake.prototype = Real.prototype;
  return Fake;
}
/* One running copy of the app. o.native: run behind the phone bridge (else as a plain page with localStorage);
   o.ring: what the ring reports; o.answer(method, args): the phone's own reply, or undefined for the usual one; o.hc: Health Connect is there; o.clock: { now }. */
function app(state, o) {
  o = o || {};
  var clock = o.clock || { now: Date.now() };
  var A = { els: {}, state: state ? JSON.stringify(state) : '', timers: [], ticks: [], errors: [], clock: clock, store: {} };
  ['view', 'tabs', 'toast', 'filein', 'app'].forEach(function (id) { A.els[id] = el(id); });
  A.els.view.querySelectorAll = function () { return []; };
  var doc = { getElementById: function (id) { return A.els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); },
    addEventListener: function () {}, visibilityState: 'visible' };
  var bridge = { call: function (tok, m, json) {
    var a = JSON.parse(json), own = o.answer && o.answer(m, a);
    if (own !== undefined && own !== null) return typeof own === 'string' ? own : JSON.stringify(own);
    switch (m) {
      case 'getState': return JSON.stringify({ state: A.state });
      case 'saveState': A.state = a.state; return '{"ok":true}';
      case 'ringStatus': return JSON.stringify(Object.assign({ paired: false, pendingPair: false, keySaved: false, busy: false }, o.ring || {}));
      case 'githubGet': return JSON.stringify({ net: false, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: false, folder: '' });
      case 'hcStatus': return JSON.stringify({ available: !!o.hc, granted: o.hc ? ['READ_STEPS'] : [], missing: o.hc ? ['READ_SLEEP'] : [], writeKinds: [] });
      case 'hcRead': A.readId = a.cb; return '{"pending":true}';
      case 'foodGet': return JSON.stringify({ net: false });
      case 'takeActions': return JSON.stringify({ items: [] });
      case 'saveBackup': A.backup = a.text; A.backupCb = a.cb; return '{"pending":true}';
      case 'openBackup': A.openCb = a.cb; return '{"pending":true}';
      case 'pickImport': A.importCb = a.cb; return '{"pending":true}';
      default: return null;
    }
  }, saveState: function (tok, s) { A.state = s; return '{"ok":true}'; } };
  var ctx = { window: null, document: doc, requestAnimationFrame: function (f) { A.timers.push(f); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) A.timers.push(f); return 1; }, clearTimeout: function () {},
    setInterval: function (f) { A.ticks.push(f); return A.ticks.length; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: fakeDate(clock), confirm: function () { return true; }, Blob: function () {},
    URL: { createObjectURL: function () { return ''; } } };
  // No network at all: there is no fetch to call, and anything that tried would throw.
  if (o.native) ctx.LumenNative = bridge;
  else ctx.localStorage = { getItem: function (k) { return k === 'lumen.state' ? A.state || null : A.store[k] || null; }, setItem: function (k, v) { if (k === 'lumen.state') A.state = String(v); else A.store[k] = String(v); }, removeItem: function (k) { delete A.store[k]; } };
  ctx.window = ctx; ctx.addEventListener = function (t, f) { if (t === 'error') A.onerror = f; };
  vm.createContext(ctx);
  FILES.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, 'js', f), 'utf8'), ctx, { filename: f }); });
  A.ctx = ctx;
  A.flush = function () { for (var i = 0; i < 20 && A.timers.length; i++) A.timers.splice(0).forEach(function (f) { f(); }); };
  A.fields = [];
  A.field = function (id, v) { A.els[id] = el(id); A.els[id].value = v; A.fields.push(id); };
  A.click = function (act, id) { var a = { 'data-act': act }; if (id !== undefined) a['data-id'] = String(id); A.els.view.handlers.click({ target: btn(a) }); A.flush(); A.fields.splice(0).forEach(function (k) { delete A.els[k]; }); };
  A.undo = function () { var t = A.els.toast; if (t.onclick) t.onclick({ target: { getAttribute: function () { return '1'; } } }); A.flush(); };
  A.ring = function (k) { A.els.view.handlers.click({ target: btn({ 'data-ring': k }) }); A.flush(); };
  A.range = function (k) { A.els.view.handlers.click({ target: btn({ 'data-range': String(k) }) }); A.flush(); };
  A.tab = function (t) { A.els.tabs.handlers.click({ target: btn({ 'data-tab': t }) }); A.flush(); };
  A.back = function () { var r = ctx.Lumen.back(); A.flush(); return r; };
  A.html = function () { return A.els.view.innerHTML; };
  A.text = function () { return A.html().replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' '); };
  A.st = function () { return JSON.parse(A.state); };
  A.cb = async function (id, o2) { ctx.__lumenCb(id, o2); await new Promise(function (r) { setImmediate(r); }); A.flush(); };
  if (o.native) ctx.__lumenBoot('T');
  A.flush();
  return A;
}
module.exports = app;

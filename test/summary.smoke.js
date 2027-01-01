/* 0.37: the morning summary page. Run without a screen, it saves nothing new when no transfer waits, works out last
   night from the saved days the same way Today does, and hands back one line. Sample data never makes a notification. */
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
function run(stateOf, ring) {
  var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein'), app: el('app') };
  els.view.querySelectorAll = function () { return []; };
  var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
  var got = { calls: [], summary: null, saved: 0 };
  var ctx = { window: null, document: doc, requestAnimationFrame: function (f) { f(); }, setTimeout: function () { return 0; }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {},
    console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } },
    fetch: function () { return Promise.resolve({ ok: true, text: function () { return Promise.resolve(''); } }); } };
  ctx.window = ctx; ctx.window.addEventListener = function () {};
  vm.createContext(ctx);
  require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
  var state = JSON.stringify(stateOf(ctx));
  ctx.LumenNative = { call: function (tok, m, json) {
    got.calls.push(m);
    if (tok !== 'B') return null;
    if (m === 'getState') return JSON.stringify({ state: state });
    if (m === 'ringStatus') return JSON.stringify(ring || { paired: true });
    if (m === 'setWidget') { got.widget = JSON.parse(json).data; return '{"ok":true}'; }
    if (m === 'summaryDone') { got.summary = JSON.parse(json); return '{"ok":true}'; }
    return null;
  }, saveState: function () { got.saved++; return '{"ok":true}'; } };
  ctx.__lumenBg('B');
  return new Promise(function (r) { setImmediate(function () { setImmediate(function () { r(got); }); }); });
}
function withNight(ctx) {
  var LS = ctx.LumenStore, day = ctx.LumenHabits.today(LS.migrate({ days: {} }));
  var S = LS.migrate({ days: {}, imports: [], sample: false });
  ctx.LumenParse.ingestFile(S.days, 'sample.json', JSON.stringify(ctx.LumenSample.make(day, 30)));
  return S;
}
(async function () {
  var a = await run(withNight);
  check('it hands back readiness and sleep from last night', a.summary && /^Readiness \d+ · Sleep \d+$/.test(a.summary.title));
  check('with time asleep and the next step', a.summary && /\dh \d\dm asleep/.test(a.summary.text) && /Next: /.test(a.summary.text));
  check('nothing is saved when no transfer waits, and the phone is not asked for anything else', a.saved === 0 && a.calls.every(function (m) { return ['getState', 'ringStatus', 'summaryDone'].indexOf(m) >= 0; }));
  var ill = await run(function (ctx) { var S = withNight(ctx), r = S.days[Object.keys(S.days).sort().pop()]; r.tempDev = 1.3; r.resp = 21; r.hrLow = (r.hrLow || 55) + 14; if (r.hrAvg) r.hrAvg += 14; return S; });
  check('a body asking for rest comes first', ill.summary && /^(Take it easy today|Possible early signs of illness): [^.]*(\d\.\d[^.]*)* · /.test(ill.summary.text) && !/Take it easy|signs of illness/.test(a.summary.text));
  var b = await run(function (ctx) { var S = withNight(ctx); S.sample = true; return S; });
  check('sample data never makes a notification', b.summary && b.summary.skip === true);
  var c = await run(function (ctx) { return ctx.LumenStore.migrate({ days: {}, imports: [], sample: false }); });
  check('with no night it says so plainly, never a made-up score', c.summary && /not in yet/.test(c.summary.title) && !/\d/.test(c.summary.title));
  // 0.130.1: after a morning read the widgets get last night too, and a save the phone turns down leaves the reading waiting.
  var ring = { paired: true, pendingTransfer: '7', eventsUrl: '/ring/events' };
  var e = await run(withNight, ring);
  check('with a ring read waiting, the widgets get the new scores', e.calls.indexOf('setWidget') > 0 && e.calls.indexOf('setWidget') < e.calls.indexOf('summaryDone') && e.widget && e.widget.day && e.widget.scores.cells.length === 3 && e.widget.scores.cells[0].v !== '–');
  console.log(n + ' morning summary checks run');
})().catch(function (e) { console.error('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });

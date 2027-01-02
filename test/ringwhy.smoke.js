/* A ring that can't sync says why on Today, in Settings and on the Ring page, and the button there fixes it.
   Runs app.js against a fake page and a fake phone. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var FX = require('./ring.fixture.js');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function el(id) {
  var props = {};
  return { id: id, innerHTML: '', textContent: '', value: '', className: '', scrollTop: 0, offsetWidth: 1, props: props,
    style: { setProperty: function (k, v) { props[k] = v; }, removeProperty: function (k) { delete props[k]; } },
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    // Every listener is kept, so the recap's sideways swipe and the pull both see a touch, as on the phone.
    addEventListener: function (t, f) { (this.handlers[t] = this.handlers[t] || []).push(f); }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); process.exitCode = 1; } else console.log('  ok ' + name); }
var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein'), app: el('app'), ptr: el('ptr'), 'ptr-t': el('ptr-t') };
var fields = [];
els.view.querySelectorAll = function (q) { return /input/.test(q) ? fields : []; };
var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); }, activeElement: null, body: null };
var Q = [];
function run(max) { for (var i = 0; i < Q.length; i++) { var q = Q[i]; if (q.f && q.ms <= max) { var f = q.f; q.f = null; f(); } } }
var nat = { perm: true, bt: true, btSay: { ok: true }, settingsOnly: false, state: null, paired: true, calls: [], fail: false, events: 120, progress: null };
var pending = [];
var ctx = { window: null, document: doc, requestAnimationFrame: function (f) { f(); },
  setTimeout: function (f, ms) { Q.push({ f: f, ms: ms || 0 }); return Q.length; }, clearTimeout: function (id) { if (Q[id - 1]) Q[id - 1].f = null; },
  setInterval: function () { return 1; }, clearInterval: function () {},
  console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } },
  fetch: function (u) { return Promise.resolve({ text: function () { return Promise.resolve(/ring\/events/.test(u) && nat.events ? FX.text : ''); } }); } };
ctx.window = ctx; ctx.window.addEventListener = function () {};
ctx.LumenNative = { call: function (tok, m, json) {
  var a = JSON.parse(json); nat.calls.push(m);
  if (tok !== 'T') return null;
  switch (m) {
    case 'getState': return JSON.stringify(nat.state == null ? { missing: true } : { state: nat.state });
    case 'saveState': nat.state = a.state; return '{"ok":true}';
    case 'ringStatus': return JSON.stringify({ paired: nat.paired, busy: !!nat.busy, lastSync: nat.savedSync || Date.now() - 9 * 3600e3, pendingTransfer: nat.transfer, battery: 80, keySaved: true });
    case 'ringChecks': return JSON.stringify({ perm: nat.perm, bt: nat.bt });
    case 'ringBtOn': pending.push([a.cb, nat.btSay]); if (nat.btSay.ok) nat.bt = true; return '{"pending":true}';
    case 'ringAllow': return JSON.stringify({ ok: true, opened: nat.settingsOnly });
    case 'ringSync': if (nat.perm && nat.bt && !nat.fail) nat.transfer = String(Date.now()); pending.push([a.cb, !nat.perm ? { ok: false, error: 'Allow Nearby devices for Lumen and retry.' } : !nat.bt ? { ok: false, error: 'Bluetooth is off. Turn it on, then try again.' } : nat.fail ? { ok: false, error: nat.failMsg || 'The ring did not answer. Try again.' } : { ok: true, events: nat.events, battery: 90 }]); return '{"pending":true}';
    case 'ringSaved': nat.savedSync = +nat.transfer; nat.transfer = undefined; return '{"ok":true}';
    case 'hcStatus': return JSON.stringify({ available: false });
    case 'githubGet': return JSON.stringify({ net: false });
    default: return null;
  }
} };
vm.createContext(ctx);
require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
function click(attrs) { els.view.handlers.click.forEach(function (f) { f({ target: btn(attrs) }); }); }
function tab(t) { els.tabs.handlers.click.forEach(function (f) { f({ target: btn({ 'data-tab': t }) }); }); }
function settle() { return new Promise(function (res) { setImmediate(function () { setImmediate(function () { setImmediate(res); }); }); }); }
function answer() { var p = pending.splice(0); p.forEach(function (x) { ctx.__lumenCb(x[0], x[1]); }); return settle(); }
function pill() { return { cls: els.ptr.className, text: els['ptr-t'].textContent }; }
function syncs() { return nat.calls.filter(function (c) { return c === 'ringSync'; }).length; }

// One turn of the timers: what they set in turn waits for the next.
function turn(max) { for (var i = 0, l = Q.length; i < l; i++) { var q = Q[i]; if (q.f && q.ms <= max) { var f = q.f; q.f = null; f(); } } }
function html() { return els.view.innerHTML; }

(async function () {
  var LS = ctx.LumenStore, day = ctx.LumenHabits.today(LS.migrate({ days: {} }));
  var S0 = LS.migrate({ days: {}, imports: [], sample: false });
  ctx.LumenParse.ingestFile(S0.days, 'sample.json', JSON.stringify(ctx.LumenSample.make(day, 20)));
  S0.profile = { setupAt: new Date().toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] };
  nat.state = JSON.stringify(S0);

  // 1. Opening Lumen with Bluetooth off: the sync it tries by itself fails, and Today says why.
  nat.bt = false;
  ctx.__lumenBoot('T'); run(1000); await settle(); await answer(); run(1000); await settle();
  check('Today says Bluetooth is off, with a button', syncs() === 1 && /ringnote/.test(html()) && /Bluetooth is off/.test(html()) && /data-act="ringbton"/.test(html()));
  check('and how old the numbers are', /Last synced 9 hours ago/.test(html()));
  check('the sync line does not say it twice', !/class="syncline/.test(html()));
  ctx.Lumen.resume(); await answer();
  check('coming back with it still off tries nothing', syncs() === 1);

  // 2. The button asks Android, and a yes syncs straight away.
  nat.btSay = { ok: false, cancelled: true };
  click({ 'data-act': 'ringbton' }); await answer();
  check('saying no leaves the note', syncs() === 1 && /ringnote/.test(html()) && nat.calls.indexOf('openBluetooth') < 0);
  nat.btSay = { ok: false };
  click({ 'data-act': 'ringbton' }); await answer();
  check('no question from Android: its Bluetooth page opens', nat.calls.indexOf('openBluetooth') > 0);
  nat.btSay = { ok: true };
  click({ 'data-act': 'ringbton' }); await answer();
  check('a yes starts the sync', syncs() === 2 && !/ringnote/.test(html()));
  await answer(); await settle();
  check('and it ends without the note', !/ringnote/.test(html()) && nat.calls.indexOf('ringSaved') > 0);

  // 3. Settings and the Ring page: the same words, and the button does what is needed first.
  nat.bt = false;
  click({ 'data-act': 'settings' }); click({ 'data-act': 'ringsync' }); await answer();
  check('Settings: the reason and Turn on Bluetooth in place of Sync now', /Bluetooth is off/.test(html()) && /data-act="ringbton"/.test(html()) && !/Sync now/.test(html()));
  check('the toast says it with a button', /Bluetooth is off/.test(els.toast.innerHTML) && /Turn on/.test(els.toast.innerHTML));
  click({ 'data-act': 'xset', 'data-id': 'ring' });
  check('the Ring page too', /Bluetooth is off/.test(html()) && /data-act="ringbton"/.test(html()));

  // 4. Turned on from quick settings: Lumen carries on by itself.
  var was = syncs(); nat.bt = true;
  ctx.Lumen.btOn();
  check('Bluetooth coming on syncs by itself', syncs() === was + 1);
  await answer(); await settle();
  ctx.Lumen.btOn();
  check('but not when nothing had failed', syncs() === was + 1);

  // 5. The permission.
  nat.perm = false; was = syncs();
  click({ 'data-act': 'ringsync' }); await answer();
  check('a missing permission is named', /isn(&#39;|')t allowed to use Bluetooth/.test(html()) && /data-act="ringallow"/.test(html()));
  nat.settingsOnly = true; click({ 'data-act': 'ringallow' });
  check('once Android stopped asking, its settings open', syncs() === was + 1);
  nat.perm = true; ctx.Lumen.resume();
  check('coming back with it allowed syncs', syncs() === was + 2);
  await answer(); await settle();

  // 6. Out of reach: no note over Today, the sync line has the reason.
  nat.fail = true; click({ 'data-act': 'ringsync' }); await answer();
  check('out of reach says what to do', /Couldn(&#39;|')t reach your ring/.test(html()) && /on its charger/.test(html()) && /Sync now/.test(html()));
  tab('today');
  check('Today has it in the sync line', !/ringnote/.test(html()) && /class="syncline stale[^>]*>[^<]*reach your ring/.test(html()));

  // 7. Cut off partway by itself: coming back carries on at once. Out of reach waits its half hour as before.
  nat.fail = false; click({ 'data-act': 'settings' }); click({ 'data-act': 'ringsync' }); await answer(); await settle();
  var real = Date.now, at = real(); ctx.Date.now = function () { return at; };
  at += 40 * 60000; nat.savedSync = real() - 3600e3; nat.fail = true; was = syncs();
  ctx.Lumen.resume(); await answer(); ctx.Lumen.resume(); await answer();
  check('out of reach is not tried again on every return', syncs() === was + 1);
  at += 40 * 60000; nat.failMsg = 'The ring disconnected. Keep it on the charger near your phone and try again.';
  ctx.Lumen.resume(); await answer(); nat.fail = false; ctx.Lumen.resume();
  check('a sync cut off partway carries on when Lumen is opened again', syncs() === was + 3);
  await answer(); await settle();

  // 7b. Cut short by a workout: nothing went wrong, and the rest is read at the next chance.
  at += 40 * 60000; was = syncs(); nat.fail = true; nat.failMsg = 'Your workout comes first. Lumen reads the rest of the ring after it.';
  ctx.Lumen.resume(); await answer(); tab('today');
  check('a read cut short by a workout is not a failure', syncs() === was + 1 && !/comes first|stale[^>]*>[^<]*ring/.test(html()));
  nat.fail = false; ctx.Lumen.resume(); check('and it carries on afterwards', syncs() === was + 2);
  await answer(); await settle();

  // 8. Lumen opened while it is already reading the ring in the background: the page waits for it and takes in what came.
  at += 40 * 60000; was = syncs(); nat.busy = true;
  ctx.Lumen.resume(); turn(3000); turn(3000); await settle();
  check('no second sync while one is running', syncs() === was);
  nat.busy = false; nat.transfer = '777'; nat.savedSync = real();
  turn(3000); await settle(); await settle();
  check('its readings are taken in without leaving Lumen', nat.savedSync === 777 && syncs() === was);
  ctx.Date.now = real;

  console.log('\n' + n + ' ring reason screen checks run');
})().catch(function (e) { console.error(e); process.exitCode = 1; });

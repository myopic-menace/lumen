/* 0.81 pull to refresh: pulling down from the top of a main screen syncs the ring (the same sync as Settings > Sync now),
   says what is happening in the pill under the status bar, and stays out of forms, check-ins and half-typed fields.
   Runs app.js against a fake page and a fake phone, with timers that only move when the test says so. */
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
var nat = { state: null, paired: true, calls: [], fail: false, events: 120, progress: null };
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
    case 'ringStatus': return JSON.stringify({ paired: nat.paired, busy: false, lastSync: nat.savedSync || Date.now(), pendingTransfer: nat.transfer, battery: 80, keySaved: true });
    case 'ringSync': nat.transfer = String(Date.now()); pending.push([a.cb, nat.fail ? { ok: false, error: 'The ring did not answer. Try again.' } : { ok: true, events: nat.events, battery: 90 }]); return '{"pending":true}';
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
function touch(type, y, x, target) {
  var e = { type: type, target: target || { closest: function () { return null; } }, touches: type === 'touchend' || type === 'touchcancel' ? [] : [{ clientX: x || 196, clientY: y }], changedTouches: [{ clientX: x || 196, clientY: y }] };
  (els.view.handlers[type] || []).forEach(function (f) { f(e); });
}
// A finger going down the screen from y = 200 by `dist`, in small steps, and lifting (or not).
function pull(dist, lift) {
  touch('touchstart', 200);
  for (var y = 208; y <= 200 + dist; y += 8) touch('touchmove', y);
  if (lift !== false) touch('touchend', 200 + dist);
}
function settle() { return new Promise(function (res) { setImmediate(function () { setImmediate(function () { setImmediate(res); }); }); }); }
function answer() { var p = pending.splice(0); p.forEach(function (x) { ctx.__lumenCb(x[0], x[1]); }); return settle(); }
function pill() { return { cls: els.ptr.className, text: els['ptr-t'].textContent }; }
function syncs() { return nat.calls.filter(function (c) { return c === 'ringSync'; }).length; }

(async function () {
  // A person with a paired ring and some nights already on the phone.
  var LS = ctx.LumenStore, day = ctx.LumenHabits.today(LS.migrate({ days: {} }));
  var S0 = LS.migrate({ days: {}, imports: [], sample: false });
  ctx.LumenParse.ingestFile(S0.days, 'sample.json', JSON.stringify(ctx.LumenSample.make(day, 20)));
  S0.profile = { setupAt: new Date().toISOString(), wake: '06:40', bed: '22:00', floor: ['meal'] };
  nat.state = JSON.stringify(S0);
  ctx.__lumenBoot('T'); run(1000); await settle();
  check('Today is up', /data-ring="sleep"/.test(els.view.innerHTML));

  // 1. A short pull shows the pill and lets go without syncing.
  pull(60, false);
  check('a short pull shows "Pull to sync" in the pill', pill().cls === 'pull' && pill().text === 'Pull to sync' && els.ptr.props['--py'] !== undefined);
  touch('touchend', 260);
  check('letting go early syncs nothing and puts the pill away', syncs() === 0 && pill().cls === '' && els.ptr.props['--py'] === undefined);

  // 2. A full pull says "Release to sync", and letting go starts the ring sync.
  pull(140, false);
  check('past the mark it says "Release to sync"', pill().cls === 'pull armed' && pill().text === 'Release to sync');
  touch('touchend', 340);
  check('letting go starts the same sync as Sync now', syncs() === 1 && pill().cls === 'busy' && pill().text === 'Syncing your ring');
  ctx.Lumen.ringProgress('Connecting to the ring');
  check('the pill follows the ring\'s progress', pill().text === 'Connecting to the ring');
  pull(140);
  check('a second pull while it is syncing starts nothing', syncs() === 1);
  await answer(); run(1000); await settle();
  var saved = JSON.parse(nat.state);
  check('the ring\'s readings are saved and the pill says how many days changed', /^Synced · \d+ days? updated$/.test(pill().text) && pill().cls === 'done' && nat.calls.indexOf('ringSaved') > 0 && Object.keys(saved.days).length >= 20);
  check('no toast repeats what the pill said', els.toast.textContent === '');
  run(5000);
  check('the pill goes away by itself', pill().cls === '');

  // 3. Nothing new on the ring.
  nat.events = 0;
  pull(140); await answer(); run(1000); await settle();
  check('with nothing new it says so', pill().text === 'Synced · nothing new' && pill().cls === 'done');
  run(5000);

  // 4. The ring does not answer: the pill says it failed and the reason is a toast.
  nat.fail = true;
  pull(140); await answer(); run(1000); await settle();
  check('a failed sync says so, with the reason', pill().cls === 'fail' && /^Couldn't reach your ring$/.test(pill().text) && /Bring it close to your phone/.test(els.toast.innerHTML) && /Try again/.test(els.toast.innerHTML));
  run(5000); nat.fail = false; els.toast.textContent = '';

  // 5. Not from the middle of a page, not sideways, and not while typing.
  var before = syncs();
  els.view.scrollTop = 120; pull(140); els.view.scrollTop = 0;
  check('scrolled down the page, a pull is just a scroll', syncs() === before && pill().cls === '');
  touch('touchstart', 200); for (var x = 196; x < 330; x += 10) touch('touchmove', 204, x); touch('touchmove', 340, 330); touch('touchend', 340, 330);
  check('a sideways swipe is not a pull', syncs() === before && pill().cls === '');
  fields = [{ tagName: 'INPUT', type: 'text', value: 'Call Sam', defaultValue: '' }];
  pull(140);
  check('a screen with something half typed is left alone', syncs() === before && pill().cls === '');
  fields = [{ tagName: 'INPUT', type: 'text', value: '', defaultValue: '' }];
  doc.activeElement = { tagName: 'INPUT' };
  pull(140);
  check('so is a field the keyboard is in', syncs() === before);
  doc.activeElement = null; fields = [];

  // 6. Each main screen takes the pull; a check-in and a log form do not.
  for (var t of ['log', 'habits', 'trends']) {
    tab(t); var was = syncs(); pull(140);
    check('pull to refresh works on ' + t, syncs() === was + 1 && pill().cls === 'busy');
    await answer(); run(1000); await settle(); run(5000);
  }
  tab('log'); before = syncs();
  click({ 'data-act': 'fopen', 'data-id': 'checkin' });
  check('the check-in page is open', ctx.Lumen.pull.place() === false);
  pull(140);
  check('a log page is left alone', syncs() === before && pill().cls === '');
  tab('today');
  click({ 'data-act': 'qstart', 'data-id': 'morning' });
  pull(140);
  check('so is the morning check-in', syncs() === before);
  click({ 'data-act': 'qquit' }); tab('today');
  click({ 'data-ring': 'sleep' });
  pull(140);
  check('and an open score sheet', syncs() === before);
  tab('today');

  // 7. Settings shows the same sync on its ring card.
  click({ 'data-act': 'settings' });
  pull(140);
  check('pulling on Settings syncs and the ring line shows it', syncs() === before + 1 && /aria-label="Sync now" disabled/.test(els.view.innerHTML));
  await answer(); run(1000); await settle(); run(5000);
  check('and goes back to Sync now when it is done', /Sync now/.test(els.view.innerHTML));
  tab('today');

  // 8. No ring: the pull still refreshes the page, and says so in plain words.
  nat.paired = false; ctx.Lumen.resume(); before = syncs();
  pull(60, false);
  check('without a ring it says "Pull to refresh"', pill().text === 'Pull to refresh');
  touch('touchcancel', 260);
  pull(140);
  check('letting go refreshes without reaching for a ring', syncs() === before && pill().cls === 'busy' && pill().text === 'Refreshing');
  run(1000);
  check('and ends "Up to date"', pill().cls === 'done' && pill().text === 'Up to date');
  run(5000);
  check('the pill is gone again', pill().cls === '');

  console.log('\n' + n + ' pull-to-refresh checks run');
})().catch(function (e) { console.error(e); process.exitCode = 1; });

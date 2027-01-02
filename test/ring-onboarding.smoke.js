/* Runs app.js with a fake Android bridge: ring pairing and sync, folder export and the GitHub on/off gate. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var FX = require('./ring.fixture.js');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {} };
}
var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein'), gho: el('gho'), ghr: el('ghr'), ghb: el('ghb'), ghd: el('ghd'), ght: el('ght'), 'lf-kg': el('lf-kg'), 'lf-at': el('lf-at'), 'lf-q': el('lf-q') };
els.view.querySelectorAll = function () { return []; };
var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
var nat = { state: null, paired: false, net: false, calls: [], settings: { owner: '', repo: '', branch: 'main', dir: 'lumen' }, token: false };
var pending = [];
nat.hc = { available: true, sdk: 35, granted: [], missing: ['READ_SLEEP', 'READ_HEART_RATE', 'READ_STEPS', 'READ_SKIN_TEMPERATURE'], history: false };
nat.foodNet = true; // on by default since 0.7
var RINGAPP = ['com', 'o' + 'uraring', 'o' + 'ura'].join('.');
var HCB = Date.UTC(2026, 10, 2, 5, 30), HCRAW = { ok: true, sleep: [{ d: '2026-11-02', s: HCB, e: HCB + 8 * 3600e3, off: -25200, o: RINGAPP, deep: 5000, rem: 6000, light: 14000, asleep: 0, awake: 3000, out: 0, stages: 20 }],
  hrN: { '2026-11-02': { [RINGAPP]: [5500, 100, 47] } }, steps: { '2026-11-02': { [RINGAPP]: [7000, 10] }, '2026-12-11': { [RINGAPP]: [9999, 10] } }, ex: [] };
var bridge = {
  call: function (tok, m, json) {
    var a = JSON.parse(json); nat.calls.push(m);
    if (tok !== 'T') return null;
    switch (m) {
      case 'getState': return JSON.stringify(nat.state == null ? {missing:true} : {state:nat.state});
      case 'saveState': if (nat.diskFailure) return '{"ok":false,"error":"Could not save"}'; nat.state = a.state; return '{"ok":true}';
      case 'haptic': return null;
      case 'ringStatus': return JSON.stringify({ paired: nat.paired, pendingPair: !!nat.pendingPair, keySaved: !!nat.keySaved, busy: false, handback: nat.handback, lastSync: nat.savedSync, pendingTransfer: nat.lastSync && nat.lastSync !== nat.savedSync ? String(nat.lastSync) : undefined, battery: 80 });
      case 'ringPair': if (nat.pairRefused) return '{"ok":false,"error":"Bluetooth was not available"}'; nat.pendingPair = false; nat.paired = true; pending.push([a.cb, { ok: true, battery: 91 }]); return '{"pending":true}';
      case 'ringSync': nat.lastSync = Math.max(Date.now(), 1 + (nat.lastSync || 0)); pending.push([a.cb, { ok: true, events: nat.noNewEvents ? 0 : 120, battery: 90, eventsUrl: 'https://appassets.androidplatform.net/ring/events' }]); return '{"pending":true}';
      case 'ringSaved': if (String(nat.lastSync) !== a.transfer || nat.ackFailure) return '{"ok":false,"error":"Could not confirm transfer"}'; nat.savedSync = nat.lastSync; nat.prune = a.prune; return '{"ok":true}';
      case 'ringHandBack': if (nat.handFail) { pending.push([a.cb, { ok: false, error: 'Could not connect to the ring.' }]); return '{"pending":true}'; } nat.handback = Date.now(); pending.push([a.cb, { ok: true }]); return '{"pending":true}';
      case 'ringLogShare': nat.logShared = (nat.logShared || 0) + 1; return '{"ok":true}';
      case 'ringLogSave': nat.logSaved = (nat.logSaved || 0) + 1; pending.push([a.cb, { ok: true }]); return '{"pending":true}';
      case 'ringReadingsSave': nat.readings = (nat.readings || 0) + 1; pending.push([a.cb, { ok: true }]); return '{"pending":true}';
      case 'ringForget': nat.lastSync = nat.savedSync = undefined; nat.paired = false; nat.pendingPair = false; nat.keySaved = false; return '{"ok":true}';
      case 'ringKeySave': nat.keySaved = true; pending.push([a.cb, { ok: true }]); return '{"pending":true}';
      case 'ringKeyRestore': if (nat.badKeyFile) { pending.push([a.cb, { ok: false, error: 'That file is not a Lumen ring key.' }]); return '{"pending":true}'; } nat.pendingPair = true; nat.keySaved = true; pending.push([a.cb, { ok: true }]); return '{"pending":true}';
      case 'githubGet': return JSON.stringify({ net: nat.net, owner: nat.settings.owner, repo: nat.settings.repo, branch: 'main', dir: 'lumen', hasToken: nat.token, folder: nat.folder || '' });
      case 'githubSet': if ('net' in a) nat.net = a.net; if (a.owner !== undefined) nat.settings.owner = a.owner; if (a.repo !== undefined) nat.settings.repo = a.repo; if (a.token) nat.token = true; return '{"ok":true}';
      case 'githubPush': if (!nat.net) return JSON.stringify({ ok: false, error: 'Turn on internet for GitHub export first.' }); nat.pushed = a.files; pending.push([a.cb, { ok: true, files: a.files.length, repo: 'owner/health' }]); return '{"pending":true}';
      case 'exportFolder': nat.exportCalls = (nat.exportCalls || []).concat([{ auto: !!a.auto, names: a.files.map(function (f) { return f.name; }) }]); nat.exported = a.files; nat.folder = 'Documents/Lumen'; pending.push([a.cb, { ok: true, files: a.files.length, folder: 'Documents/Lumen' }]); return '{"pending":true}';
      case 'hcStatus': return JSON.stringify(nat.hc);
      case 'hcAsk': nat.hc.granted = ['READ_SLEEP', 'READ_HEART_RATE', 'READ_STEPS']; nat.hc.missing = ['READ_SKIN_TEMPERATURE']; pending.push([a.cb, nat.hc]); return '{"pending":true}';
      case 'hcRead': pending.push([a.cb, HCRAW]); return '{"pending":true}';
      case 'hcOpen': return '{"ok":true}';
      case 'foodGet': return JSON.stringify({ net: nat.foodNet });
      case 'foodSet': nat.foodNet = !!a.net; return '{"ok":true}';
      case 'foodSearch': nat.searched = a.q; pending.push([a.cb, { ok: true, notes: [], results: [{ name: 'Taco Bell, Original Taco with beef, cheese and lettuce', qty: 1, unit: 'serving', serving: '1 taco, 78 g', kcal: 176, protein: 8, sodium: 310, iron: 0.9, db: 'USDA' }] }]); return '{"pending":true}';
      case 'foodLookup': pending.push([a.cb, { ok: true, found: true, name: 'Acme Oats', kcal: 150, protein: 5, qty: 40, unit: 'g', serving: '40 g' }]); return '{"pending":true}';
      default: return null;
    }
  }
};
var ctx = { window: null, document: doc, LumenNative: bridge, requestAnimationFrame: function (f) { f(); }, setTimeout: function (f) { f(); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {},
  console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } },
  fetch: function (u) { return Promise.resolve({ ok: !nat.readFailure, text: function () { return Promise.resolve(/ring\/events/.test(u) ? (nat.emptyFile ? '' : FX.text) : ''); } }); } };
ctx.window = ctx; ctx.window.addEventListener = function () {};
vm.createContext(ctx);
function loadApp() {
require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
}
loadApp();
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
function click(attrs, on) { (on || els.view).handlers.click({ target: btn(attrs) }); }
function flush(cb) { var p = pending.splice(0); p.forEach(function (x) { ctx.__lumenCb(x[0], x[1]); }); setTimeout2(cb); }
function setTimeout2(cb) { setImmediate(function () { setImmediate(function () { setImmediate(cb); }); }); }
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); process.exitCode = 1; } else console.log('  ok ' + name); }
function html() { return els.view.innerHTML; }
function toast() { return els.toast.textContent; }

(async function () {
  const tick = () => new Promise(setTimeout2);
  const replies = () => new Promise(flush);
  ctx.__lumenBoot('T');
  click({ 'data-tab': 'data' }, els.tabs);
  click({ 'data-act': 'xset', 'data-id': 'ring' });
  nat.pairRefused = true;
  click({ 'data-act': 'ringpair' });
  await tick();
  check('an immediate bridge error clears busy and stays visible', /Bluetooth was not available/.test(html()) && !/Pairing with your ring/.test(html()) && /data-act="rsretry"/.test(html()));
  nat.pairRefused = false;
  // Represent a process restart after durable local setup but before the ring confirmed it.
  nat.pendingPair = true;
  ctx.__lumenBoot('T');
  check('interrupted setup does not look paired or require starting over', /Resume pairing/.test(html()) && !/Forget this ring/.test(html()));
  check('interrupted setup offers a way out and names the cost', /Start setup over/.test(html()) && /another factory reset/.test(html()));
  click({ 'data-act': 'ringrestart' });
  check('starting over clears the saved setup and returns to the pairing steps', nat.calls.indexOf('ringForget') >= 0 && /Pair your ring with Lumen/.test(html()) && /data-act="rsstart"/.test(html()));
  nat.badKeyFile = true;
  click({ 'data-act': 'ringkeyrestore' });
  await replies();
  check('a wrong file is refused and nothing is paired', /not a Lumen ring key/.test(toast()) && nat.calls.filter(x => x === 'ringPair').length === 1);
  nat.badKeyFile = false;
  click({ 'data-act': 'ringkeyrestore' });
  await replies();
  check('a restored key is checked with the ring before it shows as paired', nat.calls.filter(x => x === 'ringPair').length === 2);
  await replies(); await replies();
  check('a restored key needs no second save prompt', /class="glass card ql rpaired"/.test(html()) && !/Save the ring's key/.test(html()));
  click({ 'data-act': 'ringforget' });
  nat.calls.length = 0; nat.pairRefused = true; click({ 'data-act': 'ringpair' }); await tick(); nat.pairRefused = false;
  nat.pendingPair = true;
  ctx.__lumenBoot('T');
  let syncBefore = nat.calls.filter(x => x === 'ringSync').length;
  check('boot did not try to sync an unconfirmed ring', syncBefore === 0);
  click({ 'data-act': 'ringresume' });
  click({ 'data-act': 'ringresume' });
  check('double tap queues only one resume', nat.calls.filter(x => x === 'ringPair').length === 2);
  await replies();
  check('confirmation starts exactly one first sync', nat.calls.filter(x => x === 'ringSync').length === 1);
  check('a newly paired ring asks for its key to be saved', /Save the ring's key/.test(html()));
  nat.readFailure = true;
  await replies();
  check('native sync with unreadable response is not shown as success', /Couldn't save the readings|Couldn&#39;t save the readings/.test(html()) && !/Ring synced:/.test(toast()));
  check('unreadable response does not request raw reading cleanup', nat.calls.indexOf('ringSaved') < 0);
  nat.readFailure = false; nat.diskFailure = true;
  const before = nat.state;
  click({ 'data-act': 'ringsync' });
  await replies();
  check('disk failure keeps saved state and tells user to retry', before === nat.state && /could not save it/.test(html()));
  check('disk failure does not request raw reading cleanup', nat.calls.indexOf('ringSaved') < 0);
  nat.diskFailure = false;
  const profile = { goals: ['sleep'], setupAt: '2026-12-12T07:00:00' };
  nat.state = JSON.stringify({ days: {'2026-01-01': {src:'sample'}}, sample: true, profile });
  ctx.__lumenBoot('T'); // this schedules the stale ring sync; the test will complete it below.
  await replies();
  const saved = JSON.parse(nat.state);
  check('first real sync drops sample data but keeps settings', !saved.sample && !saved.days['2026-01-01'] && saved.profile.goals[0] === 'sleep');
  check('the recovered retry imported the night and requested cleanup after saving', saved.days['2026-12-11'].hrv === 44 && nat.calls.lastIndexOf('ringSaved') > nat.calls.lastIndexOf('saveState'));
  // Native records transfer completion before dispatching the WebView callback.
  // On a cold reopen the JS error is gone, but Android still has the raw file.
  nat.diskFailure = true; nat.lastSync = nat.savedSync = undefined;
  const stored = JSON.stringify({ days: {}, profile });
  nat.state = stored;
  loadApp(); ctx.__lumenBoot('T'); await replies();
  check('fresh Bluetooth timestamp alone cannot mark a failed write as saved', nat.lastSync && !nat.savedSync && nat.state === stored);
  click({ 'data-tab': 'data' }, els.tabs); click({ 'data-act': 'xset', 'data-id': 'ring' });
  check('pending save is visible rather than a fresh sync', /Readings received, save pending/.test(html()));
  nat.diskFailure = false;
  const reads = () => nat.calls.filter(x => x === 'ringSync').length;
  const attempted = reads();
  loadApp(); ctx.__lumenBoot('T'); await tick();
  check('cold reopen replays retained readings without another Bluetooth request', reads() === attempted && JSON.parse(nat.state).days['2026-12-11']?.hrv === 44);
  check('replay acknowledges and prunes only after a durable save', nat.savedSync === nat.lastSync && nat.prune && nat.calls.lastIndexOf('ringSaved') > nat.calls.lastIndexOf('saveState'));
  click({ 'data-tab': 'data' }, els.tabs); click({ 'data-act': 'xset', 'data-id': 'ring' });
  check('completed replay is now shown as synced', /Synced just now/.test(html()));
  nat.emptyFile = nat.noNewEvents = true; nat.ackFailure = true;
  click({ 'data-act': 'ringsync' }); await replies();
  check('failed confirmation does not show synced or lose the pending transfer', nat.lastSync !== nat.savedSync && /Could not confirm transfer/.test(html()) && /save pending/.test(html()));
  nat.ackFailure = false;
  const beforeEmpty = nat.state;
  const readsBeforeEmpty = reads();
  loadApp(); ctx.__lumenBoot('T'); await tick();
  check('confirmed empty transfer completes without rewriting state or asking Bluetooth again', nat.savedSync === nat.lastSync && !nat.prune && nat.state === beforeEmpty && reads() === readsBeforeEmpty);
  // A kept transfer that cannot be replayed must not block Bluetooth on every later resume.
  nat.emptyFile = nat.noNewEvents = false; nat.readFailure = true;
  nat.savedSync = Date.now() - 2 * 3600e3; nat.lastSync = Date.now();
  const btBefore = reads();
  loadApp(); ctx.__lumenBoot('T'); await tick();
  check('failed replay used the kept file, not Bluetooth', reads() === btBefore && nat.lastSync !== nat.savedSync);
  nat.readFailure = false;
  ctx.Lumen.resume(); await tick();
  check('after a failed replay, resume falls back to a Bluetooth sync', reads() === btBefore + 1);
  await replies();
  ctx.Lumen.resume(); await tick();
  check('auto sync waits 30 minutes before asking Bluetooth again', reads() === btBefore + 1);
  // Hand the ring back: owner-confirmed reset, then no automatic Bluetooth until the owner syncs or forgets.
  click({ 'data-tab': 'data' }, els.tabs); click({ 'data-act': 'xset', 'data-id': 'ring' });
  check('paired ring offers to hand the ring back', /data-act="ringhandback"/.test(html()) && !/Reset sent to the ring/.test(html()));
  nat.handFail = true;
  // The ring log leaves as a file: shared, or saved on the phone.
  click({ 'data-act': 'ringlog' }); await replies();
  check('the ring log goes to the share sheet', nat.logShared === 1 && !nat.logSaved);
  click({ 'data-act': 'ringlogsave' }); await replies(); await replies();
  check('or is saved as a file', nat.logSaved === 1 && nat.logShared === 1 && /Ring log saved/.test(els.toast.textContent + els.toast.innerHTML), els.toast.textContent);
  click({ 'data-act': 'ringreadings' }); await replies();
  check('the ring readings are saved only when asked for', nat.readings === 1 && /Ring readings saved/.test(els.toast.textContent + els.toast.innerHTML), els.toast.textContent);
  click({ 'data-act': 'ringhandback' }); await replies();
  check('a failed hand-back says the ring was not reset', /The ring was not reset/.test(html()) && !/Reset sent to the ring/.test(html()));
  nat.handFail = false;
  click({ 'data-act': 'ringhandback' }); await replies();
  check('hand-back asks the phone to reset the ring', nat.calls.indexOf('ringHandBack') >= 0 && /Reset sent to the ring/.test(html()) && /Forget the ring in Bluetooth settings/.test(html()));
  const btHand = reads();
  nat.savedSync = nat.lastSync = Date.now() - 3 * 3600e3;
  loadApp(); ctx.__lumenBoot('T'); await tick(); ctx.Lumen.resume(); await tick();
  check('no automatic Bluetooth sync after a hand-back', reads() === btHand);
  click({ 'data-tab': 'data' }, els.tabs); click({ 'data-act': 'xset', 'data-id': 'ring' });
  click({ 'data-act': 'ringforget' }); await tick();
  check('forgetting the ring afterwards returns to setup, with the reset-first wording', !nat.paired && /Pair your ring with Lumen/.test(html()) && /before you forget anything in Bluetooth/.test(html()) && /maker's website/.test(html()));
  nat.handback = undefined;
  console.log(n + ' ring onboarding checks run');
})().catch(e => { console.error(e); process.exitCode = 1; });

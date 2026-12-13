/* Runs app.js with a fake Android bridge and clicks through the Habits tab, the dice, the item pages, Settings and the ring setup steps. */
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

// A small real state: four habits and four to-dos.
var S0 = LS.migrate({ days: {} }), d = HB.today(S0), ago = function (n) { return HB.addDays(d, -n); };
var read = LS.saveItem(S0, 'habit', { name: 'Read', created: ago(20) });
var water = LS.saveItem(S0, 'habit', { name: 'Water', kind: 'amount', goal: 8, unit: 'glasses', step: 1, created: ago(20) });
var walk = LS.saveItem(S0, 'habit', { name: 'Walk', kind: 'timer', goal: 20, unit: 'min', created: ago(20) });
var soda = LS.saveItem(S0, 'habit', { name: 'No soda', avoid: true, created: ago(20) });
[1, 2, 3].forEach(function (n) { HB.tap(S0, read.id, ago(n)); });
var bank = LS.saveItem(S0, 'todo', { name: 'Call the bank', due: d });
var late = LS.saveItem(S0, 'todo', { name: 'Renew registration', due: ago(2) });
var duo = LS.saveItem(S0, 'todo', { name: 'Duolingo lesson', quest: true });
var soon = LS.saveItem(S0, 'todo', { name: 'Book the dentist', due: HB.addDays(d, 40) });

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
    case 'githubGet': return JSON.stringify({ net: false, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: false, folder: '', habitsFolder: '' });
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
['parse.js', 'score.js', 'sample.js', 'ring.js', 'store.js', 'habits.js', 'quiz.js', 'hc.js', 'progress.js', 'insights.js', 'bathroom.js', 'sexual.js', 'voice.js', 'lookback.js', 'optimize.js', 'bedtime.js', 'roadmap.js', 'app.js'].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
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

(async function () {
  ctx.__lumenBoot('T');
  tabTo('habits');
  check('Habits opens on the habits half with a summary and the week', /class="seg hseg"/.test(html()) && /0 of 3 done/.test(html()) && /Read/.test(html()) && /No soda/.test(html()) && !/Call the bank/.test(html()) && /data-act="hdice"/.test(html()));
  check('a habit with a run shows its streak', /3-day streak|class="flame"/.test(html()));
  click('htap', read.id);
  check('a tap ticks a habit and the summary follows', val(read.id) === 1 && /1 of 3 done/.test(html()));
  click('htap', water.id); click('htap', water.id);
  check('an amount habit counts up', val(water.id) === 2 && /2<\/b> of 8|2 of 8/.test(html().replace(/<[^>]+>/g, '')));

  // A habit's own page
  click('hopen', water.id);
  check('a habit opens its own page with numbers and choices', /class="glass card hhero/.test(html()) && /data-act="hback"/.test(html()) && /data-act="hdicex"/.test(html()) && /data-act="hedit"/.test(html()));
  click('hplusfive', water.id);
  check('the page can add five at once', val(water.id) === 7);
  click('hminus', water.id);
  check('and take one back', val(water.id) === 6);
  click('hdicex', water.id);
  check('a habit can be left out of the dice', item('habit', water.id).dice === 'out');
  check('android back leaves the page for the list', ctx.window.Lumen.back() === true && /class="seg hseg"/.test(html()));
  click('hopen', walk.id);
  click('htimer', walk.id);
  check('a timed habit starts a timer that is saved', st().htimer && st().htimer.id === walk.id && /data-act="htimer"/.test(html()));
  click('htimer', walk.id);
  check('stopping the timer clears it', !st().htimer);
  click('hback');

  // To-dos
  click('hseg', 'todos');
  check('To-dos groups late, today and anytime, and keeps later ones folded', /Renew registration/.test(html()) && /Call the bank/.test(html()) && /Duolingo lesson/.test(html()) && /Late/.test(html()) && /Anytime/.test(html()) && !/Book the dentist/.test(html()));
  click('tlatershow');
  check('later to-dos show when asked', /Book the dentist/.test(html()));
  click('topen', bank.id);
  check('a to-do opens its own page', /data-act="tback"/.test(html()) && /data-act="tflagx"/.test(html()) && /data-act="tquestx"/.test(html()) && /data-act="tdicex"/.test(html()) && /data-act="tsnz"/.test(html()));
  click('tflagx', bank.id);
  check('a to-do can be flagged from its page', item('todo', bank.id).flagged === true);
  els.tstepnew.value = 'Find the account number';
  click('taddstep', bank.id);
  var steps = item('todo', bank.id).subtasks || item('todo', bank.id).steps || [];
  check('a step can be added', steps.length === 1 && /Find the account number/.test(html()));
  click('tsnz', 'tom');
  check('snoozing until tomorrow moves it out of today', !/class="seg hseg"/.test(html()) || !new RegExp('data-act="tdone" data-id="' + bank.id + '"').test(html()));
  if (/data-act="tback"/.test(html())) click('tback');
  click('tunsnz', bank.id);

  // The dice
  var poolBefore = HB.dicePool(st(), d).map(function (p) { return p.name; });
  check('the pool leaves out the timed habit, the avoid habit and the one opted out', poolBefore.indexOf('Walk') < 0 && poolBefore.indexOf('No soda') < 0 && poolBefore.indexOf('Water') < 0 && poolBefore.indexOf('Duolingo lesson') >= 0);
  click('hdice');
  var pick1 = (html().match(/class="dname"[^>]*>([^<]+)</) || html().match(/<h2[^>]*class="dpick"[^>]*>([^<]+)</) || [])[1];
  check('Pick one shows one thing with Done, Roll again and filters', /data-act="hddone"/.test(html()) && /data-act="hdroll"/.test(html()) && /data-act="hdfilter"/.test(html()) && /data-act="hdclose"/.test(html()));
  click('hdfilter', 'quest');
  check('the filter narrows the roll to side quests', /Duolingo lesson/.test(html()));
  click('hddone');
  check('Done marks it and offers the way back to the break', /Duolingo lesson is done/.test(html()) && /data-act="hdback"/.test(html()) && /data-act="hdundo"/.test(html()) && st().dice.n === 1);
  click('hdundo');
  check('Undo puts it back and takes the tally down', st().dice.n === 0 && /data-act="hddone"/.test(html()) && /Duolingo lesson/.test(html()));
  click('hddone');
  click('hdnudge', '15');
  check('a nudge time can be picked on the done sheet', st().items && HB.settings(st()).diceNudge === 15);
  click('hdback');
  check('Back to my break closes the sheet and sets the nudge', !/data-act="hddone"/.test(html()) && st().diceNudgeAt > Date.now() + 14 * 60000);
  click('hdice');
  for (var i = 0; i < 12 && /data-act="hddone"/.test(html()); i++) { click('hddone'); click('hdroll'); }
  check('a side quest with no date stays in the pool after it is done', /Duolingo lesson/.test(html()) && /data-act="hddone"/.test(html()));
  click('hdfilter', 'todo');
  check('with no to-dos left the dice says so instead of failing', /data-act="hdclose"/.test(html()) && !/data-act="hddone"/.test(html()) && !/undefined|NaN/.test(html()));
  check('android back closes the dice', ctx.window.Lumen.back() === true && !/data-act="hdclose"/.test(html()));
  check('nothing on the tab reads undefined or NaN', !/undefined|NaN/.test(html()));

  // Settings and the ring setup steps
  tabTo('data');
  check('Settings leads with the ring and has a row for the dice', /Set up your ring|Pair your ring|Not set up yet/.test(html()) && /Pick one for me/.test(html()) && count(/class="srow"/g) >= 6);
  click('xset', 'dice');
  check('the dice page lists what is in and the nudge', /data-act="hdnudge"/.test(html()) && /Back to Settings/.test(html()));
  click('hdnudge', '0');
  check('the nudge can be turned off from Settings', HB.settings(st()).diceNudge === 0 && !st().diceNudgeAt);
  click('setback');
  click('xset', 'ring');
  check('ring setup starts with two things to tick, and Start is off', /Pair your ring with Lumen/.test(html()) && /data-act="rsstart" disabled/.test(html()));
  click('rspre', 0); click('rspre', 1);
  check('ticking both turns Start on', !/data-act="rsstart" disabled/.test(html()));
  click('rsstart');
  check('step 1 warns about a saved pairing the phone can see', /Forget the old Bluetooth pairing/.test(html()) && /still has a pairing saved/.test(html()) && /class="rsteps"/.test(html()));
  click('rsbt');
  check('it opens Bluetooth settings', nat.opened[0] === 'bt');
  nat.checks.bonded = 0;
  click('rsnext');
  check('step 2 asks for the force stop and says what Lumen cannot see', /Force stop the maker's app/.test(html()) && /can't tell whether another app is running/.test(html()));
  click('rsapp');
  check('it opens the right App info', /^com\.[a-z]+\.[a-z]+$/.test(nat.opened[1] || ''));
  click('rsnext');
  check('step 3 is the charger', /Put the ring on its charger/.test(html()));
  ctx.__lumenBoot('T'); tabTo('data'); click('xset', 'ring');
  check('setup resumes on the same step after the app restarts', /Put the ring on its charger/.test(html()));
  click('rsprev');
  check('a step can be gone back to', /Force stop the maker's app/.test(html()));
  click('rsnext'); click('rsnext');
  check('step 4 offers to pair', /data-act="ringpair"/.test(html()) && /Pair the ring/.test(html()));
  nat.pairError = 'Ring not found. Put it on its charger next to the phone.';
  click('ringpair');
  check('pairing shows live progress', /Pairing with your ring/.test(html()));
  await replies();
  check('a ring that is not found gets causes in order and a retry', /data-act="rsretry"/.test(html()) && /What the phone said: Ring not found/.test(html()) && !/Pairing with your ring/.test(html()));
  nat.pairError = '';
  click('rsretry');
  await replies(); await replies();
  check('after pairing, step 5 asks for the key to be saved', /Ring paired/.test(html()) && /Save the ring's key/.test(html()) && /data-act="ringkeysave"/.test(html()));
  click('ringkeysave');
  await replies();
  check('saving the key ends setup', /Ring key saved/.test(html()) && !st().ringSetup && !/class="rsteps"/.test(html()));
  click('setback');
  check('Settings then shows the ring as paired', /Ring paired|Paired/.test(html()));
  console.log(n + ' Habits and ring setup checks run');
})().catch(function (e) { console.error('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });

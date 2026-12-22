/* Second quality-of-life batch: doses, skips, pause and supply; Not today; Away; nutrient gaps; routines and rest; recipes; widgets. */
'use strict';
require('./noon.js');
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

var S0 = LS.migrate({ days: {} }), d = HB.today(S0), cal = LS.localStamp(new Date()).slice(0, 10);
function back(n) { var t = new Date(cal + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); }
var stretch = LS.saveItem(S0, 'habit', { name: 'Stretch', created: back(20), remind: [1260] });
// Three days marked fully logged, low in fiber, high in sodium.
[1, 2, 3].forEach(function (k) { LS.add(S0, 'food', { name: 'Toast', meal: 'breakfast', qty: 2, unit: 'slice', kcal: 160, fiber: 4, sodium: 2600, protein: 6 }, { at: back(k) + 'T08:00' }); });
S0.foodComplete = {}; [1, 2, 3].forEach(function (k) { S0.foodComplete[back(k)] = true; });
LS.add(S0, 'food', { name: 'Rice', meal: 'dinner', qty: 100, unit: 'g', kcal: 130, protein: 3, fiber: 0.4 }, { at: back(4) + 'T18:00' });
LS.add(S0, 'food', { name: 'Beans', meal: 'dinner', qty: 100, unit: 'g', kcal: 120, protein: 8, fiber: 7 }, { at: back(4) + 'T18:01' });
S0.days[back(1)] = { total: 27000, hrv: 48, hrRest: 53, efficiency: 90 };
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
    case 'setReminders': nat.rem = a.items; return '{"ok":true}';
    case 'setWidget': nat.widget = a.data; return '{"ok":true}';
    case 'takeActions': return JSON.stringify({ items: nat.actions || [] });
    case 'ackActions': if (nat.noAck) return '{"ok":false}'; nat.acked = (nat.acked || []).concat(a.ids); nat.actions = (nat.actions || []).filter(function (x) { return a.ids.indexOf(x.actionId) < 0; }); return '{"ok":true}';
    case 'buzz': nat.buzz = (nat.buzz || 0) + 1; return null;
    case 'restSet': nat.rest = a; return null;
    case 'restActs': var ra = nat.acts || []; nat.acts = []; return JSON.stringify(ra);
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
function text() { return html().replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }
function logs() { return st().log.filter(function (e) { return e.type === 'supplement' && !e.del; }); }
function supps() { return st().items.supplement.filter(function (x) { return !x.del; }); }
function slog() { return st().log.filter(function (e) { return e.type === 'supplement' && !e.del; }); }
function sitem(n) { return st().items.supplement.filter(function (x) { return !x.del && x.name === n; })[0]; }

(async function () {
  ctx.__lumenBoot('T');
  // ---- supplements: two doses a day, skip, stock, pause, reminders
  ctx.Lumen.runAction('flow', 'supp');
  click('fpnew'); click('fptod', 'bedtime'); click('fptod', 'morning');
  setv('sf-name', 'magnesium'); setv('sf-dose', '200'); setv('sf-unit', 'mg'); setv('sf-stock', '30');
  click('fpremind'); click('fpsave');
  var mg = sitem('Magnesium');
  check('first tap picks a time, the next adds a second dose', mg && JSON.stringify(mg.doses) === '["morning","bedtime"]' && mg.tod === 'morning' && mg.remind === true && mg.stock === 30);
  check('the list shows each dose with its own Skip', /dose 1 of 2/.test(text()) && /dose 2 of 2/.test(text()) && count(/data-act="fsuppskip"/g) === 2);
  click('fsupp', mg.id + '|morning');
  check('a tap logs that dose, named', slog().length === 1 && slog()[0].slot === 'morning' && !slog()[0].skipped);
  click('fsuppskip', mg.id + '|bedtime');
  var sk = slog().filter(function (e) { return e.skipped; })[0];
  check('Skip records a skipped dose, not a taken one', sk && sk.slot === 'bedtime' && /Skipped/.test(text()) && LS.summary(st(), cal).supplements.length === 1 && LS.summary(st(), cal).suppsSkipped.length === 1);
  check('the count on hand goes down only for taken doses', /29 on hand/.test(text()));
  click('fsupp', mg.id + '|bedtime');
  check('tapping a skipped dose takes the skip back', slog().length === 1);
  check('a reminder per dose, with a Taken button for a supplement', (nat.rem || []).some(function (r) { return /^s:/.test(r.key) && r.key.indexOf(':bedtime') > 0 && r.taken === true && /200 mg/.test(r.text); }));
  click('fpnew'); click('fpmed', '1'); setv('sf-name', 'Levothyroxine'); setv('sf-dose', '50'); setv('sf-unit', 'mcg'); click('fpremind'); click('fpsave');
  check('a medication reminder never gets a Taken button', (nat.rem || []).filter(function (r) { return r.title === 'Levothyroxine'; }).every(function (r) { return r.taken === false; }) && (nat.rem || []).some(function (r) { return r.title === 'Levothyroxine'; }));
  click('fsuppedit'); click('fpedit', sitem('Levothyroxine').id); click('fppause');
  check('pausing moves it to Paused and keeps it', sitem('Levothyroxine').paused === true && /Paused/.test(text()) && /data-act="fpresume"/.test(html()) && !(nat.rem || []).some(function (r) { return r.title === 'Levothyroxine'; }));
  click('fpresume', sitem('Levothyroxine').id);
  check('resume puts it back', !sitem('Levothyroxine').paused);
  click('fsuppedit');
  // Taken from the notification and water from the widget, applied once even if replayed.
  nat.actions = [{ type: 'suppTake', id: mg.id, day: cal, slot: 'bedtime', ts: Date.now(), actionId: 'a1' }, { type: 'water', ml: 330, day: d, ts: Date.now(), actionId: 'a2' },
    { type: 'suppTake', id: sitem('Levothyroxine').id, day: cal, slot: 'morning', ts: Date.now(), actionId: 'a3' }];
  nat.actions.push({...nat.actions[1]}); // same receipt twice in one bridge response
  nat.noAck = true; ctx.Lumen.resume();
  var wat = st().log.filter(function (e) { return e.type === 'water' && !e.del; });
  check('Taken from the notification logs that dose; water from the widget logs a glass', slog().filter(function (e) { return e.name === 'Magnesium'; }).length === 2 && wat.length === 1 && wat[0].ml === 330);
  check('a medication is never marked from a notification action', !slog().some(function (e) { return e.name === 'Levothyroxine'; }));
  ctx.Lumen.resume();
  check('a tap handed over again before it was acknowledged is not applied twice', st().log.filter(function (e) { return e.type === 'water' && !e.del; }).length === 1 && slog().filter(function (e) { return e.name === 'Magnesium'; }).length === 2);
  nat.noAck = false; ctx.Lumen.resume();
  check('once saved, the taps are acknowledged and leave the queue', (nat.acked || []).length === 3 && !(nat.actions || []).length);
  check('the widget gets the usual glass and the health numbers', nat.widget && nat.widget.water && nat.widget.water.ml === 330 && nat.widget.water.total === 330 && nat.widget.health && nat.widget.health.cells.length === 4 && /HRV/.test(JSON.stringify(nat.widget.health)) && /^Newest day: /.test(nat.widget.health.asof) && nat.widget.water.us === true);

  // ---- Not today
  click('fback'); tabTo('today');
  var nx = (html().match(/data-act="naskip" data-id="([^"]+)"/) || [])[1];
  check('the Next card offers Not today', !!nx);
  click('naskip', nx);
  var nx2 = (html().match(/data-act="naskip" data-id="([^"]+)"/) || [])[1];
  check('Not today hides it and the next suggestion shows', st().nextSkip.day === cal && st().nextSkip.keys.indexOf(nx) >= 0 && nx2 !== nx);

  // ---- Away
  click('xset', 'away');
  check('the Away page explains it changes suggestions only', /Nothing is logged for you/.test(text()) && /Stretch/.test(text()) && /Magnesium/.test(text()));
  setv('aw-from', cal); setv('aw-to', back(-3));
  click('awtag', 'Earplugs'); click('awmute', stretch.id); click('awmute', mg.id); setv('aw-from', cal); setv('aw-to', back(-3)); click('awsave');
  var A = st().away;
  check('away dates, tags and quiet reminders are saved', A.from === cal && A.to === back(-3) && A.tags.indexOf('Earplugs') >= 0 && A.tags.indexOf('Away') >= 0 && A.mute.indexOf(stretch.id) >= 0);
  check('muted reminders stay quiet on away days only', !(nat.rem || []).some(function (r) { return r.title === 'Stretch' && r.key.split(':')[2] <= back(-3); }) && (nat.rem || []).some(function (r) { return r.title === 'Stretch' && r.key.split(':')[2] > back(-3); }) &&
    !(nat.rem || []).some(function (r) { return r.title === 'Magnesium' && r.key.split(':')[2] <= back(-3); }));
  check('the tag screen offers the away usuals while away', JSON.stringify(LS.usualTags(st(), cal)) === JSON.stringify(A.tags) && LS.usualTags(st(), back(10)).length === 0);
  click('awback');
  check('I\'m back ends it', !LS.awayOn(st(), cal));

  // ---- nutrient gaps
  ctx.Lumen.runAction('flow', 'food'); click('fback');
  click('lpane', 'food');
  check('low fiber and high sodium show from confirmed days', /Low: Fiber/.test(text()) && /Over: Sodium/.test(text()) && /3 days/.test(text()) && /only a blood test shows a deficiency/.test(text()));

  // ---- recipes
  ctx.Lumen.runAction('flow', 'food'); click('frlist'); click('frnew');
  var ids = st().items.food.filter(function (x) { return x.name === 'Rice' || x.name === 'Beans'; }).map(function (x) { return x.id; });
  click('fradd', ids[0]); click('fradd', ids[1]);
  setv('rc-name', 'rice and beans'); setv('rc-yield', '2'); setv('rc-q0', '300'); setv('rc-q1', '200');
  click('frsave');
  var rb = st().items.food.filter(function (x) { return x.name === 'Rice and beans'; })[0];
  check('a recipe saves one serving\'s numbers', rb && rb.recipe && rb.recipe.yield === 2 && rb.unit === 'serving' && rb.kcal === 315 && rb.protein === 12.5 && rb.sodium === undefined);
  click('lfood', rb.id);
  check('it logs by the serving like a food', st().log.some(function (e) { return e.type === 'food' && !e.del && e.name === 'Rice and beans' && e.kcal === 315; }));
  click('fback'); click('fback');

  // ---- routines and rest
  ctx.Lumen.runAction('flow', 'move'); click('fstr');
  setv('sx-name', 'Bench press'); click('fsadd'); setv('sx-name', 'Row'); click('fsadd');
  setv('st-name', 'Push day'); click('fstsave');
  check('a routine is saved in order', st().wTemplates.length === 1 && st().wTemplates[0].list.map(function (x) { return x.exercise; }).join() === 'Bench press,Row');
  click('fback'); click('fstr');
  check('routines show first', /Your routines/.test(text()) && /Push day/.test(text()));
  click('fstpl', st().wTemplates[0].id);
  check('one tap starts it', st().workout && st().workout.ex.length === 2 && st().workout.ex[0].exercise === 'Bench press');
  click('fsdone');
  check('after a set the rest fills the screen and counts down from 1:30', /Rest/.test(text()) && /1:(30|29)/.test(text()) && /left of 1:30/.test(text()) && /Skip rest, I'm lifting/.test(text()) && st().workout.rest && st().workout.rest.len === 90000);
  click('fsrest');
  check('tapping the rest length changes it', st().restSec === 120 && /left of 2:00/.test(text()) && st().workout.rest.len === 120000);
  click('fqplus');
  check('+15 s adds to this rest only', st().workout.rest.len === 135000 && st().restSec === 120);
  click('fqminus');
  check('-15 s takes it off again', st().workout.rest.len === 120000);
  check('the phone gets the rest end and the next set for its alarm', nat.rest && nat.rest.end === st().workout.rest.at + 120000 && nat.rest.nextTitle === 'Lift set 2' && /Bench press · set 2 of/.test(nat.rest.next) && nat.rest.chime === true);
  ctx.Lumen._restShift(200000); ctx.Lumen._wTick();
  check('when the rest is up it says Lift now, with the time past it and a big Set done', /Lift now/.test(text()) && /Rest is over/.test(text()) && /past your 2:00 rest/.test(text()) && /Set 2 done/.test(text()));
  click('fqchime');
  check('the chime can be turned off', st().restChime === false && nat.rest.chime === false && /Chime off/.test(text()));
  click('fqchime');
  nat.acts = [{ a: 'done', t: Date.now() }]; ctx.Lumen._wTick();
  check('Set done from the notification logs the set and starts the next rest', st().workout.ex[0].done.length === 2 && st().workout.rest && !/Lift now/.test(text()));
  click('fqskip');
  check('skipping the rest goes back to the set screen', !st().workout.rest && /Set done/.test(text()));
  click('fsdone');
  check('once an exercise is full the rest leads into the next one', st().workout.i === 1 && st().workout.rest && /Row/.test(text()));
  console.log(n + ' second-batch checks run');
})().catch(function (e) { console.error('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });

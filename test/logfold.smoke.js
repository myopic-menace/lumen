/* Timeline, Browse and tab defaults. */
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
  check('Log shows Browse directly', /Browse/.test(html()) && /data-id="bath"/.test(html()));
  check('the timeline has no separate sexual health tile', !/data-id="sex"/.test(html()));
  check('the timeline starts collapsed with its count', /id="log-history">/.test(html()) && /3 entries/.test(html()) && count(/class="tl-row" data-act="ledit"/g) === 3 && !/Tag last night/.test(html()));
  check('calories lead the day totals even before any food', /class="logstats n1"[^>]*><div><b>–<\/b><span>kcal<\/span>/.test(html()));
  var S2 = st(); ['Oats', 'Eggs', 'Toast'].forEach(function (nm) { ctx.LumenStore.add(S2, 'food', { name: nm }); }); nat.state = JSON.stringify(S2);
  ctx.__lumenBoot('T'); tabTo('log');
  check('a long day lists every entry without tools', count(/data-act="ledit"/g) === 6 && !/Move to another day/.test(html()));
  click('lall');
  check('the three-dot button keeps every entry and adds correction tools', count(/data-act="ledit"/g) === 6 && /Move to another day/.test(html()) && /Tag last night/.test(html()) && /data-act="lall" aria-label="Log tools" aria-expanded="true"/.test(html()));
  check('Browse appears above the timeline', html().indexOf('>Browse') >= 0 && html().indexOf('>Browse') < html().indexOf('class="glass card dlog'));
  click('lall');
  check('closing tools keeps every row', count(/data-act="ledit"/g) === 6 && !/Move to another day/.test(html()));
  click('fopen','events');
  check('one quick water repeat', count(/data-act="ldrink" data-id="water-/g) === 1);
  click('fback');
  click('lpane','food');
  check('meal picker handles missing calories', /– kcal/.test(html()) && /Oats/.test(html()) && count(/data-act="lmealadd"/g)===4);
  click('lmealadd','dinner');
  check('dinner has text-only Recent, Saved and Recipes', /Add dinner/.test(html()) && count(/data-act="fflist"/g)===3 && !/<img/.test(html()));
  click('fflist','saved');
  const food = html().match(/data-act="lfood" data-id="([^"]+)"/)[1];
  click('lfood',food);
  await wait();
  check('adding a saved food keeps the meal', st().log.filter(x=>!x.del && x.meal==='dinner').length===1);
  click('ffundo'); click('fback'); await wait();
  check('Undo returns to the diary without the extra serving', !st().log.some(x=>!x.del && x.meal==='dinner') && /Calories logged/.test(html()));
  tabTo('today');
  check('0.37: Today has a Due now card with the to-do due today', /class="glass card duenow"/.test(html()) && /Call the bank/.test(html()));
  var tid = (html().match(/data-act="bduetodo" data-id="([^"]+)"/) || [])[1];
  click('bduetodo', tid);
  await wait();
  check('one tap finishes it and it leaves the card', !/data-act="bduetodo" data-id="' + tid + '"/.test(html()) && st().items.todo.some(function (t) { return t.id === tid && t.lastDone; }));
  check('Today leaves logging shortcuts on Log', !/class="quick"/.test(html()));
  check('no Your day tiles and no sync line when nothing is stale', !/class="dtiles"/.test(html()) && !/class="syncline/.test(html()));
  tabTo('log');
  click('lpins');
  check('pin editor offers water, saved food and cardio', /Water/.test(html()) && /Oats/.test(html()) && /Treadmill/.test(html()));
  click('lpinadd',0);
  els.view.handlers.input({ target:{dataset:{amount:'0'},valueAsNumber:12} });
  click('lpinsave'); await wait();
  check('one water preset survives saving', st().logPins.length===1 && /12 fl oz/.test(html()));
  click('lpins'); click('lpinremove',0); click('fback');
  check('cancel discards changes', /12 fl oz/.test(html()));
  ctx.__lumenBoot('T'); tabTo('log');
  click('lpinlog',0); await wait();
  check('one tap logs the chosen amount after restart', st().log.filter(x=>!x.del && x.type==='water' && Math.abs(x.ml-355)<1).length===1);
  click('lpinlog',5); await wait();
  check('a stale pin tap does nothing and logs nothing', st().log.filter(x=>!x.del && x.type==='water').length===2);
  click('lpins');
  const tread=(html().match(/data-act="lpinadd" data-id="(\d+)"(?:(?!<\/button>).)*<b>Treadmill<\/b>/)||[])[1];
  click('lpinadd',tread); click('lpinsave'); await wait();
  const before=Date.now();
  click('lpinlog',1); await wait();
  const run=st().log.filter(x=>!x.del && x.type==='cardio' && x.activity==='Treadmill').pop();
  const startMs=run && new Date(run.at).getTime();
  check('a pinned workout is logged as just finished, starting its length ago',
    !!run && run.min===20 && (Math.abs(before-20*60000-startMs) < 2*60000 || Math.abs(before-startMs) < 2*60000 && new Date(before).getHours()*60+new Date(before).getMinutes() < 200));
  click('lpins'); click('lpinremove',1); click('lpinremove',0); click('lpinsave'); await wait();
  check('unpinning leaves an empty strip and keeps history', !st().logPins.length && !/class="glass pin-tile"/.test(html()) && st().log.filter(x=>!x.del && x.type==='water').length===2);
  const seed = st();
  LS.saveItem(seed, 'food', {name:'Mint shake', kcal:200});
  LS.add(seed, 'dailyTag', {name:'Mint tea', status:'yes'});
  nat.state = JSON.stringify(seed);
  ctx.__lumenBoot('T'); tabTo('log');
  const q = els['event-search'] = el('event-search');
  const results = els['event-options'] = el('event-options');
  let focused = false;
  q.focus = () => { focused = true; };
  click('fopen','events');
  check('Search events focuses the input on entry', focused);
  const beforeSearch = st().log.length;
  function search(value) {
    q.value = value;
    els.view.handlers.input({target:q});
    return results.innerHTML;
  }
  check('separate saved food and tag results', /Saved foods.*lpickfood.*Mint shake.*>Tags<.*ltag.*Mint tea/.test(search('mint')));
  check('a workout synonym finds Movement', /Movement/.test(search('treadmill')));
  check('empty results have a status message', /role="status"/.test(search('zzzzz')));
  check('clearing restores Browse without logging', /Browse/.test(search('')) && st().log.length === beforeSearch);
  console.log(n + ' log fold and tab default checks run');
})().catch(function (e) { console.error('FAIL ' + (e && e.stack || e)); process.exitCode = 1; });

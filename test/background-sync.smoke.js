/* User-facing settings must still apply when deferred work runs. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var HB = require('../assets/web/js/habits.js');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
var FILES = ['parse.js', 'score.js', 'sample.js', 'ring.js', 'store.js', 'habits.js', 'quiz.js', 'hc.js', 'progress.js', 'insights.js', 'bathroom.js', 'voice.js', 'lookback.js', 'optimize.js', 'app.js'];
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
// One running copy of the app over a saved state. Timers are held so a test can see what happens before and after they fire.
function app(state, opts = {}) {
  var A = { els: {}, saves: 0, raw: 0, state: state ? JSON.stringify(state) : '', timers: [], actions: [], delayed: new Map(), calls: [] };
  ['view', 'tabs', 'toast', 'filein', 'app'].forEach(function (id) { A.els[id] = el(id); });
  A.els.view.querySelectorAll = function () { return []; };
  let serial = 0;
  const defer = (f, ms) => { const id = ++serial; A.delayed.set(id, {f, ms}); return id; };
  var doc = { getElementById: function (id) { return A.els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); },
    addEventListener: function () {}, visibilityState: 'visible' };
  var bridge = { call: function (tok, m, json) {
    var a = JSON.parse(json); A.calls.push(m);
    switch (m) {
      case 'exportFolder': A.exports=(A.exports||[]).concat([a]); return '{"pending":true}';
      case 'openBackup': A.backupId=a.cb; return '{"pending":true}';
      case 'githubPush': A.pushes=(A.pushes||[]).concat([a]); return '{"pending":true}';
      case 'hcRead': A.readId=a.cb; return '{"pending":true}';
      case 'getState': return JSON.stringify({ state: A.state });
      case 'saveState': A.state = a.state; A.saves++; return '{"ok":true}';
      case 'ringStatus': return JSON.stringify({ paired: false, pendingPair: false, keySaved: false, busy: false });
      case 'githubGet': return JSON.stringify({ net: false, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: false, folder: opts.folder || '', habitsFolder: '' });
      case 'hcStatus': return JSON.stringify({ available: !!opts.hc, granted:['READ_STEPS'],missing:[] });
      case 'foodGet': return JSON.stringify({ net: false });
      case 'takeActions': return JSON.stringify({ items: A.actions });
      case 'ackActions':
        if (A.rejectAck) return '{"ok":false}';
        A.actions = A.actions.filter(x => !a.ids.includes(x.actionId)); return '{"ok":true}';
      default: return null;
    }
  }, saveState: function (tok, s) { if (A.reject && A.reject(s)) return '{"ok":false}'; A.state = s; A.saves++; A.raw++; return '{"ok":true}'; } };
  var ctx = { window: null, document: doc, LumenNative: bridge, requestAnimationFrame: function (f) { A.timers.push(f); }, setTimeout: defer, clearTimeout: id => A.delayed.delete(id),
    setInterval: function () { return 1; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return opts.confirm !== false; }, Blob: function () {},
    URL: { createObjectURL: function () { return ''; } }, fetch: function () { return Promise.resolve({ ok: false, text: function () { return Promise.resolve(''); } }); } };
  ctx.window = ctx; ctx.addEventListener = function () {};
  vm.createContext(ctx);
  FILES.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
  A.ctx = ctx;
  A.runTimers = function (accept) {
    for (let tries=0; tries<20; tries++) {
      const ready=Array.from(A.delayed).filter(([,v])=>accept(v.ms));
      if (!A.timers.length && !ready.length) return;
      A.timers.splice(0).forEach(f=>f());
      ready.forEach(([id,v])=>{ if (A.delayed.delete(id)) v.f(); });
    }
    throw Error('timers failed to settle');
  };
  A.flush = function () { A.runTimers(ms=>ms < 1000); };
  A.click = function (act, id) { var a = { 'data-act': act }; if (id !== undefined) a['data-id'] = String(id); A.els.view.handlers.click({ target: btn(a) }); };
  A.tab = function (t) { A.els.tabs.handlers.click({ target: btn({ 'data-tab': t }) }); };
  A.html = function () { return A.els.view.innerHTML; };
  A.text = function () { return A.html().replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
  A.st = function () { return JSON.parse(A.state); };
  A.field = function (id, v) { A.els[id] = el(id); A.els[id].value = v; };
  ctx.__lumenBoot('T'); A.flush();
  return A;
}
var n = 0;
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A && process.env.DBG) console.error('     ' + A.text().slice(0, +process.env.DBG)); process.exit(1); } }
function pad(x) { return (x < 10 ? '0' : '') + x; }
var now = new Date(), day = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
function fresh() { return LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); }

async function run() {
  const turn=()=>new Promise(resolve=>setImmediate(resolve));
  const fs0=fresh(); fs0.days[day]={steps:777};
  const folder=app(fs0,{folder:'Test export'});
  folder.click('units'); folder.flush(); // an ordinary saved change should queue an export
  check('an ordinary change schedules a folder export', [...folder.delayed.values()].some(v=>v.ms===8000),folder);
  folder.tab('data'); folder.click('xset','export'); folder.click('exauto'); folder.flush();
  folder.runTimers(ms=>ms<=8000);
  check('turning off folder autosave prevents a queued write', !folder.exports?.length,folder);
  folder.click('exfolder');
  check('a manual export still works when automatic exports are off', folder.exports?.length===1 && !folder.exports[0].auto,folder);
  folder.ctx.__lumenCb(folder.exports[0].cb,{ok:true,files:7,folder:'Test export'}); await turn(); folder.flush();
  folder.click('exauto'); folder.flush();
  folder.click('units'); folder.flush();
  folder.runTimers(ms=>ms<=8000);
  check('automatic folder exports resume when turned back on', folder.exports?.some(x=>x.auto===true),folder);

  const hc=app(fresh(),{hc:true}); const first=hc.readId;
  check('Health Connect reads on open when enabled', !!first,hc);
  hc.tab('data'); hc.click('xset','hc'); hc.click('xhcauto'); hc.flush();
  hc.ctx.__lumenCb(first,{ok:true,steps:{[day]:{'phone':[8123,2]}}}); await turn(); hc.flush();
  check('turning off auto logging discards unread Health Connect results', hc.st().hcAuto===false && !hc.st().days[day]?.steps,hc);
  hc.click('xhcauto'); hc.flush();
  check('re-enabling begins a fresh Health Connect read', hc.readId!==first,hc);
  hc.ctx.__lumenCb(hc.readId,{ok:true,steps:{[day]:{'phone':[9123,2]}}}); await turn(); hc.flush();
  check('after re-enabling, steps are logged again', hc.st().days[day]?.steps===9123,hc);

  const old=fresh(); old.days[day]={steps:777};
  const candidate=fresh(); candidate.days[day]={steps:999};
  const restore=app(old,{confirm:false});
  restore.click('restore'); restore.ctx.__lumenCb(restore.backupId,{ok:true,text:JSON.stringify({lumenBackup:1,state:candidate})}); await turn(); restore.flush();
  check('canceling a valid restore leaves existing data intact', restore.st().days[day]?.steps===777,restore);
  console.log(n + ' background sync and restore checks run');
}
run().catch(e=>{ console.error(e); process.exitCode=1; });

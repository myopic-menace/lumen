// Check the first barcode scan and both offline fallbacks through the Log screen.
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
function app(state, online, actions) {
  var A = { els: {}, saves: 0, raw: 0, state: state ? JSON.stringify(state) : '', timers: [], actions: actions || [] };
  ['view', 'tabs', 'toast', 'filein', 'app'].forEach(function (id) { A.els[id] = el(id); });
  A.els.view.querySelectorAll = function () { return []; };
  var doc = { getElementById: function (id) { return A.els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); },
    addEventListener: function () {}, visibilityState: 'visible' };
  var bridge = { call: function (tok, m, json) {
    var a = JSON.parse(json);
    switch (m) {
      case 'openBackup': A.backupId=a.cb; return '{"pending":true}';
      case 'githubPush': A.pushes=(A.pushes||[]).concat([a]); return '{"pending":true}';
      case 'hcRead': A.readId=a.cb; return '{"pending":true}';
      case 'getState': return JSON.stringify({ state: A.state });
      case 'saveState': A.state = a.state; A.saves++; return '{"ok":true}';
      case 'ringStatus': return JSON.stringify({ paired: false, pendingPair: false, keySaved: false, busy: false });
      case 'githubGet': return JSON.stringify({ net: !!online, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: !!online, folder: '', habitsFolder: '' });
      case 'hcStatus': return JSON.stringify({ available: !!online, granted:['READ_STEPS'] });
      case 'foodGet': return JSON.stringify({ net: !!A.foodNet });
      case 'foodLookup': A.lookup={id:a.cb,code:a.code}; return '{"pending":true}';
      case 'foodSearch': A.search={id:a.cb,q:a.q}; return '{"pending":true}';
      case 'takeActions': return JSON.stringify({ items: A.actions });
      case 'ackActions':
        if (A.rejectAck) return '{"ok":false}';
        A.actions = A.actions.filter(x => !a.ids.includes(x.actionId)); return '{"ok":true}';
      default: return null;
    }
  }, saveState: function (tok, s) { if (A.reject && A.reject(s)) return '{"ok":false}'; A.state = s; A.saves++; A.raw++; return '{"ok":true}'; } };
  var ctx = { window: null, document: doc, LumenNative: bridge, requestAnimationFrame: function (f) { A.timers.push(f); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) A.timers.push(f); return 1; }, clearTimeout: function () {},
    setInterval: function () { return 1; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {},
    URL: { createObjectURL: function () { return ''; } }, fetch: function () { return Promise.resolve({ ok: false, text: function () { return Promise.resolve(''); } }); } };
  ctx.window = ctx; ctx.addEventListener = function () {};
  vm.createContext(ctx);
  FILES.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
  A.ctx = ctx;
  A.flush = function () { for (var i = 0; i < 20 && A.timers.length; i++) A.timers.splice(0).forEach(function (f) { f(); }); };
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
function ago(k) { return HB.addDays(day, -k); }
function fresh() { return LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); }

async function coldBarcodeAndOfflineFood() {
  const code='0123456789012';
  async function scan(A) {
    A.ctx.ZXing = {
      DecodeHintType:{}, BarcodeFormat:{}, BrowserMultiFormatReader:function () {
        this.reset=()=>{};
        this.decodeFromVideoDevice=(_device,_view,decoded)=>{
          decoded({getText:()=>code}); return Promise.resolve();
        };
      }
    };
    A.tab('log'); A.click('fopen','food'); A.click('xscan');
    await new Promise(resolve=>setImmediate(resolve)); A.flush();
  }
  const B=app(fresh()); B.foodNet=true;
  await scan(B);
  check('first barcode scan after launch uses the saved online preference', B.lookup?.code===code,B);
  B.ctx.__lumenCb(B.lookup.id,{ok:false,error:'Network unavailable'});
  await new Promise(resolve=>setImmediate(resolve)); B.flush();
  check('failed barcode lookup leaves a manual form with the scanned barcode', /id="lf-name"/.test(B.html()) && B.text().includes(code),B);
  B.field('lf-name','Fictional crackers');
  B.click('lsave'); B.flush();
  check('food can be logged offline with no calories invented and its barcode kept',
    B.st().log.some(e=>e.type==='food'&&e.name==='Fictional crackers'&&e.barcode===code&&e.kcal===undefined),B);

  const F=app(fresh()); F.foodNet=true; await scan(F);
  F.ctx.__lumenCb(F.lookup.id,{ok:true,found:true,name:'Fictional cereal',qty:40,unit:'g',kcal:155});
  await new Promise(resolve=>setImmediate(resolve)); F.flush();
  check('a successful first lookup opens the matched food with its nutrition',
    /Fictional cereal/.test(F.text()) && /155/.test(F.text()) && /Open Food Facts/.test(F.text()),F);

  const C=app(fresh()); await scan(C);
  check('a disabled online lookup sends nothing and opens the manual form',
    !C.lookup && /id="lf-name"/.test(C.html()) && C.text().includes(code),C);
  const D=app(B.st()); D.foodNet=true; await scan(D);
  check('a known barcode works without contacting the database',
    !D.lookup && D.text().includes('Fictional crackers'),D);

  const E=app(fresh()); E.foodNet=true;
  E.tab('log'); E.click('fopen','food'); E.field('lf-q','Fictional pilaf'); E.click('xfsearch');
  check('typed food can be entered manually while online results are pending',
    E.search?.q==='Fictional pilaf' && /Type it in myself/.test(E.text()),E);
  E.ctx.__lumenCb(E.search.id,{ok:false,error:'Network unavailable'});
  await new Promise(resolve=>setImmediate(resolve)); E.flush();
  E.click('xfmanual'); E.flush();
  check('failed text search carries the typed food into the manual form',
    /id="lf-name"[^>]*value="Fictional pilaf"/.test(E.html()),E);
}
coldBarcodeAndOfflineFood().then(()=>console.log(n+' food logging checks run')).catch(e=>{ console.error(e); process.exitCode=1; });

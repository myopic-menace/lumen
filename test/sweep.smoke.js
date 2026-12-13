/* Checks from the 0.13.1 whole-app sweep: odd first-run states, Today on a day with no ring data, the entry index, deferred saves. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var HB = require('../assets/web/js/habits.js');
var P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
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

// 1. Today with steps from the phone and nothing from the ring.
var S = fresh(); S.days[day] = { src: 'hc', steps: 500, stepsSrc: 'hc' };
var A = app(S);
check('a day that only has phone steps opens Today without an error', /data-act/.test(A.html()) && !/undefined|NaN/.test(A.text()), A);
['log', 'habits', 'trends', 'today'].forEach(function (t) { A.tab(t); A.flush(); check('and the ' + t + ' tab opens', A.html().length > 200 && !/undefined|NaN/.test(A.text()), A); });

// 2. Ring data that stops ten days ago: Today is still today.
S = { days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } };
P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(ago(10), 40)));
A = app(S);
var want = now.toLocaleDateString(undefined, { month: 'short' }) + ' ' + now.getDate();
check('Today shows today even when the newest ring day is older', A.text().indexOf(want) >= 0 && /newest day is/.test(A.text()), A);
check('and still offers the quick starts', /bquick/.test(A.html()), A);
A.click('prev'); A.flush();
check('the back arrow goes to the newest ring day', !/newest day is/.test(A.text()) && !/undefined|NaN/.test(A.text()), A);

// 3. Habits and food but no ring: Trends works, and days before a habit existed do not count against it.
S = fresh();
var read = LS.saveItem(S, 'habit', { name: 'Read', created: ago(9) });
for (var i = 0; i < 10; i++) { HB.tap(S, read.id, ago(i)); LS.add(S, 'food', { name: 'Oats', kcal: 300, meal: 'breakfast' }, { at: ago(i) + 'T08:00' }); }
A = app(S);
A.tab('trends'); A.flush();
check('Trends opens from logged days alone', /Habits/.test(A.text()) && /Food/.test(A.text()) && /300 kcal/.test(A.text()), A);
check('a habit done every day since it began reads 100%', /100% done/.test(A.text()) && !/habits done are up/.test(A.text()), A);
check('habitsFor marks days before the habit began', HB.habitsFor(S, ago(20), true)[0].began === false && HB.habitsFor(S, ago(3), true)[0].began === true);

// 4. The entry index follows every kind of change.
S = fresh();
var h = LS.saveItem(S, 'habit', { name: 'Stretch' });
HB.tap(S, h.id, day);
check('a tap shows in the values', HB.values(S, h.id)[day] === 1);
var e = LS.forDay(S, day).filter(function (x) { return x.type === 'habit'; })[0];
LS.remove(S, e.id);
check('a removed entry leaves the values and the day', !HB.values(S, h.id)[day] && LS.forDay(S, day).length === 0);
var f = LS.add(S, 'food', { name: 'Rice', kcal: 200, meal: 'lunch' }, { at: day + 'T12:00' });
LS.update(S, f.id, { at: ago(1) + 'T12:00' });
check('an entry moved to another day moves in the index', LS.forDay(S, day).length === 0 && LS.forDay(S, ago(1)).length === 1);
var other = fresh(); LS.add(other, 'food', { name: 'Soup', kcal: 150, meal: 'dinner' }, { at: day + 'T18:00' });
LS.merge(S, other);
check('a merge shows up at once', LS.forDay(S, day).length === 1);
var got = LS.forDay(S, day); got.push({});
check('callers cannot change the index by accident', LS.forDay(S, day).length === 1);
var err = ''; try { HB.tap(S, 'nope', day); } catch (x) { err = x.message; }
check('a tap on a deleted habit gives a plain message', /gone/.test(err));

// 5. Saves wait for the screen, then go through the direct call, and are never lost.
S = fresh(); var h2 = LS.saveItem(S, 'habit', { name: 'Read' });
A = app(S); A.tab('habits'); A.flush();
var before = A.saves;
A.click('htap', h2.id);
check('a tap draws before it writes', A.saves === before && /1 of 1 done/.test(A.text()), A);
A.flush();
check('and the write follows through the direct call', A.saves === before + 1 && A.raw > 0 && HB.values(A.st(), h2.id)[HB.today(A.st())] === 1);
// A widget tap queued while a save is waiting is applied, not overwritten.
A.click('htap', h2.id);
A.actions.push({ actionId: 'obsolete', type: 'todoAdd', name: 'x' });
A.flush();
check('nothing queued by the widget is left behind by a save', A.actions.length === 0);

// Widget actions are retained on failure and must survive a crash after saving but before ack.
var Q = app(fresh()); var qh = LS.saveItem(S = Q.st(), 'habit', { name: 'Queue test' });
Q = app(S);
var qa = {actionId:'retry-one',type:'habitTap',id:qh.id,day:HB.today(S),ts:Date.now()};
Q.actions.push(qa); Q.reject = () => true;
Q.ctx.Lumen.resume(); Q.flush();
check('failed state save keeps the widget action', Q.actions.length === 1 && !HB.values(Q.st(),qh.id)[qa.day], Q);
Q.reject = null; Q.rejectAck = true; Q.ctx.Lumen.resume(); Q.flush();
check('save writes one tap and a receipt before acknowledgement', Q.actions.length === 1 && HB.values(Q.st(),qh.id)[qa.day] === 1 && Q.st().widgetApplied.includes(qa.actionId), Q);
var cold = app(Q.st(), false, Q.actions.slice());
check('cold replay acknowledges the saved receipt without toggling twice', cold.actions.length === 0 && HB.values(cold.st(),qh.id)[qa.day] === 1, cold);

// 6. A to-do with a time but no date is due today, so its reminder can fire.
A.click('hseg', 'todos'); A.flush(); A.click('tnew'); A.flush();
A.field('tf-name', 'Call back'); A.field('tf-time', '17:30'); A.field('tf-due', ''); A.field('tf-notes', ''); A.field('tf-list', ''); A.field('tf-repeat', 'none'); A.field('tf-every', ''); A.field('tf-mdays', ''); A.field('tf-subs', '');
A.click('tsave'); A.flush();
var td = A.st().items.todo.filter(function (x) { return x.name === 'Call back'; })[0];
check('a timed to-do with no date is due today and reminds', td && td.due === HB.today(A.st()) && td.remind === true && td.time === 17 * 60 + 30, A);

// 7. Sample data keeps everything else.
S = fresh(); S.settings = S.settings || {}; S.settings.diceNudge = 30; LS.saveItem(S, 'habit', { name: 'Keep me' });
A = app(S); A.click('sample'); A.flush();
check('loading sample data keeps habits and settings', A.st().items.habit.length === 1 && A.st().settings.diceNudge === 30 && Object.keys(A.st().days).length > 30, A);

// 8. Friendly words when a habit form is wrong.
err = ''; try { LS.saveItem(fresh(), 'habit', { name: 'X', perWeek: 9 }); } catch (x) { err = x.message; }
check('a bad number names the field in plain words', /days a week/.test(err) && !/perWeek/.test(err));

// 9. Reminder times come from time pickers, one row each (0.17).
A = app(fresh()); A.tab('habits'); A.flush(); A.click('hnew'); A.flush();
A.click('hremadd'); A.click('hremadd'); A.click('hremadd'); A.flush();
A.field('hf-name', 'Vitamins'); A.field('hf-rem0', '20:00'); A.field('hf-rem1', '07:15'); A.field('hf-rem2', '13:05');
A.click('hsave'); A.flush();
var vit = A.st().items.habit.filter(function (x) { return x.name === 'Vitamins'; })[0];
check('three reminder pickers save three sorted times', vit && JSON.stringify(vit.remind.slice().sort(function (a, b) { return a - b; })) === JSON.stringify([435, 785, 1200]), A);
A.click('hnew'); A.flush(); A.click('hremadd'); A.click('hremadd'); A.click('hremdel', '0'); A.flush(); A.field('hf-name', 'Floss'); A.field('hf-rem0', '');
A.click('hsave'); A.flush();
var fl = A.st().items.habit.filter(function (x) { return x.name === 'Floss'; })[0];
check('a reminder row left empty is not saved as a reminder', fl && (!fl.remind || !fl.remind.length), A);

// 10. Daily tags from Log: saved for the day the Log shows, listed readably, editable, and compared on Trends.
A = app(fresh()); A.tab('log'); A.flush(); A.click('ltag'); A.flush();
check('Add tag opens from Log', /Add tag/.test(A.text()) && /tag-name/.test(A.html()), A);
A.field('tag-name', '  Evening   walk '); A.click('ltagset', 'yes'); A.flush();
var tg = A.st().log.filter(function (e) { return e.type === 'dailyTag' && !e.del; });
check('a tag is saved once, tidied, on the calendar day', tg.length === 1 && tg[0].name === 'Evening walk' && tg[0].status === 'yes' && tg[0].day === day, A);
check('the Log lists it in words', /Evening walk/.test(A.text()) && /happened/.test(A.text()) && !/undefined|NaN/.test(A.text()), A);
A.click('ledit', tg[0].id); A.flush(); A.field('tag-name', 'Evening walk'); A.click('ltagset', 'no'); A.flush();
tg = A.st().log.filter(function (e) { return e.type === 'dailyTag' && !e.del; });
check('editing a tag changes its answer instead of adding another', tg.length === 1 && tg[0].status === 'no', A);
A.tab('trends'); A.flush();
check('Trends still opens with tags logged', A.html().length > 200 && !/undefined|NaN/.test(A.text()), A);

S=fresh();
S.days[day]={total:25200,tempDev:0};
LS.add(S,'food',{name:'Soup',protein:20},{at:day+'T11:00'});
A=app(S);
check('no recharge claim on sparse data',!/Fully recharged|good day to push/.test(A.text()),A);
A.tab('trends'); A.click('plan-open');
check('goal editor is reachable',A.html().includes('goal-sleep'),A);
for (const [k,v] of Object.entries({sleep:8.5,steps:9000,cal:420,protein:100})) A.field('goal-'+k,v);
A.click('plan-save'); A.flush();
check('plan saved with date',A.st().plans[day].sleep===8.5,A);
A.tab('log'); A.click('food-complete'); A.flush();
check('food confirmation persists',A.st().foodComplete[day],A);
A.click('night-tag');
check('last night uses previous date',A.text().includes('night ending Today'),A);
A.tab('log'); A.click('measure-open');
check('health presets render',A.text().includes('ApoB'),A);
A.field('lf-name',''); A.field('lf-unit',''); A.click('measure-pick',8);
check('measurement fills units',A.els['lf-unit'].value==='mg/dL',A);
A.tab('trends'); A.click('vmoves');
check('passive comparisons',/comparable|observed/.test(A.text()) && !/undefined|NaN/.test(A.text()),A);

// Standalone soreness and notes should not force unrelated ratings.
var F=app(fresh()); F.tab('log'); F.click('fopen','checkin');
F.click('fcisore','3'); F.click('fcisave'); F.flush();
check('soreness-only check-in saves',LS.forDay(F.st(),day).some(e=>e.type==='mood' && e.sore===3),F);
F.click('fopen','checkin'); F.click('fcinote'); F.field('ci-note','Felt better after lunch'); F.click('fcisave'); F.flush();
check('note-only check-in saves',LS.forDay(F.st(),day).some(e=>e.type==='mood' && e.note==='Felt better after lunch'),F);

// One action that adds a saved meal must undo that entire action, not just its last ingredient.
var mealState=fresh();
var mf1=LS.saveItem(mealState,'food',{name:'Oats',qty:1,unit:'serving',kcal:200});
var mf2=LS.saveItem(mealState,'food',{name:'Yogurt',qty:1,unit:'serving',kcal:100});
var mc=LS.saveCombo(mealState,'Usual breakfast',[mf1.id,mf2.id]);
var M=app(mealState); M.tab('log'); M.click('fopen','food'); M.click('lcombo',mc.id); M.flush();
check('one tap adds both meal items',LS.forDay(M.st(),day).filter(e=>e.type==='food').length===2,M);
M.click('ffundo'); M.flush();
check('undo last removes the whole meal',LS.forDay(M.st(),day).filter(e=>e.type==='food').length===0,M);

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
async function backupAndSync() {
  const old=fresh(), candidate=fresh();
  old.days[day]={steps:1};
  candidate.days[day]={steps:500}; candidate.ghAuto=true; candidate.exportAuto=true;
  const B=app(old);
  async function restore() {
    B.click('restore');
    B.ctx.__lumenCb(B.backupId,{ok:true,text:JSON.stringify({lumenBackup:1,state:candidate})});
    await new Promise(resolve=>setImmediate(resolve)); B.flush();
  }
  B.reject=s=>JSON.parse(s).days[day]?.steps===500;
  await restore();
  check('failed restore keeps old data',B.st().days[day].steps===1 && !/Backup restored/.test(B.els.toast.textContent),B);
  B.reject=null; await restore();
  check('confirmed restore pauses automatic exports',B.st().days[day].steps===500 && !B.st().ghAuto && !B.st().exportAuto,B);
  B.click('restore-undo'); B.flush();
  check('restore can be undone',B.st().days[day].steps===1,B);
  const C=app({...fresh(),ghAuto:true},true);
  check('no export before pending import',!!C.readId && !C.pushes,C);
  C.ctx.__lumenCb(C.readId,{ok:true,steps:{[day]:{'phone':[8123,2]}}});
  await new Promise(resolve=>setImmediate(resolve)); C.flush();
  check('first push contains latest steps',C.pushes?.length===1 && C.pushes[0].files[0].text.includes('8123'),C);
  C.ctx.__lumenCb(C.pushes[0].cb,{ok:true});
  await new Promise(resolve=>setImmediate(resolve)); C.flush();
  check('daily export lock set after success',C.st().ghLast===day,C);
  console.log(n + ' sweep checks run');
}
coldBarcodeAndOfflineFood().then(backupAndSync).catch(e=>{console.error(e);process.exitCode=1;});

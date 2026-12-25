/* Checks from the 0.13.1 whole-app sweep: odd first-run states, Today on a day with no ring data, the entry index, deferred saves. */
'use strict';
require('./noon.js');
var fs = require('fs'), path = require('path'), vm = require('vm');
var LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var HB = require('../assets/web/js/habits.js');
var P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
var FILES = require('./scripts.js');
function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
// One running copy of the app over a saved state. Timers are held so a test can see what happens before and after they fire.
function app(state, online, actions, storage, fault, opts = {}) {
  var A = { els: {}, saves: 0, raw: 0, state: state ? JSON.stringify(state) : '', timers: [], actions: actions || [] };
  ['view', 'tabs', 'toast', 'filein', 'app'].forEach(function (id) { A.els[id] = el(id); });
  A.els.view.querySelectorAll = function () { return []; };
  var doc = { getElementById: function (id) { return A.els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); },
    addEventListener: function (name, fn) { if (name === 'visibilitychange') A.visibility = fn; }, visibilityState: 'visible' };
  A.background = function () { doc.hidden = true; if (A.visibility) A.visibility(); };
  var bridge = { call: function (tok, m, json) {
    var a = JSON.parse(json);
    switch (m) {
      case 'saveBackup': A.exportedBackup=a.text; return '{"pending":true}';
      case 'exportFolder': A.exports=(A.exports||[]).concat([a]); return '{"pending":true}';
      case 'openBackup': A.backupId=a.cb; return '{"pending":true}';
      case 'githubPush': A.pushes=(A.pushes||[]).concat([a]); return '{"pending":true}';
      case 'hcWriteAll': (A.writes ||= []).push(a); return '{"pending":true}';
      case 'hcRead': A.readId=a.cb; return '{"pending":true}';
      case 'getState':
        if (fault && fault.active) {
          if (fault.throwRead) throw new Error('unavailable');
          return JSON.stringify(fault.reply);
        }
        return JSON.stringify(A.state ? {state:A.state} : {missing:true});
      case 'preserveState':
        if (A.rejectCopy) return '{"ok":false}';
        A.preserved = A.state; return '{"ok":true}';
      case 'saveState': if (fault) fault.active=false; A.state = a.state; A.saves++; return '{"ok":true}';
      case 'ringStatus': return JSON.stringify({ paired: false, pendingPair: false, keySaved: false, busy: false });
      case 'githubGet': return JSON.stringify({ net: !!online, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: !!online, folder: opts.folder || '' });
      case 'hcStatus': return JSON.stringify({ available: !!online, granted:['READ_STEPS'] });
      case 'foodGet': return JSON.stringify({ net: !!opts.foodNet });
      case 'foodLookup': A.lookup={id:a.cb,code:a.code}; return '{"pending":true}';
      case 'takeActions': return JSON.stringify({ items: A.actions });
      case 'ackActions':
        if (A.rejectAck) return '{"ok":false}';
        A.actions = A.actions.filter(x => !a.ids.includes(x.actionId)); return '{"ok":true}';
      default: return null;
    }
  }, saveState: function (tok, s) { if (A.reject && A.reject(s)) return '{"ok":false}'; A.state = s; A.saves++; A.raw++; return '{"ok":true}'; } };
  var ctx = { window: null, document: doc, LumenNative: bridge, requestAnimationFrame: function (f) { A.timers.push(f); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) A.timers.push(f); return 1; }, clearTimeout: function () {},
    setInterval: function () { return 1; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: opts.Date || Date, confirm: function () { return true; }, Blob: function () {},
    URL: { createObjectURL: function () { return ''; } }, fetch: function () { return Promise.resolve({ ok: false, text: function () { return Promise.resolve(''); } }); } };
  if (storage) ctx.localStorage=storage;
  ctx.window = ctx; ctx.addEventListener = function (name, fn) { if (name === 'pagehide') A.hide = fn; };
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
// A 00:30 reminder is still part of the evening before. Run with Denver wall times.
{
  const day = '2026-12-21', tomorrow = '2026-12-22';
  const state = fresh(), it = LS.saveItem(state, 'food', { name:'Shake', kcal:400 });
  state.foodDay = { mode:'times', routines:[{ name:'Shake', food:it.id, id:'shake', times:['00:30','23:00','03:00'], remind:true }] };
  const food = require('../assets/web/js/foodday.js');
  const list = food.slots(state, day, [], tomorrow+'T00:30');
  check('overnight food stays due and sorts last', list.map(x=>x.time).join() === '03:00,23:00,00:30' && list[2].state === 'due');
  const dueAt = t => food.next(food.slots(state, day, [{type:'food',slot:'shake@23:00'}], t));
  check('Today sees a shake due across midnight, and not before its time (0.113.1)', dueAt(tomorrow+'T00:30')?.time === '00:30' && dueAt(day+'T23:45') === null);
  for (const [start, time, date] of [[180,'00:00',tomorrow],[180,'02:59',tomorrow],[180,'03:00',day],[180,'23:59',day],[0,'00:30',day],[300,'04:00',tomorrow]]) {
    const s = {plan:{dayStart:start},foodDay:{mode:'times',routines:[{id:'r',name:'Shake',times:[time],remind:true}]}};
    const r = food.reminders(s, +new Date(day+'T00:00')-1, 1, ()=>[], day)[0];
    check('food clock '+time+' with cutoff '+start, LS.localStamp(new Date(r.at)) === date+'T'+time && r.key.split(':')[2] === day);
  }
  for (const [evening,morning] of [['2026-03-07','2026-03-08'],['2026-10-31','2026-11-01']]) {
    const times = food.reminders(state,+new Date(evening+'T23:45'),1,()=>[],evening);
    check('overnight wall clock on '+morning, times.length===1 && LS.localStamp(new Date(times[0].at))===morning+'T00:30');
  }
  const at = +new Date(tomorrow+'T00:30');
  const clock = class extends Date { constructor(...args) { super(...(args.length ? args : [at])); } static now() { return at; } };
  const a = app(state,false,[],null,null,{Date:clock});
  a.click('lztick','shake@00:30'); a.flush();
  check('first tap counts once on the correct day', LS.summary(a.st(),day).kcal === 400);
  a.click('lztick','shake@00:30'); a.flush();
  check('second tap undoes the shake', !a.st().log.some(e=>!e.del && e.slot));
  const tap = {type:'foodTake',id:'shake',slot:'0030',ts:at,day,actionId:'new'};
  const b = app(state,false,[{...tap,day:tomorrow,actionId:'legacy'},tap]);
  const rows = b.st().log.filter(e=>e.slot);
  check('old and new notification keys log one shake at its actual time', rows.length===1 && rows[0].at===tomorrow+'T00:30' && rows[0].day===day);
  check('completed overnight slot stays quiet', !food.reminders(b.st(),at-1000,1,d=>LS.forDay(b.st(),d),day).length);
  food.setSkip(state,day,'shake@00:30',true);
  check('skipped overnight slot stays quiet', !food.reminders(state,at-1000,1,()=>[],day).length);
}
{
  const seed = fresh();
  LS.add(seed,'water',{ml:200},{at:day+'T12:00'});
  const queued = {actionId:'before-delete',type:'water',day,ts:Date.now(),ml:330};
  const unavailable = app(seed);
  unavailable.actions = null;
  unavailable.click('wipe'); unavailable.flush();
  check('unreadable action queue blocks reset', unavailable.st().log.length===1 && /could not delete/i.test(unavailable.els.toast.textContent));
  const a = app(seed);
  a.reject = () => true;
  a.actions.push(queued);
  a.click('wipe'); a.flush();
  check('failed reset preserves the original and the queue', a.st().log.length===1 && a.actions.length===1 && /could not/i.test(a.els.toast.textContent));
  check('failed storage write never reports success', /could not delete/i.test(a.els.toast.textContent));
  a.reject = null;
  a.click('wipe'); a.flush();
  check('confirmed reset discards older taps', !a.st().log.length && !a.actions.length);
  const b = app(seed);
  b.rejectAck = true; b.actions.push(queued);
  b.click('wipe'); b.flush();
  check('failed acknowledgement leaves a durable receipt', !b.st().log.length && b.actions.length===1 && b.st().widgetApplied.includes(queued.actionId));
  const c = app(b.st(),false,[queued,{...queued,actionId:'after-delete',ml:125}]);
  check('restart ignores old receipt but accepts a new tap', c.st().log.length===1 && c.st().log[0].ml===125 && !c.actions.length);
}


// Daily screens use real entries and preserve unknown states.
{
  const data=fresh();
  const food=LS.saveItem(data,'food',{name:'Usual lunch',qty:1,kcal:250});
  const habit=LS.saveItem(data,'habit',{name:'Walk outside'});
  const morning=LS.saveItem(data,'supplement',{name:'Example morning',tod:'morning'});
  LS.saveItem(data,'supplement',{name:'Second morning',tod:'morning'});
  const t=app(data);
  t.tab('log'); t.click('lmealadd','lunch'); t.click('ffedit'); t.click('ffstar',food.id); t.flush();
  check('editing a favorite never logs lunch',t.st().items.food[0].fav && !t.st().log.length,t);
  t.click('ffedit'); t.click('fback'); t.click('fopen','supp');
  check('unlogged doses are pending',/0 of 2 taken/.test(t.text()),t);
  t.click('fsuppskip',morning.id+'|morning'); t.click('fsuppall','morning'); t.flush();
  check('group completion leaves skipped doses alone',/1 of 2 taken/.test(t.text()) && t.st().log.filter(e=>!e.del && e.skipped).length===1,t);
  t.tab('habits');
  check('a habit has a direct action',t.html().includes('data-act="htap" data-id="'+habit.id+'"'),t);
  t.click('htap',habit.id); t.flush();
  check('completed habits remain reachable',/Done · 1/.test(t.text()),t);
  const h=fresh();
  for (let i=0;i<14;i++) if (i!==2) h.days[ago(i)]={total:(i<7?8:7)*3600,sleepSource:'ring'};
  const u=app(h); u.tab('trends'); u.click('vweek','total');
  // The missing night is two days ago, so its weekday depends on today (this said Thursday and failed on other days).
  const gone=new Date(ago(2)+'T12:00'), wdLong=gone.toLocaleDateString('en-US',{weekday:'long'}), wdShort=gone.toLocaleDateString('en-US',{weekday:'short'});
  check('seven night chart preserves a missing night',/wkb-plot/.test(u.html()) && new RegExp(wdLong+' no reading').test(u.html()) && new RegExp(wdShort+' –').test(u.text()) && !/NaN|undefined/.test(u.text()),u);
}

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
check('Today shows today even when the newest ring day is older', A.text().indexOf(want) >= 0 && /The newest night is/.test(A.text()), A);
check('and its scores are dashes, not an older night\'s numbers or zeros', (A.html().match(/<b class="sk-num none">–<\/b>/g) || []).length === 2 && /class="sk-hero sk-on-art none"/.test(A.html()) && !/sk-gnum/.test(A.html()) && /No night yet today/.test(A.text()) && /Newest night on this phone/.test(A.text()), A);
check('and Breathe is no longer on Today', !/data-act="bquick" data-id="breathe"/.test(A.html()) && !/Day details/.test(A.text()), A);
A.click('prev'); A.flush();
check('the back arrow goes to the newest ring day', !/newest night is/.test(A.text()) && /Back to today/.test(A.text()) && !/undefined|NaN/.test(A.text()), A);

// 3. Habits and food but no ring: Trends works, and days before a habit existed do not count against it.
S = fresh();
var read = LS.saveItem(S, 'habit', { name: 'Read', created: ago(9) });
for (var i = 0; i < 10; i++) { HB.tap(S, read.id, ago(i)); LS.add(S, 'food', { name: 'Oats', kcal: 300, meal: 'breakfast' }, { at: ago(i) + 'T08:00' }); }
A = app(S);
A.tab('trends'); A.click('vtab','metrics'); A.flush(); A.click('vall'); A.click('vgrp', 'food'); A.click('vgrp', 'habits');
check('Trends opens from logged days alone', /Mood and habits/.test(A.text()) && /Food/.test(A.text()) && /300 kcal/.test(A.text()), A);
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
check('a tap draws before it writes', A.saves === before && /1 of 1 habit done/.test(A.text()), A);
A.flush();
check('and the write follows through the direct call', A.saves === before + 1 && A.raw > 0 && HB.values(A.st(), h2.id)[HB.today(A.st())] === 1);
// A storage failure must not turn a deferred write into a clean state.
for (const event of ['resume','pagehide']) {
  const B = app(S);
  B.tab('habits'); B.flush();
  const count = B.saves;
  B.reject = () => true;
  B.click('htap', h2.id); B.flush();
  check('failed deferred save keeps last durable state', B.saves === count && !HB.values(B.st(), h2.id)[HB.today(S)], B);
  B.reject = null;
  if (event === 'resume') B.ctx.Lumen.resume(); else B.hide();
  B.flush();
  check(event + ' retries a failed deferred write without another edit', B.saves === count + 1 && HB.values(B.st(),h2.id)[HB.today(S)] === 1, B);
  B.hide(); B.flush();
  check('a successful retry clears pending work', B.saves === count + 1, B);
}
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
A.click('tnew'); A.flush();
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

{
  const state=fresh();
  state.tagUsuals=['Earplugs'];
  const t=app(state);
  t.tab('log'); t.click('ltag'); t.click('ltagpick','Earplugs'); t.flush();
  check('a shortcut does not set recurrence', /data-id="unspecified" aria-pressed="true"/.test(t.html()),t);
  t.click('ltagrule','recurring'); t.flush();
  check('a recurring preference creates no log entry', /Assumed yes/.test(t.text()) && !t.st().log.length,t);
  t.click('ltagexception','Earplugs'); t.flush();
  check('one skip overrides the preference', t.st().log.some(e=>e.status==='no' && !e.del),t);
  t.click('ltagexception','Earplugs'); t.flush();
  check('undo restores the assumption without an entry', !t.st().log.some(e=>!e.del) && /Assumed yes/.test(t.text()),t);
  const s=t.st(), store=t.ctx.LumenStore, op=t.ctx.LumenOptimize;
  store.setTagRule(s,'Hot bath','occasional',day);
  const row=d=>op.collect(s,d,()=>({}));
  const old=row(t.ctx.LumenScore.addDays(day,-1));
  check('preferences never fill earlier days', old.factors['Tag · earplugs']===undefined,t);
  const now=row(day);
  check('both assumption directions retain provenance', now.factors['Tag · earplugs']===1 && now.factors['Tag · hot bath']===0 && now.assumedTags.length===2,t);
  store.setDayTag(s,'Hot bath','yes',day,day+'T12:00');
  check('explicit yes overrides occasional',row(day).factors['Tag · hot bath']===1 && row(day).assumedTags.length===1,t);
  store.setTagRule(s,'EARPLUGS','unspecified',day);
  check('unspecified removes inference',row(day).factors['Tag · earplugs']===undefined,t);
  const m=app(fresh()); m.tab('log'); m.click('fopen','move'); m.click('fmminutes','15'); m.flush();
  check('changing a duration never starts the timer',m.st().movementFavorites[0].min===15 && !m.st().workout,m);
  m.click('fmedit'); m.click('fmfirst',1); m.click('fmedit'); m.click('fmfavorite',0); m.flush();
  check('favorite starts the chosen timed activity',m.st().workout?.activity==='StairMaster' && m.st().workout.goalMin===15,m);
}

// 10. Daily tags from Log: saved for the day the Log shows, listed readably, editable, and compared on Trends.
A = app(fresh()); A.tab('log'); A.flush(); A.click('ltag'); A.flush();
check('Add tag opens from Log', /Add tag/.test(A.text()) && /tag-name/.test(A.html()), A);
A.field('tag-name', '  Evening   walk '); A.click('ltagset', 'yes'); A.flush(); A.click('ltagback'); A.flush();
var tg = A.st().log.filter(function (e) { return e.type === 'dailyTag' && !e.del; });
check('a tag is saved once, tidied, on the calendar day', tg.length === 1 && tg[0].name === 'Evening walk' && tg[0].status === 'yes' && tg[0].day === day, A);
check('the Log lists it', /Evening walk/.test(A.text()) && !/Didn’t happen/.test(A.text()) && !/undefined|NaN/.test(A.text()), A);
A.click('ledit', tg[0].id); A.flush(); A.field('tag-name', 'Evening walk'); A.click('ltagset', 'no'); A.flush(); A.click('ltagback'); A.flush();
tg = A.st().log.filter(function (e) { return e.type === 'dailyTag' && !e.del; });
check('editing a tag changes its answer instead of adding another', tg.length === 1 && tg[0].status === 'no', A);
A.tab('trends'); A.flush(); A.click('vgrp', 'food');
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
A.click('llopen','tools'); A.click('llpage','night-tag');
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

// End-of-day review. Use the active day, including when the suite runs before 03:00.
{
  const reviewState=fresh(), d=HB.today(reviewState);
  reviewState.tagUsuals=['Earplugs','Weighted blanket','Blackout curtains'];
  reviewState.days[day]={steps:9500,activeCal:450};
  LS.add(reviewState,'food',{name:'Rice',meal:'dinner',protein:4},{at:d+'T18:00'});
  LS.add(reviewState,'caffeine',{mg:70},{at:d+'T10:30'});
  LS.add(reviewState,'cardio',{activity:'Walk',min:30},{at:d+'T16:00'});
  LS.setDayTag(reviewState,'Earplugs','no',d,d+'T19:00');
  // Today's day row offers the evening review only from noon, so run this at 8 PM on the review day.
  class Evening extends Date {
    static now() { return new Date(d+'T20:00').getTime(); }
    constructor(...args) { super(...(args.length ? args : [Evening.now()])); }
  }
  const B=app(reviewState,false,[],null,null,{Date:Evening});
  const open=()=>B.click('qstart','evening');
  const finish=()=>{ B.click('qnext'); B.flush(); };
  const reviewLogs=()=>B.st().log.filter(e=>!e.del && e.src==='review');
  open();
  check('one screen shows logged events without assuming bedtime',/Finish day/.test(B.text()) && /Caffeine 70 mg/.test(B.text()) && /Movement logged/.test(B.text()) && !/1 of 5/.test(B.text()),B);
  B.click('qanswer','no:Weighted blanket');
  B.click('qusual');
  B.click('qdemand','4');
  B.field('q-line','Long day <home>');
  B.field('q-people','Sam, Sam');
  B.click('qcorrect');
  check('return link after correcting a log',/Return to evening review/.test(B.text()),B);
  open();
  check('review keeps text and safely displays it',B.html().includes('Long day &lt;home&gt;'),B);
  B.click('qcomplete');
  B.click('qclose'); B.flush(); B.tab('today');
  check('Later defers this review without writing answers',B.st().dismissedQuiz.evening===d && !B.st().quizDone?.evening && !reviewLogs().length && /Evening review\s*Resume/.test(B.text()),B);
  open();
  B.reject=raw=>JSON.parse(raw).quizDone?.evening===d;
  finish();
  check('failed storage write keeps draft available for retry', /Finish day/.test(B.text()) && !reviewLogs().length,B);
  B.reject=null; finish();
  const tags=Object.fromEntries(B.st().log.filter(e=>e.type==='dailyTag' && !e.del).map(e=>[e.name,e.status]));
  check('routine only fills unanswered tags and preserves two exceptions',tags.Earplugs==='no' && tags['Weighted blanket']==='no' && tags['Blackout curtains']==='yes' && !tags.Travel,B);
  check('one demand metric, one note and explicit food confirmation',B.st().foodComplete[d] && reviewLogs().length===2 && reviewLogs().find(e=>e.type==='metric').value===4 && reviewLogs().find(e=>e.type==='note').people.length===1,B);
  open(); B.field('q-line','Edited'); B.field('q-people',''); B.click('qdemand','2'); finish();
  check('editing review updates original records in place',reviewLogs().length===2 && reviewLogs().find(e=>e.type==='note').text==='Edited' && reviewLogs().find(e=>e.type==='metric').value===2,B);
  B.click('mmode','rest'); B.flush();
  check('rest keeps readings with a clear resume action',B.st().restDays[day] && B.st().days[day].steps===9500 && /Rest day/.test(B.text()) && (B.click('bsheet','move'), /Day mode: Rest day/.test(B.text())) && !/Next session/.test(B.text()),B);
  B.click('rest-toggle'); B.flush();
  check('resume restores regular goals',!B.st().restDays[day],B);
  B.click('qstart','morning'); B.click('qnext'); B.click('qpick','energy:3'); B.click('qnext'); B.click('qpick','stress:3'); B.click('qclear','stress'); B.click('qnext'); B.click('qpick','slept:4'); B.click('qquick'); B.flush();
  check('short morning saves both fields with mood unknown',B.st().log.some(e=>e.type==='mood' && e.energy===3 && e.sleepFeel===4 && e.score===undefined && e.stress===undefined),B);

  const away=fresh();
  away.away={from:d,to:d,tags:['Away','Earplugs'],mute:[]};
  away.tagUsuals=['Weighted blanket'];
  LS.saveItem(away,'supplement',{name:'Magnesium',doses:['morning','bedtime']});
  LS.add(away,'supplement',{name:'Magnesium',slot:'morning',skipped:true},{at:d+'T09:00'});
  LS.saveItem(away,'supplement',{name:'Paused item',paused:true});
  const C=app(away); C.click('qstart','evening');
  check('away uses the right routine and excludes skipped and paused slots',/Away tonight/.test(C.text()) && /Magnesium · Bedtime/.test(C.text()) && !/Paused item|Magnesium · Morning|Weighted blanket/.test(C.text()),C);
  C.click('qusual'); C.click('qnext'); C.flush();
  check('confirm away never copies home tags',C.st().log.some(e=>e.type==='dailyTag' && e.name==='Away') && !C.st().log.some(e=>e.name==='Weighted blanket'),C);
}

{
  const s=fresh(), d=HB.today(s);
  s.profile={people:['Jo','Sam'],pinnedPeople:['Sam']};
  const B=app(s);
  B.click('qstart','evening');
  check('pinned names are first and start unselected', B.html().indexOf('★ Sam')<B.html().indexOf('>Jo</button>') && /aria-pressed="false" data-act="qperson" data-id="Sam"/.test(B.html()),B);
  B.click('qperson','Sam'); B.click('qsocial','30'); B.click('qpinperson','Jo');
  B.click('qnext'); B.flush();
  const saved=LS.forDay(B.st(),d).find(x=>x.src==='review' && x.type==='note');
  check('pinning a friend does not mark them present',saved.people.join()==='Sam' && saved.socialMin===30 && B.st().profile.pinnedPeople.join()==='Sam,Jo',B);
  B.tab('trends'); B.click('vtab','targets');
  check('social time and attendance are separate in weekly trends',/People · last 7 days/.test(B.text()) && /30 min across 1 of 7/.test(B.text()),B);
}

// Every screen uses the same energy/stress axes. Neither implies mood.
{
  const s=fresh(), d=HB.today(s);
  s.days[day]={total:27000,bedStart:ago(1)+'T22:00'};
  LS.add(s,'food',{name:'Soup',meal:'dinner'},{at:ago(1)+'T18:30'});
  const B=app(s);
  B.click('mopen','all');
  check('the night\'s numbers page summarizes last night without waiting for a comparison',B.text().includes('3h 30m before bed'),B);
  B.click('vmoves');
  check('one tap from there shows coverage',/Recorded so far: dinner on 1 day/.test(B.text()),B);
  B.ctx.Lumen.back();
  check('back returns to the night\'s numbers',/Last night in context/.test(B.text()),B);
  B.click('mback');
  const morning=()=>B.click('qstart','morning'), save=()=>{B.click('qquick');B.flush();};
  const readings=()=>LS.forDay(B.st(),d).filter(e=>e.type==='mood');
  morning();
  B.click('qnext');
  check('one question at a time, nothing picked for you', /How is your energy/.test(B.text()) && !/How stressed/.test(B.text()) && !/ck-opt on/.test(B.html()) && /2 of 7/.test(B.text()),B);
  B.click('qpick','energy:1');
  check('the picked answer lights up',/ck-opt on"[^>]*data-id="energy:1"/.test(B.html()),B);
  B.flush();
  check('and the next question follows by itself',/How stressed do you feel/.test(B.text()),B);
  B.click('qpick','stress:1'); B.flush(); B.click('qpick','slept:2');
  B.reject=raw=>JSON.parse(raw).quizDone?.morning===d;
  save();
  check('failed morning storage leaves selections available',!readings().length && /Any trouble sleeping/.test(B.text()) && (B.click('qback'), /ck-opt on"[^>]*data-id="slept:2"/.test(B.html())),B);
  B.reject=null; save();
  const first=readings()[0];
  check('no invented mood',first.energy===1 && first.stress===1 && first.score==null && first.sleepFeel===2,B);
  morning(); B.click('qnext'); B.click('qpick','energy:4'); B.click('qnext'); B.click('qpick','stress:4'); for (let i=0;i<4;i++) B.click('qnext'); B.click('feelmood','4'); B.click('fcitag','Excited'); save();
  const edited=readings()[0];
  check('edit retains the morning ID and time',readings().length===1 && first.id===edited.id && first.at===edited.at && edited.stress===4 && edited.energy===4 && edited.score===4 && edited.tags[0]==='Excited',B);
  B.click('qstart','evening'); B.els.view.handlers.input({target:{id:'ci-energy',value:'1'}}); B.els.view.handlers.input({target:{id:'ci-stress',value:'1'}}); B.click('feelmood','2'); B.click('qnext'); B.flush();
  const summary=LS.summary(B.st(),d);
  check('morning and evening are independent',summary.morningEnergy===4 && summary.morningStress===4 && summary.morningMood===4 && readings().some(x=>x.src==='evening' && x.energy===1 && x.score===2),B);
  B.click('qstart','evening'); B.click('feelclear','energy'); B.click('feelclear','stress'); B.click('feelmood','2'); B.click('qnext'); B.flush();
  check('clearing an evening leaves morning untouched',readings().length===1 && readings()[0].id===first.id,B);
  B.tab('log'); B.click('fopen','checkin'); B.els.view.handlers.input({target:{id:'ci-energy',value:'4'}}); B.els.view.handlers.input({target:{id:'ci-stress',value:'1'}});
  B.els.view.handlers.input({target:{id:'ci-stress',value:'5'}});
  B.click('fcisave'); B.flush();
  check('ordinary check-in accepts one tap then independent adjustment',LS.forDay(B.st(),day).some(e=>e.type==='mood' && e.energy===4 && e.stress===5 && !e.score),B);
  B.click('ledit',first.id); B.click('qnext');
  check('log edits use words',/Save changes/.test(B.text()) && /ck-opt on"[^>]*data-id="energy:4"><span>Energized/.test(B.html()) && !/Energy \(1 to 5\)/.test(B.text()),B);
}
// 0.104: the evening asks only about what is missing, writes an answer at once, and Change puts it back.
{
  const s=fresh(), d=HB.today(s);
  class Night extends Date {
    static now() { return new Date(d+'T21:00').getTime(); }
    constructor(...args) { super(...(args.length ? args : [Night.now()])); }
  }
  LS.add(s,'food',{name:'Rice'},{at:d+'T12:20'});
  const pill=LS.saveItem(s,'supplement',{name:'Fish oil',tod:'morning'}), taken=LS.saveItem(s,'supplement',{name:'Zinc',tod:'morning'});
  LS.add(s,'supplement',{name:'Zinc'},{at:d+'T08:00'});
  const hab=LS.saveItem(s,'habit',{name:'Stretch',created:d}), read=LS.saveItem(s,'habit',{name:'Read',created:d});
  const late=LS.saveItem(s,'todo',{name:'Post the letter',due:d}), any=LS.saveItem(s,'todo',{name:'Call the dentist'});
  s.care={ask:{oral:false,skin:false}}; // those two have their own test below
  const store=new Map(), storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const B=app(s,false,[],storage,null,{Date:Night}), live=()=>B.st().log.filter(e=>!e.del);
  B.click('qstart','evening');
  check('what is logged is not asked about',/5 left to check/.test(B.text()) && /No food logged after 12:20/.test(B.text()) && /Fish oil/.test(B.text()) && !/Zinc/.test(B.text()),B);
  B.click('qsupp','take:'+pill.id+'|morning'); B.flush();
  check('a dose answered at night is logged at its usual time',live().some(e=>e.name==='Fish oil' && !e.skipped && e.at===d+'T08:00') && /Taken · 8:00/.test(B.text()),B);
  B.click('qregap','s:'+pill.id+'|morning'); B.flush();
  check('Change takes the dose back',!live().some(e=>e.name==='Fish oil') && /5 left to check/.test(B.text()),B);
  B.click('qsupp','skip:'+pill.id+'|morning'); B.click('qhabit','done:'+hab.id); B.click('qhabit','no:'+read.id); B.click('qtask','later:'+late.id); B.click('qcomplete'); B.flush();
  const todo=id=>B.st().items.todo.find(t=>t.id===id);
  check('every kind of gap can be closed',/Nothing left to check/.test(B.text()) && live().some(e=>e.name==='Fish oil' && e.skipped) && HB.values(B.st(),hab.id)[d]===1 && !HB.values(B.st(),read.id)[d] && HB.saidNo(HB.findItem(B.st(),'habit',read.id),d) && todo(late.id).due===HB.addDays(d,1),B);
  B.click('qregap','h:'+read.id); B.flush(); check('Change takes a no back',!HB.saidNo(HB.findItem(B.st(),'habit',read.id),d),B); B.click('qhabit','no:'+read.id);
  B.click('qregap','h:'+hab.id); B.click('qregap','t:'+late.id); B.flush();
  check('Change restores the habit and the to-do',!HB.values(B.st(),hab.id)[d] && todo(late.id).due===d && /2 left to check/.test(B.text()),B);
  B.click('qtomorrow','todo:'+any.id);
  check('a pick for tomorrow waits for Finish',!todo(any.id).due,B);
  B.reject=raw=>JSON.parse(raw).quizDone?.evening===d; B.click('qnext'); B.reject=null; B.flush();
  check('a refused save leaves the to-do alone',!todo(any.id).due,B);
  B.click('qnext'); B.flush();
  check('one thing for tomorrow gets tomorrow as its date',todo(any.id).due===HB.addDays(d,1) && B.st().foodComplete[d],B);
  B.click('qstart','evening'); B.click('qtomorrow','new:Early to bed'); B.click('qnext'); B.flush();
  check('another pick replaces the first',!todo(any.id).due && B.st().items.todo.filter(t=>!t.del && t.name==='Early to bed' && t.due===HB.addDays(d,1)).length===1,B);
}
// Teeth and skincare: asked when not logged, recorded at once, taken back by Change, and a no is not an entry.
{
  const s=fresh(), d=HB.today(s);
  class Evening extends Date { static now() { return new Date(d+'T21:00').getTime(); } constructor(...a) { super(...(a.length ? a : [Evening.now()])); } }
  const B=app(s,false,[],null,null,{Date:Evening}), of=k=>LS.forDay(B.st(),d).filter(e=>e.type===k);
  B.click('qstart','evening');
  check('the evening asks about teeth and skincare',/Brushed your teeth\?/.test(B.text()) && /Did your skincare\?/.test(B.text()) && !of('oral').length,B);
  B.click('qcare','both:oral'); B.flush();
  check('one tap logs both times, each at its own hour',of('oral').map(e=>e.at.slice(11)).join()==='08:00,21:00' && of('oral').every(e=>e.steps.join()==='brush'),B);
  B.click('qregap','c:oral'); B.flush();
  check('Change takes both back',!of('oral').length && /Brushed your teeth\?/.test(B.text()),B);
  B.click('qcare','evening:oral'); B.click('qcare','no:skin'); B.flush();
  check('a no is kept apart from the log',of('oral').length===1 && !of('skin').length && B.st().careNo[d].skin.join()==='evening',B);
  B.click('qnext'); B.flush(); B.click('qstart','evening');
  check('reopened, only the morning is still asked about',/Logged tonight/.test(B.text()) && /data-id="morning:oral"/.test(B.html()) && !/data-id="evening:oral"/.test(B.html()) && !/data-id="evening:skin"/.test(B.html()),B);
}

// A morning left halfway comes back where it was, and is never sent anywhere until it is saved.
{
  const s=fresh(), store=new Map(), storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  let B=app(s,false,[],storage);
  B.click('qstart','morning'); B.click('qnext'); B.click('qpick','energy:2'); B.flush();
  B=app(s,false,[],storage); B.click('qstart','morning');
  check('a half-done morning resumes at its question',/How stressed/.test(B.text()) && (B.click('qback'), /ck-opt on"[^>]*data-id="energy:2"/.test(B.html())),B);
  B.click('qnext'); for (let i=0;i<6;i++) B.click('qnext'); B.flush();
  check('finishing saves it and clears the draft',LS.forDay(B.st(),HB.today(s)).some(e=>e.src==='morning' && e.energy===2) && !store.has('lumen.morningDraft.v1'),B);
}
// Simulate process death. Drafts live outside the state sent to the native bridge.
{
  const store=new Map(), key='lumen.reviewDrafts.v1';
  const storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const s=fresh(), active=HB.today(s), past=HB.addDays(active,-1);
  s.profile={people:['Jo','Sam'],pinnedPeople:['Jo']};
  s.days[day]={steps:6000}; s.quizDone={evening:active};
  LS.add(s,'food',{name:'Toast',kcal:100},{at:past+'T07:00'});
  let B=app(s,false,[],storage);
  B.click('qstart','evening'); B.click('qdemand','2'); B.click('qclose'); B.flush();
  B.tab('log'); const reviews=[0,1,2,3,4,5,6].map(i => { if (i) B.click('llstepday','-1'); return (B.html().match(/data-act="qreview" data-id="([^"]+)"/)||[])[1]; });
  check('stepping back offers the review of each of the last seven days', reviews.every((d,i)=>d===HB.addDays(active,-i)),B); B.click('ltoday');
  B.click('lday',past); B.click('qreview',past);
  check('historical review omits live tasks and wind-down',/Looking back/.test(B.text()) && !/Wind down|Not today|Took it|One thing for tomorrow/.test(B.text()),B);
  B.click('qcomplete'); B.click('qperson','Sam'); B.click('qsocial','60');
  B.field('q-line','Unfinished private text');
  B.els.view.handlers.input({target:B.els['q-line']});
  check('typing alone persists outside state', store.get(key).includes('Unfinished private text') && !B.state.includes('Unfinished private text'),B);
  const changed=B.st();
  LS.add(changed,'food',{name:'Apple',kcal:90},{at:past+'T09:00'});
  changed.profile.pinnedPeople=['Sam'];
  B=app(changed,false,[],storage); B.tab('log'); B.click('llstepday','-1'); B.click('qreview',past);
  check('cold start keeps text and selections but invalidates stale food confirmation',/Unfinished private text/.test(B.text()) && /60 min/.test(B.text()) && !/Food log confirmed/.test(B.text()),B);
  B.click('qnext'); B.flush();
  const saved=B.st(), notes=LS.forDay(saved,past).filter(e=>e.type==='note');
  check('backfill stays dated and never displaces current evening or newer pins',saved.quizDone.evening===active && saved.eveningReviews[past] && notes.length===1 && notes[0].backfilled && notes[0].people.join()==='Sam' && saved.profile.pinnedPeople.join()==='Sam' && !saved.foodComplete?.[past],B);
  check('finishing one day only clears its own draft',Object.keys(JSON.parse(store.get(key))).join()===active,B);
  B.click('qreview',past); B.click('qnext'); B.flush();
  check('editing a backfill updates in place',LS.forDay(B.st(),past).filter(e=>e.type==='note').length===1,B);
  B.click('qstart','evening'); B.click('qdiscard');
  check('discard leaves completed history intact',!store.has(key) && LS.forDay(B.st(),past).some(e=>e.type==='note'),B);
  B.click('qstart','evening'); B.click('qdemand','5'); B.tab('data'); B.click('wipe'); B.flush();
  check('wipe clears drafts too',!store.has(key),B);
  store.set(key,'{bad');
  B=app(s,false,[],storage);
  check('invalid storage does not block startup',B.text().length>0,B);
}
{
  const s=fresh();
  LS.add(s,'water',{ml:350},{at:ago(1)+'T10:00'});
  const coffee=LS.add(s,'caffeine',{name:'Coffee',mg:75},{at:ago(1)+'T11:00'});
  const B=app(s); B.tab('log');
  B.click('fopen','events');
  check('Quick add offers one water and the last coffee',B.html().includes('data-id="water|350"') && B.html().includes('data-id="caffeine|Coffee|75"') && (B.html().match(/data-id="water\|/g)||[]).length===1,B);
  B.click('lldrink','caffeine|Coffee|75'); B.flush();
  check('repeat creates a fresh dated caffeine entry',LS.summary(B.st(),day).caffeineMg===75,B);
  B.els.toast.onclick({target:btn({'data-undo':1})}); B.flush();
  check('undo leaves original intact',!LS.summary(B.st(),day).caffeineMg && LS.summary(B.st(),ago(1)).caffeineMg===75,B);
  B.click('fopen','events'); B.click('lldrink','water|350'); B.flush();
  check('water repeat retains milliliters',LS.summary(B.st(),day).waterMl===350,B);
  B.click('llday',ago(1));
  B.click('fopen','events');
  check('no instant repeats on a past date',/data-act="llkind"/.test(B.html()) && !B.html().includes('data-act="lldrink"') && !B.html().includes('data-act="lpinlog"'),B);
}
{
  const s = fresh();
  const lunch = LS.add(s,'food',{name:'Lunch bowl',meal:'lunch',kcal:620,protein:32},{at:day+'T12:35'});
  LS.add(s,'food',{name:'Huel',meal:'breakfast',kcal:400,protein:40},{at:day+'T08:10'});
  const tag = LS.add(s,'dailyTag',{name:'Neuropod',status:'yes',timed:true,min:20},{at:ago(1)+'T16:00'});
  const a = app(s); a.tab('log');
  check('timeline sorts by event time even after a late breakfast entry', a.text().indexOf('Lunch bowl') < a.text().indexOf('Huel') && /Huel 400 kcal 8:10 AM/.test(a.text()),a);
  a.click('fopen','events');
  a.field('event-options','');
  a.els.view.handlers.input({target:{id:'event-search',value:'huel'}});
  check('search finds a saved food and filters the categories', /lpickfood/.test(a.els['event-options'].innerHTML) && !/Bathroom/.test(a.els['event-options'].innerHTML),a);
  a.click('llkind','tag'); check('recent timed tags can be repeated',/Neuropod · 20 min/.test(a.text()),a);
  a.click('lltag','Neuropod'); a.flush();
  check('repeat creates one timed session',LS.tagMinutes(a.st(),day,'Neuropod')===20,a);
  check('and shows as logged',/aria-pressed="true" data-act="lltag" data-id="Neuropod"/.test(a.html()),a);
  a.click('lltag','Neuropod'); a.flush(); check('a second tap takes it back',!LS.tagMinutes(a.st(),day,'Neuropod'),a);
  a.els.toast.onclick({target:btn({'data-undo':1})}); a.flush(); check('and Undo restores it',LS.tagMinutes(a.st(),day,'Neuropod')===20,a);
  a.click('llshut'); a.click('lpane','food');
  const dt = a.text().slice(a.text().indexOf('Today so far'));
  check('diary totals include only food, in time order', /1,020 kcal/.test(dt) && /72 g/.test(dt) && dt.indexOf('Huel')<dt.indexOf('Lunch bowl') && !/Neuropod/.test(a.text()),a);
  a.click('ledit',lunch.id);
  check('the diary opens the existing entry',/Edit food/i.test(a.text()) && /Lunch bowl/.test(a.html()),a);
  a.click('lcancel'); a.click('lmealadd','dinner'); a.click('xfmanual');
  check('manual entry keeps the selected meal', /<option value="dinner" selected>/.test(a.html()),a);
  a.click('lcancel'); a.click('fback');
  check('food back path reaches the diary, then All', /Today so far/.test(a.text()) && a.ctx.Lumen.back() && /class="ll-foot"/.test(a.html()),a);
}
async function backupAndSync() {
  {
    const S=fresh();
    S.hcw={on:true,since:ago(1),done:{}};
    const row=LS.add(S,'water',{ml:200},{at:day+'T10:00'});
    const a=app(S,true);
    if (!a.writes) a.ctx.Lumen.resume();
    a.flush();
    const saves=a.saves;
    a.ctx.__lumenCb(a.writes[0].cb,{ok:true,skipped:['water']});
    await new Promise(resolve=>setImmediate(resolve)); a.flush();
    check('denied write does not trigger a save and repeat sync',a.saves===saves && a.writes.length===1,a);
    a.ctx.Lumen.resume(); a.flush();
    a.ctx.__lumenCb(a.writes[1].cb,{ok:true,skipped:[]});
    await new Promise(resolve=>setImmediate(resolve)); a.flush();
    check('permission recovery records receipt and stops',a.st().hcw.done[row.id]===row.mod && a.writes.length===2,a);
  }
  for (const fault of [{throwRead:true}, {reply:{}}, {reply:{ok:false}}, {reply:{state:'{'}},
      {reply:{state:'{"days":{},"v":1000}'}}, {reply:{state:'{"days":{},"log":{}}'}}]) {
    const seed = fresh();
    seed.days[day] = {steps:777};
    fault.active = true;
    const action = {actionId:'ordered',type:'water',ml:325,day,ts:Date.now()};
    const a = app(seed,true,[action],undefined,fault);
    a.ctx.Lumen.resume(); a.tab('log'); a.click('sample'); a.hide(); a.flush();
    check('blocked boot never writes, syncs or consumes receipts', a.html().includes('retry-load') &&
      !a.saves && !a.pushes && !a.readId && a.actions.length===1 && a.st().days[day].steps===777, a);
    fault.active = false;
    a.click('retry-load'); a.flush(); a.ctx.Lumen.resume(); a.flush();
    check('retry retains original and commits queued water once', !a.actions.length && a.st().days[day].steps===777 &&
      a.st().log.filter(x=>x.type==='water').length===1, a);
  }
  {
    const fault={active:true,reply:{state:'{'}}; const a=app(fresh(),false,[],undefined,fault);
    const orig=a.state;
    const backup=fresh(); backup.days[day]={steps:888}; backup.exportAuto=true;
    async function recover() {
      a.click('recover-backup');
      a.ctx.__lumenCb(a.backupId,{ok:true,text:JSON.stringify({lumenBackup:1,state:backup})});
      await new Promise(resolve=>setImmediate(resolve)); a.flush();
    }
    a.rejectCopy=true; await recover();
    check('no recovery write without original copy', !a.saves && a.html().includes('retry-load'),a);
    a.rejectCopy=false; await recover();
    check('confirmed recovery preserves old state and leaves exports off', a.preserved===orig && a.st().days[day].steps===888 && !a.st().exportAuto && !a.html().includes('retry-load'),a);
  }
  const old=fresh(), candidate=fresh();
  old.days[day]={steps:1};
  candidate.days[day]={steps:500}; candidate.ghAuto=true; candidate.exportAuto=true;
  const B=app(old);
  async function restore() {
    B.click('restore');
    B.ctx.__lumenCb(B.backupId,{ok:true,text:JSON.stringify({lumenBackup:1,state:candidate})});
    await new Promise(resolve=>setImmediate(resolve)); B.flush();
  }
  const invalid = LS.add(candidate, 'water', {ml:100}, {at:day+'T10:00'});
  invalid.at = day+'T25:70';
  await restore();
  check('restore rejects impossible clock times before replacing state', B.st().days[day].steps===1,B);
  invalid.at = day+'T10:00';
  candidate.log.push({...invalid});
  await restore();
  check('duplicate log IDs cannot replace live data', B.st().days[day].steps===1,B);
  candidate.log.pop();
  B.reject=s=>JSON.parse(s).days[day]?.steps===500;
  await restore();
  check('failed restore keeps old data',B.st().days[day].steps===1 && !/Backup restored/.test(B.els.toast.textContent),B);
  B.reject=null; B.hide(); B.flush();
  check('a failed replacement is never retried after rollback', B.st().days[day].steps===1,B);
  await restore();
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
  {
    const a=app(fresh());
    a.actions.push({actionId:'before-backup',type:'water',ml:325,day,ts:Date.now()});
    a.click('backup'); a.flush();
    const snapshot=JSON.parse(a.exportedBackup).state;
    check('backup includes pending widget logs once',snapshot.log.filter(x=>x.type==='water' && x.ml===325).length===1 && !a.actions.length,a);
  }
  {
    const a=app(fresh(),true);
    const pending=a.readId;
    check('automatic Health Connect read started',!!pending,a);
    a.click('xhcauto'); a.flush();
    a.ctx.__lumenCb(pending,{ok:true,steps:{[day]:{'phone':[8123,2]}}});
    await new Promise(resolve=>setImmediate(resolve)); a.flush();
    check('disabled auto logging ignores a pending Health Connect response',a.st().hcAuto===false && !a.st().days[day]?.steps,a);
    a.click('xhcauto'); a.flush();
    check('re-enabling starts a new automatic read',a.readId!==pending,a);
    a.ctx.__lumenCb(a.readId,{ok:true,steps:{[day]:{'phone':[9123,2]}}});
    await new Promise(resolve=>setImmediate(resolve)); a.flush();
    check('automatic reads resume when re-enabled',a.st().days[day]?.steps===9123,a);
  }
  {
    const s=fresh(); s.days[day]={steps:777}; s.exportAuto=true;
    const a=app(s,false,[],undefined,undefined,{folder:'Test export'});
    a.click('units'); a.flush();
    a.click('exauto'); a.flush(); a.background();
    check('disabled folder autosave does not flush a queued export',!a.exports?.length,a);
    a.click('exfolder');
    check('manual folder export remains available',a.exports?.length===1 && !a.exports[0].auto,a);
  }
  {
    const code='0123456789012', a=app(fresh(),false,[],undefined,undefined,{foodNet:true});
    a.ctx.ZXing={DecodeHintType:{},BarcodeFormat:{},BrowserMultiFormatReader:function(){
      this.reset=()=>{}; this.decodeFromVideoDevice=(_device,_view,decoded)=>{decoded({getText:()=>code});return Promise.resolve();};
    }};
    a.tab('log'); a.click('lpane','food'); a.click('lmealadd','dinner'); a.click('xscan');
    await new Promise(resolve=>setImmediate(resolve)); a.flush();
    check('first barcode scan honors persisted online lookup preference',a.lookup?.code===code,a);
    a.ctx.__lumenCb(a.lookup.id,{ok:true,found:true,name:'Scanned food',qty:1,unit:'serving',kcal:300});
    await new Promise(resolve=>setImmediate(resolve)); a.flush();
    check('scan preserves the selected meal and waits for confirmation', /class="chip on" data-act="lmeal" data-id="dinner"/.test(a.html()) && !a.st().log.length,a);
  }
  {
    // 34.6: saving an edit in US units without touching a number keeps the stored metric value.
    const s = fresh(); s.units = 'us';
    const w = LS.add(s, 'weight', { kg: 70 }, { at: day + 'T07:00' });
    const lift = LS.add(s, 'strength', { exercise: 'Row', mode: 'total', sets: [{ reps: 8, kg: 42.5 }] }, { at: day + 'T18:00' });
    const a = app(s);
    a.tab('log'); a.click('ledit', w.id); a.field('lf-kg', '154.3'); a.click('lsave'); a.flush();
    check('an unchanged weight edited in lb stays exactly 70 kg', a.st().log.find(x => x.id === w.id).kg === 70, a);
    a.click('ledit', w.id); a.field('lf-kg', '155'); a.click('lsave'); a.flush();
    check('a changed weight is converted from lb', Math.abs(a.st().log.find(x => x.id === w.id).kg - 70.307) < 0.01, a);
    a.click('ledit', lift.id); a.field('lf-exercise', 'Row'); a.field('lf-r0', '8'); a.field('lf-k0', '93.7'); a.click('lsave'); a.flush();
    check('an unchanged set load edited in lb stays exactly 42.5 kg', a.st().log.find(x => x.id === lift.id).sets[0].kg === 42.5, a);
  }
  {
    // 37.1, 0.140: what a Log row opens.
    const s = fresh(), w = LS.add(s, 'water', { ml: 330 }, { at: day + 'T08:00' });
    const a = app(s); a.tab('log');
    a.click('llfix', w.id);
    check('a row opens to its amount, time, log again, details and delete', /id="ll-q"/.test(a.html()) && /id="ll-at"/.test(a.html()) && ['llagain" data-id="', 'llpage" data-id="ledit|', 'lldel" data-id="'].every(x => a.html().includes('data-act="' + x + w.id)), a);
    a.click('llagain', w.id); a.flush();
    const live = () => a.st().log.filter(x => !x.del && x.type === 'water');
    check('log again makes a second entry with its own id', live().length === 2 && live()[1].id !== w.id && live()[1].ml === 330, a);
    a.click('llfix', w.id); a.click('lldel', w.id); a.flush();
    check('delete removes it', live().length === 1, a);
    a.els.toast.onclick({ target: { getAttribute: () => '1' } }); a.flush();
    check('and undo brings the same entry back', live().length === 2 && live().some(x => x.id === w.id && x.ml === 330), a);
  }
  {
    // 37.5: move several entries to another day, then undo.
    const s = fresh(), w = LS.add(s, 'water', { ml: 250 }, { at: day + 'T03:20' }), c = LS.add(s, 'caffeine', { name: 'Coffee', mg: 95 }, { at: day + 'T03:40' });
    LS.add(s, 'water', { ml: 300 }, { at: day + 'T09:00' });
    const a = app(s); a.tab('log');
    a.click('lbulk'); a.click('lbulkpick', w.id); a.click('lbulkpick', c.id);
    a.field('lb-day', ago(1)); a.click('lbulkgo'); a.flush();
    const at = id => a.st().log.find(x => x.id === id).at;
    check('the picked entries move to the day before, times kept, the rest stay', at(w.id) === ago(1) + 'T03:20' && at(c.id) === ago(1) + 'T03:40' && a.st().log.filter(x => x.day === day).length === 1, a);
    a.els.toast.onclick({ target: { getAttribute: () => '1' } }); a.flush();
    check('undo moves them back', at(w.id) === day + 'T03:20' && at(c.id) === day + 'T03:40', a);
    let threw = false; try { LS.moveDay(a.ctx.Lumen ? s : s, [w.id, 'missing'], ago(2)); } catch (e) { threw = true; }
    check('one missing entry moves nothing', threw && s.log.find(x => x.id === w.id).day === day);
  }
  {
    // Optional Health Connect write of sexual activity: what would be written and removed.
    const s = fresh(), x = LS.add(s, 'sexual', { with: 'partner', protection: 'condom' }, { at: day + 'T22:10' }), y = LS.add(s, 'sexual', { with: 'solo' }, { at: day + 'T07:00' });
    LS.add(s, 'libido', { libido: 3 }, { at: day + 'T07:05' });
    s.hcSexSent = { [y.id]: y.mod, gone: 1 };
    const a = app(s), plan = a.ctx.Lumen._hcSexPlan();
    check('only new or changed activity is written, with protection and no partner field', plan.items.length === 1 && plan.items[0].id === x.id && plan.items[0].prot === 'protected' && !('with' in plan.items[0]), a);
    check('the local time becomes an instant with its offset', plan.items[0].ms === new Date(day + 'T22:10').getTime() && plan.items[0].off === -new Date(plan.items[0].ms).getTimezoneOffset() * 60, a);
    check('an entry that was written and is now gone is removed', plan.del.length === 1 && plan.del[0] === 'gone', a);
    check('nothing is sent while the setting is off', !a.st().hcWriteSex && !(a.calls || []).includes('hcWriteSync'), a);
  }
  console.log(n + ' sweep checks run');
}
{
  const state=fresh(), d=HB.today(state);
  state.gearHistory={[HB.addDays(d,-1)]:'focus'};
  const B=app(state);
  B.click('qstart','morning');
  check('the gratitude journal is on the first page of the morning check-in',B.html().includes('q-g0') && /What are three good things/.test(B.text()),B);
  for (let i=0;i<6;i++) B.click('qnext');
  check('the last question is the kind of day',/data-id="gear:mvd"/.test(B.html()) && !B.html().includes('q-g0'),B);
  for (let i=0;i<6;i++) B.click('qback');
  check('on-screen Back returns from gear to gratitude',B.html().includes('q-g0'),B);
  for (let i=0;i<4;i++) B.click('qnext');
  B.click('qpick','gear:mvd');
  B.reject=raw=>JSON.parse(raw).quizDone?.morning===d;
  B.click('qnext'); B.reject=null;
  for (let i=0;i<4;i++) B.ctx.Lumen.back();
  B.click('qclose'); B.flush();
  check('discard after refused write leaves gear history intact',B.st().dismissedQuiz?.morning===d &&
    JSON.stringify(B.st().gearHistory)===JSON.stringify(state.gearHistory),B);
}
{
  class Morning extends Date {
    static now() { return new Date('2026-12-14T09:00').getTime(); }
    constructor(...args) { super(...(args.length ? args : [Morning.now()])); }
  }
  const S=fresh(), d='2026-12-14', at=d+'T02:00';
  S.days[d]={bedStart:'2026-12-13T22:00',bedEnd:d+'T06:00',
    wakes:[{at,min:3},{at:d+'T02:20',min:30}]};
  const B=app(S,false,[],null,null,{Date:Morning});
  B.tab('log'); B.click('fopen','bath');
  check('both morning suggestions visible', (B.html().match(/data-act="fbnight"/g)||[]).length===2,B);
  B.click('fbnight',at); B.flush();
  check('one visit checks only its own wake', (B.html().match(/data-act="fbnight"[^>]*disabled/g)||[]).length===1,B);
  B.click('fbnight',at); B.flush();
  check('replayed tap cannot duplicate the visit',B.st().log.filter(e=>e.type==='urine').length===1,B);
}
{
  const B=app(fresh());
  B.tab('log');
  B.click('lpane','food'); B.click('lmealadd','dinner');
  check('food search has a persistent accessible name',B.html().includes('aria-label="Search foods"'),B);
  B.click('fopen','bath'); B.click('fbflag','urine:Urgent');
  check('details alone enable Save',B.text().includes('Save urination') && !B.html().includes('data-act="fbsave" disabled'),B);
  B.click('fbpick','stool:4'); B.click('fbsave'); B.flush();
  const rows=B.st().log, stool=rows.find(e=>e.type==='stool');
  check('saving both preserves a detail with no shade',rows.some(e=>e.type==='urine' && !e.color && e.flags.includes('Urgent')),B);
  B.click('ledit',stool.id);
  check('edit can clear an optional value',B.html().includes('data-act="fbclear"'),B);
  B.click('fbclear','stool'); B.click('fbsave'); B.flush();
  check('clearing type preserves original visit',B.st().log.some(e=>e.id===stool.id && !e.del && !e.bristol),B);
}
// 0.93 audit: each of these was wrong on a screen somebody opens.
{
  // New habit and New to-do forms show the fields for what is chosen, right away.
  const B=app(fresh()), pick=(id,v)=>{ B.field(id,v); B.els.view.handlers.change({target:B.els[id]}); };
  B.tab('habits'); B.click('hnew');
  check('a new habit starts without a goal or weekdays',!/id="hf-goal"/.test(B.html()) && !/data-act="hwday"/.test(B.html()),B);
  pick('hf-kind','amount');
  check('choosing a counted habit shows its goal',/id="hf-goal"/.test(B.html()),B);
  pick('hf-sched','days');
  check('choosing weekdays shows the days',/data-act="hwday"/.test(B.html()),B);
  B.click('hcancel'); B.click('tnew');
  check('a one-time to-do has no repeat fields',!/id="tf-every"/.test(B.html()) && !/data-act="hwday"/.test(B.html()) && !/data-act="tmday"/.test(B.html()),B);
  pick('tf-repeat','weeks');
  check('every few weeks asks how many',/Every how many weeks/.test(B.text()) && !/data-act="tmday"/.test(B.html()),B);
  pick('tf-repeat','monthDays');
  check('days of the month show the month',/data-act="tmday"/.test(B.html()) && !/Every how many/.test(B.text()),B);
}
{
  // A brand-new phone has nothing to review, and Last week opens its own page from Health.
  class Sunday extends Date {
    static now() { return new Date('2026-12-20T10:00').getTime(); }
    constructor(...args) { super(...(args.length ? args : [Sunday.now()])); }
  }
  const E=app(fresh(),false,[],null,null,{Date:Sunday});
  check('an empty Lumen never says a review is ready',!/review (is )?ready|ready to review/i.test(E.text()),E);
  const D=fresh(); for (let i=0;i<20;i++) { const d=HB.addDays('2026-12-20',-i); D.days[d]={day:d,total:27000,steps:i?8000:900,readiness:80,sleepSource:'ring'}; }
  const W=app(D,false,[],null,null,{Date:Sunday}); W.tab('trends'); W.click('vlastweek'); W.flush();
  check('Last week opens from Health',/Last week/i.test(W.text()) && /Dec 7|Dec 13|Dec 14|Dec 20/.test(W.text()),W);
  W.tab('today'); W.click('mopen','all'); W.flush();
  check('today\'s running total is not called short of the usual',/Steps[^]*?So far/.test(W.text()),W);
}
{
  const B=app(fresh()), u=B.ctx.Lumen._unitFor;
  check('counted units take an s, measured ones do not',u(2,'scoop')==='scoops' && u(1,'scoop')==='scoop' && u(3,'slice (40 g)')==='slices (40 g)' && u(2,'patty')==='patties' && u(2,'glass')==='glasses' && u(250,'ml')==='ml' && u(2,'')==='',B);
}
{
  // A long note is cut at a word and says that it was cut.
  const S9=fresh(); LS.add(S9,'note',{kind:'note',text:'Walked the long way home after dinner because the evening was warm and the river path was finally open again'},{at:day+'T08:00'});
  const B=app(S9); B.tab('log');
  check('a long note ends in an ellipsis',/the river…|the…|path…|was…|river path…/.test(B.text()) && !/finally open again/.test(B.text()),B);
}
{
  // Every font and picture the styles ask for is in the app.
  const dir=path.join(__dirname,'..','assets','web'), css=fs.readFileSync(path.join(dir,'app.css'),'utf8').replace(/\/\*[^]*?\*\//g,'');
  const missing=[...css.matchAll(/url\(\s*['"]?([^'")]+)/g)].map(m=>m[1]).filter(u=>!/^(data:|#|https?:)/.test(u) && !fs.existsSync(path.join(dir,u.split(/[?#]/)[0])));
  check('every file the styles name exists: '+missing.join(', '),!missing.length);
}
{
  // 0.94: the first screen offers the ring itself, and says what pairing means.
  const A=app(null);
  check('first run offers pairing the ring, the export and sample data',/data-act="ringcard"[^]*?Pair your ring/.test(A.html()) && /factory reset/.test(A.text()) && /data-act="import"/.test(A.html()) && /data-act="sample"/.test(A.html()),A);
  A.click('ringcard');
  check('Pair your ring opens ring setup',/<h1[^>]*>Ring</.test(A.html()) && /data-act="rs[a-z]+"/.test(A.html()),A);
  // Settings: a short list first, everything else in one fold, every page still there once.
  A.tab('data');
  const at=A.html().indexOf('id="setmore"'), ids=[...A.html().matchAll(/class="srow" data-act="xset" data-id="(\w+)"/g)].map(m=>[m[1],m.index>at]);
  check('Settings: a short list, the rest under More',at>0 && ids.filter(x=>!x[1]).map(x=>x[0]).join()==='you,alerts,food,hc,export' && ids.filter(x=>x[1]).map(x=>x[0]).join()==='mode,floor,away,wind,dice,aishare,hidden,about',A);
  const S=fresh(); S.away={from:day,to:'',tags:['Away'],mute:[]};
  const B=app(S); B.tab('data');
  check('Away moves out of More while it is on',B.html().indexOf('data-id="away"')<B.html().indexOf('id="setmore"') && (B.html().match(/data-id="away"/g)||[]).length===1,B);
}
{
  // 0.94: every sheet comes from sheetBox, so the header, Close and the ways out are the same.
  const src=fs.readFileSync(path.join(web,'app.js'),'utf8');
  check('one builder for every sheet',(src.match(/<div class="sheetwrap/g)||[]).length===1);
}
async function scanFallback() {
  const code='0123456789012', scan=async (opts,read)=>{
    const a=app(fresh(),false,[],undefined,undefined,opts);
    a.ctx.ZXing={DecodeHintType:{},BarcodeFormat:{},BrowserMultiFormatReader:function(){ this.reset=()=>{}; this.decodeFromVideoDevice=read; }};
    a.tab('log'); a.click('lpane','food'); a.click('lzscan'); await new Promise(r=>setImmediate(r)); return a;
  };
  const reads=(_d,_v,cb)=>{cb({getText:()=>code});return Promise.resolve();};
  let a=await scan({foodNet:true},()=>new Promise(()=>{}));
  check('the scan page offers search and typing it in',/data-act="xscanfind"/.test(a.html()) && /data-act="xscantype"/.test(a.html()) && /data-act="xscanno"/.test(a.html()),a);
  a.click('xscantype');
  check('Type it in opens the blank food form',/id="lf-name"/.test(a.html()) && /id="lf-q"/.test(a.html()) && !/scanbox/.test(a.html()),a);
  a=await scan({foodNet:true},()=>Promise.reject(Object.assign(new Error('x'),{name:'NotAllowedError'})));
  await new Promise(r=>setImmediate(r)); a.flush();
  check('no camera: the reason in plain words and the other ways in',/allowed to use it/.test(a.text()) && /data-act="xscanfind"/.test(a.html()) && !/<video/.test(a.html()),a);
  a=await scan({foodNet:true},reads);
  a.ctx.__lumenCb(a.lookup.id,{ok:true,found:false}); await new Promise(r=>setImmediate(r)); a.flush();
  check('an unknown barcode opens the form and says what to do',/isn't in the food database|isn&#39;t in the food database/.test(a.html()) && /id="lf-name"/.test(a.html()),a);
  a.els['lf-q']=el('lf-q'); a.els['lf-q'].value='egg'; a.click('xfsearch');
  const id=(a.html().match(/data-act="xfpick" data-id="(b?[^"]+)"/)||[])[1];
  a.click('xfpick',id); a.click('lsave'); a.flush();
  check('a food found by name keeps the scanned barcode for next time',a.st().log.some(e=>e.barcode===code) && a.st().items.food.some(x=>x.barcode===code),a);
  // Leaving while the lookup runs: the answer must not write over what is being typed.
  a=await scan({foodNet:true},reads); a.click('xscantype');
  a.ctx.__lumenCb(a.lookup.id,{ok:true,found:true,name:'Late answer',qty:1,unit:'serving',kcal:300}); await new Promise(r=>setImmediate(r)); a.flush();
  check('a late lookup never fills a form opened by hand',!/Late answer/.test(a.html()) && /id="lf-name"/.test(a.html()),a);
  a=await scan({foodNet:true},reads); a.click('xscanno');
  a.ctx.__lumenCb(a.lookup.id,{ok:true,found:true,name:'Late answer',qty:1,unit:'serving',kcal:300}); await new Promise(r=>setImmediate(r)); a.flush();
  check('Cancel during a lookup stays cancelled',!/Late answer/.test(a.html()) && !/id="lf-name"/.test(a.html()),a);
}
scanFallback().then(backupAndSync).catch(e=>{console.error(e);process.exitCode=1;});

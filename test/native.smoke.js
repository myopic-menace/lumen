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
// The habit tab edits the active habit day, which can differ from the calendar date.
const habitDay = require('../assets/web/js/habits.js').today({});
var HABITS = { v: 4, habits: [{ id: 'h1', name: 'Stretch', values: { [habitDay]: 1 } }], todos: [{ id: 't1', title: 'Call the bank', checked: false }], moods: {}, journal: {}, log: [] };
var bridge = {
  call: function (tok, m, json) {
    var a = JSON.parse(json); nat.calls.push(m);
    if (tok !== 'T') return null;
    switch (m) {
      case 'getState': return JSON.stringify(nat.state == null ? {missing:true} : {state:nat.state});
      case 'saveState': nat.state = a.state; return '{"ok":true}';
      case 'haptic': return null;
      case 'ringStatus': return JSON.stringify({ paired: nat.paired, busy: false, lastSync: nat.savedSync, pendingTransfer: nat.transfer, battery: 80 });
      case 'ringPair': nat.paired = true; pending.push([a.cb, { ok: true, battery: 91 }]); return '{"pending":true}';
      case 'ringSaved': if (a.transfer !== nat.transfer) return '{"ok":false}'; nat.savedSync = +nat.transfer; nat.transfer = undefined; return '{"ok":true}';
      case 'ringSync': nat.transfer = String(Date.now()); pending.push([a.cb, { ok: true, events: 120, battery: 90, eventsUrl: 'https://appassets.androidplatform.net/ring/events' }]); return '{"pending":true}';
      case 'ringForget': nat.paired = false; return '{"ok":true}';
      case 'githubGet': return JSON.stringify({ net: nat.net, owner: nat.settings.owner, repo: nat.settings.repo, branch: 'main', dir: 'lumen', hasToken: nat.token, folder: nat.folder || '', habitsFolder: nat.habitsFolder || '' });
      case 'githubSet': if ('net' in a) nat.net = a.net; if (a.owner !== undefined) nat.settings.owner = a.owner; if (a.repo !== undefined) nat.settings.repo = a.repo; if (a.token) nat.token = true; return '{"ok":true}';
      case 'githubPush': if (!nat.net) return JSON.stringify({ ok: false, error: 'Turn on internet for GitHub export first.' }); nat.pushed = a.files; pending.push([a.cb, { ok: true, files: a.files.length, repo: 'owner/health' }]); return '{"pending":true}';
      case 'habitsPick': case 'habitsRead': nat.habitsFolder = 'Documents/Habits'; pending.push([a.cb, { ok: true, name: 'habits-backup-2026-12-12.json', text: JSON.stringify(HABITS) }]); return '{"pending":true}';
      case 'habitsForget': nat.habitsFolder = ''; return '{"ok":true}';
      case 'exportFolder': nat.exportCalls = (nat.exportCalls || []).concat([{ auto: !!a.auto, names: a.files.map(function (f) { return f.name; }) }]); nat.exported = a.files; nat.folder = 'Documents/Lumen'; pending.push([a.cb, { ok: true, files: a.files.length, folder: 'Documents/Lumen' }]); return '{"pending":true}';
      case 'hcStatus': return JSON.stringify(nat.hc);
      case 'hcAsk': nat.hc.granted = ['READ_SLEEP', 'READ_HEART_RATE', 'READ_STEPS']; nat.hc.missing = ['READ_SKIN_TEMPERATURE']; pending.push([a.cb, nat.hc]); return '{"pending":true}';
      case 'hcRead': pending.push([a.cb, HCRAW]); return '{"pending":true}';
      case 'hcOpen': return '{"ok":true}';
      case 'foodGet': return JSON.stringify({ net: nat.foodNet, ownKey: !!nat.fdcKey, fatsecret: !!nat.fsKey });
      case 'foodSet': if ('net' in a) nat.foodNet = !!a.net; if ('fsKey' in a) { nat.fsKey = a.fsKey; nat.fsSecret = a.fsSecret; } if ('fdcKey' in a) nat.fdcKey = a.fdcKey; return '{"ok":true}';
      case 'foodDetail': nat.detail = a; pending.push([a.cb, { ok: true, fiber: 3, sodium: 1010, sugar: 9 }]); return '{"pending":true}';
      case 'foodSearch': nat.searched = a.q; if (/big mac/.test(a.q)) { pending.push([a.cb, { ok: true, notes: [], fatsecret: true, results: [
        { name: "McDonald's, Big Mac", db: 'USDA', kind: 'SR Legacy', named: true, qty: 1, unit: 'serving', serving: '1 item, 219 g', kcal: 563 },
        { id: 'fs:1', fsId: '1', fsServing: '1 sandwich', name: "McDonald's Big Mac", brand: "McDonald's", db: 'FatSecret', kind: 'Branded', qty: 1, unit: 'serving', serving: '1 sandwich', kcal: 590, protein: 25, carbs: 46, fat: 34 }] }]); return '{"pending":true}'; }
      pending.push([a.cb, { ok: true, notes: [], results: [{ name: 'Taco Bell, Original Taco with beef, cheese and lettuce', qty: 1, unit: 'serving', serving: '1 taco, 78 g', kcal: 176, protein: 8, sodium: 310, iron: 0.9, db: 'USDA' }] }]); return '{"pending":true}';
      case 'voiceListen': nat.listened = (nat.listened || 0) + 1; pending.push([a.cb, nat.voice || { ok: true, text: 'two Original Tacos and a large water' }]); return '{"pending":true}';
      case 'foodLookup': pending.push([a.cb, { ok: true, found: true, name: 'Acme Oats', kcal: 150, protein: 5, qty: 40, unit: 'g', serving: '40 g' }]); return '{"pending":true}';
      default: return null;
    }
  }
};
var ctx = { window: null, document: doc, LumenNative: bridge, requestAnimationFrame: function (f) { f(); }, setTimeout: function (f) { f(); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {},
  console: console, Promise: Promise, JSON: JSON, Math: Math, Date: Date, confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } },
  fetch: function (u) { return Promise.resolve({ text: function () { return Promise.resolve(/ring\/events/.test(u) ? FX.text : ''); } }); } };
ctx.window = ctx; ctx.window.addEventListener = function () {};
vm.createContext(ctx);
require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
function click(attrs, on) { (on || els.view).handlers.click({ target: btn(attrs) }); }
function flush(cb) { var p = pending.splice(0); p.forEach(function (x) { ctx.__lumenCb(x[0], x[1]); }); setTimeout2(cb); }
function setTimeout2(cb) { setImmediate(function () { setImmediate(function () { setImmediate(cb); }); }); }
var n = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); process.exitCode = 1; } else console.log('  ok ' + name); }
function html() { return els.view.innerHTML; }
function toast() { return els.toast.textContent; }

ctx.__lumenBoot('T');
click({ 'data-tab': 'data' }, els.tabs);
check('the Settings list says internet is on only for food search', /· internet on only for food search ·/.test(html()) && /Ring<\/b><i>Not set up yet/.test(html()));
click({ 'data-act': 'xset', 'data-id': 'export' });
check('GitHub starts off, folded away', /<details class="more"><summary>GitHub <span class="pill">Off/.test(html()));
click({ 'data-act': 'xset', 'data-id': 'ring' });
check('unpaired ring card offers pairing with steps', /Pair your ring with Lumen/.test(html()) && /Factory reset the ring/.test(html()) && /data-act="rsstart" disabled/.test(html()));
click({ 'data-act': 'ringpair' });
check('pairing shows progress', /Pairing with your ring/.test(html()) && /class="rsteps/.test(html()));
ctx.Lumen.ringProgress('Giving the ring Lumen\'s key');
flush(function () {
  check('after pairing, a sync starts by itself', nat.calls.indexOf('ringSync') >= 0);
  flush(function () {
    var s = JSON.parse(nat.state);
    check('sync saves the ring night', s.days['2026-12-11'] && s.days['2026-12-11'].src === 'ring' && s.days['2026-12-11'].hrv === 44);
    check('sync toast counts days', /Ring synced: 1 day updated/.test(toast()));
    check('paired card shows sync and forget', /Sync now/.test(html()) && /Forget this ring/.test(html()) && /battery 80%/.test(html()));
    // export to a folder
    click({ 'data-act': 'exfolder' });
    flush(function () {
      check('folder export sends CSV and JSON', nat.exported && nat.exported.length === 14 && /2026-12-11/.test(nat.exported[0].text) && nat.exported.some(function (f) { return f.name === 'lumen-data.json'; }));
      click({ 'data-act': 'xset', 'data-id': 'export' });
      check('folder name shown afterwards', /Save to Documents\/Lumen/.test(html()));
      // GitHub: push refused while internet is off
      click({ 'data-act': 'ghpush' });
      check('no push button while off', !/Push to GitHub now/.test(html()));
      els.gho.value = 'ev'; els.ghr.value = 'health'; els.ght.value = 'github_pat_x';
      click({ 'data-act': 'ghnet' });
      check('turning internet on saves settings and token', nat.net === true && nat.settings.owner === 'ev' && nat.token === true);
      check('push button appears when on', /Push to GitHub now/.test(html()) && /GitHub <span class="pill ok">On/.test(html()));
      click({ 'data-act': 'ghpush' });
      flush(function () {
        check('push sends both files', nat.pushed && nat.pushed.length === 14 && /Pushed 14 files to owner\/health/.test(toast()));
        click({ 'data-act': 'ghnet' });
        check('internet can be turned off again', nat.net === false);
        click({ 'data-act': 'ringforget' });
        click({ 'data-act': 'xset', 'data-id': 'ring' });
        check('forget returns to the unpaired card and keeps days', /Pair your ring with Lumen/.test(html()) && JSON.parse(nat.state).days['2026-12-11']);
        // Log a weight: the folder gets only the files that changed, without a folder picker.
        click({ 'data-act': 'xset', 'data-id': 'export' });
        check('folder card offers to keep the folder up to date', /Keep the folder up to date/.test(html()) && /class="tgl on" data-act="exauto"/.test(html()));
        nat.exportCalls = [];
        click({ 'data-tab': 'log' }, els.tabs);
        check('log tab shows add choices', /data-act="ladd" data-id="weight"/.test(html()));
        click({ 'data-act': 'ladd', 'data-id': 'weight' });
        check('weight form asks in pounds', /Weight \(lb\)/.test(html()));
        els['lf-kg'].value = '180'; els['lf-at'].value = '07:15';
        click({ 'data-act': 'lsave' });
        flush(function () {
          var st = JSON.parse(nat.state), w = st.log.filter(function (e) { return e.type === 'weight'; })[0];
          check('weight saved in kg', w && Math.abs(w.kg - 81.647) < 0.01 && /T07:15$/.test(w.at));
          if (/data-act="lall">Details and tools/.test(html())) click({ 'data-act': 'lall' });
          check('log shows the weight in pounds', /180 lb/.test(html()));
          var c = nat.exportCalls[nat.exportCalls.length - 1];
          check('automatic folder write sends only changed files', c && c.auto && c.names.indexOf('lumen-body.csv') >= 0 && c.names.indexOf('lumen-food.csv') < 0);
          // Habits app link
          click({ 'data-tab': 'data' }, els.tabs);
          click({ 'data-act': 'hbpick' });
          flush(function () {
            check('Habits backup shows a preview first and writes nothing', /Ready to bring over/.test(html()) && /Fresh start/.test(html()) && /1 new habit|new habits/.test(html()) && !JSON.parse(nat.state).items.habit.some(function (h) { return h.id === 'hb-h1'; }));
            click({ 'data-act': 'hbok' });
            var st2 = JSON.parse(nat.state);
            check('Habits backup is brought over into Lumen', st2.items.habit.some(function (h) { return h.id === 'hb-h1' && h.name === 'Stretch'; }) && /Brought over habits-backup-2026-12-12\.json/.test(toast()));
            check('Habits card shows the folder', /newest backup in Documents\/Habits/.test(html()));
            click({ 'data-tab': 'habits' }, els.tabs);
            check('Habits tab lists the habits', /Stretch/.test(html()) && !/Call the bank/.test(html()));
            click({ 'data-act': 'hseg', 'data-id': 'todos' });
            check('and the to-dos on the other half', /Call the bank/.test(html()));
            click({ 'data-act': 'hbread' });
            flush(function () {
              check('bringing it over again adds nothing', /already has everything/.test(toast()));
              click({ 'data-act': 'tdone', 'data-id': 'hb-t1' });
              var st3 = JSON.parse(nat.state);
              check('finishing a to-do from the Habits tab', st3.items.todo.filter(function (t) { return t.id === 'hb-t1'; })[0].done === true);
              click({ 'data-act': 'htap', 'data-id': 'hb-h1' }); // was done in the backup: untick
              check('tapping a done habit unticks it', !JSON.parse(nat.state).log.some(function (e) { return e.type === 'habit' && e.item === 'hb-h1' && e.day === habitDay && !e.del; }));
              click({ 'data-act': 'htap', 'data-id': 'hb-h1' });
              check('tapping a habit ticks it for the day', JSON.parse(nat.state).log.some(function (e) { return e.type === 'habit' && e.item === 'hb-h1' && e.day === habitDay && !e.del && e.src === 'lumen'; }));
              click({ 'data-act': 'hnew' });
              check('new habit form', /id="hf-name"/.test(html()) && /id="hf-sched"/.test(html()));
              click({ 'data-act': 'hcancel' });
              click({ 'data-act': 'tnew' });
              check('new to-do form', /id="tf-repeat"/.test(html()) && /Side quest/.test(html()));
              check('reminders and widget rows reach the phone after changes', nat.calls.indexOf('setReminders') >= 0 && nat.calls.indexOf('setWidget') >= 0 && nat.calls.indexOf('takeActions') >= 0);
              // 0.6: Health Connect import with a preview, and barcode lookup
              click({ 'data-tab': 'data' }, els.tabs);
              click({ 'data-act': 'xset', 'data-id': 'hc' });
              check('Health Connect card asks first', /Allow reading Health Connect/.test(html()));
              click({ 'data-act': 'xhcask' });
              flush(function () { flush(function () {
                check('after allowing, it reads and shows a preview, writing nothing', nat.calls.indexOf('hcRead') >= 0 && /Ready to bring in 2 days/.test(html()) && /from Ring app/.test(html()) && !JSON.parse(nat.state).days['2026-11-02']);
                check('it says what is not allowed yet', /skin temperature/.test(html()));
                click({ 'data-act': 'xhcok' });
                var s4 = JSON.parse(nat.state);
                check('confirming brings the history in without overwriting the ring', s4.days['2026-11-02'].src === 'hc' && s4.days['2026-11-02'].deep === 5000 && s4.days['2026-12-11'].src === 'ring' && s4.days['2026-12-11'].hrv === 44 && s4.hcLast.days === 2);
                click({ 'data-tab': 'data' }, els.tabs);
                var setList = html();
                click({ 'data-act': 'xset', 'data-id': 'food' });
                check('food search starts on and says so', /Search food databases online/.test(html()) && /internet on only for .*food search/.test(setList) && /Food<\/b><i>Online search on/.test(setList));
                // 0.55: your own free FatSecret and USDA keys
                check('Food search offers your own free keys, FatSecret first', /Your own free keys/.test(html()) && /id="fs-key"/.test(html()) && /id="fs-sec"/.test(html()) && /id="fdc-key"/.test(html()) && /Searching USDA, Open Food Facts\./.test(html()));
                els['fs-key'] = { value: 'abc123' }; els['fs-sec'] = { value: '' }; els['fdc-key'] = { value: '' };
                click({ 'data-act': 'xfoodkeys' });
                check('FatSecret needs both halves of the key', !nat.fsKey && /both/.test(toast()));
                els['fs-sec'].value = 'sec456';
                click({ 'data-act': 'xfoodkeys' });
                check('saving keys keeps search on and says FatSecret is searched', nat.fsKey === 'abc123' && nat.fsSecret === 'sec456' && nat.foodNet !== false && /Searching USDA, Open Food Facts, FatSecret\./.test(html()) && /Powered by fatsecret/.test(html()));
                delete els['fs-key']; delete els['fs-sec']; delete els['fdc-key'];
                // 0.7: food search with restaurant items
                click({ 'data-tab': 'log' }, els.tabs);
                click({ 'data-act': 'ladd', 'data-id': 'food' });
                check('the food form opens with a search box and the extra nutrients folded away', /id="lf-q"/.test(html()) && /More nutrients/.test(html()));
                els['lf-q'].value = 'taco bell taco';
                click({ 'data-act': 'xfsearch' });
                check('searching sends only the words', nat.searched === 'taco bell taco' && /Searching/.test(html()));
                flush(function () {
                  check('results show the serving, calories and source', /Original Taco/.test(html()) && /1 taco, 78 g · 176 kcal · USDA/.test(html()));
                  click({ 'data-act': 'xfpick', 'data-id': 'r0' });
                  check('picking opens the short food screen', /From USDA/.test(html()) && /<b>176<\/b><span>kcal/.test(html()) && /data-act="lqty"/.test(html()) && /serving \(1 taco, 78 g\)/.test(html()) && /More nutrients/.test(html()));
                  click({ 'data-act': 'lqty', 'data-id': '+' });
                  check('plus makes it two tacos and doubles every number', /<b>2<\/b>/.test(html()) && /<b>352<\/b><span>kcal/.test(html()) && /Iron 1\.8/.test(html()));
                  click({ 'data-act': 'lnums' });
                  check('Edit numbers opens the full form with the scaled numbers', /value="352"/.test(html()) && /value="1.8"/.test(html()) && /Nutrition from USDA/.test(html()));
                  click({ 'data-act': 'lcancel' });
                  els['lf-q'].value = 'big mac';
                  click({ 'data-act': 'xfsearch' });
                  flush(function () {
                  var bm = html(), fsAt = bm.indexOf('McDonald&#39;s Big Mac'), usAt = bm.indexOf('McDonald&#39;s, Big Mac');
                  check('a current FatSecret menu item comes before USDA\'s 2019 entry, with attribution', fsAt >= 0 && usAt > fsAt && /590 kcal · FatSecret/.test(bm) && /Powered by fatsecret/.test(bm));
                  click({ 'data-act': 'xfpick', 'data-id': 'r0' });
                  check('picking it asks FatSecret for the rest of the nutrients of that serving', nat.detail && nat.detail.id === '1' && nat.detail.serving === '1 sandwich');
                  flush(function () {
                  click({ 'data-act': 'lnums' });
                  check('fiber and sodium fill in without touching the calories', /value="590"/.test(html()) && /value="1010"/.test(html()) && /value="3"/.test(html()));
                  click({ 'data-act': 'lcancel' });
                  els['lf-q'].value = 'taco bell taco';
                  click({ 'data-act': 'xfsearch' });
                  flush(function () {
                  click({ 'data-act': 'xfpick', 'data-id': 'r0' });
                  click({ 'data-act': 'lmeal', 'data-id': 'lunch' });
                  click({ 'data-act': 'lsave' });
                  var tacos = JSON.parse(nat.state).log.filter(function (e) { return e.type === 'food' && /Original Taco/.test(e.name); });
                  check('Log saves it with the meal and offers Undo', tacos.length === 1 && tacos[0].kcal === 176 && tacos[0].meal === 'lunch' && tacos[0].db === 'USDA' && /Undo/.test(els.toast.innerHTML));
                  var o = { qty: '2', kcal: '176', protein: '10', iron: '0.9', sodium: '' };
                  ctx.Lumen._scaleFood(o, { qty: 1, kcal: 176, protein: 8, iron: 0.9, sodium: 310 });
                  check('two tacos doubles the numbers left alone, keeps edits', o.kcal === '352' && o.protein === '10' && o.iron === '1.8' && o.sodium === '');
                  // 0.9: say it, check it, log it
                  click({ 'data-act': 'xvoice' });
                  flush(function () {
                  check('voice shows what it heard, matched to your saved taco, before logging', nat.listened === 1 && /Lumen heard/.test(html()) && /two Original Tacos and a large water/.test(html()) && /data-act="lvtog"/.test(html()) && /Log all 2/.test(html()));
                  click({ 'data-act': 'lvsave' });
                  var lg = JSON.parse(nat.state).log;
                  check('Log all saves both and offers Undo', lg.filter(function (e) { return e.type === 'food' && /Original Taco/.test(e.name); }).length === 2 && lg.some(function (e) { return e.type === 'water'; }) && /2 entries logged/.test(els.toast.innerHTML) && !/Lumen heard/.test(html()));
                  nat.voice = { ok: false, error: 'none' };
                  click({ 'data-act': 'xvoice' });
                  flush(function () {
                  check('no speech app: it says to use the keyboard mic', /keyboard/.test(els.toast.textContent));
                  click({ 'data-tab': 'data' }, els.tabs);
                  click({ 'data-act': 'xfoodnet' });
                  check('food search turns off', nat.foodNet === false && !/food search/.test(html().split('internet')[1] || ''));
                  // 0.9: workouts and steps log themselves from Health Connect
                  click({ 'data-act': 'xset', 'data-id': 'hc' });
                  check('Settings has the automatic Health Connect switch, on', /data-act="xhcauto"/.test(html()) && /class="tgl on" data-act="xhcauto"/.test(html()));
                  var WS = Date.UTC(2026, 11, 12, 15, 0);
                  HCRAW.ex = [{ d: '2026-12-12', s: WS, off: -25200, min: 32, type: 33, o: RINGAPP }, { d: '2026-12-12', s: WS + 3 * 3600e3, off: -25200, min: 45, type: 45, o: RINGAPP }];
                  HCRAW.steps['2026-12-12'] = { [RINGAPP]: [4321, 10] };
                  click({ 'data-act': 'xhcauto' });
                  check('turning it off says so', JSON.parse(nat.state).hcAuto === false && /class="tgl" data-act="xhcauto"/.test(html()));
                  click({ 'data-act': 'xhcauto' });
                  flush(function () {
                  var s5 = JSON.parse(nat.state), hl = s5.log.filter(function (e) { return e.src === 'hc'; });
                  check('turning it on logs the run as cardio and the class as a workout, once', hl.length === 2 && hl.some(function (e) { return e.type === 'cardio' && e.activity === 'Running' && e.min === 32 && e.source === 'device' && e.at === '2026-12-12T08:00'; }) && hl.some(function (e) { return e.type === 'workout' && e.name === 'Strength training'; }) && /Logged 2 workouts/.test(els.toast.textContent));
                  check('today\'s steps come in and are marked as from Health Connect', s5.days['2026-12-12'].steps === 4321 && s5.days['2026-12-12'].stepsSrc === 'hc');
                  HCRAW.steps['2026-12-12'] = { [RINGAPP]: [6000, 12] };
                  click({ 'data-act': 'xhcauto' }); click({ 'data-act': 'xhcauto' });
                  flush(function () {
                  var s6 = JSON.parse(nat.state);
                  check('a second look adds no copies and updates the steps', s6.log.filter(function (e) { return e.src === 'hc'; }).length === 2 && s6.days['2026-12-12'].steps === 6000);
                  console.log('\n' + n + ' phone-bridge checks run');
                  });
                  });
                  });
                  });
                  });
                  });
                  });
                });
              }); });
            });
            return;
            console.log('\n' + n + ' phone-bridge checks run');
          });
        });
        return;
        console.log('\n' + n + ' phone-bridge checks run');
      });
    });
  });
});
